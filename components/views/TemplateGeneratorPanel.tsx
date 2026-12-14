'use client';

import React, { useMemo, useState } from 'react';
import {
  FileText,
  Download,
  Sparkles,
  ImagePlus,
  Trash2,
  Check,
  X,
  Loader2,
  AlertTriangle,
  Archive,
  Paperclip,
  Wand2,
} from 'lucide-react';
import { useWorkspace } from '../WorkspaceContext';
import { uploadEvidenceFile } from '@/lib/firebase';
import { EVIDENCE_CLASS_LABELS } from '@/lib/types';
import type { ExtractionMethod } from '@/lib/types';
import { suggestTemplateValues, type AutofillSuggestion } from '@/lib/ml/template-autofill';
import { mergeSuggestions } from '@/lib/ai-autofill';

/** A supporting file for the programme (circular, brochure, attendance sheet, minutes ...). */
interface ProgrammeFile {
  id: string;
  file: File;
  fileName: string;
  fileType: string;
  status: 'reading' | 'ready' | 'error';
  extractedText: string;
  sha256?: string;
  extractionMethod?: ExtractionMethod;
  ocrConfidence?: number;
  /** Which reader turned an image into text. */
  ocrEngine?: 'gemini' | 'tesseract';
  error?: string;
}

const PROGRAMME_FILE_EXTS = ['pdf', 'docx', 'xlsx', 'csv', 'txt', 'md', 'jpg', 'jpeg', 'png', 'webp'];
const MAX_PROGRAMME_FILES = 10;
const MAX_PROGRAMME_FILE_BYTES = 15 * 1024 * 1024;

const CONFIDENCE_STYLES: Record<AutofillSuggestion['confidence'], string> = {
  high: 'bg-emerald-50 text-emerald-800 border-emerald-200',
  medium: 'bg-amber-50 text-amber-800 border-amber-200',
  low: 'bg-slate-100 text-slate-700 border-slate-300',
};

interface UploadedPhoto {
  id: string;
  name: string;
  dataUrl: string;
  caption: string;
}

interface GeneratedPayload {
  docxBase64: string;
  pdfBase64: string;
  suggestedFileNameBase: string;
  extractedText: string;
}

function base64ToBlob(base64: string, mimeType: string): Blob {
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return new Blob([bytes], { type: mimeType });
}

function triggerBlobDownload(blob: Blob, fileName: string) {
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = fileName;
  link.click();
  URL.revokeObjectURL(url);
}

export function TemplateGeneratorPanel() {
  const {
    templates,
    criteria,
    institutionConfig,
    cloudConnected,
    can,
    addEvidence,
    recordAuditEvent,
    notify,
  } = useWorkspace();

  const [selectedTemplateId, setSelectedTemplateId] = useState<string>(templates[0]?.id || '');
  const activeTemplate = useMemo(
    () => templates.find((t) => t.id === selectedTemplateId) || templates[0] || null,
    [selectedTemplateId, templates]
  );

  const [values, setValues] = useState<Record<string, string>>({});
  const [department, setDepartment] = useState<string>(
    institutionConfig.departments[0] || 'IQAC'
  );
  const [criterionId, setCriterionId] = useState<string>('');
  const [photos, setPhotos] = useState<UploadedPhoto[]>([]);
  const [programmeFiles, setProgrammeFiles] = useState<ProgrammeFile[]>([]);
  const [suggestions, setSuggestions] = useState<AutofillSuggestion[] | null>(null);
  const [aiChecking, setAiChecking] = useState(false);
  const [aiNote, setAiNote] = useState<string | null>(null);

  // Side-by-side Gemini wording refinement state
  const [improvingField, setImprovingField] = useState<string | null>(null);
  const [wordingSuggestion, setWordingSuggestion] = useState<{
    fieldName: string;
    fieldLabel: string;
    originalText: string;
    improvedText: string;
  } | null>(null);

  // Generation & save state
  const [generating, setGenerating] = useState(false);
  const [savingToRepo, setSavingToRepo] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [generated, setGenerated] = useState<GeneratedPayload | null>(null);

  const activeCriteria = useMemo(
    () => criteria.filter((c) => c.status === 'active'),
    [criteria]
  );

  const resolvedCriterion = useMemo(() => {
    if (criterionId) {
      return activeCriteria.find((c) => c.id === criterionId) || null;
    }
    if (activeTemplate?.defaultCriterionCode) {
      return (
        activeCriteria.find((c) => c.code === activeTemplate.defaultCriterionCode) ||
        activeCriteria[0] ||
        null
      );
    }
    return activeCriteria[0] || null;
  }, [activeCriteria, activeTemplate, criterionId]);

  const handleSelectTemplate = (id: string) => {
    setSelectedTemplateId(id);
    setValues({});
    setPhotos([]);
    setGenerated(null);
    setWordingSuggestion(null);
    setSuggestions(null);
    setAiNote(null); // programme files are kept; suggestions depend on the template's fields
    setError(null);
    const nextTpl = templates.find((t) => t.id === id);
    if (nextTpl?.defaultCriterionCode) {
      const matched = activeCriteria.find((c) => c.code === nextTpl.defaultCriterionCode);
      setCriterionId(matched?.id || '');
    }
  };

  const handlePhotoSelect = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(e.target.files || []).slice(0, 6 - photos.length);
    for (const file of files) {
      if (!/^image\/(png|jpe?g)$/i.test(file.type)) {
        notify('error', `Skipped "${file.name}": only PNG or JPG images can be embedded in DOCX/PDF.`);
        continue;
      }
      if (file.size > 5 * 1024 * 1024) {
        notify('error', `Skipped "${file.name}": photo exceeds 5 MB.`);
        continue;
      }
      const dataUrl = await new Promise<string>((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(String(reader.result || ''));
        reader.onerror = () => reject(new Error('Failed to read image'));
        reader.readAsDataURL(file);
      });
      setPhotos((prev) => [
        ...prev,
        {
          id: `photo-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
          name: file.name,
          dataUrl,
          caption: file.name.replace(/\.[^.]+$/, '').replace(/[_-]+/g, ' '),
        },
      ]);
    }
    e.target.value = '';
  };

  const readyProgrammeFiles = programmeFiles.filter((f) => f.status === 'ready');
  const readingProgrammeFiles = programmeFiles.some((f) => f.status === 'reading');

  const updateProgrammeFile = (id: string, patch: Partial<ProgrammeFile>) =>
    setProgrammeFiles((prev) => prev.map((f) => (f.id === id ? { ...f, ...patch } : f)));

  /** Sends each file to /api/extract (text layer, DOCX/XLSX parsing or OCR) and keeps the text. */
  const handleProgrammeFileSelect = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const picked = Array.from(e.target.files || []);
    e.target.value = '';
    const room = MAX_PROGRAMME_FILES - programmeFiles.length;
    if (picked.length > room) {
      notify('error', `You can attach up to ${MAX_PROGRAMME_FILES} programme files; extra files were skipped.`);
    }
    const accepted: ProgrammeFile[] = [];
    for (const file of picked.slice(0, Math.max(0, room))) {
      const ext = (file.name.split('.').pop() || '').toLowerCase();
      if (!PROGRAMME_FILE_EXTS.includes(ext)) {
        notify('error', `Skipped "${file.name}": unsupported file type.`);
        continue;
      }
      if (file.size > MAX_PROGRAMME_FILE_BYTES) {
        notify('error', `Skipped "${file.name}": larger than 15 MB.`);
        continue;
      }
      accepted.push({
        id: `pf-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
        file,
        fileName: file.name,
        fileType: ext.toUpperCase(),
        status: 'reading',
        extractedText: '',
      });
    }
    if (accepted.length === 0) return;
    setProgrammeFiles((prev) => [...prev, ...accepted]);
    setSuggestions(null);
    setAiNote(null);

    await Promise.all(
      accepted.map(async (pf) => {
        try {
          const form = new FormData();
          form.append('file', pf.file);
          if (institutionConfig.confidentialLocalOnly) form.append('localOnly', 'true');
          const res = await fetch('/api/extract', { method: 'POST', body: form });
          const data = await res.json();
          if (!res.ok) {
            updateProgrammeFile(pf.id, { status: 'error', error: data.error || 'Could not read this file.' });
            return;
          }
          const text = typeof data.extractedText === 'string' ? data.extractedText : '';
          updateProgrammeFile(pf.id, {
            status: 'ready',
            extractedText: text,
            sha256: data.sha256,
            extractionMethod: data.extractionMethod,
            ocrConfidence: data.ocrConfidence,
            ocrEngine: data.ocrEngine === 'gemini' || data.ocrEngine === 'tesseract' ? data.ocrEngine : undefined,
            error: text.trim() ? undefined : 'No readable text found (it will still be listed as an annexure).',
          });
        } catch (err) {
          updateProgrammeFile(pf.id, {
            status: 'error',
            error: err instanceof Error ? err.message : 'Could not read this file.',
          });
        }
      })
    );
  };

  /**
   * 1. Runs the from-scratch auto-fill (key-value lines, NER, regex, TextRank) in the browser and
   *    shows its suggestions straight away.
   * 2. Unless Local-Only Mode is on, asks Gemini to fill the form too. The server keeps only
   *    answers whose quoted words are found in the files, and the two lists are merged.
   */
  const handleSuggestValues = async () => {
    if (!activeTemplate) return;
    const sources = readyProgrammeFiles
      .filter((f) => f.extractedText.trim())
      .map((f) => ({ fileName: f.fileName, text: f.extractedText }));
    if (sources.length === 0) {
      setError('None of the attached files contain readable text yet. Add a circular, brochure or report notes.');
      return;
    }
    setError(null);
    setAiNote(null);
    const local = suggestTemplateValues(activeTemplate, sources, {
      departments: institutionConfig.departments,
      venues: institutionConfig.venues,
      organisations: institutionConfig.organisations,
    });
    setSuggestions(local);
    const fillable = activeTemplate.fields.filter((f) => f.type !== 'photo-list');

    if (institutionConfig.confidentialLocalOnly) {
      notify(
        local.length ? 'success' : 'info',
        local.length
          ? `Found suggestions for ${local.length} of ${fillable.length} fields (Local-Only Mode). Review them before applying.`
          : 'No field values could be found in these files. Please fill the form manually.'
      );
      return;
    }

    setAiChecking(true);
    try {
      const res = await fetch('/api/ai/autofill-template', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          templateName: activeTemplate.name,
          fields: fillable.map((f) => ({
            name: f.name,
            label: f.label,
            type: f.type,
            required: f.required,
            options: f.options,
          })),
          sources,
          confidentialLocalOnly: institutionConfig.confidentialLocalOnly,
        }),
      });
      const data = await res.json().catch(() => ({}));
      const aiSuggestions: AutofillSuggestion[] = Array.isArray(data.suggestions) ? data.suggestions : [];
      const merged = mergeSuggestions(
        local,
        aiSuggestions,
        fillable.map((f) => f.name)
      );
      setSuggestions(merged);
      const rejectedCount = Array.isArray(data.rejected) ? data.rejected.length : 0;
      setAiNote(
        typeof data.skipped === 'string'
          ? data.skipped
          : `Gemini suggested ${aiSuggestions.length + rejectedCount} value(s); ${aiSuggestions.length} were confirmed in your files${
              rejectedCount ? ` and ${rejectedCount} could not be confirmed, so they were left out` : ''
            }.`
      );
      notify(
        merged.length ? 'success' : 'info',
        merged.length
          ? `Found suggestions for ${merged.length} of ${fillable.length} fields. Review them before applying.`
          : 'No field values could be found in these files. Please fill the form manually.'
      );
    } catch {
      setAiNote('Gemini could not be reached, so only local suggestions are shown.');
    } finally {
      setAiChecking(false);
    }
  };

  const applySuggestion = (s: AutofillSuggestion) => {
    setValues((prev) => ({ ...prev, [s.fieldName]: s.value }));
    if (s.fieldName === 'department' && institutionConfig.departments.includes(s.value)) {
      setDepartment(s.value);
    }
    setSuggestions((prev) => (prev ? prev.filter((x) => x.fieldName !== s.fieldName) : prev));
  };

  /** Applies suggestions only to fields that are still empty, so typed text is never overwritten. */
  const applySuggestionsToEmptyFields = () => {
    if (!suggestions) return;
    const toApply = suggestions.filter((s) => !(values[s.fieldName] || '').trim());
    toApply.forEach(applySuggestion);
    notify(
      'success',
      toApply.length
        ? `Filled ${toApply.length} empty field(s). Please check every value before generating.`
        : 'All suggested fields already have text; use Apply on a single field to replace it.'
    );
  };

  const handleImproveWording = async (fieldName: string, fieldLabel: string) => {
    const currentText = (values[fieldName] || '').trim();
    if (currentText.length < 10) {
      setError(`Write at least 10 characters in "${fieldLabel}" before improving wording.`);
      return;
    }
    setError(null);
    setImprovingField(fieldName);
    setWordingSuggestion(null);
    try {
      const res = await fetch('/api/documents/improve-wording', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          fieldLabel,
          text: currentText,
          templateName: activeTemplate?.name || 'NAAC Evidence Document',
          confidentialLocalOnly: institutionConfig.confidentialLocalOnly,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || 'Wording improvement failed.');
        return;
      }
      setWordingSuggestion({
        fieldName,
        fieldLabel,
        originalText: currentText,
        improvedText: data.improvedText,
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to reach wording assistant.');
    } finally {
      setImprovingField(null);
    }
  };

  const handleGenerateFiles = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeTemplate) return;

    // Validate required fields
    for (const field of activeTemplate.fields) {
      if (field.required && field.type !== 'photo-list' && !(values[field.name] || '').trim()) {
        setError(`Please fill in the required field: ${field.label}.`);
        return;
      }
    }

    setError(null);
    setGenerating(true);
    try {
      const res = await fetch('/api/documents/generate-docx', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          template: activeTemplate,
          values,
          department,
          criterionCode: resolvedCriterion?.code || activeTemplate.defaultCriterionCode || 'C1.1',
          annexures: readyProgrammeFiles.map((f) => ({ fileName: f.fileName, fileType: f.fileType })),
          photos: photos.map((p) => ({
            name: p.name,
            dataUrl: p.dataUrl,
            caption: p.caption,
          })),
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || 'Failed to generate DOCX and PDF files.');
        return;
      }
      setGenerated(data);
      notify('success', `Generated DOCX and PDF from "${activeTemplate.name}".`);
      await recordAuditEvent(
        'TEMPLATE_DOCX_GENERATED',
        'document',
        activeTemplate.id,
        `Generated NAAC ${activeTemplate.name} DOCX + PDF for ${department}`
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Document generation failed.');
    } finally {
      setGenerating(false);
    }
  };

  const handleSaveToRepository = async () => {
    if (!generated || !activeTemplate) return;
    setSavingToRepo(true);
    setError(null);
    try {
      const docxBlob = base64ToBlob(
        generated.docxBase64,
        'application/vnd.openxmlformats-officedocument.wordprocessingml.document'
      );
      const fileName = `${generated.suggestedFileNameBase}.docx`;
      const fileObj = new File([docxBlob], fileName, {
        type: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
      });

      const uploaded = await uploadEvidenceFile(
        fileObj,
        fileName,
        `ev-tpl-${Date.now().toString(36)}`,
        cloudConnected
      );
      const titleValue =
        values.title ||
        values.eventTitle ||
        values.programmeTitle ||
        values.meetingTitle ||
        values.achievementTitle ||
        `${activeTemplate.name} — ${department}`;

      const saved = await addEvidence({
        title: titleValue.trim(),
        fileName,
        fileType: 'DOCX',
        fileSizeBytes: fileObj.size,
        department,
        summary: generated.extractedText.slice(0, 420),
        criterionIds: resolvedCriterion ? [resolvedCriterion.id] : [],
        tags: [activeTemplate.defaultDocumentClass, department, 'template-generated'],
        aiConfidence: 92,
        aiRationale: `Generated directly from standardized Don Bosco College NAAC template "${activeTemplate.name}". Requires IQAC staff verification before inclusion in final submission.`,
        aiGaps: ['Verify coordinator signature and institutional seal on printed/final copy.'],
        storagePath: uploaded.storagePath,
        downloadUrl: uploaded.downloadUrl,
        sha256: uploaded.sha256,
        extractedText: generated.extractedText,
        extractionMethod: 'text-layer',
        documentClass: activeTemplate.defaultDocumentClass,
        modelUsed: 'template_generator',
        llmFallback: false,
      });

      if (saved) {
        // File each programme file as its own evidence item, linked to this report, so reviewers
        // can open the original circular / attendance sheet behind every annexure.
        let filed = 0;
        for (const [index, pf] of readyProgrammeFiles.entries()) {
          try {
            const uploadedAnnexure = await uploadEvidenceFile(
              pf.file,
              pf.fileName,
              `ev-ann-${Date.now().toString(36)}-${index}`,
              cloudConnected
            );
            const annexure = await addEvidence({
              title: `Annexure ${index + 1}: ${pf.fileName} (${saved.title})`.slice(0, 240),
              fileName: pf.fileName,
              fileType: pf.fileType,
              fileSizeBytes: pf.file.size,
              department,
              summary:
                pf.extractedText.trim().slice(0, 420) ||
                `Supporting document for "${saved.title}".`,
              criterionIds: resolvedCriterion ? [resolvedCriterion.id] : [],
              tags: ['annexure', department, 'template-generated'],
              aiConfidence: 0,
              aiRationale: `Supporting file attached by staff to the template-generated report "${saved.title}". Not classified separately.`,
              aiGaps: [],
              storagePath: uploadedAnnexure.storagePath,
              downloadUrl: uploadedAnnexure.downloadUrl,
              sha256: uploadedAnnexure.sha256,
              extractedText: pf.extractedText,
              extractionMethod: pf.extractionMethod,
              ocrConfidence: pf.ocrConfidence,
              linkedEvidenceId: saved.id,
            });
            if (annexure) filed++;
          } catch (annexureErr) {
            notify(
              'error',
              `Report saved, but annexure "${pf.fileName}" could not be filed: ${
                annexureErr instanceof Error ? annexureErr.message : 'unknown error'
              }`
            );
          }
        }
        notify(
          'success',
          `Saved "${saved.title}" to the Evidence Repository as Pending verification${
            filed ? ` with ${filed} linked annexure(s)` : ''
          }.`
        );
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to save document to repository.');
    } finally {
      setSavingToRepo(false);
    }
  };

  if (!activeTemplate) {
    return (
      <div className="card p-8 text-center text-sm text-slate-600">
        No NAAC evidence templates are configured yet. Administrators can create one in the Template Builder tab.
      </div>
    );
  }

  const hasPhotoField = activeTemplate.fields.some((f) => f.type === 'photo-list');

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
      {/* Left: Template Picker */}
      <aside className="lg:col-span-4 card overflow-hidden">
        <div className="px-5 py-3.5 border-b border-slate-200">
          <h2 className="text-sm font-semibold text-slate-900">
            Don Bosco NAAC Templates ({templates.length})
          </h2>
          <p className="text-xs text-slate-500 mt-0.5">
            Standardized institutional formats for DOCX &amp; PDF export
          </p>
        </div>
        <ul className="divide-y divide-slate-200">
          {templates.map((tpl) => {
            const selected = tpl.id === activeTemplate.id;
            return (
              <li key={tpl.id}>
                <button
                  type="button"
                  onClick={() => handleSelectTemplate(tpl.id)}
                  className={`w-full text-left px-5 py-3.5 transition-colors ${
                    selected ? 'bg-brand-50/70' : 'hover:bg-slate-50'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-semibold text-slate-900">{tpl.name}</span>
                    {tpl.defaultCriterionCode ? (
                      <span className="font-mono text-[11px] text-slate-500">
                        {tpl.defaultCriterionCode}
                      </span>
                    ) : null}
                  </div>
                  <p className="mt-1 text-[11px] text-slate-500 line-clamp-2">
                    {tpl.description}
                  </p>
                  <p className="mt-1 text-[11px] text-slate-400">
                    {EVIDENCE_CLASS_LABELS[tpl.defaultDocumentClass]} · {tpl.fields.length} fields
                  </p>
                </button>
              </li>
            );
          })}
        </ul>
      </aside>

      {/* Right: Dynamic Form + Export Actions */}
      <section className="lg:col-span-8 card p-6 space-y-5">
        <div className="border-b border-slate-200 pb-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="text-base font-semibold text-slate-900">{activeTemplate.name}</h2>
              <p className="text-xs text-slate-500 mt-0.5">{activeTemplate.headerTitle}</p>
            </div>
            <span className="font-mono text-xs text-slate-600">
              Class: {EVIDENCE_CLASS_LABELS[activeTemplate.defaultDocumentClass]}
            </span>
          </div>
        </div>

        {error ? (
          <div
            role="alert"
            className="bg-red-50 border border-red-200 rounded-md p-3.5 flex items-start gap-2 text-xs text-red-900"
          >
            <AlertTriangle className="w-4 h-4 text-red-700 shrink-0 mt-0.5" />
            <span>{error}</span>
          </div>
        ) : null}

        <form onSubmit={handleGenerateFiles} className="space-y-4">
          {/* Step 1: Programme files -> suggested field values (local NLP, no Gemini) */}
          <div className="border border-slate-200 rounded-lg p-4 space-y-3 bg-slate-50/60">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div className="min-w-0">
                <p className="text-xs font-semibold text-slate-900">
                  Step 1 (optional): Add the programme&apos;s files
                </p>
                <p className="text-[11px] text-slate-500 mt-0.5 max-w-xl">
                  Circular, poster, brochure, attendance sheet, minutes or rough notes. ACCREDORA
                  reads them and suggests values for the form below; nothing is filled without your
                  review. {institutionConfig.confidentialLocalOnly
                    ? 'Local-Only Mode is on, so files are read on this server only.'
                    : 'Photos and posters are read with Gemini, and Gemini also checks the files; every Gemini value must quote your file.'}{' '}
                  The files are listed in the report as annexures.
                </p>
              </div>
              <label className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-md hover:bg-slate-50 cursor-pointer shrink-0">
                <Paperclip className="w-3.5 h-3.5" />
                <span>Add files</span>
                <input
                  type="file"
                  multiple
                  accept={PROGRAMME_FILE_EXTS.map((x) => `.${x}`).join(',')}
                  onChange={handleProgrammeFileSelect}
                  className="sr-only"
                />
              </label>
            </div>

            {programmeFiles.length > 0 ? (
              <ul className="space-y-1.5">
                {programmeFiles.map((pf, i) => (
                  <li
                    key={pf.id}
                    className="flex items-center gap-2 text-xs bg-white border border-slate-200 rounded-md px-2.5 py-1.5"
                  >
                    <span className="font-mono text-[11px] text-slate-400 shrink-0">A{i + 1}</span>
                    <span className="truncate text-slate-800 flex-1" title={pf.fileName}>
                      {pf.fileName}
                    </span>
                    {pf.status === 'reading' ? (
                      <span className="inline-flex items-center gap-1 text-slate-500 shrink-0">
                        <Loader2 className="w-3 h-3 animate-spin" /> Reading…
                      </span>
                    ) : pf.status === 'error' ? (
                      <span className="text-red-700 shrink-0 truncate max-w-[45%]" title={pf.error}>
                        {pf.error}
                      </span>
                    ) : (
                      <span className="text-slate-500 shrink-0" title={pf.error}>
                        {pf.extractedText.trim()
                          ? `${
                              pf.extractionMethod !== 'ocr'
                                ? 'Text'
                                : pf.ocrEngine === 'gemini'
                                ? 'Read by Gemini'
                                : `OCR${typeof pf.ocrConfidence === 'number' ? ` ${pf.ocrConfidence}%` : ''}`
                            } · ${pf.extractedText.length.toLocaleString()} chars`
                          : 'No text'}
                      </span>
                    )}
                    <button
                      type="button"
                      aria-label={`Remove ${pf.fileName}`}
                      onClick={() => {
                        setProgrammeFiles((prev) => prev.filter((x) => x.id !== pf.id));
                        setSuggestions(null);
                        setAiNote(null);
                      }}
                      className="p-0.5 text-slate-400 hover:text-red-700 shrink-0"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </li>
                ))}
              </ul>
            ) : null}

            {programmeFiles.length > 0 ? (
              <button
                type="button"
                onClick={handleSuggestValues}
                disabled={readingProgrammeFiles || aiChecking || readyProgrammeFiles.length === 0}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium btn-primary rounded-md disabled:opacity-50"
              >
                {aiChecking ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Wand2 className="w-3.5 h-3.5" />}
                <span>
                  {readingProgrammeFiles
                    ? 'Reading files…'
                    : aiChecking
                    ? 'Gemini is checking the files…'
                    : 'Suggest values from these files'}
                </span>
              </button>
            ) : null}

            {readyProgrammeFiles.some((f) => f.extractedText.trim()) ? (
              <details className="text-xs">
                <summary className="text-slate-600 hover:text-slate-900 select-none">
                  Show the text ACCREDORA read from the files
                </summary>
                <div className="mt-2 space-y-2">
                  {readyProgrammeFiles
                    .filter((f) => f.extractedText.trim())
                    .map((f) => (
                      <div key={f.id} className="bg-white border border-slate-200 rounded-md">
                        <p className="px-2.5 py-1.5 border-b border-slate-100 text-[11px] font-medium text-slate-700 truncate">
                          {f.fileName}
                        </p>
                        <pre className="px-2.5 py-2 max-h-48 overflow-auto whitespace-pre-wrap font-sans text-[11px] leading-relaxed text-slate-700">
                          {f.extractedText}
                        </pre>
                      </div>
                    ))}
                </div>
              </details>
            ) : null}

            {aiNote ? <p className="text-[11px] text-slate-500">{aiNote}</p> : null}

            {suggestions && suggestions.length > 0 ? (
              <div className="border border-slate-200 bg-white rounded-md">
                <div className="flex flex-wrap items-center justify-between gap-2 px-3 py-2 border-b border-slate-200">
                  <p className="text-xs font-semibold text-slate-900">
                    Suggested values ({suggestions.length}): check each one
                  </p>
                  <button
                    type="button"
                    onClick={applySuggestionsToEmptyFields}
                    className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium text-white bg-emerald-700 rounded hover:bg-emerald-800"
                  >
                    <Check className="w-3.5 h-3.5" />
                    <span>Fill empty fields</span>
                  </button>
                </div>
                <ul className="divide-y divide-slate-100">
                  {suggestions.map((s) => {
                    const current = (values[s.fieldName] || '').trim();
                    return (
                      <li key={s.fieldName} className="px-3 py-2 flex items-start gap-3">
                        <div className="min-w-0 flex-1">
                          <div className="flex flex-wrap items-center gap-1.5">
                            <span className="text-[11px] font-semibold text-slate-700">{s.fieldLabel}</span>
                            <span
                              className={`text-[10px] font-medium px-1.5 py-0.5 rounded border ${CONFIDENCE_STYLES[s.confidence]}`}
                            >
                              {s.confidence} confidence
                            </span>
                          </div>
                          <p className="text-xs text-slate-900 mt-0.5 whitespace-pre-wrap line-clamp-4">{s.value}</p>
                          <p className="text-[10px] text-slate-500 mt-0.5">
                            {s.method} · {s.sourceFile}
                            {current ? ' · field already has text' : ''}
                          </p>
                        </div>
                        <div className="flex items-center gap-1 shrink-0">
                          <button
                            type="button"
                            onClick={() => applySuggestion(s)}
                            className="px-2 py-1 text-[11px] font-medium text-slate-800 bg-white border border-slate-300 rounded hover:bg-slate-100"
                          >
                            {current ? 'Replace' : 'Apply'}
                          </button>
                          <button
                            type="button"
                            aria-label={`Dismiss suggestion for ${s.fieldLabel}`}
                            onClick={() =>
                              setSuggestions((prev) =>
                                prev ? prev.filter((x) => x.fieldName !== s.fieldName) : prev
                              )
                            }
                            className="p-1 text-slate-400 hover:text-slate-700"
                          >
                            <X className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </li>
                    );
                  })}
                </ul>
              </div>
            ) : null}
          </div>

          {/* Core Department & NAAC Criterion Selectors */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label
                htmlFor="tpl-department"
                className="block text-xs font-medium text-slate-700 mb-1"
              >
                Department / Cell
              </label>
              <select
                id="tpl-department"
                value={department}
                onChange={(e) => setDepartment(e.target.value)}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-brand-600"
              >
                {institutionConfig.departments.map((d) => (
                  <option key={d} value={d}>
                    {d}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label
                htmlFor="tpl-criterion"
                className="block text-xs font-medium text-slate-700 mb-1"
              >
                Target NAAC Indicator (Suggestion)
              </label>
              <select
                id="tpl-criterion"
                value={resolvedCriterion?.id || ''}
                onChange={(e) => setCriterionId(e.target.value)}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-brand-600"
              >
                {activeCriteria.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.code} — {c.title}
                  </option>
                ))}
              </select>
            </div>
          </div>

          {/* Template Fields */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            {activeTemplate.fields
              .filter((f) => f.type !== 'photo-list')
              .map((field) => {
                const isWide = field.type === 'textarea';
                const fieldId = `tpl-field-${field.id}`;
                return (
                  <div key={field.id} className={isWide ? 'sm:col-span-2' : ''}>
                    <div className="flex items-center justify-between gap-2 mb-1">
                      <label htmlFor={fieldId} className="block text-xs font-medium text-slate-700">
                        {field.label}
                        {field.required ? <span className="text-red-600 ml-0.5">*</span> : null}
                      </label>
                      {isWide && !institutionConfig.confidentialLocalOnly ? (
                        <button
                          type="button"
                          onClick={() => handleImproveWording(field.name, field.label)}
                          disabled={improvingField === field.name}
                          className="inline-flex items-center gap-1 text-[11px] font-medium text-brand-700 hover:text-brand-900 disabled:opacity-50"
                        >
                          {improvingField === field.name ? (
                            <Loader2 className="w-3 h-3 animate-spin" />
                          ) : (
                            <Sparkles className="w-3 h-3" />
                          )}
                          <span>Improve wording</span>
                        </button>
                      ) : null}
                    </div>

                    {field.type === 'textarea' ? (
                      <textarea
                        id={fieldId}
                        rows={4}
                        required={field.required}
                        value={values[field.name] || ''}
                        onChange={(e) =>
                          setValues((prev) => ({ ...prev, [field.name]: e.target.value }))
                        }
                        placeholder={field.placeholder || `Enter ${field.label.toLowerCase()}...`}
                        className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-brand-600"
                      />
                    ) : field.type === 'select' && field.options?.length ? (
                      <select
                        id={fieldId}
                        required={field.required}
                        value={values[field.name] || ''}
                        onChange={(e) =>
                          setValues((prev) => ({ ...prev, [field.name]: e.target.value }))
                        }
                        className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-brand-600"
                      >
                        <option value="">Select {field.label}</option>
                        {field.options.map((opt) => (
                          <option key={opt} value={opt}>
                            {opt}
                          </option>
                        ))}
                      </select>
                    ) : (
                      <input
                        id={fieldId}
                        type={
                          field.type === 'date'
                            ? 'date'
                            : field.type === 'number'
                            ? 'number'
                            : 'text'
                        }
                        required={field.required}
                        value={values[field.name] || ''}
                        onChange={(e) =>
                          setValues((prev) => ({ ...prev, [field.name]: e.target.value }))
                        }
                        placeholder={field.placeholder || ''}
                        className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-brand-600"
                      />
                    )}
                  </div>
                );
              })}
          </div>

          {/* Side-by-side Wording Suggestion Diff Panel */}
          {wordingSuggestion ? (
            <div className="border border-brand-200 bg-brand-50/50 rounded-lg p-4 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="text-xs font-semibold text-slate-900">
                  AI Wording Suggestion for &ldquo;{wordingSuggestion.fieldLabel}&rdquo; (Review before accepting)
                </p>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      setValues((prev) => ({
                        ...prev,
                        [wordingSuggestion.fieldName]: wordingSuggestion.improvedText,
                      }));
                      setWordingSuggestion(null);
                      notify('success', `Accepted improved wording for ${wordingSuggestion.fieldLabel}.`);
                    }}
                    className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium text-white bg-emerald-700 rounded hover:bg-emerald-800"
                  >
                    <Check className="w-3.5 h-3.5" />
                    <span>Accept</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setWordingSuggestion(null)}
                    className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded hover:bg-slate-100"
                  >
                    <X className="w-3.5 h-3.5" />
                    <span>Reject</span>
                  </button>
                </div>
              </div>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3 text-xs">
                <div className="bg-white border border-slate-200 rounded p-3">
                  <p className="font-semibold text-slate-500 mb-1">Original Draft</p>
                  <p className="text-slate-700 whitespace-pre-wrap leading-relaxed">
                    {wordingSuggestion.originalText}
                  </p>
                </div>
                <div className="bg-white border border-emerald-200 rounded p-3">
                  <p className="font-semibold text-emerald-800 mb-1">Suggested Revision</p>
                  <p className="text-slate-900 whitespace-pre-wrap leading-relaxed">
                    {wordingSuggestion.improvedText}
                  </p>
                </div>
              </div>
            </div>
          ) : null}

          {/* Embedded Photos Uploader */}
          <div className="border-t border-slate-200 pt-4 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <p className="text-xs font-semibold text-slate-900">
                  Photographic Evidence {hasPhotoField ? '(Template Section)' : '(Optional Attachment)'}
                </p>
                <p className="text-[11px] text-slate-500">
                  Upload up to 6 JPG/PNG event photos with captions to embed directly inside the generated DOCX and PDF.
                </p>
              </div>
              <label className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-md hover:bg-slate-50 cursor-pointer">
                <ImagePlus className="w-3.5 h-3.5" />
                <span>Add Photos</span>
                <input
                  type="file"
                  accept="image/png,image/jpeg"
                  multiple
                  onChange={handlePhotoSelect}
                  className="sr-only"
                />
              </label>
            </div>

            {photos.length > 0 ? (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                {photos.map((photo) => (
                  <div
                    key={photo.id}
                    className="border border-slate-200 rounded-md p-2.5 flex items-start gap-3 bg-slate-50/50"
                  >
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img
                      src={photo.dataUrl}
                      alt={photo.caption}
                      className="w-16 h-12 object-cover rounded border border-slate-200 shrink-0"
                    />
                    <div className="min-w-0 flex-1 space-y-1">
                      <label htmlFor={`caption-${photo.id}`} className="sr-only">
                        Caption for {photo.name}
                      </label>
                      <input
                        id={`caption-${photo.id}`}
                        type="text"
                        value={photo.caption}
                        onChange={(e) =>
                          setPhotos((prev) =>
                            prev.map((p) =>
                              p.id === photo.id ? { ...p, caption: e.target.value } : p
                            )
                          )
                        }
                        placeholder="Photo caption"
                        className="w-full px-2 py-1 text-xs border border-slate-300 rounded bg-white"
                      />
                      <p className="text-[11px] font-mono text-slate-500 truncate">{photo.name}</p>
                    </div>
                    <button
                      type="button"
                      aria-label={`Remove photo ${photo.name}`}
                      onClick={() => setPhotos((prev) => prev.filter((p) => p.id !== photo.id))}
                      className="p-1 text-slate-400 hover:text-red-700"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                ))}
              </div>
            ) : null}
          </div>

          <div className="pt-2 flex flex-wrap items-center gap-3">
            <button
              type="submit"
              disabled={generating || !can('generate_documents')}
              className="inline-flex items-center gap-2 px-4 py-2.5 text-sm font-medium btn-primary rounded-md disabled:opacity-50"
            >
              {generating ? (
                <Loader2 className="w-4 h-4 animate-spin" />
              ) : (
                <FileText className="w-4 h-4" />
              )}
              <span>{generating ? 'Building DOCX & PDF...' : 'Generate DOCX & PDF'}</span>
            </button>

            {institutionConfig.confidentialLocalOnly ? (
              <span className="text-xs text-amber-800">
                Local-Only Mode enabled: DOCX/PDF builds locally without Gemini wording calls.
              </span>
            ) : null}
          </div>
        </form>

        {/* Export & Repository Save Bar */}
        {generated ? (
          <div className="border-t border-slate-200 pt-5 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <p className="text-xs font-semibold text-emerald-800">
                Ready for Download &amp; IQAC Repository Filing: {generated.suggestedFileNameBase}
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2.5">
              <button
                type="button"
                onClick={() =>
                  triggerBlobDownload(
                    base64ToBlob(
                      generated.docxBase64,
                      'application/vnd.openxmlformats-officedocument.wordprocessingml.document'
                    ),
                    `${generated.suggestedFileNameBase}.docx`
                  )
                }
                className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-slate-900 bg-white border border-slate-300 rounded-md shadow-xs hover:bg-slate-50 hover:border-slate-400 transition-colors"
              >
                <Download className="w-3.5 h-3.5" />
                <span>Download .DOCX</span>
              </button>
              <button
                type="button"
                onClick={() =>
                  triggerBlobDownload(
                    base64ToBlob(generated.pdfBase64, 'application/pdf'),
                    `${generated.suggestedFileNameBase}.pdf`
                  )
                }
                className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-slate-900 bg-white border border-slate-300 rounded-md shadow-xs hover:bg-slate-50 hover:border-slate-400 transition-colors"
              >
                <Download className="w-3.5 h-3.5" />
                <span>Download .PDF</span>
              </button>
              {can('upload_evidence') ? (
                <button
                  type="button"
                  onClick={handleSaveToRepository}
                  disabled={savingToRepo}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-white bg-emerald-700 rounded-md hover:bg-emerald-800 disabled:opacity-50"
                >
                  {savingToRepo ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  ) : (
                    <Archive className="w-3.5 h-3.5" />
                  )}
                  <span>
                    {savingToRepo
                      ? 'Saving...'
                      : 'Save to Evidence Repository (Pending)'}
                  </span>
                </button>
              ) : null}
            </div>
          </div>
        ) : null}
      </section>
    </div>
  );
}
