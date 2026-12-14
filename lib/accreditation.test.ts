import test from 'node:test';
import assert from 'node:assert/strict';
import {
  computeCriterionCompleteness,
  computeOverallReadiness,
  computeStandardCompleteness,
  criteriaToCsv,
  formatFileSize,
  hasPermission,
  parseCriteriaCsv,
  sanitizeId,
  validateCriterionInput,
  validateEvidenceInput,
} from './accreditation';
import type { AccreditationCriterion, EvidenceArtifact, GeneratedNarrative, SubmissionPackage } from './types';

const sampleCriteria: AccreditationCriterion[] = [
  {
    id: 'naac-1-1',
    code: '1.1',
    standardId: 'C1',
    standardTitle: 'Criterion 1: Curricular Aspects',
    title: 'Curriculum design and syllabus revision',
    description: 'Academic calendar and syllabus revision compliance documentation.',
    department: 'Computer Applications',
    assigneeId: 'user-staff-1',
    assigneeName: 'Prof. Rahul Menon',
    requiredCount: 2,
    dueDate: '2027-01-15',
    status: 'active',
    visibility: 'institution',
    createdBy: 'user-admin-1',
    createdAt: '2026-10-01T10:00:00Z',
    updatedAt: '2026-10-01T10:00:00Z',
    keywordHints: ['curriculum', 'syllabus', 'FYUGP'],
    isPlaceholder: true,
  },
  {
    id: 'naac-3-2',
    code: '3.2',
    standardId: 'C3',
    standardTitle: 'Criterion 3: Research, Innovations and Extension',
    title: 'Extension, NSS and community outreach',
    description: 'NSS special camps and community outreach documentation.',
    department: 'NSS Unit',
    assigneeId: 'user-staff-3',
    assigneeName: 'Mr. Arjun Das',
    requiredCount: 2,
    dueDate: '2027-02-10',
    status: 'active',
    visibility: 'institution',
    createdBy: 'user-admin-1',
    createdAt: '2026-10-01T10:00:00Z',
    updatedAt: '2026-10-01T10:00:00Z',
    keywordHints: ['NSS', 'extension', 'community'],
    isPlaceholder: true,
  },
];

const sampleEvidence: EvidenceArtifact[] = [
  {
    id: 'ev-1',
    title: 'FYUGP Curriculum Delivery Plan',
    fileName: 'DBC-Academic-Calendar-FYUGP-2026.pdf',
    fileType: 'PDF',
    fileSizeBytes: 512000,
    department: 'IQAC',
    summary: 'Approved academic calendar and syllabus delivery plans.',
    criterionIds: ['naac-1-1'],
    tags: ['FYUGP', 'Curriculum'],
    aiConfidence: 96,
    aiRationale: 'Directly confirms curriculum delivery planning.',
    aiGaps: [],
    status: 'verified',
    reviewNote: 'Verified by IQAC Coordinator.',
    reviewedBy: 'Dr. Anitha Joseph',
    uploadedBy: 'user-staff-1',
    uploadedByName: 'Prof. Rahul Menon',
    version: 'v1.0',
    visibility: 'institution',
    createdAt: '2026-11-01T10:00:00Z',
    updatedAt: '2026-11-02T10:00:00Z',
  },
  {
    id: 'ev-2',
    title: 'Board of Studies Syllabus Feedback',
    fileName: 'DBC-BoS-Syllabus-Feedback-2026.pdf',
    fileType: 'PDF',
    fileSizeBytes: 245000,
    department: 'Computer Applications',
    summary: 'Departmental syllabus revision recommendations sent to University of Calicut.',
    criterionIds: ['naac-1-1'],
    tags: ['Syllabus', 'BoS'],
    aiConfidence: 93,
    aiRationale: 'Confirms syllabus feedback loop.',
    aiGaps: [],
    status: 'verified',
    reviewNote: 'Approved.',
    reviewedBy: 'Dr. Anitha Joseph',
    uploadedBy: 'user-staff-1',
    uploadedByName: 'Prof. Rahul Menon',
    version: 'v1.0',
    visibility: 'institution',
    createdAt: '2026-11-03T10:00:00Z',
    updatedAt: '2026-11-04T10:00:00Z',
  },
  {
    id: 'ev-3',
    title: 'Draft NSS Camp Report',
    fileName: 'DBC-NSS-Camp-Draft.docx',
    fileType: 'DOCX',
    fileSizeBytes: 120000,
    department: 'NSS Unit',
    summary: 'Preliminary NSS community outreach report awaiting attendance sheet.',
    criterionIds: ['naac-3-2'],
    tags: ['NSS'],
    aiConfidence: 82,
    aiRationale: 'Matches extension outreach criteria.',
    aiGaps: ['Missing signed volunteer register'],
    status: 'under_review',
    reviewNote: '',
    reviewedBy: '',
    uploadedBy: 'user-staff-3',
    uploadedByName: 'Mr. Arjun Das',
    version: 'v0.9',
    visibility: 'institution',
    createdAt: '2026-11-05T10:00:00Z',
    updatedAt: '2026-11-05T10:00:00Z',
  },
];

test('RBAC permission matrix strictly enforces Admin, Staff, and Reviewer boundaries', () => {
  assert.equal(hasPermission('admin', 'manage_criteria'), true);
  assert.equal(hasPermission('admin', 'manage_ml_models'), true);
  assert.equal(hasPermission('admin', 'manage_templates'), true);
  assert.equal(hasPermission('admin', 'view_insights'), true);
  assert.equal(hasPermission('admin', 'lock_submission'), true);

  assert.equal(hasPermission('staff', 'upload_evidence'), true);
  assert.equal(hasPermission('staff', 'generate_documents'), true);
  assert.equal(hasPermission('staff', 'manage_criteria'), false);
  assert.equal(hasPermission('staff', 'manage_ml_models'), false);
  assert.equal(hasPermission('staff', 'view_insights'), false);

  assert.equal(hasPermission('reviewer', 'view_audit_logs'), true);
  assert.equal(hasPermission('reviewer', 'view_insights'), true);
  assert.equal(hasPermission('reviewer', 'review_queue'), true);
  assert.equal(hasPermission('reviewer', 'upload_evidence'), false);
  assert.equal(hasPermission('reviewer', 'manage_ml_models'), false);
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
      title: 'Criterion 1 NAAC Narrative',
      documentType: 'self_assessment',
      standardId: 'C1',
      contentMarkdown: '# Criterion 1\nComprehensive curricular evidence narrative.',
      citedEvidenceIds: ['ev-1', 'ev-2'],
      status: 'approved',
      authorId: 'user-admin-1',
      authorName: 'Dr. Anitha Joseph',
      visibility: 'institution',
      createdAt: '2026-11-10T10:00:00Z',
      updatedAt: '2026-11-10T10:00:00Z',
    },
  ];
  const pkg: SubmissionPackage = {
    id: 'sub-naac-1',
    cycleName: 'NAAC Cycle 2',
    accreditingBody: 'NAAC',
    targetDate: '2027-03-31',
    includedDocumentIds: ['ev-1', 'ev-2'],
    checklistCompleted: ['c1', 'c2'],
    readinessScore: 0,
    status: 'draft',
    ownerId: 'user-admin-1',
    visibility: 'institution',
    createdAt: '2026-11-01T00:00:00Z',
    updatedAt: '2026-11-10T10:00:00Z',
  };

  const readiness = computeOverallReadiness(sampleCriteria, sampleEvidence, docs, pkg);
  assert.equal(readiness.overallCompletenessPct, 50);
  assert.equal(readiness.pendingReviewCount, 1);
  assert.equal(readiness.deficientCriteriaCount, 0);
  assert.equal(readiness.auditChecks.find((c) => c.id === 'chk-evidence-threshold')?.passed, false);
  assert.equal(readiness.auditChecks.find((c) => c.id === 'chk-dossier-manifest')?.passed, true);
});

test('criteria CSV export and import round-trips cleanly', () => {
  const csv = criteriaToCsv(sampleCriteria);
  const parsed = parseCriteriaCsv(csv);
  assert.equal(parsed.errors.length, 0);
  assert.equal(parsed.rows.length, 2);
  assert.equal(parsed.rows[0].code, '1.1');
  assert.equal(parsed.rows[0].standardId, 'C1');
  assert.deepEqual(parsed.rows[0].keywordHints, ['curriculum', 'syllabus', 'FYUGP']);
  assert.equal(parsed.rows[1].code, '3.2');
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
  assert.equal(sanitizeId('C1 / 1.1 Curriculum!'), 'C1-1-1-Curriculum');
});
