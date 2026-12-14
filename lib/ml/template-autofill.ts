/**
 * Template Auto-Fill (from scratch, no external AI)
 * ------------------------------------------------
 * Staff upload the files they already have for a programme (circular / notice, brochure,
 * attendance sheet, minutes ...). This module reads the extracted text and suggests a value
 * for each field of a NAAC report template, so the report does not have to be typed by hand.
 *
 * It combines four techniques, strongest first:
 *   1. Key-value line extraction  — lines such as "Venue: Main Auditorium" are parsed into
 *      (key, value) pairs and matched to template fields by stemmed-token overlap between the
 *      key and the field's label/name (plus a small synonym list per field role).
 *   2. Role-specific patterns       — participant counts, durations and academic years by regex;
 *      dates via the Indian date parser in ner.ts.
 *   3. Rule-based NER (ner.ts)      — people, organisations, venues and departments, preferring
 *      ones found in the same sentence as a cue word ("resource person", "coordinated by" ...).
 *   4. TextRank (keywords.ts)       — an extractive draft for the long narrative field.
 *
 * Every suggestion carries a confidence level, the method used and the source file, so staff
 * can see WHY a value was suggested. Suggestions are never applied automatically: the UI asks
 * staff to accept them (AI suggests, staff verify).
 */

import type { EvidenceTemplate, TemplateField } from '@/lib/types';
import { extractEntitiesRuleBased, extractIndianDates, type NerOptions } from './ner';
import { summarizeExtractiveTextRank } from './keywords';
import { porterStem, splitSentences } from './text';
import { cleanExtractedText, weekdayConsistency } from './text-quality';

export interface AutofillSource {
  fileName: string;
  text: string;
}

export type AutofillConfidence = 'high' | 'medium' | 'low';

export interface AutofillSuggestion {
  fieldName: string;
  fieldLabel: string;
  value: string;
  confidence: AutofillConfidence;
  /** Short, human-readable explanation of how the value was found. */
  method: string;
  /** File the value came from ("several files" when it was combined across files). */
  sourceFile: string;
}

export interface KeyValueLine {
  key: string;
  value: string;
}

type FieldRole =
  | 'title'
  | 'date'
  | 'venue'
  | 'department'
  | 'coordinator'
  | 'resourcePerson'
  | 'chairperson'
  | 'organisation'
  | 'count'
  | 'duration'
  | 'academicYear'
  | 'objectives'
  | 'agenda'
  | 'attendees'
  | 'narrative'
  | 'generic';

/** Extra cue words per role, used both for key matching and for sentence-level search. */
const ROLE_SYNONYMS: Record<FieldRole, string[]> = {
  title: ['title', 'event', 'programme', 'program', 'topic', 'theme', 'subject', 'workshop', 'seminar', 'activity'],
  date: ['date', 'dated', 'held on', 'on'],
  venue: ['venue', 'place', 'location', 'hall'],
  department: ['department', 'dept', 'organised by', 'organized by', 'unit', 'cell', 'club'],
  coordinator: ['coordinator', 'co-ordinator', 'coordinated by', 'convener', 'convenor', 'faculty in charge', 'in-charge', 'in charge'],
  resourcePerson: ['resource person', 'resource persons', 'chief guest', 'speaker', 'guest', 'keynote', 'trainer', 'inaugurated by', 'session by', 'handled by'],
  chairperson: ['chairperson', 'chair', 'chaired by', 'presided by', 'presided over by'],
  organisation: ['collaboration', 'in association with', 'association', 'partner', 'organisation', 'organization', 'institution', 'host', 'sponsor', 'awarding body', 'agency', 'ngo'],
  count: ['participants', 'participant', 'attendees', 'students', 'participation', 'strength', 'volunteers', 'members', 'delegates', 'beneficiaries', 'count', 'number'],
  duration: ['duration', 'hours', 'days', 'time'],
  academicYear: ['academic year', 'year'],
  objectives: ['objective', 'objectives', 'aim', 'aims', 'purpose', 'goals'],
  agenda: ['agenda', 'agenda items'],
  attendees: ['members present', 'present', 'attendees', 'attendance'],
  narrative: ['description', 'report', 'summary', 'proceedings', 'outcome', 'outcomes'],
  generic: [],
};

/** Words too common in labels to count as evidence that a key matches a field. */
const LABEL_STOP = new Set(
  ['the', 'of', 'a', 'an', 'and', 'or', 'for', 'in', 'on', 'by', 'to', 'with', 'name', 'names', 'total', 'detail', 'details', 'e.g', 'eg', 'if', 'any', 's'].map((w) =>
    porterStem(w)
  )
);

function stemTokens(text: string): string[] {
  return text
    .replace(/([a-z])([A-Z])/g, '$1 $2') // split camelCase field names (eventTitle -> event Title)
    .toLowerCase()
    .split(/[^a-z0-9]+/)
    .filter((t) => t.length > 1)
    .map((t) => porterStem(t))
    .filter((t) => !LABEL_STOP.has(t));
}

/**
 * Words that describe the kind of programme rather than the field itself ("Objectives of the
 * Event"). They only count as evidence for title fields, otherwise "Event: X" would fill every
 * field whose label mentions "event".
 */
const CONTEXT_WORDS = new Set(
  ['event', 'programme', 'program', 'activity', 'workshop', 'seminar', 'session', 'meeting', 'report', 'achievement', 'conference', 'fdp'].map((w) =>
    porterStem(w)
  )
);

/** Decides what kind of information a template field holds, from its type, name and label. */
export function detectFieldRole(field: TemplateField): FieldRole {
  const n = `${field.name} ${field.label}`.toLowerCase();
  if (field.type === 'date') return 'date';
  if (field.type === 'number') return 'count';
  if (/academic\s*year|academicyear/.test(n)) return 'academicYear';
  if (/duration|durationhours/.test(n)) return 'duration';
  if (/objective/.test(n)) return 'objectives';
  if (/agenda/.test(n)) return 'agenda';
  if (/attendees|members present/.test(n)) return 'attendees';
  if (/chairperson/.test(n)) return 'chairperson';
  if (/resource|chief guest|speaker/.test(n)) return 'resourcePerson';
  if (/coordinator|convener|convenor/.test(n)) return 'coordinator';
  if (/venue|location/.test(n)) return 'venue';
  if (/department|\bunit\b/.test(n)) return 'department';
  if (/collaborat|organisation|organization|host|partner|agency|awarding|institution/.test(n)) return 'organisation';
  if (/title/.test(n)) return 'title';
  if (field.type === 'textarea') return 'narrative';
  return 'generic';
}

/**
 * Parses "Key: value" and "Key - value" lines. Keys must be short (<= 6 words) and start with a
 * letter so ordinary sentences containing a colon are ignored.
 */
export function extractKeyValueLines(text: string): KeyValueLine[] {
  const out: KeyValueLine[] = [];
  const lineRe = /^\s*(?:[-*•\d.)\s]{0,4})([A-Za-z][A-Za-z0-9 /&().'’-]{0,48}?)\s*(?::|\s[-–—]\s)\s*(.+?)\s*$/;
  for (const rawLine of (text || '').split(/\r?\n|\s\|\s/)) {
    const m = rawLine.match(lineRe);
    if (!m) continue;
    const key = m[1].trim();
    const value = m[2].trim().replace(/[;,]+$/, '');
    if (!value || key.split(/\s+/).length > 6) continue;
    if (/^https?$/i.test(key)) continue; // "https://..." is not a key
    out.push({ key, value });
  }
  return out;
}

/**
 * How well a key ("Resource Person", "Date of the Event") matches a field.
 * 1.0 = every meaningful key token appears in the field's label/name or role synonyms.
 */
export function keyMatchScore(key: string, field: TemplateField, role: FieldRole = detectFieldRole(field)): number {
  const keyTokens = Array.from(new Set(stemTokens(key)));
  if (keyTokens.length === 0) return 0;
  const ignoreContext = role !== 'title' && role !== 'generic';
  const ownTokens = new Set(
    [...stemTokens(field.label), ...stemTokens(field.name)].filter((t) => !(ignoreContext && CONTEXT_WORDS.has(t)))
  );
  const fieldTokens = new Set([...ownTokens, ...ROLE_SYNONYMS[role].flatMap((s) => stemTokens(s))]);
  const overlap = keyTokens.filter((t) => fieldTokens.has(t)).length;
  // Small bonus when the key uses the field's own words (not just a synonym), so
  // "Coordinator:" beats a synonym-only match for the coordinator field.
  const ownBonus = keyTokens.some((t) => ownTokens.has(t)) ? 0.05 : 0;
  return overlap / keyTokens.length + ownBonus;
}

/** Maps a free-text value onto one of a select field's options (case-insensitive containment). */
function matchOption(value: string, options: readonly string[]): string | null {
  const v = value.toLowerCase().trim();
  if (!v) return null;
  const exact = options.find((o) => o.toLowerCase() === v);
  if (exact) return exact;
  const contained = options
    .filter((o) => v.includes(o.toLowerCase()) || o.toLowerCase().includes(v))
    .sort((a, b) => b.length - a.length);
  return contained[0] || null;
}

/** Picks the option mentioned most often anywhere in the text. */
function mostMentionedOption(text: string, options: readonly string[]): string | null {
  const lower = text.toLowerCase();
  let best: string | null = null;
  let bestCount = 0;
  for (const o of options) {
    const needle = o.toLowerCase();
    if (needle.length < 3) continue;
    const count = lower.split(needle).length - 1;
    if (count > bestCount || (count === bestCount && count > 0 && best && o.length > best.length)) {
      best = o;
      bestCount = count;
    }
  }
  return bestCount > 0 ? best : null;
}

function normaliseValueForField(
  field: TemplateField,
  role: FieldRole,
  raw: string
): string | null {
  const value = raw.trim();
  if (!value) return null;
  if (field.type === 'select') {
    return field.options && field.options.length > 0 ? matchOption(value, field.options) : value;
  }
  if (field.type === 'date') {
    return extractIndianDates(value).normalized[0] || null;
  }
  if (field.type === 'number') {
    const num = value.replace(/,/g, '').match(/\d{1,6}/);
    return num ? String(Number(num[0])) : null;
  }
  if (role === 'academicYear') {
    return extractAcademicYear(value);
  }
  // "Organised by: Department of X" is the host department, not an outside organisation.
  if (role === 'organisation' && /^(the\s+)?(department|dept\.?)\b/i.test(value)) {
    return null;
  }
  return value.slice(0, field.type === 'textarea' ? 2000 : 200);
}

export function extractAcademicYear(text: string): string | null {
  const m = text.match(/\b(20\d{2})\s*[-–/]\s*(20)?(\d{2})\b/);
  if (!m) return null;
  const start = Number(m[1]);
  const endTwo = Number(m[3]);
  if ((start + 1) % 100 !== endTwo) return null;
  return `${start}-${String(endTwo).padStart(2, '0')}`;
}

export function extractParticipantCount(text: string): number | null {
  const patterns = [
    /\b(?:total\s+)?(?:no\.?\s+of\s+|number\s+of\s+)?(?:participants|attendees|students|delegates|volunteers|beneficiaries)\s*(?:attended|participated|present)?\s*[:\-–]?\s*(\d{1,5})\b/i,
    /\b(\d{1,5})\s+(?:students|participants|attendees|delegates|volunteers|members|beneficiaries|faculty members|teachers)\b/i,
  ];
  for (const re of patterns) {
    const m = text.match(re);
    if (m) {
      const n = Number(m[1]);
      // Ignore years and implausible numbers
      if (n > 0 && n < 20000 && !(n >= 1900 && n <= 2100)) return n;
    }
  }
  return null;
}

export function extractDuration(text: string): string | null {
  const m = text.match(/\b(\d{1,3}|one|two|three|four|five|six|seven)[-\s]?(days?|hours?|hrs?|weeks?)\b/i);
  return m ? m[0].replace(/\bhrs?\b/i, 'hours') : null;
}

/** First sentence mentioning any cue, and the people / organisations NER finds in it. */
function sentencesWithCue(text: string, cues: string[]): string[] {
  const lowerCues = cues.map((c) => c.toLowerCase());
  return splitSentences(text).filter((s) => {
    const l = s.toLowerCase();
    return lowerCues.some((c) => c.length > 2 && l.includes(c));
  });
}

function isProseLine(line: string): boolean {
  if (!line || extractKeyValueLines(line).length > 0) return false;
  if (/^(\d{1,2}[.)]|[-•*])\s/.test(line)) return false;
  const words = line.split(/\s+/).filter(Boolean);
  if (words.length < 6) return false;
  const letters = line.replace(/[^A-Za-z]/g, '');
  const upper = line.replace(/[^A-Z]/g, '');
  return letters.length > 0 && upper.length / letters.length < 0.6;
}

/** Lines that follow a heading such as "Objectives:", up to a blank line or a new "Key: value" line. */
function linesUnderHeading(text: string, heading: RegExp): string[] {
  const lines = text.split('\n').map((l) => l.trim());
  const start = lines.findIndex((l) => heading.test(l));
  if (start === -1) return [];
  const out: string[] = [];
  let sawListItem = false;
  for (const line of lines.slice(start + 1)) {
    if (!line) break;
    const isListItem = /^(\d{1,2}[.)]|[-•*])\s/.test(line);
    if (extractKeyValueLines(line).length > 0 && !isListItem) break;
    // Once a numbered/bulleted list has started, the first plain line ends it
    // ("All students are directed to attend." or "Principal" after the objectives).
    if (sawListItem && !isListItem) break;
    sawListItem = sawListItem || isListItem;
    out.push(line.replace(/^(\d{1,2}[.)]|[-•*])\s+/, ''));
    if (out.length >= 8) break;
  }
  return out;
}

/**
 * Joins a line that PDF wrapping split off its sentence back onto the line before it:
 * "…, National Institute" + "of Technology Calicut". Only lines that start with a
 * lowercase word are joined, and never onto a line that ends a sentence.
 */
export function joinWrappedLines(text: string): string {
  const lines = text.split('\n');
  const out: string[] = [];
  for (const line of lines) {
    const trimmed = line.trim();
    const prev = out.length ? out[out.length - 1] : '';
    if (/^[a-z]/.test(trimmed) && prev.trim() && !/[.:;!?]\s*$/.test(prev)) {
      out[out.length - 1] = `${prev.trimEnd()} ${trimmed}`;
    } else {
      out.push(line);
    }
  }
  return out.join('\n');
}

function sourceOf(value: string, sources: AutofillSource[]): string {
  const needle = value.toLowerCase().slice(0, 40);
  const hit = sources.find((s) => s.text.toLowerCase().includes(needle));
  return hit ? hit.fileName : sources.length === 1 ? sources[0].fileName : 'several files';
}

/**
 * Suggests a value for every field it can. Fields with no reliable evidence are left out
 * rather than guessed.
 */
export function suggestTemplateValues(
  template: EvidenceTemplate,
  sources: AutofillSource[],
  nerOptions: NerOptions = {}
): AutofillSuggestion[] {
  // Weekday names survive OCR better than whole lines, so they are checked on the raw text.
  const rawCombined = sources.map((s) => (typeof s?.text === 'string' ? s.text : '')).join('\n\n');
  // OCR of posters and photos can contain gibberish lines; drop them before anything else
  // reads the text (clean PDF/Word text passes through unchanged).
  const usable = sources
    .filter((s) => s && typeof s.text === 'string' && s.text.trim().length > 0)
    .map((s) => ({ ...s, text: joinWrappedLines(cleanExtractedText(s.text).text) }))
    .filter((s) => s.text.length > 0);
  if (usable.length === 0) return [];

  const combined = usable.map((s) => s.text).join('\n\n');
  const kvBySource = usable.map((s) => ({ fileName: s.fileName, pairs: extractKeyValueLines(s.text) }));
  const entities = extractEntitiesRuleBased(combined, nerOptions);
  const suggestions: AutofillSuggestion[] = [];

  for (const field of template.fields) {
    if (field.type === 'photo-list') continue;
    const role = detectFieldRole(field);
    let found: AutofillSuggestion | null = null;

    // 1. Key-value lines (highest confidence): best-scoring key across all files.
    let bestScore = 0;
    for (const { fileName, pairs } of kvBySource) {
      for (const pair of pairs) {
        const score = keyMatchScore(pair.key, field, role);
        if (score < 0.5 || score <= bestScore) continue;
        const value = normaliseValueForField(field, role, pair.value);
        if (!value) continue;
        // A narrative needs real sentences; "Report Notes – National Seminar on AI" is a heading.
        if (role === 'narrative' && value.split(/\s+/).length < 12) continue;
        bestScore = score;
        found = {
          fieldName: field.name,
          fieldLabel: field.label,
          value,
          confidence: score >= 0.99 ? 'high' : 'medium',
          method: `Read from the line "${pair.key}: …"`,
          sourceFile: fileName,
        };
      }
    }

    // 2. Role-specific fallbacks when no labelled line matched.
    if (!found) {
      found = roleFallback(field, role, combined, usable, entities);
    }

    if (found && field.type === 'date') {
      found = checkWeekday(found, rawCombined);
    }
    if (found) suggestions.push(found);
  }

  return suggestions;
}

/** Lowers confidence when the file names a weekday that does not fit the suggested date. */
export function checkWeekday(s: AutofillSuggestion, text: string): AutofillSuggestion {
  const verdict = weekdayConsistency(s.value, text);
  if (verdict === 'mismatch') {
    return {
      ...s,
      confidence: 'low',
      method: `${s.method} · the weekday written in the file does not fall on this date, please check`,
    };
  }
  if (verdict === 'match' && s.confidence === 'low') {
    return { ...s, confidence: 'medium', method: `${s.method} · weekday in the file matches` };
  }
  return s;
}

function roleFallback(
  field: TemplateField,
  role: FieldRole,
  combined: string,
  sources: AutofillSource[],
  entities: ReturnType<typeof extractEntitiesRuleBased>
): AutofillSuggestion | null {
  const make = (value: string | null, confidence: AutofillConfidence, method: string): AutofillSuggestion | null => {
    if (!value || !value.trim()) return null;
    return {
      fieldName: field.name,
      fieldLabel: field.label,
      value: value.trim(),
      confidence,
      method,
      sourceFile: sourceOf(value, sources),
    };
  };

  // Select fields can only take one of their configured options.
  if (field.type === 'select' && field.options && field.options.length > 0) {
    const fromNer =
      role === 'department'
        ? entities.departments.map((d) => matchOption(d, field.options!)).find(Boolean)
        : role === 'venue'
        ? entities.venues.map((v) => matchOption(v, field.options!)).find(Boolean)
        : null;
    if (fromNer) return make(fromNer, 'medium', 'Found by entity recognition (NER) and matched to the list');
    return make(mostMentionedOption(combined, field.options), 'low', 'Most-mentioned option in the files');
  }

  switch (role) {
    case 'date': {
      const cueSentence = sentencesWithCue(combined, ['held on', 'conducted on', 'organised on', 'organized on', 'scheduled on', 'date'])
        .map((s) => extractIndianDates(s).normalized[0])
        .find(Boolean);
      if (cueSentence) return make(cueSentence, 'medium', 'Date in a sentence like "held on …"');
      return make(entities.normalizedDates[0] || null, 'low', 'First date found in the files');
    }
    case 'count': {
      const n = extractParticipantCount(combined);
      return make(n !== null ? String(n) : null, 'medium', 'Number next to "participants / students"');
    }
    case 'duration':
      return make(extractDuration(combined), 'medium', 'Pattern like "2 days" / "3 hours"');
    case 'academicYear':
      return make(extractAcademicYear(combined), 'medium', 'Pattern like "2025-26"');
    case 'venue':
      return make(entities.venues[0] || null, 'medium', 'Venue found by entity recognition (NER)');
    case 'department':
      return make(entities.departments[0] || null, 'medium', 'Department found by entity recognition (NER)');
    case 'coordinator':
    case 'resourcePerson':
    case 'chairperson': {
      const people = sentencesWithCue(combined, ROLE_SYNONYMS[role]).flatMap(
        (s) => extractEntitiesRuleBased(s).people
      );
      const unique = Array.from(new Set(people));
      if (unique.length === 0) return null;
      const value = role === 'resourcePerson' ? unique.slice(0, 3).join(', ') : unique[0];
      return make(value, 'medium', `Person named near "${ROLE_SYNONYMS[role][0]}" (NER)`);
    }
    case 'organisation': {
      const orgs = sentencesWithCue(combined, ROLE_SYNONYMS.organisation).flatMap(
        (s) => extractEntitiesRuleBased(s).organisations
      );
      if (orgs[0]) return make(orgs[0], 'medium', 'Organisation named near "in association with" (NER)');
      return make(entities.organisations[0] || null, 'low', 'First organisation found (NER)');
    }
    case 'title': {
      if (entities.events[0]) return make(entities.events[0], 'medium', 'Event name found by NER');
      const heading = combined
        .split('\n')
        .map((l) => l.trim())
        .find(
          (l) =>
            l.length >= 8 &&
            l.length <= 100 &&
            /(workshop|seminar|webinar|programme|program|competition|celebration|day|fest|lecture|training|camp|drive|orientation|conference)/i.test(l) &&
            !/college|university/i.test(l) &&
            // "Venue: Seminar Hall" is a labelled detail line, not the programme's name.
            !/^[A-Za-z][A-Za-z /&.()-]{1,30}:\s*\S/.test(l)
        );
      return make(heading || null, 'low', 'Heading line that looks like a programme name');
    }
    case 'objectives': {
      const listed = linesUnderHeading(combined, /^(objectives?|aims?|purpose)\s*[:\-]?\s*$/i);
      if (listed.length) return make(listed.join('\n'), 'high', 'List under the "Objectives" heading');
      const lines = sentencesWithCue(combined, ROLE_SYNONYMS.objectives).slice(0, 4);
      return make(lines.length ? lines.join('\n') : null, 'medium', 'Sentences mentioning objective / aim / purpose');
    }
    case 'agenda': {
      const listed = linesUnderHeading(combined, /^agenda(\s+items)?\s*[:\-]?\s*$/i);
      if (listed.length) return make(listed.join('\n'), 'high', 'List under the "Agenda" heading');
      const items = combined
        .split('\n')
        .map((l) => l.trim())
        .filter((l) => /^(\d{1,2}[.)]|[-•*])\s+\S/.test(l))
        .slice(0, 12);
      return make(items.length ? items.join('\n') : null, 'medium', 'Numbered / bulleted lines');
    }
    case 'attendees':
      return make(entities.people.length ? entities.people.join(', ') : null, 'low', 'People found by entity recognition (NER)');
    case 'narrative': {
      // Keep only real prose: drop "Key: value" lines, letterheads / ALL-CAPS headings,
      // numbered or bulleted list items and very short lines.
      const prose = combined
        .split('\n')
        .map((l) => l.trim())
        .filter((l) => isProseLine(l))
        .join('\n');
      const sentences = splitSentences(prose);
      if (sentences.length === 0) return null;
      const picked = new Set(summarizeExtractiveTextRank(prose, 5));
      const ordered = sentences.filter((s) => picked.has(s)); // keep the original order
      const draft = (ordered.length ? ordered : sentences.slice(0, 5)).join(' ');
      return make(draft, 'low', 'Draft summary by TextRank — please edit');
    }
    default:
      return null;
  }
}
