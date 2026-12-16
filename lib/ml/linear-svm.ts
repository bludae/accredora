/**
 * One-vs-Rest Linear Support Vector Machine via Pegasos (from scratch)
 *
 * Implements Shalev-Shwartz et al. (2011) Primal Estimated sub-GrAdient SOlver
 * for SVM (Pegasos) for each binary one-vs-rest classifier c in {1..K}:
 *   Objective: (lambda / 2) * ||w_c||^2 + (1 / N) * sum_i w_i * max(0, 1 - y_i * (w_c . x_i + b_c))
 *
 * Uses class-balanced positive weighting for 1-vs-Rest stability across 10 classes,
 * damped Pegasos step size eta_t = 1 / (lambda * (t + t0)), and L2 ball projection.
 * Multi-class margins are calibrated into probability-like confidence scores via
 * softmax over margins. Explainability surfaces positive feature weights x_i * w_c*[i].
 */

import { createSeededRng, seededShuffle } from './rng';
import type { SparseVector } from './tfidf';
import type { ClassificationPrediction } from './naive-bayes';

export interface LinearSvmConfig {
  lambda?: number;
  epochs?: number;
  seed?: number;
}

export interface SerializedLinearSvm {
  classes: string[];
  weights: number[][];
  biases: number[];
  vocabSize: number;
  lambda: number;
}

export class PegasosLinearSvm<TLabel extends string = string> {
  public classes: TLabel[] = [];
  public weights: number[][] = [];
  public biases: number[] = [];
  public vocabSize = 0;

  private readonly lambda: number;
  private readonly epochs: number;
  private readonly seed: number;

  constructor(config: LinearSvmConfig = {}) {
    this.lambda = config.lambda ?? 1e-4;
    this.epochs = config.epochs ?? 25;
    this.seed = config.seed ?? 42;
  }

  public fit(vectors: readonly SparseVector[], labels: readonly TLabel[], vocabSize: number): this {
    const classSet = Array.from(new Set(labels)).sort() as TLabel[];
    this.classes = classSet;
    this.vocabSize = vocabSize;
    const nClasses = classSet.length;

    this.weights = [];
    this.biases = [];

    const maxNorm = 1 / Math.sqrt(this.lambda);
    const order = vectors.map((_, idx) => idx);
    // Warm-start offset prevents huge 1/(lambda*1) initial jumps
    const t0 = Math.max(50, Math.round(1 / (this.lambda * 5)));

    for (let c = 0; c < nClasses; c++) {
      const targetClass = classSet[c];
      const w = new Array<number>(vocabSize).fill(0);
      let b = 0;
      const rng = createSeededRng(this.seed + c * 97);
      let t = 0;

      // Class-balanced cost weighting so 1-vs-(K-1) doesn't collapse to all-negative
      let posCount = 0;
      for (let i = 0; i < labels.length; i++) {
        if (labels[i] === targetClass) posCount++;
      }
      const negCount = Math.max(1, labels.length - posCount);
      const posWeight = posCount > 0 ? Math.min(nClasses, negCount / posCount) : 1;

      for (let epoch = 0; epoch < this.epochs; epoch++) {
        const shuffled = seededShuffle(order, rng);
        for (const idx of shuffled) {
          t += 1;
          const stepIdx = t + t0;
          const eta = 1 / (this.lambda * stepIdx);
          const vec = vectors[idx];
          const isPos = labels[idx] === targetClass;
          const y = isPos ? 1 : -1;
          const sampleWeight = isPos ? posWeight : 1;

          // Margin y * (w . x + b)
          let dot = b;
          for (let k = 0; k < vec.indices.length; k++) {
            dot += w[vec.indices[k]] * vec.values[k];
          }

          // L2 weight decay step on active features
          const decay = Math.max(0.9, 1 - eta * this.lambda);
          for (let k = 0; k < vec.indices.length; k++) {
            w[vec.indices[k]] *= decay;
          }

          // Hinge-loss subgradient update when margin < 1
          if (y * dot < 1) {
            const step = Math.min(0.8, eta * sampleWeight) * y;
            for (let k = 0; k < vec.indices.length; k++) {
              w[vec.indices[k]] += step * vec.values[k];
            }
            b += step * 0.1;
          }
        }

        // Epoch-end L2 ball projection to preserve Pegasos convergence guarantee
        let normSq = 0;
        for (let f = 0; f < vocabSize; f++) normSq += w[f] * w[f];
        const norm = Math.sqrt(normSq);
        if (norm > maxNorm) {
          const scale = maxNorm / norm;
          for (let f = 0; f < vocabSize; f++) w[f] *= scale;
        }
      }

      this.weights.push(w);
      this.biases.push(b);
    }

    return this;
  }

  public predictOne(
    vec: SparseVector,
    vocabulary?: readonly string[]
  ): ClassificationPrediction<TLabel> {
    const nClasses = this.classes.length;
    const margins = new Array<number>(nClasses);

    for (let c = 0; c < nClasses; c++) {
      let score = this.biases[c];
      const w = this.weights[c];
      for (let k = 0; k < vec.indices.length; k++) {
        const fIdx = vec.indices[k];
        if (fIdx < w.length) {
          score += w[fIdx] * vec.values[k];
        }
      }
      margins[c] = score;
    }

    // Calibrate margins to probabilities via scaled softmax (beta = 2.0)
    const beta = 2.0;
    const maxM = Math.max(...margins);
    const exps = margins.map((m) => Math.exp((m - maxM) * beta));
    const sumExp = exps.reduce((acc, v) => acc + v, 0) || 1;
    const probs = exps.map((v) => v / sumExp);

    let bestIdx = 0;
    for (let c = 1; c < nClasses; c++) {
      if (margins[c] > margins[bestIdx]) bestIdx = c;
    }

    const scores: Record<string, number> = {};
    for (let c = 0; c < nClasses; c++) {
      scores[this.classes[c]] = Number(probs[c].toFixed(4));
    }

    const topContributingWords: Array<{ word: string; weight: number }> = [];
    if (vocabulary && vec.indices.length > 0) {
      const w = this.weights[bestIdx];
      const contribs: Array<{ word: string; weight: number }> = [];
      for (let k = 0; k < vec.indices.length; k++) {
        const fIdx = vec.indices[k];
        const word = vocabulary[fIdx];
        if (!word) continue;
        const contrib = w[fIdx] * vec.values[k];
        if (contrib > 0) {
          contribs.push({ word: word.replace('_', ' '), weight: Number(contrib.toFixed(4)) });
        }
      }
      contribs.sort((a, b) => b.weight - a.weight);
      topContributingWords.push(...contribs.slice(0, 6));
    }

    return {
      label: this.classes[bestIdx],
      confidence: Number(probs[bestIdx].toFixed(4)),
      scores,
      topContributingWords,
    };
  }

  public predict(vectors: readonly SparseVector[], vocabulary?: readonly string[]): TLabel[] {
    return vectors.map((v) => this.predictOne(v, vocabulary).label);
  }

  public toJSON(): SerializedLinearSvm {
    return {
      classes: this.classes,
      weights: this.weights,
      biases: this.biases,
      vocabSize: this.vocabSize,
      lambda: this.lambda,
    };
  }

  public static fromJSON<TLabel extends string = string>(
    data: SerializedLinearSvm
  ): PegasosLinearSvm<TLabel> {
    const model = new PegasosLinearSvm<TLabel>({ lambda: data.lambda });
    model.classes = data.classes.slice() as TLabel[];
    model.weights = data.weights.map((row) => row.slice());
    model.biases = data.biases.slice();
    model.vocabSize = data.vocabSize;
    return model;
  }
}
