/**
 * Multinomial Logistic Regression via Stochastic Gradient Descent (from scratch)
 *
 * Optimizes L2-regularized cross-entropy loss across K classes:
 *   L(W, b) = -sum_d log softmax(W * x_d + b)_{y_d} + (lambda / 2) * ||W||_F^2
 *
 * Updates use decaying learning rate eta_t = eta_0 / (1 + decay * epoch) with
 * deterministic seeded shuffling so every run is reproducible.
 *
 * Explainability: Each active feature's contribution is x_i * W[c*, i].
 */

import { createSeededRng, seededShuffle } from './rng';
import type { SparseVector } from './tfidf';
import type { ClassificationPrediction } from './naive-bayes';

export interface LogisticRegressionConfig {
  learningRate?: number;
  lambda?: number;
  epochs?: number;
  seed?: number;
}

export interface SerializedLogisticRegression {
  classes: string[];
  weights: number[][]; // [classIdx][vocabIdx]
  biases: number[];
  vocabSize: number;
}

export class MultinomialLogisticRegression<TLabel extends string = string> {
  public classes: TLabel[] = [];
  public weights: number[][] = [];
  public biases: number[] = [];
  public vocabSize = 0;

  private readonly learningRate: number;
  private readonly lambda: number;
  private readonly epochs: number;
  private readonly seed: number;

  constructor(config: LogisticRegressionConfig = {}) {
    this.learningRate = config.learningRate ?? 1.2;
    this.lambda = config.lambda ?? 1e-4;
    this.epochs = config.epochs ?? 35;
    this.seed = config.seed ?? 42;
  }

  private softmax(logits: readonly number[]): number[] {
    const maxLogit = Math.max(...logits);
    const exps = logits.map((v) => Math.exp(v - maxLogit));
    const sum = exps.reduce((acc, v) => acc + v, 0) || 1;
    return exps.map((v) => v / sum);
  }

  public fit(vectors: readonly SparseVector[], labels: readonly TLabel[], vocabSize: number): this {
    const classSet = Array.from(new Set(labels)).sort() as TLabel[];
    this.classes = classSet;
    this.vocabSize = vocabSize;
    const classToIdx = new Map(classSet.map((c, i) => [c, i]));
    const nClasses = classSet.length;

    this.weights = classSet.map(() => new Array<number>(vocabSize).fill(0));
    this.biases = new Array<number>(nClasses).fill(0);

    const rng = createSeededRng(this.seed);
    const order = vectors.map((_, idx) => idx);

    for (let epoch = 0; epoch < this.epochs; epoch++) {
      const shuffled = seededShuffle(order, rng);
      const lr = this.learningRate / (1 + 0.08 * epoch);

      for (const idx of shuffled) {
        const vec = vectors[idx];
        const yTrue = classToIdx.get(labels[idx])!;

        // Forward pass: logits_c = b_c + W_c . x
        const logits = new Array<number>(nClasses);
        for (let c = 0; c < nClasses; c++) {
          let sum = this.biases[c];
          const wRow = this.weights[c];
          for (let k = 0; k < vec.indices.length; k++) {
            sum += wRow[vec.indices[k]] * vec.values[k];
          }
          logits[c] = sum;
        }

        const probs = this.softmax(logits);

        // Sparse SGD update with L2 weight decay on active features
        for (let c = 0; c < nClasses; c++) {
          const error = probs[c] - (c === yTrue ? 1 : 0);
          this.biases[c] -= lr * error;
          const wRow = this.weights[c];
          for (let k = 0; k < vec.indices.length; k++) {
            const fIdx = vec.indices[k];
            const grad = error * vec.values[k] + this.lambda * wRow[fIdx];
            wRow[fIdx] -= lr * grad;
          }
        }
      }
    }

    return this;
  }

  public predictOne(
    vec: SparseVector,
    vocabulary?: readonly string[]
  ): ClassificationPrediction<TLabel> {
    const nClasses = this.classes.length;
    const logits = new Array<number>(nClasses);

    for (let c = 0; c < nClasses; c++) {
      let sum = this.biases[c];
      const wRow = this.weights[c];
      for (let k = 0; k < vec.indices.length; k++) {
        const fIdx = vec.indices[k];
        if (fIdx < wRow.length) {
          sum += wRow[fIdx] * vec.values[k];
        }
      }
      logits[c] = sum;
    }

    const probs = this.softmax(logits);
    let bestIdx = 0;
    for (let c = 1; c < nClasses; c++) {
      if (probs[c] > probs[bestIdx]) bestIdx = c;
    }

    const scores: Record<string, number> = {};
    for (let c = 0; c < nClasses; c++) {
      scores[this.classes[c]] = Number(probs[c].toFixed(4));
    }

    const topContributingWords: Array<{ word: string; weight: number }> = [];
    if (vocabulary && vec.indices.length > 0) {
      const wRow = this.weights[bestIdx];
      const contribs: Array<{ word: string; weight: number }> = [];
      for (let k = 0; k < vec.indices.length; k++) {
        const fIdx = vec.indices[k];
        const word = vocabulary[fIdx];
        if (!word) continue;
        const contrib = wRow[fIdx] * vec.values[k];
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

  public toJSON(): SerializedLogisticRegression {
    return {
      classes: this.classes,
      weights: this.weights,
      biases: this.biases,
      vocabSize: this.vocabSize,
    };
  }

  public static fromJSON<TLabel extends string = string>(
    data: SerializedLogisticRegression
  ): MultinomialLogisticRegression<TLabel> {
    const model = new MultinomialLogisticRegression<TLabel>();
    model.classes = data.classes.slice() as TLabel[];
    model.weights = data.weights.map((row) => row.slice());
    model.biases = data.biases.slice();
    model.vocabSize = data.vocabSize;
    return model;
  }
}
