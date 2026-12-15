import { NextRequest, NextResponse } from 'next/server';
import { AuthError, verifyRequestAuth } from '@/lib/server/auth';
import { getAdminDb } from '@/lib/server/firebase-admin';
import { checkRateLimit } from '@/lib/server/rate-limit';
import { safeIdSchema } from '@/lib/server/schemas';
import { computeOverallReadiness } from '@/lib/accreditation';
import { INSTITUTION_NAME } from '@/lib/seed-data';
import type {
  AccreditationCriterion,
  EvidenceArtifact,
  GeneratedNarrative,
  SubmissionPackage,
} from '@/lib/types';

function toIso(val: unknown): string {
  if (val && typeof (val as { toDate?: () => Date }).toDate === 'function') {
    return (val as { toDate: () => Date }).toDate().toISOString();
  }
  if (typeof val === 'string') return val;
  return new Date().toISOString();
}

export async function GET(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const actor = await verifyRequestAuth(req, {
      requiredRoles: ['admin', 'staff', 'reviewer'],
      requireApproved: true,
    });

    const rl = checkRateLimit(`sub-export:${actor.uid}`, 30, 60_000);
    if (!rl.allowed) {
      return NextResponse.json(
        { error: 'Rate limit exceeded for dossier export.' },
        { status: 429, headers: { 'Retry-After': String(rl.retryAfterSeconds) } }
      );
    }

    const { id: rawId } = await context.params;
    const idParsed = safeIdSchema.safeParse(rawId);
    if (!idParsed.success) {
      return NextResponse.json({ error: 'Invalid submission ID.' }, { status: 400 });
    }
    const submissionId = idParsed.data;

    const db = getAdminDb();
    const [subSnap, critSnap, evSnap, docSnap] = await Promise.all([
      db.collection('submissions').doc(submissionId).get(),
      db.collection('criteria').where('visibility', '==', 'institution').get(),
      db.collection('evidence').where('visibility', '==', 'institution').get(),
      db.collection('generatedDocs').where('visibility', '==', 'institution').get(),
    ]);

    if (!subSnap.exists) {
      return NextResponse.json({ error: 'Submission package not found.' }, { status: 404 });
    }

    const subData = subSnap.data() || {};
    const criteria: AccreditationCriterion[] = critSnap.docs.map((d) => {
      const data = d.data();
      return {
        id: d.id,
        code: String(data.code || ''),
        standardId: String(data.standardId || ''),
        standardTitle: String(data.standardTitle || ''),
        title: String(data.title || ''),
        description: String(data.description || ''),
        department: String(data.department || ''),
        assigneeId: String(data.assigneeId || ''),
        assigneeName: String(data.assigneeName || ''),
        requiredCount: Number(data.requiredCount || 1),
        dueDate: String(data.dueDate || ''),
        status: data.status === 'archived' ? 'archived' : 'active',
        visibility: 'institution',
        createdBy: String(data.createdBy || ''),
        createdAt: toIso(data.createdAt),
        updatedAt: toIso(data.updatedAt),
      };
    });

    const evidence: EvidenceArtifact[] = evSnap.docs.map((d) => {
      const data = d.data();
      return {
        id: d.id,
        title: String(data.title || ''),
        fileName: String(data.fileName || ''),
        fileType: String(data.fileType || 'PDF'),
        fileSizeBytes: Number(data.fileSizeBytes || 0),
        department: String(data.department || ''),
        summary: String(data.summary || ''),
        criterionIds: Array.isArray(data.criterionIds) ? data.criterionIds.map(String) : [],
        tags: Array.isArray(data.tags) ? data.tags.map(String) : [],
        aiConfidence: Number(data.aiConfidence || 0),
        aiRationale: String(data.aiRationale || ''),
        aiGaps: Array.isArray(data.aiGaps) ? data.aiGaps.map(String) : [],
        status: data.status || 'pending',
        reviewNote: String(data.reviewNote || ''),
        reviewedBy: String(data.reviewedBy || ''),
        uploadedBy: String(data.uploadedBy || ''),
        uploadedByName: String(data.uploadedByName || ''),
        version: String(data.version || 'v1.0'),
        visibility: 'institution',
        createdAt: toIso(data.createdAt),
        updatedAt: toIso(data.updatedAt),
      };
    });

    const generatedDocs: GeneratedNarrative[] = docSnap.docs.map((d) => {
      const data = d.data();
      return {
        id: d.id,
        title: String(data.title || ''),
        documentType: data.documentType || 'self_assessment',
        standardId: String(data.standardId || 'STD-1'),
        contentMarkdown: String(data.contentMarkdown || ''),
        citedEvidenceIds: Array.isArray(data.citedEvidenceIds) ? data.citedEvidenceIds.map(String) : [],
        status: data.status || 'draft',
        authorId: String(data.authorId || ''),
        authorName: String(data.authorName || ''),
        visibility: 'institution',
        createdAt: toIso(data.createdAt),
        updatedAt: toIso(data.updatedAt),
      };
    });

    const includedSet = new Set(
      Array.isArray(subData.includedDocumentIds) ? subData.includedDocumentIds.map(String) : []
    );

    // Server-verified: only evidence with status === 'verified' in Firestore is included
    const verifiedIncludedEvidence = evidence.filter(
      (e) => e.status === 'verified' && includedSet.has(e.id)
    );

    const submission: SubmissionPackage = {
      id: subSnap.id,
      cycleName: String(subData.cycleName || ''),
      accreditingBody: String(subData.accreditingBody || ''),
      targetDate: String(subData.targetDate || ''),
      includedDocumentIds: verifiedIncludedEvidence.map((e) => e.id),
      checklistCompleted: Array.isArray(subData.checklistCompleted)
        ? subData.checklistCompleted.map(String)
        : [],
      readinessScore: Number(subData.readinessScore || 0),
      status: subData.status || 'draft',
      ownerId: String(subData.ownerId || ''),
      visibility: 'institution',
      createdAt: toIso(subData.createdAt),
      updatedAt: toIso(subData.updatedAt),
    };

    const readiness = computeOverallReadiness(criteria, evidence, generatedDocs, submission);

    const manifest = {
      serverVerified: true,
      exportedByUid: actor.uid,
      exportedAt: new Date().toISOString(),
      institution: INSTITUTION_NAME,
      cycleName: submission.cycleName,
      accreditingBody: submission.accreditingBody,
      targetDate: submission.targetDate,
      status: submission.status,
      readinessScore: readiness.readinessScore,
      overallCompletenessPct: readiness.overallCompletenessPct,
      auditChecks: readiness.auditChecks,
      checklistCompleted: submission.checklistCompleted,
      includedEvidence: verifiedIncludedEvidence.map((e) => ({
        id: e.id,
        title: e.title,
        fileName: e.fileName,
        version: e.version,
        department: e.department,
        criterionIds: e.criterionIds,
        reviewedBy: e.reviewedBy,
        status: e.status,
      })),
      includedNarratives: generatedDocs
        .filter((d) => d.status === 'approved' || d.status === 'finalized')
        .map((d) => ({
          id: d.id,
          title: d.title,
          standardId: d.standardId,
          status: d.status,
        })),
    };

    return NextResponse.json(manifest);
  } catch (error) {
    if (error instanceof AuthError) {
      return NextResponse.json({ error: error.message }, { status: error.status });
    }
    const message = error instanceof Error ? error.message : 'Failed to export dossier.';
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
