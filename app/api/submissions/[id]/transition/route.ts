import { NextRequest, NextResponse } from 'next/server';
import { FieldValue } from 'firebase-admin/firestore';
import { AuthError, verifyRequestAuth } from '@/lib/server/auth';
import { getAdminDb } from '@/lib/server/firebase-admin';
import { checkRateLimit } from '@/lib/server/rate-limit';
import { safeIdSchema, submissionTransitionSchema } from '@/lib/server/schemas';
import { computeOverallReadiness } from '@/lib/accreditation';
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

export async function POST(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const actor = await verifyRequestAuth(req, {
      requiredRoles: ['admin'],
      requireApproved: true,
    });

    const rl = checkRateLimit(`sub-transition:${actor.uid}`, 20, 60_000);
    if (!rl.allowed) {
      return NextResponse.json(
        { error: 'Rate limit exceeded for submission transitions.' },
        { status: 429, headers: { 'Retry-After': String(rl.retryAfterSeconds) } }
      );
    }

    const { id: rawId } = await context.params;
    const idParsed = safeIdSchema.safeParse(rawId);
    if (!idParsed.success) {
      return NextResponse.json({ error: 'Invalid submission ID.' }, { status: 400 });
    }
    const submissionId = idParsed.data;

    const body = await req.json();
    const parsed = submissionTransitionSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: 'Invalid transition payload.', details: parsed.error.flatten() },
        { status: 400 }
      );
    }

    const { targetStatus } = parsed.data;
    const db = getAdminDb();
    const subRef = db.collection('submissions').doc(submissionId);

    const [subSnap, critSnap, evSnap, docSnap] = await Promise.all([
      subRef.get(),
      db.collection('criteria').where('visibility', '==', 'institution').get(),
      db.collection('evidence').where('visibility', '==', 'institution').get(),
      db.collection('generatedDocs').where('visibility', '==', 'institution').get(),
    ]);

    if (!subSnap.exists) {
      return NextResponse.json({ error: 'Submission package not found.' }, { status: 404 });
    }

    const subData = subSnap.data() || {};
    if (subData.status === 'submitted') {
      return NextResponse.json(
        { error: 'Submitted dossier is permanently locked and cannot be modified.' },
        { status: 409 }
      );
    }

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

    const verifiedIds = new Set(evidence.filter((e) => e.status === 'verified').map((e) => e.id));
    const rawIncluded = Array.isArray(subData.includedDocumentIds)
      ? subData.includedDocumentIds.map(String)
      : [];
    const serverVerifiedIncludedIds = rawIncluded.filter((id) => verifiedIds.has(id));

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

    const submission: SubmissionPackage = {
      id: subSnap.id,
      cycleName: String(subData.cycleName || ''),
      accreditingBody: String(subData.accreditingBody || ''),
      targetDate: String(subData.targetDate || ''),
      includedDocumentIds: serverVerifiedIncludedIds,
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
    const blockers = readiness.auditChecks.filter((c) => !c.passed && c.severity === 'blocker');

    if ((targetStatus === 'locked' || targetStatus === 'submitted') && blockers.length > 0) {
      return NextResponse.json(
        {
          error: `Cannot transition to "${targetStatus}": ${blockers.length} blocking audit check(s) failed.`,
          blockers,
          readiness,
        },
        { status: 422 }
      );
    }

    const batch = db.batch();
    batch.update(subRef, {
      status: targetStatus,
      readinessScore: readiness.readinessScore,
      includedDocumentIds: serverVerifiedIncludedIds,
      updatedAt: FieldValue.serverTimestamp(),
    });

    batch.set(db.collection('auditLogs').doc(`log-sub-${Date.now()}`), {
      actorId: actor.uid,
      actorName: actor.displayName.slice(0, 120),
      actorRole: actor.role,
      action: `SUBMISSION_${targetStatus.toUpperCase()}`,
      resourceType: 'submission',
      resourceId: submissionId,
      summary: `Server-verified transition of "${submission.cycleName}" to "${targetStatus}" (Readiness ${readiness.readinessScore}%, ${serverVerifiedIncludedIds.length} verified artifacts).`,
      visibility: 'institution',
      createdAt: FieldValue.serverTimestamp(),
    });

    await batch.commit();

    return NextResponse.json({
      id: submissionId,
      status: targetStatus,
      readinessScore: readiness.readinessScore,
      includedDocumentIds: serverVerifiedIncludedIds,
      serverVerified: true,
    });
  } catch (error) {
    if (error instanceof AuthError) {
      return NextResponse.json({ error: error.message }, { status: error.status });
    }
    const message = error instanceof Error ? error.message : 'Submission transition failed.';
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
