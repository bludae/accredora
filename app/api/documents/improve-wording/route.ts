import { NextRequest, NextResponse } from 'next/server';
import { ACCREDORA_AI_MODEL, getGeminiClient, withTimeout } from '@/lib/gemini';

export const runtime = 'nodejs';

export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const fieldLabel = String(body.fieldLabel || 'Section').trim();
    const draftText = String(body.text || '').trim();
    const templateName = String(body.templateName || 'NAAC Evidence Document').trim();
    const confidentialLocalOnly = Boolean(body.confidentialLocalOnly);

    if (!draftText || draftText.length < 10) {
      return NextResponse.json(
        { error: 'Enter at least a short draft (10+ characters) before requesting wording improvements.' },
        { status: 400 }
      );
    }

    if (confidentialLocalOnly) {
      return NextResponse.json(
        {
          error:
            'Confidential / Local-Only Mode is active. External Gemini wording refinement is disabled to keep text strictly local.',
        },
        { status: 403 }
      );
    }

    const ai = getGeminiClient();
    const response = await withTimeout(ai.models.generateContent({
      model: ACCREDORA_AI_MODEL,
      contents: `You are an academic IQAC editor for Don Bosco College, Mampetta, Kozhikode preparing NAAC documentation.
Improve the clarity, formal institutional tone, and grammar of the following draft for "${templateName}" — section "${fieldLabel}".

Strict rules:
- Preserve EVERY fact, date, name, venue, department, and count exactly as provided.
- NEVER invent new metrics, speakers, participant numbers, or outcomes that are not in the original text.
- Return ONLY the improved prose text (no markdown headers, no preamble, no explanations).

Original text:
${draftText.slice(0, 4000)}`,
    }), 30_000);

    const improvedText = (response.text || '').trim();
    if (!improvedText) {
      return NextResponse.json(
        { error: 'Gemini returned an empty response. Please try again.' },
        { status: 502 }
      );
    }

    return NextResponse.json({
      originalText: draftText,
      improvedText,
      modelUsed: ACCREDORA_AI_MODEL,
    });
  } catch (error) {
    const message =
      error instanceof Error ? error.message : 'Unable to refine wording with Gemini.';
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
