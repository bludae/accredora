'use client';

import React, { useMemo } from 'react';
import { ArrowRight, CheckCircle2, FileText } from 'lucide-react';
import { useWorkspace } from '../WorkspaceContext';
import { computeCriterionCompleteness } from '@/lib/accreditation';
import {
  ComplianceStateLabel,
  EmptyState,
  EvidenceStatusLabel,
  MetricTile,
  ProgressBar,
  SectionHeader,
  formatShortDate,
} from '../ui/Primitives';

type CriterionProgress = ReturnType<typeof computeCriterionCompleteness>;

/** Criteria that still need files come first, soonest due date first. */
function sortByWorkLeft(items: CriterionProgress[]): CriterionProgress[] {
  return [...items].sort((a, b) => {
    const aDone = a.missingCount === 0 ? 1 : 0;
    const bDone = b.missingCount === 0 ? 1 : 0;
    if (aDone !== bDone) return aDone - bDone;
    return (a.criterion.dueDate || '').localeCompare(b.criterion.dueDate || '');
  });
}

export function StaffDashboardView() {
  const { currentUser, activeRole, criteria, evidence, setActiveSection, can } = useWorkspace();

  const assignedCriteria = useMemo(() => {
    const active = criteria.filter((c) => c.status === 'active');
    if (activeRole === 'staff') {
      const mine = active.filter(
        (c) =>
          c.assigneeId === currentUser.uid ||
          c.department.toLowerCase() === currentUser.department.toLowerCase()
      );
      return sortByWorkLeft(
        (mine.length > 0 ? mine : active).map((c) => computeCriterionCompleteness(c, evidence))
      );
    }
    return sortByWorkLeft(active.map((c) => computeCriterionCompleteness(c, evidence)));
  }, [activeRole, criteria, currentUser.department, currentUser.uid, evidence]);

  const myUploads = useMemo(() => {
    if (activeRole === 'staff') {
      const own = evidence.filter(
        (e) =>
          e.uploadedBy === currentUser.uid ||
          e.department.toLowerCase() === currentUser.department.toLowerCase()
      );
      return own.length > 0 ? own : evidence.slice(0, 6);
    }
    return evidence.slice(0, 6);
  }, [activeRole, currentUser.department, currentUser.uid, evidence]);

  const missingSlots = assignedCriteria.reduce((acc, item) => acc + item.missingCount, 0);
  const revisionNeeded = myUploads.filter((e) => e.status === 'rejected').length;
  const verifiedMine = myUploads.filter((e) => e.status === 'verified').length;

  return (
    <div className="space-y-8">
      <SectionHeader
        title="Dashboard"
        description={`The NAAC evidence assigned to ${currentUser.displayName} (${currentUser.department}) and what is still missing.`}
      />

      {/* 4-Column Departmental Metrics */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
        <MetricTile
          label="My criteria"
          value={assignedCriteria.length}
          detail="NAAC indicators assigned to you or your department"
        />
        <MetricTile
          label="Records still needed"
          value={missingSlots}
          detail="Verified files still needed to complete them"
          accent={missingSlots > 0 ? 'amber' : 'emerald'}
        />
        <MetricTile
          label="Verified files"
          value={verifiedMine}
          detail={`Out of ${myUploads.length} files from your department`}
          accent="emerald"
        />
        <MetricTile
          label="Returned to you"
          value={revisionNeeded}
          detail={
            revisionNeeded > 0
              ? 'Read the reviewer note and upload a corrected file'
              : 'Nothing to fix right now'
          }
          accent={revisionNeeded > 0 ? 'red' : 'default'}
        />
      </div>

      {/* Assigned Criteria Action Queue */}
      <section className="card">
        <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between gap-4">
          <div>
            <h2 className="text-base font-semibold text-slate-900">
              What you still need to upload
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Unfinished criteria are listed first, with their due dates
            </p>
          </div>
          <button
            type="button"
            onClick={() => setActiveSection('completeness')}
            className="text-xs font-medium text-brand-700 hover:text-brand-900 whitespace-nowrap"
          >
            See all gaps
          </button>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50 text-xs font-medium text-slate-500">
                <th className="py-2.5 px-6">Criterion</th>
                <th className="py-2.5 px-4">Target Due</th>
                <th className="py-2.5 px-4">Progress</th>
                <th className="py-2.5 px-4">Status</th>
                <th className="py-2.5 px-6 text-right">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200 text-sm">
              {assignedCriteria.map((item) => (
                <tr key={item.criterion.id} className="hover:bg-slate-50/80 transition-colors">
                  <td className="py-3.5 px-6 max-w-md">
                    <div className="flex items-center gap-2">
                      <span className="font-mono text-xs font-semibold text-slate-900">
                        {item.criterion.code}
                      </span>
                      <span className="font-medium text-slate-900 truncate">
                        {item.criterion.title}
                      </span>
                    </div>
                    <p className="text-xs text-slate-500 mt-0.5 truncate">
                      {item.criterion.standardTitle} · {item.criterion.department}
                    </p>
                  </td>
                  <td className="py-3.5 px-4 font-mono text-xs text-slate-600 whitespace-nowrap tabular-nums">
                    {formatShortDate(item.criterion.dueDate)}
                  </td>
                  <td className="py-3.5 px-4 w-44">
                    <div className="flex items-center justify-between text-xs font-mono tabular-nums text-slate-600 mb-1">
                      <span>
                        {item.verifiedCount}/{item.criterion.requiredCount} verified
                      </span>
                      <span>{item.percentage}%</span>
                    </div>
                    <ProgressBar
                      value={item.percentage}
                      tone={
                        item.complianceState === 'compliant'
                          ? 'emerald'
                          : item.complianceState === 'in_progress'
                          ? 'amber'
                          : 'red'
                      }
                    />
                  </td>
                  <td className="py-3.5 px-4 whitespace-nowrap">
                    <ComplianceStateLabel state={item.complianceState} />
                  </td>
                  <td className="py-3.5 px-6 text-right whitespace-nowrap">
                    {item.missingCount === 0 ? (
                      <span className="inline-flex items-center gap-1 text-xs font-medium text-emerald-700">
                        <CheckCircle2 className="w-3.5 h-3.5" />
                        <span>Done</span>
                      </span>
                    ) : can('upload_evidence') ? (
                      <button
                        type="button"
                        onClick={() => setActiveSection('upload')}
                        className="inline-flex items-center gap-1 text-xs font-medium text-brand-700 hover:text-brand-900"
                      >
                        <span>Upload ({item.missingCount} needed)</span>
                        <ArrowRight className="w-3.5 h-3.5" />
                      </button>
                    ) : (
                      <button
                        type="button"
                        onClick={() => setActiveSection('repository')}
                        className="inline-flex items-center gap-1 text-xs font-medium text-slate-700 hover:text-slate-900"
                      >
                        <span>Inspect</span>
                        <ArrowRight className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      {/* Departmental Submitted Artifacts */}
      <section className="card">
        <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between gap-4">
          <div>
            <h2 className="text-base font-semibold text-slate-900">
              Your department&apos;s files
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Status of each file and any note from the reviewer
            </p>
          </div>
          {can('generate_documents') ? (
            <button
              type="button"
              onClick={() => setActiveSection('generator')}
              className="inline-flex items-center gap-1.5 text-xs font-medium text-brand-700 hover:text-brand-900 whitespace-nowrap"
            >
              <FileText className="w-3.5 h-3.5" />
              <span>Create a report</span>
            </button>
          ) : null}
        </div>

        {myUploads.length === 0 ? (
          <div className="p-6">
            <EmptyState
              title="No evidence uploaded yet"
              description="Upload a circular, report, certificate or minutes to get started."
              actionLabel={can('upload_evidence') ? 'Upload a file' : undefined}
              onAction={can('upload_evidence') ? () => setActiveSection('upload') : undefined}
            />
          </div>
        ) : (
          <ul className="divide-y divide-slate-200">
            {myUploads.map((item) => (
              <li
                key={item.id}
                className="px-6 py-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 hover:bg-slate-50/70 transition-colors"
              >
                <div className="min-w-0">
                  <p className="text-sm font-medium text-slate-900 truncate">{item.title}</p>
                  <div className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-slate-500">
                    <span className="font-mono">{item.fileName}</span>
                    <span aria-hidden="true">·</span>
                    <span>Version {item.version}</span>
                    <span aria-hidden="true">·</span>
                    <span className="font-mono tabular-nums">AI {item.aiConfidence}%</span>
                  </div>
                  {item.reviewNote ? (
                    <p className="mt-1.5 text-xs text-slate-700">
                      <span className="font-medium">Reviewer note:</span> {item.reviewNote}
                    </p>
                  ) : null}
                </div>
                <div className="shrink-0">
                  <EvidenceStatusLabel status={item.status} />
                </div>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}
