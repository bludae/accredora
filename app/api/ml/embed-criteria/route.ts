import { NextRequest, NextResponse } from 'next/server';
import {
  buildCriterionEmbeddingText,
  embedTextsGemini,
  GEMINI_EMBEDDING_MODEL,
  type CriterionEmbedInput,
} from '@/lib/ml/embeddings';

export const runtime = 'nodejs';

export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const criteria: CriterionEmbedInput[] = Array.isArray(body.criteria)
      ? body.criteria.slice(0, 60)
      : [];
    const confidentialLocalOnly = Boolean(body.confidentialLocalOnly);

    if (criteria.length === 0) {
      return NextResponse.json({ error: 'Provide at least one criterion to embed.' }, { status: 400 });
    }

    if (confidentialLocalOnly) {
      return NextResponse.json({
        method: 'tfidf-cosine',
        model: 'local-tfidf',
        embeddedCount: 0,
        embeddings: [],
        note: 'Confidential / Local-Only mode enabled; criteria similarity uses local TF-IDF cosine.',
      });
    }

    const texts = criteria.map((c) => buildCriterionEmbeddingText(c));
    const vectors = await embedTextsGemini(texts);

    if (!vectors) {
      return NextResponse.json({
        method: 'tfidf-cosine',
        model: 'local-tfidf-fallback',
        embeddedCount: 0,
        embeddings: [],
        note: 'Gemini embedding service unavailable; criteria matching automatically falls back to local TF-IDF cosine.',
      });
    }

    return NextResponse.json({
      method: 'gemini-embedding',
      model: GEMINI_EMBEDDING_MODEL,
      embeddedCount: vectors.length,
      dimensions: vectors[0]?.length ?? 0,
      embeddings: criteria.map((c, idx) => ({
        criterionId: c.id,
        code: c.code,
        dimensions: vectors[idx].length,
        vectorPreview: vectors[idx].slice(0, 8),
        vector: vectors[idx],
        updatedAt: new Date().toISOString(),
      })),
    });
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Failed to embed criteria.';
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
