/**
 * TF-IDF Vectorizer (from scratch)
 *
 * Converts raw documents into L2-normalized sparse/dense TF-IDF vectors:
 *   TF(t, d)  = 1 + ln(count(t, d))            (sublinear term frequency)
 *   IDF(t)    = ln((1 + N) / (1 + df(t))) + 1  (smooth inverse document frequency)
 *   vec(d)    = normalize_L2(TF * IDF)
 *
 * Supports optional unigram + bigram vocabulary pruning (minDf, maxFeatures),
 * fast sparse dot-product / cosine similarity, and JSON serialization.
 */

import { preprocessTokens } from './text';

export interface SparseVector {
  /** Sorted parallel arrays of vocabulary indices and L2-normalized weights */
  indices: number[];
  values: number[];
}

export interface SerializedTfIdf {
  vocabulary: string[];
  idf: number[];
  includeBigrams: boolean;
  stem: boolean;
}

export interface TfIdfConfig {
  minDf?: number;
  maxFeatures?: number;
  includeBigrams?: boolean;
  stem?: boolean;
}

export class TfIdfVectorizer {
  public vocabulary: string[] = [];
  public vocabIndex: Map<string, number> = new Map();
  public idf: number[] = [];
  public readonly includeBigrams: boolean;
  public readonly stem: boolean;
  private readonly minDf: number;
  private readonly maxFeatures: number;

  constructor(config: TfIdfConfig = {}) {
    this.minDf = config.minDf ?? 1;
    this.maxFeatures = config.maxFeatures ?? 4000;
    this.includeBigrams = config.includeBigrams ?? true;
    this.stem = config.stem ?? true;
  }

  public fit(documents: readonly string[]): this {
    const docFreq = new Map<string, number>();
    const totalFreq = new Map<string, number>();
    const nDocs = documents.length;

    for (const doc of documents) {
      const tokens = preprocessTokens(doc, {
        removeStopWords: true,
        stem: this.stem,
        includeBigrams: this.includeBigrams,
      });
      const seen = new Set<string>();
      for (const tok of tokens) {
        totalFreq.set(tok, (totalFreq.get(tok) ?? 0) + 1);
        if (!seen.has(tok)) {
          seen.add(tok);
          docFreq.set(tok, (docFreq.get(tok) ?? 0) + 1);
        }
      }
    }

    // Filter by minDf and cap by maxFeatures (preferring highest total frequency, ties broken lexicographically)
    const candidates = Array.from(docFreq.entries())
      .filter(([, df]) => df >= this.minDf)
      .sort((a, b) => {
        const freqDiff = (totalFreq.get(b[0]) ?? 0) - (totalFreq.get(a[0]) ?? 0);
        return freqDiff !== 0 ? freqDiff : a[0].localeCompare(b[0]);
      })
      .slice(0, this.maxFeatures);

    // Sort vocabulary alphabetically for deterministic index ordering
    candidates.sort((a, b) => a[0].localeCompare(b[0]));

    this.vocabulary = candidates.map(([term]) => term);
    this.vocabIndex = new Map(this.vocabulary.map((term, idx) => [term, idx]));
    this.idf = candidates.map(([, df]) => Math.log((1 + nDocs) / (1 + df)) + 1);
    return this;
  }

  public transformOne(document: string): SparseVector {
    const tokens = preprocessTokens(document, {
      removeStopWords: true,
      stem: this.stem,
      includeBigrams: this.includeBigrams,
    });
    const counts = new Map<number, number>();
    for (const tok of tokens) {
      const idx = this.vocabIndex.get(tok);
      if (idx !== undefined) {
        counts.set(idx, (counts.get(idx) ?? 0) + 1);
      }
    }

    const sortedIndices = Array.from(counts.keys()).sort((a, b) => a - b);
    const values: number[] = [];
    let normSq = 0;

    for (const idx of sortedIndices) {
      const count = counts.get(idx)!;
      const tf = 1 + Math.log(count);
      const weight = tf * this.idf[idx];
      values.push(weight);
      normSq += weight * weight;
    }

    const norm = Math.sqrt(normSq);
    if (norm > 0) {
      for (let i = 0; i < values.length; i++) {
        values[i] /= norm;
      }
    }

    return { indices: sortedIndices, values };
  }

  public transform(documents: readonly string[]): SparseVector[] {
    return documents.map((doc) => this.transformOne(doc));
  }

  public fitTransform(documents: readonly string[]): SparseVector[] {
    this.fit(documents);
    return this.transform(documents);
  }

  /**
   * Convert a sparse vector into a dense Float64Array (used for PCA / K-Means).
   */
  public toDense(vec: SparseVector): number[] {
    const dense = new Array<number>(this.vocabulary.length).fill(0);
    for (let i = 0; i < vec.indices.length; i++) {
      dense[vec.indices[i]] = vec.values[i];
    }
    return dense;
  }

  public toJSON(): SerializedTfIdf {
    return {
      vocabulary: this.vocabulary,
      idf: this.idf,
      includeBigrams: this.includeBigrams,
      stem: this.stem,
    };
  }

  public static fromJSON(data: SerializedTfIdf): TfIdfVectorizer {
    const vec = new TfIdfVectorizer({
      includeBigrams: data.includeBigrams,
      stem: data.stem,
    });
    vec.vocabulary = data.vocabulary.slice();
    vec.vocabIndex = new Map(vec.vocabulary.map((term, idx) => [term, idx]));
    vec.idf = data.idf.slice();
    return vec;
  }
}

/**
 * Exact cosine similarity between two L2-normalized sparse vectors (two-pointer merge).
 */
export function sparseCosineSimilarity(a: SparseVector, b: SparseVector): number {
  let i = 0;
  let j = 0;
  let dot = 0;
  while (i < a.indices.length && j < b.indices.length) {
    const ai = a.indices[i];
    const bi = b.indices[j];
    if (ai === bi) {
      dot += a.values[i] * b.values[j];
      i++;
      j++;
    } else if (ai < bi) {
      i++;
    } else {
      j++;
    }
  }
  return dot;
}

/**
 * Cosine similarity between two dense numeric vectors (used for Gemini embeddings and PCA/K-Means).
 */
export function denseCosineSimilarity(a: readonly number[], b: readonly number[]): number {
  const len = Math.min(a.length, b.length);
  if (len === 0) return 0;
  let dot = 0;
  let normA = 0;
  let normB = 0;
  for (let i = 0; i < len; i++) {
    dot += a[i] * b[i];
    normA += a[i] * a[i];
    normB += b[i] * b[i];
  }
  const denom = Math.sqrt(normA) * Math.sqrt(normB);
  return denom > 0 ? dot / denom : 0;
}
