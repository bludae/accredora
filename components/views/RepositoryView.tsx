'use client';

import React, { useMemo, useState } from 'react';
import {
  Search,
  X,
  CheckCircle2,
  XCircle,
  Trash2,
  Eye,
  Download,
  FileText,
} from 'lucide-react';
import { useWorkspace } from '../WorkspaceContext';
import { formatFileSize } from '@/lib/accreditation';
import {
  EmptyState,
  EvidenceStatusLabel,
  SectionHeader,
  formatShortDate,
} from '../ui/Primitives';
import type { EvidenceArtifact, EvidenceStatus } from '@/lib/types';

type StatusFilter = 'all' | EvidenceStatus;

export function RepositoryView() {
  const {
    evidence,
    criteria,
    can,
    currentUser,
    setActiveSection,
    reviewEvidence,
    updateEvidenceMetadata,
    deleteEvidence,
    recordAuditEvent,
  } = useWorkspace();

  const [searchQuery, setSearchQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState<StatusFilter>('all');
  const [standardFilter, setStandardFilter] = useState<string>('all');
  const [selectedDocId, setSelectedDocId] = useState<string | null>(null);
  const [reviewNoteInput, setReviewNoteInput] = useState('');

  const standards = useMemo(() => {
    const map = new Map<string, string>();
    for (const c of criteria) {
      map.set(c.standardId, c.standardTitle);
    }
    return Array.from(map.entries()).sort(([a], [b]) => a.localeCompare(b));
  }, [criteria]);

  const criterionById = useMemo(() => {
    const map = new Map<string, { code: string; title: string; standardId: string }>();
    for (const c of criteria) {
      map.set(c.id, { code: c.code, title: c.title, standardId: c.standardId });
    }
    return map;
  }, [criteria]);

  const filteredEvidence = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return evidence.filter((item) => {
      if (statusFilter !== 'all' && item.status !== statusFilter) return false;
      if (standardFilter !== 'all') {
        const matchesStandard = item.criterionIds.some(
          (cid) => criterionById.get(cid)?.standardId === standardFilter
        );
        if (!matchesStandard) return false;
      }
      if (!q) return true;
      return (
        item.title.toLowerCase().includes(q) ||
        item.fileName.toLowerCase().includes(q) ||
        item.department.toLowerCase().includes(q) ||
        item.summary.toLowerCase().includes(q) ||
        item.tags.some((t) => t.toLowerCase().includes(q)) ||
        item.criterionIds.some((cid) =>
          (criterionById.get(cid)?.code || '').toLowerCase().includes(q)
        )
      );
    });
  }, [criterionById, evidence, searchQuery, standardFilter, statusFilter]);

  const selectedDoc: EvidenceArtifact | null = useMemo(
    () => evidence.find((e) => e.id === selectedDocId) || null,
    [evidence, selectedDocId]
  );

  const openInspector = (item: EvidenceArtifact) => {
    setSelectedDocId(item.id);
    setReviewNoteInput(item.reviewNote || '');
    recordAuditEvent(
      'EVIDENCE_INSPECTED',
      'evidence',
      item.id,
      `Inspected "${item.title}" (${item.fileName}) in Document Repository.`
    );
  };

  const handleReviewAction = async (status: EvidenceStatus) => {
    if (!selectedDoc) return;
    await reviewEvidence(selectedDoc.id, status, reviewNoteInput);
  };

  const statusTabs: Array<{ id: StatusFilter; label: string }> = [
    { id: 'all', label: `All (${evidence.length})` },
    {
      id: 'verified',
      label: `Verified (${evidence.filter((e) => e.status === 'verified').length})`,
    },
    {
      id: 'under_review',
      label: `Under Review (${evidence.filter((e) => e.status === 'under_review').length})`,
    },
    {
      id: 'pending',
      label: `Pending (${evidence.filter((e) => e.status === 'pending').length})`,
    },
    {
      id: 'rejected',
      label: `Revision (${evidence.filter((e) => e.status === 'rejected').length})`,
    },
  ];

  return (
    <div className="space-y-6">
      <SectionHeader
        title="Evidence Document Repository"
        description="Central institutional archive of accreditation evidence artifacts, AI criterion mappings, and verification records."
        action={
          <button
            type="button"
            onClick={() => setActiveSection('completeness')}
            className="inline-flex items-center gap-2 px-4 py-2 text-sm font-medium text-slate-900 bg-white border border-slate-300 rounded-md shadow-xs hover:bg-slate-50 hover:border-slate-400 transition-colors transition-colors whitespace-nowrap"
          >
            <span>View Completeness Matrix</span>
          </button>
        }
      />

      {/* Search & Filter Toolbar */}
      <div className="card p-4 space-y-4">
        <div className="flex flex-col md:flex-row gap-3">
          <div className="relative flex-1">
            <Search
              className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
              aria-hidden="true"
            />
            <label htmlFor="repo-search" className="sr-only">
              Search evidence repository
            </label>
            <input
              id="repo-search"
              type="search"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search by title, filename, criterion code (e.g. CR-1.1), department, or tag..."
              className="w-full pl-9 pr-3 py-2 text-sm bg-white border border-slate-300 rounded-md text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-brand-600"
            />
          </div>

          <div className="w-full md:w-64 shrink-0">
            <label htmlFor="repo-standard-filter" className="sr-only">
              Filter by accreditation standard
            </label>
            <select
              id="repo-standard-filter"
              value={standardFilter}
              onChange={(e) => setStandardFilter(e.target.value)}
              className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-md text-slate-800 focus:outline-none focus:ring-2 focus:ring-brand-600"
            >
              <option value="all">All Standards</option>
              {standards.map(([id, title]) => (
                <option key={id} value={id}>
                  {title}
                </option>
              ))}
            </select>
          </div>
        </div>

        {/* Segmented Interactive Status Filter Tabs */}
        <div
          role="tablist"
          aria-label="Filter evidence by verification status"
          className="flex items-center gap-1 p-1 bg-slate-100 rounded-md overflow-x-auto"
        >
          {statusTabs.map((tab) => {
            const active = statusFilter === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => setStatusFilter(tab.id)}
                className={`px-3 py-1.5 text-xs font-medium rounded transition-colors whitespace-nowrap shrink-0 ${
                  active
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {tab.label}
              </button>
            );
          })}
        </div>
      </div>

      {/* High-Density Enterprise Repository Table */}
      {filteredEvidence.length === 0 ? (
        <EmptyState
          title="No matching evidence artifacts"
          description="Try clearing your search query or switching status and standard filters."
          actionLabel="Reset Filters"
          onAction={() => {
            setSearchQuery('');
            setStatusFilter('all');
            setStandardFilter('all');
          }}
        />
      ) : (
        <div className="card overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50 text-xs font-medium text-slate-500">
                  <th className="py-3 px-5">Artifact & File</th>
                  <th className="py-3 px-4">Mapped Criteria</th>
                  <th className="py-3 px-4">Department</th>
                  <th className="py-3 px-4 text-right">AI Match</th>
                  <th className="py-3 px-4">Status</th>
                  <th className="py-3 px-5 text-right">Inspect</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 text-sm">
                {filteredEvidence.map((item) => {
                  const mappedCodes = item.criterionIds
                    .map((cid) => criterionById.get(cid)?.code || cid)
                    .join(', ');
                  return (
                    <tr
                      key={item.id}
                      className={`hover:bg-slate-50/90 transition-colors ${
                        selectedDocId === item.id ? 'bg-brand-50/50' : ''
                      }`}
                    >
                      <td className="py-3.5 px-5 max-w-sm">
                        <p className="font-medium text-slate-900 truncate">{item.title}</p>
                        <p className="text-xs text-slate-500 font-mono mt-0.5 truncate">
                          {item.fileName} · {item.fileType} · {formatFileSize(item.fileSizeBytes)} ·{' '}
                          {item.version}
                        </p>
                      </td>
                      <td className="py-3.5 px-4 font-mono text-xs font-medium text-slate-700 whitespace-nowrap">
                        {mappedCodes || 'Unmapped'}
                      </td>
                      <td className="py-3.5 px-4 text-xs text-slate-600 whitespace-nowrap">
                        {item.department}
                      </td>
                      <td className="py-3.5 px-4 text-right font-mono text-xs tabular-nums text-slate-800 whitespace-nowrap">
                        {item.aiConfidence}%
                      </td>
                      <td className="py-3.5 px-4 whitespace-nowrap">
                        <EvidenceStatusLabel status={item.status} />
                      </td>
                      <td className="py-3.5 px-5 text-right whitespace-nowrap">
                        <button
                          type="button"
                          onClick={() => openInspector(item)}
                          aria-label={`Inspect "${item.title}"`}
                          className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium text-slate-700 border border-slate-300 rounded-md hover:bg-slate-100 transition-colors"
                        >
                          <Eye className="w-3.5 h-3.5" />
                          <span>Details</span>
                        </button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Evidence Detail & Administrative Verification Slide-Over Drawer */}
      {selectedDoc ? (
        <div className="fixed inset-0 z-50 flex justify-end">
          <div
            className="fixed inset-0 bg-slate-900/35"
            onClick={() => setSelectedDocId(null)}
            aria-hidden="true"
          />
          <aside
            role="dialog"
            aria-modal="true"
            aria-label={`Evidence details for ${selectedDoc.title}`}
            className="relative z-10 w-full max-w-xl bg-white h-full border-l border-slate-200 flex flex-col shadow-xl"
          >
            <div className="px-6 py-4 border-b border-slate-200 flex items-start justify-between gap-4">
              <div className="min-w-0">
                <p className="text-xs font-mono text-slate-500">
                  {selectedDoc.id} · {selectedDoc.version} · Updated{' '}
                  {formatShortDate(selectedDoc.updatedAt)}
                </p>
                <h2 className="mt-1 text-base font-semibold text-slate-900 leading-snug">
                  {selectedDoc.title}
                </h2>
              </div>
              <button
                type="button"
                onClick={() => setSelectedDocId(null)}
                aria-label="Close details panel"
                className="p-1.5 text-slate-500 hover:text-slate-900 rounded-md"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="flex-1 overflow-y-auto px-6 py-5 space-y-6">
              {/* Unboxed Metadata Grid */}
              <dl className="grid grid-cols-2 gap-4 text-xs border-b border-slate-200 pb-5">
                <div>
                  <dt className="text-slate-500">Status</dt>
                  <dd className="mt-1 flex items-center gap-2">
                    <EvidenceStatusLabel status={selectedDoc.status} />
                    {selectedDoc.isDemo ? (
                      <span className="font-mono text-[11px] text-amber-800">Demo</span>
                    ) : null}
                  </dd>
                </div>
                <div>
                  <dt className="text-slate-500">AI Alignment Confidence</dt>
                  <dd className="mt-1 font-mono font-semibold text-slate-900 tabular-nums">
                    {selectedDoc.aiConfidence}%
                    {selectedDoc.llmFallback ? (
                      <span className="ml-1.5 font-sans font-normal text-amber-800">· LLM fallback</span>
                    ) : null}
                  </dd>
                </div>
                <div>
                  <dt className="text-slate-500">File Artifact</dt>
                  <dd className="mt-1 font-mono text-slate-800 break-all">
                    {selectedDoc.fileName} ({formatFileSize(selectedDoc.fileSizeBytes)})
                  </dd>
                </div>
                <div>
                  <dt className="text-slate-500">Uploaded By</dt>
                  <dd className="mt-1 text-slate-800">
                    {selectedDoc.uploadedByName} · {selectedDoc.department}
                  </dd>
                </div>
                {selectedDoc.extractionMethod ? (
                  <div>
                    <dt className="text-slate-500">Text Extraction</dt>
                    <dd className="mt-1 font-mono text-slate-800">
                      {selectedDoc.extractionMethod}
                      {typeof selectedDoc.ocrConfidence === 'number'
                        ? ` (${selectedDoc.ocrConfidence}% OCR)`
                        : ''}
                    </dd>
                  </div>
                ) : null}
                {selectedDoc.exifDate ? (
                  <div>
                    <dt className="text-slate-500">EXIF Capture Date</dt>
                    <dd className="mt-1 font-mono text-slate-800">
                      {formatShortDate(selectedDoc.exifDate)}
                    </dd>
                  </div>
                ) : null}
                {selectedDoc.sha256 ? (
                  <div className="col-span-2">
                    <dt className="text-slate-500">SHA-256 Digest</dt>
                    <dd className="mt-1 font-mono text-[11px] text-slate-600 break-all">
                      {selectedDoc.sha256}
                    </dd>
                  </div>
                ) : null}
              </dl>

              {/* Download & File Preview */}
              <div className="space-y-3 border-b border-slate-200 pb-5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h3 className="text-xs font-semibold text-slate-900">File Access & Preview</h3>
                  {selectedDoc.downloadUrl ? (
                    <a
                      href={selectedDoc.downloadUrl}
                      download={selectedDoc.fileName}
                      target="_blank"
                      rel="noreferrer"
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-900 bg-white border border-slate-300 rounded-md shadow-xs hover:bg-slate-50 hover:border-slate-400 transition-colors"
                    >
                      <Download className="w-3.5 h-3.5" />
                      <span>Download File</span>
                    </a>
                  ) : (
                    <button
                      type="button"
                      onClick={() => {
                        const content =
                          selectedDoc.extractedText ||
                          `${selectedDoc.title}\n\n${selectedDoc.summary}`;
                        const blob = new Blob([content], { type: 'text/plain;charset=utf-8' });
                        const url = URL.createObjectURL(blob);
                        const link = document.createElement('a');
                        link.href = url;
                        link.download = `${selectedDoc.fileName}.txt`;
                        link.click();
                        URL.revokeObjectURL(url);
                      }}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-md shadow-xs hover:bg-slate-50 hover:border-slate-400 transition-colors"
                    >
                      <FileText className="w-3.5 h-3.5" />
                      <span>Download Text Extract</span>
                    </button>
                  )}
                </div>

                {selectedDoc.downloadUrl &&
                /^(JPG|JPEG|PNG|WEBP)$/i.test(selectedDoc.fileType) ? (
                  <div className="border border-slate-200 rounded-md overflow-hidden bg-slate-50 p-2">
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img
                      src={selectedDoc.downloadUrl}
                      alt={selectedDoc.photoCaption || selectedDoc.title}
                      className="max-h-56 w-auto mx-auto rounded object-contain"
                    />
                    {selectedDoc.photoCaption ? (
                      <p className="mt-2 text-xs text-slate-600 text-center">
                        {selectedDoc.photoType ? `[${selectedDoc.photoType}] ` : ''}
                        {selectedDoc.photoCaption}
                      </p>
                    ) : null}
                  </div>
                ) : selectedDoc.downloadUrl && /^PDF$/i.test(selectedDoc.fileType) ? (
                  <iframe
                    src={selectedDoc.downloadUrl}
                    title={`Preview of ${selectedDoc.fileName}`}
                    className="w-full h-56 border border-slate-200 rounded-md bg-slate-50"
                  />
                ) : null}

                {selectedDoc.extractedText ? (
                  <details className="border border-slate-200 rounded-md bg-slate-50/70">
                    <summary className="px-3 py-2 text-xs font-medium text-slate-800 cursor-pointer select-none">
                      Preview Extracted Text ({selectedDoc.extractedText.length.toLocaleString()} chars)
                    </summary>
                    <pre className="px-3 pb-3 pt-1 text-[11px] font-mono text-slate-700 whitespace-pre-wrap max-h-48 overflow-y-auto leading-relaxed">
                      {selectedDoc.extractedText.slice(0, 4000)}
                    </pre>
                  </details>
                ) : null}
              </div>

              {/* Quality Warnings, Duplicate Resolution & Event Link */}
              {selectedDoc.qualityFlags &&
              (selectedDoc.qualityFlags.isDuplicate || selectedDoc.qualityFlags.isAnomaly) ? (
                <div className="space-y-3 border-b border-slate-200 pb-5">
                  <h3 className="text-xs font-semibold text-slate-900">
                    Quality Flags &amp; Resolution
                  </h3>
                  {selectedDoc.qualityFlags.isDuplicate ? (
                    <div className="p-3 bg-amber-50 border border-amber-200 rounded-md space-y-2 text-xs">
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-semibold text-amber-900">
                          Duplicate Warning ({selectedDoc.qualityFlags.duplicateMatches.length})
                        </span>
                        <span className="font-mono text-[11px] text-amber-800">
                          {selectedDoc.qualityFlags.duplicateResolution || 'unresolved'}
                        </span>
                      </div>
                      <ul className="space-y-1 text-[11px] text-amber-900">
                        {selectedDoc.qualityFlags.duplicateMatches.map((m) => (
                          <li key={m.evidenceId}>
                            {m.title} ({m.fileName}) · {m.matchType} (
                            {Math.round(m.similarity * 100)}%)
                          </li>
                        ))}
                      </ul>
                      <div className="flex flex-wrap gap-2 pt-1">
                        <button
                          type="button"
                          onClick={() =>
                            void updateEvidenceMetadata(
                              selectedDoc.id,
                              {
                                qualityFlags: {
                                  ...selectedDoc.qualityFlags!,
                                  duplicateResolution: 'not_duplicate',
                                },
                              },
                              `Marked "${selectedDoc.title}" as Not a duplicate`
                            )
                          }
                          className="px-2.5 py-1 text-[11px] font-medium bg-white border border-slate-300 rounded hover:bg-slate-100 text-slate-800"
                        >
                          Not a duplicate
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            void updateEvidenceMetadata(
                              selectedDoc.id,
                              {
                                qualityFlags: {
                                  ...selectedDoc.qualityFlags!,
                                  duplicateResolution: 'keep_both',
                                },
                              },
                              `Resolved duplicate on "${selectedDoc.title}" as Keep both`
                            )
                          }
                          className="px-2.5 py-1 text-[11px] font-medium bg-white border border-slate-300 rounded hover:bg-slate-100 text-slate-800"
                        >
                          Keep both
                        </button>
                      </div>
                    </div>
                  ) : null}

                  {selectedDoc.qualityFlags.isAnomaly ? (
                    <div className="p-3 bg-red-50 border border-red-200 rounded-md space-y-2 text-xs">
                      <div className="flex items-center justify-between">
                        <span className="font-semibold text-red-900">
                          Quality Anomaly (iForest{' '}
                          {Math.round(selectedDoc.qualityFlags.anomalyScore * 100)}%)
                        </span>
                        <span className="font-mono text-[11px] text-red-800">
                          {selectedDoc.qualityFlags.anomalyAcknowledged
                            ? 'Acknowledged'
                            : 'Open'}
                        </span>
                      </div>
                      <ul className="list-disc list-inside space-y-1 text-[11px] text-red-900">
                        {selectedDoc.qualityFlags.anomalyReasons.map((reason, idx) => (
                          <li key={idx}>{reason}</li>
                        ))}
                      </ul>
                      {!selectedDoc.qualityFlags.anomalyAcknowledged ? (
                        <button
                          type="button"
                          onClick={() =>
                            void updateEvidenceMetadata(
                              selectedDoc.id,
                              {
                                qualityFlags: {
                                  ...selectedDoc.qualityFlags!,
                                  anomalyAcknowledged: true,
                                },
                              },
                              `Acknowledged quality anomaly on "${selectedDoc.title}"`
                            )
                          }
                          className="px-2.5 py-1 text-[11px] font-medium bg-white border border-red-300 rounded hover:bg-red-100 text-red-900"
                        >
                          Acknowledge anomaly
                        </button>
                      ) : null}
                    </div>
                  ) : null}
                </div>
              ) : null}

              {/* Link to Event Report (for photos/supporting artifacts) */}
              {/^(JPG|JPEG|PNG|WEBP)$/i.test(selectedDoc.fileType) || selectedDoc.linkedEvidenceId ? (
                <div className="space-y-2 border-b border-slate-200 pb-5">
                  <label
                    htmlFor="repo-link-event-report"
                    className="block text-xs font-semibold text-slate-900"
                  >
                    Linked Event / Activity Report
                  </label>
                  <select
                    id="repo-link-event-report"
                    value={selectedDoc.linkedEvidenceId || ''}
                    onChange={(e) =>
                      void updateEvidenceMetadata(
                        selectedDoc.id,
                        { linkedEvidenceId: e.target.value || undefined },
                        `Linked "${selectedDoc.title}" to evidence ${e.target.value || 'none'}`
                      )
                    }
                    className="w-full text-xs bg-white border border-slate-300 rounded-md px-2.5 py-2 text-slate-800"
                  >
                    <option value="">-- Not linked to an event report --</option>
                    {evidence
                      .filter((ev) => ev.id !== selectedDoc.id)
                      .map((ev) => (
                        <option key={ev.id} value={ev.id}>
                          {ev.title} ({ev.department})
                        </option>
                      ))}
                  </select>
                </div>
              ) : null}

              {/* Executive Summary */}
              <div>
                <h3 className="text-xs font-semibold text-slate-900">Executive Summary</h3>
                <p className="mt-1.5 text-sm text-slate-700 leading-relaxed">
                  {selectedDoc.summary}
                </p>
              </div>

              {/* Mapped Criteria */}
              <div>
                <h3 className="text-xs font-semibold text-slate-900">
                  Mapped NAAC Indicators
                </h3>
                <ul className="mt-2 divide-y divide-slate-200 border-t border-b border-slate-200">
                  {selectedDoc.criterionIds.map((cid) => {
                    const info = criterionById.get(cid);
                    return (
                      <li key={cid} className="py-2 text-xs flex items-center justify-between gap-2">
                        <span className="font-mono font-semibold text-slate-900">
                          {info?.code || cid}
                        </span>
                        <span className="text-slate-600 truncate">
                          {info?.title || 'NAAC Indicator'}
                        </span>
                      </li>
                    );
                  })}
                </ul>
              </div>

              {/* AI Classification Analysis */}
              <div className="pt-1 space-y-3">
                <h3 className="text-xs font-semibold text-slate-900">
                  AI Classification Rationale
                </h3>
                <p className="text-sm text-slate-700 leading-relaxed">
                  {selectedDoc.aiRationale || 'Classified manually by institutional staff.'}
                </p>
                {selectedDoc.tags.length > 0 ? (
                  <p className="text-xs text-slate-500">
                    <span className="font-medium text-slate-700">Index Terms:</span>{' '}
                    {selectedDoc.tags.join(' · ')}
                  </p>
                ) : null}
                {selectedDoc.aiGaps.length > 0 ? (
                  <div className="pt-2">
                    <h4 className="text-xs font-semibold text-amber-800">
                      Identified Compliance Gaps
                    </h4>
                    <ul className="mt-1.5 list-disc list-inside space-y-1 text-xs text-amber-900">
                      {selectedDoc.aiGaps.map((gap, idx) => (
                        <li key={idx}>{gap}</li>
                      ))}
                    </ul>
                  </div>
                ) : null}
              </div>

              {/* Administrative Verification Controls */}
              {can('approve_evidence') ? (
                <div className="pt-5 border-t border-slate-200 space-y-3">
                  <h3 className="text-xs font-semibold text-slate-900">
                    Administrative Verification Sign-Off
                  </h3>
                  <div>
                    <label
                      htmlFor="review-note-input"
                      className="block text-xs text-slate-600 mb-1"
                    >
                      Reviewer Audit Note
                    </label>
                    <textarea
                      id="review-note-input"
                      rows={3}
                      value={reviewNoteInput}
                      onChange={(e) => setReviewNoteInput(e.target.value)}
                      placeholder="Record verification remarks or specific revision instructions..."
                      className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-brand-600"
                    />
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      onClick={() => handleReviewAction('verified')}
                      className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium text-white bg-emerald-700 rounded-md hover:bg-emerald-800 transition-colors"
                    >
                      <CheckCircle2 className="w-3.5 h-3.5" />
                      <span>Verify Evidence</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => handleReviewAction('rejected')}
                      className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium text-red-700 bg-white border border-red-300 rounded-md hover:bg-red-50 transition-colors"
                    >
                      <XCircle className="w-3.5 h-3.5" />
                      <span>Request Revision</span>
                    </button>
                  </div>
                </div>
              ) : selectedDoc.reviewNote ? (
                <div className="pt-4 border-t border-slate-200 text-xs text-slate-700">
                  <span className="font-semibold text-slate-900">Verification Record:</span>{' '}
                  {selectedDoc.reviewNote}
                  {selectedDoc.reviewedBy ? ` — ${selectedDoc.reviewedBy}` : ''}
                </div>
              ) : null}
            </div>

            {/* Footer Delete / Close */}
            <div className="px-6 py-3.5 border-t border-slate-200 bg-slate-50 flex items-center justify-between gap-3">
              {can('delete_any_evidence') ||
              (selectedDoc.uploadedBy === currentUser.uid && selectedDoc.status === 'pending') ? (
                <button
                  type="button"
                  onClick={async () => {
                    await deleteEvidence(selectedDoc.id);
                    setSelectedDocId(null);
                  }}
                  className="inline-flex items-center gap-1.5 text-xs font-medium text-red-700 hover:text-red-900"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  <span>Delete Artifact</span>
                </button>
              ) : (
                <span className="text-xs text-slate-500">Read-only archive record</span>
              )}
              <button
                type="button"
                onClick={() => setSelectedDocId(null)}
                className="px-4 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-md shadow-xs hover:bg-slate-50 hover:border-slate-400 transition-colors"
              >
                Close
              </button>
            </div>
          </aside>
        </div>
      ) : null}
    </div>
  );
}
