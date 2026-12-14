'use client';

import React, { useMemo } from 'react';
import {
  BarChart,
  Bar,
  XAxis,
  YAxis,
  Tooltip,
  ResponsiveContainer,
  CartesianGrid,
  Cell,
} from 'recharts';
import { CHART, CHART_TOOLTIP_STYLE } from '@/lib/chart-theme';
import { ArrowRight, Check, X, ShieldAlert } from 'lucide-react';
import { useWorkspace } from '../WorkspaceContext';
import {
  computeOverallReadiness,
  computeStandardCompleteness,
} from '@/lib/accreditation';
import { ACCREDITATION_CYCLE } from '@/lib/seed-data';
import {
  EvidenceStatusLabel,
  MetricTile,
  SectionHeader,
  formatDateTime,
  formatShortDate,
} from '../ui/Primitives';

export function AdminDashboardView() {
  const {
    criteria,
    evidence,
    generatedDocs,
    submission,
    auditLogs,
    can,
    activeRole,
    setActiveSection,
    reviewEvidence,
  } = useWorkspace();

  const readiness = useMemo(
    () => computeOverallReadiness(criteria, evidence, generatedDocs, submission),
    [criteria, evidence, generatedDocs, submission]
  );

  const standardStats = useMemo(
    () => computeStandardCompleteness(criteria, evidence),
    [criteria, evidence]
  );

  const pendingQueue = useMemo(
    () =>
      evidence
        .filter((e) => e.status === 'pending' || e.status === 'under_review')
        .slice(0, 5),
    [evidence]
  );

  const rejectedQueue = useMemo(
    () => evidence.filter((e) => e.status === 'rejected').slice(0, 3),
    [evidence]
  );

  const chartData = useMemo(
    () =>
      standardStats.map((s) => ({
        name: s.standardId,
        fullTitle: s.standardTitle,
        completeness: s.percentage,
        verified: s.verifiedArtifacts,
        required: s.requiredArtifacts,
      })),
    [standardStats]
  );

  if (!can('view_admin_dashboard')) {
    return (
      <div className="card p-8 max-w-2xl">
        <div className="flex items-start gap-3">
          <ShieldAlert className="w-5 h-5 text-amber-700 shrink-0 mt-0.5" />
          <div>
            <h1 className="text-lg font-semibold text-slate-900">
              Administrator Access Required
            </h1>
            <p className="mt-1.5 text-sm text-slate-600 leading-relaxed">
              Your current workspace role (<strong className="capitalize">{activeRole}</strong>) is scoped to departmental evidence collection and narrative drafting. Switch to the Staff Dashboard to manage your assigned criteria.
            </p>
            <button
              type="button"
              onClick={() => setActiveSection('staff-dashboard')}
              className="mt-4 inline-flex items-center gap-2 px-4 py-2 text-sm font-medium btn-primary rounded-md"
            >
              <span>Open Staff Dashboard</span>
              <ArrowRight className="w-4 h-4" />
            </button>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-8">
      <SectionHeader
        title="Institutional Accreditation Command"
        description={`${ACCREDITATION_CYCLE} · ${submission.accreditingBody} · Target filing ${formatShortDate(submission.targetDate)}`}
        action={
          <button
            type="button"
            onClick={() => setActiveSection('submission')}
            className="inline-flex items-center gap-2 px-4 py-2 text-sm font-medium text-slate-900 bg-white border border-slate-300 rounded-md shadow-xs hover:bg-slate-50 hover:border-slate-400 transition-colors transition-colors whitespace-nowrap"
          >
            <span>Open Submission Prep</span>
            <ArrowRight className="w-4 h-4" />
          </button>
        }
      />

      {/* Full-Width 4-Column Structural KPI Strip */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
        <MetricTile
          label="Evidence Completeness"
          value={`${readiness.overallCompletenessPct}%`}
          detail={`${readiness.totalVerified} of ${readiness.totalRequired} required evidence slots verified`}
          accent={
            readiness.overallCompletenessPct >= 80
              ? 'emerald'
              : readiness.overallCompletenessPct >= 50
              ? 'amber'
              : 'red'
          }
        />
        <MetricTile
          label="Dossier Readiness Score"
          value={`${readiness.readinessScore}%`}
          detail={`Weighted across evidence, narratives, and sign-offs`}
        />
        <MetricTile
          label="Pending Review Queue"
          value={readiness.pendingReviewCount}
          detail={
            readiness.rejectedCount > 0
              ? `${readiness.rejectedCount} artifact(s) returned for revision`
              : 'All returned revisions resolved'
          }
          accent={readiness.pendingReviewCount > 0 ? 'amber' : 'emerald'}
        />
        <MetricTile
          label="Deficient Criteria"
          value={readiness.deficientCriteriaCount}
          detail={`${criteria.filter((c) => c.status === 'active').length} active criteria across ${standardStats.length} standards`}
          accent={readiness.deficientCriteriaCount > 0 ? 'red' : 'emerald'}
        />
      </div>

      {/* Main 2-Column Executive Grid */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-stretch">
        {/* Left: Standard Completeness Chart */}
        <section className="lg:col-span-7 card p-6 flex flex-col">
          <div className="flex items-center justify-between gap-4 mb-5">
            <div>
              <h2 className="text-base font-semibold text-slate-900">
                Completeness by Accreditation Standard
              </h2>
              <p className="text-xs text-slate-500 mt-0.5">
                Verified evidence coverage percentage per institutional standard
              </p>
            </div>
            <button
              type="button"
              onClick={() => setActiveSection('completeness')}
              className="text-xs font-medium text-brand-700 hover:text-brand-900 whitespace-nowrap"
            >
              Full Gap Matrix
            </button>
          </div>

          <div className="h-64 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={chartData} margin={{ top: 8, right: 12, left: -16, bottom: 4 }}>
                <CartesianGrid strokeDasharray="3 3" stroke={CHART.grid} vertical={false} />
                <XAxis
                  dataKey="name"
                  tick={{ fontSize: 12, fill: CHART.tick, fontFamily: 'var(--font-mono)' }}
                  axisLine={{ stroke: CHART.axis }}
                  tickLine={false}
                />
                <YAxis
                  domain={[0, 100]}
                  unit="%"
                  tick={{ fontSize: 12, fill: CHART.tick, fontFamily: 'var(--font-mono)' }}
                  axisLine={false}
                  tickLine={false}
                />
                <Tooltip
                  cursor={{ fill: CHART.cursor }}
                  contentStyle={CHART_TOOLTIP_STYLE}
                  formatter={(value: unknown) => [`${value}%`, 'Verified Coverage']}
                />
                <Bar dataKey="completeness" radius={[6, 6, 0, 0]} maxBarSize={44}>
                  {/* Darker bar = more verified evidence for that criterion. */}
                  {chartData.map((row) => (
                    <Cell
                      key={row.name}
                      fill={
                        row.completeness >= 75
                          ? CHART.brand
                          : row.completeness >= 50
                          ? CHART.brandMid
                          : CHART.brandSoft
                      }
                    />
                  ))}
                </Bar>
              </BarChart>
            </ResponsiveContainer>
          </div>

          <div className="mt-5 pt-4 border-t border-slate-200 grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
            {standardStats.map((std) => (
              <div key={std.standardId} className="flex items-center justify-between gap-2">
                <span className="text-slate-700 truncate">
                  <span className="font-mono font-medium text-slate-900">{std.standardId}</span> ·{' '}
                  {std.standardTitle.replace(/^(Criterion|Standard)\s+\d+:\s*/i, '')}
                </span>
                <span className="font-mono tabular-nums text-slate-600 shrink-0">
                  {std.verifiedArtifacts}/{std.requiredArtifacts}
                </span>
              </div>
            ))}
          </div>
        </section>

        {/* Right: Administrative Verification Queue */}
        <section className="lg:col-span-5 card p-6 flex flex-col">
          <div className="flex items-center justify-between gap-4 mb-4">
            <div>
              <h2 className="text-base font-semibold text-slate-900">
                Verification Review Queue
              </h2>
              <p className="text-xs text-slate-500 mt-0.5">
                Artifacts awaiting administrative sign-off
              </p>
            </div>
            <button
              type="button"
              onClick={() => setActiveSection('repository')}
              className="text-xs font-medium text-brand-700 hover:text-brand-900 whitespace-nowrap"
            >
              View Repository
            </button>
          </div>

          {pendingQueue.length === 0 ? (
            <div className="flex-1 flex flex-col items-center justify-center py-8 text-center">
              <p className="text-sm font-medium text-slate-900">Review queue is clear</p>
              <p className="mt-1 text-xs text-slate-500 max-w-xs">
                All submitted evidence artifacts have been verified or returned for revision.
              </p>
            </div>
          ) : (
            <ul className="divide-y divide-slate-200 flex-1">
              {pendingQueue.map((item) => (
                <li key={item.id} className="py-3.5 first:pt-1 last:pb-0">
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <p className="text-sm font-medium text-slate-900 truncate">{item.title}</p>
                      <div className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-slate-500">
                        <span>{item.department}</span>
                        <span aria-hidden="true">·</span>
                        <span className="font-mono tabular-nums">
                          AI {item.aiConfidence}%
                        </span>
                        <span aria-hidden="true">·</span>
                        <EvidenceStatusLabel status={item.status} />
                      </div>
                    </div>
                    {can('approve_evidence') ? (
                      <div className="flex items-center gap-1.5 shrink-0">
                        <button
                          type="button"
                          onClick={() =>
                            reviewEvidence(
                              item.id,
                              'verified',
                              'Verified from Executive Review Queue.'
                            )
                          }
                          aria-label={`Verify "${item.title}"`}
                          className="p-1.5 text-emerald-700 border border-slate-200 rounded-md hover:bg-emerald-50 transition-colors"
                        >
                          <Check className="w-4 h-4" />
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            reviewEvidence(
                              item.id,
                              'rejected',
                              'Additional supporting documentation requested.'
                            )
                          }
                          aria-label={`Request revision for "${item.title}"`}
                          className="p-1.5 text-red-700 border border-slate-200 rounded-md hover:bg-red-50 transition-colors"
                        >
                          <X className="w-4 h-4" />
                        </button>
                      </div>
                    ) : null}
                  </div>
                </li>
              ))}
            </ul>
          )}

          {/* Hairline-Separated Returned for Revision Follow-Ups */}
          <div className="mt-5 pt-4 border-t border-slate-200">
            <div className="flex items-center justify-between gap-2 mb-2.5">
              <h3 className="text-xs font-semibold text-slate-900">
                Returned for Revision ({rejectedQueue.length})
              </h3>
              <button
                type="button"
                onClick={() => setActiveSection('repository')}
                className="text-xs text-slate-500 hover:text-slate-900 whitespace-nowrap"
              >
                Inspect All
              </button>
            </div>
            {rejectedQueue.length === 0 ? (
              <p className="text-xs text-slate-500">
                No artifacts currently awaiting departmental rework.
              </p>
            ) : (
              <ul className="space-y-2.5">
                {rejectedQueue.map((item) => (
                  <li key={item.id} className="text-xs">
                    <p className="font-medium text-slate-900 truncate">{item.title}</p>
                    <p className="text-slate-500 mt-0.5 line-clamp-1">
                      {item.department} · {item.reviewNote || 'Revision requested by administrator.'}
                    </p>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </section>
      </div>

      {/* Recent Real-Time Activity Audit Stream */}
      <section className="card">
        <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between gap-4">
          <div>
            <h2 className="text-base font-semibold text-slate-900">
              Recent Activity Audit Log
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Immutable record of institutional uploads, verifications, and governance updates
            </p>
          </div>
          <button
            type="button"
            onClick={() => setActiveSection('audit-rbac')}
            className="text-xs font-medium text-brand-700 hover:text-brand-900 whitespace-nowrap"
          >
            Inspect Full Audit Log
          </button>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50 text-xs font-medium text-slate-500">
                <th className="py-2.5 px-6">Timestamp</th>
                <th className="py-2.5 px-4">Actor</th>
                <th className="py-2.5 px-4">Event</th>
                <th className="py-2.5 px-6">Summary</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200 text-sm">
              {auditLogs.slice(0, 6).map((log) => (
                <tr key={log.id} className="hover:bg-slate-50/80 transition-colors">
                  <td className="py-3 px-6 font-mono text-xs text-slate-500 whitespace-nowrap tabular-nums">
                    {formatDateTime(log.createdAt)}
                  </td>
                  <td className="py-3 px-4 whitespace-nowrap">
                    <span className="font-medium text-slate-900">{log.actorName}</span>
                    <span className="text-slate-400 mx-1.5" aria-hidden="true">·</span>
                    <span className="text-xs text-slate-500 capitalize">{log.actorRole}</span>
                  </td>
                  <td className="py-3 px-4 font-mono text-xs text-slate-700 whitespace-nowrap">
                    {log.action}
                  </td>
                  <td className="py-3 px-6 text-slate-600 text-xs max-w-md truncate">
                    {log.summary}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}
