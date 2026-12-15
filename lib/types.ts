export type UserRole = 'admin' | 'staff' | 'reviewer';

export type ApprovalStatus = 'pending' | 'approved' | 'rejected';

export type EvidenceSensitivity = 'standard' | 'confidential';

export type EvidenceStatus =
  | 'pending'
  | 'under_review'
  | 'verified'
  | 'rejected'
  | 'archived';

export type CriterionStatus = 'active' | 'archived';

export type DocumentType =
  | 'self_assessment'
  | 'criterion_narrative'
  | 'gap_remediation'
  | 'executive_summary';

export type GeneratedDocStatus = 'draft' | 'approved' | 'finalized';

export type SubmissionStatus = 'draft' | 'in_review' | 'locked' | 'submitted';

export type AuditResourceType =
  | 'evidence'
  | 'criterion'
  | 'document'
  | 'submission'
  | 'user'
  | 'system';

export type NavSection =
  | 'admin-dashboard'
  | 'staff-dashboard'
  | 'repository'
  | 'upload'
  | 'criteria'
  | 'completeness'
  | 'generator'
  | 'submission'
  | 'audit-rbac';

export type PermissionAction =
  | 'view_admin_dashboard'
  | 'manage_criteria'
  | 'approve_evidence'
  | 'upload_evidence'
  | 'edit_own_evidence'
  | 'delete_any_evidence'
  | 'manage_roles'
  | 'generate_documents'
  | 'finalize_documents'
  | 'lock_submission'
  | 'view_audit_logs';

export interface UserProfile {
  id: string;
  uid: string;
  displayName: string;
  department: string;
  title: string;
  role: UserRole;
  approvalStatus?: ApprovalStatus;
  visibility: 'institution';
  createdAt: string;
  updatedAt: string;
}

export interface AccreditationCriterion {
  id: string;
  code: string;
  standardId: string;
  standardTitle: string;
  title: string;
  description: string;
  department: string;
  assigneeId: string;
  assigneeName: string;
  requiredCount: number;
  dueDate: string;
  status: CriterionStatus;
  visibility: 'institution';
  createdBy: string;
  createdAt: string;
  updatedAt: string;
}

export interface EvidenceArtifact {
  id: string;
  title: string;
  fileName: string;
  fileType: string;
  fileSizeBytes: number;
  department: string;
  summary: string;
  criterionIds: string[];
  tags: string[];
  aiConfidence: number;
  aiRationale: string;
  aiGaps: string[];
  sensitivity?: EvidenceSensitivity;
  aiVerifiedByHuman?: boolean;
  status: EvidenceStatus;
  reviewNote: string;
  reviewedBy: string;
  uploadedBy: string;
  uploadedByName: string;
  version: string;
  visibility: 'institution';
  createdAt: string;
  updatedAt: string;
}

export interface AiClassificationResult {
  suggestedCriterionIds: string[];
  confidence: number;
  summary: string;
  rationale: string;
  tags: string[];
  gaps: string[];
  recommendedDepartment: string;
}

export interface GeneratedNarrative {
  id: string;
  title: string;
  documentType: DocumentType;
  standardId: string;
  contentMarkdown: string;
  citedEvidenceIds: string[];
  status: GeneratedDocStatus;
  authorId: string;
  authorName: string;
  visibility: 'institution';
  createdAt: string;
  updatedAt: string;
}

export interface SubmissionPackage {
  id: string;
  cycleName: string;
  accreditingBody: string;
  targetDate: string;
  includedDocumentIds: string[];
  checklistCompleted: string[];
  readinessScore: number;
  status: SubmissionStatus;
  ownerId: string;
  visibility: 'institution';
  createdAt: string;
  updatedAt: string;
}

export interface AuditLogEntry {
  id: string;
  actorId: string;
  actorName: string;
  actorRole: UserRole;
  action: string;
  resourceType: AuditResourceType;
  resourceId: string;
  summary: string;
  visibility: 'institution';
  createdAt: string;
}

export interface CriterionCompleteness {
  criterion: AccreditationCriterion;
  verifiedCount: number;
  inReviewCount: number;
  totalLinkedCount: number;
  missingCount: number;
  percentage: number;
  complianceState: 'compliant' | 'in_progress' | 'deficient';
}

export interface StandardCompleteness {
  standardId: string;
  standardTitle: string;
  totalCriteria: number;
  compliantCriteria: number;
  verifiedArtifacts: number;
  requiredArtifacts: number;
  pendingReviewCount: number;
  percentage: number;
  missingArtifacts: number;
}

export interface SubmissionAuditCheck {
  id: string;
  label: string;
  category: string;
  passed: boolean;
  severity: 'blocker' | 'warning';
  detail: string;
}
