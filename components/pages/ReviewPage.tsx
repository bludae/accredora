'use client';

import React, { useMemo, useState } from 'react';
import { useSearchParams } from 'next/navigation';
import { CheckCircle2, Download, ExternalLink, Pencil, Save, Undo2, X } from 'lucide-react';
import { useWorkspace } from '@/components/WorkspaceContext';
import { ReportPaper } from '@/components/ReportPaper';
import { STATUS_TEXT } from '@/lib/status';
import { Badge, Button, Card, Label, Notice, PageHeader, formatDate, inputClass } from '@/components/ui/kit';
import { DOCX_MIME, PDF_MIME, base64ToBlob, downloadBlob, postJson, type BuiltReport } from '@/lib/client';
import { parseReportText, reportToPlainText, titleField, type ReportValues } from '@/lib/report';
import { pageById } from '@/lib/pages';
import { EVIDENCE_CLASS_LABELS, type EvidenceArtifact, type EvidenceTemplate } from '@/lib/types';
import { cn } from '@/lib/utils';

const page = pageById('review');

type Tab = 'todo' | 'returned' | 'verified';
const TABS: Array<{ id: Tab; label: string; match: (e: EvidenceArtifact) => boolean }> = [
  { id: 'todo', label: 'To review', match: (e) => e.status === 'pending' || e.status === 'under_review' },
  { id: 'returned', label: 'Returned', match: (e) => e.status === 'rejected' },
  { id: 'verified', label: 'Verified', match: (e) => e.status === 'verified' },
];

function templateFor(item: EvidenceArtifact, templates: EvidenceTemplate[]): EvidenceTemplate | undefined {
  return (
    templates.find((t) => item.tags.includes(t.name)) ||
    templates.find((t) => t.defaultDocumentClass === item.documentClass) ||
    templates[0]
  );
}

export function ReviewPage() {
  const { evidence, templates } = useWorkspace();
  // A link like /review?id=ev-123 (from the dashboard) opens that report straight away.
  const linkedId = useSearchParams().get('id');
  const linked = evidence.find((e) => e.id === linkedId);
  const [tab, setTab] = useState<Tab>(() => (linked ? TABS.find((t) => t.match(linked))?.id ?? 'todo' : 'todo'));
  const [selectedId, setSelectedId] = useState<string | null>(linked?.id ?? null);

  const lists = useMemo(() => {
    const sorted = [...evidence].sort((a, b) => b.createdAt.localeCompare(a.createdAt));
    return Object.fromEntries(TABS.map((t) => [t.id, sorted.filter(t.match)])) as Record<Tab, EvidenceArtifact[]>;
  }, [evidence]);

  const list = lists[tab];
  const selected = evidence.find((e) => e.id === selectedId) ?? null;

  return (
    <div className="space-y-6">
      <PageHeader title={page.label} hint={page.hint} />
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-[340px_minmax(0,1fr)]">
        <Card className="p-0 sm:p-0">
          <div className="flex border-b border-slate-200" role="tablist">
            {TABS.map((t) => (
              <button
                key={t.id}
                role="tab"
                aria-selected={tab === t.id}
                onClick={() => setTab(t.id)}
                className={cn(
                  'flex-1 border-b-2 px-3 py-3 text-sm font-semibold',
                  tab === t.id ? 'border-brand-600 text-brand-700' : 'border-transparent text-slate-500 hover:text-slate-800'
                )}
              >
                {t.label} <span className="text-xs text-slate-400">{lists[t.id].length}</span>
              </button>
            ))}
          </div>
          {list.length === 0 ? (
            <p className="p-5 text-sm text-slate-500">Nothing here.</p>
          ) : (
            <ul className="max-h-[70vh] divide-y divide-slate-100 overflow-y-auto">
              {list.map((e) => (
                <li key={e.id}>
                  <button
                    onClick={() => setSelectedId(e.id)}
                    className={cn('w-full px-5 py-3 text-left hover:bg-slate-50', selectedId === e.id && 'bg-brand-50')}
                  >
                    <p className="truncate font-medium text-slate-800">{e.title}</p>
                    <p className="text-xs text-slate-500">
                      {e.uploadedByName} · {formatDate(e.createdAt)}
                    </p>
                    {e.aiGaps.length > 0 && tab === 'todo' && (
                      <p className="mt-1 text-xs text-amber-700">{e.aiGaps.length} warning{e.aiGaps.length > 1 ? 's' : ''}</p>
                    )}
                  </button>
                </li>
              ))}
            </ul>
          )}
        </Card>

        {selected ? (
          <ReviewDetail key={selected.id} item={selected} template={templateFor(selected, templates)} templates={templates} />
        ) : (
          <Card className="flex min-h-[240px] items-center justify-center">
            <p className="text-slate-500">Choose a report on the left to see its summary.</p>
          </Card>
        )}
      </div>
    </div>
  );
}

function ReviewDetail({
  item,
  template: initialTemplate,
  templates,
}: {
  item: EvidenceArtifact;
  template: EvidenceTemplate | undefined;
  templates: EvidenceTemplate[];
}) {
  const { criteria, reviewEvidence, updateEvidenceMetadata, notify } = useWorkspace();
  const [templateId, setTemplateId] = useState(initialTemplate?.id ?? '');
  const template = templates.find((t) => t.id === templateId) ?? initialTemplate;
  const [editing, setEditing] = useState(false);
  const [values, setValues] = useState<ReportValues>(() =>
    template ? parseReportText(template, item.extractedText || '') : {}
  );
  const [note, setNote] = useState(item.reviewNote || '');
  const [busy, setBusy] = useState<'' | 'save' | 'verify' | 'return' | 'pdf' | 'docx'>('');

  const status = STATUS_TEXT[item.status];
  const criteriaNames = item.criterionIds
    .map((id) => criteria.find((c) => c.id === id))
    .filter(Boolean)
    .map((c) => `${c!.code} ${c!.title}`);
  const keywords = (item.keywords?.textRank?.length ? item.keywords.textRank : item.tags).slice(0, 8);
  const open = item.status === 'pending' || item.status === 'under_review';

  const changeTemplate = (id: string) => {
    setTemplateId(id);
    const t = templates.find((x) => x.id === id);
    if (t) setValues(parseReportText(t, item.extractedText || ''));
  };

  const save = async () => {
    if (!template) return;
    setBusy('save');
    const tf = titleField(template);
    const nextVersion = `v${(parseInt(String(item.version).match(/\d+/)?.[0] ?? '1', 10) || 1) + 1}`;
    await updateEvidenceMetadata(
      item.id,
      {
        title: (tf && values[tf.name]?.trim()) || item.title,
        extractedText: reportToPlainText(template, values).slice(0, 20000),
        version: nextVersion,
      },
      `Reviewer edited the report "${item.title}" (${nextVersion}).`
    );
    setBusy('');
    setEditing(false);
    notify('success', 'Your changes were saved.');
  };

  const download = async (kind: 'pdf' | 'docx') => {
    if (!template) return;
    setBusy(kind);
    try {
      const built = await postJson<BuiltReport>('/api/reports/build', { template, values });
      if (kind === 'pdf') downloadBlob(base64ToBlob(built.pdfBase64, PDF_MIME), `${built.fileNameBase}.pdf`);
      else downloadBlob(base64ToBlob(built.docxBase64, DOCX_MIME), `${built.fileNameBase}.docx`);
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'Could not build the file.');
    } finally {
      setBusy('');
    }
  };

  const decide = async (decision: 'verified' | 'rejected') => {
    if (decision === 'rejected' && !note.trim()) {
      notify('error', 'Write what the staff member should change before returning the report.');
      return;
    }
    setBusy(decision === 'verified' ? 'verify' : 'return');
    await reviewEvidence(item.id, decision, note);
    setBusy('');
  };

  return (
    <div className="space-y-6">
      <Card>
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="min-w-0">
            <h2 className="font-display text-xl font-semibold text-slate-900">{item.title}</h2>
            <p className="mt-1 text-sm text-slate-500">
              Sent by {item.uploadedByName} · {formatDate(item.createdAt)} · {item.department} · {item.version}
            </p>
          </div>
          <Badge tone={status.tone}>{status.label}</Badge>
        </div>

        <div className="mt-5 rounded-xl bg-slate-50 p-4">
          <p className="mb-1 text-xs font-semibold uppercase tracking-wide text-slate-500">Quick summary</p>
          <p className="text-slate-800">{item.summary}</p>
        </div>

        <dl className="mt-4 grid gap-4 text-sm sm:grid-cols-2">
          <div>
            <dt className="text-slate-500">Report type (AI)</dt>
            <dd className="font-medium text-slate-800">
              {item.documentClass ? EVIDENCE_CLASS_LABELS[item.documentClass] : 'Not detected'}
            </dd>
          </div>
          <div>
            <dt className="text-slate-500">NAAC criterion (AI)</dt>
            <dd className="font-medium text-slate-800">{criteriaNames.join(', ') || 'None suggested'}</dd>
          </div>
          {keywords.length > 0 && (
            <div className="sm:col-span-2">
              <dt className="text-slate-500">Key topics</dt>
              <dd className="mt-1 flex flex-wrap gap-1.5">
                {keywords.map((k) => (
                  <Badge key={k}>{k}</Badge>
                ))}
              </dd>
            </div>
          )}
        </dl>

        <div className="mt-4">
          {item.aiGaps.length === 0 ? (
            <p className="flex items-center gap-2 text-sm text-emerald-700">
              <CheckCircle2 className="h-4 w-4" aria-hidden /> All basic checks passed.
            </p>
          ) : (
            <Notice tone="warning">
              <p className="mb-1 font-semibold">Warnings from the upload checks</p>
              <ul className="list-disc space-y-0.5 pl-5">
                {item.aiGaps.map((g, i) => (
                  <li key={i}>{g}</li>
                ))}
              </ul>
            </Notice>
          )}
        </div>

        <div className="mt-5 flex flex-wrap gap-3">
          {item.downloadUrl ? (
            <a
              href={item.downloadUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-2 rounded-lg border border-slate-300 bg-white px-4 py-2.5 text-sm font-semibold text-slate-800 hover:bg-slate-50"
            >
              <ExternalLink className="h-4 w-4" aria-hidden /> Open uploaded file
            </a>
          ) : (
            <span className="self-center text-sm text-slate-400">The original file is not available in this demo.</span>
          )}
          {!editing && (
            <Button variant="secondary" icon={<Pencil className="h-4 w-4" />} onClick={() => setEditing(true)}>
              View & edit report
            </Button>
          )}
        </div>
      </Card>

      {editing && template && (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center gap-3">
            <label className="text-sm text-slate-600" htmlFor="rv-template">
              Read it as:
            </label>
            <select id="rv-template" className={`${inputClass} w-auto`} value={template.id} onChange={(e) => changeTemplate(e.target.value)}>
              {templates.map((t) => (
                <option key={t.id} value={t.id}>
                  {t.name}
                </option>
              ))}
            </select>
            <p className="text-xs text-slate-500">The text of the file is split into the template&apos;s sections. Fix anything that was read wrongly.</p>
          </div>
          <ReportPaper template={template} values={values} onChange={(n, v) => setValues((p) => ({ ...p, [n]: v }))} />
          <div className="flex flex-wrap gap-3">
            <Button icon={<Save className="h-4 w-4" />} loading={busy === 'save'} onClick={save}>
              Save changes
            </Button>
            <Button variant="secondary" icon={<Download className="h-4 w-4" />} loading={busy === 'pdf'} onClick={() => download('pdf')}>
              Download PDF
            </Button>
            <Button variant="secondary" icon={<Download className="h-4 w-4" />} loading={busy === 'docx'} onClick={() => download('docx')}>
              Download Word
            </Button>
            <Button variant="ghost" icon={<X className="h-4 w-4" />} onClick={() => setEditing(false)}>
              Close editor
            </Button>
          </div>
        </div>
      )}

      <Card>
        <Label htmlFor="rv-note" hint={open ? '(needed when returning)' : ''}>
          Note to the staff member
        </Label>
        <textarea
          id="rv-note"
          className={`${inputClass} min-h-[90px]`}
          value={note}
          onChange={(e) => setNote(e.target.value)}
          placeholder="e.g. Please add the number of participants and one more outcome."
        />
        <div className="mt-4 flex flex-wrap gap-3">
          <Button variant="success" icon={<CheckCircle2 className="h-4 w-4" />} loading={busy === 'verify'} onClick={() => decide('verified')} disabled={item.status === 'verified'}>
            Verify
          </Button>
          <Button variant="danger" icon={<Undo2 className="h-4 w-4" />} loading={busy === 'return'} onClick={() => decide('rejected')} disabled={item.status === 'rejected'}>
            Return to staff
          </Button>
        </div>
      </Card>
    </div>
  );
}
