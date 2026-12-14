import { NextRequest, NextResponse } from 'next/server';
import {
  AlignmentType,
  BorderStyle,
  Document,
  Footer,
  Header,
  HeadingLevel,
  ImageRun,
  Packer,
  Paragraph,
  Table,
  TableCell,
  TableRow,
  TextRun,
  WidthType,
} from 'docx';
import { PDFDocument, StandardFonts, rgb } from 'pdf-lib';
import type { EvidenceTemplate } from '@/lib/types';

export const runtime = 'nodejs';

interface AnnexureInput {
  fileName: string;
  fileType?: string;
}

interface UploadedPhotoInput {
  name: string;
  dataUrl: string;
  caption?: string;
}

function decodeDataUrl(dataUrl: string): { buffer: Buffer; ext: 'png' | 'jpg' } | null {
  const match = dataUrl.match(/^data:image\/(png|jpe?g);base64,(.+)$/i);
  if (!match) return null;
  const rawExt = match[1].toLowerCase();
  const ext: 'png' | 'jpg' = rawExt === 'png' ? 'png' : 'jpg';
  try {
    const buffer = Buffer.from(match[2], 'base64');
    if (buffer.length === 0 || buffer.length > 6 * 1024 * 1024) return null;
    return { buffer, ext };
  } catch {
    return null;
  }
}

/** Shows ISO dates (YYYY-MM-DD, as stored by date inputs) in the Indian DD/MM/YYYY style. */
function formatFieldValue(field: { type: string }, raw: unknown): string {
  const value = String(raw ?? '').trim();
  if (field.type === 'date') {
    const m = value.match(/^(\d{4})-(\d{2})-(\d{2})$/);
    if (m) return `${m[3]}/${m[2]}/${m[1]}`;
  }
  return value;
}

function sanitizePdfText(text: string): string {
  // StandardFonts.Helvetica supports WinAnsi; replace non-ASCII punctuation cleanly
  return text
    .replace(/[\u2018\u2019]/g, "'")
    .replace(/[\u201C\u201D]/g, '"')
    .replace(/[\u2013\u2014]/g, '-')
    .replace(/[^\x20-\x7E\n]/g, ' ');
}

function wrapTextLines(text: string, maxChars: number): string[] {
  const out: string[] = [];
  for (const rawLine of sanitizePdfText(text).split('\n')) {
    const words = rawLine.trim().split(/\s+/).filter(Boolean);
    if (words.length === 0) {
      out.push('');
      continue;
    }
    let current = '';
    for (const w of words) {
      if ((current + ' ' + w).trim().length <= maxChars) {
        current = (current + ' ' + w).trim();
      } else {
        if (current) out.push(current);
        current = w;
      }
    }
    if (current) out.push(current);
  }
  return out;
}

export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const template = body.template as EvidenceTemplate | undefined;
    const values = (body.values || {}) as Record<string, string>;
    const photos: UploadedPhotoInput[] = Array.isArray(body.photos)
      ? body.photos.slice(0, 6)
      : [];
    // Supporting files staff uploaded for this programme (circular, attendance, brochure ...).
    // Only names/types are listed in the report; the files themselves are filed as linked evidence.
    const annexures: AnnexureInput[] = Array.isArray(body.annexures)
      ? (body.annexures as unknown[])
          .filter(
            (a): a is AnnexureInput =>
              typeof a === 'object' && a !== null && typeof (a as AnnexureInput).fileName === 'string'
          )
          .slice(0, 20)
          .map((a) => ({
            fileName: a.fileName.trim().slice(0, 160),
            fileType: typeof a.fileType === 'string' ? a.fileType.trim().slice(0, 12).toUpperCase() : undefined,
          }))
          .filter((a) => a.fileName.length > 0)
      : [];
    const annexureLines = annexures.map(
      (a, i) => `Annexure ${i + 1}: ${a.fileName}${a.fileType ? ` (${a.fileType})` : ''}`
    );
    const department =
      typeof body.department === 'string' && body.department.trim()
        ? body.department.trim()
        : values.department || 'IQAC';
    const criterionCode =
      typeof body.criterionCode === 'string' && body.criterionCode.trim()
        ? body.criterionCode.trim()
        : template?.defaultCriterionCode || 'C1.1';

    if (!template || !template.name || !Array.isArray(template.fields)) {
      return NextResponse.json({ error: 'Valid template payload is required.' }, { status: 400 });
    }

    const headerTitle = template.headerTitle || 'DON BOSCO COLLEGE, MAMPETTA, KOZHIKODE';
    const headerSubtitle = template.headerSubtitle || `${template.name} — NAAC IQAC Record`;
    const footerText =
      template.footerText ||
      'Don Bosco College, Mampetta, Kozhikode · Prepared via ACCREDORA for IQAC verification (Not an official NAAC certification).';

    const metaFields = template.fields.filter(
      (f) => f.type !== 'textarea' && f.type !== 'photo-list'
    );
    const bodyFields = template.fields.filter((f) => f.type === 'textarea');

    const titleValue =
      values.title ||
      values.eventTitle ||
      values.programmeTitle ||
      values.meetingTitle ||
      values.achievementTitle ||
      template.name;

    // --- 1. Build Real .DOCX ---
    const metaRows: TableRow[] = [
      new TableRow({
        children: [
          new TableCell({
            width: { size: 32, type: WidthType.PERCENTAGE },
            children: [
              new Paragraph({
                children: [new TextRun({ text: 'Document Template', bold: true, size: 20 })],
              }),
            ],
          }),
          new TableCell({
            width: { size: 68, type: WidthType.PERCENTAGE },
            children: [new Paragraph({ children: [new TextRun({ text: template.name, size: 20 })] })],
          }),
        ],
      }),
      new TableRow({
        children: [
          new TableCell({
            children: [
              new Paragraph({
                children: [new TextRun({ text: 'Department / Unit', bold: true, size: 20 })],
              }),
            ],
          }),
          new TableCell({
            children: [new Paragraph({ children: [new TextRun({ text: department, size: 20 })] })],
          }),
        ],
      }),
      new TableRow({
        children: [
          new TableCell({
            children: [
              new Paragraph({
                children: [new TextRun({ text: 'Suggested NAAC Indicator', bold: true, size: 20 })],
              }),
            ],
          }),
          new TableCell({
            children: [new Paragraph({ children: [new TextRun({ text: criterionCode, size: 20 })] })],
          }),
        ],
      }),
      ...metaFields.map(
        (field) =>
          new TableRow({
            children: [
              new TableCell({
                children: [
                  new Paragraph({
                    children: [new TextRun({ text: field.label, bold: true, size: 20 })],
                  }),
                ],
              }),
              new TableCell({
                children: [
                  new Paragraph({
                    children: [new TextRun({ text: formatFieldValue(field, values[field.name]) || '—', size: 20 })],
                  }),
                ],
              }),
            ],
          })
      ),
    ];

    const docChildren: Array<Paragraph | Table> = [
      new Paragraph({
        text: headerTitle,
        heading: HeadingLevel.HEADING_1,
        alignment: AlignmentType.CENTER,
        spacing: { after: 80 },
      }),
      new Paragraph({
        alignment: AlignmentType.CENTER,
        spacing: { after: 220 },
        children: [
          new TextRun({
            text: headerSubtitle,
            italics: true,
            size: 22,
            color: '475569',
          }),
        ],
      }),
      new Paragraph({
        text: titleValue,
        heading: HeadingLevel.HEADING_2,
        spacing: { after: 180 },
      }),
      new Table({
        width: { size: 100, type: WidthType.PERCENTAGE },
        borders: {
          top: { style: BorderStyle.SINGLE, size: 4, color: 'CBD5E1' },
          bottom: { style: BorderStyle.SINGLE, size: 4, color: 'CBD5E1' },
          left: { style: BorderStyle.SINGLE, size: 4, color: 'CBD5E1' },
          right: { style: BorderStyle.SINGLE, size: 4, color: 'CBD5E1' },
          insideHorizontal: { style: BorderStyle.SINGLE, size: 4, color: 'E2E8F0' },
          insideVertical: { style: BorderStyle.SINGLE, size: 4, color: 'E2E8F0' },
        },
        rows: metaRows,
      }),
      new Paragraph({ text: '', spacing: { after: 180 } }),
    ];

    // Add narrative body sections
    for (const field of bodyFields) {
      const content = String(values[field.name] || '').trim() || '(Not provided)';
      docChildren.push(
        new Paragraph({
          text: field.label,
          heading: HeadingLevel.HEADING_3,
          spacing: { before: 160, after: 80 },
        })
      );
      for (const paraLine of content.split('\n')) {
        docChildren.push(
          new Paragraph({
            spacing: { after: 100 },
            children: [new TextRun({ text: paraLine, size: 21 })],
          })
        );
      }
    }

    // Embed uploaded photos
    const decodedPhotos: Array<{
      name: string;
      caption: string;
      buffer: Buffer;
      ext: 'png' | 'jpg';
    }> = [];

    for (const p of photos) {
      const decoded = decodeDataUrl(p.dataUrl || '');
      if (decoded) {
        decodedPhotos.push({
          name: p.name || 'photo',
          caption: p.caption || p.name || 'Event Photograph',
          buffer: decoded.buffer,
          ext: decoded.ext,
        });
      }
    }

    if (decodedPhotos.length > 0) {
      docChildren.push(
        new Paragraph({
          text: 'Photographic Evidence',
          heading: HeadingLevel.HEADING_3,
          spacing: { before: 200, after: 120 },
        })
      );
      for (const photo of decodedPhotos) {
        docChildren.push(
          new Paragraph({
            alignment: AlignmentType.CENTER,
            spacing: { before: 80, after: 60 },
            children: [
              new ImageRun({
                data: photo.buffer,
                type: photo.ext,
                transformation: { width: 420, height: 260 },
              }),
            ],
          }),
          new Paragraph({
            alignment: AlignmentType.CENTER,
            spacing: { after: 160 },
            children: [
              new TextRun({
                text: `Figure: ${photo.caption}`,
                italics: true,
                size: 18,
                color: '475569',
              }),
            ],
          })
        );
      }
    }

    if (annexureLines.length > 0) {
      docChildren.push(
        new Paragraph({
          text: 'Supporting Documents (Annexures)',
          heading: HeadingLevel.HEADING_3,
          spacing: { before: 200, after: 120 },
        }),
        ...annexureLines.map(
          (line) =>
            new Paragraph({
              spacing: { after: 60 },
              children: [new TextRun({ text: line, size: 20 })],
            })
        )
      );
    }

    // Signature block
    docChildren.push(
      new Paragraph({ text: '', spacing: { before: 280 } }),
      new Paragraph({
        children: [
          new TextRun({
            text: 'Coordinator Signature: ________________________          Principal / IQAC Verification: ________________________',
            size: 19,
          }),
        ],
      })
    );

    const docxDocument = new Document({
      sections: [
        {
          headers: {
            default: new Header({
              children: [
                new Paragraph({
                  alignment: AlignmentType.RIGHT,
                  children: [
                    new TextRun({
                      text: `${headerTitle} | ${criterionCode}`,
                      size: 16,
                      color: '64748B',
                    }),
                  ],
                }),
              ],
            }),
          },
          footers: {
            default: new Footer({
              children: [
                new Paragraph({
                  alignment: AlignmentType.CENTER,
                  children: [new TextRun({ text: footerText, size: 16, color: '64748B' })],
                }),
              ],
            }),
          },
          children: docChildren,
        },
      ],
    });

    const docxBuffer = await Packer.toBuffer(docxDocument);

    // --- 2. Build Real .PDF via pdf-lib ---
    const pdfDoc = await PDFDocument.create();
    const fontRegular = await pdfDoc.embedFont(StandardFonts.Helvetica);
    const fontBold = await pdfDoc.embedFont(StandardFonts.HelveticaBold);

    let page = pdfDoc.addPage([595.28, 841.89]); // A4
    let cursorY = 795;
    const marginX = 48;

    const ensureSpace = (needed: number) => {
      if (cursorY - needed < 60) {
        page.drawText(sanitizePdfText(footerText).slice(0, 95), {
          x: marginX,
          y: 28,
          size: 8,
          font: fontRegular,
          color: rgb(0.4, 0.45, 0.52),
        });
        page = pdfDoc.addPage([595.28, 841.89]);
        cursorY = 795;
      }
    };

    page.drawText(sanitizePdfText(headerTitle), {
      x: marginX,
      y: cursorY,
      size: 14,
      font: fontBold,
      color: rgb(0.06, 0.09, 0.16),
    });
    cursorY -= 18;
    page.drawText(sanitizePdfText(headerSubtitle), {
      x: marginX,
      y: cursorY,
      size: 10,
      font: fontRegular,
      color: rgb(0.3, 0.35, 0.42),
    });
    cursorY -= 24;

    page.drawText(sanitizePdfText(titleValue).slice(0, 80), {
      x: marginX,
      y: cursorY,
      size: 12,
      font: fontBold,
      color: rgb(0.06, 0.09, 0.16),
    });
    cursorY -= 20;

    const metaPairs: Array<[string, string]> = [
      ['Template', template.name],
      ['Department', department],
      ['Suggested NAAC Indicator', criterionCode],
      ...metaFields.map((f): [string, string] => [f.label, formatFieldValue(f, values[f.name]) || '—']),
    ];

    for (const [label, val] of metaPairs) {
      ensureSpace(18);
      page.drawText(`${sanitizePdfText(label)}:`, {
        x: marginX,
        y: cursorY,
        size: 9.5,
        font: fontBold,
        color: rgb(0.15, 0.2, 0.28),
      });
      // Wrap long values (e.g. several resource persons) instead of cutting them off.
      const valueLines = wrapTextLines(val, 62).slice(0, 8);
      valueLines.forEach((line, idx) => {
        if (idx > 0) ensureSpace(14);
        page.drawText(line, {
          x: marginX + 165,
          y: cursorY,
          size: 9.5,
          font: fontRegular,
          color: rgb(0.1, 0.14, 0.2),
        });
        if (idx < valueLines.length - 1) cursorY -= 13;
      });
      cursorY -= 16;
    }

    cursorY -= 10;
    for (const field of bodyFields) {
      ensureSpace(34);
      page.drawText(sanitizePdfText(field.label), {
        x: marginX,
        y: cursorY,
        size: 10.5,
        font: fontBold,
        color: rgb(0.06, 0.09, 0.16),
      });
      cursorY -= 15;
      const lines = wrapTextLines(String(values[field.name] || '(Not provided)'), 84);
      for (const line of lines) {
        ensureSpace(14);
        page.drawText(line, {
          x: marginX,
          y: cursorY,
          size: 9.5,
          font: fontRegular,
          color: rgb(0.18, 0.22, 0.28),
        });
        cursorY -= 13.5;
      }
      cursorY -= 8;
    }

    for (const photo of decodedPhotos) {
      try {
        const embedded =
          photo.ext === 'png'
            ? await pdfDoc.embedPng(photo.buffer)
            : await pdfDoc.embedJpg(photo.buffer);
        const scaled = embedded.scaleToFit(380, 210);
        ensureSpace(scaled.height + 36);
        page.drawImage(embedded, {
          x: marginX,
          y: cursorY - scaled.height,
          width: scaled.width,
          height: scaled.height,
        });
        cursorY -= scaled.height + 14;
        page.drawText(sanitizePdfText(`Figure: ${photo.caption}`).slice(0, 88), {
          x: marginX,
          y: cursorY,
          size: 8.5,
          font: fontRegular,
          color: rgb(0.35, 0.4, 0.48),
        });
        cursorY -= 20;
      } catch {
        // Skip unsupported image encoding gracefully
      }
    }

    if (annexureLines.length > 0) {
      ensureSpace(34);
      cursorY -= 6;
      page.drawText('Supporting Documents (Annexures)', {
        x: marginX,
        y: cursorY,
        size: 10.5,
        font: fontBold,
        color: rgb(0.06, 0.09, 0.16),
      });
      cursorY -= 15;
      for (const line of annexureLines) {
        for (const wrapped of wrapTextLines(line, 84)) {
          ensureSpace(14);
          page.drawText(wrapped, {
            x: marginX,
            y: cursorY,
            size: 9.5,
            font: fontRegular,
            color: rgb(0.18, 0.22, 0.28),
          });
          cursorY -= 13.5;
        }
      }
    }

    // Signature block (the DOCX already had one; the PDF did not)
    ensureSpace(60);
    cursorY -= 36;
    page.drawText('Coordinator Signature: ____________________', {
      x: marginX,
      y: cursorY,
      size: 9.5,
      font: fontRegular,
      color: rgb(0.1, 0.14, 0.2),
    });
    page.drawText('Principal / IQAC Verification: ____________________', {
      x: marginX + 250,
      y: cursorY,
      size: 9.5,
      font: fontRegular,
      color: rgb(0.1, 0.14, 0.2),
    });
    cursorY -= 20;

    page.drawText(sanitizePdfText(footerText).slice(0, 95), {
      x: marginX,
      y: 28,
      size: 8,
      font: fontRegular,
      color: rgb(0.4, 0.45, 0.52),
    });

    const pdfBytes = await pdfDoc.save();

    const slug = `${criterionCode}_${template.defaultDocumentClass}_${titleValue}`
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '_')
      .replace(/^_|_$/g, '')
      .slice(0, 64);

    const extractedText = [
      headerTitle,
      headerSubtitle,
      titleValue,
      ...metaPairs.map(([k, v]) => `${k}: ${v}`),
      ...bodyFields.map((f) => `${f.label}:\n${values[f.name] || ''}`),
      ...(annexureLines.length ? ['Supporting Documents (Annexures):', ...annexureLines] : []),
    ]
      .join('\n')
      .slice(0, 20000);

    return NextResponse.json({
      docxBase64: docxBuffer.toString('base64'),
      pdfBase64: Buffer.from(pdfBytes).toString('base64'),
      suggestedFileNameBase: slug || 'dbc_naac_evidence',
      extractedText,
    });
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Document generation failed.';
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
