import { NextRequest, NextResponse } from 'next/server';
import { ThinkingLevel } from '@google/genai';
import { ACCREDORA_AI_MODEL, getGeminiClient, withTimeout } from '@/lib/gemini';
import { TfIdfVectorizer } from '@/lib/ml/tfidf';
import { computeElbowCurve, pcaProject2D, runKMeans } from '@/lib/ml/kmeans-pca';
import { runLdaGibbs } from '@/lib/ml/lda';
import { analyzeSentiment } from '@/lib/ml/sentiment';
import { summarizeExtractiveTextRank } from '@/lib/ml/keywords';

export const runtime = 'nodejs';

interface InsightEvidenceDoc {
  id: string;
  title: string;
  department: string;
  documentClass?: string;
  summary: string;
  extractedText?: string;
  isDemo?: boolean;
  isConfidential?: boolean;
}

export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const evidence: InsightEvidenceDoc[] = Array.isArray(body.evidence)
      ? body.evidence.slice(0, 200)
      : [];
    const k = Math.max(2, Math.min(7, Number(body.k) || 4));
    const numTopics = Math.max(2, Math.min(6, Number(body.numTopics) || 4));
    const seed = Number(body.seed) || 42;
    const summaryTargetId =
      typeof body.summaryTargetId === 'string' ? body.summaryTargetId : 'corpus';
    const confidentialLocalOnly = Boolean(body.confidentialLocalOnly);

    if (evidence.length < 2) {
      return NextResponse.json(
        { error: 'At least 2 evidence documents are required to compute clusters and topics.' },
        { status: 400 }
      );
    }

    const docTexts = evidence.map((e) =>
      `${e.title}. ${e.department}. ${e.summary || ''} ${(e.extractedText || '').slice(0, 2500)}`
    );

    // 1. TF-IDF -> Dense vectors -> K-Means++ + Elbow + PCA 2D
    const vec = new TfIdfVectorizer({ includeBigrams: false, maxFeatures: 1200 });
    const sparseVecs = vec.fitTransform(docTexts);
    const denseVecs = sparseVecs.map((sv) => vec.toDense(sv));

    const effectiveK = Math.min(k, Math.max(2, evidence.length - 1));
    const kmeans = runKMeans(denseVecs, effectiveK, { seed });
    const elbowCurve = computeElbowCurve(denseVecs, 2, Math.min(7, evidence.length - 1), seed);
    const pca = pcaProject2D(denseVecs, seed);

    const scatterPoints = evidence.map((doc, idx) => ({
      id: doc.id,
      title: doc.title,
      department: doc.department,
      documentClass: doc.documentClass || 'other',
      isDemo: Boolean(doc.isDemo),
      cluster: kmeans.assignments[idx],
      x: pca.points[idx]?.x ?? 0,
      y: pca.points[idx]?.y ?? 0,
    }));

    // 2. LDA Topic Modelling (Collapsed Gibbs Sampling)
    const lda = runLdaGibbs(docTexts, {
      numTopics: Math.min(numTopics, evidence.length),
      seed,
      iterations: 60,
    });

    const topicsWithSamples = lda.topics.map((topic) => {
      const sampleDocs = evidence
        .filter((_, idx) => lda.dominantTopics[idx] === topic.topicId)
        .slice(0, 3)
        .map((d) => d.title);
      return { ...topic, sampleDocs };
    });

    // 3. Feedback Sentiment Analysis aggregated by department
    const feedbackDocs = evidence.filter(
      (d) =>
        d.documentClass === 'feedback_form' ||
        /feedback|survey|stakeholder/i.test(`${d.title} ${d.summary}`)
    );

    const sentimentDocs = feedbackDocs.map((doc) => {
      const text = `${doc.title}. ${doc.summary} ${doc.extractedText || ''}`;
      const res = analyzeSentiment(text);
      return {
        id: doc.id,
        title: doc.title,
        department: doc.department,
        isDemo: Boolean(doc.isDemo),
        ...res,
      };
    });

    const deptAggMap = new Map<
      string,
      { department: string; count: number; sumCompound: number; positive: number; neutral: number; negative: number }
    >();
    for (const s of sentimentDocs) {
      const cur = deptAggMap.get(s.department) || {
        department: s.department,
        count: 0,
        sumCompound: 0,
        positive: 0,
        neutral: 0,
        negative: 0,
      };
      cur.count += 1;
      cur.sumCompound += s.compound;
      if (s.label === 'positive') cur.positive += 1;
      else if (s.label === 'negative') cur.negative += 1;
      else cur.neutral += 1;
      deptAggMap.set(s.department, cur);
    }

    const sentimentByDepartment = Array.from(deptAggMap.values())
      .map((row) => ({
        department: row.department,
        count: row.count,
        avgCompound: Number((row.sumCompound / row.count).toFixed(3)),
        avgScore100: Math.round(((row.sumCompound / row.count + 1) / 2) * 100),
        positive: row.positive,
        neutral: row.neutral,
        negative: row.negative,
      }))
      .sort((a, b) => b.avgCompound - a.avgCompound);

    // 4. Side-by-side Extractive (TextRank) vs Abstractive (Gemini) Summary
    const targetDoc =
      summaryTargetId !== 'corpus'
        ? evidence.find((e) => e.id === summaryTargetId)
        : undefined;

    const summarySourceText = targetDoc
      ? `${targetDoc.title}. ${targetDoc.summary} ${targetDoc.extractedText || ''}`
      : evidence
          .filter((e) => !e.isConfidential)
          .slice(0, 12)
          .map((e) => `${e.title} (${e.department}): ${e.summary}`)
          .join('\n\n');

    const extractiveSentences = summarizeExtractiveTextRank(summarySourceText, 4);

    let abstractiveSummary = '';
    const blockGemini =
      confidentialLocalOnly || Boolean(targetDoc?.isConfidential) || !process.env.GEMINI_API_KEY;

    if (blockGemini) {
      abstractiveSummary =
        'Abstractive Gemini summary is disabled because Confidential / Local-Only Mode is active or the selected document is marked Confidential. Use the local TextRank extractive summary on the left.';
    } else {
      try {
        const ai = getGeminiClient();
        const res = await withTimeout(ai.models.generateContent({
          model: ACCREDORA_AI_MODEL,
          contents: `Write a crisp 3-4 sentence NAAC executive abstractive summary for Don Bosco College, Mampetta based ONLY on the following evidence text:\n\n${summarySourceText.slice(0, 8000)}`,
          config: {
            systemInstruction:
              'You are an IQAC accreditation analyst for Don Bosco College, Mampetta, Kozhikode. Produce a concise, strictly factual abstractive summary without inventing metrics.',
            thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
          },
        }), 45_000);
        abstractiveSummary = (res.text ?? '').trim();
      } catch (err) {
        console.warn('Abstractive summary unavailable:', err);
        abstractiveSummary =
          'Gemini abstractive summarizer is temporarily unavailable. Showing local TextRank extractive summary.';
      }
    }

    return NextResponse.json({
      kmeans: {
        k: kmeans.k,
        inertia: kmeans.inertia,
        iterations: kmeans.iterations,
        explainedVarianceRatio: pca.explainedVarianceRatio,
        scatterPoints,
        elbowCurve,
      },
      lda: {
        topics: topicsWithSamples,
      },
      sentiment: {
        documents: sentimentDocs,
        byDepartment: sentimentByDepartment,
      },
      summaries: {
        targetTitle: targetDoc ? targetDoc.title : 'Repository Evidence Corpus (Top 12)',
        extractiveSentences,
        abstractiveSummary,
      },
    });
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Insights calculation failed.';
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
