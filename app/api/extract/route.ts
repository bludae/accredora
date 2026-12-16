import crypto from 'node:crypto';
import { NextRequest, NextResponse } from 'next/server';
import mammoth from 'mammoth';
import * as XLSX from 'xlsx';
import exifr from 'exifr';
import { Jimp } from 'jimp';
import type { ExtractionMethod } from '@/lib/types';
import { ACCREDORA_AI_MODEL, describeGeminiError, getGeminiClient, hasGeminiKey, withTimeout } from '@/lib/gemini';

export const runtime = 'nodejs';

const MAX_BYTES = 15 * 1024 * 1024;
const MAX_TEXT_CHARS = 20_000;

const ALLOWED_EXTS = new Set([
  'pdf',
  'docx',
  'xlsx',
  'csv',
  'txt',
  'md',
  'json',
  'jpg',
  'jpeg',
  'png',
  'webp',
]);

const IMAGE_EXTS = new Set(['jpg', 'jpeg', 'png', 'webp']);

/**
 * Computes a 64-bit perceptual difference hash (dHash) from scratch on a 9x8 grayscale grid.
 * Each adjacent horizontal pair (x, y) vs (x+1, y) emits 1 bit (8 columns x 8 rows = 64 bits -> 16 hex chars).
 */
async function computeImageDHash(buffer: Buffer): Promise<string | undefined> {
  try {
    const img = await Jimp.read(buffer);
    img.greyscale().resize({ w: 9, h: 8 });
    let bits = '';
    for (let y = 0; y < 8; y++) {
      for (let x = 0; x < 8; x++) {
        const left = img.getPixelColor(x, y);
        const right = img.getPixelColor(x + 1, y);
        // Grayscale pixels have identical R/G/B in the high byte
        const leftLum = (left >>> 24) & 0xff;
        const rightLum = (right >>> 24) & 0xff;
        bits += leftLum > rightLum ? '1' : '0';
      }
    }
    let hex = '';
    for (let i = 0; i < 64; i += 4) {
      hex += Number.parseInt(bits.slice(i, i + 4), 2).toString(16);
    }
    return hex;
  } catch {
    return undefined;
  }
}

/**
 * Tesseract can hang for ever when its language files cannot be loaded (no internet and no
 * local eng.traineddata), so the whole OCR step gets a time limit and then gives up quietly.
 */
async function runOcr(buffer: Buffer): Promise<{ text: string; confidence: number }> {
  try {
    return await withTimeout(runTesseract(buffer), 45_000, 'OCR');
  } catch (err) {
    console.warn('OCR skipped:', err instanceof Error ? err.message : err);
    return { text: '', confidence: 0 };
  }
}

async function runTesseract(buffer: Buffer): Promise<{ text: string; confidence: number }> {
  try {
    const Tesseract = await import('tesseract.js');
    // Attempt English + Malayalam first; gracefully fall back to English if Malayalam traineddata is unavailable
    try {
      const res = await Tesseract.recognize(buffer, 'eng+mal');
      return {
        text: (res.data?.text || '').trim(),
        confidence: Math.round(Number(res.data?.confidence || 0)),
      };
    } catch {
      const res = await Tesseract.recognize(buffer, 'eng');
      return {
        text: (res.data?.text || '').trim(),
        confidence: Math.round(Number(res.data?.confidence || 0)),
      };
    }
  } catch {
    return { text: '', confidence: 0 };
  }
}

const VISION_PROMPT = [
  'Transcribe every piece of text visible in this image, exactly as written, line by line from top to bottom.',
  'Keep Malayalam in Malayalam script and English in English. Do not translate, correct, summarise or add anything.',
  'Write each poster line or table row on its own line. Skip only text that is truly unreadable.',
  'Output plain text only, with no comments or formatting.',
].join(' ');

/**
 * Reads an image with Gemini vision. Much better than Tesseract on posters, WhatsApp photos,
 * decorative fonts and mixed Malayalam/English. Returns '' on any problem so Tesseract runs instead.
 */
async function readImageWithGemini(buffer: Buffer, mimeType: string): Promise<string> {
  try {
    const ai = getGeminiClient();
    const res = await withTimeout(
      ai.models.generateContent({
        model: ACCREDORA_AI_MODEL,
        contents: [{ inlineData: { mimeType, data: buffer.toString('base64') } }, VISION_PROMPT],
        config: { temperature: 0 },
      }),
      45_000,
      'Gemini image reading'
    );
    return (res.text ?? '').replace(/^```[a-z]*\n?|```$/g, '').trim();
  } catch (err) {
    console.warn('Gemini image reading unavailable, using Tesseract:', describeGeminiError(err));
    return '';
  }
}

async function extractPdfText(buffer: Buffer): Promise<string> {
  try {
    const pdfjsLib = await import('pdfjs-dist/legacy/build/pdf.mjs');
    const loadingTask = pdfjsLib.getDocument({
      data: new Uint8Array(buffer),
      useSystemFonts: true,
      disableFontFace: true,
    });
    const pdf = await loadingTask.promise;
    const maxPages = Math.min(pdf.numPages, 40);
    const pages: string[] = [];
    for (let p = 1; p <= maxPages; p++) {
      const page = await pdf.getPage(p);
      const content = await page.getTextContent();
      // Keep the PDF's own line breaks (pdf.js marks them with hasEOL) so "Venue: ..." style
      // lines stay separate for the NER and template auto-fill, instead of one long run of text.
      let pageText = '';
      for (const item of content.items) {
        if (!('str' in item) || typeof item.str !== 'string') continue;
        if (item.str) {
          pageText += pageText && !pageText.endsWith('\n') ? ` ${item.str}` : item.str;
        }
        if ('hasEOL' in item && item.hasEOL && !pageText.endsWith('\n')) pageText += '\n';
      }
      pages.push(pageText.replace(/[ \t]+\n/g, '\n').replace(/\n{3,}/g, '\n\n').trim());
    }
    return pages.join('\n').trim();
  } catch (err) {
    console.warn('pdfjs-dist text extraction warning:', err);
    // Lightweight fallback scan of readable ASCII streams if PDF structure is non-standard
    const ascii = buffer
      .toString('latin1')
      .replace(/[^\x20-\x7E\n]/g, ' ')
      .replace(/\s+/g, ' ')
      .trim();
    return ascii.length > 40 ? ascii.slice(0, 4000) : '';
  }
}

export async function POST(req: NextRequest) {
  try {
    const formData = await req.formData();
    const file = formData.get('file');
    const skipOcr = formData.get('skipOcr') === 'true';
    // Local-Only Mode: never send the file to Gemini, use Tesseract on this server instead.
    const localOnly = formData.get('localOnly') === 'true';

    if (!file || !(file instanceof Blob)) {
      return NextResponse.json({ error: 'Attach a file in the "file" field.' }, { status: 400 });
    }

    const fileName = 'name' in file && typeof file.name === 'string' ? file.name : 'upload.bin';
    const ext = fileName.split('.').pop()?.toLowerCase() || '';

    if (!ALLOWED_EXTS.has(ext)) {
      return NextResponse.json(
        { error: `Unsupported file extension ".${ext}".` },
        { status: 400 }
      );
    }

    if (file.size > MAX_BYTES) {
      return NextResponse.json(
        { error: 'File exceeds the 15 MB size limit.' },
        { status: 413 }
      );
    }

    const arrayBuffer = await file.arrayBuffer();
    const buffer = Buffer.from(arrayBuffer);
    const sha256 = crypto.createHash('sha256').update(buffer).digest('hex');

    let extractedText = '';
    let extractionMethod: ExtractionMethod = 'none';
    let ocrConfidence: number | undefined;
    let exifDate: string | undefined;
    let dHash: string | undefined;
    let scannedPdfDetected = false;
    let ocrEngine: 'gemini' | 'tesseract' | undefined;

    if (ext === 'txt' || ext === 'md' || ext === 'csv' || ext === 'json') {
      extractedText = buffer.toString('utf8').trim();
      extractionMethod = extractedText ? 'text-layer' : 'none';
    } else if (ext === 'docx') {
      const result = await mammoth.extractRawText({ buffer });
      extractedText = (result.value || '').trim();
      extractionMethod = extractedText ? 'text-layer' : 'none';
    } else if (ext === 'xlsx') {
      const workbook = XLSX.read(buffer, { type: 'buffer' });
      const sheets = workbook.SheetNames.map((name) => {
        const sheet = workbook.Sheets[name];
        return `--- Sheet: ${name} ---\n${XLSX.utils.sheet_to_csv(sheet)}`;
      });
      extractedText = sheets.join('\n\n').trim();
      extractionMethod = extractedText ? 'text-layer' : 'none';
    } else if (ext === 'pdf') {
      extractedText = await extractPdfText(buffer);
      if (extractedText.length >= 25) {
        extractionMethod = 'text-layer';
      } else {
        scannedPdfDetected = true;
        extractionMethod = 'none';
      }
    } else if (IMAGE_EXTS.has(ext)) {
      // 1. Read EXIF capture date if present
      try {
        const exif = await exifr.parse(buffer, ['DateTimeOriginal', 'CreateDate', 'ModifyDate']);
        const rawDate = exif?.DateTimeOriginal || exif?.CreateDate || exif?.ModifyDate;
        if (rawDate instanceof Date && !Number.isNaN(rawDate.getTime())) {
          exifDate = rawDate.toISOString();
        }
      } catch {
        // Non-EXIF images (e.g., PNG screenshots) are expected
      }

      // 2. Compute 64-bit dHash for near-duplicate image detection
      dHash = await computeImageDHash(buffer);

      // 3. Read the text: Gemini vision first (when allowed), Tesseract.js (English + Malayalam) otherwise
      if (!skipOcr) {
        const mimeType = ext === 'png' ? 'image/png' : ext === 'webp' ? 'image/webp' : 'image/jpeg';
        if (!localOnly && hasGeminiKey()) {
          const visionText = await readImageWithGemini(buffer, mimeType);
          if (visionText) {
            extractedText = visionText;
            extractionMethod = 'ocr';
            ocrEngine = 'gemini';
          }
        }
        if (!extractedText) {
          // Tesseract downloads its language data on first use; never let that block forever.
          const ocr = await withTimeout(runOcr(buffer), 120_000, 'Tesseract OCR').catch(() => ({
            text: '',
            confidence: 0,
          }));
          if (ocr.text) {
            extractedText = ocr.text;
            extractionMethod = 'ocr';
            ocrConfidence = ocr.confidence;
            ocrEngine = 'tesseract';
          }
        }
      }
    }

    const truncatedText = extractedText.slice(0, MAX_TEXT_CHARS);

    return NextResponse.json({
      fileName,
      fileType: ext.toUpperCase(),
      mimeType: file.type || 'application/octet-stream',
      fileSizeBytes: buffer.length,
      sha256,
      extractedText: truncatedText,
      extractionMethod,
      ocrConfidence,
      ocrEngine,
      exifDate,
      dHash,
      scannedPdfDetected,
      truncated: extractedText.length > MAX_TEXT_CHARS,
    });
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Unexpected file extraction error.';
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
