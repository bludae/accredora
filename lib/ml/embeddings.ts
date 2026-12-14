/**
 * Server-Side Embedding Helper with In-Memory Cache & TF-IDF Cosine Fallback
 *
 * Uses Gemini's `gemini-embedding-2` model to embed NAAC criteria (title +
 * description + Appendix E keyword hints) and evidence text. Caches criterion
 * embeddings by content hash so edited criteria automatically re-embed.
 * Falls back cleanly to from-scratch TF-IDF cosine similarity whenever
 * confidentialLocalOnly is enabled or the Gemini embedding API is unavailable.
 */

import crypto from 'node:crypto';
import { getGeminiClient } from '@/lib/gemini';
import { TfIdfVectorizer, denseCosineSimilarity, sparseCosineSimilarity } from './tfidf';
import { tokenize, STOP_WORDS } from './text';
import type { CriterionMatchSuggestion } from '@/lib/types';

export const GEMINI_EMBEDDING_MODEL = 'gemini-embedding-2';

interface CachedEmbedding {
  hash: string;
  vector: number[];
  updatedAt: string;
}

const embeddingCache = new Map<string, CachedEmbedding>();

function contentHash(text: string): string {
  return crypto.createHash('sha256').update(text).digest('hex').slice(0, 16);
}

export interface CriterionEmbedInput {
  id: string;
  code: string;
  standardTitle: string;
  title: string;
  description: string;
  department?: string;
  keywordHints?: string[];
}

export function buildCriterionEmbeddingText(c: CriterionEmbedInput): string {
  const hints = Array.isArray(c.keywordHints) && c.keywordHints.length > 0
    ? `Keywords: ${c.keywordHints.join(', ')}`
    : '';
  return `${c.code} ${c.standardTitle} - ${c.title}. ${c.description} ${hints}`.trim();
}

export async function embedTextsGemini(texts: readonly string[]): Promise<number[][] | null> {
  if (texts.length === 0) return [];
  if (!process.env.GEMINI_API_KEY) return null;

  try {
    const ai = getGeminiClient();
    const vectors: number[][] = [];

    for (const raw of texts) {
      const cleaned = raw.slice(0, 6000);
      const hash = contentHash(cleaned);
      const cached = embeddingCache.get(hash);
      if (cached) {
        vectors.push(cached.vector);
        continue;
      }

      const res = await ai.models.embedContent({
        model: GEMINI_EMBEDDING_MODEL,
        contents: cleaned,
      });

      const values = res.embeddings?.[0]?.values;
      if (!Array.isArray(values) || values.length === 0) {
        return null;
      }

      embeddingCache.set(hash, {
        hash,
        vector: values,
        updatedAt: new Date().toISOString(),
      });
      vectors.push(values);
    }

    return vectors;
  } catch (err) {
    console.warn('Gemini embedding unavailable, falling back to TF-IDF cosine:', err);
    return null;
  }
}

function buildOverlapExplanation(docText: string, criterion: CriterionEmbedInput): string {
  const docTokens = new Set(tokenize(docText).filter((t) => !STOP_WORDS.has(t)));
  const critText = buildCriterionEmbeddingText(criterion);
  const critTokens = Array.from(new Set(tokenize(critText).filter((t) => !STOP_WORDS.has(t))));
  const shared = critTokens.filter((t) => docTokens.has(t)).slice(0, 5);
  if (shared.length > 0) {
    return `Aligned via shared domain terms: ${shared.join(', ')}.`;
  }
  return `Semantic similarity to ${criterion.code} (${criterion.title}).`;
}

export async function rankCriteriaForDocument(
  docText: string,
  criteria: readonly CriterionEmbedInput[],
  options: { confidentialLocalOnly?: boolean; topK?: number } = {}
): Promise<CriterionMatchSuggestion[]> {
  const { confidentialLocalOnly = false, topK = 3 } = options;
  if (criteria.length === 0) return [];

  const criterionTexts = criteria.map((c) => buildCriterionEmbeddingText(c));

  // Attempt Gemini embedding cosine similarity unless confidential/local-only
  if (!confidentialLocalOnly) {
    const allVectors = await embedTextsGemini([docText, ...criterionTexts]);
    if (allVectors && allVectors.length === criteria.length + 1) {
      const docEmbedding = allVectors[0];
      return criteria
        .map((c, idx) => ({
          criterionId: c.id,
          code: c.code,
          title: c.title,
          score: Number(Math.max(0, denseCosineSimilarity(docEmbedding, allVectors[idx + 1])).toFixed(4)),
          method: 'gemini-embedding' as const,
          why: buildOverlapExplanation(docText, c),
        }))
        .sort((a, b) => b.score - a.score)
        .slice(0, topK);
    }
  }

  // Automatic TF-IDF cosine fallback (100% local, zero external API calls)
  const vec = new TfIdfVectorizer({ includeBigrams: true, maxFeatures: 3500 });
  const critVectors = vec.fitTransform(criterionTexts);
  const docVector = vec.transformOne(docText);

  return criteria
    .map((c, idx) => ({
      criterionId: c.id,
      code: c.code,
      title: c.title,
      score: Number(Math.max(0, sparseCosineSimilarity(docVector, critVectors[idx])).toFixed(4)),
      method: 'tfidf-cosine' as const,
      why: buildOverlapExplanation(docText, c),
    }))
    .sort((a, b) => b.score - a.score)
    .slice(0, topK);
}
