'use client';

import React, { useState } from 'react';
import {
  FlaskConical,
  Play,
  Save,
  ShieldAlert,
  CheckCircle2,
  ArrowUpRight,
  Download,
} from 'lucide-react';
import {
  ResponsiveContainer,
  BarChart,
  Bar,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  Legend,
} from 'recharts';
import { useWorkspace } from '../WorkspaceContext';
import {
  SectionHeader,
  MetricTile,
  EmptyState,
  formatDateTime,
} from '../ui/Primitives';
import {
  EVIDENCE_CLASS_LABELS,
  type ClassifierModelId,
  type ModelEvaluationSummary,
} from '@/lib/types';
import { uploadModelJsonToStorage } from '@/lib/firebase';

export function ModelLabView() {
  const {
    can,
    institutionConfig,
    updateInstitutionConfig,
    trainingSamples,
    firebaseUser,
    notify,
    recordAuditEvent,
  } = useWorkspace();

  const [evaluations, setEvaluations] = useState<ModelEvaluationSummary[]>([]);
  const [selectedMatrixModel, setSelectedMatrixModel] = useState<ClassifierModelId>(
    institutionConfig.activeModelId
  );
  const [serializedJson, setSerializedJson] = useState<Record<string, unknown> | null>(null);
  const [datasetMeta, setDatasetMeta] = useState<{
    sampleCount: number;
    syntheticCount: number;
    reviewerCount: number;
    trainedAt: string;
  } | null>(null);
  const [isTraining, setIsTraining] = useState(false);
  const [isSavingModel, setIsSavingModel] = useState(false);
  const [savedModelUrl, setSavedModelUrl] = useState<string>('');

  if (!can('manage_ml_models')) {
    return (
      <div className="space-y-6">
        <SectionHeader
          title="ML Model Lab"
          description="Train, evaluate, and govern Don Bosco College's from-scratch NAAC document classifiers."
        />
        <EmptyState
          title="Administrator Access Required"
          description="Only IQAC Administrators can train classifiers, adjust confidence thresholds, or toggle Local-Only confidentiality mode."
        />
      </div>
    );
  }

  const handleTrainAll = async () => {
    setIsTraining(true);
    try {
      const response = await fetch('/api/ml/train', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          reviewerSamples: trainingSamples.filter((s) => s.source === 'reviewer'),
        }),
      });
      const data = await response.json();
      if (!response.ok) {
        throw new Error(data.error || 'Training failed.');
      }

      const evals: ModelEvaluationSummary[] = data.evaluations || [];
      setEvaluations(evals);
      setSerializedJson(data.serializedModelJson || null);
      setDatasetMeta({
        sampleCount: data.sampleCount,
        syntheticCount: data.syntheticCount,
        reviewerCount: data.reviewerCount,
        trainedAt: data.trainedAt,
      });

      const activeEval =
        evals.find((e) => e.modelId === institutionConfig.activeModelId) || evals[0];

      if (activeEval) {
        await updateInstitutionConfig(
          {
            lastTrainedAt: data.trainedAt,
            previousMetrics: institutionConfig.latestMetrics,
            latestMetrics: {
              modelId: activeEval.modelId,
              accuracy: activeEval.accuracy,
              macroF1: activeEval.macroF1,
              sampleCount: data.sampleCount,
              trainedAt: data.trainedAt,
            },
          },
          `Trained 4 scratch classifiers on ${data.sampleCount} samples (${data.syntheticCount} synthetic, ${data.reviewerCount} reviewer).`
        );
      }

      await recordAuditEvent(
        'ML_MODELS_TRAINED',
        'model',
        `train-${Date.now()}`,
        `Trained 4 scratch classifiers on ${data.sampleCount} samples (${data.syntheticCount} synthetic, ${data.reviewerCount} reviewer).`
      );
      notify(
        'success',
        `Trained all 4 models with 5-fold CV on ${data.sampleCount} documents (${data.syntheticCount} Synthetic + ${data.reviewerCount} Reviewer).`
      );
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'Training failed.');
    } finally {
      setIsTraining(false);
    }
  };

  const handleSaveModelArtifact = async () => {
    if (!serializedJson) {
      notify('error', 'Run training first to produce a serialized model bundle.');
      return;
    }
    setIsSavingModel(true);
    try {
      const fileName = `accredora-naac-models-${Date.now()}.json`;
      const jsonStr = JSON.stringify(serializedJson);
      if (firebaseUser) {
        const storagePath = await uploadModelJsonToStorage(
          institutionConfig.activeModelId,
          jsonStr,
          true
        );
        if (storagePath) {
          setSavedModelUrl(storagePath);
          await recordAuditEvent(
            'ML_MODEL_SAVED',
            'model',
            fileName,
            `Saved trained model JSON (${Math.round(jsonStr.length / 1024)} KB) to Firebase Storage at ${storagePath}.`
          );
          notify('success', `Saved trained model bundle to Firebase Storage (${storagePath}).`);
        } else {
          notify('info', 'Cloud Storage unavailable; downloading trained model JSON locally instead.');
          const blob = new Blob([jsonStr], { type: 'application/json' });
          const url = URL.createObjectURL(blob);
          const a = document.createElement('a');
          a.href = url;
          a.download = fileName;
          a.click();
          URL.revokeObjectURL(url);
        }
      } else {
        const blob = new Blob([jsonStr], { type: 'application/json' });
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = fileName;
        a.click();
        URL.revokeObjectURL(url);
        notify(
          'info',
          `Exported trained model JSON (${fileName}). Sign in for cloud Storage persistence.`
        );
      }
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'Failed to save model JSON.');
    } finally {
      setIsSavingModel(false);
    }
  };

  const chartData = evaluations.map((e) => ({
    name: e.modelName.replace('Multinomial ', '').replace(' (SGD)', '').replace(' (Pegasos)', ''),
    'Holdout Acc %': Number((e.accuracy * 100).toFixed(1)),
    '5-Fold CV %': Number((e.cvAccuracyMean * 100).toFixed(1)),
    'Macro F1 %': Number((e.macroF1 * 100).toFixed(1)),
  }));

  const inspectedEval =
    evaluations.find((e) => e.modelId === selectedMatrixModel) || evaluations[0] || null;

  const reviewerSampleCount = trainingSamples.filter((s) => s.source === 'reviewer').length;

  return (
    <div className="space-y-6">
      <SectionHeader
        title="ML Model Lab (From-Scratch Classifiers)"
        description="Train and benchmark Multinomial Naive Bayes, Logistic Regression (SGD), Linear SVM (Pegasos), and Cosine k-NN on Don Bosco College NAAC evidence."
        action={
          <div className="flex flex-wrap items-center gap-2">
            {serializedJson ? (
              <button
                type="button"
                onClick={handleSaveModelArtifact}
                disabled={isSavingModel}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-md hover:bg-slate-100 disabled:opacity-50"
              >
                {firebaseUser ? <Save className="w-3.5 h-3.5" /> : <Download className="w-3.5 h-3.5" />}
                {isSavingModel ? 'Saving...' : 'Save Model JSON'}
              </button>
            ) : null}
            <button
              type="button"
              onClick={handleTrainAll}
              disabled={isTraining}
              className="inline-flex items-center gap-2 px-4 py-2 text-xs sm:text-sm font-medium text-white bg-slate-900 rounded-md hover:bg-slate-800 disabled:opacity-50"
            >
              <Play className="w-4 h-4" />
              {isTraining ? 'Training 4 Models + 5-Fold CV...' : 'Train & Evaluate All 4 Models'}
            </button>
          </div>
        }
      />

      {/* Synthetic Dataset Disclosure */}
      <div className="p-3.5 bg-slate-100 border border-slate-300 rounded-md flex items-start gap-2.5 text-xs text-slate-700">
        <FlaskConical className="w-4 h-4 text-slate-700 shrink-0 mt-0.5" />
        <div>
          <span className="font-semibold text-slate-900">Synthetic Base Corpus + Reviewer Corrections:</span>{' '}
          The baseline 450-document corpus in <span className="font-mono">/data/training/dataset.json</span> is marked{' '}
          <span className="font-mono font-semibold text-slate-900">Synthetic</span> (45 samples per class across 10 NAAC document types with a fixed-seed 80/20 split). Reviewer corrections from the Review Queue are appended as{' '}
          <span className="font-mono font-semibold text-slate-900">reviewer</span> samples for retraining.
        </div>
      </div>

      {/* KPI Strip */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-px bg-slate-200 border border-slate-200 rounded-lg overflow-hidden">
        <MetricTile
          label="Active Classifier"
          value={
            institutionConfig.activeModelId === 'naive_bayes'
              ? 'Naive Bayes'
              : institutionConfig.activeModelId === 'logistic_regression'
              ? 'Logistic Reg.'
              : institutionConfig.activeModelId === 'linear_svm'
              ? 'Linear SVM'
              : 'Cosine k-NN'
          }
          detail="Runs server-side before LLM fallback"
        />
        <MetricTile
          label="Confidence Threshold"
          value={`${Math.round(institutionConfig.confidenceThreshold * 100)}%`}
          detail="Below threshold triggers Gemini fallback"
        />
        <MetricTile
          label="Training Corpus"
          value={datasetMeta ? `${datasetMeta.sampleCount}` : `${450 + reviewerSampleCount}`}
          detail={`450 Synthetic + ${reviewerSampleCount} Reviewer`}
        />
        <MetricTile
          label="Privacy Mode"
          value={institutionConfig.confidentialLocalOnly ? 'Local-Only' : 'Hybrid AI'}
          detail={
            institutionConfig.confidentialLocalOnly
              ? 'All Gemini API calls disabled'
              : 'Gemini enabled for fallback & embeddings'
          }
          accent={institutionConfig.confidentialLocalOnly ? 'amber' : 'default'}
        />
      </div>

      {/* Model Governance Controls + Retraining Delta */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        <div className="lg:col-span-2 bg-white border border-slate-200 rounded-lg p-5 space-y-4">
          <div>
            <h2 className="text-sm font-semibold text-slate-900">
              Active Classifier &amp; Fallback Governance
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Select which from-scratch model classifies incoming NAAC evidence.
            </p>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div>
              <label
                htmlFor="active-model-select"
                className="block text-xs font-medium text-slate-700 mb-1.5"
              >
                Active Production Model
              </label>
              <select
                id="active-model-select"
                value={institutionConfig.activeModelId}
                onChange={(e) => {
                  const val = e.target.value as ClassifierModelId;
                  void updateInstitutionConfig(
                    { activeModelId: val },
                    `Set active classifier to ${val}`
                  );
                  setSelectedMatrixModel(val);
                }}
                className="w-full text-sm bg-white border border-slate-300 rounded-md px-3 py-2 text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-600"
              >
                <option value="logistic_regression">Logistic Regression (SGD)</option>
                <option value="linear_svm">Linear SVM (Pegasos)</option>
                <option value="naive_bayes">Multinomial Naive Bayes</option>
                <option value="knn">k-NN (Cosine Similarity)</option>
              </select>
            </div>

            <div>
              <div className="flex items-center justify-between mb-1.5">
                <label
                  htmlFor="confidence-threshold-range"
                  className="text-xs font-medium text-slate-700"
                >
                  LLM Fallback Threshold
                </label>
                <span className="text-xs font-mono font-semibold text-slate-900 tabular-nums">
                  {Math.round(institutionConfig.confidenceThreshold * 100)}%
                </span>
              </div>
              <input
                id="confidence-threshold-range"
                type="range"
                min={35}
                max={95}
                step={5}
                value={Math.round(institutionConfig.confidenceThreshold * 100)}
                onChange={(e) =>
                  void updateInstitutionConfig({
                    confidenceThreshold: Number(e.target.value) / 100,
                  })
                }
                className="w-full accent-slate-900"
              />
              <p className="text-[11px] text-slate-500 mt-1">
                Predictions below {Math.round(institutionConfig.confidenceThreshold * 100)}% confidence fall back to Gemini (marked &quot;LLM fallback&quot;).
              </p>
            </div>
          </div>

          <div className="pt-4 border-t border-slate-200 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="flex items-start gap-2.5">
              <ShieldAlert className="w-4 h-4 text-amber-700 shrink-0 mt-0.5" />
              <div>
                <p className="text-xs font-semibold text-slate-900">
                  Confidential / Local-Only Mode (Disable External LLM Calls)
                </p>
                <p className="text-xs text-slate-600 mt-0.5">
                  When enabled, ACCREDORA runs exclusively on local scratch ML/NLP algorithms (TF-IDF, rule-based NER, RAKE/TextRank) and never sends document text to Gemini.
                </p>
              </div>
            </div>
            <label className="inline-flex items-center gap-2 text-xs font-medium text-slate-900 shrink-0 cursor-pointer">
              <input
                type="checkbox"
                checked={institutionConfig.confidentialLocalOnly}
                onChange={(e) =>
                  void updateInstitutionConfig(
                    { confidentialLocalOnly: e.target.checked },
                    `Set Confidential / Local-Only Mode to ${e.target.checked ? 'ENABLED' : 'DISABLED'}`
                  )
                }
                className="w-4 h-4 rounded border-slate-300 text-slate-900 focus:ring-blue-600"
              />
              <span>Local-Only Mode</span>
            </label>
          </div>
        </div>

        <div className="bg-white border border-slate-200 rounded-lg p-5 space-y-3">
          <div>
            <h2 className="text-sm font-semibold text-slate-900">Before vs After Retraining</h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Tracks metric deltas as reviewer corrections accumulate.
            </p>
          </div>
          {institutionConfig.latestMetrics ? (
            <div className="space-y-3 text-xs">
              <div className="p-3 bg-slate-50 border border-slate-200 rounded-md">
                <p className="text-slate-500">
                  Latest Run ({institutionConfig.latestMetrics.sampleCount} samples)
                </p>
                <p className="text-sm font-semibold text-slate-900 mt-1 tabular-nums">
                  Acc {(institutionConfig.latestMetrics.accuracy * 100).toFixed(1)}% · Macro F1{' '}
                  {(institutionConfig.latestMetrics.macroF1 * 100).toFixed(1)}%
                </p>
                <p className="text-[11px] text-slate-500 mt-0.5">
                  {formatDateTime(institutionConfig.latestMetrics.trainedAt)}
                </p>
              </div>

              {institutionConfig.previousMetrics ? (
                <div className="p-3 bg-white border border-slate-200 rounded-md">
                  <p className="text-slate-500">
                    Previous Run ({institutionConfig.previousMetrics.sampleCount} samples)
                  </p>
                  <p className="text-sm font-medium text-slate-800 mt-1 tabular-nums">
                    Acc {(institutionConfig.previousMetrics.accuracy * 100).toFixed(1)}% · Macro F1{' '}
                    {(institutionConfig.previousMetrics.macroF1 * 100).toFixed(1)}%
                  </p>
                  <p className="text-xs font-medium text-emerald-700 mt-1.5 inline-flex items-center gap-1 tabular-nums">
                    <ArrowUpRight className="w-3.5 h-3.5" />
                    Delta Acc:{' '}
                    {(
                      (institutionConfig.latestMetrics.accuracy -
                        institutionConfig.previousMetrics.accuracy) *
                      100
                    ).toFixed(2)}
                    % · Delta F1:{' '}
                    {(
                      (institutionConfig.latestMetrics.macroF1 -
                        institutionConfig.previousMetrics.macroF1) *
                      100
                    ).toFixed(2)}
                    %
                  </p>
                </div>
              ) : (
                <p className="text-slate-500">
                  Add reviewer corrections from the Review Queue and retrain to compare before vs after performance.
                </p>
              )}

              {savedModelUrl ? (
                <p className="text-[11px] text-emerald-700 flex items-center gap-1">
                  <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
                  Saved in Firebase Storage
                </p>
              ) : null}
            </div>
          ) : (
            <p className="text-xs text-slate-500">
              Click &quot;Train &amp; Evaluate All 4 Models&quot; to run 5-fold cross-validation and record baseline metrics.
            </p>
          )}
        </div>
      </div>

      {/* Evaluation Results */}
      {evaluations.length === 0 ? (
        <EmptyState
          title="Models Not Yet Benchmarked in This Session"
          description="Train all four from-scratch algorithms (Multinomial Naive Bayes, Logistic Regression SGD, Pegasos Linear SVM, Cosine k-NN) to inspect live 5-fold CV charts and confusion matrices."
          actionLabel={isTraining ? 'Training...' : 'Run Training & 5-Fold CV'}
          onAction={handleTrainAll}
        />
      ) : (
        <>
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            <div className="bg-white border border-slate-200 rounded-lg p-5">
              <h2 className="text-sm font-semibold text-slate-900">
                Model Comparison (Holdout vs 5-Fold CV vs Macro F1)
              </h2>
              <p className="text-xs text-slate-500 mt-0.5 mb-4">
                Percentage scores across all four scratch implementations.
              </p>
              <div className="h-72 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={chartData} margin={{ top: 10, right: 12, left: -12, bottom: 5 }}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                    <XAxis dataKey="name" tick={{ fontSize: 11, fill: '#475569' }} />
                    <YAxis domain={[0, 100]} tick={{ fontSize: 11, fill: '#475569' }} />
                    <Tooltip
                      contentStyle={{
                        backgroundColor: '#ffffff',
                        borderColor: '#cbd5e1',
                        fontSize: '12px',
                      }}
                    />
                    <Legend wrapperStyle={{ fontSize: '11px' }} />
                    <Bar dataKey="Holdout Acc %" fill="#0f172a" radius={[2, 2, 0, 0]} />
                    <Bar dataKey="5-Fold CV %" fill="#2563eb" radius={[2, 2, 0, 0]} />
                    <Bar dataKey="Macro F1 %" fill="#059669" radius={[2, 2, 0, 0]} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </div>

            <div className="bg-white border border-slate-200 rounded-lg overflow-hidden">
              <div className="p-5 border-b border-slate-200">
                <h2 className="text-sm font-semibold text-slate-900">
                  All-Model Benchmark Summary
                </h2>
                <p className="text-xs text-slate-500 mt-0.5">
                  Click any row to inspect its confusion matrix and per-class F1 breakdown.
                </p>
              </div>
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse text-xs">
                  <thead>
                    <tr className="border-b border-slate-200 bg-slate-50 text-slate-600">
                      <th className="py-2.5 px-4 font-medium">Model</th>
                      <th className="py-2.5 px-3 font-medium text-right">Accuracy</th>
                      <th className="py-2.5 px-3 font-medium text-right">5-Fold CV</th>
                      <th className="py-2.5 px-3 font-medium text-right">Macro F1</th>
                      <th className="py-2.5 px-3 font-medium text-right">Time</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200">
                    {evaluations.map((ev) => {
                      const isSelected = inspectedEval?.modelId === ev.modelId;
                      const isActive = institutionConfig.activeModelId === ev.modelId;
                      return (
                        <tr
                          key={ev.modelId}
                          onClick={() => setSelectedMatrixModel(ev.modelId)}
                          className={`cursor-pointer transition-colors ${
                            isSelected ? 'bg-blue-50/70' : 'hover:bg-slate-50'
                          }`}
                        >
                          <td className="py-2.5 px-4 font-medium text-slate-900">
                            {ev.modelName}
                            {isActive ? (
                              <span className="ml-2 text-[10px] font-mono uppercase text-blue-700">
                                [Active]
                              </span>
                            ) : null}
                          </td>
                          <td className="py-2.5 px-3 text-right font-mono tabular-nums text-slate-900">
                            {(ev.accuracy * 100).toFixed(1)}%
                          </td>
                          <td className="py-2.5 px-3 text-right font-mono tabular-nums text-slate-700">
                            {(ev.cvAccuracyMean * 100).toFixed(1)}% ±{' '}
                            {(ev.cvAccuracyStd * 100).toFixed(1)}
                          </td>
                          <td className="py-2.5 px-3 text-right font-mono tabular-nums text-slate-900">
                            {(ev.macroF1 * 100).toFixed(1)}%
                          </td>
                          <td className="py-2.5 px-3 text-right font-mono tabular-nums text-slate-500">
                            {ev.trainTimeMs}ms
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </div>
          </div>

          {inspectedEval ? (
            <div className="grid grid-cols-1 xl:grid-cols-2 gap-6">
              <div className="bg-white border border-slate-200 rounded-lg overflow-hidden">
                <div className="p-5 border-b border-slate-200">
                  <h2 className="text-sm font-semibold text-slate-900">
                    Per-Class Metrics — {inspectedEval.modelName}
                  </h2>
                  <p className="text-xs text-slate-500 mt-0.5">
                    80/20 holdout evaluation across all 10 NAAC document classes.
                  </p>
                </div>
                <div className="overflow-x-auto">
                  <table className="w-full text-left border-collapse text-xs">
                    <thead>
                      <tr className="border-b border-slate-200 bg-slate-50 text-slate-600">
                        <th className="py-2 px-4 font-medium">Document Class</th>
                        <th className="py-2 px-3 font-medium text-right">Precision</th>
                        <th className="py-2 px-3 font-medium text-right">Recall</th>
                        <th className="py-2 px-3 font-medium text-right">F1</th>
                        <th className="py-2 px-3 font-medium text-right">Support</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-200">
                      {inspectedEval.perClass.map((row) => (
                        <tr key={row.label}>
                          <td className="py-2 px-4 text-slate-900 font-medium">
                            {EVIDENCE_CLASS_LABELS[row.label]}
                          </td>
                          <td className="py-2 px-3 text-right font-mono tabular-nums text-slate-700">
                            {(row.precision * 100).toFixed(1)}%
                          </td>
                          <td className="py-2 px-3 text-right font-mono tabular-nums text-slate-700">
                            {(row.recall * 100).toFixed(1)}%
                          </td>
                          <td className="py-2 px-3 text-right font-mono tabular-nums font-semibold text-slate-900">
                            {(row.f1 * 100).toFixed(1)}%
                          </td>
                          <td className="py-2 px-3 text-right font-mono tabular-nums text-slate-500">
                            {row.support}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>

              <div className="bg-white border border-slate-200 rounded-lg p-5">
                <h2 className="text-sm font-semibold text-slate-900">
                  Confusion Matrix — {inspectedEval.modelName}
                </h2>
                <p className="text-xs text-slate-500 mt-0.5 mb-3">
                  Rows = Actual Class, Columns = Predicted Class (diagonal highlights correct predictions).
                </p>
                <div className="overflow-x-auto">
                  <table className="w-full border-collapse text-[11px] font-mono tabular-nums">
                    <thead>
                      <tr>
                        <th className="p-1.5 text-left text-slate-500 border-b border-slate-200">
                          Actual \ Pred
                        </th>
                        {inspectedEval.classes.map((cls, idx) => (
                          <th
                            key={cls}
                            title={EVIDENCE_CLASS_LABELS[cls]}
                            className="p-1.5 text-center text-slate-600 border-b border-slate-200"
                          >
                            C{idx + 1}
                          </th>
                        ))}
                      </tr>
                    </thead>
                    <tbody>
                      {inspectedEval.confusionMatrix.map((row, rIdx) => (
                        <tr key={inspectedEval.classes[rIdx]}>
                          <td className="p-1.5 text-slate-700 border-b border-slate-100 whitespace-nowrap font-sans">
                            <span className="font-mono text-slate-400 mr-1">C{rIdx + 1}</span>
                            {EVIDENCE_CLASS_LABELS[inspectedEval.classes[rIdx]].split(' ')[0]}
                          </td>
                          {row.map((val, cIdx) => {
                            const isDiag = rIdx === cIdx;
                            const bg =
                              val === 0
                                ? 'bg-white text-slate-300'
                                : isDiag
                                ? 'bg-emerald-100 text-emerald-900 font-semibold'
                                : 'bg-red-100 text-red-900 font-semibold';
                            return (
                              <td
                                key={`${rIdx}-${cIdx}`}
                                className={`p-1.5 text-center border border-slate-100 ${bg}`}
                              >
                                {val}
                              </td>
                            );
                          })}
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            </div>
          ) : null}
        </>
      )}
    </div>
  );
}
