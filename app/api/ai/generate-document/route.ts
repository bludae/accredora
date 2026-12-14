import { NextRequest, NextResponse } from 'next/server';
import { ACCREDORA_AI_MODEL, getGeminiClient } from '@/lib/gemini';

interface CriterionPayload {
  code: string;
  title: string;
  description: string;
  requiredCount: number;
  verifiedCount: number;
}

interface EvidencePayload {
  id: string;
  title: string;
  fileName: string;
  department: string;
  status: string;
  summary: string;
  criterionCodes: string[];
  aiGaps: string[];
}

export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const documentType = typeof body.documentType === 'string' ? body.documentType : 'self_assessment';
    const standardTitle = typeof body.standardTitle === 'string' ? body.standardTitle.trim() : '';
    const institutionName =
      typeof body.institutionName === 'string'
        ? body.institutionName.trim()
        : 'Don Bosco College, Mampetta, Kozhikode';
    const cycleName =
      typeof body.cycleName === 'string'
        ? body.cycleName.trim()
        : 'NAAC Cycle 2 — Institutional Evidence Preparation (2026–2027)';
    const accreditingBody =
      typeof body.accreditingBody === 'string'
        ? body.accreditingBody.trim()
        : 'NAAC — National Assessment and Accreditation Council';
    const additionalInstructions =
      typeof body.additionalInstructions === 'string' ? body.additionalInstructions.trim().slice(0, 1000) : '';
    const criteria: CriterionPayload[] = Array.isArray(body.criteria) ? body.criteria : [];
    const evidence: EvidencePayload[] = Array.isArray(body.evidence) ? body.evidence : [];

    if (!standardTitle) {
      return NextResponse.json({ error: 'Select a NAAC criterion before generating a narrative.' }, { status: 400 });
    }

    const ai = getGeminiClient();

    const typeLabels: Record<string, string> = {
      self_assessment: 'NAAC Self-Study Report (SSR) Section Draft',
      criterion_narrative: 'NAAC Criterion-by-Criterion Evidence Narrative',
      gap_remediation: 'IQAC Evidence Gap Analysis & Action Plan',
      executive_summary: 'Executive NAAC Readiness Summary',
    };

    const criteriaBlock = criteria
      .map(
        (c) =>
          `- ${c.code} (${c.title}): ${c.description} [Verified Evidence: ${c.verifiedCount}/${c.requiredCount}]`
      )
      .join('\n');

    const evidenceBlock =
      evidence.length > 0
        ? evidence
            .map(
              (e) =>
                `- [${e.status.toUpperCase()}] ${e.title} (File: ${e.fileName}, Dept: ${e.department}, Indicators: ${e.criterionCodes.join(', ')}): ${e.summary}${
                  e.aiGaps.length > 0 ? ` | Noted Gaps: ${e.aiGaps.join('; ')}` : ''
                }`
            )
            .join('\n')
        : '- No linked evidence artifacts are currently verified for this scope.';

    const prompt = `Draft a formal, evidence-grounded NAAC documentation narrative for Indian higher education.

INSTITUTIONAL CONTEXT:
- Institution: ${institutionName}
- Accreditation Cycle: ${cycleName}
- Accrediting Body: ${accreditingBody}
- Document Format: ${typeLabels[documentType] || typeLabels.self_assessment}
- Scope: ${standardTitle}

NAAC CRITERIA & INDICATORS IN SCOPE:
${criteriaBlock || '- Institutional overview across all NAAC criteria'}

LINKED EVIDENCE REPOSITORY ARTIFACTS:
${evidenceBlock}

ADDITIONAL AUTHOR GUIDANCE:
${additionalInstructions || 'None provided.'}

REQUIREMENTS:
1. Format in clean Markdown with clear H1/H2/H3 structure and formal Indian higher-education IQAC prose.
2. Cite exact artifact file names in bold (e.g., **Evidence: DBC-IQAC-Minutes-2026-Q3.pdf**) wherever referencing supporting records.
3. Honestly note any indicators with fewer verified artifacts than required or open review gaps in a dedicated "Outstanding Evidence & Action Plan" section—never fabricate evidence that is not listed above.
4. Keep the length focused and readable (roughly 450–750 words).`;

    const response = await ai.models.generateContent({
      model: ACCREDORA_AI_MODEL,
      contents: prompt,
      config: {
        systemInstruction:
          'You are an experienced IQAC Coordinator preparing NAAC institutional evidence documentation for an affiliated Indian higher education college (Don Bosco College, Mampetta, Kozhikode). Write precise, evidence-grounded prose with zero filler or invented citations.',
      },
    });

    const markdown = (response.text ?? '').trim();
    if (!markdown) {
      return NextResponse.json(
        { error: 'The document generator returned an empty draft. Please retry.' },
        { status: 502 }
      );
    }

    return NextResponse.json({
      title: `${standardTitle} — ${typeLabels[documentType] || 'Assurance Draft'}`,
      contentMarkdown: markdown.slice(0, 38000),
    });
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Unexpected document generation error.';
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
