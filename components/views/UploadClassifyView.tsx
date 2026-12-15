'use client';

import React, { useRef, useState } from 'react';
import {
  UploadCloud,
  Sparkles,
  FileText,
  CheckCircle2,
  AlertTriangle,
  Loader2,
  X,
  ShieldAlert,
} from 'lucide-react';
import { useWorkspace } from '../WorkspaceContext';
import { formatFileSize, validateEvidenceInput } from '@/lib/accreditation';
import { SAMPLE_UPLOAD_DOCUMENTS } from '@/lib/seed-data';
import { SectionHeader } from '../ui/Primitives';
import type { AiClassificationResult } from '@/lib/types';

export function UploadClassifyView() {
  const { criteria, can, activeRole, addEvidence, setActiveSection, getAuthHeaders } = useWorkspace();
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const [isDragging, setIsDragging] = useState(false);
  const [fileName, setFileName] = useState('');
  const [fileType, setFileType] = useState('PDF');
  const [fileSizeBytes, setFileSizeBytes] = useState(0);
  const [title, setTitle] = useState('');
  const [department, setDepartment] = useState('Academic Affairs');
  const [contentExcerpt, setContentExcerpt] = useState('');
  const [summary, setSummary] = useState('');
  const [selectedCriterionIds, setSelectedCriterionIds] = useState<string[]>([]);
  const [tagsText, setTagsText] = useState('');
  const [sensitivity, setSensitivity] = useState<'standard' | 'confidential'>('standard');
  const [humanAttested, setHumanAttested] = useState(false);

  const [classifying, setClassifying] = useState(false);
  const [aiError, setAiError] = useState<string | null>(null);
  const [aiResult, setAiResult] = useState<AiClassificationResult | null>(null);

  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const [saving, setSaving] = useState(false);
  const [lastSavedTitle, setLastSavedTitle] = useState<string | null>(null);

  const activeCriteria = criteria.filter((c) => c.status === 'active');

  const handleFileSelected = async (file: File) => {
    const ext = file.name.split('.').pop()?.toUpperCase() || 'DOC';
    setFileName(file.name);
    setFileType(ext.slice(0, 12));
    setFileSizeBytes(file.size);
    if (!title.trim()) {
      const derivedTitle = file.name
        .replace(/\.[^/.]+$/, '')
        .replace(/[-_]+/g, ' ')
        .trim();
      setTitle(derivedTitle);
    }
    setFieldErrors((prev) => ({ ...prev, fileName: '' }));

    // Extract text automatically for plain text / markdown / csv / json files
    if (
      file.type.startsWith('text/') ||
      /\.(txt|md|csv|json)$/i.test(file.name)
    ) {
      try {
        const text = await file.text();
        setContentExcerpt(text.slice(0, 6000));
      } catch {
        // Ignore read issues for binary files
      }
    }
  };

  const handleDrop = (e: React.DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    setIsDragging(false);
    const dropped = e.dataTransfer.files?.[0];
    if (dropped) {
      void handleFileSelected(dropped);
    }
  };

  const loadSample = (sample: (typeof SAMPLE_UPLOAD_DOCUMENTS)[number]) => {
    setFileName(sample.fileName);
    setFileType(sample.fileType);
    setFileSizeBytes(sample.fileSizeBytes);
    setTitle(sample.title);
    setDepartment(sample.department);
    setContentExcerpt(sample.content);
    setSummary(sample.content.slice(0, 400));
    setAiResult(null);
    setAiError(null);
    setFieldErrors({});
  };

  const toggleCriterion = (id: string) => {
    setSelectedCriterionIds((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id]
    );
    setFieldErrors((prev) => ({ ...prev, criterionIds: '' }));
  };

  const handleRunClassification = async () => {
    setAiError(null);
    if (!title.trim() && !fileName.trim() && !contentExcerpt.trim()) {
      setAiError('Attach a file, load a sample document, or enter a document title/excerpt before running AI classification.');
      return;
    }

    setClassifying(true);
    try {
      const authHeaders = await getAuthHeaders();
      const response = await fetch('/api/ai/classify', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...authHeaders },
        body: JSON.stringify({
          title,
          fileName,
          department,
          sensitivity,
          contentExcerpt: contentExcerpt || summary,
          criteria: activeCriteria.map((c) => ({
            id: c.id,
            code: c.code,
            standardTitle: c.standardTitle,
            title: c.title,
            description: c.description,
            department: c.department,
          })),
        }),
      });

      const data = await response.json();
      if (!response.ok) {
        setAiError(data.error || 'AI classification service returned an error.');
        return;
      }

      const result: AiClassificationResult = {
        suggestedCriterionIds: data.suggestedCriterionIds || [],
        confidence: Number(data.confidence || 0),
        summary: data.summary || '',
        rationale: data.rationale || '',
        tags: data.tags || [],
        gaps: data.gaps || [],
        recommendedDepartment: data.recommendedDepartment || department,
      };

      setAiResult(result);
      setHumanAttested(false);
      setSelectedCriterionIds(result.suggestedCriterionIds);
      if (result.summary) setSummary(result.summary);
      if (result.recommendedDepartment) setDepartment(result.recommendedDepartment);
      if (result.tags.length > 0) setTagsText(result.tags.join(', '));
      setFieldErrors({});
    } catch (error) {
      setAiError(
        error instanceof Error
          ? error.message
          : 'Network error while reaching the AI classification service.'
      );
    } finally {
      setClassifying(false);
    }
  };

  const handleSaveEvidence = async (e: React.FormEvent) => {
    e.preventDefault();
    const validation = validateEvidenceInput({
      title,
      fileName,
      department,
      summary,
      criterionIds: selectedCriterionIds,
    });

    if (!validation.valid) {
      setFieldErrors(validation.errors);
      return;
    }

    if (aiResult && !humanAttested) {
      setFieldErrors((prev) => ({
        ...prev,
        humanAttestation: 'Confirm human verification of AI-suggested criteria and summary before saving.',
      }));
      return;
    }

    setSaving(true);
    setFieldErrors({});
    try {
      const parsedTags = tagsText
        .split(',')
        .map((t) => t.trim())
        .filter(Boolean)
        .slice(0, 15);

      const saved = await addEvidence({
        title,
        fileName,
        fileType: fileType || 'PDF',
        fileSizeBytes: fileSizeBytes || 256000,
        department,
        summary,
        criterionIds: selectedCriterionIds,
        tags: parsedTags,
        aiConfidence: aiResult?.confidence ?? 0,
        aiRationale:
          aiResult?.rationale || 'Manually mapped and attested during departmental upload.',
        aiGaps: aiResult?.gaps || [],
        sensitivity,
        aiVerifiedByHuman: aiResult ? humanAttested : true,
      });

      if (saved) {
        setLastSavedTitle(saved.title);
        setFileName('');
        setFileType('PDF');
        setFileSizeBytes(0);
        setTitle('');
        setContentExcerpt('');
        setSummary('');
        setSelectedCriterionIds([]);
        setTagsText('');
        setAiResult(null);
        setAiError(null);
      }
    } finally {
      setSaving(false);
    }
  };

  if (!can('upload_evidence')) {
    return (
      <div className="bg-white border border-slate-200 rounded-lg p-8 max-w-2xl">
        <div className="flex items-start gap-3">
          <ShieldAlert className="w-5 h-5 text-amber-700 shrink-0 mt-0.5" />
          <div>
            <h1 className="text-lg font-semibold text-slate-900">
              Upload Restricted for {activeRole.charAt(0).toUpperCase() + activeRole.slice(1)} Role
            </h1>
            <p className="mt-1.5 text-sm text-slate-600 leading-relaxed">
              External Reviewers have read-only inspection access to verified evidence artifacts, completeness reports, and audit logs.
            </p>
            <button
              type="button"
              onClick={() => setActiveSection('repository')}
              className="mt-4 px-4 py-2 text-sm font-medium text-white bg-slate-900 rounded-md hover:bg-slate-800"
            >
              Open Document Repository
            </button>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <SectionHeader
        title="Upload & AI Evidence Classification"
        description="Drop institutional documents to automatically analyze criterion alignment, identify compliance gaps, and index artifacts into the repository."
        action={
          <button
            type="button"
            onClick={() => setActiveSection('repository')}
            className="px-4 py-2 text-sm font-medium text-slate-700 bg-white border border-slate-300 rounded-md hover:bg-slate-100 whitespace-nowrap"
          >
            View Repository
          </button>
        }
      />

      {lastSavedTitle ? (
        <div className="bg-emerald-50 border border-emerald-200 rounded-lg px-5 py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 text-sm text-emerald-900">
            <CheckCircle2 className="w-4 h-4 text-emerald-700 shrink-0" />
            <span>
              <strong>{lastSavedTitle}</strong> has been indexed and logged in the audit trail.
            </span>
          </div>
          <button
            type="button"
            onClick={() => setActiveSection('repository')}
            className="text-xs font-semibold text-emerald-800 hover:text-emerald-950 underline whitespace-nowrap"
          >
            Inspect in Repository
          </button>
        </div>
      ) : null}

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Left Column: Drag-and-Drop Intake Form */}
        <form
          onSubmit={handleSaveEvidence}
          noValidate
          className="lg:col-span-7 bg-white border border-slate-200 rounded-lg p-6 space-y-5"
        >
          {/* Drag-and-Drop Zone */}
          <div>
            <span className="block text-xs font-semibold text-slate-900 mb-2">
              1. Attach Evidence File
            </span>
            <div
              onDragOver={(e) => {
                e.preventDefault();
                setIsDragging(true);
              }}
              onDragLeave={() => setIsDragging(false)}
              onDrop={handleDrop}
              className={`border-2 border-dashed rounded-lg p-6 text-center transition-colors ${
                isDragging
                  ? 'border-blue-600 bg-blue-50/60'
                  : 'border-slate-300 bg-slate-50/60 hover:border-slate-400'
              }`}
            >
              <input
                ref={fileInputRef}
                type="file"
                accept=".pdf,.doc,.docx,.xlsx,.csv,.txt,.md,.json"
                onChange={(e) => {
                  const file = e.target.files?.[0];
                  if (file) void handleFileSelected(file);
                }}
                className="sr-only"
                id="evidence-file-upload"
              />
              <UploadCloud className="w-7 h-7 text-slate-400 mx-auto" aria-hidden="true" />
              {fileName ? (
                <div className="mt-2.5">
                  <p className="text-sm font-medium text-slate-900 font-mono break-all">
                    {fileName}
                  </p>
                  <p className="text-xs text-slate-500 mt-0.5 font-mono tabular-nums">
                    {fileType} · {formatFileSize(fileSizeBytes)}
                  </p>
                  <button
                    type="button"
                    onClick={() => {
                      setFileName('');
                      setFileSizeBytes(0);
                    }}
                    className="mt-2 inline-flex items-center gap-1 text-xs font-medium text-red-700 hover:text-red-900"
                  >
                    <X className="w-3.5 h-3.5" />
                    <span>Clear file</span>
                  </button>
                </div>
              ) : (
                <div className="mt-2">
                  <p className="text-sm font-medium text-slate-800">
                    Drag and drop accreditation file here
                  </p>
                  <p className="text-xs text-slate-500 mt-1">
                    Supports PDF, DOCX, XLSX, CSV, TXT, and Markdown
                  </p>
                  <button
                    type="button"
                    onClick={() => fileInputRef.current?.click()}
                    className="mt-3 px-4 py-1.5 text-xs font-medium text-slate-900 bg-white border border-slate-300 rounded-md hover:bg-slate-100"
                  >
                    Browse Files
                  </button>
                </div>
              )}
            </div>
            {fieldErrors.fileName ? (
              <p className="mt-1.5 text-xs text-red-700" role="alert">
                {fieldErrors.fileName}
              </p>
            ) : null}

            {/* Sample Document Loaders */}
            <div className="mt-3">
              <p className="text-xs text-slate-500 mb-1.5">
                Or load a realistic institutional artifact to test AI classification:
              </p>
              <div className="flex flex-wrap gap-2">
                {SAMPLE_UPLOAD_DOCUMENTS.map((sample) => (
                  <button
                    key={sample.fileName}
                    type="button"
                    onClick={() => loadSample(sample)}
                    className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-md transition-colors"
                  >
                    <FileText className="w-3.5 h-3.5 text-slate-500" />
                    <span>{sample.label}</span>
                  </button>
                ))}
              </div>
            </div>
          </div>

          {/* Document Metadata Fields */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-2 border-t border-slate-200">
            <div className="sm:col-span-2">
              <label
                htmlFor="evidence-title"
                className="block text-xs font-medium text-slate-700 mb-1"
              >
                Document Title
              </label>
              <input
                id="evidence-title"
                type="text"
                value={title}
                onChange={(e) => {
                  setTitle(e.target.value);
                  setFieldErrors((p) => ({ ...p, title: '' }));
                }}
                placeholder="e.g., FY26 Enterprise IT Disaster Recovery Audit Report"
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-600"
              />
              {fieldErrors.title ? (
                <p className="mt-1 text-xs text-red-700" role="alert">
                  {fieldErrors.title}
                </p>
              ) : null}
            </div>

            <div>
              <label
                htmlFor="evidence-department"
                className="block text-xs font-medium text-slate-700 mb-1"
              >
                Responsible Department
              </label>
              <input
                id="evidence-department"
                type="text"
                value={department}
                onChange={(e) => {
                  setDepartment(e.target.value);
                  setFieldErrors((p) => ({ ...p, department: '' }));
                }}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-600"
              />
              {fieldErrors.department ? (
                <p className="mt-1 text-xs text-red-700" role="alert">
                  {fieldErrors.department}
                </p>
              ) : null}
            </div>

            <div>
              <label
                htmlFor="evidence-tags"
                className="block text-xs font-medium text-slate-700 mb-1"
              >
                Index Tags (comma-separated)
              </label>
              <input
                id="evidence-tags"
                type="text"
                value={tagsText}
                onChange={(e) => setTagsText(e.target.value)}
                placeholder="SOC-2, Business Continuity, IT Audit"
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-600"
              />
            </div>

            <div>
              <label
                htmlFor="evidence-sensitivity"
                className="block text-xs font-medium text-slate-700 mb-1"
              >
                Document Sensitivity
              </label>
              <select
                id="evidence-sensitivity"
                value={sensitivity}
                onChange={(e) => setSensitivity(e.target.value as 'standard' | 'confidential')}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md bg-white focus:outline-none focus:ring-2 focus:ring-blue-600"
              >
                <option value="standard">Standard Institutional (Hybrid AI)</option>
                <option value="confidential">Confidential (Local ML Only — No External AI)</option>
              </select>
            </div>

            <div className="sm:col-span-2">
              <label
                htmlFor="evidence-excerpt"
                className="block text-xs font-medium text-slate-700 mb-1"
              >
                Document Text Excerpt (used for AI classification)
              </label>
              <textarea
                id="evidence-excerpt"
                rows={4}
                value={contentExcerpt}
                onChange={(e) => setContentExcerpt(e.target.value)}
                placeholder="Paste key policy text, audit findings, or executive notes to improve AI criterion mapping accuracy..."
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-600"
              />
            </div>

            <div className="sm:col-span-2">
              <div className="flex items-center justify-between mb-1">
                <label
                  htmlFor="evidence-summary"
                  className="block text-xs font-medium text-slate-700"
                >
                  Repository Executive Summary
                </label>
                <button
                  type="button"
                  onClick={handleRunClassification}
                  disabled={classifying}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-white bg-blue-700 rounded-md hover:bg-blue-800 disabled:opacity-50 transition-colors whitespace-nowrap"
                >
                  {classifying ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  ) : (
                    <Sparkles className="w-3.5 h-3.5" />
                  )}
                  <span>{classifying ? 'Analyzing Document...' : 'Run AI Classification'}</span>
                </button>
              </div>
              <textarea
                id="evidence-summary"
                rows={3}
                value={summary}
                onChange={(e) => {
                  setSummary(e.target.value);
                  setFieldErrors((p) => ({ ...p, summary: '' }));
                }}
                placeholder="Concise summary of what this artifact proves for accreditation reviewers..."
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-600"
              />
              {fieldErrors.summary ? (
                <p className="mt-1 text-xs text-red-700" role="alert">
                  {fieldErrors.summary}
                </p>
              ) : null}
            </div>
          </div>

          {/* Criterion Mapping Selection */}
          <div className="pt-2 border-t border-slate-200">
            <span className="block text-xs font-semibold text-slate-900 mb-2">
              2. Map to Accreditation Criteria ({selectedCriterionIds.length} selected)
            </span>
            <div className="max-h-52 overflow-y-auto border border-slate-200 rounded-md divide-y divide-slate-200">
              {activeCriteria.map((c) => {
                const checked = selectedCriterionIds.includes(c.id);
                return (
                  <label
                    key={c.id}
                    className={`flex items-start gap-2.5 px-3 py-2.5 text-xs cursor-pointer transition-colors ${
                      checked ? 'bg-blue-50/70' : 'bg-white hover:bg-slate-50'
                    }`}
                  >
                    <input
                      type="checkbox"
                      checked={checked}
                      onChange={() => toggleCriterion(c.id)}
                      className="mt-0.5 rounded border-slate-300 text-slate-900 focus:ring-blue-600"
                    />
                    <span className="min-w-0">
                      <span className="font-mono font-semibold text-slate-900">{c.code}</span>{' '}
                      <span className="font-medium text-slate-800">{c.title}</span>
                      <span className="block text-slate-500 mt-0.5">{c.standardTitle}</span>
                    </span>
                  </label>
                );
              })}
            </div>
            {fieldErrors.criterionIds ? (
              <p className="mt-1.5 text-xs text-red-700" role="alert">
                {fieldErrors.criterionIds}
              </p>
            ) : null}
          </div>

          {aiResult ? (
            <div className="bg-amber-50 border border-amber-200 rounded-md p-3.5 space-y-2">
              <label className="flex items-start gap-2.5 text-xs text-amber-950 cursor-pointer">
                <input
                  type="checkbox"
                  checked={humanAttested}
                  onChange={(e) => {
                    setHumanAttested(e.target.checked);
                    setFieldErrors((p) => ({ ...p, humanAttestation: '' }));
                  }}
                  className="mt-0.5 rounded border-amber-400 text-slate-900 focus:ring-blue-600"
                />
                <span>
                  <strong>Human Verification Required:</strong> I have reviewed the AI-suggested criterion mappings, summary, and gaps and confirm their institutional accuracy.
                </span>
              </label>
              {fieldErrors.humanAttestation ? (
                <p className="text-xs text-red-700" role="alert">
                  {fieldErrors.humanAttestation}
                </p>
              ) : null}
            </div>
          ) : null}

          <div className="pt-2 flex items-center justify-end gap-3">
            <button
              type="submit"
              disabled={saving}
              className="px-5 py-2.5 text-sm font-medium text-white bg-slate-900 rounded-md hover:bg-slate-800 disabled:opacity-50 transition-colors whitespace-nowrap"
            >
              {saving ? 'Saving Artifact...' : 'Save Evidence to Repository'}
            </button>
          </div>
        </form>

        {/* Right Column: AI Classification Results Panel */}
        <section className="lg:col-span-5 bg-white border border-slate-200 rounded-lg p-6 space-y-5">
          <div>
            <h2 className="text-base font-semibold text-slate-900">
              AI Classification Results
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Automated standard alignment, confidence calibration, and pre-submission gap detection
            </p>
          </div>

          {aiError ? (
            <div
              role="alert"
              className="bg-red-50 border border-red-200 rounded-md p-4 flex items-start gap-2.5 text-xs text-red-900"
            >
              <AlertTriangle className="w-4 h-4 text-red-700 shrink-0 mt-0.5" />
              <div>
                <p className="font-semibold">Classification Failed</p>
                <p className="mt-1 leading-relaxed">{aiError}</p>
              </div>
            </div>
          ) : null}

          {classifying ? (
            <div className="py-12 text-center space-y-3 border-t border-slate-200">
              <Loader2 className="w-6 h-6 text-blue-700 animate-spin mx-auto" />
              <p className="text-sm font-medium text-slate-900">
                Evaluating document against {activeCriteria.length} active criteria
              </p>
              <p className="text-xs text-slate-500">
                Extracting compliance rationale, tags, and potential reviewer gaps...
              </p>
            </div>
          ) : aiResult ? (
            <div className="space-y-5 border-t border-slate-200 pt-5">
              {/* Confidence & Department */}
              <div className="grid grid-cols-2 gap-4">
                <div>
                  <span className="text-xs text-slate-500">Alignment Confidence</span>
                  <p className="mt-1 text-2xl font-bold font-mono tabular-nums text-emerald-700">
                    {aiResult.confidence}%
                  </p>
                </div>
                <div>
                  <span className="text-xs text-slate-500">Suggested Owner</span>
                  <p className="mt-1.5 text-sm font-medium text-slate-900">
                    {aiResult.recommendedDepartment}
                  </p>
                </div>
              </div>

              {/* Suggested Criteria */}
              <div className="pt-4 border-t border-slate-200">
                <h3 className="text-xs font-semibold text-slate-900">
                  Matched Criteria (Auto-Selected)
                </h3>
                <ul className="mt-2 space-y-2">
                  {aiResult.suggestedCriterionIds.map((cid) => {
                    const c = activeCriteria.find((item) => item.id === cid);
                    return (
                      <li key={cid} className="text-xs text-slate-700">
                        <span className="font-mono font-semibold text-slate-900">
                          {c?.code || cid}
                        </span>{' '}
                        · {c?.title || 'Matched Criterion'}
                      </li>
                    );
                  })}
                </ul>
              </div>

              {/* Rationale */}
              <div className="pt-4 border-t border-slate-200">
                <h3 className="text-xs font-semibold text-slate-900">Alignment Rationale</h3>
                <p className="mt-1.5 text-xs text-slate-700 leading-relaxed">
                  {aiResult.rationale}
                </p>
              </div>

              {/* Gaps */}
              <div className="pt-4 border-t border-slate-200">
                <h3 className="text-xs font-semibold text-slate-900">
                  Pre-Review Compliance Gaps
                </h3>
                {aiResult.gaps.length === 0 ? (
                  <p className="mt-1.5 text-xs text-emerald-700">
                    No immediate compliance gaps flagged for peer review.
                  </p>
                ) : (
                  <ul className="mt-2 list-disc list-inside space-y-1 text-xs text-amber-800">
                    {aiResult.gaps.map((gap, i) => (
                      <li key={i}>{gap}</li>
                    ))}
                  </ul>
                )}
              </div>

              {aiResult.tags.length > 0 ? (
                <div className="pt-4 border-t border-slate-200 text-xs text-slate-600">
                  <span className="font-semibold text-slate-900">Extracted Index Terms:</span>{' '}
                  {aiResult.tags.join(' · ')}
                </div>
              ) : null}
            </div>
          ) : (
            <div className="py-10 border-t border-slate-200 text-center space-y-2">
              <p className="text-sm font-medium text-slate-800">
                Awaiting document for analysis
              </p>
              <p className="text-xs text-slate-500 max-w-xs mx-auto leading-relaxed">
                Drop a file or load a sample institutional document on the left, then click{' '}
                <strong>Run AI Classification</strong> to inspect criterion matches and gap warnings.
              </p>
            </div>
          )}
        </section>
      </div>
    </div>
  );
}
