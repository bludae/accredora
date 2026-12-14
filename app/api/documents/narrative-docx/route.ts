import { NextRequest, NextResponse } from 'next/server';
import {
  AlignmentType,
  BorderStyle,
  Document,
  Footer,
  Header,
  HeadingLevel,
  Packer,
  PageNumber,
  Paragraph,
  Table,
  TableCell,
  TableRow,
  TextRun,
  WidthType,
} from 'docx';

export const runtime = 'nodejs';

const MAX_MARKDOWN = 60_000;

/** Turns **bold**, *italic* / _italic_ and `code` spans into styled runs. */
function inlineRuns(text: string, base: { bold?: boolean; size?: number } = {}): TextRun[] {
  const runs: TextRun[] = [];
  const re = /(\*\*[^*]+\*\*|__[^_]+__|\*[^*\s][^*]*\*|_[^_\s][^_]*_|`[^`]+`)/g;
  let last = 0;
  for (const m of text.matchAll(re)) {
    if (m.index! > last) runs.push(new TextRun({ text: text.slice(last, m.index), ...base }));
    const tok = m[0];
    if (tok.startsWith('**') || tok.startsWith('__')) {
      runs.push(new TextRun({ text: tok.slice(2, -2), ...base, bold: true }));
    } else if (tok.startsWith('`')) {
      runs.push(new TextRun({ text: tok.slice(1, -1), ...base, font: 'Consolas' }));
    } else {
      runs.push(new TextRun({ text: tok.slice(1, -1), ...base, italics: true }));
    }
    last = m.index! + tok.length;
  }
  if (last < text.length) runs.push(new TextRun({ text: text.slice(last), ...base }));
  return runs.length ? runs : [new TextRun({ text: '', ...base })];
}

function splitRow(line: string): string[] {
  return line
    .trim()
    .replace(/^\|/, '')
    .replace(/\|$/, '')
    .split('|')
    .map((c) => c.trim());
}

function buildTable(rows: string[]): Table {
  const data = rows.filter((r) => !/^\|?\s*:?-{2,}/.test(r.trim())).map(splitRow);
  const cols = Math.max(...data.map((r) => r.length));
  const border = { style: BorderStyle.SINGLE, size: 4, color: 'CBD5E1' };
  return new Table({
    width: { size: 100, type: WidthType.PERCENTAGE },
    borders: { top: border, bottom: border, left: border, right: border, insideHorizontal: border, insideVertical: border },
    rows: data.map(
      (cells, rowIndex) =>
        new TableRow({
          tableHeader: rowIndex === 0,
          children: Array.from({ length: cols }, (_, i) =>
            new TableCell({
              shading: rowIndex === 0 ? { fill: 'F1F5F9' } : undefined,
              margins: { top: 60, bottom: 60, left: 80, right: 80 },
              children: [new Paragraph({ children: inlineRuns(cells[i] || '', { size: 18, bold: rowIndex === 0 }) })],
            })
          ),
        })
    ),
  });
}

/** Small Markdown-to-DOCX converter for the structures the narrative generator produces. */
function markdownToBlocks(markdown: string): Array<Paragraph | Table> {
  const blocks: Array<Paragraph | Table> = [];
  const lines = markdown.replace(/\r\n/g, '\n').split('\n');
  let i = 0;
  while (i < lines.length) {
    const line = lines[i];
    const trimmed = line.trim();
    if (!trimmed) {
      i++;
      continue;
    }
    if (trimmed.startsWith('|')) {
      const tableLines: string[] = [];
      while (i < lines.length && lines[i].trim().startsWith('|')) tableLines.push(lines[i++]);
      blocks.push(buildTable(tableLines), new Paragraph({ text: '', spacing: { after: 120 } }));
      continue;
    }
    const heading = trimmed.match(/^(#{1,4})\s+(.*)$/);
    if (heading) {
      const level = heading[1].length;
      blocks.push(
        new Paragraph({
          heading: level === 1 ? HeadingLevel.HEADING_1 : level === 2 ? HeadingLevel.HEADING_2 : HeadingLevel.HEADING_3,
          spacing: { before: level === 1 ? 0 : 240, after: 120 },
          children: inlineRuns(heading[2]),
        })
      );
      i++;
      continue;
    }
    const bullet = trimmed.match(/^[-*•]\s+(.*)$/);
    if (bullet) {
      blocks.push(new Paragraph({ bullet: { level: 0 }, spacing: { after: 60 }, children: inlineRuns(bullet[1], { size: 21 }) }));
      i++;
      continue;
    }
    const numbered = trimmed.match(/^(\d{1,2})[.)]\s+(.*)$/);
    if (numbered) {
      blocks.push(
        new Paragraph({
          indent: { left: 360, hanging: 360 },
          spacing: { after: 60 },
          children: inlineRuns(`${numbered[1]}. ${numbered[2]}`, { size: 21 }),
        })
      );
      i++;
      continue;
    }
    // Plain paragraph: join following non-special lines
    const para: string[] = [trimmed];
    i++;
    while (i < lines.length) {
      const next = lines[i].trim();
      if (!next || /^(#{1,4}\s|[-*•]\s|\d{1,2}[.)]\s|\|)/.test(next)) break;
      para.push(next);
      i++;
    }
    blocks.push(
      new Paragraph({ spacing: { after: 140 }, alignment: AlignmentType.JUSTIFIED, children: inlineRuns(para.join(' '), { size: 21 }) })
    );
  }
  return blocks;
}

export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const markdown = typeof body.markdown === 'string' ? body.markdown.slice(0, MAX_MARKDOWN) : '';
    const title = typeof body.title === 'string' && body.title.trim() ? body.title.trim().slice(0, 200) : 'Criterion document';
    const institutionName =
      typeof body.institutionName === 'string' && body.institutionName.trim()
        ? body.institutionName.trim().slice(0, 200)
        : 'Don Bosco College, Mampetta, Kozhikode';
    if (markdown.trim().length < 10) {
      return NextResponse.json({ error: 'There is no document text to export yet.' }, { status: 400 });
    }

    const doc = new Document({
      title,
      creator: 'ACCREDORA',
      styles: {
        default: { document: { run: { font: 'Calibri', size: 21 } } },
      },
      sections: [
        {
          headers: {
            default: new Header({
              children: [
                new Paragraph({
                  alignment: AlignmentType.RIGHT,
                  children: [new TextRun({ text: `${institutionName} | IQAC`, size: 16, color: '64748B' })],
                }),
              ],
            }),
          },
          footers: {
            default: new Footer({
              children: [
                new Paragraph({
                  alignment: AlignmentType.CENTER,
                  children: [
                    new TextRun({ text: 'Draft prepared with ACCREDORA for IQAC review. Page ', size: 16, color: '64748B' }),
                    new TextRun({ children: [PageNumber.CURRENT], size: 16, color: '64748B' }),
                  ],
                }),
              ],
            }),
          },
          children: markdownToBlocks(markdown),
        },
      ],
    });

    const buffer = await Packer.toBuffer(doc);
    return new NextResponse(new Uint8Array(buffer), {
      status: 200,
      headers: {
        'Content-Type': 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
        'Content-Disposition': 'attachment; filename="criterion-document.docx"',
      },
    });
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Word export failed.';
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
