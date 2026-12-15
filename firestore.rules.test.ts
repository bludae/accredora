import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

const rulesContent = fs.readFileSync(path.join(process.cwd(), 'firestore.rules'), 'utf8');
const blueprint = JSON.parse(fs.readFileSync(path.join(process.cwd(), 'firebase-blueprint.json'), 'utf8'));

test('firestore.rules starts with rules_version 2 and default-deny safety net', () => {
  assert.match(rulesContent, /rules_version\s*=\s*'2';/);
  assert.match(rulesContent, /match\s+\/\{document=\*\*\}\s*\{\s*allow read, write: if false;/);
});

test('all blueprint Firestore collections have explicit match blocks', () => {
  const paths = Object.keys(blueprint.firestore);
  assert.ok(paths.length >= 8);
  assert.match(rulesContent, /match \/users\/\{userId\}/);
  assert.match(rulesContent, /match \/private\/\{docId\}/);
  assert.match(rulesContent, /match \/admins\/\{adminId\}/);
  assert.match(rulesContent, /match \/criteria\/\{criterionId\}/);
  assert.match(rulesContent, /match \/evidence\/\{evidenceId\}/);
  assert.match(rulesContent, /match \/generatedDocs\/\{docId\}/);
  assert.match(rulesContent, /match \/submissions\/\{submissionId\}/);
  assert.match(rulesContent, /match \/auditLogs\/\{logId\}/);
});

test('Dirty Dozen protections: PII isolation, email_verified, immutable audit logs, and terminal state locking', () => {
  // Email verification required for bootstrapped admin & writes
  assert.match(rulesContent, /request\.auth\.token\.email_verified == true/);
  // Private subcollection blocks list and restricts get to owner/admin
  assert.match(rulesContent, /match \/private\/\{docId\}[\s\S]*allow list: if false;/);
  // Audit logs strictly forbid update and delete
  assert.match(rulesContent, /match \/auditLogs\/\{logId\}[\s\S]*allow update: if false;[\s\S]*allow delete: if false;/);
  // Terminal state locking on archived evidence and submitted packages
  assert.match(rulesContent, /existing\(\)\.status != 'archived'/);
  assert.match(rulesContent, /existing\(\)\.status != 'submitted'/);
  // Strict key validation (anti-shadow-field)
  assert.match(rulesContent, /data\.keys\(\)\.hasOnly\(/);
  // Temporal integrity on server timestamps
  assert.match(rulesContent, /incoming\(\)\.createdAt == request\.time/);
  assert.match(rulesContent, /incoming\(\)\.updatedAt == request\.time/);
  // No hardcoded admin email and institutional approval gating enforced
  assert.doesNotMatch(rulesContent, /safwancgm@gmail\.com/);
  assert.match(rulesContent, /function isApprovedMember\(\)/);
  assert.match(rulesContent, /approvalStatus in \['pending', 'approved', 'rejected'\]/);
});
