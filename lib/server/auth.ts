import { timingSafeEqual } from 'node:crypto';
import type { NextRequest } from 'next/server';
import { getAdminAuth, getAdminDb } from './firebase-admin';
import type { ApprovalStatus, UserRole } from '@/lib/types';

export interface AuthenticatedContext {
  uid: string;
  email: string;
  emailVerified: boolean;
  displayName: string;
  department: string;
  role: UserRole;
  approvalStatus: ApprovalStatus;
  isAdmin: boolean;
}

export class AuthError extends Error {
  status: number;
  constructor(message: string, status = 401) {
    super(message);
    this.status = status;
  }
}

export function extractBearerToken(req: NextRequest): string | null {
  const header = req.headers.get('authorization') || req.headers.get('Authorization');
  if (!header) return null;
  const match = /^Bearer\s+(.+)$/i.exec(header.trim());
  return match ? match[1].trim() : null;
}

export function safeSecretEquals(provided: string, expected: string): boolean {
  const a = Buffer.from(provided, 'utf8');
  const b = Buffer.from(expected, 'utf8');
  if (a.length !== b.length) return false;
  return timingSafeEqual(a, b);
}

/**
 * Verifies the Firebase ID token from Authorization: Bearer <token>,
 * checks institutional approval status and role against Firestore /users & /admins,
 * and enforces optional role and approval constraints.
 */
export async function verifyRequestAuth(
  req: NextRequest,
  options?: {
    requiredRoles?: UserRole[];
    requireApproved?: boolean;
  }
): Promise<AuthenticatedContext> {
  const token = extractBearerToken(req);
  if (!token) {
    throw new AuthError('Missing Bearer authentication token.', 401);
  }

  let decoded;
  try {
    decoded = await getAdminAuth().verifyIdToken(token, !process.env.FIREBASE_AUTH_EMULATOR_HOST);
  } catch {
    throw new AuthError('Invalid or expired Firebase ID token.', 401);
  }

  const emailVerified = Boolean(decoded.email_verified);
  if (!emailVerified) {
    throw new AuthError('Verified email address is required for institutional access.', 403);
  }

  const db = getAdminDb();
  const [userSnap, adminSnap] = await Promise.all([
    db.collection('users').doc(decoded.uid).get(),
    db.collection('admins').doc(decoded.uid).get(),
  ]);

  const userData = userSnap.exists ? userSnap.data() : undefined;
  const isAdminRegistry = adminSnap.exists;

  const role: UserRole = isAdminRegistry
    ? 'admin'
    : userData?.role === 'admin' || userData?.role === 'reviewer' || userData?.role === 'staff'
    ? userData.role
    : 'staff';

  const approvalStatus: ApprovalStatus = isAdminRegistry
    ? 'approved'
    : userData?.approvalStatus === 'approved' ||
      userData?.approvalStatus === 'rejected' ||
      userData?.approvalStatus === 'pending'
    ? userData.approvalStatus
    : userSnap.exists
    ? 'approved' // backwards-compatible for existing approved records without the new field
    : 'pending';

  const requireApproved = options?.requireApproved ?? true;
  if (requireApproved && approvalStatus !== 'approved') {
    throw new AuthError(
      'Institutional access is pending administrator approval.',
      403
    );
  }

  if (options?.requiredRoles && !options.requiredRoles.includes(role)) {
    throw new AuthError(
      `Role "${role}" is not authorized for this operation.`,
      403
    );
  }

  return {
    uid: decoded.uid,
    email: typeof decoded.email === 'string' ? decoded.email : '',
    emailVerified,
    displayName:
      typeof userData?.displayName === 'string'
        ? userData.displayName
        : typeof decoded.name === 'string'
        ? decoded.name
        : 'Institutional Member',
    department:
      typeof userData?.department === 'string' ? userData.department : 'Academic Affairs',
    role,
    approvalStatus,
    isAdmin: role === 'admin',
  };
}
