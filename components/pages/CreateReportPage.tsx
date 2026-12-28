'use client';

import React, { useMemo, useState } from 'react';
import { useRouter } from 'next/navigation';
import { CheckCircle2, Download, FileText, ImageIcon, RotateCcw, Send, Sparkles, Trash2, XCircle } from 'lucide-react';
import { useWorkspace } from '@/components/WorkspaceContext';
import { useHandoff } from '@/components/Handoff';
import { ReportPaper } from '@/components/ReportPaper';
import { Button, Card, FileDrop, Label, Notice, PageHeader, StepTitle, inputClass } from '@/components/ui/kit';
import {
  ACCEPTED_FILES,
  DOCX_MIME,
  PDF_MIME,
  base64ToBlob,
  downloadBlob,
  extractFile,
  isImage,
  postJson,
  shrinkImage,
  type BuiltReport,
} from '@/lib/client';
import { detailFields, sectionFields, titleField, type ReportValues } from '@/lib/report';
import type { DraftNote } from '@/lib/report-draft';
import { pageById } from '@/lib/pages';

interface EventFile {
  id: string;
  file: File;
  status: 'reading' | 'done' | 'error';
  text: string;
  error?: string;
  /** Images can be printed in the report's "Photographs" section. */
  photoDataUrl?: string;
  usePhoto: boolean;
}

const page = pageById('create');

export function CreateReportPage() {
  const { templates, institutionConfig, notify } = useWorkspace();
  const router = useRouter();
  const { setHandoff } = useHandoff();

  const [templateId, setTemplateId] = useState(templates[0]?.id ?? '');
  const template = templates.find((t) => t.id === templateId) ?? templates[0];
  const [files, setFiles] = useState<EventFile[]>([]);
  const [summary, setSummary] = useState('');
  const [values, setValues] = useState<ReportValues | null>(null);
  const [notes, setNotes] = useState<Record<string, string>>({});
  const [writerMessage, setWriterMessage] = useState<{ tone: 'info' | 'warning'; text: string } | null>(null);
  const [writing, setWriting] = useState(false);
  const [busy, setBusy] = useState<'' | 'pdf' | 'docx' | 'send'>('');

  const reading = files.some((f) => f.status === 'reading');
  const photos = files.filter((f) => f.usePhoto && f.photoDataUrl).map((f) => f.photoDataUrl as string);
  const summaryWords = summary.trim() ? summary.trim().split(/\s+/).length : 0;
  const readableFiles = files.filter((f) => f.status === 'done' && f.text.trim());
  const canWrite = !reading && (summaryWords >= 8 || readableFiles.length > 0);

  const missingRequired = useMemo(() => {
    if (!template || !values) return [];
    return template.fields
      .filter((f) => f.required && f.type !== 'photo-list' && !String(values[f.name] || '').trim())
      .map((f) => f.label);
  }, [template, values]);

  if (!template) {
    return <Notice tone="warning">No report template exists yet. Ask the IQAC admin to add one.</Notice>;
  }

  const addFiles = (incoming: File[]) => {
    const fresh: EventFile[] = incoming.slice(0, 12 - files.length).map((file) => ({
      id: `${file.name}-${file.size}-${Math.random().toString(36).slice(2, 7)}`,
      file,
      status: 'reading',
      text: '',
      usePhoto: isImage(file),
    }));
    if (fresh.length < incoming.length) notify('info', 'You can add up to 12 files per report.');
    setFiles((prev) => [...prev, ...fresh]);
    for (const item of fresh) {
      const update = (patch: Partial<EventFile>) =>
        setFiles((prev) => prev.map((f) => (f.id === item.id ? { ...f, ...patch } : f)));
      (async () => {
        try {
          const photoDataUrl = isImage(item.file) ? await shrinkImage(item.file) : undefined;
          const extracted = await extractFile(item.file);
          update({ status: 'done', text: extracted.extractedText || '', photoDataUrl });
        } catch (err) {
          update({ status: 'error', error: err instanceof Error ? err.message : 'Could not read this file.' });
        }
      })();
    }
  };

  const writeReport = async () => {
    setWriting(true);
    setWriterMessage(null);
    try {
      const res = await postJson<{ values: ReportValues; notes: DraftNote[]; writer: 'gemini' | 'local'; message?: string }>(
        '/api/reports/draft',
        {
          template,
          summary,
          sources: readableFiles.map((f) => ({ fileName: f.file.name, text: f.text })),
          localOnly: institutionConfig.confidentialLocalOnly,
        }
      );
      setValues(res.values);
      setNotes(Object.fromEntries(res.notes.map((n) => [n.field, n.how])));
      setWriterMessage(
        res.writer === 'gemini'
          ? { tone: 'info', text: 'The AI wrote this draft from your summary and files. Read it carefully and fix anything that is wrong.' }
          : { tone: 'warning', text: res.message || 'The offline engine made this draft. Please complete the empty parts.' }
      );
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'Could not write the report.');
    } finally {
      setWriting(false);
    }
  };

  const build = async (): Promise<BuiltReport | null> => {
    if (!values) return null;
    try {
      return await postJson<BuiltReport>('/api/reports/build', {
        template,
        values,
        photos: photos.map((dataUrl, i) => ({ name: `photo-${i + 1}`, dataUrl })),
      });
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'Could not build the report file.');
      return null;
    }
  };

  const download = async (kind: 'pdf' | 'docx') => {
    setBusy(kind);
    const built = await build();
    setBusy('');
    if (!built) return;
    if (kind === 'pdf') downloadBlob(base64ToBlob(built.pdfBase64, PDF_MIME), `${built.fileNameBase}.pdf`);
    else downloadBlob(base64ToBlob(built.docxBase64, DOCX_MIME), `${built.fileNameBase}.docx`);
  };

  const sendForReview = async () => {
    setBusy('send');
    const built = await build();
    setBusy('');
    if (!built) return;
    const file = new File([base64ToBlob(built.pdfBase64, PDF_MIME)], `${built.fileNameBase}.pdf`, { type: PDF_MIME });
    setHandoff({ file, templateId: template.id, text: built.text });
    router.push('/upload');
  };

  const startOver = () => {
    setFiles([]);
    setSummary('');
    setValues(null);
    setNotes({});
    setWriterMessage(null);
  };

  const setValue = (name: string, value: string) => setValues((prev) => ({ ...(prev || {}), [name]: value }));
  const details = detailFields(template);

  return (
    <div className="space-y-6">
      <PageHeader
        title={page.label}
        hint={page.hint}
        actions={
          values && (
            <Button variant="ghost" icon={<RotateCcw className="h-4 w-4" />} onClick={startOver}>
              Start a new report
            </Button>
          )
        }
      />

      {!values && (
        <>
          <Card>
            <StepTitle step={1} title="Choose the report type" />
            <select
              aria-label="Report type"
              className={inputClass}
              value={template.id}
              onChange={(e) => setTemplateId(e.target.value)}
            >
              {templates.map((t) => (
                <option key={t.id} value={t.id}>
                  {t.name}
                </option>
              ))}
            </select>
            {template.description && <p className="mt-2 text-sm text-slate-500">{template.description}</p>}
          </Card>

          <Card>
            <StepTitle
              step={2}
              title="Add the event files"
              hint="Circular, notice, poster, brochure, attendance sheet and photos. The text in each file is read automatically (posters and photos too)."
            />
            <FileDrop
              accept={ACCEPTED_FILES}
              multiple
              onFiles={addFiles}
              title="Click to choose files, or drop them here"
              hint="PDF, Word, Excel, CSV, text, JPG or PNG · up to 15 MB each"
            />
            {files.length > 0 && (
              <ul className="mt-4 divide-y divide-slate-100 rounded-xl border border-slate-200">
                {files.map((f) => (
                  <li key={f.id} className="flex flex-wrap items-center gap-3 px-4 py-3">
                    {isImage(f.file) ? (
                      <ImageIcon className="h-5 w-5 shrink-0 text-slate-400" aria-hidden />
                    ) : (
                      <FileText className="h-5 w-5 shrink-0 text-slate-400" aria-hidden />
                    )}
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-sm font-medium text-slate-800">{f.file.name}</p>
                      <p className="text-xs text-slate-500">
                        {f.status === 'reading' && 'Reading…'}
                        {f.status === 'done' && (f.text.trim() ? `${f.text.trim().split(/\s+/).length} words read` : 'No text found (fine for photos)')}
                        {f.status === 'error' && <span className="text-red-600">{f.error}</span>}
                      </p>
                    </div>
                    {f.photoDataUrl && (
                      <label className="flex items-center gap-2 text-xs text-slate-600">
                        <input
                          type="checkbox"
                          checked={f.usePhoto}
                          onChange={(e) =>
                            setFiles((prev) => prev.map((x) => (x.id === f.id ? { ...x, usePhoto: e.target.checked } : x)))
                          }
                        />
                        Put in report as a photo
                      </label>
                    )}
                    {f.status === 'done' && <CheckCircle2 className="h-4 w-4 text-emerald-600" aria-label="Read" />}
                    {f.status === 'error' && <XCircle className="h-4 w-4 text-red-600" aria-label="Failed" />}
                    <button
                      type="button"
                      aria-label={`Remove ${f.file.name}`}
                      className="rounded p-1 text-slate-400 hover:bg-slate-100 hover:text-red-600"
                      onClick={() => setFiles((prev) => prev.filter((x) => x.id !== f.id))}
                    >
                      <Trash2 className="h-4 w-4" />
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </Card>

          <Card>
            <StepTitle
              step={3}
              title="Summarise the event in a few lines"
              hint="What happened, who organised it, when and where, and why. Only write facts; review the generated report for errors."
            />
            <textarea
              aria-label="Event summary"
              className={`${inputClass} min-h-[140px]`}
              value={summary}
              onChange={(e) => setSummary(e.target.value)}
              placeholder="e.g. The Red Ribbon Club organised a Digital Poster Making Competition on 24 November 2026 at 2:50 PM in Savio Hall for World AIDS Day. Students designed posters on HIV/AIDS awareness and ending stigma using digital tools…"
            />
            <div className="mt-4 flex flex-wrap items-center justify-between gap-3">
              <p className="text-sm text-slate-500">
                {reading ? 'Wait until all files are read…' : !canWrite ? 'Write at least one sentence or add a file with text.' : 'Ready.'}
              </p>
              <Button icon={<Sparkles className="h-4 w-4" />} loading={writing} disabled={!canWrite} onClick={writeReport}>
                {writing ? 'Writing the report…' : 'Write the report'}
              </Button>
            </div>
          </Card>
        </>
      )}

      {values && (
        <>
          {writerMessage && <Notice tone={writerMessage.tone}>{writerMessage.text}</Notice>}

          {details.length > 0 && (
            <Card>
              <StepTitle title="Event details" hint="Used to write the report and to file it under the right department." />
              <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
                {details.map((f) => (
                  <div key={f.name}>
                    <Label htmlFor={`d-${f.name}`} hint={f.required ? '' : '(optional)'}>
                      {f.label}
                    </Label>
                    {f.type === 'select' ? (
                      <select id={`d-${f.name}`} className={inputClass} value={values[f.name] || ''} onChange={(e) => setValue(f.name, e.target.value)}>
                        <option value="">Choose…</option>
                        {(f.options || []).map((o) => (
                          <option key={o}>{o}</option>
                        ))}
                      </select>
                    ) : (
                      <input
                        id={`d-${f.name}`}
                        className={inputClass}
                        type={f.type === 'date' ? 'date' : f.type === 'number' ? 'number' : 'text'}
                        value={values[f.name] || ''}
                        placeholder={f.placeholder}
                        onChange={(e) => setValue(f.name, e.target.value)}
                      />
                    )}
                    {notes[f.name] && <p className="mt-1 text-xs text-slate-400">{notes[f.name]}</p>}
                  </div>
                ))}
              </div>
            </Card>
          )}

          <div>
            <p className="mb-3 text-sm text-slate-500">
              Edit the report directly on the page below. The yellow boxes can be changed.
            </p>
            <ReportPaper template={template} values={values} onChange={setValue} photos={photos} notes={notes} />
          </div>

          <Card className="sticky bottom-3 z-10">
            {missingRequired.length > 0 && (
              <p className="mb-3 text-sm text-amber-700">Still empty: {missingRequired.join(', ')}.</p>
            )}
            <div className="flex flex-wrap items-center gap-3">
              <Button variant="secondary" icon={<Download className="h-4 w-4" />} loading={busy === 'pdf'} onClick={() => download('pdf')}>
                Download PDF
              </Button>
              <Button variant="secondary" icon={<Download className="h-4 w-4" />} loading={busy === 'docx'} onClick={() => download('docx')}>
                Download Word
              </Button>
              <div className="flex-1" />
              <Button
                icon={<Send className="h-4 w-4" />}
                loading={busy === 'send'}
                disabled={!titleField(template) || !values[titleField(template)!.name] || sectionFields(template).every((f) => !values[f.name])}
                onClick={sendForReview}
              >
                Check & send for review
              </Button>
            </div>
          </Card>
        </>
      )}
    </div>
  );
}
