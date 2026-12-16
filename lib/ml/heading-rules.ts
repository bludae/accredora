/**
 * Heading Rules for Document Type (from scratch)
 * ----------------------------------------------
 * Real college documents usually say what they are in their first lines: "CIRCULAR No. ...",
 * "MEMORANDUM OF UNDERSTANDING", "Minutes of the IQAC Meeting", "CERTIFICATE OF PARTICIPATION".
 *
 * The ML classifiers are trained on synthetic examples, so a real document with different
 * wording can get a low-confidence prediction. When that happens, the classify route asks these
 * rules for a second, explainable answer. They only read the heading zone (the title and the
 * first few lines), so a circular that merely mentions "certificate" in its body is not misread.
 */

import type { EvidenceDocumentClass } from '@/lib/types';

interface HeadingRule {
  label: EvidenceDocumentClass;
  pattern: RegExp;
}

/** Most specific first: "Minutes" before "Report", "Certificate of …" before generic words. */
const RULES: HeadingRule[] = [
  { label: 'mou', pattern: /\bmemorandum\s+of\s+understanding\b|\bm\.?o\.?u\b/i },
  { label: 'meeting_minutes', pattern: /\bminutes\s+of\b|\bminutes\b.*\bmeeting\b|\bmeeting\s+minutes\b/i },
  { label: 'certificate', pattern: /\bcertificate\s+of\s+(participation|appreciation|merit|completion|achievement|attendance)\b|\bthis\s+is\s+to\s+certify\b/i },
  { label: 'circular_notice', pattern: /\bcircular\b|\bnotice\b|\bariyippu\b/i },
  { label: 'feedback_form', pattern: /\bfeedback\s+(form|responses?|survey|analysis|summary)\b|\brating\s*\(1\s*-\s*5\)/i },
  { label: 'achievement_report', pattern: /\bachievement\s+report\b|\brank\s+holders?\b|\bprize\s+winners?\b/i },
  { label: 'workshop_report', pattern: /\b(workshop|seminar|webinar|fdp|training)\s+report\b|\breport\s+on\s+(the\s+)?(workshop|seminar|webinar|fdp)\b/i },
  { label: 'activity_report', pattern: /\bactivity\s+report\b|\b(nss|ncc|extension)\b.*\b(activity|rally|camp|drive)\b|^\s*activity\s*:/i },
  { label: 'event_report', pattern: /\bevent\s+report\b|\breport\s+on\s+the\b/i },
];

export interface HeadingRuleMatch {
  label: EvidenceDocumentClass;
  /** The heading line that triggered the rule, shown to staff as the reason. */
  cue: string;
}

/** Title plus the first `maxLines` non-empty lines of the text. */
export function headingZone(title: string, text: string, maxLines = 8): string[] {
  const lines = text
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter((l) => l.length > 0 && !/^---\s*sheet:/i.test(l))
    .slice(0, maxLines);
  return [title.trim(), ...lines].filter(Boolean);
}

/** Returns the document type named by the heading zone, or null if nothing clear is found. */
export function classifyByHeading(title: string, text: string): HeadingRuleMatch | null {
  const zone = headingZone(title, text);
  for (const rule of RULES) {
    const line = zone.find((l) => rule.pattern.test(l));
    if (line) return { label: rule.label, cue: line.slice(0, 120) };
  }
  return null;
}

const TITLE_KEYS = /^(event|title|programme|program|activity|subject|topic|name of (the )?(event|programme|activity))\s*[:\-–]\s*(.{5,120})$/i;
const NOT_A_TITLE = /(college|university|affiliated|department of|accredited|kozhikode|mampetta|^date\b|^ref\b|^no\.|^sl\.? ?no|^---)/i;

function tidyCase(line: string): string {
  const letters = line.replace(/[^A-Za-z]/g, '');
  if (letters.length > 3 && letters === letters.toUpperCase()) {
    // "MEMORANDUM OF UNDERSTANDING" -> "Memorandum of Understanding"
    const small = new Set(['of', 'and', 'the', 'for', 'in', 'on', 'to', 'a', 'an', 'with', 'by']);
    return line
      .toLowerCase()
      .split(/\s+/)
      .map((w, i) => (i > 0 && small.has(w) ? w : w.charAt(0).toUpperCase() + w.slice(1)))
      .join(' ')
      .replace(/\b(Iqac|Nss|Ncc|Mou|Naac|Bca|Fdp)\b/g, (m) => m.toUpperCase());
  }
  return line;
}

/**
 * Suggests a human-friendly document title from the extracted text: a labelled line such as
 * "Event: National Seminar on AI" first, otherwise the first heading line that is not the
 * college letterhead. Returns '' when nothing suitable is found.
 */
export function suggestDocumentTitle(text: string): string {
  const lines = text
    .split(/\r?\n/)
    .map((l) => l.trim().replace(/[,;\s]+$/, ''))
    .filter(Boolean)
    // Spreadsheet header rows ("Name,Class,Rating,...") are not titles.
    .filter((l) => (l.match(/,/g) || []).length < 3)
    .slice(0, 15);
  for (const line of lines) {
    const m = line.match(TITLE_KEYS);
    if (m) return tidyCase(m[4].trim().replace(/[.,;]+$/, ''));
  }
  const heading = lines.find(
    (l) => l.length >= 6 && l.length <= 100 && !NOT_A_TITLE.test(l) && !/:\s*\S/.test(l) && /[A-Za-z]{3,}/.test(l)
  );
  return heading ? tidyCase(heading.replace(/[.,;]+$/, '')) : '';
}
