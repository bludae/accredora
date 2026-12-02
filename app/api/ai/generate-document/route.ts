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
    const institutionName = typeof body.institutionName === 'string' ? body.institutionName.trim() : 'Meridian University';
    const cycleName = typeof body.cycleName === 'string' ? body.cycleName.trim() : '2026–2027 Comprehensive Reaffirmation';
    const accreditingBody = typeof body.accreditingBody === 'string' ? body.accreditingBody.trim() : 'Higher Learning Commission (HLC)';
    const additionalInstructions =
      typeof body.additionalInstructions === 'string' ? body.additionalInstructions.trim().slice(0, 1000) : '';
    const criteria: CriterionPayload[] = Array.isArray(body.criteria) ? body.criteria : [];
    const evidence: EvidencePayload[] = Array.isArray(body.evidence) ? body.evidence : [];

    if (!standardTitle) {
      return NextResponse.json({ error: 'Select an accreditation standard before generating a narrative.' }, { status: 400 });
    }

    const ai = getGeminiClient();

    const typeLabels: Record<string, string> = {
      self_assessment: 'Self-Assessment Assurance Argument Section',
      criterion_narrative: 'Criterion-by-Criterion Compliance Narrative',
      gap_remediation: 'Evidence Gap Analysis & Remediation Plan',
      executive_summary: 'Executive Institutional Readiness Summary',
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
                `- [${e.status.toUpperCase()}] ${e.title} (File: ${e.fileName}, Dept: ${e.department}, Criteria: ${e.criterionCodes.join(', ')}): ${e.summary}${
                  e.aiGaps.length > 0 ? ` | Noted Gaps: ${e.aiGaps.join('; ')}` : ''
                }`
            )
            .join('\n')
        : '- No linked evidence artifacts are currently verified for this scope.';

    const prompt = `Draft a formal, audit-ready higher-education accreditation document.

INSTITUTIONAL CONTEXT:
- Institution: ${institutionName}
- Accreditation Cycle: ${cycleName}
- Accrediting Body: ${accreditingBody}
- Document Format: ${typeLabels[documentType] || typeLabels.self_assessment}
- Scope: ${standardTitle}

CRITERIA IN SCOPE:
${criteriaBlock || '- Institutional overview across all standards'}

LINKED EVIDENCE REPOSITORY ARTIFACTS:
${evidenceBlock}

ADDITIONAL AUTHOR GUIDANCE:
${additionalInstructions || 'None provided.'}

REQUIREMENTS:
1. Format in clean Markdown with clear H1/H2/H3 structure and concise executive prose.
2. Cite exact artifact file names in bold (e.g., **Evidence: BOT-Resolution-2026-04-Mission.pdf**) wherever making a compliance claim.
3. Honestly note any criteria with fewer verified artifacts than required or open review gaps in a dedicated "Outstanding Evidence & Action Plan" section—never fabricate evidence that is not listed above.
4. Keep the length focused and readable (roughly 450–750 words).`;

    const response = await ai.models.generateContent({
      model: ACCREDORA_AI_MODEL,
      contents: prompt,
      config: {
        systemInstruction:
          'You are a senior Vice President for Institutional Effectiveness drafting official accreditation filings. Write authoritative, precise, evidence-grounded prose with zero filler or invented citations.',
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
