/** Small browser helpers shared by the pages. */
import type { ExtractionMethod } from './types';

export interface ExtractResult {
  fileName: string;
  fileType: string;
  mimeType: string;
  fileSizeBytes: number;
  sha256: string;
  extractedText: string;
  extractionMethod: ExtractionMethod;
  ocrConfidence?: number;
  exifDate?: string;
  dHash?: string;
}

export const ACCEPTED_FILES = '.pdf,.docx,.txt,.csv,.xlsx,.jpg,.jpeg,.png,.webp';
export const ACCEPTED_REPORTS = '.pdf,.docx,.jpg,.jpeg,.png';

/** POSTs JSON and returns the JSON answer, or throws an Error with the server's message. */
export async function postJson<T>(url: string, body: unknown): Promise<T> {
  const res = await fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error((data as { error?: string }).error || `Request failed (${res.status}).`);
  return data as T;
}

/** Reads the text of a PDF, Word file, sheet or image (OCR) on the server. */
export async function extractFile(file: File): Promise<ExtractResult> {
  const form = new FormData();
  form.append('file', file);
  const res = await fetch('/api/extract', { method: 'POST', body: form });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error((data as { error?: string }).error || `Could not read ${file.name}.`);
  return data as ExtractResult;
}

export function isImage(file: File): boolean {
  return /^image\/(png|jpe?g|webp)$/i.test(file.type) || /\.(png|jpe?g|webp)$/i.test(file.name);
}

/** Shrinks a photo to at most `maxSide` pixels and returns a JPEG data URL (keeps requests small). */
export function shrinkImage(file: File, maxSide = 1400): Promise<string> {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      const scale = Math.min(1, maxSide / Math.max(img.width, img.height));
      const canvas = document.createElement('canvas');
      canvas.width = Math.round(img.width * scale);
      canvas.height = Math.round(img.height * scale);
      const ctx = canvas.getContext('2d');
      if (!ctx) return reject(new Error('Canvas is not available.'));
      ctx.fillStyle = '#fff';
      ctx.fillRect(0, 0, canvas.width, canvas.height);
      ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
      URL.revokeObjectURL(url);
      resolve(canvas.toDataURL('image/jpeg', 0.85));
    };
    img.onerror = () => {
      URL.revokeObjectURL(url);
      reject(new Error(`Could not open ${file.name} as an image.`));
    };
    img.src = url;
  });
}

export function base64ToBlob(base64: string, mime: string): Blob {
  const bin = atob(base64);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  return new Blob([bytes], { type: mime });
}

export function downloadBlob(blob: Blob, fileName: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = fileName;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 2000);
}

export const PDF_MIME = 'application/pdf';
export const DOCX_MIME = 'application/vnd.openxmlformats-officedocument.wordprocessingml.document';

export interface BuiltReport {
  docxBase64: string;
  pdfBase64: string;
  fileNameBase: string;
  text: string;
}
