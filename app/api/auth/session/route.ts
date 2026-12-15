import { NextRequest, NextResponse } from 'next/server';
import { FieldValue } from 'firebase-admin/firestore';
import { getAdminAuth, getAdminDb } from '@/lib/server/firebase-admin';
import { extractBearerToken, safeSecretEquals } from '@/lib/server/auth';
import { checkRateLimit } from '@/lib/server/rate-limit';
import type { ApprovalStatus, UserRole } from '@/lib/types';

function isAllowedInstitutionalDomain(email: string): boolean {
  const raw = process.env.APPROVED_INSTITUTIONAL_DOMAINS || '';
  const domains = raw
    .split(',')
    .map((d) => d.trim().toLowerCase())
    .filter(Boolean);
  if (domains.length === 0) return false;
  const emailDomain = email.split('@')[1]?.toLowerCase() || '';
  return domains.includes(emailDomain);
}

export async function POST(req: NextRequest) {
  try {
    const token = extractBearerToken(req);
    if (!token) {
      return NextResponse.json({ error: 'Missing Bearer token.' }, { status: 401 });
    }

    const ip = req.headers.get('x-forwarded-for') || 'unknown';
    const rl = checkRateLimit(`session:${ip}`, 30, 60_000);
    if (!rl.allowed) {
      return NextResponse.json(
        { error: 'Too many authentication requests. Please retry shortly.' },
        { status: 429, headers: { 'Retry-After': String(rl.retryAfterSeconds) } }
      );
    }

    const auth = getAdminAuth();
    const decoded = await auth.verifyIdToken(token, !process.env.FIREBASE_AUTH_EMULATOR_HOST);

    if (!decoded.email_verified) {
      return NextResponse.json(
        { error: 'A verified email address is required to access ACCREDORA.' },
        { status: 403 }
      );
    }

    const db = getAdminDb();
    const uid = decoded.uid;
    const email = typeof decoded.email === 'string' ? decoded.email : '';
    const displayName =
      typeof decoded.name === 'string' && decoded.name.trim()
        ? decoded.name.trim().slice(0, 120)
        : 'Accreditation Member';

    const userRef = db.collection('users').doc(uid);
    const adminRef = db.collection('admins').doc(uid);
    const [userSnap, adminSnap] = await Promise.all([userRef.get(), adminRef.get()]);

    const bootstrapHeader = req.headers.get('x-admin-bootstrap-secret') || '';
    const bootstrapSecret = process.env.ADMIN_BOOTSTRAP_SECRET || '';
    const hasBootstrapPrivilege =
      Boolean(bootstrapSecret) && safeSecretEquals(bootstrapHeader, bootstrapSecret);

    let role: UserRole = 'staff';
    let approvalStatus: ApprovalStatus = 'pending';

    if (!userSnap.exists) {
      if (hasBootstrapPrivilege) {
        role = 'admin';
        approvalStatus = 'approved';
      } else if (email && isAllowedInstitutionalDomain(email)) {
        role = 'staff';
        approvalStatus = 'approved';
      } else {
        role = 'staff';
        approvalStatus = 'pending';
      }

      const batch = db.batch();
      batch.set(userRef, {
        uid,
        displayName,
        department: role === 'admin' ? 'Office of Accreditation & Compliance' : 'Academic Affairs',
        title: role === 'admin' ? 'Accreditation Administrator' : 'Department Coordinator',
        role,
        approvalStatus,
        visibility: 'institution',
        createdAt: FieldValue.serverTimestamp(),
        updatedAt: FieldValue.serverTimestamp(),
      });

      if (email) {
        batch.set(userRef.collection('private').doc('info'), {
          uid,
          email: email.slice(0, 254),
          updatedAt: FieldValue.serverTimestamp(),
        });
      }

      if (role === 'admin') {
        batch.set(adminRef, {
          uid,
          grantedBy: uid,
          createdAt: FieldValue.serverTimestamp(),
        });
        batch.set(db.collection('auditLogs').doc(`log-boot-${Date.now()}`), {
          actorId: uid,
          actorName: displayName,
          actorRole: 'admin',
          action: 'ADMIN_BOOTSTRAPPED',
          resourceType: 'user',
          resourceId: uid,
          summary: 'Provisioned initial administrator via server bootstrap secret.',
          visibility: 'institution',
          createdAt: FieldValue.serverTimestamp(),
        });
      } else {
        batch.set(db.collection('auditLogs').doc(`log-reg-${Date.now()}`), {
          actorId: uid,
          actorName: displayName,
          actorRole: role,
          action: 'USER_REGISTERED',
          resourceType: 'user',
          resourceId: uid,
          summary: `Registered institutional account with status "${approvalStatus}".`,
          visibility: 'institution',
          createdAt: FieldValue.serverTimestamp(),
        });
      }

      await batch.commit();
    } else {
      const data = userSnap.data() || {};
      role = adminSnap.exists
        ? 'admin'
        : data.role === 'admin' || data.role === 'reviewer' || data.role === 'staff'
        ? data.role
        : 'staff';
      approvalStatus = adminSnap.exists
        ? 'approved'
        : data.approvalStatus === 'approved' ||
          data.approvalStatus === 'rejected' ||
          data.approvalStatus === 'pending'
        ? data.approvalStatus
        : 'approved';

      if (hasBootstrapPrivilege && (role !== 'admin' || approvalStatus !== 'approved')) {
        role = 'admin';
        approvalStatus = 'approved';
        const batch = db.batch();
        batch.update(userRef, {
          role: 'admin',
          approvalStatus: 'approved',
          updatedAt: FieldValue.serverTimestamp(),
        });
        batch.set(adminRef, {
          uid,
          grantedBy: uid,
          createdAt: FieldValue.serverTimestamp(),
        });
        await batch.commit();
      }
    }

    // Best-effort custom claims sync (may be unavailable if running without IAM service account)
    try {
      await auth.setCustomUserClaims(uid, {
        role,
        approved: approvalStatus === 'approved',
      });
    } catch {
      // Firestore /users and /admins remain authoritative fallback
    }

    return NextResponse.json({
      uid,
      role,
      approvalStatus,
      approved: approvalStatus === 'approved',
    });
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Session provisioning failed.';
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
