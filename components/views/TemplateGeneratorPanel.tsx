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
} from 'lucide-react';
import { useWorkspace } from '../WorkspaceContext';
import { uploadEvidenceFile } from '@/lib/firebase';
import { EVIDENCE_CLASS_LABELS } from '@/lib/types';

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
        notify(
          'success',
          `Saved "${saved.title}" to the Evidence Repository as Pending verification.`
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
      <div className="bg-white border border-slate-200 rounded-lg p-8 text-center text-sm text-slate-600">
        No NAAC evidence templates are configured yet. Administrators can create one in the Template Builder tab.
      </div>
    );
  }

  const hasPhotoField = activeTemplate.fields.some((f) => f.type === 'photo-list');

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
      {/* Left: Template Picker */}
      <aside className="lg:col-span-4 bg-white border border-slate-200 rounded-lg overflow-hidden">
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
                    selected ? 'bg-blue-50/70' : 'hover:bg-slate-50'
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
      <section className="lg:col-span-8 bg-white border border-slate-200 rounded-lg p-6 space-y-5">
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
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-600"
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
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-600"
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
                          className="inline-flex items-center gap-1 text-[11px] font-medium text-blue-700 hover:text-blue-900 disabled:opacity-50"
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
                        className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-600"
                      />
                    ) : field.type === 'select' && field.options?.length ? (
                      <select
                        id={fieldId}
                        required={field.required}
                        value={values[field.name] || ''}
                        onChange={(e) =>
                          setValues((prev) => ({ ...prev, [field.name]: e.target.value }))
                        }
                        className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-600"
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
                        className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-600"
                      />
                    )}
                  </div>
                );
              })}
          </div>

          {/* Side-by-side Wording Suggestion Diff Panel */}
          {wordingSuggestion ? (
            <div className="border border-blue-200 bg-blue-50/50 rounded-lg p-4 space-y-3">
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
              className="inline-flex items-center gap-2 px-4 py-2.5 text-sm font-medium text-white bg-slate-900 rounded-md hover:bg-slate-800 disabled:opacity-50"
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
                className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-slate-900 bg-white border border-slate-300 rounded-md hover:bg-slate-100"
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
                className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-slate-900 bg-white border border-slate-300 rounded-md hover:bg-slate-100"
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
