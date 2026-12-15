'use client';

import React, { useMemo, useState } from 'react';
import {
  CheckCircle2,
  XCircle,
  AlertTriangle,
  Lock,
  Unlock,
  Send,
  Download,
  PackageCheck,
  Loader2,
  FolderArchive,
  Save,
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
    id: 'iqac-framework-check',
    label: 'Applicable NAAC Framework Criteria Loaded & Verified',
    detail:
      'Placeholder criteria replaced or verified against Don Bosco College’s applicable NAAC manual.',
  },
  {
    id: 'criterion-folders-verified',
    label: 'Criterion-Wise Supporting Folders Reviewed by IQAC',
    detail:
      'All verified department reports, attendance sheets, and geotagged photos checked for legibility.',
  },
  {
    id: 'principal-attestation',
    label: 'Principal & Management Sign-Off on Institutional Data',
    detail:
      'Dr. Suresh Kumar (Principal) and Fr. Thomas Mathew (Manager) reviewed compiled dossiers.',
  },
  {
    id: 'duplicate-anomaly-audit',
    label: 'Duplicate Files & Date Anomalies Cleared',
    detail:
      'All flagged duplicates and EXIF/date discrepancies resolved prior to ZIP packaging.',
  },
  {
    id: 'iiqa-ssr-crosswalk',
    label: 'Manual Upload Readiness Checked for Official NAAC Portal',
    detail:
      'Generated ZIP, PDF index, and Excel checklist verified for external upload by IQAC staff.',
  },
];

function previewFilenamePattern(pattern: string): string {
  const safe = (s: string) => s.replace(/[^a-zA-Z0-9]+/g, '_').replace(/^_|_$/g, '');
  const raw = (pattern || '{criterion}_{type}_{date}_{title}')
    .replace(/\{criterion\}/gi, 'C3_4')
    .replace(/\{standard\}/gi, 'C3')
    .replace(/\{type\}/gi, 'activity_report')
    .replace(/\{date\}/gi, '2026-02-14')
    .replace(/\{dept\}/gi, 'NSS')
    .replace(/\{title\}/gi, 'NSS_Clean_Campus_Drive')
    .replace(/\{version\}/gi, 'v1');
  return `${safe(raw).slice(0, 80)}.pdf`;
}

export function SubmissionPrepView() {
  const {
    criteria,
    evidence,
    generatedDocs,
    submission,
    institutionConfig,
    can,
    toggleSubmissionChecklist,
    toggleSubmissionDocument,
    updateSubmissionStatus,
    updateInstitutionConfig,
    recordAuditEvent,
    notify,
  } = useWorkspace();

  const [scopeType, setScopeType] = useState<'all' | 'standard' | 'criterion'>('all');
  const [scopeValue, setScopeValue] = useState<string>('ALL');
  const [patternDraft, setPatternDraft] = useState<string>(
    institutionConfig.filenamePattern || '{criterion}_{type}_{date}_{title}'
  );
  const [buildingZip, setBuildingZip] = useState(false);
  const [zipError, setZipError] = useState<string | null>(null);
  const [lastPackageReport, setLastPackageReport] = useState<{
    fileName: string;
    includedCount: number;
    excludedDuplicateCount: number;
    pendingExcludedCount: number;
    missingIndicatorsCount: number;
  } | null>(null);

  const readiness = useMemo(
    () => computeOverallReadiness(criteria, evidence, generatedDocs, submission),
    [criteria, evidence, generatedDocs, submission]
  );

  const activeCriteria = useMemo(
    () => criteria.filter((c) => c.status === 'active'),
    [criteria]
  );

  const standards = useMemo(() => {
    const map = new Map<string, string>();
    for (const c of activeCriteria) {
      map.set(c.standardId, c.standardTitle);
    }
    return Array.from(map.entries()).sort(([a], [b]) => a.localeCompare(b));
  }, [activeCriteria]);

  const verifiedEvidence = useMemo(
    () => evidence.filter((e) => e.status === 'verified'),
    [evidence]
  );

  // Live quality & pre-submission audit counters
  const unresolvedDuplicates = useMemo(
    () =>
      evidence.filter(
        (e) =>
          e.status !== 'archived' &&
          e.qualityFlags?.isDuplicate &&
          (!e.qualityFlags.duplicateResolution ||
            e.qualityFlags.duplicateResolution === 'unresolved' ||
            e.qualityFlags.duplicateResolution === 'confirmed_duplicate')
      ),
    [evidence]
  );

  // The checks themselves (duplicates, anomalies, review queue, ...) are defined once, in
  // computeSubmissionReadiness; failing checks are listed first.
  const combinedAuditChecks = useMemo(
    () => [...readiness.auditChecks].sort((x, y) => Number(x.passed) - Number(y.passed)),
    [readiness.auditChecks]
  );

  const blockersCount = combinedAuditChecks.filter(
    (c) => !c.passed && c.severity === 'blocker'
  ).length;

  const isLockedOrSubmitted =
    submission.status === 'locked' || submission.status === 'submitted';

  const handleSaveFilenamePattern = async () => {
    const clean = patternDraft.trim() || '{criterion}_{type}_{date}_{title}';
    await updateInstitutionConfig(
      { filenamePattern: clean },
      `Updated NAAC ZIP filename pattern to "${clean}"`
    );
  };

  const handleBuildZipPackage = async () => {
    setZipError(null);
    setBuildingZip(true);
    try {
      const res = await fetch('/api/submission/package', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          scopeType,
          scopeValue: scopeType === 'all' ? 'ALL' : scopeValue,
          filenamePattern: patternDraft.trim() || institutionConfig.filenamePattern,
          criteria,
          evidence,
          submission,
          generatedDocs,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setZipError(data.error || 'Failed to build NAAC submission ZIP package.');
        return;
      }

      // Decode and trigger real .zip download
      const binary = atob(data.zipBase64);
      const bytes = new Uint8Array(binary.length);
      for (let i = 0; i < binary.length; i++) {
        bytes[i] = binary.charCodeAt(i);
      }
      const blob = new Blob([bytes], { type: 'application/zip' });
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      link.download = data.fileName;
      link.click();
      URL.revokeObjectURL(url);

      setLastPackageReport({
        fileName: data.fileName,
        includedCount: data.includedCount,
        excludedDuplicateCount: data.excludedDuplicateCount,
        pendingExcludedCount: data.pendingExcludedCount,
        missingIndicatorsCount: data.missingIndicatorsCount,
      });

      notify(
        'success',
        `Downloaded ${data.fileName} (${data.includedCount} verified files, PDF index & Excel checklist).`
      );
      await recordAuditEvent(
        'SUBMISSION_PACKAGE_GENERATED',
        'submission',
        submission.id,
        `Built NAAC ZIP "${data.fileName}" (${data.includedCount} verified, ${data.excludedDuplicateCount} duplicates excluded)`
      );
    } catch (err) {
      setZipError(
        err instanceof Error ? err.message : 'Unable to generate NAAC ZIP submission package.'
      );
    } finally {
      setBuildingZip(false);
    }
  };

  const handleExportDossier = () => {
    const manifest = {
      institution: INSTITUTION_NAME,
      disclaimer:
        'ACCREDORA prepares and organises institutional evidence only. It never certifies evidence or submits it to NAAC.',
      cycleName: submission.cycleName,
      accreditingBody: submission.accreditingBody,
      targetDate: submission.targetDate,
      status: submission.status,
      exportedAt: new Date().toISOString(),
      readinessScore: readiness.readinessScore,
      overallCompletenessPct: readiness.overallCompletenessPct,
      auditChecks: combinedAuditChecks,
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
          isDemo: Boolean(e.isDemo),
        })),
      includedNarratives: generatedDocs.map((d) => ({
        id: d.id,
        title: d.title,
        standardId: d.standardId,
        status: d.status,
      })),
    };

    const blob = new Blob([JSON.stringify(manifest, null, 2)], {
      type: 'application/json;charset=utf-8',
    });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `dbc-mampetta-naac-manifest-${submission.id}.json`;
    link.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="space-y-8">
      <SectionHeader
        title="NAAC Submission"
        description={`Final checks before filing with ${submission.accreditingBody}, and the ZIP package of all evidence. Target date: ${formatShortDate(submission.targetDate)}.`}
        action={
          <button
            type="button"
            onClick={handleExportDossier}
            className="inline-flex items-center gap-2 px-4 py-2 text-sm font-medium text-slate-900 bg-white border border-slate-300 rounded-md shadow-xs hover:bg-slate-50 hover:border-slate-400 transition-colors whitespace-nowrap"
          >
            <Download className="w-4 h-4" />
            <span>Download file list (JSON)</span>
          </button>
        }
      />

      {/* Mandatory Scope & Governance Notice */}
      <div className="bg-brand-50/80 border border-brand-200 rounded-lg px-5 py-3.5 text-xs text-slate-800 leading-relaxed">
        <strong className="font-semibold text-slate-900">Note:</strong> ACCREDORA only prepares the package. It does not submit anything to NAAC; the IQAC uploads the final files on the official NAAC portal.
      </div>

      {/* Dossier Status & Readiness Strip */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
        <MetricTile
          label="Overall readiness"
          value={`${readiness.readinessScore}%`}
          detail="Evidence, written sections and checklist together"
          accent={readiness.readinessScore >= 80 ? 'emerald' : 'amber'}
        />
        <MetricTile
          label="Verified files"
          value={verifiedEvidence.length}
          detail={`${unresolvedDuplicates.length} duplicate(s) will be left out of the ZIP`}
        />
        <MetricTile
          label="Checklist done"
          value={`${submission.checklistCompleted.length}/${SIGN_OFF_ITEMS.length}`}
          detail="Sign-off items ticked by the IQAC"
        />
        <MetricTile
          label="Blockers"
          value={blockersCount}
          detail={
            blockersCount === 0
              ? 'Nothing stops the final package'
              : 'Fix these before filing (see below)'
          }
          accent={blockersCount > 0 ? 'red' : 'emerald'}
        />
      </div>

      {/* Phase 9: NAAC ZIP + PDF Index + Excel Checklist Builder */}
      <section className="card p-6 space-y-5">
        <div className="flex flex-col lg:flex-row lg:items-start justify-between gap-4 border-b border-slate-200 pb-4">
          <div>
            <h2 className="text-base font-semibold text-slate-900 flex items-center gap-2">
              <FolderArchive className="w-4 h-4 text-slate-700" />
              <span>Download the NAAC package</span>
            </h2>
            <p className="text-xs text-slate-500 mt-1">
              One ZIP with a folder per criterion, a PDF index and an Excel checklist. Only verified files are included, and duplicates are left out.
            </p>
          </div>
          <button
            type="button"
            onClick={handleBuildZipPackage}
            disabled={buildingZip}
            className="inline-flex items-center justify-center gap-2 px-4 py-2.5 text-sm font-medium btn-primary rounded-md disabled:opacity-50 whitespace-nowrap shrink-0"
          >
            {buildingZip ? (
              <Loader2 className="w-4 h-4 animate-spin" />
            ) : (
              <PackageCheck className="w-4 h-4" />
            )}
            <span>{buildingZip ? 'Building ZIP Package...' : 'Build & Download Submission ZIP'}</span>
          </button>
        </div>

        {zipError ? (
          <div
            role="alert"
            className="bg-red-50 border border-red-200 rounded-md p-3.5 text-xs text-red-900 flex items-start gap-2"
          >
            <AlertTriangle className="w-4 h-4 text-red-700 shrink-0 mt-0.5" />
            <span>{zipError}</span>
          </div>
        ) : null}

        <details className="group/opts">
          <summary className="text-xs font-medium text-slate-600 hover:text-slate-900 cursor-pointer select-none">
            Package options (which criteria, file names)
          </summary>
        <div className="mt-3 grid grid-cols-1 lg:grid-cols-12 gap-4 items-end">
          {/* Scope Selector */}
          <div className="lg:col-span-3">
            <label htmlFor="pkg-scope-type" className="block text-xs font-medium text-slate-700 mb-1">
              Criteria to include
            </label>
            <select
              id="pkg-scope-type"
              value={scopeType}
              onChange={(e) => {
                const next = e.target.value as 'all' | 'standard' | 'criterion';
                setScopeType(next);
                if (next === 'standard') setScopeValue(standards[0]?.[0] || 'C1');
                else if (next === 'criterion') setScopeValue(activeCriteria[0]?.id || '');
                else setScopeValue('ALL');
              }}
              className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md bg-white"
            >
              <option value="all">All NAAC Criteria (C1–C7)</option>
              <option value="standard">Single NAAC Criterion (C1–C7)</option>
              <option value="criterion">Single Indicator</option>
            </select>
          </div>

          {scopeType !== 'all' ? (
            <div className="lg:col-span-4">
              <label htmlFor="pkg-scope-value" className="block text-xs font-medium text-slate-700 mb-1">
                {scopeType === 'standard' ? 'Select NAAC Criterion' : 'Select Indicator'}
              </label>
              <select
                id="pkg-scope-value"
                value={scopeValue}
                onChange={(e) => setScopeValue(e.target.value)}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md bg-white"
              >
                {scopeType === 'standard'
                  ? standards.map(([id, title]) => (
                      <option key={id} value={id}>
                        {id} — {title}
                      </option>
                    ))
                  : activeCriteria.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.code} — {c.title}
                      </option>
                    ))}
              </select>
            </div>
          ) : null}

          {/* Admin Filename Pattern */}
          <div className={scopeType === 'all' ? 'lg:col-span-9' : 'lg:col-span-5'}>
            <div className="flex items-center justify-between gap-2 mb-1">
              <label htmlFor="pkg-filename-pattern" className="block text-xs font-medium text-slate-700">
                File names inside the ZIP (you can use {'{criterion}'}, {'{type}'}, {'{date}'}, {'{dept}'}, {'{title}'})
              </label>
              {can('lock_submission') ? (
                <button
                  type="button"
                  onClick={handleSaveFilenamePattern}
                  className="inline-flex items-center gap-1 text-[11px] font-medium text-brand-700 hover:text-brand-900"
                >
                  <Save className="w-3 h-3" />
                  <span>Save Default</span>
                </button>
              ) : null}
            </div>
            <input
              id="pkg-filename-pattern"
              type="text"
              value={patternDraft}
              readOnly={!can('lock_submission')}
              onChange={(e) => setPatternDraft(e.target.value)}
              className="w-full px-3 py-2 text-xs font-mono border border-slate-300 rounded-md bg-white"
            />
            <p className="mt-1 text-[11px] text-slate-500 font-mono truncate">
              Preview: C3/C3_4/{previewFilenamePattern(patternDraft)}
            </p>
          </div>
        </div>
        </details>

        {lastPackageReport ? (
          <div className="bg-emerald-50/70 border border-emerald-200 rounded-md px-4 py-3 text-xs text-emerald-950 flex flex-wrap items-center justify-between gap-2">
            <span>
              Last generated: <strong className="font-mono">{lastPackageReport.fileName}</strong>
            </span>
            <span className="font-mono tabular-nums">
              {lastPackageReport.includedCount} verified packaged ·{' '}
              {lastPackageReport.excludedDuplicateCount} duplicates excluded ·{' '}
              {lastPackageReport.pendingExcludedCount} pending skipped ·{' '}
              {lastPackageReport.missingIndicatorsCount} indicators still below target
            </span>
          </div>
        ) : null}
      </section>

      {/* Governance Filing Lifecycle Bar */}
      <section className="card p-6 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div className="space-y-1.5">
          <div className="text-xs text-slate-500">Package status</div>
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
                className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-md shadow-xs hover:bg-slate-50 hover:border-slate-400 transition-colors whitespace-nowrap"
              >
                <Unlock className="w-3.5 h-3.5" />
                <span>Unlock for Edits</span>
              </button>
            ) : submission.status !== 'submitted' ? (
              <button
                type="button"
                onClick={() => updateSubmissionStatus('locked', readiness.readinessScore)}
                className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium text-slate-900 bg-white border border-slate-300 rounded-md shadow-xs hover:bg-slate-50 hover:border-slate-400 transition-colors whitespace-nowrap"
              >
                <Lock className="w-3.5 h-3.5" />
                <span>Lock Dossier Freeze</span>
              </button>
            ) : null}

            {submission.status !== 'submitted' ? (
              <button
                type="button"
                onClick={() => updateSubmissionStatus('submitted', readiness.readinessScore)}
                className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium btn-primary rounded-md whitespace-nowrap"
              >
                <Send className="w-3.5 h-3.5" />
                <span>Mark Prepared for NAAC Portal</span>
              </button>
            ) : null}
          </div>
        ) : (
          <p className="text-xs text-slate-500">
            Only IQAC Administrators can lock or mark the institutional evidence dossier as prepared.
          </p>
        )}
      </section>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Left: Automated Compliance Audit Checks */}
        <section className="lg:col-span-6 card p-6">
          <h2 className="text-base font-semibold text-slate-900">
            Problems to fix first
          </h2>
          <p className="text-xs text-slate-500 mt-0.5 mb-4">
            Automatic checks for missing evidence, files waiting for review, duplicates and odd dates. Blockers must be fixed before filing.
          </p>
          <ul className="divide-y divide-slate-200">
            {combinedAuditChecks.filter((c) => !c.passed).length === 0 ? (
              <li className="py-3.5 first:pt-1 text-sm text-emerald-700">Every check passed.</li>
            ) : null}
            {combinedAuditChecks.filter((c) => !c.passed).map((check) => (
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
          {combinedAuditChecks.some((c) => c.passed) ? (
            <details className="mt-4 pt-3 border-t border-slate-200">
              <summary className="text-xs font-medium text-emerald-700 cursor-pointer select-none">
                {combinedAuditChecks.filter((c) => c.passed).length} checks passed
              </summary>
              <ul className="mt-2 space-y-2">
                {combinedAuditChecks
                  .filter((c) => c.passed)
                  .map((check) => (
                    <li key={check.id} className="flex items-start gap-2 text-xs">
                      <CheckCircle2 className="w-3.5 h-3.5 text-emerald-700 shrink-0 mt-0.5" />
                      <span>
                        <span className="font-medium text-slate-900">{check.label}</span>
                        <span className="text-slate-500"> · {check.detail}</span>
                      </span>
                    </li>
                  ))}
              </ul>
            </details>
          ) : null}
        </section>

        {/* Right: Governance Sign-Off Checklist */}
        <section className="lg:col-span-6 card p-6">
          <h2 className="text-base font-semibold text-slate-900">
            Sign-off checklist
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
                      className="mt-1 rounded border-slate-300 accent-emerald-600 focus:ring-brand-600"
                    />
                    <span className="min-w-0">
                      <span
                        className={`block text-sm font-medium ${
                          checked ? 'text-emerald-800' : 'text-slate-900'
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
      <section className="card overflow-hidden">
        <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between gap-4">
          <div>
            <h2 className="text-base font-semibold text-slate-900">
              Files in the package
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Verified files that go into the ZIP. Untick a file to leave it out; duplicates are left out automatically.
            </p>
          </div>
          <span className="font-mono text-xs text-slate-600 tabular-nums">
            {submission.includedDocumentIds.length} included
          </span>
        </div>

        <details className="group/manifest">
          <summary className="px-6 py-3 text-xs font-medium text-brand-700 hover:text-brand-900 cursor-pointer select-none">
            Show the {verifiedEvidence.length} verified files
          </summary>
        <div className="overflow-x-auto border-t border-slate-200">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50 text-xs font-medium text-slate-500">
                <th className="py-2.5 px-6 w-12">Include</th>
                <th className="py-2.5 px-4">File</th>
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
                        className="rounded border-slate-300 text-slate-900 focus:ring-brand-600"
                      />
                    </td>
                    <td className="py-3 px-4">
                      <p className="font-medium text-slate-900">
                        {item.title}
                        {item.isDemo ? (
                          <span className="ml-2 font-mono text-[11px] text-slate-500">[Demo]</span>
                        ) : null}
                      </p>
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
                      {item.reviewedBy || 'IQAC Office'}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
        </details>
      </section>
    </div>
  );
}
