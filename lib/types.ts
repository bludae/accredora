export type UserRole = 'admin' | 'staff' | 'reviewer';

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

export type EvidenceDocumentClass =
  | 'event_report'
  | 'workshop_report'
  | 'certificate'
  | 'circular_notice'
  | 'mou'
  | 'meeting_minutes'
  | 'activity_report'
  | 'achievement_report'
  | 'feedback_form'
  | 'other';

export const EVIDENCE_DOCUMENT_CLASSES: EvidenceDocumentClass[] = [
  'event_report',
  'workshop_report',
  'certificate',
  'circular_notice',
  'mou',
  'meeting_minutes',
  'activity_report',
  'achievement_report',
  'feedback_form',
  'other',
];

export const EVIDENCE_CLASS_LABELS: Record<EvidenceDocumentClass, string> = {
  event_report: 'Event Report',
  workshop_report: 'Workshop / Seminar Report',
  certificate: 'Certificate',
  circular_notice: 'Circular / Notice',
  mou: 'MoU / Collaboration',
  meeting_minutes: 'Meeting Minutes',
  activity_report: 'Activity Report',
  achievement_report: 'Achievement Report',
  feedback_form: 'Feedback Form',
  other: 'Other Document',
};

export type ExtractionMethod = 'text-layer' | 'ocr' | 'none';

export type ClassifierModelId =
  | 'naive_bayes'
  | 'logistic_regression'
  | 'linear_svm'
  | 'knn';

export type GeneratedDocStatus = 'draft' | 'approved' | 'finalized';

export type SubmissionStatus = 'draft' | 'in_review' | 'locked' | 'submitted';

export type AuditResourceType =
  | 'evidence'
  | 'criterion'
  | 'document'
  | 'submission'
  | 'user'
  | 'model'
  | 'template'
  | 'system';

export type NavSection =
  | 'dashboard'
  | 'create'
  | 'upload'
  | 'my-reports'
  | 'review'
  | 'library'
  | 'templates'
  | 'criteria'
  | 'help';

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
  | 'view_audit_logs'
  | 'manage_ml_models'
  | 'view_insights'
  | 'manage_templates'
  | 'review_queue';

export interface UserProfile {
  id: string;
  uid: string;
  displayName: string;
  department: string;
  title: string;
  role: UserRole;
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
  keywordHints?: string[];
  isPlaceholder?: boolean;
  placeholderNote?: string;
}

export interface ExtractedEntities {
  dates: string[];
  normalizedDates: string[];
  venues: string[];
  departments: string[];
  people: string[];
  organisations: string[];
  events: string[];
  source: 'rule-based' | 'rule-based+gemini';
}

export interface CriterionMatchSuggestion {
  criterionId: string;
  code: string;
  title: string;
  score: number;
  method: 'gemini-embedding' | 'tfidf-cosine';
  why: string;
}

export interface DuplicateMatch {
  evidenceId: string;
  title: string;
  fileName: string;
  matchType: 'exact-sha256' | 'near-minhash' | 'near-tfidf' | 'near-image-dhash';
  similarity: number;
}

export interface QualityFlags {
  isDuplicate: boolean;
  duplicateResolution?: 'unresolved' | 'not_duplicate' | 'keep_both' | 'confirmed_duplicate';
  duplicateMatches: DuplicateMatch[];
  anomalyScore: number;
  isAnomaly: boolean;
  anomalyReasons: string[];
  anomalyAcknowledged?: boolean;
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
  status: EvidenceStatus;
  reviewNote: string;
  reviewedBy: string;
  uploadedBy: string;
  uploadedByName: string;
  version: string;
  visibility: 'institution';
  createdAt: string;
  updatedAt: string;
  // Phase 1–10 extended fields
  isDemo?: boolean;
  isConfidential?: boolean;
  storagePath?: string;
  downloadUrl?: string;
  sha256?: string;
  extractedText?: string;
  extractionMethod?: ExtractionMethod;
  ocrConfidence?: number;
  exifDate?: string;
  dHash?: string;
  documentClass?: EvidenceDocumentClass;
  modelUsed?: string;
  llmFallback?: boolean;
  topContributingWords?: Array<{ word: string; weight: number }>;
  entities?: ExtractedEntities;
  keywords?: { rake: string[]; textRank: string[] };
  criterionSuggestions?: CriterionMatchSuggestion[];
  secondOpinionAgreement?: 'agree' | 'disagree' | 'unavailable';
  secondOpinionCriterionIds?: string[];
  qualityFlags?: QualityFlags;
  photoType?: string;
  photoCaption?: string;
  linkedEvidenceId?: string;
}

export interface AiClassificationResult {
  suggestedCriterionIds: string[];
  confidence: number;
  summary: string;
  rationale: string;
  tags: string[];
  gaps: string[];
  recommendedDepartment: string;
  // Extended Phase 3–4 outputs
  documentClass?: EvidenceDocumentClass;
  documentClassConfidence?: number;
  modelUsed?: string;
  llmFallback?: boolean;
  topContributingWords?: Array<{ word: string; weight: number }>;
  entities?: ExtractedEntities;
  keywords?: { rake: string[]; textRank: string[] };
  criterionSuggestions?: CriterionMatchSuggestion[];
  secondOpinionAgreement?: 'agree' | 'disagree' | 'unavailable';
  secondOpinionCriterionIds?: string[];
  secondOpinionRationale?: string;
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
  isDemo?: boolean;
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
  filenamePattern?: string;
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

export interface TemplateField {
  id: string;
  name: string;
  label: string;
  type: 'text' | 'textarea' | 'date' | 'number' | 'select' | 'photo-list';
  required: boolean;
  placeholder?: string;
  options?: string[];
  /** How a long-text section is laid out in the report: a paragraph, a numbered list or bullets. */
  format?: 'paragraph' | 'numbered' | 'bullets';
  /** Instruction for the AI writer, e.g. "3 to 5 objectives, each starting with 'To'". */
  guidance?: string;
  /** Short fields (date, venue ...) are only used to write the report unless this is true. */
  showInReport?: boolean;
}

export interface EvidenceTemplate {
  id: string;
  name: string;
  description: string;
  defaultDocumentClass: EvidenceDocumentClass;
  defaultCriterionCode?: string;
  headerTitle: string;
  headerSubtitle: string;
  footerText: string;
  /** Centred heading printed above the title, e.g. "REPORT OF THE EVENT". */
  reportHeading?: string;
  /** College logo for the letterhead, as a small PNG/JPEG data URL. */
  logoDataUrl?: string;
  fields: TemplateField[];
  visibility: 'institution';
  updatedAt: string;
}

export interface TrainingSample {
  id: string;
  label: EvidenceDocumentClass;
  text: string;
  source: 'synthetic' | 'reviewer';
  split?: 'train' | 'test';
  createdAt?: string;
  createdBy?: string;
}

export interface PerClassMetric {
  label: EvidenceDocumentClass;
  precision: number;
  recall: number;
  f1: number;
  support: number;
}

export interface ModelEvaluationSummary {
  modelId: ClassifierModelId;
  modelName: string;
  accuracy: number;
  macroPrecision: number;
  macroRecall: number;
  macroF1: number;
  cvAccuracyMean: number;
  cvAccuracyStd: number;
  perClass: PerClassMetric[];
  confusionMatrix: number[][];
  classes: EvidenceDocumentClass[];
  trainTimeMs: number;
}

export interface InstitutionConfig {
  institutionName: string;
  location: string;
  accreditingBody: string;
  departments: string[];
  venues: string[];
  organisations: string[];
  activeModelId: ClassifierModelId;
  confidenceThreshold: number;
  confidentialLocalOnly: boolean;
  filenamePattern: string;
  lastTrainedAt?: string;
  previousMetrics?: {
    modelId: ClassifierModelId;
    accuracy: number;
    macroF1: number;
    sampleCount: number;
    trainedAt: string;
  };
  latestMetrics?: {
    modelId: ClassifierModelId;
    accuracy: number;
    macroF1: number;
    sampleCount: number;
    trainedAt: string;
  };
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
