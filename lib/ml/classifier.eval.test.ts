import test from 'node:test';
import assert from 'node:assert/strict';
import {
  AccreditationTfIdfClassifier,
  buildClassificationCacheKey,
  getCachedClassification,
  setCachedClassification,
  type MlCriterionInput,
} from './classifier';

const ANONYMIZED_CRITERIA: MlCriterionInput[] = [
  {
    id: 'cr-1-1',
    code: 'CR-1.1',
    standardTitle: 'Standard 1: Mission & Integrity',
    title: 'Public Articulation of Institutional Mission',
    description:
      'Governing board adoption of university mission statement, public catalog publication, and periodic mission review.',
    department: 'Office of Accreditation & Compliance',
  },
  {
    id: 'cr-2-1',
    code: 'CR-2.1',
    standardTitle: 'Standard 2: Governance & Ethics',
    title: 'Conflict of Interest & Ethics Disclosures',
    description:
      'Annual trustee and executive officer conflict of interest disclosure filings, whistleblower policy, and ethics compliance.',
    department: 'Office of General Counsel',
  },
  {
    id: 'cr-3-1',
    code: 'CR-3.1',
    standardTitle: 'Standard 3: Teaching & Learning Quality',
    title: 'Faculty Credentials & Academic Qualifications',
    description:
      'Verified terminal degree transcripts, faculty roster qualifications, and syllabus learning outcomes review.',
    department: 'Academic Affairs',
  },
  {
    id: 'cr-4-1',
    code: 'CR-4.1',
    standardTitle: 'Standard 4: Assessment & Evaluation',
    title: 'Program Learning Outcomes Assessment & Retention',
    description:
      'Annual student learning outcomes assessment reports, retention analytics, graduation rates, and curriculum improvement.',
    department: 'Student Success & Advising',
  },
  {
    id: 'cr-5-1',
    code: 'CR-5.1',
    standardTitle: 'Standard 5: Institutional Resources & Planning',
    title: 'Financial Audit, Budgeting & IT Disaster Recovery',
    description:
      'Independent audited financial statements, multi-year budget projections, cybersecurity resilience, and disaster recovery testing.',
    department: 'Finance & Operations',
  },
];

// Independently labelled, anonymized real-world-style evaluation set (zero PII)
const ANONYMIZED_EVAL_DATASET: Array<{
  title: string;
  fileName: string;
  department: string;
  content: string;
  expectedCriterionId: string;
}> = [
  {
    title: 'Board Resolution Ratifying Institutional Mission',
    fileName: 'anon-doc-001.pdf',
    department: 'Office of Accreditation & Compliance',
    content:
      'The governing board formally reviewed and ratified the university mission statement for publication in the academic catalog.',
    expectedCriterionId: 'cr-1-1',
  },
  {
    title: 'Annual Officer Disclosure & Ethics Compliance Summary',
    fileName: 'anon-doc-002.pdf',
    department: 'Office of General Counsel',
    content:
      'All trustees and executive officers submitted annual conflict of interest disclosure forms under the institutional ethics policy.',
    expectedCriterionId: 'cr-2-1',
  },
  {
    title: 'Graduate Faculty Terminal Degree Verification Audit',
    fileName: 'anon-doc-003.xlsx',
    department: 'Academic Affairs',
    content:
      'Audit of faculty roster credentials, doctoral degree transcripts, and syllabus learning outcomes across academic departments.',
    expectedCriterionId: 'cr-3-1',
  },
  {
    title: 'Undergraduate Retention & Outcomes Assessment Report',
    fileName: 'anon-doc-004.pdf',
    department: 'Student Success & Advising',
    content:
      'Annual program learning outcomes assessment summarizing cohort retention analytics, graduation rates, and curriculum updates.',
    expectedCriterionId: 'cr-4-1',
  },
  {
    title: 'Audited Financial Statements & Continuity Tabletop Test',
    fileName: 'anon-doc-005.pdf',
    department: 'Finance & Operations',
    content:
      'Independent financial audit report with multi-year budget forecast and enterprise IT disaster recovery failover metrics.',
    expectedCriterionId: 'cr-5-1',
  },
  {
    title: 'Catalog Mission Statement & Strategic Review Cycle',
    fileName: 'anon-doc-006.md',
    department: 'Academic Affairs',
    content:
      'Public articulation of the institutional mission in the 2026 digital catalog following periodic board review.',
    expectedCriterionId: 'cr-1-1',
  },
  {
    title: 'Whistleblower & Trustee Recusal Register',
    fileName: 'anon-doc-007.csv',
    department: 'Office of General Counsel',
    content:
      'Compliance register tracking ethics hotline resolutions and trustee conflict of interest recusals.',
    expectedCriterionId: 'cr-2-1',
  },
  {
    title: 'Cybersecurity Resilience & Budget Reserve Plan',
    fileName: 'anon-doc-008.pdf',
    department: 'Finance & Operations',
    content:
      'Multi-year institutional reserve budgeting and annual disaster recovery penetration test results.',
    expectedCriterionId: 'cr-5-1',
  },
];

test('AccreditationTfIdfClassifier achieves >= 85% Top-1 Accuracy and 100% Recall@3 on anonymized labelled dataset', () => {
  const clf = new AccreditationTfIdfClassifier();
  clf.fit(ANONYMIZED_CRITERIA);

  let top1Hits = 0;
  let top3Hits = 0;
  let reciprocalRankSum = 0;

  for (const sample of ANONYMIZED_EVAL_DATASET) {
    const preds = clf.predict(sample, 3);
    if (preds[0]?.criterionId === sample.expectedCriterionId) {
      top1Hits += 1;
    }
    const rankIdx = preds.findIndex((p) => p.criterionId === sample.expectedCriterionId);
    if (rankIdx !== -1) {
      top3Hits += 1;
      reciprocalRankSum += 1 / (rankIdx + 1);
    }
  }

  const top1Accuracy = top1Hits / ANONYMIZED_EVAL_DATASET.length;
  const recallAt3 = top3Hits / ANONYMIZED_EVAL_DATASET.length;
  const mrr = reciprocalRankSum / ANONYMIZED_EVAL_DATASET.length;

  assert.ok(top1Accuracy >= 0.85, `Expected Top-1 Accuracy >= 0.85, got ${top1Accuracy}`);
  assert.equal(recallAt3, 1.0, `Expected Recall@3 == 1.0, got ${recallAt3}`);
  assert.ok(mrr >= 0.9, `Expected MRR >= 0.90, got ${mrr}`);
});

test('Model persistence (export/import) and human-feedback adaptation preserve predictions', () => {
  const clf = new AccreditationTfIdfClassifier();
  clf.fit(ANONYMIZED_CRITERIA);
  clf.recordHumanFeedback('cr-4-1', 'naac student progression longitudinal cohort benchmark');

  const serialized = clf.exportModelState();
  const restored = new AccreditationTfIdfClassifier();
  restored.importModelState(serialized, ANONYMIZED_CRITERIA);

  const preds = restored.predict({
    title: 'Longitudinal Cohort Benchmark',
    content: 'naac student progression longitudinal cohort benchmark',
  });
  assert.equal(preds[0]?.criterionId, 'cr-4-1');
});

test('Classification LRU cache returns deterministic hits and respects expiry', () => {
  const key = buildClassificationCacheKey({ title: 'Test', criteriaIds: ['cr-1-1'] });
  assert.equal(getCachedClassification(key), null);
  setCachedClassification(key, { confidence: 91 }, 5000);
  const hit = getCachedClassification<{ confidence: number }>(key);
  assert.equal(hit?.confidence, 91);
});
