'use client';

import React, { useState } from 'react';
import { ArrowDown, ArrowUp, Eye, Pencil, Plus, Save, Trash2, X } from 'lucide-react';
import { useWorkspace } from '@/components/WorkspaceContext';
import { ReportPaper } from '@/components/ReportPaper';
import { Button, Card, Label, Notice, PageHeader, StepTitle, inputClass } from '@/components/ui/kit';
import { shrinkImage } from '@/lib/client';
import { splitPipes } from '@/lib/report';
import { PAGES } from '@/lib/pages';
import {
  EVIDENCE_CLASS_LABELS,
  EVIDENCE_DOCUMENT_CLASSES,
  type AccreditationCriterion,
  type EvidenceTemplate,
  type TemplateField,
} from '@/lib/types';
import { cn } from '@/lib/utils';

const page = PAGES.find((p) => p.id === 'settings')!;

export function SettingsPage() {
  const [tab, setTab] = useState<'templates' | 'criteria'>('templates');
  return (
    <div className="space-y-6">
      <PageHeader title={page.label} hint={page.hint} />
      <div className="inline-flex rounded-xl border border-slate-200 bg-white p-1" role="tablist">
        {(
          [
            ['templates', 'Report templates'],
            ['criteria', 'NAAC criteria'],
          ] as const
        ).map(([id, label]) => (
          <button
            key={id}
            role="tab"
            aria-selected={tab === id}
            onClick={() => setTab(id)}
            className={cn(
              'rounded-lg px-4 py-2 text-sm font-semibold',
              tab === id ? 'bg-brand-600 text-white' : 'text-slate-600 hover:bg-slate-100'
            )}
          >
            {label}
          </button>
        ))}
      </div>
      {tab === 'templates' ? <TemplatesEditor /> : <CriteriaEditor />}
    </div>
  );
}

/* ============================ Templates ============================ */

const TYPE_LABELS: Record<TemplateField['type'], string> = {
  text: 'Short text',
  textarea: 'Section (long text)',
  date: 'Date',
  number: 'Number',
  select: 'Choose from list',
  'photo-list': 'Photos',
};

function toFieldName(label: string, taken: Set<string>): string {
  const words = label.toLowerCase().replace(/[^a-z0-9 ]/g, ' ').trim().split(/\s+/).filter(Boolean);
  let base = words.map((w, i) => (i === 0 ? w : w[0].toUpperCase() + w.slice(1))).join('') || 'field';
  if (!/^[a-z]/.test(base)) base = `f${base}`;
  let name = base;
  let n = 2;
  while (taken.has(name)) name = `${base}${n++}`;
  return name;
}

function blankTemplate(from: EvidenceTemplate | undefined): EvidenceTemplate {
  return {
    id: `tpl-${Date.now()}`,
    name: 'New report template',
    description: '',
    defaultDocumentClass: 'event_report',
    headerTitle: from?.headerTitle ?? 'COLLEGE NAME',
    headerSubtitle: from?.headerSubtitle ?? '',
    footerText: from?.footerText ?? '',
    reportHeading: 'REPORT OF THE EVENT',
    logoDataUrl: from?.logoDataUrl,
    visibility: 'institution',
    updatedAt: new Date().toISOString(),
    fields: [
      { id: 'f-title', name: 'eventTitle', label: 'Event Title', type: 'text', required: true },
      { id: 'f-date', name: 'eventDate', label: 'Event Date', type: 'date', required: true },
      { id: 'f-desc', name: 'description', label: 'Description', type: 'textarea', required: true, format: 'paragraph' },
    ],
  };
}

function sampleValues(t: EvidenceTemplate): Record<string, string> {
  const out: Record<string, string> = {};
  for (const f of t.fields) {
    if (f.type === 'textarea') {
      out[f.name] =
        f.format === 'paragraph' || !f.format
          ? 'This is where the paragraph for this section appears. Staff members fill it in, or the AI writes it from their summary and files.'
          : 'First point of this section\nSecond point of this section\nThird point of this section';
    } else if (f.type === 'date') out[f.name] = '2026-11-24';
    else out[f.name] = f.placeholder?.replace(/^e\.g\.,?\s*/i, '') || f.label;
  }
  return out;
}

function TemplatesEditor() {
  const { templates, saveTemplate, deleteTemplate, notify } = useWorkspace();
  const [selectedId, setSelectedId] = useState(templates[0]?.id ?? '');
  const [draft, setDraft] = useState<EvidenceTemplate | null>(templates[0] ? structuredClone(templates[0]) : null);
  const [preview, setPreview] = useState(false);
  const [saving, setSaving] = useState(false);

  const select = (t: EvidenceTemplate) => {
    setSelectedId(t.id);
    setDraft(structuredClone(t));
    setPreview(false);
  };

  const set = <K extends keyof EvidenceTemplate>(key: K, value: EvidenceTemplate[K]) =>
    setDraft((d) => (d ? { ...d, [key]: value } : d));

  const setField = (index: number, patch: Partial<TemplateField>) =>
    setDraft((d) => (d ? { ...d, fields: d.fields.map((f, i) => (i === index ? { ...f, ...patch } : f)) } : d));

  const moveField = (index: number, delta: number) =>
    setDraft((d) => {
      if (!d) return d;
      const fields = [...d.fields];
      const j = index + delta;
      if (j < 0 || j >= fields.length) return d;
      [fields[index], fields[j]] = [fields[j], fields[index]];
      return { ...d, fields };
    });

  const addField = (type: TemplateField['type']) =>
    setDraft((d) => {
      if (!d) return d;
      const label = type === 'textarea' ? 'New section' : type === 'photo-list' ? 'Photographs' : 'New detail';
      const name = toFieldName(label, new Set(d.fields.map((f) => f.name)));
      const field: TemplateField = {
        id: `f-${Date.now()}`,
        name,
        label,
        type,
        required: false,
        ...(type === 'textarea' ? { format: 'paragraph' as const } : {}),
      };
      return { ...d, fields: [...d.fields, field] };
    });

  const onLogo = async (file: File | undefined) => {
    if (!file) return;
    try {
      set('logoDataUrl', await shrinkImage(file, 256));
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'Could not read the logo.');
    }
  };

  const save = async () => {
    if (!draft) return;
    const problems: string[] = [];
    if (draft.name.trim().length < 2) problems.push('Give the template a name.');
    if (!draft.headerTitle.trim()) problems.push('Enter the college name.');
    if (!draft.fields.some((f) => f.type === 'text')) problems.push('Add at least one short text field for the title.');
    if (!draft.fields.some((f) => f.type === 'textarea')) problems.push('Add at least one section.');
    if (draft.fields.some((f) => !f.label.trim())) problems.push('Every field needs a label.');
    if (problems.length) {
      notify('error', problems.join(' '));
      return;
    }
    setSaving(true);
    await saveTemplate({
      ...draft,
      fields: draft.fields.map((f) => ({
        ...f,
        options: f.type === 'select' ? (f.options || []).filter(Boolean) : undefined,
        format: f.type === 'textarea' ? f.format || 'paragraph' : undefined,
      })),
    });
    setSelectedId(draft.id);
    setSaving(false);
  };

  const remove = async () => {
    if (!draft) return;
    if (!templates.some((t) => t.id === draft.id)) {
      setDraft(templates[0] ? structuredClone(templates[0]) : null);
      return;
    }
    if (!window.confirm(`Delete the template "${draft.name}"? Reports already sent are not affected.`)) return;
    await deleteTemplate(draft.id);
    const next = templates.find((t) => t.id !== draft.id);
    setSelectedId(next?.id ?? '');
    setDraft(next ? structuredClone(next) : null);
  };

  const footerCols = splitPipes(draft?.footerText);
  while (footerCols.length < 3) footerCols.push('');

  return (
    <div className="grid gap-6 lg:grid-cols-[260px_1fr]">
      <Card className="h-fit p-3 sm:p-3">
        <ul className="space-y-1">
          {templates.map((t) => (
            <li key={t.id}>
              <button
                onClick={() => select(t)}
                className={cn(
                  'w-full rounded-lg px-3 py-2 text-left text-sm',
                  selectedId === t.id ? 'bg-brand-50 font-semibold text-brand-800' : 'text-slate-700 hover:bg-slate-50'
                )}
              >
                {t.name}
              </button>
            </li>
          ))}
        </ul>
        <Button
          variant="ghost"
          className="mt-2 w-full"
          icon={<Plus className="h-4 w-4" />}
          onClick={() => {
            const t = blankTemplate(templates[0]);
            setSelectedId(t.id);
            setDraft(t);
          }}
        >
          New template
        </Button>
      </Card>

      {!draft ? (
        <Notice>Create a template to get started.</Notice>
      ) : (
        <div className="space-y-6">
          <Card>
            <StepTitle title="Basics" />
            <div className="grid gap-4 sm:grid-cols-2">
              <div>
                <Label htmlFor="t-name">Template name</Label>
                <input id="t-name" className={inputClass} value={draft.name} onChange={(e) => set('name', e.target.value)} />
              </div>
              <div>
                <Label htmlFor="t-heading">Heading on the report</Label>
                <input
                  id="t-heading"
                  className={inputClass}
                  value={draft.reportHeading || ''}
                  placeholder="REPORT OF THE EVENT"
                  onChange={(e) => set('reportHeading', e.target.value)}
                />
              </div>
              <div className="sm:col-span-2">
                <Label htmlFor="t-desc" hint="(shown to staff)">Description</Label>
                <input id="t-desc" className={inputClass} value={draft.description} onChange={(e) => set('description', e.target.value)} />
              </div>
              <div>
                <Label htmlFor="t-class" hint="(used by the upload check)">Kind of document</Label>
                <select
                  id="t-class"
                  className={inputClass}
                  value={draft.defaultDocumentClass}
                  onChange={(e) => set('defaultDocumentClass', e.target.value as EvidenceTemplate['defaultDocumentClass'])}
                >
                  {EVIDENCE_DOCUMENT_CLASSES.map((c) => (
                    <option key={c} value={c}>
                      {EVIDENCE_CLASS_LABELS[c]}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <Label htmlFor="t-crit" hint="(optional)">Usual NAAC criterion</Label>
                <input
                  id="t-crit"
                  className={inputClass}
                  value={draft.defaultCriterionCode || ''}
                  placeholder="e.g. 3.1"
                  onChange={(e) => set('defaultCriterionCode', e.target.value || undefined)}
                />
              </div>
            </div>
          </Card>

          <Card>
            <StepTitle title="Letterhead" hint="Printed at the top and bottom of every page." />
            <div className="grid gap-4 sm:grid-cols-2">
              <div>
                <Label htmlFor="t-college">College name</Label>
                <input id="t-college" className={inputClass} value={draft.headerTitle} onChange={(e) => set('headerTitle', e.target.value)} />
              </div>
              <div>
                <Label htmlFor="t-logo" hint="(PNG or JPG)">Logo</Label>
                <div className="flex items-center gap-3">
                  {draft.logoDataUrl && (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img src={draft.logoDataUrl} alt="Logo" className="h-10 w-10 rounded object-contain ring-1 ring-slate-200" />
                  )}
                  <input id="t-logo" type="file" accept=".png,.jpg,.jpeg" className="text-sm" onChange={(e) => void onLogo(e.target.files?.[0])} />
                  {draft.logoDataUrl && (
                    <Button variant="ghost" className="px-2" onClick={() => set('logoDataUrl', undefined)} aria-label="Remove logo">
                      <X className="h-4 w-4" />
                    </Button>
                  )}
                </div>
              </div>
              <div className="sm:col-span-2">
                <Label htmlFor="t-sub" hint="(one line each)">Lines under the college name</Label>
                <textarea
                  id="t-sub"
                  className={`${inputClass} min-h-[80px]`}
                  value={splitPipes(draft.headerSubtitle).join('\n')}
                  onChange={(e) =>
                    set(
                      'headerSubtitle',
                      e.target.value
                        .split('\n')
                        .map((s) => s.replace(/\|/g, '/'))
                        .join(' | ')
                    )
                  }
                />
              </div>
              {footerCols.slice(0, 3).map((col, i) => (
                <div key={i}>
                  <Label htmlFor={`t-foot-${i}`} hint="(a ; starts a new line)">
                    Footer {['left', 'middle', 'right'][i]}
                  </Label>
                  <input
                    id={`t-foot-${i}`}
                    className={inputClass}
                    value={col}
                    onChange={(e) => {
                      const cols = [...footerCols];
                      cols[i] = e.target.value.replace(/\|/g, '/');
                      set('footerText', cols.map((c) => c.trim()).filter(Boolean).join(' | '));
                    }}
                  />
                </div>
              ))}
            </div>
          </Card>

          <Card>
            <StepTitle
              title="Fields and sections"
              hint="The first short text field is printed as the title. Sections are printed in this order. Other short fields help the AI write the report."
            />
            <ul className="space-y-3">
              {draft.fields.map((f, i) => (
                <li key={f.id} className="rounded-xl border border-slate-200 p-4">
                  <div className="grid gap-3 sm:grid-cols-[1fr_200px_auto]">
                    <input
                      aria-label="Field label"
                      className={inputClass}
                      value={f.label}
                      onChange={(e) => setField(i, { label: e.target.value })}
                    />
                    <select
                      aria-label="Field type"
                      className={inputClass}
                      value={f.type}
                      onChange={(e) => {
                        const type = e.target.value as TemplateField['type'];
                        setField(i, { type, format: type === 'textarea' ? f.format || 'paragraph' : undefined });
                      }}
                    >
                      {Object.entries(TYPE_LABELS).map(([k, v]) => (
                        <option key={k} value={k}>
                          {v}
                        </option>
                      ))}
                    </select>
                    <div className="flex items-center gap-1">
                      <Button variant="ghost" className="px-2" aria-label="Move up" onClick={() => moveField(i, -1)} disabled={i === 0}>
                        <ArrowUp className="h-4 w-4" />
                      </Button>
                      <Button variant="ghost" className="px-2" aria-label="Move down" onClick={() => moveField(i, 1)} disabled={i === draft.fields.length - 1}>
                        <ArrowDown className="h-4 w-4" />
                      </Button>
                      <Button
                        variant="ghost"
                        className="px-2 text-red-600"
                        aria-label={`Delete ${f.label}`}
                        onClick={() => setDraft((d) => (d ? { ...d, fields: d.fields.filter((_, j) => j !== i) } : d))}
                      >
                        <Trash2 className="h-4 w-4" />
                      </Button>
                    </div>
                  </div>
                  <div className="mt-3 flex flex-wrap items-center gap-x-5 gap-y-2 text-sm text-slate-600">
                    <label className="flex items-center gap-2">
                      <input type="checkbox" checked={f.required} onChange={(e) => setField(i, { required: e.target.checked })} />
                      Required
                    </label>
                    {f.type === 'textarea' && (
                      <label className="flex items-center gap-2">
                        Layout
                        <select
                          className="rounded border border-slate-300 px-2 py-1"
                          value={f.format || 'paragraph'}
                          onChange={(e) => setField(i, { format: e.target.value as TemplateField['format'] })}
                        >
                          <option value="paragraph">Paragraph</option>
                          <option value="numbered">Numbered list</option>
                          <option value="bullets">Bullet list</option>
                        </select>
                      </label>
                    )}
                    {(f.type === 'text' || f.type === 'date' || f.type === 'number' || f.type === 'select') &&
                      draft.fields.find((x) => x.type === 'text') !== f && (
                        <label className="flex items-center gap-2">
                          <input type="checkbox" checked={Boolean(f.showInReport)} onChange={(e) => setField(i, { showInReport: e.target.checked })} />
                          Print in the report
                        </label>
                      )}
                  </div>
                  {f.type === 'textarea' && (
                    <input
                      aria-label="Instructions for the AI"
                      className={`${inputClass} mt-3`}
                      value={f.guidance || ''}
                      placeholder="Instructions for the AI writer, e.g. 3 to 5 points in the past tense"
                      onChange={(e) => setField(i, { guidance: e.target.value })}
                    />
                  )}
                  {f.type === 'select' && (
                    <input
                      aria-label="Choices"
                      className={`${inputClass} mt-3`}
                      value={(f.options || []).join(', ')}
                      placeholder="Choices, separated by commas"
                      onChange={(e) => setField(i, { options: e.target.value.split(',').map((s) => s.trim()) })}
                    />
                  )}
                </li>
              ))}
            </ul>
            <div className="mt-4 flex flex-wrap gap-2">
              <Button variant="secondary" icon={<Plus className="h-4 w-4" />} onClick={() => addField('textarea')}>
                Add section
              </Button>
              <Button variant="secondary" icon={<Plus className="h-4 w-4" />} onClick={() => addField('text')}>
                Add detail
              </Button>
              {!draft.fields.some((f) => f.type === 'photo-list') && (
                <Button variant="secondary" icon={<Plus className="h-4 w-4" />} onClick={() => addField('photo-list')}>
                  Add photos
                </Button>
              )}
            </div>
          </Card>

          <Card className="sticky bottom-3 z-10">
            <div className="flex flex-wrap gap-3">
              <Button icon={<Save className="h-4 w-4" />} loading={saving} onClick={save}>
                Save template
              </Button>
              <Button variant="secondary" icon={<Eye className="h-4 w-4" />} onClick={() => setPreview((p) => !p)}>
                {preview ? 'Hide preview' : 'Preview'}
              </Button>
              <div className="flex-1" />
              <Button variant="danger" icon={<Trash2 className="h-4 w-4" />} onClick={remove}>
                Delete template
              </Button>
            </div>
          </Card>

          {preview && <ReportPaper template={draft} values={sampleValues(draft)} />}
        </div>
      )}
    </div>
  );
}

/* ============================ Criteria ============================ */

interface CriterionDraft {
  code: string;
  title: string;
  description: string;
  keywords: string;
}

const emptyCriterion: CriterionDraft = { code: '', title: '', description: '', keywords: '' };

function CriteriaEditor() {
  const { criteria, addCriterion, updateCriterion, deleteCriterion, currentUser, notify } = useWorkspace();
  const [editingId, setEditingId] = useState<string | 'new' | null>(null);
  const [form, setForm] = useState<CriterionDraft>(emptyCriterion);
  const [busy, setBusy] = useState(false);

  const active = [...criteria]
    .filter((c) => c.status === 'active')
    .sort((a, b) => a.code.localeCompare(b.code, undefined, { numeric: true }));

  const startEdit = (c: AccreditationCriterion) => {
    setEditingId(c.id);
    setForm({ code: c.code, title: c.title, description: c.description, keywords: (c.keywordHints || []).join(', ') });
  };

  const save = async () => {
    const code = form.code.trim();
    if (!/^\d+(\.\d+){0,3}$/.test(code)) return notify('error', 'Use a NAAC code like 3.1 or 3.1.2.');
    if (form.title.trim().length < 3) return notify('error', 'Enter a title for the criterion.');
    const keywordHints = form.keywords.split(',').map((k) => k.trim().toLowerCase()).filter(Boolean).slice(0, 30);
    setBusy(true);
    if (editingId === 'new') {
      const n = code.split('.')[0];
      const sameStandard = criteria.find((c) => c.standardId === `C${n}`);
      const due = new Date();
      due.setMonth(due.getMonth() + 6);
      await addCriterion({
        code,
        standardId: `C${n}`,
        standardTitle: sameStandard?.standardTitle ?? `Criterion ${n}`,
        title: form.title.trim(),
        description: form.description.trim(),
        department: currentUser.department,
        assigneeId: currentUser.id,
        assigneeName: currentUser.displayName,
        requiredCount: 1,
        dueDate: due.toISOString().slice(0, 10),
        keywordHints,
      });
    } else if (editingId) {
      await updateCriterion(editingId, { title: form.title.trim(), description: form.description.trim(), keywordHints });
    }
    setBusy(false);
    setEditingId(null);
  };

  const form_ = (
    <div className="grid gap-3 rounded-xl border border-brand-200 bg-brand-50/40 p-4 sm:grid-cols-[120px_1fr]">
      <div>
        <Label htmlFor="c-code">Code</Label>
        <input
          id="c-code"
          className={inputClass}
          value={form.code}
          disabled={editingId !== 'new'}
          placeholder="3.1"
          onChange={(e) => setForm({ ...form, code: e.target.value })}
        />
      </div>
      <div>
        <Label htmlFor="c-title">Title</Label>
        <input id="c-title" className={inputClass} value={form.title} onChange={(e) => setForm({ ...form, title: e.target.value })} />
      </div>
      <div className="sm:col-span-2">
        <Label htmlFor="c-desc">What evidence belongs here</Label>
        <textarea id="c-desc" className={`${inputClass} min-h-[70px]`} value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} />
      </div>
      <div className="sm:col-span-2">
        <Label htmlFor="c-kw" hint="(comma separated; helps the AI match reports)">Keywords</Label>
        <input id="c-kw" className={inputClass} value={form.keywords} onChange={(e) => setForm({ ...form, keywords: e.target.value })} />
      </div>
      <div className="flex gap-2 sm:col-span-2">
        <Button icon={<Save className="h-4 w-4" />} loading={busy} onClick={save}>
          Save
        </Button>
        <Button variant="ghost" onClick={() => setEditingId(null)}>
          Cancel
        </Button>
      </div>
    </div>
  );

  return (
    <Card>
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <StepTitle title="NAAC criteria" hint="The AI suggests one of these for every uploaded report." />
        <Button
          icon={<Plus className="h-4 w-4" />}
          onClick={() => {
            setEditingId('new');
            setForm(emptyCriterion);
          }}
        >
          Add criterion
        </Button>
      </div>
      {editingId === 'new' && <div className="mb-4">{form_}</div>}
      <ul className="divide-y divide-slate-100">
        {active.map((c) => (
          <li key={c.id} className="py-3">
            {editingId === c.id ? (
              form_
            ) : (
              <div className="flex items-start gap-3">
                <span className="mt-0.5 w-12 shrink-0 font-mono text-sm font-semibold text-brand-700">{c.code}</span>
                <div className="min-w-0 flex-1">
                  <p className="font-medium text-slate-800">{c.title}</p>
                  <p className="line-clamp-2 text-sm text-slate-500">{c.description}</p>
                </div>
                <Button variant="ghost" className="px-2" aria-label={`Edit ${c.code}`} onClick={() => startEdit(c)}>
                  <Pencil className="h-4 w-4" />
                </Button>
                <Button
                  variant="ghost"
                  className="px-2 text-red-600"
                  aria-label={`Delete ${c.code}`}
                  onClick={() => {
                    if (window.confirm(`Delete criterion ${c.code}?`)) void deleteCriterion(c.id);
                  }}
                >
                  <Trash2 className="h-4 w-4" />
                </Button>
              </div>
            )}
          </li>
        ))}
      </ul>
    </Card>
  );
}
