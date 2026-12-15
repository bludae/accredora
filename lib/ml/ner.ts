/**
 * Rule-Based Named Entity Recognition (NER) for Indian Higher Education / NAAC Evidence
 *
 * Extracts from scratch using deterministic patterns and admin-editable college vocabularies:
 * 1. Dates in Indian & ISO formats (DD/MM/YYYY, DD-MM-YYYY, DD.MM.YYYY, DD Mon YYYY,
 *    DDth Month YYYY, Month DD, YYYY, YYYY-MM-DD) with ISO YYYY-MM-DD normalization.
 * 2. Person names prefixed by Indian/academic titles (Dr., Prof., Mr., Ms., Mrs., Fr., Sr., Adv., Rev.).
 * 3. Departments (matched from admin list + "Department of ..." pattern).
 * 4. Venues (matched from admin list + campus room/hall/lab/auditorium patterns).
 * 5. Organisations (matched from admin list + University/College/Council/Panchayath/Company patterns).
 * 6. Event / Programme names (title headers, quoted titles, and event cue phrases).
 */

import type { ExtractedEntities } from '@/lib/types';
import {
  DEFAULT_DEPARTMENTS,
  DEFAULT_ORGANISATIONS,
  DEFAULT_VENUES,
} from '@/lib/seed-data';

const MONTH_MAP: Record<string, number> = {
  jan: 1, january: 1,
  feb: 2, february: 2,
  mar: 3, march: 3,
  apr: 4, april: 4,
  may: 5,
  jun: 6, june: 6,
  jul: 7, july: 7,
  aug: 8, august: 8,
  sep: 9, sept: 9, september: 9,
  oct: 10, october: 10,
  nov: 11, november: 11,
  dec: 12, december: 12,
};

function toIsoDate(year: number, month: number, day: number): string | null {
  if (year < 1990 || year > 2050 || month < 1 || month > 12 || day < 1 || day > 31) {
    return null;
  }
  const y = String(year).padStart(4, '0');
  const m = String(month).padStart(2, '0');
  const d = String(day).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function dedupeStrings(items: string[], max = 12): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const raw of items) {
    const clean = raw.replace(/\s+/g, ' ').trim();
    if (!clean) continue;
    const key = clean.toLowerCase();
    if (!seen.has(key)) {
      seen.add(key);
      out.push(clean);
      if (out.length >= max) break;
    }
  }
  return out;
}

export interface NerOptions {
  departments?: readonly string[];
  venues?: readonly string[];
  organisations?: readonly string[];
}

export function extractIndianDates(text: string): { raw: string[]; normalized: string[] } {
  const raw: string[] = [];
  const normalized: string[] = [];

  // 1. ISO YYYY-MM-DD
  const isoRe = /\b(20\d{2}|19\d{2})-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])\b/g;
  for (const m of text.matchAll(isoRe)) {
    raw.push(m[0]);
    const iso = toIsoDate(Number(m[1]), Number(m[2]), Number(m[3]));
    if (iso) normalized.push(iso);
  }

  // 2. DD/MM/YYYY, DD-MM-YYYY, DD.MM.YYYY (Indian day-first convention)
  const dmyRe = /\b(0?[1-9]|[12]\d|3[01])[\/\-.](0?[1-9]|1[0-2])[\/\-.](20\d{2}|19\d{2})\b/g;
  for (const m of text.matchAll(dmyRe)) {
    raw.push(m[0]);
    const iso = toIsoDate(Number(m[3]), Number(m[2]), Number(m[1]));
    if (iso) normalized.push(iso);
  }

  // 3. DD(st|nd|rd|th)? Month YYYY (e.g., "15th August 2025", "4 Feb 2026")
  const dMonYRe =
    /\b(0?[1-9]|[12]\d|3[01])(?:st|nd|rd|th)?\s+(Jan(?:uary)?|Feb(?:ruary)?|Mar(?:ch)?|Apr(?:il)?|May|Jun(?:e)?|Jul(?:y)?|Aug(?:ust)?|Sep(?:t(?:ember)?)?|Oct(?:ober)?|Nov(?:ember)?|Dec(?:ember)?)[,.]?\s+(20\d{2}|19\d{2})\b/gi;
  for (const m of text.matchAll(dMonYRe)) {
    raw.push(m[0]);
    const monthNum = MONTH_MAP[m[2].toLowerCase()];
    const iso = monthNum ? toIsoDate(Number(m[3]), monthNum, Number(m[1])) : null;
    if (iso) normalized.push(iso);
  }

  // 4. Month DD, YYYY (e.g., "August 15, 2025")
  const monDYRe =
    /\b(Jan(?:uary)?|Feb(?:ruary)?|Mar(?:ch)?|Apr(?:il)?|May|Jun(?:e)?|Jul(?:y)?|Aug(?:ust)?|Sep(?:t(?:ember)?)?|Oct(?:ober)?|Nov(?:ember)?|Dec(?:ember)?)\s+(0?[1-9]|[12]\d|3[01])(?:st|nd|rd|th)?,\s*(20\d{2}|19\d{2})\b/gi;
  for (const m of text.matchAll(monDYRe)) {
    raw.push(m[0]);
    const monthNum = MONTH_MAP[m[1].toLowerCase()];
    const iso = monthNum ? toIsoDate(Number(m[3]), monthNum, Number(m[2])) : null;
    if (iso) normalized.push(iso);
  }

  return {
    raw: dedupeStrings(raw, 10),
    normalized: dedupeStrings(normalized, 10),
  };
}

const CAP_WORD = "[A-Z][A-Za-z0-9&'’.\\-]*";
const ORG_SUFFIX =
  '(?:University|Institute|College|CyberPark|Panchayath|Panchayat|Corporation|Council|Mission|Academy|Foundation|Hospital|Centre|Center|Trust|Technologies|Association|Society|Board|Ltd\\.?|Pvt\\.?[ \\t]*Ltd\\.?)';
// Words of one name are separated by spaces only, so a name never runs into the
// next line ("University of Calicut\nResource Person"). Two line breaks that PDF
// wrapping commonly puts inside a name are allowed: after "St." and before "of".
const ORG_WORD_SEP = '(?:[ \\t]+|(?<=\\bSt\\.)[ \\t]*\\n[ \\t]*)';
const ORG_OF_SEP = '(?:[ \\t]+|[ \\t]*\\n[ \\t]*)';
const ORG_RE = new RegExp(
  `\\b((?:University of ${CAP_WORD}(?:[ \\t]+${CAP_WORD}){0,2})|(?:(?:${CAP_WORD}${ORG_WORD_SEP}){1,5}${ORG_SUFFIX}(?:${ORG_OF_SEP}of[ \\t]+${CAP_WORD}(?:[ \\t]+${CAP_WORD}){0,2})?))`,
  'g'
);

/** Drops a name that is only part of a longer name in the list ("Primary Health Centre"). */
function dropContainedNames(names: string[]): string[] {
  const clean = names.map((n) => n.replace(/\s+/g, ' ').trim());
  return clean.filter((name, i) => {
    const lower = ` ${name.toLowerCase()} `;
    return !clean.some(
      (other, j) => j !== i && other.length > name.length && ` ${other.toLowerCase()} `.includes(lower)
    );
  });
}

export function extractEntitiesRuleBased(
  text: string,
  options: NerOptions = {}
): ExtractedEntities {
  const safeText = text || '';
  const deptList = options.departments && options.departments.length > 0 ? options.departments : DEFAULT_DEPARTMENTS;
  const venueList = options.venues && options.venues.length > 0 ? options.venues : DEFAULT_VENUES;
  const orgList = options.organisations && options.organisations.length > 0 ? options.organisations : DEFAULT_ORGANISATIONS;

  const lower = safeText.toLowerCase();

  // 1. Dates
  const dates = extractIndianDates(safeText);

  // 2. People with academic / honorific prefixes
  const peopleMatches: string[] = [];
  const personRe =
    /\b(?:Dr\.|Prof\.|Mr\.|Ms\.|Mrs\.|Fr\.|Sr\.|Rev\.|Adv\.)\s+[A-Z][a-zA-Z.]*(?:[ \t]+[A-Z][a-zA-Z.]*){0,2}/g;
  for (const m of safeText.matchAll(personRe)) {
    peopleMatches.push(m[0].replace(/[.,;:]+$/, ''));
  }

  // 3. Departments (match admin-configured list + "Department of ...")
  const deptMatches: string[] = [];
  for (const dept of deptList) {
    if (lower.includes(dept.toLowerCase())) {
      deptMatches.push(dept);
    }
  }
  const deptRe = /\bDepartment\s+of\s+([A-Z][a-zA-Z& ]{2,40}?)(?=[.,;\n|)]|\s+(?:organised|organized|conducted|held|at|on|in|for|with)\b|$)/g;
  for (const m of safeText.matchAll(deptRe)) {
    deptMatches.push(m[1].trim());
  }

  // 4. Venues (admin list + common venue suffixes)
  const venueMatches: string[] = [];
  for (const venue of venueList) {
    if (lower.includes(venue.toLowerCase())) {
      venueMatches.push(venue);
    }
  }
  const venueRe =
    /\b(?:Venue\s*[:\-]\s*([A-Z][a-zA-Z0-9 &\-]{2,45}?)(?=[|\n.,;]|$)|([A-Z][a-zA-Z0-9 ]{1,30}\s+(?:Auditorium|Seminar Hall|Conference Hall|Computer Lab|Laboratory|Library Hall|Main Ground|Quadrangle|Smart Classroom)))\b/g;
  for (const m of safeText.matchAll(venueRe)) {
    const val = (m[1] || m[2] || '').trim();
    if (val.length >= 4) venueMatches.push(val);
  }

  // 5. Organisations (admin list + institutional suffixes)
  const orgMatches: string[] = [];
  for (const org of orgList) {
    if (lower.includes(org.toLowerCase())) {
      orgMatches.push(org);
    }
  }
  // Every word before the suffix must be capitalised, so "Affiliated to the University" is not
  // an organisation but "University of Calicut" and "National Institute of Technology Calicut" are.
  for (const m of safeText.matchAll(ORG_RE)) {
    const val = m[1].trim().replace(/^The\s+/, '').replace(/[.,;:]+$/, '');
    if (val.length >= 5 && !/don bosco/i.test(val)) orgMatches.push(val);
  }

  // 6. Event / Programme names
  const eventMatches: string[] = [];
  const eventHeaderRe =
    /(?:EVENT REPORT|WORKSHOP(?:\s*\/\s*SEMINAR)? REPORT|PROGRAMME|SEMINAR|ACTIVITY REPORT|RECOGNITION)\s*[:\-]\s*([^\n|]{5,95})/gi;
  for (const m of safeText.matchAll(eventHeaderRe)) {
    eventMatches.push(m[1].trim().replace(/[.,;]+$/, ''));
  }
  const quotedRe = /["“]([^"”\n]{6,85})["”]/g;
  for (const m of safeText.matchAll(quotedRe)) {
    eventMatches.push(m[1].trim());
  }

  return {
    dates: dates.raw,
    normalizedDates: dates.normalized,
    venues: dedupeStrings(venueMatches, 8),
    departments: dedupeStrings(deptMatches, 8),
    people: dedupeStrings(peopleMatches, 12),
    organisations: dedupeStrings(dropContainedNames(orgMatches), 8),
    events: dedupeStrings(eventMatches, 6),
    source: 'rule-based',
  };
}
