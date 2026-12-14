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
import {
  isAllowedEvidenceFile,
  uploadEvidenceFile,
} from '@/lib/firebase';
import { formatFileSize, validateEvidenceInput } from '@/lib/accreditation';
import { SAMPLE_UPLOAD_DOCUMENTS } from '@/lib/seed-data';
import { suggestDocumentTitle } from '@/lib/ml/heading-rules';
import { SectionHeader } from '../ui/Primitives';
import {
  EVIDENCE_CLASS_LABELS,
  type AiClassificationResult,
  type ExtractionMethod,
  type QualityFlags,
} from '@/lib/types';

export function UploadClassifyView() {
  const {
    criteria,
    evidence,
    can,
    activeRole,
    cloudConnected,
    institutionConfig,
    addEvidence,
    setActiveSection,
  } = useWorkspace();
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  /** Title the app filled in from the file name; replaced by a better one from the text. */
  const autoTitleRef = useRef<string>('');

  const [isDragging, setIsDragging] = useState(false);
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [fileName, setFileName] = useState('');
  const [fileType, setFileType] = useState('PDF');
  const [fileSizeBytes, setFileSizeBytes] = useState(0);
  const [sha256, setSha256] = useState('');
  const [extractionMethod, setExtractionMethod] = useState<ExtractionMethod>('none');
  const [ocrConfidence, setOcrConfidence] = useState<number | undefined>(undefined);
  const [exifDate, setExifDate] = useState<string | undefined>(undefined);
  const [dHash, setDHash] = useState<string | undefined>(undefined);
  const [extracting, setExtracting] = useState(false);
  const [extractError, setExtractError] = useState<string | null>(null);

  const [title, setTitle] = useState('');
  const [department, setDepartment] = useState(
    institutionConfig.departments[0] || 'Computer Applications'
  );
  const [contentExcerpt, setContentExcerpt] = useState('');
  const [summary, setSummary] = useState('');
  const [selectedCriterionIds, setSelectedCriterionIds] = useState<string[]>([]);
  const [tagsText, setTagsText] = useState('');
  const [isConfidential, setIsConfidential] = useState(false);

  const [classifying, setClassifying] = useState(false);
  const [aiError, setAiError] = useState<string | null>(null);
  const [aiResult, setAiResult] = useState<AiClassificationResult | null>(null);
  const [qualityFlags, setQualityFlags] = useState<QualityFlags | null>(null);
  const [photoType, setPhotoType] = useState<string | undefined>(undefined);
  const [photoCaption, setPhotoCaption] = useState<string | undefined>(undefined);
  const [linkedEvidenceId, setLinkedEvidenceId] = useState<string>('');
  const [suggestedEventLinks, setSuggestedEventLinks] = useState<
    Array<{ evidenceId: string; title: string; reason: string }>
  >([]);

  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const [saving, setSaving] = useState(false);
  const [lastSavedTitle, setLastSavedTitle] = useState<string | null>(null);

  const activeCriteria = criteria.filter((c) => c.status === 'active');

  const handleFileSelected = async (file: File) => {
    setExtractError(null);
    const check = isAllowedEvidenceFile(file.name, file.size);
    if (!check.ok) {
      setExtractError(check.error || 'Unsupported file.');
      return;
    }

    const ext = file.name.split('.').pop()?.toUpperCase() || 'DOC';
    setSelectedFile(file);
    setFileName(file.name);
    setFileType(ext.slice(0, 12));
    setFileSizeBytes(file.size);
    if (!title.trim()) {
      const derivedTitle = file.name
        .replace(/\.[^/.]+$/, '')
        .replace(/[-_]+/g, ' ')
        .trim();
      autoTitleRef.current = derivedTitle;
      setTitle(derivedTitle);
    }
    setFieldErrors((prev) => ({ ...prev, fileName: '' }));

    // Server-side text extraction (PDF, DOCX, XLSX, plain text, image OCR eng+mal, EXIF, SHA-256, dHash)
    setExtracting(true);
    try {
      const formData = new FormData();
      formData.append('file', file);
      // The "Confidential" box is ticked after the file is chosen, so images here are always
      // read on the server (Tesseract) and never sent to Gemini before staff decide.
      formData.append('localOnly', 'true');
      const res = await fetch('/api/extract', { method: 'POST', body: formData });
      const data = await res.json();
      if (!res.ok) {
        setExtractError(data.error || 'Text extraction failed for this file.');
        return;
      }
      setSha256(data.sha256 || '');
      setExtractionMethod((data.extractionMethod as ExtractionMethod) || 'none');
      setOcrConfidence(typeof data.ocrConfidence === 'number' ? data.ocrConfidence : undefined);
      setExifDate(typeof data.exifDate === 'string' ? data.exifDate : undefined);
      setDHash(typeof data.dHash === 'string' ? data.dHash : undefined);
      if (typeof data.extractedText === 'string') {
        setContentExcerpt(data.extractedText.slice(0, 20000));
        // Prefer the document's own title ("Event: National Seminar on ...") over the file name,
        // but never overwrite a title the user typed.
        const fromText = suggestDocumentTitle(data.extractedText);
        if (fromText) {
          setTitle((prev) => {
            if (prev.trim() && prev !== autoTitleRef.current) return prev;
            autoTitleRef.current = fromText;
            return fromText;
          });
        }
        if (!summary.trim() && data.extractedText.trim().length > 20) {
          setSummary(data.extractedText.trim().slice(0, 380));
        }
      }
    } catch (err) {
      setExtractError(
        err instanceof Error ? err.message : 'Unable to reach file extraction service.'
      );
    } finally {
      setExtracting(false);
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
    setSelectedFile(null);
    setFileName(sample.fileName);
    setFileType(sample.fileType);
    setFileSizeBytes(sample.fileSizeBytes);
    setSha256('');
    setExtractionMethod('text-layer');
    setOcrConfidence(undefined);
    setExifDate(undefined);
    setDHash(undefined);
    setTitle(sample.title);
    setDepartment(sample.department);
    setContentExcerpt(sample.content);
    setSummary(sample.content.slice(0, 400));
    setAiResult(null);
    setAiError(null);
    setExtractError(null);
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
      setAiError('Attach a file, load a demo document, or enter a document title/excerpt before running classification.');
      return;
    }

    setClassifying(true);
    try {
      const response = await fetch('/api/ai/classify', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          title,
          fileName,
          department,
          contentExcerpt: contentExcerpt || summary,
          activeModelId: institutionConfig.activeModelId,
          confidenceThreshold: institutionConfig.confidenceThreshold,
          confidentialLocalOnly: isConfidential || institutionConfig.confidentialLocalOnly,
          departments: institutionConfig.departments,
          venues: institutionConfig.venues,
          organisations: institutionConfig.organisations,
          criteria: activeCriteria.map((c) => ({
            id: c.id,
            code: c.code,
            standardTitle: c.standardTitle,
            title: c.title,
            description: c.description,
            department: c.department,
            keywordHints: c.keywordHints || [],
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
        documentClass: data.documentClass,
        documentClassConfidence: data.documentClassConfidence,
        modelUsed: data.modelUsed,
        llmFallback: Boolean(data.llmFallback),
        topContributingWords: Array.isArray(data.topContributingWords)
          ? data.topContributingWords
          : [],
        entities: data.entities,
        keywords: data.keywords,
        criterionSuggestions: Array.isArray(data.criterionSuggestions)
          ? data.criterionSuggestions
          : [],
        secondOpinionAgreement: data.secondOpinionAgreement,
        secondOpinionCriterionIds: data.secondOpinionCriterionIds,
        secondOpinionRationale: data.secondOpinionRationale,
      };

      setAiResult(result);
      setSelectedCriterionIds(result.suggestedCriterionIds);
      if (result.summary) setSummary(result.summary);
      if (result.recommendedDepartment) setDepartment(result.recommendedDepartment);
      if (result.tags.length > 0) setTagsText(result.tags.join(', '));
      setFieldErrors({});

      // Run Quality Checks (Duplicate SHA-256/MinHash/TF-IDF/dHash + Isolation Forest + Vision photo captioning)
      try {
        let imageBase64: string | undefined;
        let imageMimeType: string | undefined;
        if (selectedFile && selectedFile.type.startsWith('image/') && selectedFile.size <= 4 * 1024 * 1024) {
          imageMimeType = selectedFile.type;
          imageBase64 = await new Promise<string | undefined>((resolve) => {
            const reader = new FileReader();
            reader.onload = () => resolve(typeof reader.result === 'string' ? reader.result : undefined);
            reader.onerror = () => resolve(undefined);
            reader.readAsDataURL(selectedFile);
          });
        }

        const qRes = await fetch('/api/ml/quality', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            title,
            text: contentExcerpt || summary,
            sha256: sha256 || undefined,
            dHash: dHash || undefined,
            exifDate: exifDate || undefined,
            ocrConfidence,
            imageBase64,
            imageMimeType,
            confidentialLocalOnly: isConfidential || institutionConfig.confidentialLocalOnly,
            existingEvidence: evidence.map((ev) => ({
              id: ev.id,
              title: ev.title,
              fileName: ev.fileName,
              department: ev.department,
              documentClass: ev.documentClass,
              sha256: ev.sha256,
              dHash: ev.dHash,
              extractedText: ev.extractedText,
              summary: ev.summary,
              ocrConfidence: ev.ocrConfidence,
              createdAt: ev.createdAt,
            })),
          }),
        });
        if (qRes.ok) {
          const qData = await qRes.json();
          if (qData.qualityFlags) setQualityFlags(qData.qualityFlags);
          if (qData.photoType) setPhotoType(qData.photoType);
          if (qData.photoCaption) setPhotoCaption(qData.photoCaption);
          if (Array.isArray(qData.suggestedEventLinks)) {
            setSuggestedEventLinks(qData.suggestedEventLinks);
          }
        }
      } catch {
        // Non-blocking quality warning check
      }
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

    setSaving(true);
    setFieldErrors({});
    try {
      const parsedTags = tagsText
        .split(',')
        .map((t) => t.trim())
        .filter(Boolean)
        .slice(0, 15);

      let storagePath: string | undefined;
      let downloadUrl: string | undefined;
      let finalSha256 = sha256;

      if (selectedFile) {
        const uploaded = await uploadEvidenceFile(
          selectedFile,
          fileName,
          `ev-${Date.now()}`,
          cloudConnected
        );
        storagePath = uploaded.storagePath;
        downloadUrl = uploaded.downloadUrl;
        if (uploaded.sha256) finalSha256 = uploaded.sha256;
      }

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
        isConfidential,
        storagePath,
        downloadUrl,
        sha256: finalSha256 || undefined,
        extractedText: contentExcerpt.slice(0, 20000),
        extractionMethod,
        ocrConfidence,
        exifDate,
        dHash,
        documentClass: aiResult?.documentClass,
        modelUsed: aiResult?.modelUsed,
        llmFallback: aiResult?.llmFallback,
        topContributingWords: aiResult?.topContributingWords,
        entities: aiResult?.entities,
        keywords: aiResult?.keywords,
        criterionSuggestions: aiResult?.criterionSuggestions,
        secondOpinionAgreement: aiResult?.secondOpinionAgreement,
        secondOpinionCriterionIds: aiResult?.secondOpinionCriterionIds,
        qualityFlags: qualityFlags || undefined,
        photoType,
        photoCaption,
        linkedEvidenceId: linkedEvidenceId || undefined,
      });

      if (saved) {
        setLastSavedTitle(saved.title);
        setSelectedFile(null);
        setFileName('');
        setFileType('PDF');
        setFileSizeBytes(0);
        setSha256('');
        setExtractionMethod('none');
        setOcrConfidence(undefined);
        setExifDate(undefined);
        setDHash(undefined);
        setTitle('');
        setContentExcerpt('');
        setSummary('');
        setSelectedCriterionIds([]);
        setTagsText('');
        setIsConfidential(false);
        setAiResult(null);
        setQualityFlags(null);
        setPhotoType(undefined);
        setPhotoCaption(undefined);
        setLinkedEvidenceId('');
        setSuggestedEventLinks([]);
        setAiError(null);
      }
    } finally {
      setSaving(false);
    }
  };

  if (!can('upload_evidence')) {
    return (
      <div className="card p-8 max-w-2xl">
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
              className="mt-4 px-4 py-2 text-sm font-medium btn-primary rounded-md"
            >
              Open Evidence Library
            </button>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <SectionHeader
        title="Upload Evidence"
        description="Add a circular, report, certificate, minutes or photo. ACCREDORA reads it, suggests its type and NAAC criterion, and you check and save it."
      />

      {lastSavedTitle ? (
        <div className="bg-emerald-50 border border-emerald-200 rounded-lg px-5 py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 text-sm text-emerald-900">
            <CheckCircle2 className="w-4 h-4 text-emerald-700 shrink-0" />
            <span>
              <strong>{lastSavedTitle}</strong> was saved to the Evidence Library.
            </span>
          </div>
          <button
            type="button"
            onClick={() => setActiveSection('repository')}
            className="text-xs font-semibold text-emerald-800 hover:text-emerald-950 underline whitespace-nowrap"
          >
            Open in Evidence Library
          </button>
        </div>
      ) : null}

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Left Column: Drag-and-Drop Intake Form */}
        <form
          onSubmit={handleSaveEvidence}
          noValidate
          className="lg:col-span-7 card p-6 space-y-5"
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
                  ? 'border-brand-600 bg-brand-50/60'
                  : 'border-slate-300 bg-slate-50/60 hover:border-brand-400 hover:bg-brand-50/40'
              }`}
            >
              <input
                ref={fileInputRef}
                type="file"
                accept=".pdf,.docx,.xlsx,.csv,.txt,.md,.json,.jpg,.jpeg,.png,.webp"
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
                    {fileType} · {formatFileSize(fileSizeBytes)} · Extraction: {extractionMethod}
                    {typeof ocrConfidence === 'number' ? ` (${ocrConfidence}% OCR)` : ''}
                  </p>
                  {sha256 ? (
                    <p className="text-[11px] font-mono text-slate-400 mt-0.5 truncate max-w-md mx-auto">
                      SHA-256: {sha256}
                    </p>
                  ) : null}
                  {exifDate ? (
                    <p className="text-[11px] font-mono text-slate-500 mt-0.5">
                      EXIF Capture Date: {exifDate.slice(0, 10)}
                    </p>
                  ) : null}
                  {extracting ? (
                    <p className="mt-2 inline-flex items-center gap-1.5 text-xs text-brand-700">
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                      <span>Extracting text / running OCR...</span>
                    </p>
                  ) : null}
                  <div>
                    <button
                      type="button"
                      onClick={() => {
                        setSelectedFile(null);
                        setFileName('');
                        setFileSizeBytes(0);
                        setSha256('');
                        setExtractionMethod('none');
                        setOcrConfidence(undefined);
                        setExifDate(undefined);
                        setDHash(undefined);
                      }}
                      className="mt-2 inline-flex items-center gap-1 text-xs font-medium text-red-700 hover:text-red-900"
                    >
                      <X className="w-3.5 h-3.5" />
                      <span>Clear file</span>
                    </button>
                  </div>
                </div>
              ) : (
                <div className="mt-2">
                  <p className="text-sm font-medium text-slate-800">
                    Drag and drop NAAC evidence file here (max 15 MB)
                  </p>
                  <p className="text-xs text-slate-500 mt-1">
                    Supports PDF, DOCX, XLSX, CSV, TXT, MD, JSON, JPG, PNG, and WEBP (with English + Malayalam OCR)
                  </p>
                  <button
                    type="button"
                    onClick={() => fileInputRef.current?.click()}
                    className="mt-3 px-4 py-1.5 text-xs font-medium text-slate-900 bg-white border border-slate-300 rounded-md shadow-xs hover:bg-slate-50 hover:border-slate-400 transition-colors"
                  >
                    Browse Files
                  </button>
                </div>
              )}
            </div>
            {extractError ? (
              <p className="mt-1.5 text-xs text-red-700" role="alert">
                {extractError}
              </p>
            ) : null}
            {fieldErrors.fileName ? (
              <p className="mt-1.5 text-xs text-red-700" role="alert">
                {fieldErrors.fileName}
              </p>
            ) : null}

            {/* Sample Document Loaders */}
            <details className="mt-3 group">
              <summary className="text-xs text-slate-500 hover:text-slate-800 cursor-pointer select-none">
                No file at hand? Try a demo document
              </summary>
              <div className="flex flex-wrap gap-2 mt-2">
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
            </details>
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
                placeholder="e.g., Two-Day Hands-On Workshop on Cloud Computing & DevOps"
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-brand-600"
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
              <select
                id="evidence-department"
                value={department}
                onChange={(e) => {
                  setDepartment(e.target.value);
                  setFieldErrors((p) => ({ ...p, department: '' }));
                }}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md bg-white focus:outline-none focus:ring-2 focus:ring-brand-600"
              >
                {institutionConfig.departments.map((d) => (
                  <option key={d} value={d}>
                    {d}
                  </option>
                ))}
              </select>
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
                placeholder="NAAC, Workshop, BCA, BrightPath"
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-brand-600"
              />
            </div>

            <div className="sm:col-span-2">
              <label className="inline-flex items-center gap-2 text-xs text-slate-700 cursor-pointer">
                <input
                  type="checkbox"
                  checked={isConfidential || institutionConfig.confidentialLocalOnly}
                  disabled={institutionConfig.confidentialLocalOnly}
                  onChange={(e) => setIsConfidential(e.target.checked)}
                  className="rounded border-slate-300 text-slate-900 focus:ring-brand-600"
                />
                <span>
                  Private file: don&apos;t send it to Gemini (only the college&apos;s own ML models read it)
                </span>
              </label>
            </div>

            <div className="sm:col-span-2">
              <div className="flex items-center justify-between mb-1">
                <label
                  htmlFor="evidence-excerpt"
                  className="block text-xs font-medium text-slate-700"
                >
                  Text read from the file (you can correct it) · {contentExcerpt.length.toLocaleString()} / 20,000 characters
                </label>
                <span className="text-[11px] font-mono text-slate-500">
                  Method: {extractionMethod}
                </span>
              </div>
              <textarea
                id="evidence-excerpt"
                rows={5}
                value={contentExcerpt}
                onChange={(e) => setContentExcerpt(e.target.value.slice(0, 20000))}
                placeholder="Extracted PDF/DOCX/XLSX/OCR text appears here automatically. Review or edit before classification..."
                className="w-full px-3 py-2 text-xs font-mono leading-relaxed border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-brand-600"
              />
            </div>

            <div className="sm:col-span-2">
              <div className="flex items-center justify-between mb-1">
                <label
                  htmlFor="evidence-summary"
                  className="block text-xs font-medium text-slate-700"
                >
                  Short summary
                </label>
                <button
                  type="button"
                  onClick={handleRunClassification}
                  disabled={classifying}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-white bg-brand-700 rounded-md hover:bg-brand-800 disabled:opacity-50 transition-colors whitespace-nowrap"
                >
                  {classifying ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  ) : (
                    <Sparkles className="w-3.5 h-3.5" />
                  )}
                  <span>{classifying ? 'Reading…' : 'Suggest type & criterion'}</span>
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
                placeholder="One or two lines on what this file shows, e.g. 'Circular for the national seminar on AI in Education, 14 Feb 2026'"
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-brand-600"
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
                      checked ? 'bg-brand-50/70' : 'bg-white hover:bg-slate-50'
                    }`}
                  >
                    <input
                      type="checkbox"
                      checked={checked}
                      onChange={() => toggleCriterion(c.id)}
                      className="mt-0.5 rounded border-slate-300 text-slate-900 focus:ring-brand-600"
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

          <div className="pt-2 flex items-center justify-end gap-3">
            <button
              type="submit"
              disabled={saving}
              className="px-5 py-2.5 text-sm font-medium btn-primary rounded-md disabled:opacity-50 whitespace-nowrap"
            >
              {saving ? 'Saving Artifact...' : 'Save Evidence to Repository'}
            </button>
          </div>
        </form>

        {/* Right Column: AI Classification Results Panel */}
        <section className="lg:col-span-5 card p-6 space-y-5">
          <div>
            <h2 className="text-base font-semibold text-slate-900">
              What ACCREDORA found
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Suggested document type and NAAC criterion, plus any problems to fix before saving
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
              <Loader2 className="w-6 h-6 text-brand-700 animate-spin mx-auto" />
              <p className="text-sm font-medium text-slate-900">
                Comparing the file with {activeCriteria.length} NAAC indicators
              </p>
              <p className="text-xs text-slate-500">
                Finding its type, names, dates and any problems…
              </p>
            </div>
          ) : aiResult ? (
            <div className="space-y-4 border-t border-slate-200 pt-4">
              <p className="text-[11px] text-slate-500">
                These are <span className="font-semibold text-slate-700">suggestions</span>. Check them, then save; the IQAC verifies the file afterwards.
              </p>

              {/* Document Type & Model Explainability */}
              <div className="p-3.5 bg-slate-50 border border-slate-200 rounded-md space-y-2">
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <span className="text-[11px] text-slate-500">Document type</span>
                    <p className="text-sm font-semibold text-slate-900 mt-0.5">
                      {aiResult.documentClass
                        ? EVIDENCE_CLASS_LABELS[aiResult.documentClass]
                        : 'Unclassified'}
                    </p>
                  </div>
                  <span className="text-lg font-bold font-mono tabular-nums text-emerald-700">
                    {aiResult.documentClassConfidence ?? aiResult.confidence}%
                  </span>
                </div>
                <div className="text-[11px] text-slate-600 flex flex-wrap items-center gap-x-2 gap-y-1">
                  <span className="font-mono">{aiResult.modelUsed || 'Scratch ML'}</span>
                  {aiResult.llmFallback ? (
                    <span className="font-mono font-semibold text-amber-800">
                      [LLM fallback]
                    </span>
                  ) : null}
                </div>
                {aiResult.topContributingWords && aiResult.topContributingWords.length > 0 ? (
                  <div className="pt-1.5 border-t border-slate-200 text-[11px] text-slate-600">
                    <span className="font-semibold text-slate-800">Top contributing words:</span>{' '}
                    {aiResult.topContributingWords
                      .map((w) => `${w.word} (+${w.weight.toFixed(2)})`)
                      .join(', ')}
                  </div>
                ) : null}
              </div>

              {/* Top 3 Criteria Suggestions + Second Opinion */}
              <div className="pt-3 border-t border-slate-200 space-y-2.5">
                <div className="flex items-center justify-between gap-2">
                  <h3 className="text-xs font-semibold text-slate-900">
                    Top 3 NAAC Criteria Matches
                  </h3>
                  {aiResult.secondOpinionAgreement ? (
                    <span
                      className={`text-[11px] font-mono font-semibold ${
                        aiResult.secondOpinionAgreement === 'agree'
                          ? 'text-emerald-700'
                          : aiResult.secondOpinionAgreement === 'disagree'
                          ? 'text-amber-800'
                          : 'text-slate-500'
                      }`}
                    >
                      Gemini 2nd Opinion:{' '}
                      {aiResult.secondOpinionAgreement === 'agree'
                        ? 'Agree'
                        : aiResult.secondOpinionAgreement === 'disagree'
                        ? 'Disagree'
                        : 'Unavailable'}
                    </span>
                  ) : null}
                </div>
                {aiResult.criterionSuggestions && aiResult.criterionSuggestions.length > 0 ? (
                  <ul className="space-y-2">
                    {aiResult.criterionSuggestions.map((sug) => (
                      <li
                        key={sug.criterionId}
                        className="p-2.5 bg-white border border-slate-200 rounded-md text-xs"
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="font-medium text-slate-900">
                            <span className="font-mono font-semibold">{sug.code}</span> · {sug.title}
                          </span>
                          <span className="font-mono font-semibold tabular-nums text-brand-700 shrink-0">
                            {Math.round(sug.score * 100)}%
                          </span>
                        </div>
                        <p className="text-[11px] text-slate-600 mt-1">{sug.why}</p>
                        <p className="text-[10px] font-mono text-slate-400 mt-0.5">
                          Method: {sug.method}
                        </p>
                      </li>
                    ))}
                  </ul>
                ) : (
                  <ul className="space-y-1.5">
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
                )}
              </div>

              <details className="pt-3 border-t border-slate-200 group/ml">
                <summary className="text-xs font-semibold text-slate-700 hover:text-slate-900 cursor-pointer select-none">
                  How the AI decided (names, dates, keywords, reasoning)
                </summary>
                <div className="mt-2 space-y-3">
              {/* Extracted Entities (Rule-Based NER + Gemini fallback) */}
              {aiResult.entities ? (
                <div className="space-y-1.5 text-xs">
                  <div className="flex items-center justify-between">
                    <h3 className="font-semibold text-slate-900">Names, dates and places (NER)</h3>
                    <span className="text-[10px] font-mono text-slate-500">
                      {aiResult.entities.source}
                    </span>
                  </div>
                  <dl className="grid grid-cols-1 gap-1 text-[11px] text-slate-700">
                    {aiResult.entities.dates.length > 0 ? (
                      <div>
                        <dt className="inline font-semibold text-slate-900">Dates: </dt>
                        <dd className="inline">
                          {aiResult.entities.dates.join(', ')}
                          {aiResult.entities.normalizedDates.length > 0
                            ? ` (ISO: ${aiResult.entities.normalizedDates.join(', ')})`
                            : ''}
                        </dd>
                      </div>
                    ) : null}
                    {aiResult.entities.people.length > 0 ? (
                      <div>
                        <dt className="inline font-semibold text-slate-900">People: </dt>
                        <dd className="inline">{aiResult.entities.people.join(', ')}</dd>
                      </div>
                    ) : null}
                    {aiResult.entities.departments.length > 0 ? (
                      <div>
                        <dt className="inline font-semibold text-slate-900">Departments: </dt>
                        <dd className="inline">{aiResult.entities.departments.join(', ')}</dd>
                      </div>
                    ) : null}
                    {aiResult.entities.venues.length > 0 ? (
                      <div>
                        <dt className="inline font-semibold text-slate-900">Venues: </dt>
                        <dd className="inline">{aiResult.entities.venues.join(', ')}</dd>
                      </div>
                    ) : null}
                    {aiResult.entities.organisations.length > 0 ? (
                      <div>
                        <dt className="inline font-semibold text-slate-900">Organisations: </dt>
                        <dd className="inline">{aiResult.entities.organisations.join(', ')}</dd>
                      </div>
                    ) : null}
                    {aiResult.entities.events.length > 0 ? (
                      <div>
                        <dt className="inline font-semibold text-slate-900">Events: </dt>
                        <dd className="inline">{aiResult.entities.events.join(', ')}</dd>
                      </div>
                    ) : null}
                  </dl>
                </div>
              ) : null}

              {/* RAKE + TextRank Keywords */}
              {aiResult.keywords ? (
                <div className="pt-3 border-t border-slate-200 space-y-1 text-[11px] text-slate-700">
                  <h3 className="text-xs font-semibold text-slate-900">
                    Keywords (RAKE &amp; TextRank)
                  </h3>
                  {aiResult.keywords.rake.length > 0 ? (
                    <p>
                      <span className="font-semibold text-slate-800">RAKE:</span>{' '}
                      {aiResult.keywords.rake.join(' · ')}
                    </p>
                  ) : null}
                  {aiResult.keywords.textRank.length > 0 ? (
                    <p>
                      <span className="font-semibold text-slate-800">TextRank:</span>{' '}
                      {aiResult.keywords.textRank.join(' · ')}
                    </p>
                  ) : null}
                </div>
              ) : null}

              {/* Rationale */}
              <div className="pt-3 border-t border-slate-200">
                <h3 className="text-xs font-semibold text-slate-900">Reasoning</h3>
                <p className="mt-1 text-xs text-slate-700 leading-relaxed">
                  {aiResult.rationale}
                </p>
              </div>
                </div>
              </details>

              {/* Gaps */}
              <div className="pt-3 border-t border-slate-200">
                <h3 className="text-xs font-semibold text-slate-900">
                  Things to check
                </h3>
                {aiResult.gaps.length === 0 ? (
                  <p className="mt-1 text-xs text-emerald-700">
                    Nothing missing was found.
                  </p>
                ) : (
                  <ul className="mt-1.5 list-disc list-inside space-y-1 text-xs text-amber-800">
                    {aiResult.gaps.map((gap, i) => (
                      <li key={i}>{gap}</li>
                    ))}
                  </ul>
                )}
              </div>

              {/* Quality Warnings Panel: Duplicates, Isolation Forest Anomalies, Photo Caption & Event Link */}
              {qualityFlags || photoCaption ? (
                <div className="pt-3 border-t border-slate-200 space-y-3">
                  <h3 className="text-xs font-semibold text-slate-900">
                    Quality Checks (Duplicates, Anomalies &amp; Photo Link)
                  </h3>

                  {qualityFlags && qualityFlags.isDuplicate ? (
                    <div className="p-3 bg-amber-50 border border-amber-200 rounded-md space-y-2 text-xs">
                      <p className="font-semibold text-amber-900">
                        Potential Duplicate Detected ({qualityFlags.duplicateMatches.length})
                      </p>
                      <ul className="space-y-1 text-[11px] text-amber-900">
                        {qualityFlags.duplicateMatches.map((m) => (
                          <li key={m.evidenceId}>
                            <span className="font-medium">{m.title}</span> ({m.fileName}) ·{' '}
                            <span className="font-mono">
                              {m.matchType} ({Math.round(m.similarity * 100)}%)
                            </span>
                          </li>
                        ))}
                      </ul>
                      <div className="flex flex-wrap gap-2 pt-1">
                        <button
                          type="button"
                          onClick={() =>
                            setQualityFlags((prev) =>
                              prev ? { ...prev, duplicateResolution: 'not_duplicate' } : prev
                            )
                          }
                          className={`px-2.5 py-1 text-[11px] font-medium rounded border ${
                            qualityFlags.duplicateResolution === 'not_duplicate'
                              ? 'bg-brand-600 text-white border-brand-600 shadow-sm'
                              : 'bg-white text-slate-700 border-slate-300 hover:bg-slate-100'
                          }`}
                        >
                          Not a duplicate
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            setQualityFlags((prev) =>
                              prev ? { ...prev, duplicateResolution: 'keep_both' } : prev
                            )
                          }
                          className={`px-2.5 py-1 text-[11px] font-medium rounded border ${
                            qualityFlags.duplicateResolution === 'keep_both'
                              ? 'bg-brand-600 text-white border-brand-600 shadow-sm'
                              : 'bg-white text-slate-700 border-slate-300 hover:bg-slate-100'
                          }`}
                        >
                          Keep both
                        </button>
                      </div>
                    </div>
                  ) : qualityFlags ? (
                    <p className="text-[11px] text-emerald-700">
                      No exact (SHA-256) or near-duplicate (MinHash / TF-IDF / dHash) matches found.
                    </p>
                  ) : null}

                  {qualityFlags && qualityFlags.isAnomaly ? (
                    <div className="p-3 bg-red-50 border border-red-200 rounded-md space-y-2 text-xs">
                      <div className="flex items-center justify-between">
                        <span className="font-semibold text-red-900">
                          Quality Anomaly Warning
                        </span>
                        <span className="font-mono text-[11px] text-red-800">
                          iForest {Math.round(qualityFlags.anomalyScore * 100)}%
                        </span>
                      </div>
                      <ul className="list-disc list-inside space-y-1 text-[11px] text-red-900">
                        {qualityFlags.anomalyReasons.map((r, idx) => (
                          <li key={idx}>{r}</li>
                        ))}
                      </ul>
                      <button
                        type="button"
                        onClick={() =>
                          setQualityFlags((prev) =>
                            prev
                              ? { ...prev, anomalyAcknowledged: !prev.anomalyAcknowledged }
                              : prev
                          )
                        }
                        className={`px-2.5 py-1 text-[11px] font-medium rounded border ${
                          qualityFlags.anomalyAcknowledged
                            ? 'bg-emerald-700 text-white border-emerald-700'
                            : 'bg-white text-red-800 border-red-300 hover:bg-red-100'
                        }`}
                      >
                        {qualityFlags.anomalyAcknowledged
                          ? 'Anomaly Acknowledged'
                          : 'Acknowledge anomaly'}
                      </button>
                    </div>
                  ) : null}

                  {photoCaption ? (
                    <div className="p-3 bg-slate-50 border border-slate-200 rounded-md space-y-2 text-xs">
                      <p className="font-semibold text-slate-900">
                        Photo Classification: <span className="font-mono">{photoType || 'other'}</span>
                      </p>
                      <p className="text-[11px] text-slate-700">{photoCaption}</p>
                      {suggestedEventLinks.length > 0 ? (
                        <div className="pt-1 space-y-1">
                          <label
                            htmlFor="photo-link-event-select"
                            className="block text-[11px] font-medium text-slate-700"
                          >
                            Link Photo to Event Report
                          </label>
                          <select
                            id="photo-link-event-select"
                            value={linkedEvidenceId}
                            onChange={(e) => setLinkedEvidenceId(e.target.value)}
                            className="w-full text-xs bg-white border border-slate-300 rounded px-2 py-1.5"
                          >
                            <option value="">-- Do not link --</option>
                            {suggestedEventLinks.map((sug) => (
                              <option key={sug.evidenceId} value={sug.evidenceId}>
                                {sug.title} ({sug.reason})
                              </option>
                            ))}
                          </select>
                        </div>
                      ) : null}
                    </div>
                  ) : null}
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
