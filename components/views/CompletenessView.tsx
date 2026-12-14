'use client';

import React, { useMemo, useState } from 'react';
import {
  BarChart,
  Bar,
  XAxis,
  YAxis,
  Tooltip,
  ResponsiveContainer,
  CartesianGrid,
  Legend,
} from 'recharts';
import { CHART, CHART_TOOLTIP_STYLE } from '@/lib/chart-theme';
import { useWorkspace } from '../WorkspaceContext';
import {
  computeCriterionCompleteness,
  computeStandardCompleteness,
} from '@/lib/accreditation';
import {
  ComplianceStateLabel,
  MetricTile,
  ProgressBar,
  SectionHeader,
  formatShortDate,
} from '../ui/Primitives';

type ComplianceFilter = 'all' | 'deficient' | 'in_progress' | 'compliant';

export function CompletenessView() {
  const { criteria, evidence } = useWorkspace();
  const [filter, setFilter] = useState<ComplianceFilter>('all');

  const activeCriteria = useMemo(
    () => criteria.filter((c) => c.status === 'active'),
    [criteria]
  );

  const standardStats = useMemo(
    () => computeStandardCompleteness(activeCriteria, evidence),
    [activeCriteria, evidence]
  );

  const criterionRows = useMemo(
    () => activeCriteria.map((c) => computeCriterionCompleteness(c, evidence)),
    [activeCriteria, evidence]
  );

  const filteredRows = useMemo(
    () =>
      criterionRows.filter((row) => filter === 'all' || row.complianceState === filter),
    [criterionRows, filter]
  );

  const totals = useMemo(() => {
    const required = criterionRows.reduce((s, r) => s + r.criterion.requiredCount, 0);
    const verified = criterionRows.reduce(
      (s, r) => s + Math.min(r.verifiedCount, r.criterion.requiredCount),
      0
    );
    const missing = Math.max(0, required - verified);
    const compliant = criterionRows.filter((r) => r.complianceState === 'compliant').length;
    const pct = required > 0 ? Math.round((verified / required) * 100) : 0;
    return { required, verified, missing, compliant, pct };
  }, [criterionRows]);

  const chartData = useMemo(
    () =>
      standardStats.map((s) => ({
        standard: s.standardId,
        Verified: s.verifiedArtifacts,
        Missing: s.missingArtifacts,
        InReview: s.pendingReviewCount,
      })),
    [standardStats]
  );

  return (
    <div className="space-y-8">
      <SectionHeader
        title="Progress & Gaps"
        description="How many verified records each NAAC criterion has, against how many it needs. Rows in red still need evidence."
      />

      {/* 4-Column Summary Strip */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
        <MetricTile
          label="Overall progress"
          value={`${totals.pct}%`}
          detail={`${totals.verified} of ${totals.required} required records are verified`}
          accent={totals.pct >= 80 ? 'emerald' : 'amber'}
        />
        <MetricTile
          label="Indicators complete"
          value={`${totals.compliant}/${criterionRows.length}`}
          detail="Indicators with every required record verified"
          accent="emerald"
        />
        <MetricTile
          label="Records still needed"
          value={totals.missing}
          detail="Verified files still needed across all indicators"
          accent={totals.missing > 0 ? 'amber' : 'emerald'}
        />
        <MetricTile
          label="Indicators with no evidence"
          value={criterionRows.filter((r) => r.complianceState === 'deficient').length}
          detail="Nothing uploaded for these yet; start here"
          accent={
            criterionRows.some((r) => r.complianceState === 'deficient') ? 'red' : 'emerald'
          }
        />
      </div>

      {/* Stacked Verification vs Gap Chart + Standard Breakdown */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-stretch">
        <section className="lg:col-span-7 card p-6 flex flex-col">
          <h2 className="text-base font-semibold text-slate-900">
            Verified, in review and still needed, by NAAC criterion
          </h2>
          <p className="text-xs text-slate-500 mt-0.5 mb-5">
            Each bar group is one NAAC criterion (C1 to C7)
          </p>
          <div className="h-64 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={chartData} margin={{ top: 8, right: 12, left: -16, bottom: 4 }}>
                <CartesianGrid strokeDasharray="3 3" stroke={CHART.grid} vertical={false} />
                <XAxis
                  dataKey="standard"
                  tick={{ fontSize: 12, fill: CHART.tick, fontFamily: 'var(--font-mono)' }}
                  axisLine={{ stroke: CHART.axis }}
                  tickLine={false}
                />
                <YAxis
                  allowDecimals={false}
                  tick={{ fontSize: 12, fill: CHART.tick, fontFamily: 'var(--font-mono)' }}
                  axisLine={false}
                  tickLine={false}
                />
                <Tooltip
                  cursor={{ fill: CHART.cursor }}
                  contentStyle={CHART_TOOLTIP_STYLE}
                />
                <Legend wrapperStyle={{ fontSize: '12px' }} />
                <Bar dataKey="Verified" fill={CHART.success} radius={[3, 3, 0, 0]} maxBarSize={32} />
                <Bar dataKey="InReview" name="In Review" fill={CHART.warning} radius={[3, 3, 0, 0]} maxBarSize={32} />
                <Bar dataKey="Missing" fill={CHART.neutral} radius={[3, 3, 0, 0]} maxBarSize={32} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </section>

        <section className="lg:col-span-5 card p-6">
          <h2 className="text-base font-semibold text-slate-900">Progress by criterion</h2>
          <p className="text-xs text-slate-500 mt-0.5 mb-4">
            Aim for at least 80% before the final package
          </p>
          <ul className="space-y-4">
            {standardStats.map((std) => (
              <li key={std.standardId}>
                <div className="flex items-baseline justify-between gap-2 text-xs mb-1.5">
                  <span className="font-medium text-slate-900 truncate">
                    <span className="font-mono">{std.standardId}</span> ·{' '}
                    {std.standardTitle.replace(/^(Criterion|Standard)\s+\d+:\s*/i, '')}
                  </span>
                  <span className="font-mono tabular-nums text-slate-700 shrink-0">
                    {std.percentage}% ({std.verifiedArtifacts}/{std.requiredArtifacts})
                  </span>
                </div>
                <ProgressBar
                  value={std.percentage}
                  tone={
                    std.percentage >= 80
                      ? 'emerald'
                      : std.percentage >= 40
                      ? 'amber'
                      : 'red'
                  }
                />
              </li>
            ))}
          </ul>
        </section>
      </div>

      {/* Detailed Criterion Gap Matrix */}
      <section className="card overflow-hidden">
        <div className="px-6 py-4 border-b border-slate-200 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <h2 className="text-base font-semibold text-slate-900">
              Every indicator
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Use the filter to see only the indicators that still need files
            </p>
          </div>
          <div
            role="tablist"
            aria-label="Filter completeness by compliance state"
            className="flex items-center gap-1 p-1 bg-slate-100 rounded-md overflow-x-auto"
          >
            {(
              [
                ['all', `All (${criterionRows.length})`],
                [
                  'deficient',
                  `Deficient (${criterionRows.filter((r) => r.complianceState === 'deficient').length})`,
                ],
                [
                  'in_progress',
                  `In Progress (${criterionRows.filter((r) => r.complianceState === 'in_progress').length})`,
                ],
                [
                  'compliant',
                  `Compliant (${criterionRows.filter((r) => r.complianceState === 'compliant').length})`,
                ],
              ] as Array<[ComplianceFilter, string]>
            ).map(([id, label]) => (
              <button
                key={id}
                type="button"
                role="tab"
                aria-selected={filter === id}
                onClick={() => setFilter(id)}
                className={`px-3 py-1 text-xs font-medium rounded whitespace-nowrap shrink-0 transition-colors ${
                  filter === id
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {label}
              </button>
            ))}
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50 text-xs font-medium text-slate-500">
                <th className="py-2.5 px-6">Criterion</th>
                <th className="py-2.5 px-4">Assignee</th>
                <th className="py-2.5 px-4 text-right">Verified</th>
                <th className="py-2.5 px-4 text-right">In Review</th>
                <th className="py-2.5 px-4 text-right">Still needed</th>
                <th className="py-2.5 px-4">Target Date</th>
                <th className="py-2.5 px-6">State</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200 text-sm">
              {filteredRows.map((row) => (
                <tr key={row.criterion.id} className="hover:bg-slate-50/80 transition-colors">
                  <td className="py-3.5 px-6 max-w-sm">
                    <span className="font-mono text-xs font-semibold text-slate-900">
                      {row.criterion.code}
                    </span>{' '}
                    <span className="font-medium text-slate-900">{row.criterion.title}</span>
                    <p className="text-xs text-slate-500 mt-0.5 truncate">
                      {row.criterion.department}
                    </p>
                  </td>
                  <td className="py-3.5 px-4 text-xs text-slate-700 whitespace-nowrap">
                    {row.criterion.assigneeName}
                  </td>
                  <td className="py-3.5 px-4 text-right font-mono text-xs tabular-nums text-emerald-700 font-medium">
                    {row.verifiedCount}/{row.criterion.requiredCount}
                  </td>
                  <td className="py-3.5 px-4 text-right font-mono text-xs tabular-nums text-amber-700">
                    {row.inReviewCount}
                  </td>
                  <td
                    className={`py-3.5 px-4 text-right font-mono text-xs tabular-nums font-semibold ${
                      row.missingCount > 0 ? 'text-rose-700' : 'text-emerald-700'
                    }`}
                  >
                    {row.missingCount > 0 ? row.missingCount : 'None'}
                  </td>
                  <td className="py-3.5 px-4 font-mono text-xs text-slate-600 whitespace-nowrap tabular-nums">
                    {formatShortDate(row.criterion.dueDate)}
                  </td>
                  <td className="py-3.5 px-6 whitespace-nowrap">
                    <ComplianceStateLabel state={row.complianceState} />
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
