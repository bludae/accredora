/**
 * Classification Evaluation & Stratified K-Fold Cross-Validation (from scratch)
 *
 * Computes:
 * - Overall Accuracy
 * - Confusion Matrix (rows = true class, columns = predicted class)
 * - Per-class Precision, Recall, F1-score, Support
 * - Macro-averaged Precision, Recall, F1-score
 * - Stratified k-fold cross-validation splits (default 5 folds)
 */

import { createSeededRng, seededShuffle } from './rng';
import type { EvidenceDocumentClass, PerClassMetric } from '@/lib/types';

export interface ClassificationMetricsResult {
  accuracy: number;
  macroPrecision: number;
  macroRecall: number;
  macroF1: number;
  perClass: PerClassMetric[];
  confusionMatrix: number[][];
  classes: EvidenceDocumentClass[];
}

export function computeClassificationMetrics(
  yTrue: readonly EvidenceDocumentClass[],
  yPred: readonly EvidenceDocumentClass[],
  classes: readonly EvidenceDocumentClass[]
): ClassificationMetricsResult {
  const n = Math.min(yTrue.length, yPred.length);
  const classToIdx = new Map(classes.map((c, idx) => [c, idx]));
  const k = classes.length;
  const matrix = Array.from({ length: k }, () => new Array<number>(k).fill(0));

  let correct = 0;
  for (let i = 0; i < n; i++) {
    const tIdx = classToIdx.get(yTrue[i]);
    const pIdx = classToIdx.get(yPred[i]);
    if (tIdx !== undefined && pIdx !== undefined) {
      matrix[tIdx][pIdx] += 1;
      if (tIdx === pIdx) correct += 1;
    }
  }

  const perClass: PerClassMetric[] = [];
  let sumP = 0;
  let sumR = 0;
  let sumF1 = 0;
  let activeClasses = 0;

  for (let c = 0; c < k; c++) {
    const tp = matrix[c][c];
    let support = 0;
    let predictedTotal = 0;
    for (let j = 0; j < k; j++) {
      support += matrix[c][j];
      predictedTotal += matrix[j][c];
    }

    const precision = predictedTotal > 0 ? tp / predictedTotal : 0;
    const recall = support > 0 ? tp / support : 0;
    const f1 = precision + recall > 0 ? (2 * precision * recall) / (precision + recall) : 0;

    perClass.push({
      label: classes[c],
      precision: Number(precision.toFixed(4)),
      recall: Number(recall.toFixed(4)),
      f1: Number(f1.toFixed(4)),
      support,
    });

    if (support > 0) {
      sumP += precision;
      sumR += recall;
      sumF1 += f1;
      activeClasses += 1;
    }
  }

  const denom = Math.max(1, activeClasses);
  return {
    accuracy: n > 0 ? Number((correct / n).toFixed(4)) : 0,
    macroPrecision: Number((sumP / denom).toFixed(4)),
    macroRecall: Number((sumR / denom).toFixed(4)),
    macroF1: Number((sumF1 / denom).toFixed(4)),
    perClass,
    confusionMatrix: matrix,
    classes: classes.slice(),
  };
}

/**
 * Generates deterministic stratified k-fold index assignments so every class
 * has balanced representation across all folds.
 */
export function buildStratifiedKFolds<TLabel extends string>(
  labels: readonly TLabel[],
  k = 5,
  seed = 42
): Array<{ trainIndices: number[]; testIndices: number[] }> {
  const rng = createSeededRng(seed);
  const byClass = new Map<TLabel, number[]>();
  labels.forEach((lbl, idx) => {
    const arr = byClass.get(lbl);
    if (arr) arr.push(idx);
    else byClass.set(lbl, [idx]);
  });

  const foldBuckets: number[][] = Array.from({ length: k }, () => []);

  for (const [, indices] of Array.from(byClass.entries()).sort((a, b) =>
    a[0].localeCompare(b[0])
  )) {
    const shuffled = seededShuffle(indices, rng);
    shuffled.forEach((docIdx, pos) => {
      foldBuckets[pos % k].push(docIdx);
    });
  }

  return foldBuckets.map((testIndices, foldIdx) => {
    const trainIndices: number[] = [];
    for (let f = 0; f < k; f++) {
      if (f !== foldIdx) trainIndices.push(...foldBuckets[f]);
    }
    return { trainIndices, testIndices };
  });
}

export function meanAndStd(values: readonly number[]): { mean: number; std: number } {
  if (values.length === 0) return { mean: 0, std: 0 };
  const mean = values.reduce((acc, v) => acc + v, 0) / values.length;
  const variance =
    values.reduce((acc, v) => acc + (v - mean) * (v - mean), 0) / values.length;
  return {
    mean: Number(mean.toFixed(4)),
    std: Number(Math.sqrt(variance).toFixed(4)),
  };
}
