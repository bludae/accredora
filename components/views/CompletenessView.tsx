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
import { UploadCloud } from 'lucide-react';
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
  const { criteria, evidence, can, setActiveSection } = useWorkspace();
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
        title="Evidence Completeness & Gap Analysis"
        description="Track verified evidence coverage against institutional quotas across every accreditation standard and surface missing deliverables."
        action={
          can('upload_evidence') ? (
            <button
              type="button"
              onClick={() => setActiveSection('upload')}
              className="inline-flex items-center gap-2 px-4 py-2 text-sm font-medium text-slate-900 bg-white border border-slate-300 rounded-md hover:bg-slate-100 transition-colors whitespace-nowrap"
            >
              <UploadCloud className="w-4 h-4" />
              <span>Close Evidence Gap</span>
            </button>
          ) : null
        }
      />

      {/* 4-Column Summary Strip */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 border border-slate-200 rounded-lg overflow-hidden divide-y sm:divide-y-0 sm:divide-x divide-slate-200 bg-white">
        <MetricTile
          label="Overall Coverage"
          value={`${totals.pct}%`}
          detail={`${totals.verified} of ${totals.required} required artifacts verified`}
          accent={totals.pct >= 80 ? 'emerald' : 'amber'}
        />
        <MetricTile
          label="Fully Compliant Criteria"
          value={`${totals.compliant}/${criterionRows.length}`}
          detail="Criteria meeting 100% of verified quota"
          accent="emerald"
        />
        <MetricTile
          label="Missing Verified Artifacts"
          value={totals.missing}
          detail="Remaining evidence slots before submission lock"
          accent={totals.missing > 0 ? 'amber' : 'emerald'}
        />
        <MetricTile
          label="Zero-Evidence Deficiencies"
          value={criterionRows.filter((r) => r.complianceState === 'deficient').length}
          detail="Criteria with no linked artifacts yet"
          accent={
            criterionRows.some((r) => r.complianceState === 'deficient') ? 'red' : 'emerald'
          }
        />
      </div>

      {/* Stacked Verification vs Gap Chart + Standard Breakdown */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-stretch">
        <section className="lg:col-span-7 bg-white border border-slate-200 rounded-lg p-6 flex flex-col">
          <h2 className="text-base font-semibold text-slate-900">
            Verified Artifacts vs. Open Gaps by Standard
          </h2>
          <p className="text-xs text-slate-500 mt-0.5 mb-5">
            Direct comparison of verified evidence slots, in-review uploads, and remaining gaps
          </p>
          <div className="h-64 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={chartData} margin={{ top: 8, right: 12, left: -16, bottom: 4 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" vertical={false} />
                <XAxis
                  dataKey="standard"
                  tick={{ fontSize: 12, fill: '#475569', fontFamily: 'var(--font-mono)' }}
                  axisLine={{ stroke: '#CBD5E1' }}
                  tickLine={false}
                />
                <YAxis
                  allowDecimals={false}
                  tick={{ fontSize: 12, fill: '#475569', fontFamily: 'var(--font-mono)' }}
                  axisLine={false}
                  tickLine={false}
                />
                <Tooltip
                  cursor={{ fill: '#F1F5F9' }}
                  contentStyle={{
                    backgroundColor: '#FFFFFF',
                    borderColor: '#CBD5E1',
                    borderRadius: '6px',
                    fontSize: '12px',
                  }}
                />
                <Legend wrapperStyle={{ fontSize: '12px' }} />
                <Bar dataKey="Verified" fill="#15803D" radius={[3, 3, 0, 0]} maxBarSize={32} />
                <Bar dataKey="InReview" name="In Review" fill="#D97706" radius={[3, 3, 0, 0]} maxBarSize={32} />
                <Bar dataKey="Missing" fill="#CBD5E1" radius={[3, 3, 0, 0]} maxBarSize={32} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </section>

        <section className="lg:col-span-5 bg-white border border-slate-200 rounded-lg p-6">
          <h2 className="text-base font-semibold text-slate-900">Standard Readiness Index</h2>
          <p className="text-xs text-slate-500 mt-0.5 mb-4">
            Target threshold is 80% verified coverage prior to dossier lock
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
      <section className="bg-white border border-slate-200 rounded-lg overflow-hidden">
        <div className="px-6 py-4 border-b border-slate-200 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <h2 className="text-base font-semibold text-slate-900">
              Criterion-Level Deficiency Tracker
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Filter by compliance state to prioritize missing departmental uploads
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
                <th className="py-2.5 px-4 text-right">Gap</th>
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
                  <td className="py-3.5 px-4 text-right font-mono text-xs tabular-nums font-semibold text-slate-900">
                    {row.missingCount > 0 ? `-${row.missingCount}` : '0'}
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
