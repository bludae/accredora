/**
 * Report helpers shared by the browser and the server:
 *  - which template fields are the title, the short details and the long sections;
 *  - turning a filled report into plain text and reading a report's text back into sections;
 *  - the basic checks a report must pass before it is sent to a reviewer.
 * Everything here is plain TypeScript with no network calls, so it is easy to unit-test.
 */
import type { EvidenceTemplate, TemplateField } from './types';

export type ReportValues = Record<string, string>;

export function titleField(template: EvidenceTemplate): TemplateField | undefined {
  return template.fields.find((f) => f.type === 'text');
}

/** Long-text fields (Objectives, Description, Outcomes ...) in template order. */
export function sectionFields(template: EvidenceTemplate): TemplateField[] {
  return template.fields.filter((f) => f.type === 'textarea');
}

/** Short fields other than the title (date, venue, organiser ...). */
export function detailFields(template: EvidenceTemplate): TemplateField[] {
  const title = titleField(template);
  return template.fields.filter(
    (f) => f !== title && f.type !== 'textarea' && f.type !== 'photo-list'
  );
}

export function reportHeading(template: EvidenceTemplate): string {
  return (template.reportHeading || `REPORT: ${template.name}`).trim().toUpperCase();
}

/** "1. To ...", "• To ...", "- To ..." -> "To ..." ; one item per line, empty lines dropped. */
export function splitListItems(text: string): string[] {
  return String(text || '')
    .split(/\r?\n/)
    .map((line) =>
      line
        .replace(/^\s*(?:[-*•▪◦·]|\d{1,2}[.)]|[a-z][.)]|\(\d{1,2}\))\s+/i, '')
        .trim()
    )
    .filter(Boolean);
}

const LIST_MARKER = /^\s*(?:[-*•▪◦·]|\d{1,2}[.)]|[a-z][.)]|\(\d{1,2}\))\s+/i;

/**
 * List items from a file's text. PDFs wrap long items onto the next line, so when the
 * list uses numbers or bullets, a line without one belongs to the item above it.
 */
export function joinWrappedListLines(lines: string[]): string[] {
  const clean = lines.map((l) => l.trim()).filter(Boolean);
  if (!clean.some((l) => LIST_MARKER.test(l))) return splitListItems(clean.join('\n'));
  const items: string[] = [];
  for (const line of clean) {
    if (LIST_MARKER.test(line) || items.length === 0) items.push(line.replace(LIST_MARKER, '').trim());
    else items[items.length - 1] = `${items[items.length - 1]} ${line}`;
  }
  return items.map((i) => i.replace(/\s+/g, ' ').trim()).filter(Boolean);
}

/** Shows ISO dates (YYYY-MM-DD from date inputs) as DD/MM/YYYY. */
export function formatFieldValue(field: Pick<TemplateField, 'type'>, raw: unknown): string {
  const value = String(raw ?? '').trim();
  if (field.type === 'date') {
    const m = value.match(/^(\d{4})-(\d{2})-(\d{2})$/);
    if (m) return `${m[3]}/${m[2]}/${m[1]}`;
  }
  return value;
}

/** Turns letterhead text like "A | B | C" into ["A", "B", "C"]. */
export function splitPipes(text: string | undefined): string[] {
  return String(text || '')
    .split('|')
    .map((s) => s.trim())
    .filter(Boolean);
}

/** The report as plain text, in the same order as the printed document. */
export function reportToPlainText(template: EvidenceTemplate, values: ReportValues): string {
  const lines: string[] = [];
  lines.push(template.headerTitle, ...splitPipes(template.headerSubtitle), '');
  lines.push(reportHeading(template));
  const title = titleField(template);
  if (title) lines.push(String(values[title.name] || '').trim());
  for (const f of detailFields(template)) {
    if (f.showInReport && values[f.name]) lines.push(`${f.label}: ${formatFieldValue(f, values[f.name])}`);
  }
  for (const f of sectionFields(template)) {
    lines.push('', `${f.label}:`);
    const raw = String(values[f.name] || '').trim();
    if (f.format === 'numbered') {
      splitListItems(raw).forEach((item, i) => lines.push(`${i + 1}. ${item}`));
    } else if (f.format === 'bullets') {
      splitListItems(raw).forEach((item) => lines.push(`- ${item}`));
    } else {
      lines.push(raw);
    }
  }
  return lines.join('\n').trim();
}

function escapeRegExp(s: string): string {
  return s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

/** Words that also mark a section heading ("Objective", "Aims" for "Objectives" ...). */
const HEADING_ALIASES: Record<string, string[]> = {
  objectives: ['objectives?', 'aims?', 'aims? and objectives?', 'purpose'],
  description: ['description', 'report', 'event description', 'summary', 'proceedings'],
  outcomes: ['outcomes?', 'outcome of the (?:event|programme|program)', 'results?', 'impact', 'conclusion'],
};

function headingPattern(field: TemplateField): RegExp {
  const words = [escapeRegExp(field.label.trim())];
  const alias = HEADING_ALIASES[field.name.toLowerCase()];
  if (alias) words.push(...alias);
  // A heading is a line that is only the heading word(s), optionally followed by ":".
  return new RegExp(`^\\s*(?:${words.join('|')})\\s*:?\\s*$`, 'i');
}

/**
 * Reads a report's text back into its sections, using the template's section labels as
 * headings. Works for reports made in ACCREDORA and for uploaded reports that use the
 * same headings. Sections that are not found come back as "".
 */
export function parseReportText(template: EvidenceTemplate, text: string): ReportValues {
  const lines = String(text || '').split(/\r?\n/);
  const sections = sectionFields(template);
  const patterns = sections.map((f) => headingPattern(f));
  const values: ReportValues = {};
  const starts: Array<{ field: TemplateField; line: number }> = [];

  lines.forEach((line, i) => {
    const idx = patterns.findIndex((p) => p.test(line));
    if (idx >= 0 && !starts.some((s) => s.field === sections[idx])) {
      starts.push({ field: sections[idx], line: i });
    }
  });
  starts.sort((a, b) => a.line - b.line);

  // Lines that repeat on every page (letterhead, footer) and headings that end the last
  // section ("Photographs:", "Annexures") are not part of any section's text.
  const pageFurniture = new Set(
    [
      template.headerTitle,
      ...splitPipes(template.headerSubtitle),
      ...splitPipes(template.footerText).flatMap((part) => part.split(';')),
    ].map((x) => x.trim().toLowerCase())
  );
  const STOP = /^\s*(photographs?|photos|annexures?|signature|coordinator\s+signature)\b[^a-z]*$/i;

  starts.forEach((s, k) => {
    let end = k + 1 < starts.length ? starts[k + 1].line : lines.length;
    const stop = lines.findIndex((l, i) => i > s.line && i < end && STOP.test(l));
    if (stop >= 0) end = stop;
    const body = lines
      .slice(s.line + 1, end)
      .map((l) => l.trim())
      .filter((l) => !pageFurniture.has(l.toLowerCase()));
    if (s.field.format === 'paragraph' || !s.field.format) {
      values[s.field.name] = body.filter(Boolean).join(' ').replace(/\s+/g, ' ').trim();
    } else {
      values[s.field.name] = joinWrappedListLines(body).join('\n');
    }
  });

  // Title: the first real line after the report heading (or after the letterhead).
  const title = titleField(template);
  if (title) {
    const heading = reportHeading(template);
    const footerLines = splitPipes(template.footerText).flatMap((part) => part.split(';'));
    const letterhead = new Set(
      [template.headerTitle, ...splitPipes(template.headerSubtitle), ...footerLines].map((s) => s.trim().toLowerCase())
    );
    const firstSection = starts.length ? starts[0].line : lines.length;
    let headingLine = lines.findIndex((l) => l.trim().toUpperCase() === heading);
    if (headingLine < 0 || headingLine >= firstSection) {
      headingLine = lines.findIndex((l, i) => i < firstSection && /^\s*report\s+(of|on)\b/i.test(l));
    }
    let found = '';
    for (let i = headingLine >= 0 ? headingLine + 1 : 0; i < firstSection; i++) {
      const l = lines[i].trim();
      if (!l || letterhead.has(l.toLowerCase()) || /^report\s+(of|on)\b/i.test(l) || l.includes(':')) continue;
      // Contact details (phone numbers, web sites, e-mail, PIN codes) are never the title.
      if (/\d{6,}|\d{3,5}-\d{5,}|www\.|https?:|@|\b\d{3}\s?\d{3}\b/i.test(l)) continue;
      if (l.length > 140) break;
      found = l;
      break;
    }
    values[title.name] = found;
  }
  for (const f of sections) values[f.name] = values[f.name] || '';
  return values;
}

export interface ReportCheck {
  id: string;
  label: string;
  passed: boolean;
  /** A failed "must" check stops the report from going to the reviewer. */
  severity: 'must' | 'should';
  detail: string;
}

function wordCount(text: string): number {
  return (String(text || '').match(/[A-Za-z0-9][A-Za-z0-9'’-]*/g) || []).length;
}

const DATE_RE =
  /\b(\d{1,2}[./-]\d{1,2}[./-]\d{2,4}|\d{1,2}(?:st|nd|rd|th)?\s+(?:jan|feb|mar|apr|may|jun|jul|aug|sep|sept|oct|nov|dec)[a-z]*\.?,?\s+\d{4}|(?:jan|feb|mar|apr|may|jun|jul|aug|sep|sept|oct|nov|dec)[a-z]*\.?\s+\d{1,2}(?:st|nd|rd|th)?,?\s+\d{4})\b/i;

/**
 * The basic checks run on an uploaded report. Only text-based checks live here; the
 * duplicate and document-type checks need the server and are added by the upload page.
 */
export function checkReportText(template: EvidenceTemplate, text: string): {
  checks: ReportCheck[];
  sections: ReportValues;
} {
  const sections = parseReportText(template, text);
  const checks: ReportCheck[] = [];
  const words = wordCount(text);

  checks.push({
    id: 'readable',
    label: 'The file has readable text',
    passed: words >= 60,
    severity: 'must',
    detail:
      words >= 60
        ? `${words} words were read from the file.`
        : `Only ${words} words could be read. Upload a clearer PDF or Word file.`,
  });

  const college = template.headerTitle.trim();
  const hasCollege = college.length > 0 && text.toLowerCase().includes(college.toLowerCase());
  checks.push({
    id: 'letterhead',
    label: 'Uses the college letterhead',
    passed: hasCollege,
    severity: 'should',
    detail: hasCollege ? `"${college}" appears on the report.` : `"${college}" was not found on the report.`,
  });

  const title = titleField(template);
  if (title) {
    const t = sections[title.name];
    checks.push({
      id: 'title',
      label: 'Has an event title',
      passed: Boolean(t),
      severity: 'should',
      detail: t ? `Title: "${t}"` : 'No title line was found under the report heading.',
    });
  }

  const hasDate = DATE_RE.test(text);
  checks.push({
    id: 'date',
    label: 'Mentions the event date',
    passed: hasDate,
    severity: 'must',
    detail: hasDate ? `Date found: ${text.match(DATE_RE)?.[0]}` : 'No date like 24/11/2026 or 24 November 2026 was found.',
  });

  for (const f of sectionFields(template)) {
    const body = sections[f.name] || '';
    const isList = f.format === 'numbered' || f.format === 'bullets';
    const items = isList ? splitListItems(body).length : 0;
    const bodyWords = wordCount(body);
    const ok = isList ? items >= 2 : bodyWords >= 40;
    const present = body.length > 0;
    checks.push({
      id: `section-${f.name}`,
      label: `Has the "${f.label}" section`,
      passed: f.required ? present && ok : true,
      severity: present ? 'should' : f.required ? 'must' : 'should',
      detail: !present
        ? `No "${f.label}" heading with text under it was found.`
        : isList
          ? `${items} point${items === 1 ? '' : 's'} found${ok ? '' : ' (at least 2 expected)'}.`
          : `${bodyWords} words${ok ? '' : ' (at least 40 expected)'}.`,
    });
  }

  return { checks, sections };
}

/** True when every "must" check passed. */
export function canSendForReview(checks: ReportCheck[]): boolean {
  return checks.every((c) => c.passed || c.severity !== 'must');
}
