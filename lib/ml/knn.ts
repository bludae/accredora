/**
 * Distance-Weighted Cosine k-Nearest Neighbors Classifier (from scratch)
 *
 * Computes exact cosine similarity between the query TF-IDF vector and every
 * stored training vector, selects the top-k neighbors, and accumulates
 * similarity-weighted votes per class.
 *
 * Explainability: Aggregates overlapping TF-IDF term products across the winning
 * class's nearest neighbors so reviewers can see which shared terms drove the match.
 */

import { sparseCosineSimilarity, type SparseVector } from './tfidf';
import type { ClassificationPrediction } from './naive-bayes';

export interface SerializedCosineKnn {
  k: number;
  classes: string[];
  trainVectors: SparseVector[];
  trainLabels: string[];
}

export class CosineKnnClassifier<TLabel extends string = string> {
  public readonly k: number;
  public classes: TLabel[] = [];
  public trainVectors: SparseVector[] = [];
  public trainLabels: TLabel[] = [];

  constructor(k = 7) {
    this.k = Math.max(1, k);
  }

  public fit(vectors: readonly SparseVector[], labels: readonly TLabel[]): this {
    this.classes = Array.from(new Set(labels)).sort() as TLabel[];
    this.trainVectors = vectors.map((v) => ({
      indices: v.indices.slice(),
      values: v.values.slice(),
    }));
    this.trainLabels = labels.slice();
    return this;
  }

  public predictOne(
    vec: SparseVector,
    vocabulary?: readonly string[]
  ): ClassificationPrediction<TLabel> {
    const neighbors = this.trainVectors
      .map((tv, idx) => ({
        idx,
        label: this.trainLabels[idx],
        sim: sparseCosineSimilarity(vec, tv),
      }))
      .sort((a, b) => b.sim - a.sim)
      .slice(0, Math.min(this.k, this.trainVectors.length));

    const voteWeights = new Map<TLabel, number>();
    for (const c of this.classes) voteWeights.set(c, 0);

    let totalWeight = 0;
    for (const nb of neighbors) {
      const w = Math.max(0.0001, nb.sim * nb.sim + nb.sim * 0.5);
      voteWeights.set(nb.label, (voteWeights.get(nb.label) ?? 0) + w);
      totalWeight += w;
    }

    let bestLabel = this.classes[0];
    let bestWeight = -1;
    const scores: Record<string, number> = {};
    for (const c of this.classes) {
      const w = voteWeights.get(c) ?? 0;
      const prob = totalWeight > 0 ? w / totalWeight : 0;
      scores[c] = Number(prob.toFixed(4));
      if (w > bestWeight) {
        bestWeight = w;
        bestLabel = c;
      }
    }

    // Explainability: shared TF-IDF terms with the winning class's top neighbors
    const topContributingWords: Array<{ word: string; weight: number }> = [];
    if (vocabulary && vec.indices.length > 0) {
      const termContrib = new Map<number, number>();
      const matchingNeighbors = neighbors.filter((nb) => nb.label === bestLabel && nb.sim > 0);
      for (const nb of matchingNeighbors) {
        const tv = this.trainVectors[nb.idx];
        let i = 0;
        let j = 0;
        while (i < vec.indices.length && j < tv.indices.length) {
          if (vec.indices[i] === tv.indices[j]) {
            const idx = vec.indices[i];
            const product = vec.values[i] * tv.values[j];
            termContrib.set(idx, (termContrib.get(idx) ?? 0) + product);
            i++;
            j++;
          } else if (vec.indices[i] < tv.indices[j]) {
            i++;
          } else {
            j++;
          }
        }
      }

      const sorted = Array.from(termContrib.entries())
        .map(([idx, w]) => ({
          word: (vocabulary[idx] || '').replace('_', ' '),
          weight: Number(w.toFixed(4)),
        }))
        .filter((item) => item.word && item.weight > 0)
        .sort((a, b) => b.weight - a.weight)
        .slice(0, 6);
      topContributingWords.push(...sorted);
    }

    const confidence = totalWeight > 0 ? bestWeight / totalWeight : 0;

    return {
      label: bestLabel,
      confidence: Number(confidence.toFixed(4)),
      scores,
      topContributingWords,
    };
  }

  public predict(vectors: readonly SparseVector[], vocabulary?: readonly string[]): TLabel[] {
    return vectors.map((v) => this.predictOne(v, vocabulary).label);
  }

  public toJSON(): SerializedCosineKnn {
    return {
      k: this.k,
      classes: this.classes,
      trainVectors: this.trainVectors,
      trainLabels: this.trainLabels,
    };
  }

  public static fromJSON<TLabel extends string = string>(
    data: SerializedCosineKnn
  ): CosineKnnClassifier<TLabel> {
    const model = new CosineKnnClassifier<TLabel>(data.k);
    model.classes = data.classes.slice() as TLabel[];
    model.trainVectors = data.trainVectors.map((v) => ({
      indices: v.indices.slice(),
      values: v.values.slice(),
    }));
    model.trainLabels = data.trainLabels.slice() as TLabel[];
    return model;
  }
}
