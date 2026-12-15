import test from 'node:test';
import fs from 'node:fs';
import path from 'node:path';
import {
  assertFails,
  assertSucceeds,
  initializeTestEnvironment,
  type RulesTestEnvironment,
} from '@firebase/rules-unit-testing';
import { doc, getDoc, serverTimestamp, setDoc, updateDoc } from 'firebase/firestore';

const EMULATOR_HOST = process.env.FIRESTORE_EMULATOR_HOST;

test(
  'Firestore Emulator integration tests: approval gating, anti-escalation, PII isolation, and audit immutability',
  { skip: !EMULATOR_HOST ? 'FIRESTORE_EMULATOR_HOST not set; run via firebase emulators:exec' : false },
  async () => {
    const [host, portStr] = (EMULATOR_HOST || '127.0.0.1:8080').split(':');
    const port = Number(portStr || 8080);

    const testEnv: RulesTestEnvironment = await initializeTestEnvironment({
      projectId: 'accredora-emulator-test',
      firestore: {
        host,
        port,
        rules: fs.readFileSync(path.join(process.cwd(), 'firestore.rules'), 'utf8'),
      },
    });

    try {
      await testEnv.withSecurityRulesDisabled(async (context) => {
        const db = context.firestore();
        await setDoc(doc(db, 'users', 'admin-1'), {
          uid: 'admin-1',
          displayName: 'Admin User',
          department: 'Compliance',
          title: 'VP',
          role: 'admin',
          approvalStatus: 'approved',
          visibility: 'institution',
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
        await setDoc(doc(db, 'admins', 'admin-1'), {
          uid: 'admin-1',
          grantedBy: 'admin-1',
          createdAt: serverTimestamp(),
        });
        await setDoc(doc(db, 'users', 'staff-approved'), {
          uid: 'staff-approved',
          displayName: 'Approved Staff',
          department: 'Academic Affairs',
          title: 'Coordinator',
          role: 'staff',
          approvalStatus: 'approved',
          visibility: 'institution',
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
        await setDoc(doc(db, 'users', 'user-pending'), {
          uid: 'user-pending',
          displayName: 'Pending External User',
          department: 'External',
          title: 'Guest',
          role: 'staff',
          approvalStatus: 'pending',
          visibility: 'institution',
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
        await setDoc(doc(db, 'users', 'admin-1', 'private', 'info'), {
          uid: 'admin-1',
          email: 'admin@meridian.edu',
          updatedAt: serverTimestamp(),
        });
        await setDoc(doc(db, 'criteria', 'cr-1-1'), {
          code: 'CR-1.1',
          standardId: 'STD-1',
          standardTitle: 'Standard 1',
          title: 'Mission Statement',
          description: 'Board-approved mission statement.',
          department: 'Compliance',
          assigneeId: 'staff-approved',
          assigneeName: 'Approved Staff',
          requiredCount: 1,
          dueDate: '2027-01-01',
          status: 'active',
          visibility: 'institution',
          createdBy: 'admin-1',
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      });

      const unauthDb = testEnv.unauthenticatedContext().firestore();
      const pendingDb = testEnv
        .authenticatedContext('user-pending', { email_verified: true })
        .firestore();
      const staffDb = testEnv
        .authenticatedContext('staff-approved', { email_verified: true })
        .firestore();
      const adminDb = testEnv
        .authenticatedContext('admin-1', { email_verified: true, role: 'admin', approved: true })
        .firestore();

      // 1. Unauthenticated & pending users cannot read institutional criteria
      await assertFails(getDoc(doc(unauthDb, 'criteria', 'cr-1-1')));
      await assertFails(getDoc(doc(pendingDb, 'criteria', 'cr-1-1')));

      // 2. Approved staff can read criteria, but cannot read admin private PII
      await assertSucceeds(getDoc(doc(staffDb, 'criteria', 'cr-1-1')));
      await assertFails(getDoc(doc(staffDb, 'users', 'admin-1', 'private', 'info')));

      // 3. Pending user cannot self-approve or escalate role
      await assertFails(
        updateDoc(doc(pendingDb, 'users', 'user-pending'), {
          approvalStatus: 'approved',
          role: 'admin',
          updatedAt: serverTimestamp(),
        })
      );

      // 4. Staff cannot forge admin role in auditLogs
      await assertFails(
        setDoc(doc(staffDb, 'auditLogs', 'log-spoof'), {
          actorId: 'staff-approved',
          actorName: 'Approved Staff',
          actorRole: 'admin',
          action: 'ROLE_UPDATED',
          resourceType: 'user',
          resourceId: 'staff-approved',
          summary: 'Spoofed admin log',
          visibility: 'institution',
          createdAt: serverTimestamp(),
        })
      );

      // 5. Admin can read private PII and cannot update/delete audit logs
      await assertSucceeds(getDoc(doc(adminDb, 'users', 'admin-1', 'private', 'info')));
      await assertSucceeds(
        setDoc(doc(adminDb, 'auditLogs', 'log-valid'), {
          actorId: 'admin-1',
          actorName: 'Admin User',
          actorRole: 'admin',
          action: 'TEST_EVENT',
          resourceType: 'system',
          resourceId: 'sys-1',
          summary: 'Valid audit log',
          visibility: 'institution',
          createdAt: serverTimestamp(),
        })
      );
      await assertFails(
        updateDoc(doc(adminDb, 'auditLogs', 'log-valid'), { summary: 'Tampered' })
      );
    } finally {
      await testEnv.cleanup();
    }
  }
);
