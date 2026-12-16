import { EVIDENCE_DOCUMENT_CLASSES, type EvidenceTemplate, type TemplateField } from './types';

const FIELD_TYPES = new Set<TemplateField['type']>(['text', 'textarea', 'date', 'number', 'select', 'photo-list']);
const FORMATS = new Set(['paragraph', 'numbered', 'bullets']);

function str(v: unknown, max: number): string {
  return typeof v === 'string' ? v.slice(0, max) : '';
}

/**
 * Validates a template sent by the browser before a server route uses it.
 * Returns null when it is not usable. Long strings are cut, unknown keys dropped.
 */
export function parseTemplate(input: unknown): EvidenceTemplate | null {
  if (typeof input !== 'object' || input === null) return null;
  const t = input as Record<string, unknown>;
  if (!Array.isArray(t.fields)) return null;

  const fields: TemplateField[] = [];
  for (const raw of t.fields.slice(0, 40)) {
    if (typeof raw !== 'object' || raw === null) continue;
    const f = raw as Record<string, unknown>;
    const type = f.type as TemplateField['type'];
    const name = str(f.name, 60);
    if (!FIELD_TYPES.has(type) || !/^[A-Za-z][A-Za-z0-9_]*$/.test(name)) continue;
    fields.push({
      id: str(f.id, 60) || name,
      name,
      label: str(f.label, 120) || name,
      type,
      required: Boolean(f.required),
      placeholder: str(f.placeholder, 200) || undefined,
      options: Array.isArray(f.options) ? f.options.filter((o) => typeof o === 'string').slice(0, 60).map((o) => o.slice(0, 120)) : undefined,
      format: FORMATS.has(String(f.format)) ? (f.format as TemplateField['format']) : undefined,
      guidance: str(f.guidance, 400) || undefined,
      showInReport: Boolean(f.showInReport),
    });
  }
  if (fields.length === 0) return null;

  const docClass = EVIDENCE_DOCUMENT_CLASSES.includes(t.defaultDocumentClass as never)
    ? (t.defaultDocumentClass as EvidenceTemplate['defaultDocumentClass'])
    : 'event_report';
  const logo = str(t.logoDataUrl, 400_000);

  return {
    id: str(t.id, 80) || 'template',
    name: str(t.name, 160) || 'Report',
    description: str(t.description, 600),
    defaultDocumentClass: docClass,
    defaultCriterionCode: str(t.defaultCriterionCode, 32) || undefined,
    headerTitle: str(t.headerTitle, 200),
    headerSubtitle: str(t.headerSubtitle, 240),
    footerText: str(t.footerText, 300),
    reportHeading: str(t.reportHeading, 120) || undefined,
    logoDataUrl: /^data:image\/(png|jpe?g);base64,/i.test(logo) ? logo : undefined,
    fields,
    visibility: 'institution',
    updatedAt: str(t.updatedAt, 40),
  };
}
