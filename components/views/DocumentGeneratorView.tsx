'use client';

import React, { useMemo, useState } from 'react';
import Markdown from 'react-markdown';
import remarkGfm from 'remark-gfm';
import {
  Sparkles,
  Download,
  Save,
  CheckCircle2,
  Loader2,
  AlertTriangle,
  Copy,
  Check,
} from 'lucide-react';
import { useWorkspace } from '../WorkspaceContext';
import { computeCriterionCompleteness } from '@/lib/accreditation';
import { INSTITUTION_NAME } from '@/lib/seed-data';
import { DocStatusLabel, SectionHeader, formatShortDate } from '../ui/Primitives';
import type { DocumentType } from '@/lib/types';
import { TemplateGeneratorPanel } from './TemplateGeneratorPanel';
import { TemplateBuilderPanel } from './TemplateBuilderPanel';

export function DocumentGeneratorView() {
  const {
    criteria,
    evidence,
    generatedDocs,
    submission,
    can,
    saveGeneratedDoc,
    updateGeneratedDocStatus,
    institutionConfig,
  } = useWorkspace();

  const standards = useMemo(() => {
    const map = new Map<string, string>();
    for (const c of criteria) {
      if (c.status === 'active') map.set(c.standardId, c.standardTitle);
    }
    return Array.from(map.entries()).sort(([a], [b]) => a.localeCompare(b));
  }, [criteria]);

  const [selectedStandardId, setSelectedStandardId] = useState(standards[0]?.[0] || 'C1');
  const [documentType, setDocumentType] = useState<DocumentType>('self_assessment');
  const [additionalInstructions, setAdditionalInstructions] = useState('');

  const [activeDocId, setActiveDocId] = useState<string | null>(generatedDocs[0]?.id || null);
  const [draftTitle, setDraftTitle] = useState(generatedDocs[0]?.title || '');
  const [draftMarkdown, setDraftMarkdown] = useState(generatedDocs[0]?.contentMarkdown || '');
  const [draftCitedIds, setDraftCitedIds] = useState<string[]>(
    generatedDocs[0]?.citedEvidenceIds || []
  );
  const [viewMode, setViewMode] = useState<'preview' | 'edit'>('preview');

  const [generating, setGenerating] = useState(false);
  const [genError, setGenError] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const [activeTab, setActiveTab] = useState<'templates' | 'narrative' | 'builder'>('templates');
  const [genInfo, setGenInfo] = useState<{
    engine: 'gemini' | 'local';
    notice?: string;
    cited: number;
    removedUnknown: string[];
    awaitingVerification: string[];
  } | null>(null);
  const [exportingDocx, setExportingDocx] = useState(false);

  const scopedCriteria = useMemo(() => {
    const list =
      selectedStandardId === 'ALL'
        ? criteria.filter((c) => c.status === 'active')
        : criteria.filter((c) => c.status === 'active' && c.standardId === selectedStandardId);
    return list.map((c) => computeCriterionCompleteness(c, evidence));
  }, [criteria, evidence, selectedStandardId]);

  const scopedEvidence = useMemo(() => {
    const critIdSet = new Set(scopedCriteria.map((sc) => sc.criterion.id));
    // Rejected and archived evidence must never be offered as support for a NAAC claim.
    return evidence.filter(
      (ev) =>
        ev.status !== 'archived' &&
        ev.status !== 'rejected' &&
        ev.criterionIds.some((cid) => critIdSet.has(cid))
    );
  }, [evidence, scopedCriteria]);

  const scopedVerifiedCount = useMemo(
    () => scopedEvidence.filter((ev) => ev.status === 'verified').length,
    [scopedEvidence]
  );

  const activeSavedDoc = useMemo(
    () => generatedDocs.find((d) => d.id === activeDocId) || null,
    [activeDocId, generatedDocs]
  );

  const selectSavedDoc = (docId: string) => {
    const found = generatedDocs.find((d) => d.id === docId);
    if (!found) return;
    setActiveDocId(found.id);
    setDraftTitle(found.title);
    setDraftMarkdown(found.contentMarkdown);
    setDraftCitedIds(found.citedEvidenceIds);
    setSelectedStandardId(found.standardId);
    setDocumentType(found.documentType);
    setGenError(null);
    setGenInfo(null);
  };

  const handleGenerate = async () => {
    setGenError(null);
    setGenInfo(null);
    setGenerating(true);
    try {
      const standardTitle =
        selectedStandardId === 'ALL'
          ? 'All Institutional Accreditation Standards (Executive Scope)'
          : standards.find(([id]) => id === selectedStandardId)?.[1] || selectedStandardId;

      const critCodeMap = new Map(criteria.map((c) => [c.id, c.code]));

      const response = await fetch('/api/ai/generate-document', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          documentType,
          standardTitle,
          institutionName: INSTITUTION_NAME,
          cycleName: submission.cycleName,
          accreditingBody: submission.accreditingBody,
          additionalInstructions,
          confidentialLocalOnly: institutionConfig.confidentialLocalOnly,
          criteria: scopedCriteria.map((sc) => ({
            code: sc.criterion.code,
            title: sc.criterion.title,
            description: sc.criterion.description,
            requiredCount: sc.criterion.requiredCount,
            verifiedCount: sc.verifiedCount,
            isPlaceholder: sc.criterion.isPlaceholder,
          })),
          evidence: scopedEvidence.map((ev) => ({
            id: ev.id,
            title: ev.title,
            fileName: ev.fileName,
            department: ev.department,
            status: ev.status,
            summary: ev.summary,
            criterionCodes: ev.criterionIds.map((cid) => critCodeMap.get(cid) || cid),
            aiGaps: ev.aiGaps,
          })),
        }),
      });

      const data = await response.json();
      if (!response.ok) {
        setGenError(data.error || 'Document generation failed.');
        return;
      }

      setActiveDocId(null);
      setDraftTitle(data.title || `${standardTitle} Draft`);
      setDraftMarkdown(data.contentMarkdown || '');
      // Only evidence the text actually cites (checked on the server) counts as cited.
      setDraftCitedIds(Array.isArray(data.citedEvidenceIds) ? data.citedEvidenceIds : []);
      setGenInfo({
        engine: data.engine === 'gemini' ? 'gemini' : 'local',
        notice: data.notice,
        cited: data.citationCheck?.cited ?? 0,
        removedUnknown: data.citationCheck?.removedUnknown ?? [],
        awaitingVerification: data.citationCheck?.awaitingVerification ?? [],
      });
      setViewMode('preview');
    } catch (error) {
      setGenError(
        error instanceof Error
          ? error.message
          : 'Unable to connect to the accreditation narrative generator.'
      );
    } finally {
      setGenerating(false);
    }
  };

  const handleSaveDraft = async () => {
    if (!draftTitle.trim() || draftMarkdown.trim().length < 10) {
      setGenError('Generate or write a narrative with a title before saving to the library.');
      return;
    }
    const saved = await saveGeneratedDoc({
      title: draftTitle,
      documentType,
      standardId: selectedStandardId === 'ALL' ? 'STD-ALL' : selectedStandardId,
      contentMarkdown: draftMarkdown,
      citedEvidenceIds: draftCitedIds,
    });
    if (saved) {
      setActiveDocId(saved.id);
    }
  };

  const handleDownloadMarkdown = () => {
    if (!draftMarkdown.trim()) return;
    const blob = new Blob([draftMarkdown], { type: 'text/markdown;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `${(draftTitle || 'accredora-narrative')
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')}.md`;
    link.click();
    URL.revokeObjectURL(url);
  };

  const handleDownloadDocx = async () => {
    if (!draftMarkdown.trim()) return;
    setExportingDocx(true);
    setGenError(null);
    try {
      const res = await fetch('/api/documents/narrative-docx', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          title: draftTitle,
          markdown: draftMarkdown,
          institutionName: INSTITUTION_NAME,
        }),
      });
      if (!res.ok) {
        const data = await res.json().catch(() => ({}));
        setGenError(data.error || 'Could not create the Word document.');
        return;
      }
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      link.download = `${(draftTitle || 'accredora-criterion-document')
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, '-')
        .slice(0, 80)}.docx`;
      link.click();
      URL.revokeObjectURL(url);
    } catch (err) {
      setGenError(err instanceof Error ? err.message : 'Could not create the Word document.');
    } finally {
      setExportingDocx(false);
    }
  };

  const handleCopy = async () => {
    if (!draftMarkdown.trim()) return;
    try {
      await navigator.clipboard.writeText(draftMarkdown);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2000);
    } catch {
      // Ignore clipboard permission denials in headless mode
    }
  };

  return (
    <div className="space-y-6">
      <SectionHeader
        title="NAAC Document & Evidence Generator"
        description="Generate standardized Don Bosco College DOCX/PDF evidence records from institutional templates, synthesize evidence-cited NAAC narratives, or customize templates."
      />

      {/* Mode Tabs */}
      <div
        role="tablist"
        aria-label="Document generator modes"
        className="flex flex-wrap items-center gap-1 border-b border-slate-200"
      >
        <button
          type="button"
          role="tab"
          aria-selected={activeTab === 'templates'}
          onClick={() => setActiveTab('templates')}
          className={`px-4 py-2.5 text-sm font-medium border-b-2 transition-colors ${
            activeTab === 'templates'
              ? 'border-brand-600 text-brand-700'
              : 'border-transparent text-slate-500 hover:text-slate-800'
          }`}
        >
          Template Generator (DOCX + PDF)
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={activeTab === 'narrative'}
          onClick={() => setActiveTab('narrative')}
          className={`px-4 py-2.5 text-sm font-medium border-b-2 transition-colors ${
            activeTab === 'narrative'
              ? 'border-brand-600 text-brand-700'
              : 'border-transparent text-slate-500 hover:text-slate-800'
          }`}
        >
          AI Narrative Generator
        </button>
        {can('manage_templates') ? (
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === 'builder'}
            onClick={() => setActiveTab('builder')}
            className={`px-4 py-2.5 text-sm font-medium border-b-2 transition-colors ${
              activeTab === 'builder'
                ? 'border-brand-600 text-brand-700'
                : 'border-transparent text-slate-500 hover:text-slate-800'
            }`}
          >
            Template Builder (Admin)
          </button>
        ) : null}
      </div>

      {activeTab === 'templates' ? (
        <TemplateGeneratorPanel />
      ) : activeTab === 'builder' ? (
        <TemplateBuilderPanel />
      ) : (
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Left Column: Synthesis Controls & Saved Library */}
        <div className="lg:col-span-4 space-y-6">
          {/* Generator Configuration */}
          <section className="card p-5 space-y-4">
            <h2 className="text-sm font-semibold text-slate-900">
              Narrative Synthesis Scope
            </h2>

            <div>
              <label
                htmlFor="gen-standard"
                className="block text-xs font-medium text-slate-700 mb-1"
              >
                Accreditation Standard
              </label>
              <select
                id="gen-standard"
                value={selectedStandardId}
                onChange={(e) => setSelectedStandardId(e.target.value)}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-brand-600"
              >
                {standards.map(([id, title]) => (
                  <option key={id} value={id}>
                    {title}
                  </option>
                ))}
                <option value="ALL">All Standards (Executive Overview)</option>
              </select>
            </div>

            <div>
              <label htmlFor="gen-type" className="block text-xs font-medium text-slate-700 mb-1">
                Document Format
              </label>
              <select
                id="gen-type"
                value={documentType}
                onChange={(e) => setDocumentType(e.target.value as DocumentType)}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-brand-600"
              >
                <option value="self_assessment">SSR criterion section (qualitative metrics)</option>
                <option value="criterion_narrative">Metric-wise evidence narrative</option>
                <option value="gap_remediation">Evidence gap analysis &amp; action plan</option>
                <option value="executive_summary">Executive readiness summary</option>
              </select>
            </div>

            <div>
              <label
                htmlFor="gen-guidance"
                className="block text-xs font-medium text-slate-700 mb-1"
              >
                Optional Author Guidance
              </label>
              <textarea
                id="gen-guidance"
                rows={3}
                value={additionalInstructions}
                onChange={(e) => setAdditionalInstructions(e.target.value)}
                placeholder="e.g., Mention the NSS extension activities and keep the tone suitable for the peer team visit."
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-brand-600"
              />
            </div>

            <div className="text-xs text-slate-600 pt-2 border-t border-slate-200 space-y-1">
              <div className="flex items-center justify-between">
                <span>Evidence the draft can cite</span>
                <span className="font-mono font-semibold text-slate-900 tabular-nums">
                  {scopedVerifiedCount} verified · {scopedEvidence.length - scopedVerifiedCount} awaiting
                </span>
              </div>
              <p className="text-[11px] text-slate-500">
                {scopedCriteria.length} metric(s) in scope. Rejected evidence is never used.{' '}
                {institutionConfig.confidentialLocalOnly
                  ? 'Local-Only Mode: the draft is written on the server without Gemini.'
                  : 'Falls back to a local draft if Gemini is unavailable.'}
              </p>
            </div>

            {can('generate_documents') ? (
              <button
                type="button"
                onClick={handleGenerate}
                disabled={generating}
                className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 text-sm font-medium btn-primary rounded-md disabled:opacity-50"
              >
                {generating ? (
                  <Loader2 className="w-4 h-4 animate-spin" />
                ) : (
                  <Sparkles className="w-4 h-4" />
                )}
                <span>{generating ? 'Synthesizing Narrative...' : 'Generate Narrative Draft'}</span>
              </button>
            ) : (
              <p className="text-xs text-slate-500">
                External Reviewers can inspect and export institutional narrative drafts below.
              </p>
            )}
          </section>

          {/* Saved Institutional Narratives Library */}
          <section className="card overflow-hidden">
            <div className="px-5 py-3.5 border-b border-slate-200">
              <h2 className="text-sm font-semibold text-slate-900">
                Saved Narrative Library ({generatedDocs.length})
              </h2>
            </div>
            <ul className="divide-y divide-slate-200">
              {generatedDocs.map((doc) => {
                const selected = doc.id === activeDocId;
                return (
                  <li key={doc.id}>
                    <button
                      type="button"
                      onClick={() => selectSavedDoc(doc.id)}
                      className={`w-full text-left px-5 py-3.5 transition-colors ${
                        selected ? 'bg-brand-50/70' : 'hover:bg-slate-50'
                      }`}
                    >
                      <p className="text-xs font-semibold text-slate-900 line-clamp-1">
                        {doc.title}
                      </p>
                      <div className="mt-1 flex items-center justify-between gap-2 text-[11px] text-slate-500">
                        <span className="font-mono">
                          {doc.standardId} · {formatShortDate(doc.updatedAt)}
                        </span>
                        <DocStatusLabel status={doc.status} />
                      </div>
                    </button>
                  </li>
                );
              })}
            </ul>
          </section>
        </div>

        {/* Right Column: Live Document Workbench */}
        <section className="lg:col-span-8 card flex flex-col">
          {/* Document Action Toolbar */}
          <div className="px-6 py-4 border-b border-slate-200 flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-md">
              <button
                type="button"
                onClick={() => setViewMode('preview')}
                className={`px-3 py-1 text-xs font-medium rounded transition-colors ${
                  viewMode === 'preview'
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                Formatted Preview
              </button>
              <button
                type="button"
                onClick={() => setViewMode('edit')}
                className={`px-3 py-1 text-xs font-medium rounded transition-colors ${
                  viewMode === 'edit'
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                Edit Markdown
              </button>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={handleCopy}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-md shadow-xs hover:bg-slate-50 hover:border-slate-400 transition-colors whitespace-nowrap"
              >
                {copied ? <Check className="w-3.5 h-3.5 text-emerald-700" /> : <Copy className="w-3.5 h-3.5" />}
                <span>{copied ? 'Copied' : 'Copy'}</span>
              </button>
              <button
                type="button"
                onClick={handleDownloadDocx}
                disabled={exportingDocx || !draftMarkdown.trim()}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-md shadow-xs hover:bg-slate-50 hover:border-slate-400 transition-colors whitespace-nowrap disabled:opacity-50"
              >
                {exportingDocx ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Download className="w-3.5 h-3.5" />}
                <span>Export .docx</span>
              </button>
              <button
                type="button"
                onClick={handleDownloadMarkdown}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-md shadow-xs hover:bg-slate-50 hover:border-slate-400 transition-colors whitespace-nowrap"
              >
                <Download className="w-3.5 h-3.5" />
                <span>Export .md</span>
              </button>
              {can('generate_documents') ? (
                <button
                  type="button"
                  onClick={handleSaveDraft}
                  className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-medium btn-primary rounded-md whitespace-nowrap"
                >
                  <Save className="w-3.5 h-3.5" />
                  <span>Save Draft</span>
                </button>
              ) : null}
              {activeSavedDoc && can('finalize_documents') && activeSavedDoc.status !== 'approved' ? (
                <button
                  type="button"
                  onClick={() => updateGeneratedDocStatus(activeSavedDoc.id, 'approved')}
                  className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-medium text-white bg-emerald-700 rounded-md hover:bg-emerald-800 whitespace-nowrap"
                >
                  <CheckCircle2 className="w-3.5 h-3.5" />
                  <span>Approve Narrative</span>
                </button>
              ) : null}
            </div>
          </div>

          {genError ? (
            <div
              role="alert"
              className="mx-6 mt-4 bg-red-50 border border-red-200 rounded-md p-4 flex items-start gap-2.5 text-xs text-red-900"
            >
              <AlertTriangle className="w-4 h-4 text-red-700 shrink-0 mt-0.5" />
              <div>
                <p className="font-semibold">Generation Error</p>
                <p className="mt-0.5">{genError}</p>
              </div>
            </div>
          ) : null}

          {genInfo && !generating ? (
            <div className="mx-6 mt-4 rounded-md border border-slate-200 bg-slate-50 px-4 py-3 text-xs text-slate-700 space-y-1">
              <div className="flex flex-wrap items-center gap-2">
                <span
                  className={`inline-flex items-center px-2 py-0.5 rounded-full text-[11px] font-medium ${
                    genInfo.engine === 'gemini'
                      ? 'bg-violet-100 text-violet-800'
                      : 'bg-emerald-100 text-emerald-800'
                  }`}
                >
                  {genInfo.engine === 'gemini' ? 'Written by Gemini' : 'Written locally (no external AI)'}
                </span>
                <span>
                  Citation check: {genInfo.cited} evidence item(s) cited, all matched to repository files
                  {genInfo.removedUnknown.length
                    ? `; ${genInfo.removedUnknown.length} invented reference(s) removed (${genInfo.removedUnknown.join(', ')})`
                    : ''}
                  .
                </span>
              </div>
              {genInfo.awaitingVerification.length ? (
                <p className="text-amber-800">
                  {genInfo.awaitingVerification.join(', ')} cite evidence still awaiting verification. Verify it before finalising.
                </p>
              ) : null}
              {genInfo.notice ? <p className="text-slate-500">{genInfo.notice}</p> : null}
            </div>
          ) : null}

          <div className="p-6 space-y-4">
            <div>
              <label htmlFor="draft-title-input" className="sr-only">
                Narrative Title
              </label>
              <input
                id="draft-title-input"
                type="text"
                value={draftTitle}
                onChange={(e) => setDraftTitle(e.target.value)}
                readOnly={!can('generate_documents')}
                placeholder="Accreditation Narrative Title"
                className="w-full text-lg font-bold text-slate-900 border-b border-slate-200 pb-2 focus:outline-none focus:border-brand-600 bg-transparent"
              />
              {activeSavedDoc ? (
                <div className="mt-2 flex flex-wrap items-center gap-x-2 text-xs text-slate-500">
                  <span>Author: {activeSavedDoc.authorName}</span>
                  <span aria-hidden="true">·</span>
                  <span>Cited Artifacts: {activeSavedDoc.citedEvidenceIds.length}</span>
                  <span aria-hidden="true">·</span>
                  <DocStatusLabel status={activeSavedDoc.status} />
                </div>
              ) : null}
            </div>

            {generating ? (
              <div className="py-16 text-center space-y-3">
                <Loader2 className="w-6 h-6 text-brand-700 animate-spin mx-auto" />
                <p className="text-sm font-medium text-slate-900">
                  Drafting evidence-cited accreditation narrative...
                </p>
                <p className="text-xs text-slate-500">
                  Cross-referencing {scopedEvidence.length} artifacts across {scopedCriteria.length} criteria
                </p>
              </div>
            ) : viewMode === 'edit' ? (
              <div>
                <label htmlFor="draft-markdown-editor" className="sr-only">
                  Markdown editor
                </label>
                <textarea
                  id="draft-markdown-editor"
                  rows={18}
                  value={draftMarkdown}
                  onChange={(e) => setDraftMarkdown(e.target.value)}
                  readOnly={!can('generate_documents')}
                  className="w-full p-4 font-mono text-xs leading-relaxed border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-brand-600"
                />
              </div>
            ) : (
              <div className="accredora-prose max-w-none pt-2">
                {draftMarkdown.trim() ? (
                  <Markdown remarkPlugins={[remarkGfm]}>{draftMarkdown}</Markdown>
                ) : (
                  <p className="text-sm text-slate-500">
                    Select a saved narrative from the library or generate a new evidence-cited draft.
                  </p>
                )}
              </div>
            )}
          </div>
        </section>
      </div>
      )}
    </div>
  );
}
