/**
 * Sliding-Window Document Chunker & Hybrid Semantic Retrieval (from scratch)
 *
 * Splits institutional evidence texts into overlapping word windows so RAG
 * retrieval preserves sentence context across boundaries. Supports Gemini
 * embedding cosine ranking with automatic local TF-IDF cosine fallback.
 */

import { TfIdfVectorizer, denseCosineSimilarity, sparseCosineSimilarity } from './tfidf';
import { embedTextsGemini } from './embeddings';

export interface EvidenceTextChunk {
  chunkId: string;
  evidenceId: string;
  title: string;
  fileName: string;
  department: string;
  text: string;
  chunkIndex: number;
}

export interface RankedChunk extends EvidenceTextChunk {
  score: number;
  method: 'gemini-embedding' | 'tfidf-cosine';
}

/**
 * Split document text into overlapping word-window chunks.
 */
export function chunkDocumentText(
  doc: {
    evidenceId: string;
    title: string;
    fileName: string;
    department: string;
    text: string;
  },
  chunkWords = 120,
  overlapWords = 30
): EvidenceTextChunk[] {
  const clean = (doc.text || '').replace(/\s+/g, ' ').trim();
  if (!clean) return [];

  const words = clean.split(' ');
  const step = Math.max(1, chunkWords - overlapWords);
  const chunks: EvidenceTextChunk[] = [];

  for (let start = 0, idx = 0; start < words.length; start += step, idx++) {
    const slice = words.slice(start, start + chunkWords).join(' ').trim();
    if (!slice) break;
    chunks.push({
      chunkId: `${doc.evidenceId}#c${idx}`,
      evidenceId: doc.evidenceId,
      title: doc.title,
      fileName: doc.fileName,
      department: doc.department,
      text: slice,
      chunkIndex: idx,
    });
    if (start + chunkWords >= words.length) break;
  }

  return chunks;
}

/**
 * Rank chunks strictly locally using from-scratch TF-IDF cosine similarity.
 */
export function rankChunksTfIdf(
  query: string,
  chunks: readonly EvidenceTextChunk[],
  topK = 6
): RankedChunk[] {
  if (!query.trim() || chunks.length === 0) return [];
  const vec = new TfIdfVectorizer({ includeBigrams: true, maxFeatures: 4000 });
  const chunkVecs = vec.fitTransform(
    chunks.map((c) => `${c.title} ${c.fileName} ${c.department} ${c.text}`)
  );
  const queryVec = vec.transformOne(query);

  return chunks
    .map((c, idx) => ({
      ...c,
      score: Number(Math.max(0, sparseCosineSimilarity(queryVec, chunkVecs[idx])).toFixed(4)),
      method: 'tfidf-cosine' as const,
    }))
    .sort((a, b) => b.score - a.score)
    .slice(0, topK);
}

/**
 * Hybrid semantic chunk ranker: uses Gemini embeddings when enabled and available,
 * falling back seamlessly to local TF-IDF cosine similarity.
 */
export async function rankChunksHybrid(
  query: string,
  chunks: readonly EvidenceTextChunk[],
  options: { confidentialLocalOnly?: boolean; topK?: number } = {}
): Promise<RankedChunk[]> {
  const { confidentialLocalOnly = false, topK = 6 } = options;
  if (!query.trim() || chunks.length === 0) return [];

  // Pre-filter to top 24 local candidates if corpus is large so embedding latency stays fast
  const pool = chunks.length > 24 ? rankChunksTfIdf(query, chunks, 24) : chunks;

  if (!confidentialLocalOnly) {
    const texts = [
      query,
      ...pool.map((c) => `${c.title} (${c.department}, ${c.fileName}): ${c.text}`),
    ];
    const vectors = await embedTextsGemini(texts);
    if (vectors && vectors.length === texts.length) {
      const qVec = vectors[0];
      return pool
        .map((c, idx) => ({
          ...c,
          score: Number(Math.max(0, denseCosineSimilarity(qVec, vectors[idx + 1])).toFixed(4)),
          method: 'gemini-embedding' as const,
        }))
        .sort((a, b) => b.score - a.score)
        .slice(0, topK);
    }
  }

  return rankChunksTfIdf(query, pool, topK);
}
