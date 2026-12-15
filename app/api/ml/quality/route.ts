import { NextRequest, NextResponse } from 'next/server';
import { Type, ThinkingLevel } from '@google/genai';
import { ACCREDORA_AI_MODEL, getGeminiClient, withTimeout } from '@/lib/gemini';
import { detectDuplicates, type DuplicateCandidateDoc } from '@/lib/ml/duplicates';
import {
  evaluateEvidenceQualityAnomalies,
  type QualityFeatureVector,
} from '@/lib/ml/isolation-forest';
import { extractEntitiesRuleBased } from '@/lib/ml/ner';
import type { QualityFlags } from '@/lib/types';

export const runtime = 'nodejs';

interface ExistingEvidenceRef {
  id: string;
  title: string;
  fileName: string;
  department?: string;
  documentClass?: string;
  sha256?: string;
  dHash?: string;
  extractedText?: string;
  summary?: string;
  ocrConfidence?: number;
  createdAt?: string;
  normalizedDates?: string[];
}

export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const text = typeof body.text === 'string' ? body.text.slice(0, 20000) : '';
    const title = typeof body.title === 'string' ? body.title : '';
    const sha256 = typeof body.sha256 === 'string' ? body.sha256 : undefined;
    const dHash = typeof body.dHash === 'string' ? body.dHash : undefined;
    const exifDate = typeof body.exifDate === 'string' ? body.exifDate : undefined;
    const ocrConfidence =
      typeof body.ocrConfidence === 'number' ? body.ocrConfidence : undefined;
    const imageBase64 = typeof body.imageBase64 === 'string' ? body.imageBase64 : undefined;
    const imageMimeType = typeof body.imageMimeType === 'string' ? body.imageMimeType : undefined;
    const confidentialLocalOnly = Boolean(body.confidentialLocalOnly);

    const existingEvidence: ExistingEvidenceRef[] = Array.isArray(body.existingEvidence)
      ? body.existingEvidence.slice(0, 200)
      : [];

    const combinedText = [title, text].filter(Boolean).join('\n');
    const entities = extractEntitiesRuleBased(combinedText);

    // 1. Duplicate checks (SHA-256, MinHash, TF-IDF cosine, dHash Hamming)
    const corpusDocs: DuplicateCandidateDoc[] = existingEvidence.map((e) => ({
      id: e.id,
      title: e.title,
      fileName: e.fileName,
      sha256: e.sha256,
      dHash: e.dHash,
      text: e.extractedText || e.summary || e.title || '',
    }));

    const duplicateMatches = detectDuplicates(
      {
        sha256,
        dHash,
        text: combinedText,
      },
      corpusDocs
    );

    // 2. Isolation Forest + rule-based anomaly checks
    const baselineFeatures: QualityFeatureVector[] = existingEvidence.map((e) => {
      const len = (e.extractedText || e.summary || '').length;
      const ocr = typeof e.ocrConfidence === 'number' ? e.ocrConfidence : 95;
      return [len, 0, len > 120 ? 1 : 3, ocr];
    });

    const missingEntitiesCount =
      (entities.dates.length === 0 ? 1 : 0) +
      (entities.people.length === 0 ? 1 : 0) +
      (entities.departments.length === 0 ? 1 : 0) +
      (entities.venues.length === 0 ? 1 : 0) +
      (entities.organisations.length === 0 ? 1 : 0);

    const anomaly = evaluateEvidenceQualityAnomalies(
      {
        textLength: text.trim().length,
        normalizedDates: entities.normalizedDates,
        exifDate,
        ocrConfidence,
        missingEntitiesCount,
      },
      baselineFeatures
    );

    const qualityFlags: QualityFlags = {
      isDuplicate: duplicateMatches.length > 0,
      duplicateResolution: duplicateMatches.length > 0 ? 'unresolved' : undefined,
      duplicateMatches,
      anomalyScore: anomaly.anomalyScore,
      isAnomaly: anomaly.isAnomaly,
      anomalyReasons: anomaly.reasons,
      anomalyAcknowledged: false,
    };

    // 3. Optional Gemini Vision photo classification & event-report link suggestion
    let photoType: string | undefined;
    let photoCaption: string | undefined;
    let suggestedEventLinks: Array<{ evidenceId: string; title: string; reason: string }> = [];

    if (imageBase64 && imageMimeType && imageMimeType.startsWith('image/')) {
      if (!confidentialLocalOnly && process.env.GEMINI_API_KEY) {
        try {
          const ai = getGeminiClient();
          const visionRes = await withTimeout(ai.models.generateContent({
            model: ACCREDORA_AI_MODEL,
            contents: [
              {
                inlineData: {
                  mimeType: imageMimeType,
                  data: imageBase64.replace(/^data:[^;]+;base64,/, ''),
                },
              },
              'Classify this Don Bosco College NAAC campus photograph into one photoType (seminar, workshop, cultural, sports, nss_ncc, award, other) and provide a concise one-line caption suitable for a NAAC evidence dossier. Return JSON only.',
            ],
            config: {
              thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
              responseMimeType: 'application/json',
              responseSchema: {
                type: Type.OBJECT,
                properties: {
                  photoType: { type: Type.STRING },
                  caption: { type: Type.STRING },
                },
                required: ['photoType', 'caption'],
              },
            },
          }), 30_000);
          const raw = (visionRes.text ?? '').trim();
          if (raw) {
            const parsed = JSON.parse(raw);
            photoType = String(parsed.photoType || 'other').slice(0, 32);
            photoCaption = String(parsed.caption || '').slice(0, 220);
          }
        } catch (visionErr) {
          console.warn('Gemini Vision photo caption unavailable:', visionErr);
        }
      }

      // Suggest linking photo to matching event/workshop/activity reports by EXIF date proximity or entity overlap
      const reportCandidates = existingEvidence.filter(
        (e) =>
          e.documentClass === 'event_report' ||
          e.documentClass === 'workshop_report' ||
          e.documentClass === 'activity_report' ||
          /report|workshop|seminar|camp|event/i.test(e.title)
      );

      suggestedEventLinks = reportCandidates
        .map((rep) => {
          const reasons: string[] = [];
          let score = 0;

          if (exifDate && rep.createdAt) {
            const diff = Math.abs(Date.parse(exifDate) - Date.parse(rep.createdAt)) / 86400000;
            if (!Number.isNaN(diff) && diff <= 21) {
              score += 2;
              reasons.push(`EXIF date within ${Math.round(diff)} days`);
            }
          }
          if (photoCaption && rep.title) {
            const capLower = photoCaption.toLowerCase();
            const repWords = rep.title.toLowerCase().split(/\s+/).filter((w) => w.length > 4);
            const shared = repWords.filter((w) => capLower.includes(w));
            if (shared.length > 0) {
              score += shared.length;
              reasons.push(`shared terms: ${shared.slice(0, 3).join(', ')}`);
            }
          }
          if (photoType && rep.title.toLowerCase().includes(photoType.replace('_', ' '))) {
            score += 1.5;
            reasons.push(`matches photo type (${photoType})`);
          }

          return {
            evidenceId: rep.id,
            title: rep.title,
            score,
            reason: reasons.length > 0 ? reasons.join(' · ') : 'Recent campus event/activity report',
          };
        })
        .sort((a, b) => b.score - a.score)
        .slice(0, 3)
        .map(({ evidenceId, title: repTitle, reason }) => ({
          evidenceId,
          title: repTitle,
          reason,
        }));
    }

    return NextResponse.json({
      qualityFlags,
      photoType,
      photoCaption,
      suggestedEventLinks,
    });
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Quality check failed.';
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
