'use client';

import React, { useCallback, useEffect, useState } from 'react';
import {
  Play,
  Loader2,
  AlertTriangle,
  Sparkles,
  FileText,
} from 'lucide-react';
import {
  ResponsiveContainer,
  ScatterChart,
  Scatter,
  XAxis,
  YAxis,
  ZAxis,
  CartesianGrid,
  Tooltip,
  LineChart,
  Line,
  BarChart,
  Bar,
  Cell,
  Legend,
} from 'recharts';
import { useWorkspace } from '../WorkspaceContext';
import { SectionHeader, EmptyState, MetricTile } from '../ui/Primitives';

interface InsightsResponse {
  kmeans: {
    k: number;
    inertia: number;
    iterations: number;
    explainedVarianceRatio: [number, number];
    scatterPoints: Array<{
      id: string;
      title: string;
      department: string;
      documentClass: string;
      isDemo: boolean;
      cluster: number;
      x: number;
      y: number;
    }>;
    elbowCurve: Array<{ k: number; inertia: number }>;
  };
  lda: {
    topics: Array<{
      topicId: number;
      label: string;
      topWords: Array<{ word: string; weight: number }>;
      documentCount: number;
      sampleDocs: string[];
    }>;
  };
  sentiment: {
    documents: Array<{
      id: string;
      title: string;
      department: string;
      isDemo: boolean;
      compound: number;
      label: 'positive' | 'neutral' | 'negative';
      positiveHits: string[];
      negativeHits: string[];
    }>;
    byDepartment: Array<{
      department: string;
      count: number;
      avgCompound: number;
      avgScore100: number;
      positive: number;
      neutral: number;
      negative: number;
    }>;
  };
  summaries: {
    targetTitle: string;
    extractiveSentences: string[];
    abstractiveSummary: string;
  };
}

const CLUSTER_COLORS = ['#0f172a', '#2563eb', '#059669', '#d97706', '#dc2626', '#7c3aed', '#0891b2'];

export function InsightsView() {
  const { can, evidence, institutionConfig } = useWorkspace();

  const [kClusters, setKClusters] = useState(4);
  const [numTopics, setNumTopics] = useState(4);
  const [summaryTargetId, setSummaryTargetId] = useState('corpus');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [data, setData] = useState<InsightsResponse | null>(null);

  const runInsights = useCallback(async () => {
    if (evidence.length < 2) return;
    setLoading(true);
    setError(null);
    try {
      const res = await fetch('/api/ml/insights', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          k: kClusters,
          numTopics,
          seed: 42,
          summaryTargetId,
          confidentialLocalOnly: institutionConfig.confidentialLocalOnly,
          evidence: evidence.map((ev) => ({
            id: ev.id,
            title: ev.title,
            department: ev.department,
            documentClass: ev.documentClass,
            summary: ev.summary,
            extractedText: ev.extractedText,
            isDemo: ev.isDemo,
            isConfidential: ev.isConfidential,
          })),
        }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || 'Failed to compute insights.');
      setData(json as InsightsResponse);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Insights request failed.');
    } finally {
      setLoading(false);
    }
  }, [evidence, kClusters, numTopics, summaryTargetId, institutionConfig.confidentialLocalOnly]);

  const canView = can('view_insights');

  useEffect(() => {
    if (!canView || evidence.length < 2) return;
    let cancelled = false;
    const payload = {
      k: 4,
      numTopics: 4,
      seed: 42,
      summaryTargetId: 'corpus',
      confidentialLocalOnly: institutionConfig.confidentialLocalOnly,
      evidence: evidence.map((ev) => ({
        id: ev.id,
        title: ev.title,
        department: ev.department,
        documentClass: ev.documentClass,
        summary: ev.summary,
        extractedText: ev.extractedText,
        isDemo: ev.isDemo,
        isConfidential: ev.isConfidential,
      })),
    };
    fetch('/api/ml/insights', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    })
      .then((res) => (res.ok ? res.json() : Promise.reject(new Error('Failed to load insights'))))
      .then((json: InsightsResponse) => {
        if (!cancelled) setData(json);
      })
      .catch((err) => {
        if (!cancelled) {
          setError(err instanceof Error ? err.message : 'Insights request failed.');
        }
      });
    return () => {
      cancelled = true;
    };
    // Initial load when view opens
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [canView, evidence.length]);

  if (!canView) {
    return (
      <div className="space-y-6">
        <SectionHeader
          title="Institutional ML Insights"
          description="Unsupervised clustering (K-Means + PCA), LDA topic discovery, stakeholder feedback sentiment, and extractive vs abstractive summarization."
        />
        <EmptyState
          title="Admin or Reviewer Access Required"
          description="Institutional analytics and stakeholder sentiment dashboards are restricted to IQAC Administrators and NAAC Reviewers."
        />
      </div>
    );
  }

  const clusterGroups = data
    ? Array.from({ length: data.kmeans.k }, (_, c) => ({
        cluster: c,
        color: CLUSTER_COLORS[c % CLUSTER_COLORS.length],
        points: data.kmeans.scatterPoints.filter((p) => p.cluster === c),
      }))
    : [];

  return (
    <div className="space-y-6">
      <SectionHeader
        title="Institutional ML Insights"
        description="From-scratch K-Means++ clustering with 2D PCA projection, Collapsed Gibbs LDA topics, VADER-style feedback sentiment by department, and TextRank vs Gemini summaries."
        action={
          <button
            type="button"
            onClick={() => void runInsights()}
            disabled={loading}
            className="inline-flex items-center gap-2 px-4 py-2 text-xs sm:text-sm font-medium text-white bg-slate-900 rounded-md hover:bg-slate-800 disabled:opacity-50"
          >
            {loading ? <Loader2 className="w-4 h-4 animate-spin" /> : <Play className="w-4 h-4" />}
            <span>{loading ? 'Computing ML Insights...' : 'Recompute Insights'}</span>
          </button>
        }
      />

      {/* Parameters Strip */}
      <div className="bg-white border border-slate-200 rounded-lg p-4 grid grid-cols-1 sm:grid-cols-3 gap-4 text-xs">
        <div>
          <label htmlFor="insights-k" className="block font-medium text-slate-700 mb-1">
            K-Means Clusters (k)
          </label>
          <select
            id="insights-k"
            value={kClusters}
            onChange={(e) => setKClusters(Number(e.target.value))}
            className="w-full bg-white border border-slate-300 rounded-md px-2.5 py-1.5"
          >
            {[2, 3, 4, 5, 6].map((val) => (
              <option key={val} value={val}>
                k = {val} clusters
              </option>
            ))}
          </select>
        </div>

        <div>
          <label htmlFor="insights-topics" className="block font-medium text-slate-700 mb-1">
            LDA Topics (Gibbs Sampling)
          </label>
          <select
            id="insights-topics"
            value={numTopics}
            onChange={(e) => setNumTopics(Number(e.target.value))}
            className="w-full bg-white border border-slate-300 rounded-md px-2.5 py-1.5"
          >
            {[2, 3, 4, 5, 6].map((val) => (
              <option key={val} value={val}>
                {val} Latent Topics
              </option>
            ))}
          </select>
        </div>

        <div>
          <label htmlFor="insights-summary-doc" className="block font-medium text-slate-700 mb-1">
            Summary Comparison Target
          </label>
          <select
            id="insights-summary-doc"
            value={summaryTargetId}
            onChange={(e) => setSummaryTargetId(e.target.value)}
            className="w-full bg-white border border-slate-300 rounded-md px-2.5 py-1.5"
          >
            <option value="corpus">Full Repository Corpus (Top 12)</option>
            {evidence.map((ev) => (
              <option key={ev.id} value={ev.id}>
                {ev.title} ({ev.department})
              </option>
            ))}
          </select>
        </div>
      </div>

      {error ? (
        <div className="p-4 bg-red-50 border border-red-200 rounded-md text-xs text-red-900 flex items-center gap-2">
          <AlertTriangle className="w-4 h-4 shrink-0" />
          <span>{error}</span>
        </div>
      ) : null}

      {data ? (
        <>
          {/* KPI Summary Strip */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-px bg-slate-200 border border-slate-200 rounded-lg overflow-hidden">
            <MetricTile
              label="Documents Analyzed"
              value={data.kmeans.scatterPoints.length}
              detail="Includes Demo & live uploaded records"
            />
            <MetricTile
              label="K-Means Inertia (WCSS)"
              value={data.kmeans.inertia.toFixed(2)}
              detail={`k=${data.kmeans.k} converged in ${data.kmeans.iterations} iterations`}
            />
            <MetricTile
              label="PCA 2D Variance"
              value={`${Math.round(
                (data.kmeans.explainedVarianceRatio[0] + data.kmeans.explainedVarianceRatio[1]) * 100
              )}%`}
              detail={`PC1 ${Math.round(data.kmeans.explainedVarianceRatio[0] * 100)}% · PC2 ${Math.round(data.kmeans.explainedVarianceRatio[1] * 100)}%`}
            />
            <MetricTile
              label="Feedback Forms Scored"
              value={data.sentiment.documents.length}
              detail={`Across ${data.sentiment.byDepartment.length} college departments`}
            />
          </div>

          {/* K-Means PCA 2D Scatter + Elbow Curve */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
            <div className="lg:col-span-7 bg-white border border-slate-200 rounded-lg p-5">
              <h2 className="text-sm font-semibold text-slate-900">
                Evidence Clusters — 2D PCA Projection (K-Means++)
              </h2>
              <p className="text-xs text-slate-500 mt-0.5 mb-4">
                Each point is a Don Bosco College evidence document projected via dual-Gram PCA.
              </p>
              <div className="h-72 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <ScatterChart margin={{ top: 10, right: 16, bottom: 10, left: -12 }}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                    <XAxis type="number" dataKey="x" name="PC1" tick={{ fontSize: 11, fill: '#475569' }} />
                    <YAxis type="number" dataKey="y" name="PC2" tick={{ fontSize: 11, fill: '#475569' }} />
                    <ZAxis range={[65, 65]} />
                    <Tooltip
                      cursor={{ strokeDasharray: '3 3' }}
                      content={({ active, payload }) => {
                        if (!active || !payload || payload.length === 0) return null;
                        const pt = payload[0].payload as InsightsResponse['kmeans']['scatterPoints'][number];
                        return (
                          <div className="bg-white border border-slate-300 rounded-md p-2.5 shadow-sm text-xs max-w-xs">
                            <p className="font-semibold text-slate-900">
                              {pt.title} {pt.isDemo ? '[Demo]' : ''}
                            </p>
                            <p className="text-slate-600 mt-0.5">
                              {pt.department} · Cluster {pt.cluster + 1}
                            </p>
                            <p className="font-mono text-[10px] text-slate-500 mt-0.5">
                              PC1: {pt.x.toFixed(2)}, PC2: {pt.y.toFixed(2)}
                            </p>
                          </div>
                        );
                      }}
                    />
                    <Legend wrapperStyle={{ fontSize: '11px' }} />
                    {clusterGroups.map((grp) => (
                      <Scatter
                        key={grp.cluster}
                        name={`Cluster ${grp.cluster + 1} (${grp.points.length})`}
                        data={grp.points}
                        fill={grp.color}
                      />
                    ))}
                  </ScatterChart>
                </ResponsiveContainer>
              </div>
            </div>

            <div className="lg:col-span-5 bg-white border border-slate-200 rounded-lg p-5">
              <h2 className="text-sm font-semibold text-slate-900">
                K-Means Elbow Curve (WCSS Inertia)
              </h2>
              <p className="text-xs text-slate-500 mt-0.5 mb-4">
                Lower WCSS indicates tighter document clusters as k increases.
              </p>
              <div className="h-72 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <LineChart data={data.kmeans.elbowCurve} margin={{ top: 10, right: 16, left: -12, bottom: 10 }}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                    <XAxis dataKey="k" tick={{ fontSize: 11, fill: '#475569' }} />
                    <YAxis tick={{ fontSize: 11, fill: '#475569' }} />
                    <Tooltip
                      contentStyle={{
                        backgroundColor: '#ffffff',
                        borderColor: '#cbd5e1',
                        fontSize: '12px',
                      }}
                    />
                    <Line
                      type="monotone"
                      dataKey="inertia"
                      name="WCSS Inertia"
                      stroke="#0f172a"
                      strokeWidth={2}
                      dot={{ r: 4, fill: '#2563eb' }}
                    />
                  </LineChart>
                </ResponsiveContainer>
              </div>
            </div>
          </div>

          {/* LDA Topics Table */}
          <div className="bg-white border border-slate-200 rounded-lg overflow-hidden">
            <div className="p-5 border-b border-slate-200">
              <h2 className="text-sm font-semibold text-slate-900">
                LDA Discovered Themes (Collapsed Gibbs Sampling)
              </h2>
              <p className="text-xs text-slate-500 mt-0.5">
                Latent thematic clusters discovered directly from repository text without black-box topic packages.
              </p>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="border-b border-slate-200 bg-slate-50 text-slate-600">
                    <th className="py-2.5 px-4 font-medium">Topic</th>
                    <th className="py-2.5 px-4 font-medium">Top Weighted Words</th>
                    <th className="py-2.5 px-4 font-medium text-right">Docs</th>
                    <th className="py-2.5 px-4 font-medium">Representative Evidence</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200">
                  {data.lda.topics.map((t) => (
                    <tr key={t.topicId}>
                      <td className="py-3 px-4 font-semibold text-slate-900 whitespace-nowrap">
                        Topic {t.topicId + 1} · {t.label}
                      </td>
                      <td className="py-3 px-4 font-mono text-[11px] text-slate-700">
                        {t.topWords
                          .map((w) => `${w.word} (${(w.weight * 100).toFixed(1)}%)`)
                          .join(', ')}
                      </td>
                      <td className="py-3 px-4 text-right font-mono tabular-nums font-semibold text-slate-900">
                        {t.documentCount}
                      </td>
                      <td className="py-3 px-4 text-slate-600">
                        {t.sampleDocs.length > 0 ? t.sampleDocs.join(' · ') : '—'}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>

          {/* Feedback Sentiment by Department */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
            <div className="lg:col-span-6 bg-white border border-slate-200 rounded-lg p-5">
              <h2 className="text-sm font-semibold text-slate-900">
                Stakeholder Feedback Sentiment by Department
              </h2>
              <p className="text-xs text-slate-500 mt-0.5 mb-4">
                VADER-style lexicon scoring (negation window, intensifiers, &quot;but&quot; clause contrast) on feedback forms (-100 to +100).
              </p>
              {data.sentiment.byDepartment.length === 0 ? (
                <p className="text-xs text-slate-500 py-8 text-center">
                  No feedback_form documents found in repository.
                </p>
              ) : (
                <div className="h-64 w-full">
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart
                      data={data.sentiment.byDepartment.map((row) => ({
                        ...row,
                        compoundPct: Math.round(row.avgCompound * 100),
                      }))}
                      margin={{ top: 10, right: 16, left: -12, bottom: 10 }}
                    >
                      <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                      <XAxis dataKey="department" tick={{ fontSize: 11, fill: '#475569' }} />
                      <YAxis domain={[-100, 100]} tick={{ fontSize: 11, fill: '#475569' }} />
                      <Tooltip
                        contentStyle={{
                          backgroundColor: '#ffffff',
                          borderColor: '#cbd5e1',
                          fontSize: '12px',
                        }}
                      />
                      <Bar dataKey="compoundPct" name="Avg Sentiment (%)" radius={[2, 2, 0, 0]}>
                        {data.sentiment.byDepartment.map((entry) => (
                          <Cell
                            key={entry.department}
                            fill={
                              entry.avgCompound >= 0.05
                                ? '#059669'
                                : entry.avgCompound <= -0.05
                                ? '#dc2626'
                                : '#64748b'
                            }
                          />
                        ))}
                      </Bar>
                    </BarChart>
                  </ResponsiveContainer>
                </div>
              )}
            </div>

            <div className="lg:col-span-6 bg-white border border-slate-200 rounded-lg overflow-hidden">
              <div className="p-5 border-b border-slate-200">
                <h2 className="text-sm font-semibold text-slate-900">
                  Feedback Document Sentiment Ledger
                </h2>
                <p className="text-xs text-slate-500 mt-0.5">
                  Per-document compound score and triggered positive/negative phrases.
                </p>
              </div>
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse text-xs">
                  <thead>
                    <tr className="border-b border-slate-200 bg-slate-50 text-slate-600">
                      <th className="py-2 px-4 font-medium">Feedback Record</th>
                      <th className="py-2 px-3 font-medium">Dept</th>
                      <th className="py-2 px-3 font-medium text-right">Compound</th>
                      <th className="py-2 px-3 font-medium">Polarity</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200">
                    {data.sentiment.documents.map((doc) => (
                      <tr key={doc.id}>
                        <td className="py-2.5 px-4">
                          <p className="font-medium text-slate-900">
                            {doc.title}{' '}
                            {doc.isDemo ? (
                              <span className="font-mono text-[10px] text-slate-400">[Demo]</span>
                            ) : null}
                          </p>
                          <p className="text-[11px] text-slate-500 mt-0.5">
                            {doc.positiveHits.length > 0 ? `+ ${doc.positiveHits.slice(0, 3).join(', ')}` : ''}
                            {doc.positiveHits.length > 0 && doc.negativeHits.length > 0 ? ' · ' : ''}
                            {doc.negativeHits.length > 0 ? `- ${doc.negativeHits.slice(0, 3).join(', ')}` : ''}
                          </p>
                        </td>
                        <td className="py-2.5 px-3 text-slate-600 whitespace-nowrap">
                          {doc.department}
                        </td>
                        <td className="py-2.5 px-3 text-right font-mono tabular-nums font-semibold text-slate-900">
                          {doc.compound >= 0 ? `+${doc.compound.toFixed(2)}` : doc.compound.toFixed(2)}
                        </td>
                        <td
                          className={`py-2.5 px-3 font-mono font-semibold uppercase text-[11px] ${
                            doc.label === 'positive'
                              ? 'text-emerald-700'
                              : doc.label === 'negative'
                              ? 'text-red-700'
                              : 'text-slate-600'
                          }`}
                        >
                          {doc.label}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          </div>

          {/* Side-by-Side Extractive vs Abstractive Summary */}
          <div className="bg-white border border-slate-200 rounded-lg p-5 space-y-4">
            <div className="border-b border-slate-200 pb-3">
              <h2 className="text-sm font-semibold text-slate-900">
                Side-by-Side Summarization Comparison — {data.summaries.targetTitle}
              </h2>
              <p className="text-xs text-slate-500 mt-0.5">
                Compare verbatim TextRank extractive sentences (100% local) against Gemini abstractive synthesis.
              </p>
            </div>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-6 text-xs">
              <div className="p-4 bg-slate-50 border border-slate-200 rounded-md space-y-2.5">
                <div className="flex items-center gap-1.5 font-semibold text-slate-900">
                  <FileText className="w-4 h-4 text-slate-700" />
                  <span>TextRank Extractive Summary (From Scratch)</span>
                </div>
                <ol className="list-decimal list-inside space-y-2 text-slate-700 leading-relaxed">
                  {data.summaries.extractiveSentences.map((sent, idx) => (
                    <li key={idx}>{sent}</li>
                  ))}
                </ol>
              </div>
              <div className="p-4 bg-white border border-slate-200 rounded-md space-y-2.5">
                <div className="flex items-center gap-1.5 font-semibold text-slate-900">
                  <Sparkles className="w-4 h-4 text-blue-700" />
                  <span>Gemini Abstractive Summary</span>
                </div>
                <p className="text-slate-700 leading-relaxed whitespace-pre-line">
                  {data.summaries.abstractiveSummary}
                </p>
              </div>
            </div>
          </div>
        </>
      ) : loading ? (
        <div className="bg-white border border-slate-200 rounded-lg py-16 text-center space-y-2">
          <Loader2 className="w-6 h-6 text-blue-700 animate-spin mx-auto" />
          <p className="text-sm font-medium text-slate-900">
            Running K-Means++, PCA 2D, Collapsed Gibbs LDA, and Sentiment Analysis...
          </p>
        </div>
      ) : null}
    </div>
  );
}
