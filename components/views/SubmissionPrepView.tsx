'use client';

import React, { useMemo } from 'react';
import {
  CheckCircle2,
  XCircle,
  AlertTriangle,
  Lock,
  Unlock,
  Send,
  Download,
} from 'lucide-react';
import { useWorkspace } from '../WorkspaceContext';
import { computeOverallReadiness, formatFileSize } from '@/lib/accreditation';
import { INSTITUTION_NAME } from '@/lib/seed-data';
import {
  MetricTile,
  ProgressBar,
  SectionHeader,
  SubmissionStatusLabel,
  formatShortDate,
} from '../ui/Primitives';

const SIGN_OFF_ITEMS = [
  {
    id: 'board-attestation',
    label: 'Board of Trustees Assurance Resolution Signed',
    detail: 'Signed chair attestation confirming accuracy of institutional claims.',
  },
  {
    id: 'federal-compliance',
    label: 'Federal Compliance Filing Verified',
    detail: 'Credit-hour policy, Title IV cohort default rate, and student complaint logs verified.',
  },
  {
    id: 'catalog-archive',
    label: 'Official Academic Catalog Snapshot Archived',
    detail: 'Frozen PDF archive of current undergraduate and graduate catalogs attached.',
  },
  {
    id: 'provost-narrative-review',
    label: 'Provost Final Review of Assurance Arguments',
    detail: 'Executive editorial sign-off completed across Standards 1 through 5.',
  },
  {
    id: 'peer-portal-test',
    label: 'Accreditor Portal Export Schema Validated',
    detail: 'Evidence cross-reference links and manifest checksums verified error-free.',
  },
];

export function SubmissionPrepView() {
  const {
    criteria,
    evidence,
    generatedDocs,
    submission,
    can,
    cloudConnected,
    getAuthHeaders,
    notify,
    toggleSubmissionChecklist,
    toggleSubmissionDocument,
    updateSubmissionStatus,
  } = useWorkspace();

  const readiness = useMemo(
    () => computeOverallReadiness(criteria, evidence, generatedDocs, submission),
    [criteria, evidence, generatedDocs, submission]
  );

  const verifiedEvidence = useMemo(
    () => evidence.filter((e) => e.status === 'verified'),
    [evidence]
  );

  const blockersCount = readiness.auditChecks.filter(
    (c) => !c.passed && c.severity === 'blocker'
  ).length;

  const isLockedOrSubmitted =
    submission.status === 'locked' || submission.status === 'submitted';

  const handleExportDossier = async () => {
    let manifest: Record<string, unknown>;

    if (cloudConnected) {
      try {
        const headers = await getAuthHeaders();
        const res = await fetch(`/api/submissions/${encodeURIComponent(submission.id)}/export`, {
          headers,
        });
        if (!res.ok) {
          const err = await res.json().catch(() => ({}));
          notify('error', err.error || 'Failed to export server-verified dossier manifest.');
          return;
        }
        manifest = await res.json();
      } catch (error) {
        notify('error', error instanceof Error ? error.message : 'Failed to export dossier.');
        return;
      }
    } else {
      manifest = {
        serverVerified: false,
        institution: INSTITUTION_NAME,
        cycleName: submission.cycleName,
        accreditingBody: submission.accreditingBody,
        targetDate: submission.targetDate,
        status: submission.status,
        exportedAt: new Date().toISOString(),
        readinessScore: readiness.readinessScore,
        overallCompletenessPct: readiness.overallCompletenessPct,
        auditChecks: readiness.auditChecks,
        signOffChecklist: SIGN_OFF_ITEMS.map((item) => ({
          ...item,
          completed: submission.checklistCompleted.includes(item.id),
        })),
        includedEvidence: verifiedEvidence
          .filter((e) => submission.includedDocumentIds.includes(e.id))
          .map((e) => ({
            id: e.id,
            title: e.title,
            fileName: e.fileName,
            version: e.version,
            department: e.department,
            criterionIds: e.criterionIds,
            reviewedBy: e.reviewedBy,
          })),
        includedNarratives: generatedDocs.map((d) => ({
          id: d.id,
          title: d.title,
          standardId: d.standardId,
          status: d.status,
        })),
      };
    }

    const blob = new Blob([JSON.stringify(manifest, null, 2)], {
      type: 'application/json;charset=utf-8',
    });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `accredora-submission-dossier-${submission.id}.json`;
    link.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="space-y-8">
      <SectionHeader
        title="Submission Preparation & Filing Dossier"
        description={`${submission.cycleName} · ${submission.accreditingBody} · Filing Target ${formatShortDate(submission.targetDate)}`}
        action={
          <button
            type="button"
            onClick={handleExportDossier}
            className="inline-flex items-center gap-2 px-4 py-2 text-sm font-medium text-slate-900 bg-white border border-slate-300 rounded-md hover:bg-slate-100 whitespace-nowrap"
          >
            <Download className="w-4 h-4" />
            <span>Export Dossier Manifest</span>
          </button>
        }
      />

      {/* Dossier Status & Readiness Strip */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 border border-slate-200 rounded-lg overflow-hidden divide-y sm:divide-y-0 sm:divide-x divide-slate-200 bg-white">
        <MetricTile
          label="Dossier Readiness"
          value={`${readiness.readinessScore}%`}
          detail="Combined evidence, narrative, and checklist score"
          accent={readiness.readinessScore >= 80 ? 'emerald' : 'amber'}
        />
        <MetricTile
          label="Bundled Verified Files"
          value={submission.includedDocumentIds.length}
          detail={`Out of ${verifiedEvidence.length} verified repository files`}
        />
        <MetricTile
          label="Sign-Off Checklist"
          value={`${submission.checklistCompleted.length}/${SIGN_OFF_ITEMS.length}`}
          detail="Institutional governance attestations completed"
        />
        <MetricTile
          label="Blocking Audit Issues"
          value={blockersCount}
          detail={
            blockersCount === 0
              ? 'Clear for administrative lock & filing'
              : 'Resolve blockers before final filing'
          }
          accent={blockersCount > 0 ? 'red' : 'emerald'}
        />
      </div>

      {/* Governance Filing Lifecycle Bar */}
      <section className="bg-white border border-slate-200 rounded-lg p-6 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div className="space-y-1.5">
          <div className="text-xs text-slate-500">Current Dossier Filing State</div>
          <SubmissionStatusLabel status={submission.status} />
          <div className="w-64 pt-1">
            <ProgressBar
              value={readiness.readinessScore}
              tone={readiness.readinessScore >= 80 ? 'emerald' : 'amber'}
            />
          </div>
        </div>

        {can('lock_submission') ? (
          <div className="flex flex-wrap items-center gap-2.5">
            {submission.status === 'locked' ? (
              <button
                type="button"
                onClick={() => updateSubmissionStatus('in_review', readiness.readinessScore)}
                className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-md hover:bg-slate-100 whitespace-nowrap"
              >
                <Unlock className="w-3.5 h-3.5" />
                <span>Unlock for Edits</span>
              </button>
            ) : submission.status !== 'submitted' ? (
              <button
                type="button"
                onClick={() => updateSubmissionStatus('locked', readiness.readinessScore)}
                className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium text-slate-900 bg-white border border-slate-300 rounded-md hover:bg-slate-100 whitespace-nowrap"
              >
                <Lock className="w-3.5 h-3.5" />
                <span>Lock Dossier Freeze</span>
              </button>
            ) : null}

            {submission.status !== 'submitted' ? (
              <button
                type="button"
                onClick={() => updateSubmissionStatus('submitted', readiness.readinessScore)}
                className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium text-white bg-slate-900 rounded-md hover:bg-slate-800 whitespace-nowrap"
              >
                <Send className="w-3.5 h-3.5" />
                <span>Mark Submitted to Accreditor</span>
              </button>
            ) : null}
          </div>
        ) : (
          <p className="text-xs text-slate-500">
            Only Accreditation Administrators can lock or submit the final filing dossier.
          </p>
        )}
      </section>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Left: Automated Compliance Audit Checks */}
        <section className="lg:col-span-6 bg-white border border-slate-200 rounded-lg p-6">
          <h2 className="text-base font-semibold text-slate-900">
            Automated Pre-Submission Audit
          </h2>
          <p className="text-xs text-slate-500 mt-0.5 mb-4">
            Live validation rules evaluated against repository evidence and narrative drafts
          </p>
          <ul className="divide-y divide-slate-200">
            {readiness.auditChecks.map((check) => (
              <li key={check.id} className="py-3.5 first:pt-1 last:pb-0 flex items-start gap-3">
                {check.passed ? (
                  <CheckCircle2 className="w-4 h-4 text-emerald-700 shrink-0 mt-0.5" />
                ) : check.severity === 'blocker' ? (
                  <XCircle className="w-4 h-4 text-red-700 shrink-0 mt-0.5" />
                ) : (
                  <AlertTriangle className="w-4 h-4 text-amber-700 shrink-0 mt-0.5" />
                )}
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-x-2 text-sm">
                    <span className="font-medium text-slate-900">{check.label}</span>
                    <span className="text-xs text-slate-400" aria-hidden="true">
                      ·
                    </span>
                    <span
                      className={`text-xs font-medium ${
                        check.passed
                          ? 'text-emerald-700'
                          : check.severity === 'blocker'
                          ? 'text-red-700'
                          : 'text-amber-700'
                      }`}
                    >
                      {check.passed ? 'Passed' : check.severity === 'blocker' ? 'Blocker' : 'Warning'}
                    </span>
                  </div>
                  <p className="mt-0.5 text-xs text-slate-600 leading-relaxed">{check.detail}</p>
                </div>
              </li>
            ))}
          </ul>
        </section>

        {/* Right: Governance Sign-Off Checklist */}
        <section className="lg:col-span-6 bg-white border border-slate-200 rounded-lg p-6">
          <h2 className="text-base font-semibold text-slate-900">
            Institutional Governance Sign-Off Checklist
          </h2>
          <p className="text-xs text-slate-500 mt-0.5 mb-4">
            Attestations recorded in the immutable audit log upon completion
          </p>
          <ul className="divide-y divide-slate-200">
            {SIGN_OFF_ITEMS.map((item) => {
              const checked = submission.checklistCompleted.includes(item.id);
              const disabled = !can('lock_submission') || submission.status === 'submitted';
              return (
                <li key={item.id} className="py-3.5 first:pt-1 last:pb-0">
                  <label
                    className={`flex items-start gap-3 ${
                      disabled ? 'cursor-not-allowed opacity-80' : 'cursor-pointer'
                    }`}
                  >
                    <input
                      type="checkbox"
                      checked={checked}
                      disabled={disabled}
                      onChange={() => toggleSubmissionChecklist(item.id)}
                      className="mt-1 rounded border-slate-300 text-slate-900 focus:ring-blue-600"
                    />
                    <span className="min-w-0">
                      <span
                        className={`block text-sm font-medium ${
                          checked ? 'text-slate-500 line-through' : 'text-slate-900'
                        }`}
                      >
                        {item.label}
                      </span>
                      <span className="block text-xs text-slate-500 mt-0.5">{item.detail}</span>
                    </span>
                  </label>
                </li>
              );
            })}
          </ul>
        </section>
      </div>

      {/* Bundled Evidence Package Manifest */}
      <section className="bg-white border border-slate-200 rounded-lg overflow-hidden">
        <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between gap-4">
          <div>
            <h2 className="text-base font-semibold text-slate-900">
              Verified Evidence Dossier Manifest
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Select which verified repository artifacts are exported in the official accreditor filing
            </p>
          </div>
          <span className="font-mono text-xs text-slate-600 tabular-nums">
            {submission.includedDocumentIds.length} included
          </span>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50 text-xs font-medium text-slate-500">
                <th className="py-2.5 px-6 w-12">Include</th>
                <th className="py-2.5 px-4">Verified Artifact</th>
                <th className="py-2.5 px-4">Department</th>
                <th className="py-2.5 px-4 text-right">Size</th>
                <th className="py-2.5 px-6">Verified By</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200 text-sm">
              {verifiedEvidence.map((item) => {
                const included = submission.includedDocumentIds.includes(item.id);
                const disabled = !can('lock_submission') || isLockedOrSubmitted;
                return (
                  <tr key={item.id} className="hover:bg-slate-50/80 transition-colors">
                    <td className="py-3 px-6">
                      <input
                        type="checkbox"
                        aria-label={`Include "${item.title}" in submission dossier`}
                        checked={included}
                        disabled={disabled}
                        onChange={() => toggleSubmissionDocument(item.id)}
                        className="rounded border-slate-300 text-slate-900 focus:ring-blue-600"
                      />
                    </td>
                    <td className="py-3 px-4">
                      <p className="font-medium text-slate-900">{item.title}</p>
                      <p className="text-xs font-mono text-slate-500">
                        {item.fileName} · {item.version}
                      </p>
                    </td>
                    <td className="py-3 px-4 text-xs text-slate-600 whitespace-nowrap">
                      {item.department}
                    </td>
                    <td className="py-3 px-4 text-right font-mono text-xs text-slate-600 tabular-nums whitespace-nowrap">
                      {formatFileSize(item.fileSizeBytes)}
                    </td>
                    <td className="py-3 px-6 text-xs text-slate-700 whitespace-nowrap">
                      {item.reviewedBy || 'Accreditation Office'}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}
