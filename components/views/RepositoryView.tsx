'use client';

import React, { useEffect, useMemo, useState } from 'react';
import {
  Search,
  X,
  CheckCircle2,
  XCircle,
  Trash2,
  Eye,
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
    deleteEvidence,
    recordAuditEvent,
  } = useWorkspace();

  const [searchQuery, setSearchQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState<StatusFilter>('all');
  const [standardFilter, setStandardFilter] = useState<string>('all');
  const [selectedDocId, setSelectedDocId] = useState<string | null>(null);
  const [reviewNoteInput, setReviewNoteInput] = useState('');
  const [page, setPage] = useState(1);
  const PAGE_SIZE = 12;

  useEffect(() => {
    if (!selectedDocId) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setSelectedDocId(null);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [selectedDocId]);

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

  const totalPages = Math.max(1, Math.ceil(filteredEvidence.length / PAGE_SIZE));
  const safePage = Math.min(page, totalPages);
  const paginatedEvidence = useMemo(
    () => filteredEvidence.slice((safePage - 1) * PAGE_SIZE, safePage * PAGE_SIZE),
    [filteredEvidence, safePage]
  );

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
            className="inline-flex items-center gap-2 px-4 py-2 text-sm font-medium text-slate-900 bg-white border border-slate-300 rounded-md hover:bg-slate-100 transition-colors whitespace-nowrap"
          >
            <span>View Completeness Matrix</span>
          </button>
        }
      />

      {/* Search & Filter Toolbar */}
      <div className="bg-white border border-slate-200 rounded-lg p-4 space-y-4">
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
              className="w-full pl-9 pr-3 py-2 text-sm bg-white border border-slate-300 rounded-md text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-blue-600"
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
              className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-md text-slate-800 focus:outline-none focus:ring-2 focus:ring-blue-600"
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
        <div className="bg-white border border-slate-200 rounded-lg overflow-hidden">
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
                {paginatedEvidence.map((item) => {
                  const mappedCodes = item.criterionIds
                    .map((cid) => criterionById.get(cid)?.code || cid)
                    .join(', ');
                  return (
                    <tr
                      key={item.id}
                      className={`hover:bg-slate-50/90 transition-colors ${
                        selectedDocId === item.id ? 'bg-blue-50/50' : ''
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
          {totalPages > 1 ? (
            <div className="px-5 py-3 border-t border-slate-200 bg-slate-50 flex items-center justify-between gap-3 text-xs text-slate-600">
              <span>
                Showing {(safePage - 1) * PAGE_SIZE + 1}–{Math.min(safePage * PAGE_SIZE, filteredEvidence.length)} of{' '}
                {filteredEvidence.length} artifacts
              </span>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  disabled={safePage <= 1}
                  onClick={() => setPage((p) => Math.max(1, p - 1))}
                  className="px-3 py-1 bg-white border border-slate-300 rounded hover:bg-slate-100 disabled:opacity-40"
                >
                  Previous
                </button>
                <span className="font-mono">
                  {safePage} / {totalPages}
                </span>
                <button
                  type="button"
                  disabled={safePage >= totalPages}
                  onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                  className="px-3 py-1 bg-white border border-slate-300 rounded hover:bg-slate-100 disabled:opacity-40"
                >
                  Next
                </button>
              </div>
            </div>
          ) : null}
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
                  <dd className="mt-1">
                    <EvidenceStatusLabel status={selectedDoc.status} />
                  </dd>
                </div>
                <div>
                  <dt className="text-slate-500">AI Alignment Confidence</dt>
                  <dd className="mt-1 font-mono font-semibold text-slate-900 tabular-nums">
                    {selectedDoc.aiConfidence}%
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
              </dl>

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
                  Mapped Accreditation Criteria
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
                          {info?.title || 'Institutional Criterion'}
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
                      className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-600"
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
                className="px-4 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-md hover:bg-slate-100"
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
