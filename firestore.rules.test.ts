import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

const rulesContent = fs.readFileSync(path.join(process.cwd(), 'firestore.rules'), 'utf8');
const storageRulesContent = fs.readFileSync(path.join(process.cwd(), 'storage.rules'), 'utf8');
const blueprint = JSON.parse(fs.readFileSync(path.join(process.cwd(), 'firebase-blueprint.json'), 'utf8'));

test('firestore.rules and storage.rules enforce version 2 and default-deny safety nets', () => {
  assert.match(rulesContent, /rules_version\s*=\s*'2';/);
  assert.match(rulesContent, /match\s+\/\{document=\*\*\}\s*\{\s*allow read, write: if false;/);
  assert.match(storageRulesContent, /rules_version\s*=\s*'2';/);
  assert.match(storageRulesContent, /match\s+\/\{allPaths=\*\*\}\s*\{\s*allow read, write: if false;/);
});

test('all 14 blueprint Firestore collections have explicit match blocks', () => {
  const paths = Object.keys(blueprint.firestore);
  assert.ok(paths.length >= 14, `Expected >= 14 collections, found ${paths.length}`);
  assert.match(rulesContent, /match \/users\/\{userId\}/);
  assert.match(rulesContent, /match \/private\/\{docId\}/);
  assert.match(rulesContent, /match \/admins\/\{adminId\}/);
  assert.match(rulesContent, /match \/criteria\/\{criterionId\}/);
  assert.match(rulesContent, /match \/evidence\/\{evidenceId\}/);
  assert.match(rulesContent, /match \/generatedDocs\/\{docId\}/);
  assert.match(rulesContent, /match \/submissions\/\{submissionId\}/);
  assert.match(rulesContent, /match \/auditLogs\/\{logId\}/);
  assert.match(rulesContent, /match \/templates\/\{templateId\}/);
  assert.match(rulesContent, /match \/trainingSamples\/\{sampleId\}/);
  assert.match(rulesContent, /match \/institutionConfig\/\{configId\}/);
  assert.match(rulesContent, /match \/mlModels\/\{modelId\}/);
  assert.match(rulesContent, /match \/criterionEmbeddings\/\{criterionId\}/);
  assert.match(rulesContent, /match \/evidenceChunks\/\{chunkId\}/);
});

test('Dirty Dozen + NAAC ML protections: PII isolation, email_verified, immutable logs, size caps, and admin-only config/templates', () => {
  // Email verification required for bootstrapped admin & writes
  assert.match(rulesContent, /request\.auth\.token\.email_verified == true/);
  // Private subcollection blocks list and restricts get to owner/admin
  assert.match(rulesContent, /match \/private\/\{docId\}[\s\S]*allow list: if false;/);
  // Audit logs strictly forbid update and delete
  assert.match(rulesContent, /match \/auditLogs\/\{logId\}[\s\S]*allow update: if false;[\s\S]*allow delete: if false;/);
  // Terminal state locking on archived evidence and submitted packages
  assert.match(rulesContent, /existing\(\)\.status != 'archived'/);
  assert.match(rulesContent, /existing\(\)\.status != 'submitted'/);
  // Strict key validation (anti-shadow-field) and size bounds
  assert.match(rulesContent, /data\.keys\(\)\.hasOnly\(/);
  assert.match(rulesContent, /isOptionalBoundedString\(data, 'extractedText', 20000\)/);
  // Temporal integrity on server timestamps
  assert.match(rulesContent, /incoming\(\)\.createdAt == request\.time/);
  assert.match(rulesContent, /incoming\(\)\.updatedAt == request\.time/);
  // Admin-only writes on templates & institutionConfig, immutable trainingSamples
  assert.match(rulesContent, /match \/templates\/\{templateId\}[\s\S]*isAdmin\(\)/);
  assert.match(rulesContent, /match \/institutionConfig\/\{configId\}[\s\S]*allow delete: if false;/);
  assert.match(rulesContent, /match \/trainingSamples\/\{sampleId\}[\s\S]*allow update: if false;/);
  // Storage 15 MB ceiling
  assert.match(storageRulesContent, /15 \* 1024 \* 1024/);
});
