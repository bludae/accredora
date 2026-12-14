/**
 * Isolation Forest + Rule-Based Evidence Quality Anomaly Detection (from scratch)
 *
 * Implements Liu, Ting & Zhou (2008) Isolation Forest:
 * - Builds an ensemble of random binary partitioning trees (iTrees) over 4 numeric
 *   document quality features:
 *     [textLength, dateGapDays, missingEntitiesCount, ocrConfidence]
 * - Anomalies isolate closer to the root -> shorter average path length E(h(x)).
 * - Normalized anomaly score: s(x, n) = 2^(-E(h(x)) / c(n)) in (0, 1], where
 *   c(n) = 2*H(n-1) - 2*(n-1)/n is the average unsuccessful BST search length.
 *
 * Combines Isolation Forest scores with deterministic NAAC quality rule checks
 * (future dates, >14-day EXIF-to-event date mismatch, empty/short text, low OCR
 * confidence) to produce clear, actionable plain-language reasons.
 */

import { createSeededRng, seededShuffle } from './rng';

export type QualityFeatureVector = [number, number, number, number];

interface IsolationNode {
  splitFeature: number;
  splitValue: number;
  left: IsolationNode | null;
  right: IsolationNode | null;
  size: number;
}

/**
 * Average path length of unsuccessful search in a Binary Search Tree of size n.
 */
function harmonicAdjustment(n: number): number {
  if (n <= 1) return 0;
  if (n === 2) return 1;
  const eulerMascheroni = 0.5772156649;
  const harmonic = Math.log(n - 1) + eulerMascheroni;
  return 2 * harmonic - (2 * (n - 1)) / n;
}

function buildITree(
  data: readonly QualityFeatureVector[],
  currentDepth: number,
  maxDepth: number,
  rng: () => number
): IsolationNode {
  if (currentDepth >= maxDepth || data.length <= 1) {
    return { splitFeature: -1, splitValue: 0, left: null, right: null, size: data.length };
  }

  const dims = data[0].length;
  // Find features with non-zero variance
  const validDims: number[] = [];
  const mins = new Array<number>(dims);
  const maxs = new Array<number>(dims);

  for (let d = 0; d < dims; d++) {
    let mn = Infinity;
    let mx = -Infinity;
    for (let i = 0; i < data.length; i++) {
      const v = data[i][d];
      if (v < mn) mn = v;
      if (v > mx) mx = v;
    }
    mins[d] = mn;
    maxs[d] = mx;
    if (mx > mn) validDims.push(d);
  }

  if (validDims.length === 0) {
    return { splitFeature: -1, splitValue: 0, left: null, right: null, size: data.length };
  }

  const splitFeature = validDims[Math.floor(rng() * validDims.length)];
  const splitValue =
    mins[splitFeature] + rng() * (maxs[splitFeature] - mins[splitFeature]);

  const leftData: QualityFeatureVector[] = [];
  const rightData: QualityFeatureVector[] = [];
  for (const row of data) {
    if (row[splitFeature] < splitValue) leftData.push(row);
    else rightData.push(row);
  }

  if (leftData.length === 0 || rightData.length === 0) {
    return { splitFeature: -1, splitValue: 0, left: null, right: null, size: data.length };
  }

  return {
    splitFeature,
    splitValue,
    left: buildITree(leftData, currentDepth + 1, maxDepth, rng),
    right: buildITree(rightData, currentDepth + 1, maxDepth, rng),
    size: data.length,
  };
}

function pathLength(
  point: QualityFeatureVector,
  node: IsolationNode,
  currentDepth: number
): number {
  if (node.splitFeature === -1 || !node.left || !node.right) {
    return currentDepth + harmonicAdjustment(node.size);
  }
  if (point[node.splitFeature] < node.splitValue) {
    return pathLength(point, node.left, currentDepth + 1);
  }
  return pathLength(point, node.right, currentDepth + 1);
}

export class IsolationForest {
  private trees: IsolationNode[] = [];
  private sampleSize = 64;
  private readonly numTrees: number;
  private readonly seed: number;

  constructor(options: { numTrees?: number; sampleSize?: number; seed?: number } = {}) {
    this.numTrees = options.numTrees ?? 60;
    this.sampleSize = options.sampleSize ?? 64;
    this.seed = options.seed ?? 42;
  }

  public fit(data: readonly QualityFeatureVector[]): this {
    this.trees = [];
    if (data.length === 0) return this;
    const rng = createSeededRng(this.seed);
    const effectiveSample = Math.min(this.sampleSize, data.length);
    this.sampleSize = effectiveSample;
    const maxDepth = Math.max(1, Math.ceil(Math.log2(effectiveSample)));

    for (let t = 0; t < this.numTrees; t++) {
      const sub = seededShuffle(data, rng).slice(0, effectiveSample);
      this.trees.push(buildITree(sub, 0, maxDepth, rng));
    }
    return this;
  }

  public scoreOne(point: QualityFeatureVector): number {
    if (this.trees.length === 0 || this.sampleSize <= 1) return 0.5;
    let totalPath = 0;
    for (const tree of this.trees) {
      totalPath += pathLength(point, tree, 0);
    }
    const avgPath = totalPath / this.trees.length;
    const c = harmonicAdjustment(this.sampleSize);
    if (c <= 0) return 0.5;
    return Number(Math.pow(2, -avgPath / c).toFixed(4));
  }
}

export interface QualityAnomalyInput {
  textLength: number;
  normalizedDates?: string[];
  exifDate?: string;
  ocrConfidence?: number;
  missingEntitiesCount: number;
  referenceDateIso?: string;
}

export interface QualityAnomalyResult {
  anomalyScore: number;
  isAnomaly: boolean;
  reasons: string[];
  features: QualityFeatureVector;
}

function diffDays(isoA: string, isoB: string): number {
  const a = Date.parse(isoA);
  const b = Date.parse(isoB);
  if (Number.isNaN(a) || Number.isNaN(b)) return 0;
  return Math.round(Math.abs(a - b) / (1000 * 60 * 60 * 24));
}

export function extractQualityFeatures(input: QualityAnomalyInput): {
  features: QualityFeatureVector;
  ruleReasons: string[];
} {
  const reasons: string[] = [];
  const todayIso = input.referenceDateIso || new Date().toISOString().slice(0, 10);
  const todayMs = Date.parse(todayIso);

  // Check future dates (> 1 day ahead of reference date)
  let maxFutureDays = 0;
  if (Array.isArray(input.normalizedDates)) {
    for (const d of input.normalizedDates) {
      const ms = Date.parse(d);
      if (!Number.isNaN(ms) && ms > todayMs + 86400000) {
        const ahead = Math.round((ms - todayMs) / 86400000);
        if (ahead > maxFutureDays) maxFutureDays = ahead;
      }
    }
  }
  if (maxFutureDays > 0) {
    reasons.push(
      `Document contains a future date (${maxFutureDays} days ahead of today). Verify the recorded event date.`
    );
  }

  // Check EXIF capture date vs document event date gap (> 14 days)
  let dateGapDays = 0;
  if (input.exifDate && Array.isArray(input.normalizedDates) && input.normalizedDates.length > 0) {
    const gaps = input.normalizedDates.map((d) => diffDays(input.exifDate!, d));
    dateGapDays = Math.min(...gaps);
    if (dateGapDays > 14) {
      reasons.push(
        `Photo EXIF capture date (${input.exifDate.slice(0, 10)}) differs by ${dateGapDays} days from the extracted event date (> 14 days).`
      );
    }
  }

  // Very short / empty text
  if (input.textLength < 35) {
    reasons.push(
      `Very short or empty extracted text (${input.textLength} characters). Evidence may be illegible or incomplete.`
    );
  }

  // Low OCR confidence
  const ocrConf = typeof input.ocrConfidence === 'number' ? input.ocrConfidence : 95;
  if (typeof input.ocrConfidence === 'number' && input.ocrConfidence > 0 && input.ocrConfidence < 55) {
    reasons.push(
      `Low OCR recognition confidence (${input.ocrConfidence}%). Please verify scanned text manually.`
    );
  }

  // Missing core NAAC entities
  if (input.missingEntitiesCount >= 4) {
    reasons.push(
      'Missing key NAAC provenance entities (date, venue, people, or department not detected in text).'
    );
  }

  return {
    features: [
      input.textLength,
      Math.max(dateGapDays, maxFutureDays),
      input.missingEntitiesCount,
      ocrConf,
    ],
    ruleReasons: reasons,
  };
}

/**
 * Evaluate a target artifact against baseline repository feature vectors using
 * Isolation Forest + deterministic quality rules.
 */
export function evaluateEvidenceQualityAnomalies(
  target: QualityAnomalyInput,
  baselineCorpus: readonly QualityFeatureVector[]
): QualityAnomalyResult {
  const { features, ruleReasons } = extractQualityFeatures(target);

  // Anchor with realistic normal NAAC document profiles when corpus is small
  const syntheticNormals: QualityFeatureVector[] = [
    [1400, 0, 1, 95],
    [2200, 1, 0, 96],
    [950, 2, 1, 92],
    [1850, 0, 1, 94],
    [1200, 3, 2, 90],
    [2600, 0, 0, 98],
    [1600, 1, 1, 95],
    [1100, 0, 1, 93],
  ];

  const fitSet = [...baselineCorpus, ...syntheticNormals, features];
  const forest = new IsolationForest({ numTrees: 60, sampleSize: Math.min(64, fitSet.length), seed: 42 });
  forest.fit(fitSet);

  const anomalyScore = forest.scoreOne(features);
  const reasons = ruleReasons.slice();

  if (anomalyScore >= 0.65 && reasons.length === 0) {
    reasons.push(
      `Isolation Forest flagged unusual document profile (score ${(anomalyScore * 100).toFixed(0)}%) compared to typical college evidence.`
    );
  }

  return {
    anomalyScore,
    isAnomaly: anomalyScore >= 0.65 || reasons.length > 0,
    reasons,
    features,
  };
}
