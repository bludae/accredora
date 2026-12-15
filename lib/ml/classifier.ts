import { createHash } from 'node:crypto';

export interface MlCriterionInput {
  id: string;
  code: string;
  standardTitle: string;
  title: string;
  description: string;
  department: string;
}

export interface MlClassificationPrediction {
  criterionId: string;
  code: string;
  score: number; // 0..1 cosine + prior score
  matchedTerms: string[];
}

export interface SerializedTfIdfModel {
  version: number;
  idf: Record<string, number>;
  criterionVectors: Record<string, Record<string, number>>;
  feedbackWeights: Record<string, Record<string, number>>;
  updatedAt: string;
}

const STOP_WORDS = new Set([
  'the', 'and', 'for', 'that', 'with', 'this', 'from', 'are', 'was', 'were',
  'have', 'has', 'had', 'not', 'but', 'all', 'can', 'will', 'into', 'than',
  'its', 'their', 'they', 'them', 'been', 'being', 'such', 'which', 'when',
  'where', 'who', 'whom', 'what', 'how', 'use', 'used', 'using', 'per', 'via',
]);

export function tokenize(text: string): string[] {
  return text
    .toLowerCase()
    .replace(/[^a-z0-9\s\-]/g, ' ')
    .split(/\s+/)
    .map((t) => t.replace(/^-+|-+$/g, ''))
    .filter((t) => t.length >= 2 && !STOP_WORDS.has(t));
}

function computeTf(tokens: string[]): Map<string, number> {
  const counts = new Map<string, number>();
  for (const token of tokens) {
    counts.set(token, (counts.get(token) || 0) + 1);
  }
  const total = tokens.length || 1;
  const tf = new Map<string, number>();
  for (const [term, count] of counts.entries()) {
    // Sublinear TF scaling: 1 + log(count) normalized by sqrt(total)
    tf.set(term, (1 + Math.log(count)) / Math.sqrt(total));
  }
  return tf;
}

function cosineSimilarity(
  a: Map<string, number>,
  b: Map<string, number>
): { score: number; matchedTerms: string[] } {
  let dot = 0;
  let normA = 0;
  let normB = 0;
  const matched: Array<{ term: string; weight: number }> = [];

  for (const [term, valA] of a.entries()) {
    normA += valA * valA;
    const valB = b.get(term);
    if (valB !== undefined) {
      const contrib = valA * valB;
      dot += contrib;
      matched.push({ term, weight: contrib });
    }
  }
  for (const valB of b.values()) {
    normB += valB * valB;
  }

  if (normA === 0 || normB === 0) {
    return { score: 0, matchedTerms: [] };
  }

  matched.sort((x, y) => y.weight - x.weight);
  return {
    score: dot / (Math.sqrt(normA) * Math.sqrt(normB)),
    matchedTerms: matched.slice(0, 6).map((m) => m.term),
  };
}

/**
 * Custom TypeScript TF-IDF + Cosine Similarity Accreditation Classifier
 * with incremental human-feedback weighting and serializable model persistence.
 */
export class AccreditationTfIdfClassifier {
  private idf = new Map<string, number>();
  private criterionVectors = new Map<string, Map<string, number>>();
  private feedbackWeights = new Map<string, Map<string, number>>();
  private criteriaById = new Map<string, MlCriterionInput>();

  fit(criteria: MlCriterionInput[]): void {
    this.idf.clear();
    this.criterionVectors.clear();
    this.criteriaById.clear();

    const docTokens: Array<{ criterion: MlCriterionInput; tokens: string[] }> = [];
    const df = new Map<string, number>();

    for (const c of criteria) {
      this.criteriaById.set(c.id, c);
      // Weight code, title, and department higher than description
      const combined = `${c.code} ${c.title} ${c.title} ${c.standardTitle} ${c.department} ${c.description}`;
      const tokens = tokenize(combined);
      docTokens.push({ criterion: c, tokens });

      const uniqueTerms = new Set(tokens);
      for (const term of uniqueTerms) {
        df.set(term, (df.get(term) || 0) + 1);
      }
    }

    const n = criteria.length || 1;
    for (const [term, freq] of df.entries()) {
      this.idf.set(term, Math.log((n + 1) / (freq + 1)) + 1);
    }

    for (const { criterion, tokens } of docTokens) {
      const tf = computeTf(tokens);
      const vec = new Map<string, number>();
      const fb = this.feedbackWeights.get(criterion.id);

      for (const [term, tfVal] of tf.entries()) {
        const idfVal = this.idf.get(term) || 1;
        const boost = fb?.get(term) || 0;
        vec.set(term, tfVal * idfVal + boost);
      }

      if (fb) {
        for (const [term, boost] of fb.entries()) {
          if (!vec.has(term)) {
            vec.set(term, boost);
          }
        }
      }

      this.criterionVectors.set(criterion.id, vec);
    }
  }

  /**
   * Incorporates human-verified evidence mappings into criterion term priors.
   */
  recordHumanFeedback(criterionId: string, documentText: string, weight = 0.15): void {
    const tokens = tokenize(documentText);
    const unique = new Set(tokens);
    let fbMap = this.feedbackWeights.get(criterionId);
    if (!fbMap) {
      fbMap = new Map<string, number>();
      this.feedbackWeights.set(criterionId, fbMap);
    }
    for (const term of unique) {
      const next = Math.min(1.5, (fbMap.get(term) || 0) + weight);
      fbMap.set(term, next);
    }
    const existingVec = this.criterionVectors.get(criterionId);
    if (existingVec) {
      for (const term of unique) {
        existingVec.set(term, (existingVec.get(term) || 0) + weight);
      }
    }
  }

  predict(
    document: { title?: string; fileName?: string; department?: string; content?: string },
    topK = 3
  ): MlClassificationPrediction[] {
    const combined = `${document.title || ''} ${document.title || ''} ${document.fileName || ''} ${document.department || ''} ${document.content || ''}`;
    const tokens = tokenize(combined);
    const tf = computeTf(tokens);
    const queryVec = new Map<string, number>();

    for (const [term, tfVal] of tf.entries()) {
      const idfVal = this.idf.get(term) ?? 1.0;
      queryVec.set(term, tfVal * idfVal);
    }

    const predictions: MlClassificationPrediction[] = [];
    for (const [criterionId, critVec] of this.criterionVectors.entries()) {
      const criterion = this.criteriaById.get(criterionId);
      if (!criterion) continue;
      const { score, matchedTerms } = cosineSimilarity(queryVec, critVec);
      const deptBonus =
        document.department &&
        criterion.department.toLowerCase() === document.department.toLowerCase()
          ? 0.08
          : 0;

      predictions.push({
        criterionId,
        code: criterion.code,
        score: Math.min(1, Number((score + deptBonus).toFixed(4))),
        matchedTerms,
      });
    }

    predictions.sort((a, b) => b.score - a.score);
    return predictions.slice(0, Math.max(1, topK));
  }

  exportModelState(): SerializedTfIdfModel {
    const mapToRecord = (m: Map<string, Map<string, number>>) => {
      const out: Record<string, Record<string, number>> = {};
      for (const [k, inner] of m.entries()) {
        out[k] = Object.fromEntries(inner.entries());
      }
      return out;
    };

    return {
      version: 1,
      idf: Object.fromEntries(this.idf.entries()),
      criterionVectors: mapToRecord(this.criterionVectors),
      feedbackWeights: mapToRecord(this.feedbackWeights),
      updatedAt: new Date().toISOString(),
    };
  }

  importModelState(state: SerializedTfIdfModel, criteria: MlCriterionInput[]): void {
    this.criteriaById.clear();
    for (const c of criteria) {
      this.criteriaById.set(c.id, c);
    }
    this.idf = new Map(Object.entries(state.idf || {}));
    this.criterionVectors = new Map(
      Object.entries(state.criterionVectors || {}).map(([k, v]) => [k, new Map(Object.entries(v))])
    );
    this.feedbackWeights = new Map(
      Object.entries(state.feedbackWeights || {}).map(([k, v]) => [k, new Map(Object.entries(v))])
    );
  }
}

// Bounded LRU Cache for classification results
const MAX_CACHE_ENTRIES = 200;
const classificationCache = new Map<string, { value: unknown; expiresAt: number }>();

export function buildClassificationCacheKey(payload: unknown): string {
  return createHash('sha256').update(JSON.stringify(payload)).digest('hex');
}

export function getCachedClassification<T>(key: string): T | null {
  const entry = classificationCache.get(key);
  if (!entry) return null;
  if (entry.expiresAt <= Date.now()) {
    classificationCache.delete(key);
    return null;
  }
  // Refresh LRU order
  classificationCache.delete(key);
  classificationCache.set(key, entry);
  return entry.value as T;
}

export function setCachedClassification(key: string, value: unknown, ttlMs = 15 * 60_000): void {
  if (classificationCache.size >= MAX_CACHE_ENTRIES) {
    const oldestKey = classificationCache.keys().next().value;
    if (oldestKey) classificationCache.delete(oldestKey);
  }
  classificationCache.set(key, { value, expiresAt: Date.now() + ttlMs });
}
