'use client';

import React, { useMemo, useState } from 'react';
import {
  CheckCircle2,
  AlertTriangle,
  FlaskConical,
  ClipboardCheck,
  Filter,
  Save,
  ShieldAlert,
} from 'lucide-react';
import { useWorkspace } from '../WorkspaceContext';
import {
  EVIDENCE_CLASS_LABELS,
  EVIDENCE_DOCUMENT_CLASSES,
  type EvidenceArtifact,
  type EvidenceDocumentClass,
} from '@/lib/types';
import {
  EmptyState,
  EvidenceStatusLabel,
  MetricTile,
  SectionHeader,
  formatShortDate,
} from '../ui/Primitives';

type QueueFilter = 'all' | 'low_confidence' | 'llm_fallback' | 'quality_warnings' | 'pending';

export function ReviewQueueView() {
  const {
    evidence,
    criteria,
    trainingSamples,
    institutionConfig,
    can,
    correctEvidenceClassification,
    reviewEvidence,
    updateEvidenceMetadata,
    setActiveSection,
  } = useWorkspace();

  const [filter, setFilter] = useState<QueueFilter>('all');
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [draftClass, setDraftClass] = useState<EvidenceDocumentClass>('event_report');
  const [draftCriteria, setDraftCriteria] = useState<string[]>([]);
  const [draftNote, setDraftNote] = useState('');
  const [saving, setSaving] = useState(false);

  const thresholdPct = Math.round((institutionConfig.confidenceThreshold || 0.6) * 100);
  const activeCriteria = useMemo(
    () => criteria.filter((c) => c.status === 'active'),
    [criteria]
  );

  const flaggedItems = useMemo(() => {
    return evidence
      .filter((ev) => ev.status !== 'archived')
      .map((ev) => {
        const reasons: string[] = [];
        const isLowConf = ev.aiConfidence < thresholdPct;
        const isFallback = Boolean(ev.llmFallback);
        const isUnresolvedDup = Boolean(
          ev.qualityFlags?.isDuplicate &&
            (!ev.qualityFlags.duplicateResolution ||
              ev.qualityFlags.duplicateResolution === 'unresolved')
        );
        const isUnackAnomaly = Boolean(
          ev.qualityFlags?.isAnomaly && !ev.qualityFlags.anomalyAcknowledged
        );
        const isPending = ev.status === 'pending' || ev.status === 'under_review';

        if (isLowConf) reasons.push(`Low confidence (${ev.aiConfidence}% < ${thresholdPct}%)`);
        if (isFallback) reasons.push('Gemini LLM fallback used');
        if (isUnresolvedDup) reasons.push('Unresolved duplicate warning');
        if (isUnackAnomaly) reasons.push('Unacknowledged metadata/EXIF anomaly');
        if (isPending) reasons.push('Awaiting IQAC verification');

        return {
          ev,
          reasons,
          isLowConf,
          isFallback,
          isQualityWarning: isUnresolvedDup || isUnackAnomaly,
          isPending,
        };
      })
      .filter((entry) => entry.reasons.length > 0);
  }, [evidence, thresholdPct]);

  const filteredItems = useMemo(() => {
    return flaggedItems.filter((entry) => {
      if (filter === 'low_confidence') return entry.isLowConf;
      if (filter === 'llm_fallback') return entry.isFallback;
      if (filter === 'quality_warnings') return entry.isQualityWarning;
      if (filter === 'pending') return entry.isPending;
      return true;
    });
  }, [flaggedItems, filter]);

  const selectedEntry = useMemo(() => {
    if (selectedId) {
      const found = filteredItems.find((i) => i.ev.id === selectedId);
      if (found) return found;
    }
    return filteredItems[0] || null;
  }, [filteredItems, selectedId]);

  const openItem = (ev: EvidenceArtifact) => {
    setSelectedId(ev.id);
    setDraftClass(ev.documentClass || 'event_report');
    setDraftCriteria(ev.criterionIds);
    setDraftNote(ev.reviewNote || '');
  };

  // Sync editor defaults when selecting an item via fallback
  const activeEv = selectedEntry?.ev || null;
  const effectiveClass = selectedId === activeEv?.id ? draftClass : activeEv?.documentClass || 'event_report';
  const effectiveCriteria = selectedId === activeEv?.id ? draftCriteria : activeEv?.criterionIds || [];
  const effectiveNote = selectedId === activeEv?.id ? draftNote : activeEv?.reviewNote || '';

  const reviewerSampleCount = useMemo(
    () => trainingSamples.filter((s) => s.source === 'reviewer').length,
    [trainingSamples]
  );

  if (!can('review_queue')) {
    return (
      <div className="bg-white border border-slate-200 rounded-lg p-8 text-center text-sm text-slate-600">
        Only IQAC Administrators and NAAC Reviewers can access the Human-in-the-Loop Review Queue.
      </div>
    );
  }

  const toggleCriterion = (critId: string) => {
    if (!activeEv) return;
    if (selectedId !== activeEv.id) {
      setSelectedId(activeEv.id);
      setDraftClass(activeEv.documentClass || 'event_report');
      setDraftNote(activeEv.reviewNote || '');
    }
    const base = selectedId === activeEv.id ? draftCriteria : activeEv.criterionIds;
    const next = base.includes(critId) ? base.filter((id) => id !== critId) : [...base, critId];
    setDraftCriteria(next);
  };

  const handleSaveCorrection = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeEv) return;
    setSaving(true);
    try {
      await correctEvidenceClassification(
        activeEv.id,
        effectiveClass,
        effectiveCriteria,
        effectiveNote.trim() || `Confirmed class ${EVIDENCE_CLASS_LABELS[effectiveClass]} for training loop.`
      );
    } finally {
      setSaving(false);
    }
  };

  const prevMetrics = institutionConfig.previousMetrics;
  const latestMetrics = institutionConfig.latestMetrics;

  return (
    <div className="space-y-6">
      <SectionHeader
        title="IQAC Review Queue & Model Feedback Loop"
        description="Review low-confidence predictions, LLM fallbacks, and quality warnings. Every reviewer correction is saved as a labelled training sample for retraining in Model Lab."
        action={
          can('manage_ml_models') ? (
            <button
              type="button"
              onClick={() => setActiveSection('model-lab')}
              className="inline-flex items-center gap-2 px-4 py-2 text-sm font-medium text-white bg-slate-900 rounded-md hover:bg-slate-800 whitespace-nowrap"
            >
              <FlaskConical className="w-4 h-4" />
              <span>Open Model Lab &amp; Retrain</span>
            </button>
          ) : undefined
        }
      />

      {/* KPI Strip */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 border border-slate-200 rounded-lg overflow-hidden divide-y sm:divide-y-0 sm:divide-x divide-slate-200 bg-white">
        <MetricTile
          label="Items Needing Review"
          value={flaggedItems.length}
          detail={`Confidence threshold ${thresholdPct}% · Pending or flagged`}
          accent={flaggedItems.length > 0 ? 'amber' : 'emerald'}
        />
        <MetricTile
          label="Low Confidence / Fallback"
          value={flaggedItems.filter((i) => i.isLowConf || i.isFallback).length}
          detail="Best candidates to improve scratch ML accuracy"
        />
        <MetricTile
          label="Reviewer Training Samples"
          value={reviewerSampleCount}
          detail="Saved from IQAC corrections for next retraining"
          accent="emerald"
        />
        <MetricTile
          label="Latest Retrain Accuracy"
          value={
            latestMetrics ? `${(latestMetrics.accuracy * 100).toFixed(1)}%` : 'Not retrained yet'
          }
          detail={
            prevMetrics && latestMetrics
              ? `Before: ${(prevMetrics.accuracy * 100).toFixed(1)}% · Macro-F1: ${(latestMetrics.macroF1 * 100).toFixed(1)}%`
              : 'Train in Model Lab to track before vs after delta'
          }
        />
      </div>

      {/* Filter Bar */}
      <div className="flex flex-wrap items-center gap-2">
        <span className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-600 mr-1">
          <Filter className="w-3.5 h-3.5" />
          <span>Queue Filter:</span>
        </span>
        {(
          [
            ['all', `All Flagged (${flaggedItems.length})`],
            [
              'low_confidence',
              `Low Confidence (${flaggedItems.filter((i) => i.isLowConf).length})`,
            ],
            ['llm_fallback', `LLM Fallback (${flaggedItems.filter((i) => i.isFallback).length})`],
            [
              'quality_warnings',
              `Quality Warnings (${flaggedItems.filter((i) => i.isQualityWarning).length})`,
            ],
            ['pending', `Pending Verification (${flaggedItems.filter((i) => i.isPending).length})`],
          ] as const
        ).map(([id, label]) => (
          <button
            key={id}
            type="button"
            onClick={() => setFilter(id)}
            className={`px-3 py-1.5 text-xs font-medium rounded-md border transition-colors ${
              filter === id
                ? 'bg-slate-900 text-white border-slate-900'
                : 'bg-white text-slate-700 border-slate-300 hover:bg-slate-50'
            }`}
          >
            {label}
          </button>
        ))}
      </div>

      {filteredItems.length === 0 ? (
        <EmptyState
          title="Review queue is clear"
          description="No evidence items currently match this review filter. New low-confidence predictions or flagged uploads will appear here automatically."
          action={
            <button
              type="button"
              onClick={() => setFilter('all')}
              className="px-4 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-md hover:bg-slate-50"
            >
              Show All Queue Items
            </button>
          }
        />
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          {/* Left: Queue List */}
          <aside className="lg:col-span-5 bg-white border border-slate-200 rounded-lg overflow-hidden">
            <div className="px-5 py-3.5 border-b border-slate-200">
              <h2 className="text-sm font-semibold text-slate-900">
                Queue Items ({filteredItems.length})
              </h2>
            </div>
            <ul className="divide-y divide-slate-200 max-h-[640px] overflow-y-auto">
              {filteredItems.map(({ ev, reasons }) => {
                const selected = activeEv?.id === ev.id;
                return (
                  <li key={ev.id}>
                    <button
                      type="button"
                      onClick={() => openItem(ev)}
                      className={`w-full text-left px-5 py-3.5 transition-colors ${
                        selected ? 'bg-blue-50/70' : 'hover:bg-slate-50'
                      }`}
                    >
                      <div className="flex items-start justify-between gap-2">
                        <p className="text-xs font-semibold text-slate-900 line-clamp-1">
                          {ev.title}
                          {ev.isDemo ? (
                            <span className="ml-1.5 font-mono text-[10px] text-slate-400">
                              [Demo]
                            </span>
                          ) : null}
                        </p>
                        <span className="font-mono text-[11px] text-slate-600 tabular-nums shrink-0">
                          {ev.aiConfidence}%
                        </span>
                      </div>
                      <div className="mt-1 flex items-center justify-between gap-2 text-[11px] text-slate-500">
                        <span className="truncate">
                          {ev.department} ·{' '}
                          {ev.documentClass ? EVIDENCE_CLASS_LABELS[ev.documentClass] : 'Unclassified'}
                        </span>
                        <EvidenceStatusLabel status={ev.status} />
                      </div>
                      <p className="mt-1.5 text-[11px] text-amber-800 line-clamp-2">
                        {reasons.join(' · ')}
                      </p>
                    </button>
                  </li>
                );
              })}
            </ul>
          </aside>

          {/* Right: Inline Reviewer Correction & Verification Workbench */}
          {activeEv ? (
            <section className="lg:col-span-7 bg-white border border-slate-200 rounded-lg p-6 space-y-5">
              <div className="border-b border-slate-200 pb-4 flex flex-wrap items-start justify-between gap-3">
                <div>
                  <h2 className="text-base font-semibold text-slate-900">{activeEv.title}</h2>
                  <p className="text-xs font-mono text-slate-500 mt-0.5">
                    {activeEv.fileName} · {activeEv.department} · Uploaded{' '}
                    {formatShortDate(activeEv.createdAt)}
                  </p>
                </div>
                <EvidenceStatusLabel status={activeEv.status} />
              </div>

              {/* Active Queue Reasons */}
              <div className="bg-amber-50/70 border border-amber-200 rounded-md p-3.5 text-xs text-amber-950 space-y-1">
                <p className="font-semibold flex items-center gap-1.5">
                  <ShieldAlert className="w-3.5 h-3.5 text-amber-700" />
                  <span>Why this artifact is in the Review Queue</span>
                </p>
                <ul className="list-disc pl-5 space-y-0.5">
                  {selectedEntry?.reasons.map((r) => (
                    <li key={r}>{r}</li>
                  ))}
                </ul>
              </div>

              {/* Quality Flag Quick Resolution */}
              {activeEv.qualityFlags &&
              (activeEv.qualityFlags.isDuplicate || activeEv.qualityFlags.isAnomaly) ? (
                <div className="border border-slate-200 rounded-md p-3.5 bg-slate-50 space-y-2 text-xs">
                  <p className="font-semibold text-slate-900 flex items-center gap-1.5">
                    <AlertTriangle className="w-3.5 h-3.5 text-amber-700" />
                    <span>Quality Check Actions</span>
                  </p>
                  <div className="flex flex-wrap gap-2">
                    {activeEv.qualityFlags.isDuplicate &&
                    (!activeEv.qualityFlags.duplicateResolution ||
                      activeEv.qualityFlags.duplicateResolution === 'unresolved') ? (
                      <>
                        <button
                          type="button"
                          onClick={() =>
                            updateEvidenceMetadata(
                              activeEv.id,
                              {
                                qualityFlags: {
                                  ...activeEv.qualityFlags!,
                                  duplicateResolution: 'not_duplicate',
                                },
                              },
                              `Marked "${activeEv.title}" as Not a duplicate from Review Queue`
                            )
                          }
                          className="px-2.5 py-1 text-xs font-medium bg-white border border-slate-300 rounded hover:bg-slate-100"
                        >
                          Not a duplicate
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            updateEvidenceMetadata(
                              activeEv.id,
                              {
                                qualityFlags: {
                                  ...activeEv.qualityFlags!,
                                  duplicateResolution: 'keep_both',
                                },
                              },
                              `Kept both files for "${activeEv.title}" from Review Queue`
                            )
                          }
                          className="px-2.5 py-1 text-xs font-medium bg-white border border-slate-300 rounded hover:bg-slate-100"
                        >
                          Keep both
                        </button>
                      </>
                    ) : null}
                    {activeEv.qualityFlags.isAnomaly && !activeEv.qualityFlags.anomalyAcknowledged ? (
                      <button
                        type="button"
                        onClick={() =>
                          updateEvidenceMetadata(
                            activeEv.id,
                            {
                              qualityFlags: {
                                ...activeEv.qualityFlags!,
                                anomalyAcknowledged: true,
                              },
                            },
                            `Acknowledged anomaly warning on "${activeEv.title}"`
                          )
                        }
                        className="px-2.5 py-1 text-xs font-medium bg-white border border-slate-300 rounded hover:bg-slate-100"
                      >
                        Acknowledge anomaly
                      </button>
                    ) : null}
                  </div>
                </div>
              ) : null}

              {/* Extracted Text / Summary Preview */}
              <div className="space-y-1">
                <p className="text-xs font-semibold text-slate-700">Evidence Summary &amp; Text Preview</p>
                <div className="p-3 bg-slate-50 border border-slate-200 rounded-md text-xs text-slate-700 leading-relaxed max-h-36 overflow-y-auto whitespace-pre-wrap">
                  {activeEv.extractedText || activeEv.summary}
                </div>
              </div>

              {/* Correction Form -> feeds TrainingSample */}
              <form onSubmit={handleSaveCorrection} className="space-y-4 border-t border-slate-200 pt-4">
                <div>
                  <label
                    htmlFor="rq-class"
                    className="block text-xs font-medium text-slate-700 mb-1"
                  >
                    Verified Document Class (Added to Scratch ML Training Set)
                  </label>
                  <select
                    id="rq-class"
                    value={effectiveClass}
                    onChange={(e) => {
                      if (selectedId !== activeEv.id) {
                        setSelectedId(activeEv.id);
                        setDraftCriteria(activeEv.criterionIds);
                        setDraftNote(activeEv.reviewNote || '');
                      }
                      setDraftClass(e.target.value as EvidenceDocumentClass);
                    }}
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md bg-white"
                  >
                    {EVIDENCE_DOCUMENT_CLASSES.map((cls) => (
                      <option key={cls} value={cls}>
                        {EVIDENCE_CLASS_LABELS[cls]}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <p className="block text-xs font-medium text-slate-700 mb-1.5">
                    Mapped NAAC Indicators ({effectiveCriteria.length} selected)
                  </p>
                  <div className="max-h-36 overflow-y-auto border border-slate-200 rounded-md divide-y divide-slate-100">
                    {activeCriteria.map((c) => {
                      const checked = effectiveCriteria.includes(c.id);
                      return (
                        <label
                          key={c.id}
                          className="flex items-center gap-2.5 px-3 py-2 text-xs hover:bg-slate-50 cursor-pointer"
                        >
                          <input
                            type="checkbox"
                            checked={checked}
                            onChange={() => toggleCriterion(c.id)}
                            className="rounded border-slate-300"
                          />
                          <span className="font-mono font-semibold text-slate-700">{c.code}</span>
                          <span className="text-slate-700 truncate">{c.title}</span>
                        </label>
                      );
                    })}
                  </div>
                </div>

                <div>
                  <label
                    htmlFor="rq-note"
                    className="block text-xs font-medium text-slate-700 mb-1"
                  >
                    IQAC Reviewer Note
                  </label>
                  <textarea
                    id="rq-note"
                    rows={2}
                    value={effectiveNote}
                    onChange={(e) => {
                      if (selectedId !== activeEv.id) {
                        setSelectedId(activeEv.id);
                        setDraftClass(activeEv.documentClass || 'event_report');
                        setDraftCriteria(activeEv.criterionIds);
                      }
                      setDraftNote(e.target.value);
                    }}
                    placeholder="Optional rationale for classification correction or verification..."
                    className="w-full px-3 py-2 text-xs border border-slate-300 rounded-md"
                  />
                </div>

                <div className="flex flex-wrap items-center gap-2.5 pt-1">
                  <button
                    type="submit"
                    disabled={saving}
                    className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium text-white bg-slate-900 rounded-md hover:bg-slate-800 disabled:opacity-50"
                  >
                    <Save className="w-3.5 h-3.5" />
                    <span>Save Correction &amp; Add to Training Set</span>
                  </button>

                  {can('approve_evidence') && activeEv.status !== 'verified' ? (
                    <button
                      type="button"
                      onClick={() =>
                        reviewEvidence(
                          activeEv.id,
                          'verified',
                          effectiveNote.trim() || 'Verified from IQAC Review Queue.'
                        )
                      }
                      className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium text-white bg-emerald-700 rounded-md hover:bg-emerald-800"
                    >
                      <CheckCircle2 className="w-3.5 h-3.5" />
                      <span>Verify Evidence</span>
                    </button>
                  ) : null}

                  {can('approve_evidence') && activeEv.status !== 'rejected' ? (
                    <button
                      type="button"
                      onClick={() =>
                        reviewEvidence(
                          activeEv.id,
                          'rejected',
                          effectiveNote.trim() || 'Returned for department revision.'
                        )
                      }
                      className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-red-700 bg-white border border-red-200 rounded-md hover:bg-red-50"
                    >
                      <ClipboardCheck className="w-3.5 h-3.5" />
                      <span>Return for Revision</span>
                    </button>
                  ) : null}
                </div>
              </form>
            </section>
          ) : null}
        </div>
      )}
    </div>
  );
}
