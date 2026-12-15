import { NextRequest, NextResponse } from 'next/server';
import { ThinkingLevel } from '@google/genai';
import { ACCREDORA_AI_MODEL, getGeminiClient, withTimeout } from '@/lib/gemini';
import { chunkDocumentText, rankChunksHybrid, type EvidenceTextChunk } from '@/lib/ml/chunker';

export const runtime = 'nodejs';

interface AssistantEvidenceDoc {
  id: string;
  title: string;
  fileName: string;
  department: string;
  summary: string;
  extractedText?: string;
  status: string;
  isConfidential?: boolean;
}

export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const question = typeof body.question === 'string' ? body.question.trim() : '';
    const evidence: AssistantEvidenceDoc[] = Array.isArray(body.evidence)
      ? body.evidence.slice(0, 200)
      : [];
    const confidentialLocalOnly = Boolean(body.confidentialLocalOnly);

    if (!question) {
      return NextResponse.json({ error: 'Enter a question for the NAAC Evidence Assistant.' }, { status: 400 });
    }

    // Exclude confidential artifacts from external LLM calls
    const eligible = evidence.filter((doc) => !doc.isConfidential || confidentialLocalOnly);

    const allChunks: EvidenceTextChunk[] = [];
    for (const doc of eligible) {
      const fullText = [
        doc.title,
        `Department: ${doc.department}`,
        `Status: ${doc.status}`,
        doc.summary,
        doc.extractedText || '',
      ]
        .filter(Boolean)
        .join('\n');
      allChunks.push(
        ...chunkDocumentText(
          {
            evidenceId: doc.id,
            title: doc.title,
            fileName: doc.fileName,
            department: doc.department,
            text: fullText,
          },
          130,
          30
        )
      );
    }

    const topChunks = await rankChunksHybrid(question, allChunks, {
      confidentialLocalOnly,
      topK: 6,
    });

    const relevantChunks = topChunks.filter((c) => c.score > 0.05);
    const method = topChunks[0]?.method || 'tfidf-cosine';

    if (relevantChunks.length === 0) {
      return NextResponse.json({
        answerMarkdown:
          '### Evidence Not Found in Repository\n\nNo uploaded evidence chunks in the Don Bosco College repository sufficiently matched your question. **Missing evidence:** Please upload verified departmental reports, circulars, MoUs, or IQAC minutes covering this topic before citing it for NAAC.',
        citations: [],
        retrievedChunks: [],
        method,
        groundedOnly: true,
      });
    }

    const citations = Array.from(
      new Map(
        relevantChunks.map((c) => [
          c.evidenceId,
          {
            evidenceId: c.evidenceId,
            fileName: c.fileName,
            title: c.title,
            department: c.department,
            score: c.score,
          },
        ])
      ).values()
    );

    // Local-only extractive answer when Confidential / Local-Only Mode is active or no API key
    if (confidentialLocalOnly || !process.env.GEMINI_API_KEY) {
      const bullets = relevantChunks
        .slice(0, 4)
        .map((c) => `- **[${c.fileName}]** (${c.department}, match ${Math.round(c.score * 100)}%): ${c.text.slice(0, 260)}...`)
        .join('\n');
      return NextResponse.json({
        answerMarkdown: `### Local-Only Grounded Evidence Extracts\n\n${confidentialLocalOnly ? 'Gemini is switched off (Local-Only Mode), so no AI answer was written.' : 'Gemini is not set up on this server (no GEMINI_API_KEY), so no AI answer was written.'} Below are the repository files that best match *"${question}"*:\n\n${bullets}\n\n> Only retrieved repository files are shown above. Verify missing records before NAAC compilation.`,
        citations,
        retrievedChunks: relevantChunks.slice(0, 5),
        method,
        groundedOnly: true,
      });
    }

    const contextBlock = relevantChunks
      .map(
        (c, idx) =>
          `[CHUNK ${idx + 1} | File: ${c.fileName} | Title: ${c.title} | Dept: ${c.department} | Score: ${Math.round(c.score * 100)}%]\n${c.text}`
      )
      .join('\n\n');

    const ai = getGeminiClient();
    const response = await withTimeout(ai.models.generateContent({
      model: ACCREDORA_AI_MODEL,
      contents: `QUESTION FROM DON BOSCO COLLEGE IQAC / STAFF:\n${question}\n\nRETRIEVED REPOSITORY EVIDENCE CHUNKS:\n${contextBlock}\n\nSTRICT RULES:\n1. Answer ONLY using facts explicitly stated in the retrieved evidence chunks above.\n2. Cite exact file names in square brackets (e.g., [FileName.pdf]) for every factual claim.\n3. NEVER invent dates, counts, names, MoUs, or achievements not present in the chunks.\n4. Include a final short section titled "**Missing / Unverified Evidence**" explicitly noting anything asked by the user that is not covered by the retrieved chunks.`,
      config: {
        systemInstruction:
          'You are the NAAC Evidence Assistant for Don Bosco College, Mampetta, Kozhikode. You operate under strict retrieval-augmented grounding: never hallucinate or fabricate evidence, always cite exact repository file names, and clearly call out missing evidence.',
        thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
      },
    }), 45_000);

    const answerMarkdown = (response.text ?? '').trim();

    return NextResponse.json({
      answerMarkdown:
        answerMarkdown ||
        'Unable to synthesize an answer from the retrieved evidence chunks. Please refine your query.',
      citations,
      retrievedChunks: relevantChunks.slice(0, 5),
      method,
      groundedOnly: true,
    });
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Evidence assistant request failed.';
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
