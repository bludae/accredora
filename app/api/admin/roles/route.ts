import { NextRequest, NextResponse } from 'next/server';
import { FieldValue } from 'firebase-admin/firestore';
import { AuthError, verifyRequestAuth } from '@/lib/server/auth';
import { getAdminAuth, getAdminDb } from '@/lib/server/firebase-admin';
import { checkRateLimit } from '@/lib/server/rate-limit';
import { roleUpdateRequestSchema } from '@/lib/server/schemas';

export async function POST(req: NextRequest) {
  try {
    const actor = await verifyRequestAuth(req, {
      requiredRoles: ['admin'],
      requireApproved: true,
    });

    const rl = checkRateLimit(`admin-roles:${actor.uid}`, 30, 60_000);
    if (!rl.allowed) {
      return NextResponse.json(
        { error: 'Rate limit exceeded for role management.' },
        { status: 429, headers: { 'Retry-After': String(rl.retryAfterSeconds) } }
      );
    }

    const json = await req.json();
    const parsed = roleUpdateRequestSchema.safeParse(json);
    if (!parsed.success) {
      return NextResponse.json(
        { error: 'Invalid role update payload.', details: parsed.error.flatten() },
        { status: 400 }
      );
    }

    const { targetUid, role, approvalStatus } = parsed.data;
    if (!role && !approvalStatus) {
      return NextResponse.json(
        { error: 'Specify role or approvalStatus to update.' },
        { status: 400 }
      );
    }

    const db = getAdminDb();
    const targetRef = db.collection('users').doc(targetUid);
    const targetSnap = await targetRef.get();
    if (!targetSnap.exists) {
      return NextResponse.json({ error: 'Target user profile not found.' }, { status: 404 });
    }

    const existing = targetSnap.data() || {};
    const nextRole = role ?? existing.role ?? 'staff';
    const nextApproval = approvalStatus ?? existing.approvalStatus ?? 'approved';

    // Prevent removing the last remaining admin
    if (existing.role === 'admin' && (nextRole !== 'admin' || nextApproval !== 'approved')) {
      const adminsSnap = await db.collection('admins').limit(2).get();
      if (adminsSnap.size <= 1) {
        return NextResponse.json(
          { error: 'Cannot demote or revoke the last remaining institutional administrator.' },
          { status: 409 }
        );
      }
    }

    const batch = db.batch();
    batch.update(targetRef, {
      role: nextRole,
      approvalStatus: nextApproval,
      updatedAt: FieldValue.serverTimestamp(),
    });

    const adminRef = db.collection('admins').doc(targetUid);
    if (nextRole === 'admin' && nextApproval === 'approved') {
      batch.set(adminRef, {
        uid: targetUid,
        grantedBy: actor.uid,
        createdAt: FieldValue.serverTimestamp(),
      });
    } else {
      batch.delete(adminRef);
    }

    const logId = `log-rbac-${Date.now()}`;
    batch.set(db.collection('auditLogs').doc(logId), {
      actorId: actor.uid,
      actorName: actor.displayName.slice(0, 120),
      actorRole: actor.role,
      action: 'ROLE_UPDATED',
      resourceType: 'user',
      resourceId: targetUid,
      summary: `Updated ${String(existing.displayName || targetUid)} to role="${nextRole}", approval="${nextApproval}".`,
      visibility: 'institution',
      createdAt: FieldValue.serverTimestamp(),
    });

    await batch.commit();

    try {
      await getAdminAuth().setCustomUserClaims(targetUid, {
        role: nextRole,
        approved: nextApproval === 'approved',
      });
    } catch {
      // Custom claims sync is best-effort; Firestore remains authoritative
    }

    return NextResponse.json({
      targetUid,
      role: nextRole,
      approvalStatus: nextApproval,
    });
  } catch (error) {
    if (error instanceof AuthError) {
      return NextResponse.json({ error: error.message }, { status: error.status });
    }
    const message = error instanceof Error ? error.message : 'Role update failed.';
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
