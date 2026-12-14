import { NextRequest, NextResponse } from 'next/server';
import { embedTextsGemini } from '@/lib/ml/embeddings';
import { TfIdfVectorizer, denseCosineSimilarity, sparseCosineSimilarity } from '@/lib/ml/tfidf';

export const runtime = 'nodejs';

interface SearchEvidenceDoc {
  id: string;
  title: string;
  fileName: string;
  department: string;
  documentClass?: string;
  criterionIds: string[];
  summary: string;
  extractedText?: string;
  createdAt: string;
  status: string;
  isDemo?: boolean;
  isConfidential?: boolean;
}

function buildSnippet(doc: SearchEvidenceDoc, query: string): string {
  const text = (doc.extractedText || doc.summary || '').replace(/\s+/g, ' ').trim();
  if (text.length <= 240) return text;
  const terms = query
    .toLowerCase()
    .split(/\s+/)
    .filter((w) => w.length >= 3);
  const lower = text.toLowerCase();
  for (const term of terms) {
    const idx = lower.indexOf(term);
    if (idx !== -1) {
      const start = Math.max(0, idx - 70);
      const end = Math.min(text.length, start + 240);
      return `${start > 0 ? '...' : ''}${text.slice(start, end)}${end < text.length ? '...' : ''}`;
    }
  }
  return `${text.slice(0, 240)}...`;
}

export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const query = typeof body.query === 'string' ? body.query.trim() : '';
    const evidence: SearchEvidenceDoc[] = Array.isArray(body.evidence)
      ? body.evidence.slice(0, 250)
      : [];
    const filters = body.filters || {};
    const confidentialLocalOnly = Boolean(body.confidentialLocalOnly);

    if (!query) {
      return NextResponse.json({ error: 'Enter a search query.' }, { status: 400 });
    }

    // Apply metadata filters
    const filtered = evidence.filter((doc) => {
      if (filters.department && filters.department !== 'all' && doc.department !== filters.department) {
        return false;
      }
      if (
        filters.criterionId &&
        filters.criterionId !== 'all' &&
        !(doc.criterionIds || []).includes(filters.criterionId)
      ) {
        return false;
      }
      if (
        filters.documentClass &&
        filters.documentClass !== 'all' &&
        doc.documentClass !== filters.documentClass
      ) {
        return false;
      }
      if (filters.dateFrom && doc.createdAt && doc.createdAt.slice(0, 10) < filters.dateFrom) {
        return false;
      }
      if (filters.dateTo && doc.createdAt && doc.createdAt.slice(0, 10) > filters.dateTo) {
        return false;
      }
      return true;
    });

    if (filtered.length === 0) {
      return NextResponse.json({
        results: [],
        method: confidentialLocalOnly ? 'tfidf-cosine' : 'gemini-embedding',
        totalFiltered: 0,
      });
    }

    const docTexts = filtered.map((d) =>
      `${d.title} | ${d.department} | ${d.fileName} | ${d.summary} | ${(d.extractedText || '').slice(0, 1800)}`
    );

    // Check if any doc is confidential or global local-only is active
    const useLocalOnly =
      confidentialLocalOnly || filtered.some((d) => Boolean(d.isConfidential));

    if (!useLocalOnly && filtered.length <= 40) {
      const vectors = await embedTextsGemini([query, ...docTexts]);
      if (vectors && vectors.length === filtered.length + 1) {
        const qVec = vectors[0];
        const results = filtered
          .map((doc, idx) => ({
            evidenceId: doc.id,
            title: doc.title,
            fileName: doc.fileName,
            department: doc.department,
            documentClass: doc.documentClass,
            status: doc.status,
            createdAt: doc.createdAt,
            criterionIds: doc.criterionIds,
            isDemo: doc.isDemo,
            score: Number(Math.max(0, denseCosineSimilarity(qVec, vectors[idx + 1])).toFixed(4)),
            snippet: buildSnippet(doc, query),
          }))
          .sort((a, b) => b.score - a.score)
          .slice(0, 20);

        return NextResponse.json({
          results,
          method: 'gemini-embedding',
          totalFiltered: filtered.length,
        });
      }
    }

    // Automatic local TF-IDF cosine search
    const vec = new TfIdfVectorizer({ includeBigrams: true, maxFeatures: 4000 });
    const docVecs = vec.fitTransform(docTexts);
    const qVec = vec.transformOne(query);

    const results = filtered
      .map((doc, idx) => ({
        evidenceId: doc.id,
        title: doc.title,
        fileName: doc.fileName,
        department: doc.department,
        documentClass: doc.documentClass,
        status: doc.status,
        createdAt: doc.createdAt,
        criterionIds: doc.criterionIds,
        isDemo: doc.isDemo,
        score: Number(Math.max(0, sparseCosineSimilarity(qVec, docVecs[idx])).toFixed(4)),
        snippet: buildSnippet(doc, query),
      }))
      .sort((a, b) => b.score - a.score)
      .slice(0, 20);

    return NextResponse.json({
      results,
      method: 'tfidf-cosine',
      totalFiltered: filtered.length,
    });
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Semantic search failed.';
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
