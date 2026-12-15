import type {
  AccreditationCriterion,
  CriterionCompleteness,
  EvidenceArtifact,
  GeneratedNarrative,
  PermissionAction,
  StandardCompleteness,
  SubmissionAuditCheck,
  SubmissionPackage,
  UserRole,
} from './types';

export const RBAC_MATRIX: Record<UserRole, Record<PermissionAction, boolean>> = {
  admin: {
    view_admin_dashboard: true,
    manage_criteria: true,
    approve_evidence: true,
    upload_evidence: true,
    edit_own_evidence: true,
    delete_any_evidence: true,
    manage_roles: true,
    generate_documents: true,
    finalize_documents: true,
    lock_submission: true,
    view_audit_logs: true,
    manage_ml_models: true,
    view_insights: true,
    manage_templates: true,
    review_queue: true,
  },
  staff: {
    view_admin_dashboard: false,
    manage_criteria: false,
    approve_evidence: false,
    upload_evidence: true,
    edit_own_evidence: true,
    delete_any_evidence: false,
    manage_roles: false,
    generate_documents: true,
    finalize_documents: false,
    lock_submission: false,
    view_audit_logs: true,
    manage_ml_models: false,
    view_insights: false,
    manage_templates: false,
    review_queue: false,
  },
  reviewer: {
    view_admin_dashboard: true,
    manage_criteria: false,
    approve_evidence: false,
    upload_evidence: false,
    edit_own_evidence: false,
    delete_any_evidence: false,
    manage_roles: false,
    generate_documents: false,
    finalize_documents: false,
    lock_submission: false,
    view_audit_logs: true,
    manage_ml_models: false,
    view_insights: true,
    manage_templates: false,
    review_queue: true,
  },
};

export function hasPermission(role: UserRole, action: PermissionAction): boolean {
  return Boolean(RBAC_MATRIX[role]?.[action]);
}

export function sanitizeId(raw: string): string {
  const cleaned = raw
    .trim()
    .replace(/[^a-zA-Z0-9_\-]/g, '-')
    .replace(/-+/g, '-')
    .replace(/^-|-$/g, '')
    .slice(0, 120);
  return cleaned || `id-${Date.now()}`;
}

export function formatFileSize(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes < 0) return '0 B';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

export function computeCriterionCompleteness(
  criterion: AccreditationCriterion,
  evidenceList: EvidenceArtifact[]
): CriterionCompleteness {
  const activeEvidence = evidenceList.filter(
    (item) => item.status !== 'archived' && item.criterionIds.includes(criterion.id)
  );
  const verifiedCount = activeEvidence.filter((item) => item.status === 'verified').length;
  const inReviewCount = activeEvidence.filter(
    (item) => item.status === 'pending' || item.status === 'under_review'
  ).length;

  const required = Math.max(1, criterion.requiredCount);
  const percentage = Math.min(100, Math.round((verifiedCount / required) * 100));
  const missingCount = Math.max(0, required - verifiedCount);

  let complianceState: 'compliant' | 'in_progress' | 'deficient' = 'deficient';
  if (verifiedCount >= required) {
    complianceState = 'compliant';
  } else if (verifiedCount > 0 || inReviewCount > 0) {
    complianceState = 'in_progress';
  }

  return {
    criterion,
    verifiedCount,
    inReviewCount,
    totalLinkedCount: activeEvidence.length,
    missingCount,
    percentage,
    complianceState,
  };
}

export function computeStandardCompleteness(
  criteria: AccreditationCriterion[],
  evidenceList: EvidenceArtifact[]
): StandardCompleteness[] {
  const activeCriteria = criteria.filter((c) => c.status === 'active');
  const grouped = new Map<string, { title: string; items: CriterionCompleteness[] }>();

  for (const criterion of activeCriteria) {
    const comp = computeCriterionCompleteness(criterion, evidenceList);
    const existingGroup = grouped.get(criterion.standardId);
    if (existingGroup) {
      existingGroup.items.push(comp);
    } else {
      grouped.set(criterion.standardId, {
        title: criterion.standardTitle,
        items: [comp],
      });
    }
  }

  return Array.from(grouped.entries())
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([standardId, group]) => {
      const totalCriteria = group.items.length;
      const compliantCriteria = group.items.filter((i) => i.complianceState === 'compliant').length;
      const requiredArtifacts = group.items.reduce((sum, i) => sum + i.criterion.requiredCount, 0);
      const verifiedArtifacts = group.items.reduce(
        (sum, i) => sum + Math.min(i.verifiedCount, i.criterion.requiredCount),
        0
      );
      const pendingReviewCount = group.items.reduce((sum, i) => sum + i.inReviewCount, 0);
      const missingArtifacts = Math.max(0, requiredArtifacts - verifiedArtifacts);
      const percentage =
        requiredArtifacts > 0 ? Math.min(100, Math.round((verifiedArtifacts / requiredArtifacts) * 100)) : 0;

      return {
        standardId,
        standardTitle: group.title,
        totalCriteria,
        compliantCriteria,
        verifiedArtifacts,
        requiredArtifacts,
        pendingReviewCount,
        percentage,
        missingArtifacts,
      };
    });
}

export function computeOverallReadiness(
  criteria: AccreditationCriterion[],
  evidenceList: EvidenceArtifact[],
  generatedDocs: GeneratedNarrative[],
  submission: SubmissionPackage | null
): {
  overallCompletenessPct: number;
  readinessScore: number;
  totalVerified: number;
  totalRequired: number;
  pendingReviewCount: number;
  rejectedCount: number;
  deficientCriteriaCount: number;
  unresolvedDuplicatesCount: number;
  unresolvedAnomaliesCount: number;
  auditChecks: SubmissionAuditCheck[];
} {
  const activeCriteria = criteria.filter((c) => c.status === 'active');
  const criterionStats = activeCriteria.map((c) => computeCriterionCompleteness(c, evidenceList));

  const totalRequired = criterionStats.reduce((sum, item) => sum + item.criterion.requiredCount, 0);
  const totalVerified = criterionStats.reduce(
    (sum, item) => sum + Math.min(item.verifiedCount, item.criterion.requiredCount),
    0
  );
  const overallCompletenessPct =
    totalRequired > 0 ? Math.min(100, Math.round((totalVerified / totalRequired) * 100)) : 0;

  const pendingReviewCount = evidenceList.filter(
    (item) => item.status === 'pending' || item.status === 'under_review'
  ).length;
  const rejectedCount = evidenceList.filter((item) => item.status === 'rejected').length;
  const deficientCriteriaCount = criterionStats.filter((c) => c.complianceState === 'deficient').length;

  const unresolvedDuplicatesCount = evidenceList.filter(
    (item) =>
      item.status !== 'archived' &&
      item.qualityFlags?.isDuplicate &&
      (!item.qualityFlags.duplicateResolution || item.qualityFlags.duplicateResolution === 'unresolved')
  ).length;

  const unresolvedAnomaliesCount = evidenceList.filter(
    (item) =>
      item.status !== 'archived' &&
      item.qualityFlags?.isAnomaly &&
      !item.qualityFlags.anomalyAcknowledged
  ).length;

  const standards = computeStandardCompleteness(criteria, evidenceList);
  const standardsWithNarratives = new Set(generatedDocs.map((doc) => doc.standardId));
  const narrativesCovered = standards.filter((s) => standardsWithNarratives.has(s.standardId)).length;
  const narrativePct = standards.length > 0 ? Math.round((narrativesCovered / standards.length) * 100) : 0;

  const checklistTotal = 5;
  const checklistDone = submission ? Math.min(checklistTotal, submission.checklistCompleted.length) : 0;
  const checklistPct = Math.round((checklistDone / checklistTotal) * 100);

  // Weighted institutional readiness: 65% verified evidence completeness, 20% narrative coverage, 15% submission checklist
  const readinessScore = Math.min(
    100,
    Math.round(overallCompletenessPct * 0.65 + narrativePct * 0.2 + checklistPct * 0.15)
  );

  const auditChecks: SubmissionAuditCheck[] = [
    {
      id: 'chk-evidence-threshold',
      label: 'At least 80% of required records verified',
      category: 'Evidence Coverage',
      passed: overallCompletenessPct >= 80,
      severity: 'blocker',
      detail: `${totalVerified} of ${totalRequired} required records are verified (${overallCompletenessPct}%).`,
    },
    {
      id: 'chk-zero-deficient',
      label: 'Every indicator has some evidence',
      category: 'Gap Analysis',
      passed: deficientCriteriaCount === 0,
      severity: 'blocker',
      detail:
        deficientCriteriaCount === 0
          ? 'Every active NAAC indicator has a verified file or one in review.'
          : `${deficientCriteriaCount} indicator(s) have no files yet (see Progress & Gaps).`,
    },
    {
      id: 'chk-duplicates',
      label: 'No unresolved duplicate files',
      category: 'Data Quality',
      passed: unresolvedDuplicatesCount === 0,
      severity: 'blocker',
      detail:
        unresolvedDuplicatesCount === 0
          ? 'No unresolved duplicate files detected in repository.'
          : `${unresolvedDuplicatesCount} artifact(s) have unresolved duplicate warnings.`,
    },
    {
      id: 'chk-pending-queue',
      label: 'No files waiting for review',
      category: 'Governance Sign-Off',
      passed: pendingReviewCount === 0,
      severity: 'warning',
      detail:
        pendingReviewCount === 0
          ? 'All uploaded evidence has been verified or resolved.'
          : `${pendingReviewCount} file(s) are waiting in Review & Verify.`,
    },
    {
      id: 'chk-anomalies',
      label: 'Odd dates and other warnings checked',
      category: 'Data Quality',
      passed: unresolvedAnomaliesCount === 0,
      severity: 'warning',
      detail:
        unresolvedAnomaliesCount === 0
          ? 'All date, text-length, and metadata anomalies have been reviewed.'
          : `${unresolvedAnomaliesCount} artifact(s) have unacknowledged quality anomaly warnings.`,
    },
    {
      id: 'chk-narratives',
      label: 'Written sections for most criteria',
      category: 'Documentation',
      passed: narrativesCovered >= Math.max(1, Math.ceil(standards.length * 0.6)),
      severity: 'warning',
      detail: `${narrativesCovered} of ${standards.length} NAAC criteria have a write-up (Create Report → NAAC criterion write-up).`,
    },
    {
      id: 'chk-dossier-manifest',
      label: 'Package has files in it',
      category: 'Filing Package',
      passed: Boolean(submission && submission.includedDocumentIds.length > 0),
      severity: 'blocker',
      detail: submission
        ? `${submission.includedDocumentIds.length} verified records prepared for ${submission.accreditingBody}.`
        : 'No active submission package configured.',
    },
  ];

  return {
    overallCompletenessPct,
    readinessScore,
    totalVerified,
    totalRequired,
    pendingReviewCount,
    rejectedCount,
    deficientCriteriaCount,
    unresolvedDuplicatesCount,
    unresolvedAnomaliesCount,
    auditChecks,
  };
}

export interface ValidationResult {
  valid: boolean;
  errors: Record<string, string>;
}

export function validateEvidenceInput(input: {
  title: string;
  fileName: string;
  department: string;
  summary: string;
  criterionIds: string[];
}): ValidationResult {
  const errors: Record<string, string> = {};
  const title = input.title.trim();
  const fileName = input.fileName.trim();
  const department = input.department.trim();
  const summary = input.summary.trim();

  if (title.length < 2 || title.length > 240) {
    errors.title = 'Document title must be between 2 and 240 characters.';
  }
  if (fileName.length < 1 || fileName.length > 240) {
    errors.fileName = 'Please attach a file or provide a valid filename.';
  }
  if (department.length < 2 || department.length > 120) {
    errors.department = 'Responsible department must be between 2 and 120 characters.';
  }
  if (summary.length < 10 || summary.length > 2500) {
    errors.summary = 'Evidence summary must be between 10 and 2,500 characters.';
  }
  if (input.criterionIds.length === 0) {
    errors.criterionIds = 'Select at least one NAAC criterion/indicator (or run AI Classification).';
  }
  if (input.criterionIds.length > 20) {
    errors.criterionIds = 'An evidence record can link to at most 20 criteria.';
  }

  return { valid: Object.keys(errors).length === 0, errors };
}

export function validateCriterionInput(input: {
  code: string;
  standardId: string;
  standardTitle: string;
  title: string;
  description: string;
  department: string;
  requiredCount: number;
  dueDate: string;
}): ValidationResult {
  const errors: Record<string, string> = {};
  const code = input.code.trim();
  const title = input.title.trim();
  const description = input.description.trim();
  const department = input.department.trim();

  if (code.length < 2 || code.length > 32) {
    errors.code = 'Indicator code must be 2 to 32 characters (e.g., 1.1 or C3.2).';
  }
  if (!/^[a-zA-Z0-9_\-]+$/.test(input.standardId.trim())) {
    errors.standardId = 'Criterion Group ID must contain only letters, numbers, hyphens, or underscores (e.g., C1).';
  }
  if (input.standardTitle.trim().length < 2 || input.standardTitle.trim().length > 160) {
    errors.standardTitle = 'Criterion group title is required (2–160 chars).';
  }
  if (title.length < 3 || title.length > 200) {
    errors.title = 'Indicator title must be 3 to 200 characters.';
  }
  if (description.length < 5 || description.length > 1500) {
    errors.description = 'Indicator description must be 5 to 1,500 characters.';
  }
  if (department.length < 2 || department.length > 120) {
    errors.department = 'Department is required (2–120 chars).';
  }
  if (!Number.isInteger(input.requiredCount) || input.requiredCount < 1 || input.requiredCount > 50) {
    errors.requiredCount = 'Required evidence count must be a whole number from 1 to 50.';
  }
  if (input.dueDate.trim().length < 4 || input.dueDate.trim().length > 32) {
    errors.dueDate = 'A valid target due date is required.';
  }

  return { valid: Object.keys(errors).length === 0, errors };
}

/**
 * Serializes accreditation criteria into RFC-4180 CSV format for IQAC coordinator backup & sharing.
 */
export function criteriaToCsv(criteria: AccreditationCriterion[]): string {
  const headers = [
    'code',
    'standardId',
    'standardTitle',
    'title',
    'description',
    'department',
    'requiredCount',
    'dueDate',
    'keywordHints',
    'isPlaceholder',
  ];
  const escapeCell = (val: string) => `"${val.replace(/"/g, '""')}"`;
  const rows = criteria.map((c) =>
    [
      c.code,
      c.standardId,
      c.standardTitle,
      c.title,
      c.description,
      c.department,
      String(c.requiredCount),
      c.dueDate,
      (c.keywordHints || []).join('; '),
      c.isPlaceholder ? 'true' : 'false',
    ]
      .map(escapeCell)
      .join(',')
  );
  return [headers.join(','), ...rows].join('\n');
}

/**
 * Parses a single RFC-4180 CSV line supporting quoted fields and escaped double quotes.
 */
function parseCsvLine(line: string): string[] {
  const result: string[] = [];
  let current = '';
  let inQuotes = false;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (inQuotes) {
      if (ch === '"' && line[i + 1] === '"') {
        current += '"';
        i++;
      } else if (ch === '"') {
        inQuotes = false;
      } else {
        current += ch;
      }
    } else if (ch === '"') {
      inQuotes = true;
    } else if (ch === ',') {
      result.push(current.trim());
      current = '';
    } else {
      current += ch;
    }
  }
  result.push(current.trim());
  return result;
}

export interface ParsedCriterionRow {
  code: string;
  standardId: string;
  standardTitle: string;
  title: string;
  description: string;
  department: string;
  requiredCount: number;
  dueDate: string;
  keywordHints: string[];
  isPlaceholder: boolean;
}

/**
 * Parses coordinator-uploaded NAAC criteria CSV into validated row objects.
 */
export function parseCriteriaCsv(csvText: string): {
  rows: ParsedCriterionRow[];
  errors: string[];
} {
  const lines = csvText
    .replace(/\r\n/g, '\n')
    .replace(/\r/g, '\n')
    .split('\n')
    .filter((l) => l.trim().length > 0);

  if (lines.length < 2) {
    return { rows: [], errors: ['CSV must contain a header row and at least one criterion row.'] };
  }

  const headers = parseCsvLine(lines[0]).map((h) => h.toLowerCase().trim());
  const idx = (name: string) => headers.indexOf(name.toLowerCase());

  const codeIdx = idx('code');
  const stdIdIdx = idx('standardid');
  const stdTitleIdx = idx('standardtitle');
  const titleIdx = idx('title');
  const descIdx = idx('description');
  const deptIdx = idx('department');
  const reqIdx = idx('requiredcount');
  const dueIdx = idx('duedate');
  const hintsIdx = idx('keywordhints');
  const placeholderIdx = idx('isplaceholder');

  if (codeIdx === -1 || stdIdIdx === -1 || titleIdx === -1) {
    return {
      rows: [],
      errors: [
        'Missing required CSV columns. Expected at minimum: code, standardId, standardTitle, title, description, department, requiredCount, dueDate.',
      ],
    };
  }

  const rows: ParsedCriterionRow[] = [];
  const errors: string[] = [];

  for (let i = 1; i < lines.length; i++) {
    const cells = parseCsvLine(lines[i]);
    const code = (cells[codeIdx] || '').trim();
    const standardId = sanitizeId(cells[stdIdIdx] || 'C1');
    const standardTitle = (stdTitleIdx >= 0 ? cells[stdTitleIdx] : '') || `Criterion ${standardId}`;
    const title = (cells[titleIdx] || '').trim();
    const description =
      (descIdx >= 0 ? cells[descIdx] : '') || `${title} — institutional NAAC evidence indicator.`;
    const department = (deptIdx >= 0 ? cells[deptIdx] : '') || 'IQAC';
    const requiredCount = Math.max(1, Math.min(50, Number.parseInt(cells[reqIdx] || '2', 10) || 2));
    const dueDate = (dueIdx >= 0 ? cells[dueIdx] : '') || '2027-02-28';
    const rawHints = hintsIdx >= 0 ? cells[hintsIdx] || '' : '';
    const keywordHints = rawHints
      .split(/[;|]/)
      .map((s) => s.trim())
      .filter(Boolean)
      .slice(0, 25);
    const isPlaceholder =
      placeholderIdx >= 0 ? (cells[placeholderIdx] || '').toLowerCase() === 'true' : false;

    const validation = validateCriterionInput({
      code,
      standardId,
      standardTitle,
      title,
      description,
      department,
      requiredCount,
      dueDate,
    });

    if (!validation.valid) {
      errors.push(`Row ${i + 1} (${code || 'unnamed'}): ${Object.values(validation.errors).join(' ')}`);
    } else {
      rows.push({
        code,
        standardId,
        standardTitle,
        title,
        description,
        department,
        requiredCount,
        dueDate,
        keywordHints,
        isPlaceholder,
      });
    }
  }

  return { rows, errors };
}
