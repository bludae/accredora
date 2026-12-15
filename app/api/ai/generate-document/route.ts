import { NextRequest, NextResponse } from 'next/server';
import { ACCREDORA_AI_MODEL, describeGeminiError, getGeminiClient, withTimeout } from '@/lib/gemini';
import {
  NARRATIVE_TYPE_LABELS,
  buildLocalNarrative,
  buildNarrativePrompt,
  prepareEvidence,
  resolveCitations,
  type NarrativeCriterionInput,
  type NarrativeEvidenceInput,
  type NarrativeRequest,
} from '@/lib/narrative';
import type { DocumentType } from '@/lib/types';

const DOC_TYPES: DocumentType[] = ['self_assessment', 'criterion_narrative', 'gap_remediation', 'executive_summary'];

function str(value: unknown, fallback: string, max: number): string {
  return typeof value === 'string' && value.trim() ? value.trim().slice(0, max) : fallback;
}

function parseCriteria(raw: unknown): NarrativeCriterionInput[] {
  if (!Array.isArray(raw)) return [];
  return raw.slice(0, 60).flatMap((c) => {
    if (!c || typeof c !== 'object') return [];
    const o = c as Record<string, unknown>;
    const code = str(o.code, '', 40);
    if (!code) return [];
    return [
      {
        code,
        title: str(o.title, code, 200),
        description: str(o.description, '', 1200),
        requiredCount: Math.max(0, Math.min(500, Number(o.requiredCount) || 0)),
        verifiedCount: Math.max(0, Math.min(500, Number(o.verifiedCount) || 0)),
        isPlaceholder: Boolean(o.isPlaceholder),
      },
    ];
  });
}

function parseEvidence(raw: unknown): NarrativeEvidenceInput[] {
  if (!Array.isArray(raw)) return [];
  return raw.slice(0, 300).flatMap((e) => {
    if (!e || typeof e !== 'object') return [];
    const o = e as Record<string, unknown>;
    const id = str(o.id, '', 128);
    if (!id) return [];
    const list = (v: unknown, max: number) =>
      Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string').slice(0, max).map((x) => x.slice(0, 200)) : [];
    return [
      {
        id,
        title: str(o.title, 'Untitled evidence', 240),
        fileName: str(o.fileName, 'unknown file', 240),
        department: str(o.department, 'Unassigned', 120),
        status: str(o.status, 'pending', 20),
        summary: str(o.summary, '', 2500),
        criterionCodes: list(o.criterionCodes, 20),
        aiGaps: list(o.aiGaps, 10),
      },
    ];
  });
}

export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const documentType: DocumentType = DOC_TYPES.includes(body.documentType) ? body.documentType : 'self_assessment';
    const scopeTitle = str(body.standardTitle, '', 240);
    if (!scopeTitle) {
      return NextResponse.json({ error: 'Select a NAAC criterion before generating a document.' }, { status: 400 });
    }

    const request: NarrativeRequest = {
      documentType,
      scopeTitle,
      institutionName: str(body.institutionName, 'Don Bosco College, Mampetta, Kozhikode', 200),
      cycleName: str(body.cycleName, 'NAAC accreditation cycle', 200),
      accreditingBody: str(body.accreditingBody, 'NAAC (National Assessment and Accreditation Council)', 200),
      additionalInstructions: str(body.additionalInstructions, '', 1000),
      criteria: parseCriteria(body.criteria),
      evidence: parseEvidence(body.evidence),
    };
    const { citable, excludedCount } = prepareEvidence(request.evidence);
    const title = `${scopeTitle}: ${NARRATIVE_TYPE_LABELS[documentType]}`;
    const confidentialLocalOnly = Boolean(body.confidentialLocalOnly);

    let engine: 'gemini' | 'local' = 'local';
    let notice: string | undefined;
    let draft = '';

    if (confidentialLocalOnly) {
      notice = 'Local-Only Mode is on, so this draft was written on the server from repository data without Gemini.';
    } else {
      try {
        const ai = getGeminiClient();
        const { systemInstruction, prompt } = buildNarrativePrompt(request, citable);
        const response = await withTimeout(
          ai.models.generateContent({
            model: ACCREDORA_AI_MODEL,
            contents: prompt,
            config: { systemInstruction, temperature: 0.3 },
          }),
          90_000
        );
        draft = (response.text ?? '').trim();
        if (draft) engine = 'gemini';
        else notice = 'Gemini returned an empty draft, so a local draft was written instead.';
      } catch (err) {
        notice = `Gemini was unavailable (${describeGeminiError(err)}), so a local draft was written instead.`;
      }
    }

    if (!draft) {
      draft = buildLocalNarrative(request, citable);
    }

    const resolved = resolveCitations(draft.slice(0, 38000), citable);

    return NextResponse.json({
      title,
      contentMarkdown: resolved.markdown,
      citedEvidenceIds: resolved.citedIds,
      engine,
      notice,
      citationCheck: {
        cited: resolved.citedIds.length,
        removedUnknown: resolved.unknownKeys,
        awaitingVerification: resolved.unverifiedKeys,
        excludedEvidence: excludedCount,
      },
    });
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Unexpected document generation error.';
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
