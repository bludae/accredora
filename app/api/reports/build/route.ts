import { NextRequest, NextResponse } from 'next/server';
import {
  AlignmentType,
  BorderStyle,
  Document,
  Footer,
  Header,
  ImageRun,
  Packer,
  Paragraph,
  TabStopType,
  Table,
  TableCell,
  TableRow,
  TextRun,
  WidthType,
} from 'docx';
import { PDFDocument, StandardFonts, rgb, type PDFFont, type PDFPage, type PDFImage } from 'pdf-lib';
import { parseTemplate } from '@/lib/server-template';
import {
  detailFields,
  formatFieldValue,
  reportHeading,
  reportToPlainText,
  sectionFields,
  splitListItems,
  splitPipes,
  titleField,
  type ReportValues,
} from '@/lib/report';

export const runtime = 'nodejs';

const FONT = 'Times New Roman';
const NAVY = '1F2A6B';
const RED = 'C8102E';

interface PhotoInput {
  name: string;
  dataUrl: string;
}

function decodeImage(dataUrl: string): { buffer: Buffer; ext: 'png' | 'jpg' } | null {
  const m = String(dataUrl || '').match(/^data:image\/(png|jpe?g);base64,(.+)$/i);
  if (!m) return null;
  const buffer = Buffer.from(m[2], 'base64');
  if (buffer.length === 0 || buffer.length > 6 * 1024 * 1024) return null;
  return { buffer, ext: m[1].toLowerCase() === 'png' ? 'png' : 'jpg' };
}

/** pdf-lib's standard fonts only cover Latin-1; replace smart quotes and drop the rest. */
function pdfSafe(text: string): string {
  return String(text || '')
    .replace(/[‘’]/g, "'")
    .replace(/[“”]/g, '"')
    .replace(/[–—]/g, '-')
    .replace(/[•▪]/g, '-')
    .replace(/[^\x20-\x7E\xA0-\xFF\n]/g, '');
}

function readValues(input: unknown): ReportValues {
  const out: ReportValues = {};
  if (typeof input !== 'object' || input === null) return out;
  for (const [k, v] of Object.entries(input as Record<string, unknown>).slice(0, 60)) {
    if (typeof v === 'string') out[k.slice(0, 60)] = v.slice(0, 8000);
  }
  return out;
}

/* ----------------------------- DOCX ----------------------------- */

function run(text: string, opts: { bold?: boolean; underline?: boolean; size?: number; color?: string } = {}) {
  return new TextRun({
    text,
    font: FONT,
    bold: opts.bold,
    underline: opts.underline ? {} : undefined,
    size: opts.size ?? 24,
    color: opts.color,
  });
}

function buildDocx(
  template: NonNullable<ReturnType<typeof parseTemplate>>,
  values: ReportValues,
  photos: Array<{ buffer: Buffer; ext: 'png' | 'jpg' }>,
  logo: { buffer: Buffer; ext: 'png' | 'jpg' } | null
) {
  const subtitle = splitPipes(template.headerSubtitle);
  const headerChildren: Paragraph[] = [
    new Paragraph({
      alignment: AlignmentType.CENTER,
      children: [
        ...(logo
          ? [new ImageRun({ data: logo.buffer, type: logo.ext, transformation: { width: 56, height: 56 } }), run('  ')]
          : []),
        run(template.headerTitle, { bold: true, size: 40, color: NAVY }),
      ],
    }),
    ...subtitle.map(
      (line, i) =>
        new Paragraph({
          alignment: AlignmentType.CENTER,
          border: i === subtitle.length - 1 ? { bottom: { style: BorderStyle.SINGLE, size: 12, color: RED, space: 4 } } : undefined,
          children: [run(line, { bold: i === 0, size: i === 0 ? 18 : 14, color: i === 0 ? NAVY : '333333' })],
        })
    ),
  ];

  const footerParts = splitPipes(template.footerText);
  const footer = new Footer({
    children: [
      new Paragraph({ border: { top: { style: BorderStyle.SINGLE, size: 12, color: RED, space: 4 } }, children: [] }),
      new Table({
        width: { size: 100, type: WidthType.PERCENTAGE },
        borders: {
          top: { style: BorderStyle.NONE, size: 0, color: 'FFFFFF' },
          bottom: { style: BorderStyle.NONE, size: 0, color: 'FFFFFF' },
          left: { style: BorderStyle.NONE, size: 0, color: 'FFFFFF' },
          right: { style: BorderStyle.NONE, size: 0, color: 'FFFFFF' },
          insideHorizontal: { style: BorderStyle.NONE, size: 0, color: 'FFFFFF' },
          insideVertical: { style: BorderStyle.NONE, size: 0, color: 'FFFFFF' },
        },
        rows: [
          new TableRow({
            children: (footerParts.length ? footerParts : ['']).map(
              (part, i, arr) =>
                new TableCell({
                  width: { size: Math.floor(100 / arr.length), type: WidthType.PERCENTAGE },
                  children: part.split(';').map(
                    (piece) =>
                      new Paragraph({
                        alignment: i === 0 ? AlignmentType.LEFT : i === arr.length - 1 ? AlignmentType.RIGHT : AlignmentType.CENTER,
                        children: [run(piece.trim(), { size: 15, color: i === 0 ? RED : '333333', bold: i === 0 })],
                      })
                  ),
                })
            ),
          }),
        ],
      }),
    ],
  });

  const body: Array<Paragraph | Table> = [
    new Paragraph({
      alignment: AlignmentType.CENTER,
      spacing: { before: 120, after: 120 },
      children: [run(reportHeading(template), { bold: true, underline: true })],
    }),
  ];
  const title = titleField(template);
  if (title && values[title.name]) {
    body.push(
      new Paragraph({
        alignment: AlignmentType.CENTER,
        spacing: { after: 240 },
        children: [run(values[title.name].trim(), { bold: true })],
      })
    );
  }
  for (const f of detailFields(template)) {
    if (!f.showInReport || !values[f.name]) continue;
    body.push(
      new Paragraph({
        spacing: { after: 60 },
        children: [run(`${f.label}: `, { bold: true }), run(formatFieldValue(f, values[f.name]))],
      })
    );
  }

  for (const f of sectionFields(template)) {
    const raw = String(values[f.name] || '').trim();
    if (!raw) continue;
    body.push(
      new Paragraph({
        spacing: { before: 240, after: 160 },
        children: [run(`${f.label}${f.format === 'paragraph' || !f.format ? '' : ':'}`, { bold: true, underline: true })],
      })
    );
    if (f.format === 'numbered' || f.format === 'bullets') {
      splitListItems(raw).forEach((item, i) => {
        body.push(
          new Paragraph({
            alignment: AlignmentType.JUSTIFIED,
            indent: { left: 720, hanging: 360 },
            spacing: { after: 140, line: 360 },
            children: [run(`${f.format === 'numbered' ? `${i + 1}.` : '-'}\t${item}`)],
            tabStops: [{ type: TabStopType.LEFT, position: 720 }],
          })
        );
      });
    } else {
      for (const para of raw.split(/\n{2,}/)) {
        body.push(
          new Paragraph({
            alignment: AlignmentType.JUSTIFIED,
            spacing: { after: 160, line: 360 },
            children: [run(para.replace(/\s*\n\s*/g, ' '))],
          })
        );
      }
    }
  }

  if (photos.length) {
    body.push(
      new Paragraph({ spacing: { before: 240, after: 160 }, children: [run('Photographs:', { bold: true, underline: true })] })
    );
    for (const p of photos) {
      body.push(
        new Paragraph({
          alignment: AlignmentType.CENTER,
          spacing: { after: 160 },
          children: [new ImageRun({ data: p.buffer, type: p.ext, transformation: { width: 400, height: 250 } })],
        })
      );
    }
  }

  return new Document({
    styles: { default: { document: { run: { font: FONT, size: 24 } } } },
    sections: [
      {
        properties: { page: { margin: { top: 2000, bottom: 1500, left: 1440, right: 1440 } } },
        headers: { default: new Header({ children: headerChildren }) },
        footers: { default: footer },
        children: body,
      },
    ],
  });
}

/* ----------------------------- PDF ----------------------------- */

const A4: [number, number] = [595.28, 841.89];
const MARGIN_X = 72;
const TOP_Y = 700; // body starts below the letterhead
const BOTTOM_Y = 90; // body stops above the footer

interface PdfCtx {
  doc: PDFDocument;
  page: PDFPage;
  y: number;
  regular: PDFFont;
  bold: PDFFont;
  template: NonNullable<ReturnType<typeof parseTemplate>>;
  logo: PDFImage | null;
}

const hex = (h: string) => rgb(parseInt(h.slice(0, 2), 16) / 255, parseInt(h.slice(2, 4), 16) / 255, parseInt(h.slice(4, 6), 16) / 255);

function drawCentered(page: PDFPage, text: string, y: number, font: PDFFont, size: number, color = rgb(0, 0, 0)) {
  const t = pdfSafe(text);
  const w = font.widthOfTextAtSize(t, size);
  page.drawText(t, { x: (A4[0] - w) / 2, y, size, font, color });
  return w;
}

function drawLetterheadAndFooter(ctx: PdfCtx, page: PDFPage) {
  const { template, regular, bold, logo } = ctx;
  let y = 790;
  const title = pdfSafe(template.headerTitle);
  const titleSize = 24;
  const titleW = bold.widthOfTextAtSize(title, titleSize);
  const logoSize = 46;
  const blockW = titleW + (logo ? logoSize + 10 : 0);
  const startX = (A4[0] - blockW) / 2;
  if (logo) page.drawImage(logo, { x: startX, y: y - 30, width: logoSize, height: logoSize });
  page.drawText(title, { x: startX + (logo ? logoSize + 10 : 0), y: y - 8, size: titleSize, font: bold, color: hex(NAVY) });
  y -= 24;
  splitPipes(template.headerSubtitle).forEach((line, i) => {
    drawCentered(page, line, y, i === 0 ? bold : regular, i === 0 ? 9.5 : 7.5, i === 0 ? hex(NAVY) : rgb(0.2, 0.2, 0.2));
    y -= i === 0 ? 11 : 9;
  });
  page.drawLine({ start: { x: MARGIN_X - 20, y: y + 2 }, end: { x: A4[0] - MARGIN_X + 20, y: y + 2 }, thickness: 1.2, color: hex(RED) });

  // Footer: red rule + up to three columns of contact details.
  const fy = 62;
  page.drawLine({ start: { x: MARGIN_X - 20, y: fy + 16 }, end: { x: A4[0] - MARGIN_X + 20, y: fy + 16 }, thickness: 1.2, color: hex(RED) });
  const parts = splitPipes(template.footerText);
  const colW = (A4[0] - 2 * (MARGIN_X - 20)) / Math.max(1, parts.length);
  parts.forEach((part, i) => {
    part.split(';').forEach((piece, j) => {
      const t = pdfSafe(piece.trim());
      const font = i === 0 && j === 0 ? bold : regular;
      const size = i === 0 && j === 0 ? 9 : 7.5;
      const w = font.widthOfTextAtSize(t, size);
      const colX = MARGIN_X - 20 + i * colW;
      const x = i === 0 ? colX : i === parts.length - 1 ? colX + colW - w : colX + (colW - w) / 2;
      page.drawText(t, { x, y: fy - j * 10, size, font, color: i === 0 ? hex(RED) : rgb(0.2, 0.2, 0.2) });
    });
  });
}

function newPage(ctx: PdfCtx) {
  ctx.page = ctx.doc.addPage(A4);
  drawLetterheadAndFooter(ctx, ctx.page);
  ctx.y = TOP_Y;
}

function ensure(ctx: PdfCtx, needed: number) {
  if (ctx.y - needed < BOTTOM_Y) newPage(ctx);
}

function wrap(text: string, font: PDFFont, size: number, width: number): string[] {
  const words = pdfSafe(text).split(/\s+/).filter(Boolean);
  const lines: string[] = [];
  let cur = '';
  for (const w of words) {
    const next = cur ? `${cur} ${w}` : w;
    if (font.widthOfTextAtSize(next, size) <= width || !cur) cur = next;
    else {
      lines.push(cur);
      cur = w;
    }
  }
  if (cur) lines.push(cur);
  return lines;
}

/** Draws a justified block (the last line is left-aligned, like Word). */
function drawJustified(ctx: PdfCtx, text: string, x: number, width: number, size = 12, lineGap = 18) {
  const lines = wrap(text, ctx.regular, size, width);
  lines.forEach((line, i) => {
    ensure(ctx, lineGap);
    const words = line.split(' ');
    const isLast = i === lines.length - 1;
    if (isLast || words.length < 2) {
      ctx.page.drawText(line, { x, y: ctx.y, size, font: ctx.regular });
    } else {
      const wordsW = words.reduce((s, w) => s + ctx.regular.widthOfTextAtSize(w, size), 0);
      const gap = (width - wordsW) / (words.length - 1);
      let cx = x;
      for (const w of words) {
        ctx.page.drawText(w, { x: cx, y: ctx.y, size, font: ctx.regular });
        cx += ctx.regular.widthOfTextAtSize(w, size) + gap;
      }
    }
    ctx.y -= lineGap;
  });
}

function drawUnderlined(ctx: PdfCtx, text: string, x: number, size = 12, center = false) {
  const t = pdfSafe(text);
  const w = ctx.bold.widthOfTextAtSize(t, size);
  const dx = center ? (A4[0] - w) / 2 : x;
  ctx.page.drawText(t, { x: dx, y: ctx.y, size, font: ctx.bold });
  ctx.page.drawLine({ start: { x: dx, y: ctx.y - 2 }, end: { x: dx + w, y: ctx.y - 2 }, thickness: 0.8 });
}

async function buildPdf(
  template: NonNullable<ReturnType<typeof parseTemplate>>,
  values: ReportValues,
  photos: Array<{ buffer: Buffer; ext: 'png' | 'jpg' }>,
  logo: { buffer: Buffer; ext: 'png' | 'jpg' } | null
) {
  const doc = await PDFDocument.create();
  const regular = await doc.embedFont(StandardFonts.TimesRoman);
  const bold = await doc.embedFont(StandardFonts.TimesRomanBold);
  let logoImg: PDFImage | null = null;
  if (logo) {
    try {
      logoImg = logo.ext === 'png' ? await doc.embedPng(logo.buffer) : await doc.embedJpg(logo.buffer);
    } catch {
      logoImg = null;
    }
  }
  const ctx = { doc, regular, bold, template, logo: logoImg, y: TOP_Y } as PdfCtx;
  newPage(ctx);
  const width = A4[0] - 2 * MARGIN_X;

  drawUnderlined(ctx, reportHeading(template), 0, 12, true);
  ctx.y -= 22;
  const title = titleField(template);
  if (title && values[title.name]) {
    for (const line of wrap(values[title.name], bold, 12, width)) {
      drawCentered(ctx.page, line, ctx.y, bold, 12);
      ctx.y -= 16;
    }
    ctx.y -= 14;
  }
  for (const f of detailFields(template)) {
    if (!f.showInReport || !values[f.name]) continue;
    ensure(ctx, 18);
    const label = pdfSafe(`${f.label}: `);
    ctx.page.drawText(label, { x: MARGIN_X, y: ctx.y, size: 12, font: bold });
    ctx.page.drawText(pdfSafe(formatFieldValue(f, values[f.name])).slice(0, 90), {
      x: MARGIN_X + bold.widthOfTextAtSize(label, 12),
      y: ctx.y,
      size: 12,
      font: regular,
    });
    ctx.y -= 18;
  }

  for (const f of sectionFields(template)) {
    const raw = String(values[f.name] || '').trim();
    if (!raw) continue;
    ensure(ctx, 60);
    ctx.y -= 10;
    const isList = f.format === 'numbered' || f.format === 'bullets';
    drawUnderlined(ctx, `${f.label}${isList ? ':' : ''}`, MARGIN_X);
    ctx.y -= 24;
    if (isList) {
      splitListItems(raw).forEach((item, i) => {
        ensure(ctx, 18);
        const marker = f.format === 'numbered' ? `${i + 1}.` : '-';
        ctx.page.drawText(marker, { x: MARGIN_X + 10, y: ctx.y, size: 12, font: regular });
        drawJustified(ctx, item, MARGIN_X + 34, width - 34);
        ctx.y -= 6;
      });
    } else {
      for (const para of raw.split(/\n{2,}/)) {
        drawJustified(ctx, para.replace(/\s*\n\s*/g, ' '), MARGIN_X, width);
        ctx.y -= 8;
      }
    }
  }

  if (photos.length) {
    // Keep the heading on the same page as the first photo.
    ensure(ctx, 60 + 240);
    ctx.y -= 10;
    drawUnderlined(ctx, 'Photographs:', MARGIN_X);
    ctx.y -= 20;
    for (const p of photos) {
      try {
        const img = p.ext === 'png' ? await doc.embedPng(p.buffer) : await doc.embedJpg(p.buffer);
        const s = img.scaleToFit(width, 240);
        ensure(ctx, s.height + 16);
        ctx.page.drawImage(img, { x: (A4[0] - s.width) / 2, y: ctx.y - s.height, width: s.width, height: s.height });
        ctx.y -= s.height + 16;
      } catch {
        // skip images pdf-lib cannot read
      }
    }
  }
  return doc.save();
}

/**
 * POST { template, values, photos?: [{name, dataUrl}] }
 * -> { docxBase64, pdfBase64, fileNameBase, text }
 */
export async function POST(req: NextRequest) {
  let body: Record<string, unknown>;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: 'Send the request as JSON.' }, { status: 400 });
  }
  const template = parseTemplate(body.template);
  if (!template) return NextResponse.json({ error: 'A valid report template is required.' }, { status: 400 });
  const values = readValues(body.values);
  const title = titleField(template);
  if (title && !String(values[title.name] || '').trim()) {
    return NextResponse.json({ error: `Fill in "${title.label}" first.` }, { status: 400 });
  }

  const photos = (Array.isArray(body.photos) ? (body.photos as PhotoInput[]) : [])
    .slice(0, 6)
    .map((p) => decodeImage(p?.dataUrl))
    .filter((p): p is { buffer: Buffer; ext: 'png' | 'jpg' } => p !== null);
  const logo = template.logoDataUrl ? decodeImage(template.logoDataUrl) : null;

  try {
    const docx = await Packer.toBuffer(buildDocx(template, values, photos, logo));
    const pdf = await buildPdf(template, values, photos, logo);
    const fileNameBase =
      `${template.name}_${title ? values[title.name] : ''}`
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, '_')
        .replace(/^_|_$/g, '')
        .slice(0, 70) || 'report';
    return NextResponse.json({
      docxBase64: Buffer.from(docx).toString('base64'),
      pdfBase64: Buffer.from(pdf).toString('base64'),
      fileNameBase,
      text: reportToPlainText(template, values),
    });
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Could not build the report.';
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
