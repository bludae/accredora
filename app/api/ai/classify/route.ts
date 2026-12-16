import { NextRequest, NextResponse } from 'next/server';
import { Type, ThinkingLevel } from '@google/genai';
import { ACCREDORA_AI_MODEL, getGeminiClient, withTimeout } from '@/lib/gemini';
import { predictDocumentClass } from '@/lib/ml/classifier-service';
import { classifyByHeading } from '@/lib/ml/heading-rules';
import { extractEntitiesRuleBased } from '@/lib/ml/ner';
import { extractRakeKeywords, extractTextRankKeywords } from '@/lib/ml/keywords';
import { rankCriteriaForDocument, type CriterionEmbedInput } from '@/lib/ml/embeddings';
import {
  EVIDENCE_DOCUMENT_CLASSES,
  type ClassifierModelId,
  type EvidenceDocumentClass,
  type ExtractedEntities,
} from '@/lib/types';

export const runtime = 'nodejs';

export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const title = typeof body.title === 'string' ? body.title.trim() : '';
    const fileName = typeof body.fileName === 'string' ? body.fileName.trim() : '';
    const contentExcerpt =
      typeof body.contentExcerpt === 'string' ? body.contentExcerpt.trim().slice(0, 14000) : '';
    const department = typeof body.department === 'string' ? body.department.trim() : '';
    const criteria: CriterionEmbedInput[] = Array.isArray(body.criteria)
      ? body.criteria.slice(0, 60)
      : [];
    const activeModelId: ClassifierModelId =
      body.activeModelId === 'naive_bayes' ||
      body.activeModelId === 'logistic_regression' ||
      body.activeModelId === 'linear_svm' ||
      body.activeModelId === 'knn'
        ? body.activeModelId
        : 'logistic_regression';
    const confidenceThreshold =
      typeof body.confidenceThreshold === 'number'
        ? Math.max(0.2, Math.min(0.98, body.confidenceThreshold))
        : 0.65;
    const confidentialLocalOnly = Boolean(body.confidentialLocalOnly);
    const adminDepartments: string[] = Array.isArray(body.departments) ? body.departments : [];
    const adminVenues: string[] = Array.isArray(body.venues) ? body.venues : [];
    const adminOrgs: string[] = Array.isArray(body.organisations) ? body.organisations : [];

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

    const combinedText = [title, fileName, department, contentExcerpt].filter(Boolean).join('\n');
    // Keywords and entities come from the document itself, not from its file name
    // ("01-circular-national-seminar.pdf" is not a keyword).
    const documentText = [title, contentExcerpt].filter(Boolean).join('\n');

    // 1. Active scratch ML document classifier + explainability words
    const mlPred = predictDocumentClass(combinedText, activeModelId);
    let documentClass: EvidenceDocumentClass = mlPred.label;
    let documentClassConfidence = Math.round(mlPred.confidence * 100);
    let modelUsed = mlPred.modelName;
    let llmFallback = false;
    const topContributingWords = mlPred.topContributingWords;

    // 1b. When the model is unsure, read the document's own heading ("CIRCULAR No.",
    //     "MEMORANDUM OF UNDERSTANDING", "Minutes of ...") before asking Gemini.
    let headingRuleCue: string | undefined;
    if (mlPred.confidence < confidenceThreshold) {
      const heading = classifyByHeading(title, contentExcerpt);
      if (heading) {
        documentClass = heading.label;
        documentClassConfidence = Math.max(documentClassConfidence, 80);
        modelUsed = `${mlPred.modelName} + heading rules`;
        headingRuleCue = heading.cue;
      }
    }

    // 2. Rule-based NER (Appendix B college entities + Indian date formats)
    const entities: ExtractedEntities = extractEntitiesRuleBased(documentText || combinedText, {
      departments: adminDepartments,
      venues: adminVenues,
      organisations: adminOrgs,
    });

    // 3. RAKE and TextRank keywords from scratch
    const keywords = {
      rake: extractRakeKeywords(documentText || combinedText, 8),
      textRank: extractTextRankKeywords(documentText || combinedText, 8),
    };

    // 4. Criteria mapping via Gemini embeddings (cosine similarity) with automatic TF-IDF fallback
    const criterionSuggestions = await rankCriteriaForDocument(combinedText, criteria, {
      confidentialLocalOnly,
      topK: 3,
    });

    const primarySuggestedIds = criterionSuggestions
      .slice(0, 2)
      .map((s) => s.criterionId);

    // If Confidential / Local-Only Mode is active, return purely local results (zero Gemini calls)
    if (confidentialLocalOnly) {
      return NextResponse.json({
        suggestedCriterionIds: primarySuggestedIds.length > 0 ? primarySuggestedIds : [criteria[0].id],
        confidence: documentClassConfidence,
        summary: `Local-only classification for "${title || fileName}" (${mlPred.modelName}, confidence ${documentClassConfidence}%). External Gemini calls skipped for confidentiality.`,
        rationale: headingRuleCue
          ? `The ML model was unsure (${Math.round(mlPred.confidence * 100)}%), so the type was read from the heading "${headingRuleCue}". Top criteria ranked via local TF-IDF cosine similarity.`
          : `Predicted locally as ${documentClass} via ${mlPred.modelName}. Top criteria ranked via local TF-IDF cosine similarity.`,
        tags: [...keywords.textRank.slice(0, 3), ...keywords.rake.slice(0, 2)].slice(0, 5),
        gaps:
          documentClassConfidence < Math.round(confidenceThreshold * 100)
            ? ['Local confidence below threshold; manual IQAC review recommended (LLM fallback disabled in confidential mode).']
            : [],
        recommendedDepartment: entities.departments[0] || department || 'IQAC',
        documentClass,
        documentClassConfidence,
        modelUsed,
        llmFallback: false,
        topContributingWords,
        entities,
        keywords,
        criterionSuggestions,
        secondOpinionAgreement: 'unavailable' as const,
        secondOpinionCriterionIds: [],
        secondOpinionRationale: 'External Gemini second opinion disabled in Confidential / Local-Only mode.',
      });
    }

    // 5. Gemini second opinion (zero-shot criteria mapping + LLM fallback if below threshold + sparse NER enrichment)
    const needsClassFallback = mlPred.confidence < confidenceThreshold && !headingRuleCue;
    const needsNerFallback =
      entities.dates.length === 0 &&
      entities.people.length === 0 &&
      entities.events.length === 0;

    let secondOpinionAgreement: 'agree' | 'disagree' | 'unavailable' = 'unavailable';
    let secondOpinionCriterionIds: string[] = [];
    let secondOpinionRationale = '';
    let summary = `Automated NAAC classification for "${title || fileName}".`;
    let rationale = criterionSuggestions[0]?.why || 'Aligned by semantic similarity.';
    let tags = keywords.textRank.slice(0, 5);
    let gaps: string[] = [];
    let recommendedDepartment = entities.departments[0] || department || 'IQAC';
    let overallConfidence = documentClassConfidence;

    try {
      const ai = getGeminiClient();
      const criteriaCatalog = criteria
        .map(
          (c) =>
            `- ID: "${c.id}" | Code: ${c.code} | Standard: ${c.standardTitle} | Title: ${c.title} | Hints: ${(c.keywordHints || []).join(', ')} | Requirement: ${c.description}`
        )
        .join('\n');

      const prompt = `Analyze this Don Bosco College, Mampetta, Kozhikode NAAC accreditation evidence document and provide a zero-shot second opinion.

DOCUMENT METADATA:
- Title: ${title || '(unspecified)'}
- File Name: ${fileName || '(unspecified)'}
- Submitted Department: ${department || '(unspecified)'}
- Local Classifier Prediction: ${mlPred.label} (${documentClassConfidence}% via ${mlPred.modelName})
- Embedding Top Criterion: ${criterionSuggestions[0] ? `${criterionSuggestions[0].code} (${Math.round(criterionSuggestions[0].score * 100)}%)` : 'none'}

DOCUMENT TEXT:
${contentExcerpt || '(No extracted text; infer from metadata.)'}

ACTIVE NAAC CRITERIA CATALOG:
${criteriaCatalog}

ALLOWED DOCUMENT CLASSES:
${EVIDENCE_DOCUMENT_CLASSES.join(', ')}

INSTRUCTIONS:
1. Select 1 to 3 matching criterion IDs (exact catalog IDs) as an independent zero-shot second opinion.
2. Predict documentClass from ALLOWED DOCUMENT CLASSES.
3. Provide calibrated alignment confidence (0-100), a 2-3 sentence NAAC executive summary, rationale, 2-5 concise tags, 0-3 compliance gaps, and recommended department.
${needsNerFallback ? '4. Also extract any dates, venues, people, organisations, or event names missed by regex NER.' : ''}`;

      const response = await withTimeout(ai.models.generateContent({
        model: ACCREDORA_AI_MODEL,
        contents: prompt,
        config: {
          systemInstruction:
            'You are an expert NAAC (National Assessment and Accreditation Council) compliance analyst for Don Bosco College, Mampetta, Kozhikode. Return strict JSON only.',
          thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
          responseMimeType: 'application/json',
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              suggestedCriterionIds: { type: Type.ARRAY, items: { type: Type.STRING } },
              documentClass: { type: Type.STRING },
              confidence: { type: Type.NUMBER },
              summary: { type: Type.STRING },
              rationale: { type: Type.STRING },
              tags: { type: Type.ARRAY, items: { type: Type.STRING } },
              gaps: { type: Type.ARRAY, items: { type: Type.STRING } },
              recommendedDepartment: { type: Type.STRING },
              extraDates: { type: Type.ARRAY, items: { type: Type.STRING } },
              extraPeople: { type: Type.ARRAY, items: { type: Type.STRING } },
              extraVenues: { type: Type.ARRAY, items: { type: Type.STRING } },
              extraOrganisations: { type: Type.ARRAY, items: { type: Type.STRING } },
              extraEvents: { type: Type.ARRAY, items: { type: Type.STRING } },
            },
            required: [
              'suggestedCriterionIds',
              'documentClass',
              'confidence',
              'summary',
              'rationale',
              'tags',
              'gaps',
              'recommendedDepartment',
            ],
          },
        },
      }), 45_000);

      const rawText = (response.text ?? '').trim();
      if (rawText) {
        const parsed = JSON.parse(rawText);
        const validIds = new Set(criteria.map((c) => c.id));
        secondOpinionCriterionIds = Array.isArray(parsed.suggestedCriterionIds)
          ? parsed.suggestedCriterionIds.filter(
              (id: unknown): id is string => typeof id === 'string' && validIds.has(id)
            )
          : [];

        const topEmbedId = criterionSuggestions[0]?.criterionId;
        if (topEmbedId && secondOpinionCriterionIds.length > 0) {
          secondOpinionAgreement = secondOpinionCriterionIds.includes(topEmbedId)
            ? 'agree'
            : 'disagree';
        }

        if (needsClassFallback && EVIDENCE_DOCUMENT_CLASSES.includes(parsed.documentClass)) {
          documentClass = parsed.documentClass as EvidenceDocumentClass;
          documentClassConfidence = Math.max(
            0,
            Math.min(100, Math.round(Number(parsed.confidence) || 75))
          );
          modelUsed = `${mlPred.modelName} → Gemini LLM fallback`;
          llmFallback = true;
        }

        if (needsNerFallback) {
          const mergeArr = (base: string[], extra: unknown) => {
            if (!Array.isArray(extra)) return base;
            const set = new Set(base.map((s) => s.toLowerCase()));
            const out = base.slice();
            for (const item of extra) {
              if (typeof item === 'string' && item.trim() && !set.has(item.trim().toLowerCase())) {
                set.add(item.trim().toLowerCase());
                out.push(item.trim());
              }
            }
            return out.slice(0, 10);
          };
          const hadBefore =
            entities.dates.length + entities.people.length + entities.events.length;
          entities.dates = mergeArr(entities.dates, parsed.extraDates);
          entities.people = mergeArr(entities.people, parsed.extraPeople);
          entities.venues = mergeArr(entities.venues, parsed.extraVenues);
          entities.organisations = mergeArr(entities.organisations, parsed.extraOrganisations);
          entities.events = mergeArr(entities.events, parsed.extraEvents);
          const hasAfter =
            entities.dates.length + entities.people.length + entities.events.length;
          if (hasAfter > hadBefore) {
            entities.source = 'rule-based+gemini';
          }
        }

        overallConfidence = Math.max(
          0,
          Math.min(100, Math.round(Number(parsed.confidence) || documentClassConfidence))
        );
        summary = String(parsed.summary || summary).slice(0, 2400);
        rationale = String(parsed.rationale || rationale).slice(0, 1400);
        secondOpinionRationale = rationale;
        if (Array.isArray(parsed.tags) && parsed.tags.length > 0) {
          tags = parsed.tags
            .filter((t: unknown): t is string => typeof t === 'string')
            .slice(0, 8);
        }
        if (Array.isArray(parsed.gaps)) {
          gaps = parsed.gaps
            .filter((g: unknown): g is string => typeof g === 'string')
            .slice(0, 6);
        }
        recommendedDepartment = String(
          parsed.recommendedDepartment || recommendedDepartment
        ).slice(0, 120);
      }
    } catch (geminiErr) {
      console.warn('Gemini second opinion unavailable; returning local ML + embedding results:', geminiErr);
      secondOpinionAgreement = 'unavailable';
      secondOpinionRationale = 'Gemini second opinion temporarily unavailable; showing local ML + similarity results.';
    }
    if (headingRuleCue && !llmFallback) {
      rationale = `The ML model was unsure (${Math.round(mlPred.confidence * 100)}%), so the type was read from the heading "${headingRuleCue}". ${rationale}`;
    }

    const finalCriterionIds =
      secondOpinionCriterionIds.length > 0
        ? secondOpinionCriterionIds
        : primarySuggestedIds.length > 0
        ? primarySuggestedIds
        : [criteria[0].id];

    return NextResponse.json({
      suggestedCriterionIds: finalCriterionIds,
      confidence: overallConfidence,
      summary,
      rationale,
      tags,
      gaps,
      recommendedDepartment,
      documentClass,
      documentClassConfidence,
      modelUsed,
      llmFallback,
      topContributingWords,
      entities,
      keywords,
      criterionSuggestions,
      secondOpinionAgreement,
      secondOpinionCriterionIds,
      secondOpinionRationale,
    });
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Unexpected AI classification error.';
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
