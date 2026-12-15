'use client';

import React, { useMemo } from 'react';
import { UploadCloud, ArrowRight, FileText } from 'lucide-react';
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
      return (mine.length > 0 ? mine : active).map((c) =>
        computeCriterionCompleteness(c, evidence)
      );
    }
    return active.map((c) => computeCriterionCompleteness(c, evidence));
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
        title="Department Staff Workspace"
        description={`Assigned accreditation deliverables for ${currentUser.displayName} · ${currentUser.department}`}
        action={
          can('upload_evidence') ? (
            <button
              type="button"
              onClick={() => setActiveSection('upload')}
              className="inline-flex items-center gap-2 px-4 py-2 text-sm font-medium text-slate-900 bg-white border border-slate-300 rounded-md hover:bg-slate-100 transition-colors whitespace-nowrap"
            >
              <UploadCloud className="w-4 h-4" />
              <span>Upload New Evidence</span>
            </button>
          ) : null
        }
      />

      {/* 4-Column Departmental Metrics */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 border border-slate-200 rounded-lg overflow-hidden divide-y sm:divide-y-0 sm:divide-x divide-slate-200 bg-white">
        <MetricTile
          label="Assigned Criteria"
          value={assignedCriteria.length}
          detail="Active accreditation benchmarks in your scope"
        />
        <MetricTile
          label="Missing Evidence Slots"
          value={missingSlots}
          detail="Additional verified artifacts required for 100%"
          accent={missingSlots > 0 ? 'amber' : 'emerald'}
        />
        <MetricTile
          label="Verified Submissions"
          value={verifiedMine}
          detail={`Out of ${myUploads.length} departmental artifacts`}
          accent="emerald"
        />
        <MetricTile
          label="Revisions Requested"
          value={revisionNeeded}
          detail={
            revisionNeeded > 0
              ? 'Review feedback and upload updated versions'
              : 'No rejected artifacts pending rework'
          }
          accent={revisionNeeded > 0 ? 'red' : 'default'}
        />
      </div>

      {/* Assigned Criteria Action Queue */}
      <section className="bg-white border border-slate-200 rounded-lg">
        <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between gap-4">
          <div>
            <h2 className="text-base font-semibold text-slate-900">
              Assigned Accreditation Criteria & Deadlines
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Track evidence targets and upload supporting artifacts before target dates
            </p>
          </div>
          <button
            type="button"
            onClick={() => setActiveSection('completeness')}
            className="text-xs font-medium text-blue-700 hover:text-blue-900 whitespace-nowrap"
          >
            Completeness Details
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
                    {can('upload_evidence') ? (
                      <button
                        type="button"
                        onClick={() => setActiveSection('upload')}
                        className="inline-flex items-center gap-1 text-xs font-medium text-blue-700 hover:text-blue-900"
                      >
                        <span>Add Evidence</span>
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
      <section className="bg-white border border-slate-200 rounded-lg">
        <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between gap-4">
          <div>
            <h2 className="text-base font-semibold text-slate-900">
              Recent Departmental Evidence Submissions
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Verification feedback and AI classification alignment for your files
            </p>
          </div>
          {can('generate_documents') ? (
            <button
              type="button"
              onClick={() => setActiveSection('generator')}
              className="inline-flex items-center gap-1.5 text-xs font-medium text-blue-700 hover:text-blue-900 whitespace-nowrap"
            >
              <FileText className="w-3.5 h-3.5" />
              <span>Draft Narrative</span>
            </button>
          ) : null}
        </div>

        {myUploads.length === 0 ? (
          <div className="p-6">
            <EmptyState
              title="No evidence uploaded yet"
              description="Upload your first departmental policy, assessment report, or audit log to begin mapping evidence."
              actionLabel={can('upload_evidence') ? 'Upload First Artifact' : undefined}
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
