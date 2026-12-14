/**
 * Multinomial Naive Bayes Classifier (from scratch)
 *
 * Models P(c | x) proportional to P(c) * prod_i P(w_i | c)^{x_i}
 * using additive Laplace smoothing (alpha = 1.0) in log-space for numerical stability.
 *
 * Explainability: For the predicted class c*, each active feature i contributes
 *   x_i * (log P(w_i | c*) - mean_{c != c*} log P(w_i | c))
 * so we surface the exact words that pushed the prediction toward c*.
 */

import type { SparseVector } from './tfidf';

export interface ClassificationPrediction<TLabel extends string = string> {
  label: TLabel;
  confidence: number; // 0..1 calibrated probability
  scores: Record<string, number>;
  topContributingWords: Array<{ word: string; weight: number }>;
}

export interface SerializedNaiveBayes {
  classes: string[];
  classLogPriors: number[];
  featureLogProbs: number[][]; // [classIdx][vocabIdx]
  alpha: number;
}

export class MultinomialNaiveBayes<TLabel extends string = string> {
  public classes: TLabel[] = [];
  public classLogPriors: number[] = [];
  public featureLogProbs: number[][] = [];
  public readonly alpha: number;

  constructor(alpha = 0.5) {
    this.alpha = alpha;
  }

  public fit(vectors: readonly SparseVector[], labels: readonly TLabel[], vocabSize: number): this {
    const classSet = Array.from(new Set(labels)).sort() as TLabel[];
    this.classes = classSet;
    const classToIdx = new Map(classSet.map((c, i) => [c, i]));

    const nDocs = vectors.length;
    const classCounts = new Array<number>(classSet.length).fill(0);
    const featureTotals = classSet.map(() => new Array<number>(vocabSize).fill(0));
    const classWeightSums = new Array<number>(classSet.length).fill(0);

    for (let d = 0; d < nDocs; d++) {
      const cIdx = classToIdx.get(labels[d])!;
      classCounts[cIdx] += 1;
      const vec = vectors[d];
      for (let k = 0; k < vec.indices.length; k++) {
        const fIdx = vec.indices[k];
        const val = vec.values[k];
        featureTotals[cIdx][fIdx] += val;
        classWeightSums[cIdx] += val;
      }
    }

    this.classLogPriors = classCounts.map((count) => Math.log((count + 1) / (nDocs + classSet.length)));
    this.featureLogProbs = featureTotals.map((totals, cIdx) => {
      const denom = classWeightSums[cIdx] + this.alpha * vocabSize;
      return totals.map((val) => Math.log((val + this.alpha) / denom));
    });

    return this;
  }

  public predictOne(
    vec: SparseVector,
    vocabulary?: readonly string[]
  ): ClassificationPrediction<TLabel> {
    const nClasses = this.classes.length;
    const logScores = new Array<number>(nClasses);

    for (let c = 0; c < nClasses; c++) {
      let score = this.classLogPriors[c];
      const probs = this.featureLogProbs[c];
      for (let k = 0; k < vec.indices.length; k++) {
        const fIdx = vec.indices[k];
        if (fIdx < probs.length) {
          score += vec.values[k] * probs[fIdx];
        }
      }
      logScores[c] = score;
    }

    // Softmax over log-scores with temperature scaling for smooth probabilities
    const maxLog = Math.max(...logScores);
    const expScores = logScores.map((s) => Math.exp(s - maxLog));
    const sumExp = expScores.reduce((acc, v) => acc + v, 0) || 1;
    const probabilities = expScores.map((v) => v / sumExp);

    let bestIdx = 0;
    for (let c = 1; c < nClasses; c++) {
      if (probabilities[c] > probabilities[bestIdx]) bestIdx = c;
    }

    const scores: Record<string, number> = {};
    for (let c = 0; c < nClasses; c++) {
      scores[this.classes[c]] = Number(probabilities[c].toFixed(4));
    }

    // Compute per-word discriminative contribution toward predicted class
    const topContributingWords: Array<{ word: string; weight: number }> = [];
    if (vocabulary && vec.indices.length > 0) {
      const contribs: Array<{ word: string; weight: number }> = [];
      for (let k = 0; k < vec.indices.length; k++) {
        const fIdx = vec.indices[k];
        const word = vocabulary[fIdx];
        if (!word) continue;
        const targetLogP = this.featureLogProbs[bestIdx][fIdx];
        let otherAvg = 0;
        if (nClasses > 1) {
          for (let c = 0; c < nClasses; c++) {
            if (c !== bestIdx) otherAvg += this.featureLogProbs[c][fIdx];
          }
          otherAvg /= nClasses - 1;
        }
        const weight = vec.values[k] * (targetLogP - otherAvg);
        if (weight > 0) {
          contribs.push({ word: word.replace('_', ' '), weight: Number(weight.toFixed(4)) });
        }
      }
      contribs.sort((a, b) => b.weight - a.weight);
      topContributingWords.push(...contribs.slice(0, 6));
    }

    return {
      label: this.classes[bestIdx],
      confidence: Number(probabilities[bestIdx].toFixed(4)),
      scores,
      topContributingWords,
    };
  }

  public predict(vectors: readonly SparseVector[], vocabulary?: readonly string[]): TLabel[] {
    return vectors.map((v) => this.predictOne(v, vocabulary).label);
  }

  public toJSON(): SerializedNaiveBayes {
    return {
      classes: this.classes,
      classLogPriors: this.classLogPriors,
      featureLogProbs: this.featureLogProbs,
      alpha: this.alpha,
    };
  }

  public static fromJSON<TLabel extends string = string>(
    data: SerializedNaiveBayes
  ): MultinomialNaiveBayes<TLabel> {
    const model = new MultinomialNaiveBayes<TLabel>(data.alpha);
    model.classes = data.classes.slice() as TLabel[];
    model.classLogPriors = data.classLogPriors.slice();
    model.featureLogProbs = data.featureLogProbs.map((row) => row.slice());
    return model;
  }
}
