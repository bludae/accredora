import test from 'node:test';
import assert from 'node:assert/strict';
import {
  computeCriterionCompleteness,
  computeOverallReadiness,
  computeStandardCompleteness,
  formatFileSize,
  hasPermission,
  sanitizeId,
  validateCriterionInput,
  validateEvidenceInput,
} from './accreditation';
import type { AccreditationCriterion, EvidenceArtifact, GeneratedNarrative, SubmissionPackage } from './types';

const sampleCriteria: AccreditationCriterion[] = [
  {
    id: 'cr-1-1',
    code: 'CR-1.1',
    standardId: 'STD-1',
    standardTitle: 'Standard 1: Mission & Integrity',
    title: 'Board-Approved Mission Statement',
    description: 'Mission statement publicly articulated and periodically reviewed.',
    department: 'Institutional Effectiveness',
    assigneeId: 'staff-1',
    assigneeName: 'Dr. Elena Rostova',
    requiredCount: 2,
    dueDate: '2026-12-20',
    status: 'active',
    visibility: 'institution',
    createdBy: 'admin-1',
    createdAt: '2026-10-01T10:00:00Z',
    updatedAt: '2026-10-01T10:00:00Z',
  },
  {
    id: 'cr-2-1',
    code: 'CR-2.1',
    standardId: 'STD-2',
    standardTitle: 'Standard 2: Governance & Ethics',
    title: 'Conflict of Interest Disclosures',
    description: 'Annual board and officer conflict of interest compliance filings.',
    department: 'Office of General Counsel',
    assigneeId: 'staff-2',
    assigneeName: 'Marcus Vance',
    requiredCount: 2,
    dueDate: '2027-01-15',
    status: 'active',
    visibility: 'institution',
    createdBy: 'admin-1',
    createdAt: '2026-10-01T10:00:00Z',
    updatedAt: '2026-10-01T10:00:00Z',
  },
];

const sampleEvidence: EvidenceArtifact[] = [
  {
    id: 'ev-1',
    title: 'Board Mission Review Minutes 2026',
    fileName: 'board-mission-minutes-2026.pdf',
    fileType: 'PDF',
    fileSizeBytes: 512000,
    department: 'Institutional Effectiveness',
    summary: 'Approved minutes documenting annual mission review.',
    criterionIds: ['cr-1-1'],
    tags: ['Mission', 'Board'],
    aiConfidence: 96,
    aiRationale: 'Directly confirms board mission ratification.',
    aiGaps: [],
    status: 'verified',
    reviewNote: 'Verified by Accreditation Chair.',
    reviewedBy: 'admin-1',
    uploadedBy: 'staff-1',
    uploadedByName: 'Dr. Elena Rostova',
    version: 'v1.0',
    visibility: 'institution',
    createdAt: '2026-11-01T10:00:00Z',
    updatedAt: '2026-11-02T10:00:00Z',
  },
  {
    id: 'ev-2',
    title: 'University Mission Charter Public Filing',
    fileName: 'mission-charter-2026.pdf',
    fileType: 'PDF',
    fileSizeBytes: 245000,
    department: 'Institutional Effectiveness',
    summary: 'Public charter published in the academic catalog.',
    criterionIds: ['cr-1-1'],
    tags: ['Mission', 'Catalog'],
    aiConfidence: 93,
    aiRationale: 'Confirms public articulation of institutional mission.',
    aiGaps: [],
    status: 'verified',
    reviewNote: 'Approved.',
    reviewedBy: 'admin-1',
    uploadedBy: 'staff-1',
    uploadedByName: 'Dr. Elena Rostova',
    version: 'v1.0',
    visibility: 'institution',
    createdAt: '2026-11-03T10:00:00Z',
    updatedAt: '2026-11-04T10:00:00Z',
  },
  {
    id: 'ev-3',
    title: 'Draft Ethics Disclosure Form',
    fileName: 'ethics-disclosure-draft.docx',
    fileType: 'DOCX',
    fileSizeBytes: 120000,
    department: 'Office of General Counsel',
    summary: 'Preliminary conflict of interest form awaiting signature audit.',
    criterionIds: ['cr-2-1'],
    tags: ['Ethics'],
    aiConfidence: 82,
    aiRationale: 'Matches governance conflict policy template.',
    aiGaps: ['Missing signed trustee summary log'],
    status: 'under_review',
    reviewNote: '',
    reviewedBy: '',
    uploadedBy: 'staff-2',
    uploadedByName: 'Marcus Vance',
    version: 'v0.9',
    visibility: 'institution',
    createdAt: '2026-11-05T10:00:00Z',
    updatedAt: '2026-11-05T10:00:00Z',
  },
];

test('RBAC permission matrix strictly enforces Admin, Staff, and Reviewer boundaries', () => {
  assert.equal(hasPermission('admin', 'manage_criteria'), true);
  assert.equal(hasPermission('admin', 'manage_roles'), true);
  assert.equal(hasPermission('admin', 'lock_submission'), true);

  assert.equal(hasPermission('staff', 'upload_evidence'), true);
  assert.equal(hasPermission('staff', 'generate_documents'), true);
  assert.equal(hasPermission('staff', 'manage_criteria'), false);
  assert.equal(hasPermission('staff', 'approve_evidence'), false);
  assert.equal(hasPermission('staff', 'manage_roles'), false);

  assert.equal(hasPermission('reviewer', 'view_audit_logs'), true);
  assert.equal(hasPermission('reviewer', 'upload_evidence'), false);
  assert.equal(hasPermission('reviewer', 'approve_evidence'), false);
  assert.equal(hasPermission('reviewer', 'lock_submission'), false);
});

test('computeCriterionCompleteness accurately tracks verified, in-review, and gap counts', () => {
  const c1 = computeCriterionCompleteness(sampleCriteria[0], sampleEvidence);
  assert.equal(c1.verifiedCount, 2);
  assert.equal(c1.percentage, 100);
  assert.equal(c1.missingCount, 0);
  assert.equal(c1.complianceState, 'compliant');

  const c2 = computeCriterionCompleteness(sampleCriteria[1], sampleEvidence);
  assert.equal(c2.verifiedCount, 0);
  assert.equal(c2.inReviewCount, 1);
  assert.equal(c2.percentage, 0);
  assert.equal(c2.missingCount, 2);
  assert.equal(c2.complianceState, 'in_progress');
});

test('computeStandardCompleteness and computeOverallReadiness calculate weighted readiness and blockers', () => {
  const standards = computeStandardCompleteness(sampleCriteria, sampleEvidence);
  assert.equal(standards.length, 2);
  assert.equal(standards[0].percentage, 100);
  assert.equal(standards[1].percentage, 0);

  const docs: GeneratedNarrative[] = [
    {
      id: 'doc-1',
      title: 'Standard 1 Assurance Argument',
      documentType: 'self_assessment',
      standardId: 'STD-1',
      contentMarkdown: '# Standard 1\nComprehensive mission evidence narrative.',
      citedEvidenceIds: ['ev-1', 'ev-2'],
      status: 'approved',
      authorId: 'admin-1',
      authorName: 'Dr. Priya Nair',
      visibility: 'institution',
      createdAt: '2026-11-10T10:00:00Z',
      updatedAt: '2026-11-10T10:00:00Z',
    },
  ];
  const pkg: SubmissionPackage = {
    id: 'sub-1',
    cycleName: '2026-2027 Reaffirmation',
    accreditingBody: 'Higher Learning Commission',
    targetDate: '2027-03-01',
    includedDocumentIds: ['ev-1', 'ev-2'],
    checklistCompleted: ['c1', 'c2'],
    readinessScore: 0,
    status: 'draft',
    ownerId: 'admin-1',
    visibility: 'institution',
    createdAt: '2026-11-01T00:00:00Z',
    updatedAt: '2026-11-10T00:00:00Z',
  };

  const readiness = computeOverallReadiness(sampleCriteria, sampleEvidence, docs, pkg);
  assert.equal(readiness.overallCompletenessPct, 50);
  assert.equal(readiness.pendingReviewCount, 1);
  assert.equal(readiness.deficientCriteriaCount, 0);
  assert.equal(readiness.auditChecks.find((c) => c.id === 'chk-evidence-threshold')?.passed, false);
  assert.equal(readiness.auditChecks.find((c) => c.id === 'chk-dossier-manifest')?.passed, true);
});

test('input validation rejects missing fields and enforces schema boundaries', () => {
  const badEvidence = validateEvidenceInput({
    title: '',
    fileName: '',
    department: '',
    summary: 'short',
    criterionIds: [],
  });
  assert.equal(badEvidence.valid, false);
  assert.ok(badEvidence.errors.title);
  assert.ok(badEvidence.errors.fileName);
  assert.ok(badEvidence.errors.summary);
  assert.ok(badEvidence.errors.criterionIds);

  const badCriterion = validateCriterionInput({
    code: 'X',
    standardId: 'BAD ID!',
    standardTitle: 'S',
    title: 'Ok',
    description: '123',
    department: '',
    requiredCount: 0,
    dueDate: '',
  });
  assert.equal(badCriterion.valid, false);
  assert.ok(badCriterion.errors.code);
  assert.ok(badCriterion.errors.standardId);
  assert.ok(badCriterion.errors.requiredCount);
});

test('utility formatters produce deterministic outputs', () => {
  assert.equal(formatFileSize(512), '512 B');
  assert.equal(formatFileSize(2048), '2.0 KB');
  assert.equal(formatFileSize(2 * 1024 * 1024), '2.00 MB');
  assert.equal(sanitizeId('CR 1.1 / Mission!'), 'CR-1-1-Mission');
});
