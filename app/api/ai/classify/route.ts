import { NextRequest, NextResponse } from 'next/server';
import { Type, ThinkingLevel } from '@google/genai';
import { ACCREDORA_AI_MODEL, getGeminiClient } from '@/lib/gemini';

interface CriterionRef {
  id: string;
  code: string;
  standardTitle: string;
  title: string;
  description: string;
  department: string;
}

export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const title = typeof body.title === 'string' ? body.title.trim() : '';
    const fileName = typeof body.fileName === 'string' ? body.fileName.trim() : '';
    const contentExcerpt =
      typeof body.contentExcerpt === 'string' ? body.contentExcerpt.trim().slice(0, 8000) : '';
    const department = typeof body.department === 'string' ? body.department.trim() : '';
    const criteria: CriterionRef[] = Array.isArray(body.criteria) ? body.criteria.slice(0, 40) : [];

    if (!title && !fileName && !contentExcerpt) {
      return NextResponse.json(
        { error: 'Provide a document title, file name, or text excerpt to classify.' },
        { status: 400 }
      );
    }

    if (criteria.length === 0) {
      return NextResponse.json(
        { error: 'At least one accreditation criterion is required for classification.' },
        { status: 400 }
      );
    }

    const ai = getGeminiClient();

    const criteriaCatalog = criteria
      .map(
        (c) =>
          `- ID: "${c.id}" | Code: ${c.code} | Standard: ${c.standardTitle} | Title: ${c.title} | Dept: ${c.department} | Requirement: ${c.description}`
      )
      .join('\n');

    const prompt = `Analyze the following institutional accreditation evidence artifact and classify it against the active criteria catalog.

DOCUMENT METADATA:
- Title: ${title || '(unspecified)'}
- File Name: ${fileName || '(unspecified)'}
- Submitted Department: ${department || '(unspecified)'}

DOCUMENT EXCERPT / DESCRIPTION:
${contentExcerpt || '(No full text extracted; infer carefully from title, filename, and department.)'}

ACTIVE ACCREDITATION CRITERIA CATALOG:
${criteriaCatalog}

INSTRUCTIONS:
1. Select 1 to 3 matching criterion IDs from the catalog above (must use exact ID strings from the catalog).
2. Assign a calibrated confidence score from 0 to 100 reflecting evidence-to-criterion alignment strength.
3. Write a concise executive evidence summary (2-3 sentences, formal higher-education accreditation tone).
4. Provide a clear classification rationale explaining why the artifact satisfies or partially satisfies the mapped criteria.
5. Extract 2 to 5 concise indexing tags (title case, 1-3 words each).
6. List 0 to 3 concrete compliance gaps or follow-up items peer reviewers might flag (empty array if complete).
7. Recommend the most appropriate responsible department.`;

    const response = await ai.models.generateContent({
      model: ACCREDORA_AI_MODEL,
      contents: prompt,
      config: {
        systemInstruction:
          'You are an expert institutional accreditation compliance analyst for higher education (HLC, SACSCOC, ABET). Respond strictly with valid JSON matching the requested schema.',
        thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
        responseMimeType: 'application/json',
        responseSchema: {
          type: Type.OBJECT,
          properties: {
            suggestedCriterionIds: {
              type: Type.ARRAY,
              items: { type: Type.STRING },
              description: 'Exact criterion IDs from the provided catalog that match this document.',
            },
            confidence: {
              type: Type.NUMBER,
              description: 'Alignment confidence percentage between 0 and 100.',
            },
            summary: {
              type: Type.STRING,
              description: 'Formal 2-3 sentence executive summary of the evidence artifact.',
            },
            rationale: {
              type: Type.STRING,
              description: 'Explanation of how the document supports the mapped criteria.',
            },
            tags: {
              type: Type.ARRAY,
              items: { type: Type.STRING },
              description: '2 to 5 concise indexing tags.',
            },
            gaps: {
              type: Type.ARRAY,
              items: { type: Type.STRING },
              description: 'Specific compliance gaps or missing supporting details, if any.',
            },
            recommendedDepartment: {
              type: Type.STRING,
              description: 'Recommended institutional department responsible for this evidence.',
            },
          },
          required: [
            'suggestedCriterionIds',
            'confidence',
            'summary',
            'rationale',
            'tags',
            'gaps',
            'recommendedDepartment',
          ],
        },
      },
    });

    const rawText = (response.text ?? '').trim();
    if (!rawText) {
      return NextResponse.json(
        { error: 'AI classifier returned an empty response. Please try again.' },
        { status: 502 }
      );
    }

    const parsed = JSON.parse(rawText);
    const validIds = new Set(criteria.map((c) => c.id));
    const filteredIds = Array.isArray(parsed.suggestedCriterionIds)
      ? parsed.suggestedCriterionIds.filter((id: unknown): id is string => typeof id === 'string' && validIds.has(id))
      : [];

    return NextResponse.json({
      suggestedCriterionIds: filteredIds.length > 0 ? filteredIds : [criteria[0].id],
      confidence: Math.max(0, Math.min(100, Math.round(Number(parsed.confidence) || 0))),
      summary: String(parsed.summary || '').slice(0, 2400),
      rationale: String(parsed.rationale || '').slice(0, 1400),
      tags: Array.isArray(parsed.tags)
        ? parsed.tags.filter((t: unknown): t is string => typeof t === 'string').slice(0, 8)
        : [],
      gaps: Array.isArray(parsed.gaps)
        ? parsed.gaps.filter((g: unknown): g is string => typeof g === 'string').slice(0, 6)
        : [],
      recommendedDepartment: String(parsed.recommendedDepartment || department || 'Academic Affairs').slice(0, 120),
    });
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Unexpected AI classification error.';
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
