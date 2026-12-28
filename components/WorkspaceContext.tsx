'use client';

import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import {
  onAuthStateChanged,
  signInWithPopup,
  signOut,
  type User as FirebaseUser,
} from 'firebase/auth';
import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  onSnapshot,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  Timestamp,
  updateDoc,
  where,
  writeBatch,
} from 'firebase/firestore';
import {
  auth,
  db,
  googleProvider,
  handleFirestoreError,
  OperationType,
  testConnection,
} from '@/lib/firebase';
import {
  DEFAULT_INSTITUTION_CONFIG,
  SEED_AUDIT_LOGS,
  SEED_CRITERIA,
  SEED_EVIDENCE,
  SEED_GENERATED_DOCS,
  SEED_SUBMISSION,
  SEED_TEMPLATES,
  SEED_USERS,
} from '@/lib/seed-data';
import { hasPermission, sanitizeId, type ParsedCriterionRow } from '@/lib/accreditation';
import type {
  AccreditationCriterion,
  AuditLogEntry,
  AuditResourceType,
  CriterionMatchSuggestion,
  DocumentType,
  EvidenceArtifact,
  EvidenceDocumentClass,
  EvidenceStatus,
  EvidenceTemplate,
  ExtractedEntities,
  ExtractionMethod,
  GeneratedDocStatus,
  GeneratedNarrative,
  InstitutionConfig,
  PermissionAction,
  QualityFlags,
  SubmissionPackage,
  SubmissionStatus,
  TrainingSample,
  UserProfile,
  UserRole,
} from '@/lib/types';

function toIsoString(val: unknown): string {
  if (val instanceof Timestamp) {
    return val.toDate().toISOString();
  }
  if (typeof val === 'string') return val;
  return new Date().toISOString();
}

export interface NotificationBanner {
  id: string;
  tone: 'success' | 'error' | 'info';
  message: string;
}

export interface AddEvidenceInput {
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
  // Extended Phase 2–10 optional metadata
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

interface WorkspaceContextValue {
  // Auth & Role
  authReady: boolean;
  firebaseUser: FirebaseUser | null;
  cloudConnected: boolean;
  currentUser: UserProfile;
  activeRole: UserRole;
  can: (action: PermissionAction) => boolean;
  switchDemoPersona: (userId: string) => void;
  signInGoogle: () => Promise<void>;
  signOutGoogle: () => Promise<void>;

  // Domain Data
  users: UserProfile[];
  criteria: AccreditationCriterion[];
  evidence: EvidenceArtifact[];
  generatedDocs: GeneratedNarrative[];
  submission: SubmissionPackage;
  auditLogs: AuditLogEntry[];
  templates: EvidenceTemplate[];
  trainingSamples: TrainingSample[];
  institutionConfig: InstitutionConfig;
  loadingData: boolean;

  // Notifications
  notification: NotificationBanner | null;
  notify: (tone: NotificationBanner['tone'], message: string) => void;
  dismissNotification: () => void;

  // Mutations (all wired end-to-end + real-time audit logging)
  addEvidence: (input: AddEvidenceInput) => Promise<EvidenceArtifact | null>;
  reviewEvidence: (
    evidenceId: string,
    status: EvidenceStatus,
    reviewNote: string
  ) => Promise<void>;
  updateEvidenceMetadata: (
    evidenceId: string,
    updates: Partial<
      Pick<
        EvidenceArtifact,
        | 'documentClass'
        | 'criterionIds'
        | 'qualityFlags'
        | 'linkedEvidenceId'
        | 'photoType'
        | 'photoCaption'
        | 'isConfidential'
        | 'title'
        | 'summary'
        | 'extractedText'
        | 'downloadUrl'
        | 'storagePath'
        | 'version'
      >
    >,
    auditSummary?: string
  ) => Promise<void>;
  correctEvidenceClassification: (
    evidenceId: string,
    newClass: EvidenceDocumentClass,
    newCriterionIds: string[],
    note: string
  ) => Promise<void>;
  deleteEvidence: (evidenceId: string) => Promise<void>;
  addCriterion: (input: {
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
    keywordHints?: string[];
    isPlaceholder?: boolean;
  }) => Promise<AccreditationCriterion | null>;
  updateCriterion: (
    criterionId: string,
    updates: Partial<
      Pick<
        AccreditationCriterion,
        | 'title'
        | 'description'
        | 'department'
        | 'assigneeId'
        | 'assigneeName'
        | 'requiredCount'
        | 'dueDate'
        | 'status'
        | 'keywordHints'
        | 'isPlaceholder'
      >
    >
  ) => Promise<void>;
  deleteCriterion: (criterionId: string) => Promise<void>;
  importCriteriaCsv: (rows: ParsedCriterionRow[], replaceExisting: boolean) => Promise<number>;
  saveGeneratedDoc: (input: {
    title: string;
    documentType: DocumentType;
    standardId: string;
    contentMarkdown: string;
    citedEvidenceIds: string[];
  }) => Promise<GeneratedNarrative | null>;
  updateGeneratedDocStatus: (docId: string, status: GeneratedDocStatus) => Promise<void>;
  saveTemplate: (template: EvidenceTemplate) => Promise<void>;
  deleteTemplate: (templateId: string) => Promise<boolean>;
  updateInstitutionConfig: (updates: Partial<InstitutionConfig>, auditSummary?: string) => Promise<void>;
  toggleSubmissionChecklist: (itemKey: string) => Promise<void>;
  toggleSubmissionDocument: (evidenceId: string) => Promise<void>;
  updateSubmissionStatus: (status: SubmissionStatus, readinessScore: number) => Promise<void>;
  updateUserRole: (userId: string, newRole: UserRole) => Promise<void>;
  recordAuditEvent: (
    action: string,
    resourceType: AuditResourceType,
    resourceId: string,
    summary: string
  ) => Promise<void>;
}

const WorkspaceContext = createContext<WorkspaceContextValue | null>(null);

function stripUndefined<T extends Record<string, unknown>>(obj: T): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(obj)) {
    if (v !== undefined) out[k] = v;
  }
  return out;
}

/**
 * Deep-copies plain JSON-like data so nested `undefined` values (which Firestore rejects)
 * are dropped. Only use on plain data (maps/lists/strings/numbers), never on FieldValue sentinels.
 */
function toFirestorePlain<T>(value: T | undefined): T | undefined {
  if (value === undefined || value === null) return undefined;
  return JSON.parse(JSON.stringify(value)) as T;
}

export function WorkspaceProvider({ children }: { children: React.ReactNode }) {
  const [authReady, setAuthReady] = useState(false);
  const [firebaseUser, setFirebaseUser] = useState<FirebaseUser | null>(null);
  const [cloudConnected, setCloudConnected] = useState(false);
  const [loadingData, setLoadingData] = useState(false);

  // Domain state (initialized with Don Bosco College, Mampetta NAAC demo dataset)
  const [users, setUsers] = useState<UserProfile[]>(SEED_USERS);
  const [criteria, setCriteria] = useState<AccreditationCriterion[]>(SEED_CRITERIA);
  const [evidence, setEvidence] = useState<EvidenceArtifact[]>(SEED_EVIDENCE);
  const [generatedDocs, setGeneratedDocs] = useState<GeneratedNarrative[]>(SEED_GENERATED_DOCS);
  const [submission, setSubmission] = useState<SubmissionPackage>(SEED_SUBMISSION);
  const [auditLogs, setAuditLogs] = useState<AuditLogEntry[]>(SEED_AUDIT_LOGS);
  const [templates, setTemplates] = useState<EvidenceTemplate[]>(SEED_TEMPLATES);
  const [trainingSamples, setTrainingSamples] = useState<TrainingSample[]>([]);
  const [institutionConfig, setInstitutionConfig] = useState<InstitutionConfig>(
    DEFAULT_INSTITUTION_CONFIG
  );

  const [demoPersonaId, setDemoPersonaId] = useState<string>('user-staff-1');
  const [notification, setNotification] = useState<NotificationBanner | null>(null);

  const notify = useCallback((tone: NotificationBanner['tone'], message: string) => {
    const id = `note-${Date.now()}`;
    setNotification({ id, tone, message });
  }, []);

  const dismissNotification = useCallback(() => {
    setNotification(null);
  }, []);

  useEffect(() => {
    if (!notification) return;
    const timer = window.setTimeout(() => {
      setNotification((prev) => (prev?.id === notification.id ? null : prev));
    }, 5500);
    return () => window.clearTimeout(timer);
  }, [notification]);

  // Startup Firestore connectivity check
  useEffect(() => {
    testConnection();
  }, []);

  // Auth listener
  useEffect(() => {
    const unsub = onAuthStateChanged(auth, async (fbUser) => {
      setFirebaseUser(fbUser);
      setAuthReady(true);

      if (!fbUser) {
        setCloudConnected(false);
        return;
      }

      setLoadingData(true);
      try {
        const userRef = doc(db, 'users', fbUser.uid);
        const userSnap = await getDoc(userRef);
        const isBootstrappedAdmin =
          fbUser.email === 'safwancgm@gmail.com' && fbUser.emailVerified === true;

        if (!userSnap.exists()) {
          const initialRole: UserRole = isBootstrappedAdmin ? 'admin' : 'staff';
          await setDoc(userRef, {
            uid: fbUser.uid,
            displayName: (fbUser.displayName || 'IQAC Member').slice(0, 120),
            department: isBootstrappedAdmin ? 'IQAC' : 'Computer Applications',
            title: isBootstrappedAdmin ? 'IQAC Coordinator (Admin)' : 'Department NAAC Coordinator',
            role: initialRole,
            visibility: 'institution',
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          });

          if (fbUser.email) {
            await setDoc(doc(db, 'users', fbUser.uid, 'private', 'info'), {
              uid: fbUser.uid,
              email: fbUser.email.slice(0, 254),
              updatedAt: serverTimestamp(),
            });
          }
        }

        if (isBootstrappedAdmin) {
          const existingCriteria = await getDocs(
            query(collection(db, 'criteria'), where('visibility', '==', 'institution'))
          );
          if (existingCriteria.empty) {
            const batch = writeBatch(db);
            for (const c of SEED_CRITERIA) {
              batch.set(doc(db, 'criteria', c.id), {
                code: c.code,
                standardId: c.standardId,
                standardTitle: c.standardTitle,
                title: c.title,
                description: c.description,
                department: c.department,
                assigneeId: fbUser.uid,
                assigneeName: c.assigneeName,
                requiredCount: c.requiredCount,
                dueDate: c.dueDate,
                status: c.status,
                visibility: 'institution',
                createdBy: fbUser.uid,
                createdAt: serverTimestamp(),
                updatedAt: serverTimestamp(),
              });
            }
            for (const ev of SEED_EVIDENCE) {
              batch.set(doc(db, 'evidence', ev.id), {
                title: ev.title,
                fileName: ev.fileName,
                fileType: ev.fileType,
                fileSizeBytes: ev.fileSizeBytes,
                department: ev.department,
                summary: ev.summary,
                criterionIds: ev.criterionIds,
                tags: ev.tags,
                aiConfidence: ev.aiConfidence,
                aiRationale: ev.aiRationale,
                aiGaps: ev.aiGaps,
                status: ev.status,
                reviewNote: ev.reviewNote,
                reviewedBy: ev.reviewedBy,
                uploadedBy: fbUser.uid,
                uploadedByName: ev.uploadedByName,
                version: ev.version,
                visibility: 'institution',
                createdAt: serverTimestamp(),
                updatedAt: serverTimestamp(),
              });
            }
            for (const gd of SEED_GENERATED_DOCS) {
              batch.set(doc(db, 'generatedDocs', gd.id), {
                title: gd.title,
                documentType: gd.documentType,
                standardId: gd.standardId,
                contentMarkdown: gd.contentMarkdown,
                citedEvidenceIds: gd.citedEvidenceIds,
                status: gd.status,
                authorId: fbUser.uid,
                authorName: gd.authorName,
                visibility: 'institution',
                createdAt: serverTimestamp(),
                updatedAt: serverTimestamp(),
              });
            }
            batch.set(doc(db, 'submissions', SEED_SUBMISSION.id), {
              cycleName: SEED_SUBMISSION.cycleName,
              accreditingBody: SEED_SUBMISSION.accreditingBody,
              targetDate: SEED_SUBMISSION.targetDate,
              includedDocumentIds: SEED_SUBMISSION.includedDocumentIds,
              checklistCompleted: SEED_SUBMISSION.checklistCompleted,
              readinessScore: SEED_SUBMISSION.readinessScore,
              status: SEED_SUBMISSION.status,
              ownerId: fbUser.uid,
              visibility: 'institution',
              createdAt: serverTimestamp(),
              updatedAt: serverTimestamp(),
            });
            batch.set(doc(db, 'auditLogs', `log-init-${Date.now()}`), {
              actorId: fbUser.uid,
              actorName: (fbUser.displayName || 'IQAC Administrator').slice(0, 120),
              actorRole: 'admin',
              action: 'WORKSPACE_INITIALIZED',
              resourceType: 'system',
              resourceId: SEED_SUBMISSION.id,
              summary: 'Provisioned Don Bosco College, Mampetta NAAC workspace in Cloud Firestore.',
              visibility: 'institution',
              createdAt: serverTimestamp(),
            });
            await batch.commit();
          }
        }

        setCloudConnected(true);
      } catch (error) {
        console.error('Firestore initialization warning:', error);
        notify('error', 'Signed in, but cloud workspace sync encountered a permission or network issue.');
      } finally {
        setLoadingData(false);
      }
    });

    return () => unsub();
  }, [notify]);

  // Attach real-time onSnapshot listeners ONLY when authenticated & cloud connected
  useEffect(() => {
    if (!authReady || !firebaseUser || !cloudConnected) return;

    const unsubs: Array<() => void> = [];

    const usersQuery = query(collection(db, 'users'), where('visibility', '==', 'institution'));
    unsubs.push(
      onSnapshot(
        usersQuery,
        (snap) => {
          const list: UserProfile[] = snap.docs.map((d) => {
            const data = d.data();
            return {
              id: d.id,
              uid: String(data.uid || d.id),
              displayName: String(data.displayName || 'Member'),
              department: String(data.department || 'IQAC'),
              title: String(data.title || 'Coordinator'),
              role: (data.role as UserRole) || 'staff',
              visibility: 'institution',
              createdAt: toIsoString(data.createdAt),
              updatedAt: toIsoString(data.updatedAt),
            };
          });
          if (list.length > 0) setUsers(list);
        },
        (err) => handleFirestoreError(err, OperationType.LIST, 'users')
      )
    );

    const criteriaQuery = query(collection(db, 'criteria'), where('visibility', '==', 'institution'));
    unsubs.push(
      onSnapshot(
        criteriaQuery,
        (snap) => {
          const list: AccreditationCriterion[] = snap.docs.map((d) => {
            const data = d.data();
            return {
              id: d.id,
              code: String(data.code || ''),
              standardId: String(data.standardId || ''),
              standardTitle: String(data.standardTitle || ''),
              title: String(data.title || ''),
              description: String(data.description || ''),
              department: String(data.department || ''),
              assigneeId: String(data.assigneeId || ''),
              assigneeName: String(data.assigneeName || ''),
              requiredCount: Number(data.requiredCount || 1),
              dueDate: String(data.dueDate || ''),
              status: (data.status as AccreditationCriterion['status']) || 'active',
              visibility: 'institution',
              createdBy: String(data.createdBy || ''),
              createdAt: toIsoString(data.createdAt),
              updatedAt: toIsoString(data.updatedAt),
              keywordHints: Array.isArray(data.keywordHints) ? data.keywordHints.map(String) : undefined,
              isPlaceholder: typeof data.isPlaceholder === 'boolean' ? data.isPlaceholder : undefined,
              placeholderNote: typeof data.placeholderNote === 'string' ? data.placeholderNote : undefined,
            };
          });
          if (list.length > 0) {
            list.sort((a, b) => a.code.localeCompare(b.code));
            setCriteria(list);
          }
        },
        (err) => handleFirestoreError(err, OperationType.LIST, 'criteria')
      )
    );

    const evidenceQuery = query(collection(db, 'evidence'), where('visibility', '==', 'institution'));
    unsubs.push(
      onSnapshot(
        evidenceQuery,
        (snap) => {
          const list: EvidenceArtifact[] = snap.docs.map((d) => {
            const data = d.data();
            return {
              id: d.id,
              title: String(data.title || ''),
              fileName: String(data.fileName || ''),
              fileType: String(data.fileType || 'PDF'),
              fileSizeBytes: Number(data.fileSizeBytes || 0),
              department: String(data.department || ''),
              summary: String(data.summary || ''),
              criterionIds: Array.isArray(data.criterionIds) ? data.criterionIds.map(String) : [],
              tags: Array.isArray(data.tags) ? data.tags.map(String) : [],
              aiConfidence: Number(data.aiConfidence || 0),
              aiRationale: String(data.aiRationale || ''),
              aiGaps: Array.isArray(data.aiGaps) ? data.aiGaps.map(String) : [],
              status: (data.status as EvidenceStatus) || 'pending',
              reviewNote: String(data.reviewNote || ''),
              reviewedBy: String(data.reviewedBy || ''),
              uploadedBy: String(data.uploadedBy || ''),
              uploadedByName: String(data.uploadedByName || ''),
              version: String(data.version || 'v1.0'),
              visibility: 'institution',
              createdAt: toIsoString(data.createdAt),
              updatedAt: toIsoString(data.updatedAt),
              storagePath: typeof data.storagePath === 'string' ? data.storagePath : undefined,
              downloadUrl: typeof data.downloadUrl === 'string' ? data.downloadUrl : undefined,
              sha256: typeof data.sha256 === 'string' ? data.sha256 : undefined,
              extractedText: typeof data.extractedText === 'string' ? data.extractedText : undefined,
              extractionMethod: data.extractionMethod as ExtractionMethod | undefined,
              ocrConfidence: typeof data.ocrConfidence === 'number' ? data.ocrConfidence : undefined,
              exifDate: typeof data.exifDate === 'string' ? data.exifDate : undefined,
              dHash: typeof data.dHash === 'string' ? data.dHash : undefined,
              documentClass: data.documentClass as EvidenceDocumentClass | undefined,
              modelUsed: typeof data.modelUsed === 'string' ? data.modelUsed : undefined,
              llmFallback: typeof data.llmFallback === 'boolean' ? data.llmFallback : undefined,
              isDemo: typeof data.isDemo === 'boolean' ? data.isDemo : undefined,
              isConfidential: typeof data.isConfidential === 'boolean' ? data.isConfidential : undefined,
              photoType: typeof data.photoType === 'string' ? data.photoType : undefined,
              photoCaption: typeof data.photoCaption === 'string' ? data.photoCaption : undefined,
              linkedEvidenceId: typeof data.linkedEvidenceId === 'string' ? data.linkedEvidenceId : undefined,
            };
          });
          list.sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
          setEvidence(list);
        },
        (err) => handleFirestoreError(err, OperationType.LIST, 'evidence')
      )
    );

    const docsQuery = query(collection(db, 'generatedDocs'), where('visibility', '==', 'institution'));
    unsubs.push(
      onSnapshot(
        docsQuery,
        (snap) => {
          const list: GeneratedNarrative[] = snap.docs.map((d) => {
            const data = d.data();
            return {
              id: d.id,
              title: String(data.title || ''),
              documentType: (data.documentType as DocumentType) || 'self_assessment',
              standardId: String(data.standardId || 'C1'),
              contentMarkdown: String(data.contentMarkdown || ''),
              citedEvidenceIds: Array.isArray(data.citedEvidenceIds)
                ? data.citedEvidenceIds.map(String)
                : [],
              status: (data.status as GeneratedDocStatus) || 'draft',
              authorId: String(data.authorId || ''),
              authorName: String(data.authorName || ''),
              visibility: 'institution',
              createdAt: toIsoString(data.createdAt),
              updatedAt: toIsoString(data.updatedAt),
            };
          });
          list.sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
          setGeneratedDocs(list);
        },
        (err) => handleFirestoreError(err, OperationType.LIST, 'generatedDocs')
      )
    );

    const subQuery = query(collection(db, 'submissions'), where('visibility', '==', 'institution'));
    unsubs.push(
      onSnapshot(
        subQuery,
        (snap) => {
          if (!snap.empty) {
            const d = snap.docs[0];
            const data = d.data();
            setSubmission({
              id: d.id,
              cycleName: String(data.cycleName || SEED_SUBMISSION.cycleName),
              accreditingBody: String(data.accreditingBody || SEED_SUBMISSION.accreditingBody),
              targetDate: String(data.targetDate || SEED_SUBMISSION.targetDate),
              includedDocumentIds: Array.isArray(data.includedDocumentIds)
                ? data.includedDocumentIds.map(String)
                : [],
              checklistCompleted: Array.isArray(data.checklistCompleted)
                ? data.checklistCompleted.map(String)
                : [],
              readinessScore: Number(data.readinessScore || 0),
              status: (data.status as SubmissionStatus) || 'draft',
              ownerId: String(data.ownerId || ''),
              visibility: 'institution',
              createdAt: toIsoString(data.createdAt),
              updatedAt: toIsoString(data.updatedAt),
            });
          }
        },
        (err) => handleFirestoreError(err, OperationType.LIST, 'submissions')
      )
    );

    const auditQuery = query(
      collection(db, 'auditLogs'),
      where('visibility', '==', 'institution'),
      orderBy('createdAt', 'desc')
    );
    unsubs.push(
      onSnapshot(
        auditQuery,
        (snap) => {
          const list: AuditLogEntry[] = snap.docs.map((d) => {
            const data = d.data();
            return {
              id: d.id,
              actorId: String(data.actorId || ''),
              actorName: String(data.actorName || ''),
              actorRole: (data.actorRole as UserRole) || 'staff',
              action: String(data.action || ''),
              resourceType: (data.resourceType as AuditResourceType) || 'system',
              resourceId: String(data.resourceId || ''),
              summary: String(data.summary || ''),
              visibility: 'institution',
              createdAt: toIsoString(data.createdAt),
            };
          });
          setAuditLogs(list);
        },
        (err) => {
          console.warn('Audit log ordered listener fallback:', err);
        }
      )
    );
    unsubs.push(onSnapshot(query(collection(db, 'templates'), where('visibility', '==', 'institution')), (snap) => setTemplates(snap.docs.map((d) => ({ ...(d.data() as EvidenceTemplate), id: d.id, updatedAt: toIsoString(d.data().updatedAt) }))), (err) => handleFirestoreError(err, OperationType.LIST, 'templates')));

    return () => {
      unsubs.forEach((fn) => fn());
    };
  }, [authReady, firebaseUser, cloudConnected]);

  const currentUser: UserProfile = useMemo(() => {
    if (firebaseUser && cloudConnected) {
      const matched = users.find((u) => u.uid === firebaseUser.uid);
      if (matched) return matched;
      const isBootstrappedAdmin =
        firebaseUser.email === 'safwancgm@gmail.com' && firebaseUser.emailVerified;
      return {
        id: firebaseUser.uid,
        uid: firebaseUser.uid,
        displayName: firebaseUser.displayName || 'Authenticated Member',
        department: isBootstrappedAdmin ? 'IQAC' : 'Computer Applications',
        title: isBootstrappedAdmin ? 'IQAC Coordinator (Admin)' : 'Department NAAC Coordinator',
        role: isBootstrappedAdmin ? 'admin' : 'staff',
        visibility: 'institution',
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
      };
    }
    return users.find((u) => u.id === demoPersonaId) || SEED_USERS[0];
  }, [firebaseUser, cloudConnected, users, demoPersonaId]);

  const activeRole = currentUser.role;

  const can = useCallback(
    (action: PermissionAction) => hasPermission(activeRole, action),
    [activeRole]
  );

  const recordAuditEvent = useCallback(
    async (
      action: string,
      resourceType: AuditResourceType,
      resourceId: string,
      summary: string
    ) => {
      const logId = sanitizeId(`log-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`);
      const nowIso = new Date().toISOString();
      const entry: AuditLogEntry = {
        id: logId,
        actorId: currentUser.uid,
        actorName: currentUser.displayName,
        actorRole: currentUser.role,
        action: action.slice(0, 64),
        resourceType,
        resourceId: resourceId.slice(0, 128),
        summary: summary.slice(0, 500),
        visibility: 'institution',
        createdAt: nowIso,
      };

      if (firebaseUser && cloudConnected) {
        try {
          await setDoc(doc(db, 'auditLogs', logId), {
            actorId: firebaseUser.uid,
            actorName: currentUser.displayName.slice(0, 120),
            actorRole: currentUser.role,
            action: entry.action,
            resourceType: entry.resourceType,
            resourceId: entry.resourceId,
            summary: entry.summary,
            visibility: 'institution',
            createdAt: serverTimestamp(),
          });
        } catch (error) {
          handleFirestoreError(error, OperationType.CREATE, `auditLogs/${logId}`);
        }
      } else {
        setAuditLogs((prev) => [entry, ...prev]);
      }
    },
    [cloudConnected, currentUser, firebaseUser]
  );

  const switchDemoPersona = useCallback(
    (userId: string) => {
      if (firebaseUser && cloudConnected) return;
      const target = users.find((u) => u.id === userId);
      if (!target) return;
      // AppShell moves the view to the new role's dashboard if the current page is hidden for it.
      setDemoPersonaId(target.id);
      notify('info', `Now viewing as ${target.displayName} (${target.role}).`);
    },
    [cloudConnected, firebaseUser, notify, users]
  );

  const signInGoogle = useCallback(async () => {
    try {
      await signInWithPopup(auth, googleProvider);
      notify('success', 'Authenticated with Google. Cloud Firestore sync active.');
    } catch (error) {
      const msg = error instanceof Error ? error.message : 'Sign-in cancelled or failed.';
      notify('error', `Google sign-in failed: ${msg}`);
    }
  }, [notify]);

  const signOutGoogle = useCallback(async () => {
    try {
      await signOut(auth);
      setCloudConnected(false);
      setUsers(SEED_USERS);
      setCriteria(SEED_CRITERIA);
      setEvidence(SEED_EVIDENCE);
      setGeneratedDocs(SEED_GENERATED_DOCS);
      setSubmission(SEED_SUBMISSION);
      setAuditLogs(SEED_AUDIT_LOGS);
      setTemplates(SEED_TEMPLATES);
      notify('info', 'Signed out of Google. Returned to local institutional demo workspace.');
    } catch (error) {
      const msg = error instanceof Error ? error.message : 'Sign-out failed.';
      notify('error', msg);
    }
  }, [notify]);

  const addEvidence = useCallback(
    async (input: AddEvidenceInput) => {
      if (!hasPermission(activeRole, 'upload_evidence')) {
        notify('error', 'Your role does not permit uploading evidence artifacts.');
        return null;
      }
      const evId = sanitizeId(`ev-${Date.now()}`);
      const nowIso = new Date().toISOString();
      const initialStatus: EvidenceStatus = activeRole === 'admin' ? 'under_review' : 'pending';
      const newRecord: EvidenceArtifact = {
        id: evId,
        title: input.title.trim().slice(0, 240),
        fileName: input.fileName.trim().slice(0, 240),
        fileType: input.fileType.trim().slice(0, 40) || 'PDF',
        fileSizeBytes: Math.max(0, Math.min(524288000, Math.round(input.fileSizeBytes))),
        department: input.department.trim().slice(0, 120),
        summary: input.summary.trim().slice(0, 2500),
        criterionIds: input.criterionIds.slice(0, 20),
        tags: input.tags.slice(0, 15),
        aiConfidence: Math.max(0, Math.min(100, Math.round(input.aiConfidence))),
        aiRationale: input.aiRationale.trim().slice(0, 1500),
        aiGaps: input.aiGaps.slice(0, 15),
        status: initialStatus,
        reviewNote: '',
        reviewedBy: '',
        uploadedBy: currentUser.uid,
        uploadedByName: currentUser.displayName,
        version: 'v1.0',
        visibility: 'institution',
        createdAt: nowIso,
        updatedAt: nowIso,
        isDemo: false,
        isConfidential: Boolean(input.isConfidential),
        storagePath: input.storagePath,
        downloadUrl: input.downloadUrl,
        sha256: input.sha256,
        extractedText: input.extractedText?.slice(0, 20000),
        extractionMethod: input.extractionMethod || 'none',
        ocrConfidence: input.ocrConfidence,
        exifDate: input.exifDate,
        dHash: input.dHash,
        documentClass: input.documentClass,
        modelUsed: input.modelUsed,
        llmFallback: input.llmFallback,
        topContributingWords: input.topContributingWords,
        entities: input.entities,
        keywords: input.keywords,
        criterionSuggestions: input.criterionSuggestions,
        secondOpinionAgreement: input.secondOpinionAgreement,
        secondOpinionCriterionIds: input.secondOpinionCriterionIds,
        qualityFlags: input.qualityFlags,
        photoType: input.photoType,
        photoCaption: input.photoCaption,
        linkedEvidenceId: input.linkedEvidenceId,
      };

      if (firebaseUser && cloudConnected) {
        try {
          const firestorePayload = stripUndefined({
            title: newRecord.title,
            fileName: newRecord.fileName,
            fileType: newRecord.fileType,
            fileSizeBytes: newRecord.fileSizeBytes,
            department: newRecord.department,
            summary: newRecord.summary,
            criterionIds: newRecord.criterionIds,
            tags: newRecord.tags,
            aiConfidence: newRecord.aiConfidence,
            aiRationale: newRecord.aiRationale,
            aiGaps: newRecord.aiGaps,
            status: newRecord.status,
            reviewNote: newRecord.reviewNote,
            reviewedBy: newRecord.reviewedBy,
            uploadedBy: firebaseUser.uid,
            uploadedByName: newRecord.uploadedByName,
            version: newRecord.version,
            visibility: 'institution',
            storagePath: newRecord.storagePath,
            downloadUrl: newRecord.downloadUrl,
            sha256: newRecord.sha256,
            extractedText: newRecord.extractedText,
            extractionMethod: newRecord.extractionMethod,
            documentClass: newRecord.documentClass,
            isConfidential: newRecord.isConfidential,
            // ML / quality metadata: previously dropped in cloud mode, which silently disabled
            // perceptual-duplicate checks, entity display and evidence linking after a reload.
            // Limits mirror isValidEvidenceExtensions() in firestore.rules.
            ocrConfidence:
              typeof newRecord.ocrConfidence === 'number'
                ? Math.max(0, Math.min(100, newRecord.ocrConfidence))
                : undefined,
            exifDate: newRecord.exifDate?.slice(0, 64),
            dHash: newRecord.dHash?.slice(0, 64),
            modelUsed: newRecord.modelUsed?.slice(0, 80),
            llmFallback: newRecord.llmFallback,
            topContributingWords: toFirestorePlain(newRecord.topContributingWords?.slice(0, 20)),
            entities: toFirestorePlain(newRecord.entities),
            keywords: toFirestorePlain(newRecord.keywords),
            criterionSuggestions: toFirestorePlain(newRecord.criterionSuggestions?.slice(0, 10)),
            secondOpinionAgreement: newRecord.secondOpinionAgreement,
            secondOpinionCriterionIds: newRecord.secondOpinionCriterionIds?.slice(0, 20),
            qualityFlags: toFirestorePlain(newRecord.qualityFlags),
            photoType: newRecord.photoType?.slice(0, 120),
            photoCaption: newRecord.photoCaption?.slice(0, 400),
            linkedEvidenceId: newRecord.linkedEvidenceId?.slice(0, 128),
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          });
          await setDoc(doc(db, 'evidence', evId), firestorePayload);
        } catch (error) {
          handleFirestoreError(error, OperationType.CREATE, `evidence/${evId}`);
        }
      } else {
        setEvidence((prev) => [newRecord, ...prev]);
      }

      await recordAuditEvent(
        'EVIDENCE_UPLOADED',
        'evidence',
        evId,
        `Uploaded ${newRecord.fileName} (${newRecord.documentClass || 'untyped'}) mapped to ${newRecord.criterionIds.length} NAAC indicator(s) (${newRecord.aiConfidence}% confidence).`
      );
      notify('success', `"${newRecord.title}" saved to the Evidence Library. The IQAC will verify it.`);
      return newRecord;
    },
    [activeRole, cloudConnected, currentUser, firebaseUser, notify, recordAuditEvent]
  );

  const reviewEvidence = useCallback(
    async (evidenceId: string, status: EvidenceStatus, reviewNote: string) => {
      if (!hasPermission(activeRole, 'approve_evidence')) {
        notify('error', 'IQAC Administrator role is required to verify or reject evidence.');
        return;
      }
      const target = evidence.find((e) => e.id === evidenceId);
      if (!target) return;

      const cleanNote = reviewNote.trim().slice(0, 1000);
      const nowIso = new Date().toISOString();

      if (firebaseUser && cloudConnected) {
        try {
          await updateDoc(doc(db, 'evidence', evidenceId), {
            status,
            reviewNote: cleanNote,
            reviewedBy: currentUser.displayName.slice(0, 128),
            updatedAt: serverTimestamp(),
          });
        } catch (error) {
          handleFirestoreError(error, OperationType.UPDATE, `evidence/${evidenceId}`);
        }
      } else {
        setEvidence((prev) =>
          prev.map((item) =>
            item.id === evidenceId
              ? {
                  ...item,
                  status,
                  reviewNote: cleanNote,
                  reviewedBy: currentUser.displayName,
                  updatedAt: nowIso,
                }
              : item
          )
        );
      }

      const actionName =
        status === 'verified'
          ? 'EVIDENCE_VERIFIED'
          : status === 'rejected'
          ? 'EVIDENCE_REJECTED'
          : 'EVIDENCE_STATUS_UPDATED';

      await recordAuditEvent(
        actionName,
        'evidence',
        evidenceId,
        `Marked "${target.title}" as ${status.replace('_', ' ')}${cleanNote ? `: ${cleanNote}` : '.'}`
      );
      const statusWords: Record<string, string> = {
        verified: 'verified',
        rejected: 'returned to staff for changes',
        under_review: 'marked as under review',
        pending: 'marked as pending',
        archived: 'archived',
      };
      notify('success', `"${target.title}" ${statusWords[status] || `marked as ${status.replace('_', ' ')}`}.`);
    },
    [activeRole, cloudConnected, currentUser, evidence, firebaseUser, notify, recordAuditEvent]
  );

  const updateEvidenceMetadata = useCallback(
    async (
      evidenceId: string,
      updates: Partial<
        Pick<
          EvidenceArtifact,
          | 'documentClass'
          | 'criterionIds'
          | 'qualityFlags'
          | 'linkedEvidenceId'
          | 'photoType'
          | 'photoCaption'
          | 'isConfidential'
          | 'title'
          | 'summary'
          | 'extractedText'
          | 'downloadUrl'
          | 'storagePath'
          | 'version'
        >
      >,
      auditSummary?: string
    ) => {
      const target = evidence.find((e) => e.id === evidenceId);
      if (!target) return;
      const nowIso = new Date().toISOString();

      if (firebaseUser && cloudConnected) {
        try {
          await updateDoc(doc(db, 'evidence', evidenceId), {
            ...stripUndefined(updates as Record<string, unknown>),
            updatedAt: serverTimestamp(),
          });
        } catch (error) {
          console.warn('Cloud metadata update fallback:', error);
        }
      }
      setEvidence((prev) =>
        prev.map((item) =>
          item.id === evidenceId ? { ...item, ...updates, updatedAt: nowIso } : item
        )
      );

      if (auditSummary) {
        await recordAuditEvent('EVIDENCE_QUALITY_UPDATED', 'evidence', evidenceId, auditSummary);
      }
    },
    [cloudConnected, evidence, firebaseUser, recordAuditEvent]
  );

  const correctEvidenceClassification = useCallback(
    async (
      evidenceId: string,
      newClass: EvidenceDocumentClass,
      newCriterionIds: string[],
      note: string
    ) => {
      if (!hasPermission(activeRole, 'review_queue') && !hasPermission(activeRole, 'approve_evidence')) {
        notify('error', 'Admin or Reviewer role is required to submit classification corrections.');
        return;
      }
      const target = evidence.find((e) => e.id === evidenceId);
      if (!target) return;
      const nowIso = new Date().toISOString();

      setEvidence((prev) =>
        prev.map((item) =>
          item.id === evidenceId
            ? {
                ...item,
                documentClass: newClass,
                criterionIds: newCriterionIds.length > 0 ? newCriterionIds : item.criterionIds,
                llmFallback: false,
                aiConfidence: Math.max(item.aiConfidence, 90),
                reviewNote: note || item.reviewNote,
                updatedAt: nowIso,
              }
            : item
        )
      );

      // Persist reviewer correction as a real training sample for active learning loop
      const sampleText = [target.title, target.summary, target.extractedText || '']
        .filter(Boolean)
        .join(' ')
        .slice(0, 4000);
      const sampleId = sanitizeId(`rev-${evidenceId}-${Date.now().toString(36)}`);
      const newSample: TrainingSample = {
        id: sampleId,
        label: newClass,
        text: sampleText,
        source: 'reviewer',
        createdAt: nowIso,
        createdBy: currentUser.displayName,
      };
      setTrainingSamples((prev) => [newSample, ...prev]);

      if (firebaseUser && cloudConnected) {
        try {
          await updateDoc(doc(db, 'evidence', evidenceId), {
            documentClass: newClass,
            criterionIds: newCriterionIds.length > 0 ? newCriterionIds : target.criterionIds,
            reviewNote: (note || target.reviewNote).slice(0, 1000),
            updatedAt: serverTimestamp(),
          });
          await setDoc(doc(db, 'trainingSamples', sampleId), {
            label: newSample.label,
            text: newSample.text,
            source: 'reviewer',
            createdBy: firebaseUser.uid,
            visibility: 'institution',
            createdAt: serverTimestamp(),
          });
        } catch (error) {
          console.warn('Cloud training sample sync warning:', error);
        }
      }

      await recordAuditEvent(
        'REVIEWER_CORRECTION',
        'evidence',
        evidenceId,
        `Corrected classification for "${target.title}" to "${newClass}" and added as reviewer training sample.`
      );
      notify('success', `Correction saved and queued as a reviewer training sample for Model Lab.`);
    },
    [activeRole, cloudConnected, currentUser.displayName, evidence, firebaseUser, notify, recordAuditEvent]
  );

  const deleteEvidence = useCallback(
    async (evidenceId: string) => {
      const target = evidence.find((e) => e.id === evidenceId);
      if (!target) return;
      const allowed =
        hasPermission(activeRole, 'delete_any_evidence') ||
        (target.uploadedBy === currentUser.uid && target.status === 'pending');
      if (!allowed) {
        notify('error', 'You do not have permission to delete this artifact.');
        return;
      }

      if (firebaseUser && cloudConnected) {
        try {
          await deleteDoc(doc(db, 'evidence', evidenceId));
        } catch (error) {
          handleFirestoreError(error, OperationType.DELETE, `evidence/${evidenceId}`);
        }
      } else {
        setEvidence((prev) => prev.filter((item) => item.id !== evidenceId));
      }

      await recordAuditEvent(
        'EVIDENCE_DELETED',
        'evidence',
        evidenceId,
        `Removed evidence artifact "${target.title}" (${target.fileName}).`
      );
      notify('info', `Deleted "${target.title}".`);
    },
    [activeRole, cloudConnected, currentUser.uid, evidence, firebaseUser, notify, recordAuditEvent]
  );

  const addCriterion = useCallback(
    async (input: {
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
      keywordHints?: string[];
      isPlaceholder?: boolean;
    }) => {
      if (!hasPermission(activeRole, 'manage_criteria')) {
        notify('error', 'Only IQAC Administrators can create NAAC criteria.');
        return null;
      }
      const critId = sanitizeId(`${input.code.toLowerCase()}-${Date.now().toString(36).slice(-4)}`);
      const nowIso = new Date().toISOString();
      const record: AccreditationCriterion = {
        id: critId,
        code: input.code.trim().slice(0, 32),
        standardId: sanitizeId(input.standardId).slice(0, 64),
        standardTitle: input.standardTitle.trim().slice(0, 160),
        title: input.title.trim().slice(0, 200),
        description: input.description.trim().slice(0, 1500),
        department: input.department.trim().slice(0, 120),
        assigneeId: sanitizeId(input.assigneeId || currentUser.uid),
        assigneeName: input.assigneeName.trim().slice(0, 120),
        requiredCount: Math.max(1, Math.min(50, Math.round(input.requiredCount))),
        dueDate: input.dueDate.trim().slice(0, 32),
        status: 'active',
        visibility: 'institution',
        createdBy: currentUser.uid,
        createdAt: nowIso,
        updatedAt: nowIso,
        keywordHints: input.keywordHints || [],
        isPlaceholder: Boolean(input.isPlaceholder),
      };

      if (firebaseUser && cloudConnected) {
        try {
          await setDoc(doc(db, 'criteria', critId), {
            code: record.code,
            standardId: record.standardId,
            standardTitle: record.standardTitle,
            title: record.title,
            description: record.description,
            department: record.department,
            assigneeId: record.assigneeId,
            assigneeName: record.assigneeName,
            requiredCount: record.requiredCount,
            dueDate: record.dueDate,
            status: record.status,
            keywordHints: record.keywordHints,
            isPlaceholder: record.isPlaceholder,
            visibility: 'institution',
            createdBy: firebaseUser.uid,
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          });
        } catch (error) {
          handleFirestoreError(error, OperationType.CREATE, `criteria/${critId}`);
        }
      } else {
        setCriteria((prev) => [...prev, record].sort((a, b) => a.code.localeCompare(b.code)));
      }

      await recordAuditEvent(
        'CRITERION_CREATED',
        'criterion',
        critId,
        `Created NAAC indicator ${record.code}: ${record.title} (Target: ${record.requiredCount} artifacts).`
      );
      notify('success', `Indicator ${record.code} added to framework.`);
      return record;
    },
    [activeRole, cloudConnected, currentUser.uid, firebaseUser, notify, recordAuditEvent]
  );

  const updateCriterion = useCallback(
    async (
      criterionId: string,
      updates: Partial<
        Pick<
          AccreditationCriterion,
          | 'title'
          | 'description'
          | 'department'
          | 'assigneeId'
          | 'assigneeName'
          | 'requiredCount'
          | 'dueDate'
          | 'status'
          | 'keywordHints'
          | 'isPlaceholder'
        >
      >
    ) => {
      if (!hasPermission(activeRole, 'manage_criteria')) {
        notify('error', 'Only IQAC Administrators can modify NAAC criteria.');
        return;
      }
      const target = criteria.find((c) => c.id === criterionId);
      if (!target) return;
      const nowIso = new Date().toISOString();

      if (firebaseUser && cloudConnected) {
        try {
          await updateDoc(doc(db, 'criteria', criterionId), {
            ...stripUndefined(updates as Record<string, unknown>),
            updatedAt: serverTimestamp(),
          });
        } catch (error) {
          handleFirestoreError(error, OperationType.UPDATE, `criteria/${criterionId}`);
        }
      } else {
        setCriteria((prev) =>
          prev.map((c) => (c.id === criterionId ? { ...c, ...updates, updatedAt: nowIso } : c))
        );
      }

      await recordAuditEvent(
        'CRITERION_UPDATED',
        'criterion',
        criterionId,
        `Updated NAAC indicator ${target.code} (${target.title}).`
      );
      notify('success', `Indicator ${target.code} updated.`);
    },
    [activeRole, cloudConnected, criteria, firebaseUser, notify, recordAuditEvent]
  );

  const deleteCriterion = useCallback(
    async (criterionId: string) => {
      if (!hasPermission(activeRole, 'manage_criteria')) {
        notify('error', 'Only IQAC Administrators can remove criteria.');
        return;
      }
      const target = criteria.find((c) => c.id === criterionId);
      if (!target) return;

      if (firebaseUser && cloudConnected) {
        try {
          await deleteDoc(doc(db, 'criteria', criterionId));
        } catch (error) {
          handleFirestoreError(error, OperationType.DELETE, `criteria/${criterionId}`);
        }
      } else {
        setCriteria((prev) => prev.filter((c) => c.id !== criterionId));
      }

      await recordAuditEvent(
        'CRITERION_DELETED',
        'criterion',
        criterionId,
        `Removed NAAC indicator ${target.code}: ${target.title}.`
      );
      notify('info', `Indicator ${target.code} removed.`);
    },
    [activeRole, cloudConnected, criteria, firebaseUser, notify, recordAuditEvent]
  );

  const importCriteriaCsv = useCallback(
    async (rows: ParsedCriterionRow[], replaceExisting: boolean) => {
      if (!hasPermission(activeRole, 'manage_criteria')) {
        notify('error', 'Only IQAC Administrators can import NAAC criteria CSV files.');
        return 0;
      }
      const nowIso = new Date().toISOString();
      const imported: AccreditationCriterion[] = rows.map((row, idx) => ({
        id: sanitizeId(`naac-${row.code.toLowerCase()}-${Date.now().toString(36).slice(-3)}-${idx}`),
        code: row.code,
        standardId: row.standardId,
        standardTitle: row.standardTitle,
        title: row.title,
        description: row.description,
        department: row.department,
        assigneeId: currentUser.uid,
        assigneeName: currentUser.displayName,
        requiredCount: row.requiredCount,
        dueDate: row.dueDate,
        status: 'active',
        visibility: 'institution',
        createdBy: currentUser.uid,
        createdAt: nowIso,
        updatedAt: nowIso,
        keywordHints: row.keywordHints,
        isPlaceholder: row.isPlaceholder,
      }));

      if (firebaseUser && cloudConnected) {
        try {
          const batch = writeBatch(db);
          if (replaceExisting) {
            for (const old of criteria) {
              batch.delete(doc(db, 'criteria', old.id));
            }
          }
          for (const item of imported) {
            batch.set(doc(db, 'criteria', item.id), {
              code: item.code,
              standardId: item.standardId,
              standardTitle: item.standardTitle,
              title: item.title,
              description: item.description,
              department: item.department,
              assigneeId: firebaseUser.uid,
              assigneeName: item.assigneeName,
              requiredCount: item.requiredCount,
              dueDate: item.dueDate,
              status: item.status,
              keywordHints: item.keywordHints,
              isPlaceholder: item.isPlaceholder,
              visibility: 'institution',
              createdBy: firebaseUser.uid,
              createdAt: serverTimestamp(),
              updatedAt: serverTimestamp(),
            });
          }
          await batch.commit();
        } catch (error) {
          handleFirestoreError(error, OperationType.WRITE, 'criteria/csv-import');
        }
      } else {
        setCriteria((prev) =>
          (replaceExisting ? imported : [...prev, ...imported]).sort((a, b) =>
            a.code.localeCompare(b.code)
          )
        );
      }

      await recordAuditEvent(
        'CRITERIA_CSV_IMPORTED',
        'criterion',
        'csv-batch',
        `Imported ${imported.length} NAAC indicator(s) via CSV (${replaceExisting ? 'replaced existing framework' : 'appended'}).`
      );
      notify('success', `Imported ${imported.length} NAAC indicator(s) from CSV.`);
      return imported.length;
    },
    [activeRole, cloudConnected, criteria, currentUser, firebaseUser, notify, recordAuditEvent]
  );

  const saveGeneratedDoc = useCallback(
    async (input: {
      title: string;
      documentType: DocumentType;
      standardId: string;
      contentMarkdown: string;
      citedEvidenceIds: string[];
    }) => {
      if (!hasPermission(activeRole, 'generate_documents')) {
        notify('error', 'Your role does not permit authoring NAAC documentation.');
        return null;
      }
      const docId = sanitizeId(`doc-${input.standardId.toLowerCase()}-${Date.now().toString(36).slice(-4)}`);
      const nowIso = new Date().toISOString();
      const record: GeneratedNarrative = {
        id: docId,
        title: input.title.trim().slice(0, 240),
        documentType: input.documentType,
        standardId: sanitizeId(input.standardId).slice(0, 64),
        contentMarkdown: input.contentMarkdown.slice(0, 40000),
        citedEvidenceIds: input.citedEvidenceIds.slice(0, 50),
        status: 'draft',
        authorId: currentUser.uid,
        authorName: currentUser.displayName,
        visibility: 'institution',
        createdAt: nowIso,
        updatedAt: nowIso,
      };

      if (firebaseUser && cloudConnected) {
        try {
          await setDoc(doc(db, 'generatedDocs', docId), {
            ...record,
            authorId: firebaseUser.uid,
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          });
        } catch (error) {
          handleFirestoreError(error, OperationType.CREATE, `generatedDocs/${docId}`);
        }
      } else {
        setGeneratedDocs((prev) => [record, ...prev]);
      }

      await recordAuditEvent(
        'DOCUMENT_GENERATED',
        'document',
        docId,
        `Saved ${record.documentType.replace('_', ' ')} draft "${record.title}" citing ${record.citedEvidenceIds.length} artifacts.`
      );
      notify('success', `Narrative draft "${record.title}" saved.`);
      return record;
    },
    [activeRole, cloudConnected, currentUser, firebaseUser, notify, recordAuditEvent]
  );

  const updateGeneratedDocStatus = useCallback(
    async (docId: string, status: GeneratedDocStatus) => {
      if (!hasPermission(activeRole, 'finalize_documents')) {
        notify('error', 'IQAC Administrator role is required to approve or finalize narratives.');
        return;
      }
      const target = generatedDocs.find((d) => d.id === docId);
      if (!target) return;
      const nowIso = new Date().toISOString();

      if (firebaseUser && cloudConnected) {
        try {
          await updateDoc(doc(db, 'generatedDocs', docId), {
            status,
            updatedAt: serverTimestamp(),
          });
        } catch (error) {
          handleFirestoreError(error, OperationType.UPDATE, `generatedDocs/${docId}`);
        }
      } else {
        setGeneratedDocs((prev) =>
          prev.map((d) => (d.id === docId ? { ...d, status, updatedAt: nowIso } : d))
        );
      }

      await recordAuditEvent(
        'DOCUMENT_STATUS_UPDATED',
        'document',
        docId,
        `Updated "${target.title}" status to ${status}.`
      );
      notify('success', `Narrative status updated to ${status}.`);
    },
    [activeRole, cloudConnected, firebaseUser, generatedDocs, notify, recordAuditEvent]
  );

  const saveTemplate = useCallback(
    async (template: EvidenceTemplate) => {
      if (!hasPermission(activeRole, 'manage_templates')) {
        notify('error', 'Only IQAC Administrators can create or edit evidence templates.');
        return;
      }
      const nowIso = new Date().toISOString();
      const updatedTemplate: EvidenceTemplate = { ...template, updatedAt: nowIso };
      setTemplates((prev) => {
        const exists = prev.some((t) => t.id === updatedTemplate.id);
        return exists
          ? prev.map((t) => (t.id === updatedTemplate.id ? updatedTemplate : t))
          : [...prev, updatedTemplate];
      });
      if (firebaseUser && !cloudConnected) return notify('error', 'Cloud unavailable. Changes are only in this session; reconnect and try again.');
      if (firebaseUser && cloudConnected) {
        try {
          await setDoc(doc(db, 'templates', updatedTemplate.id), {
            ...toFirestorePlain(updatedTemplate),
            updatedAt: serverTimestamp(),
          });
        } catch (error) {
          console.warn('Template cloud save warning:', error);
          notify('error', 'Cloud save failed. Check your draft and retry; changes may not persist.');
          return;
        }
      }
      await recordAuditEvent(
        'TEMPLATE_SAVED',
        'template',
        updatedTemplate.id,
        `Saved evidence document template "${updatedTemplate.name}" (${updatedTemplate.fields.length} fields).`
      );
      notify('success', 'Template "' + updatedTemplate.name + (firebaseUser ? '" saved.' : '" saved for this session only.'));
    },
    [activeRole, cloudConnected, firebaseUser, notify, recordAuditEvent]
  );

  const deleteTemplate = useCallback(
    async (templateId: string) => {
      if (!hasPermission(activeRole, 'manage_templates')) {
        notify('error', 'Only IQAC Administrators can delete templates.');
        return false;
      }
      const target = templates.find((t) => t.id === templateId);
      if (!target) return false;
      if (firebaseUser && !cloudConnected) { notify('error', 'Cloud unavailable. Template was not deleted; reconnect and try again.'); return false; }
      if (firebaseUser && cloudConnected) {
        try {
          await deleteDoc(doc(db, 'templates', templateId));
        } catch (error) {
          console.warn('Template cloud delete warning:', error);
          notify('error', 'Cloud delete failed. Template was not deleted; please try again.'); return false;
        }
      }
      setTemplates((prev) => prev.filter((t) => t.id !== templateId));
      await recordAuditEvent(
        'TEMPLATE_DELETED',
        'template',
        templateId,
        `Deleted evidence template "${target.name}".`
      );
      notify('info', 'Template "' + target.name + (firebaseUser ? '" deleted.' : '" removed for this session only.'));
      return true;
    },
    [activeRole, cloudConnected, firebaseUser, notify, recordAuditEvent, templates]
  );

  const updateInstitutionConfig = useCallback(
    async (updates: Partial<InstitutionConfig>, auditSummary?: string) => {
      setInstitutionConfig((prev) => ({ ...prev, ...updates }));
      if (updates.filenamePattern) {
        setSubmission((prev) => ({ ...prev, filenamePattern: updates.filenamePattern }));
      }
      if (firebaseUser && cloudConnected && hasPermission(activeRole, 'manage_criteria')) {
        try {
          await setDoc(
            doc(db, 'institutionConfig', 'primary'),
            stripUndefined({
              ...institutionConfig,
              ...updates,
              visibility: 'institution',
              updatedAt: serverTimestamp(),
            }),
            { merge: true }
          );
        } catch (error) {
          console.warn('Institution config sync warning:', error);
        }
      }
      if (auditSummary) {
        await recordAuditEvent('CONFIG_UPDATED', 'system', 'primary', auditSummary);
      }
    },
    [activeRole, cloudConnected, firebaseUser, institutionConfig, recordAuditEvent]
  );

  const toggleSubmissionChecklist = useCallback(
    async (itemKey: string) => {
      if (!hasPermission(activeRole, 'lock_submission')) {
        notify('error', 'IQAC Administrator role is required to sign off submission checklist items.');
        return;
      }
      if (submission.status === 'submitted') {
        notify('error', 'Finalized package is locked and cannot be edited.');
        return;
      }
      const exists = submission.checklistCompleted.includes(itemKey);
      const nextList = exists
        ? submission.checklistCompleted.filter((k) => k !== itemKey)
        : [...submission.checklistCompleted, itemKey];
      const nowIso = new Date().toISOString();

      if (firebaseUser && cloudConnected) {
        try {
          await updateDoc(doc(db, 'submissions', submission.id), {
            checklistCompleted: nextList,
            updatedAt: serverTimestamp(),
          });
        } catch (error) {
          handleFirestoreError(error, OperationType.UPDATE, `submissions/${submission.id}`);
        }
      } else {
        setSubmission((prev) => ({
          ...prev,
          checklistCompleted: nextList,
          updatedAt: nowIso,
        }));
      }

      await recordAuditEvent(
        'SUBMISSION_CHECKLIST_UPDATED',
        'submission',
        submission.id,
        `${exists ? 'Unchecked' : 'Completed'} preparation checklist step "${itemKey}".`
      );
    },
    [activeRole, cloudConnected, firebaseUser, notify, recordAuditEvent, submission]
  );

  const toggleSubmissionDocument = useCallback(
    async (evidenceId: string) => {
      if (!hasPermission(activeRole, 'lock_submission')) {
        notify('error', 'IQAC Administrator role is required to modify the submission package manifest.');
        return;
      }
      if (submission.status === 'submitted' || submission.status === 'locked') {
        notify('error', 'Unlock the submission package before modifying included documents.');
        return;
      }
      const exists = submission.includedDocumentIds.includes(evidenceId);
      const nextIds = exists
        ? submission.includedDocumentIds.filter((id) => id !== evidenceId)
        : [...submission.includedDocumentIds, evidenceId];
      const nowIso = new Date().toISOString();

      if (firebaseUser && cloudConnected) {
        try {
          await updateDoc(doc(db, 'submissions', submission.id), {
            includedDocumentIds: nextIds,
            updatedAt: serverTimestamp(),
          });
        } catch (error) {
          handleFirestoreError(error, OperationType.UPDATE, `submissions/${submission.id}`);
        }
      } else {
        setSubmission((prev) => ({
          ...prev,
          includedDocumentIds: nextIds,
          updatedAt: nowIso,
        }));
      }
    },
    [activeRole, cloudConnected, firebaseUser, notify, submission]
  );

  const updateSubmissionStatus = useCallback(
    async (status: SubmissionStatus, readinessScore: number) => {
      if (!hasPermission(activeRole, 'lock_submission')) {
        notify('error', 'IQAC Administrator role is required to lock or mark the NAAC package.');
        return;
      }
      const nowIso = new Date().toISOString();

      if (firebaseUser && cloudConnected) {
        try {
          await updateDoc(doc(db, 'submissions', submission.id), {
            status,
            readinessScore,
            updatedAt: serverTimestamp(),
          });
        } catch (error) {
          handleFirestoreError(error, OperationType.UPDATE, `submissions/${submission.id}`);
        }
      } else {
        setSubmission((prev) => ({
          ...prev,
          status,
          readinessScore,
          updatedAt: nowIso,
        }));
      }

      await recordAuditEvent(
        `SUBMISSION_${status.toUpperCase()}`,
        'submission',
        submission.id,
        `Transitioned ${submission.cycleName} package to "${status}" (Readiness ${readinessScore}%).`
      );
      notify('success', `Submission package status updated to ${status.replace('_', ' ')}.`);
    },
    [activeRole, cloudConnected, firebaseUser, notify, recordAuditEvent, submission]
  );

  const updateUserRole = useCallback(
    async (userId: string, newRole: UserRole) => {
      if (!hasPermission(activeRole, 'manage_roles')) {
        notify('error', 'Only IQAC Administrators can reassign institutional RBAC roles.');
        return;
      }
      const target = users.find((u) => u.id === userId);
      if (!target) return;
      const nowIso = new Date().toISOString();

      if (firebaseUser && cloudConnected) {
        try {
          await updateDoc(doc(db, 'users', userId), {
            role: newRole,
            updatedAt: serverTimestamp(),
          });
          if (newRole === 'admin') {
            await setDoc(doc(db, 'admins', userId), {
              uid: userId,
              grantedBy: firebaseUser.uid,
              createdAt: serverTimestamp(),
            });
          } else {
            await deleteDoc(doc(db, 'admins', userId)).catch(() => {});
          }
        } catch (error) {
          handleFirestoreError(error, OperationType.UPDATE, `users/${userId}`);
        }
      } else {
        setUsers((prev) =>
          prev.map((u) => (u.id === userId ? { ...u, role: newRole, updatedAt: nowIso } : u))
        );
      }

      await recordAuditEvent(
        'ROLE_UPDATED',
        'user',
        userId,
        `Changed RBAC role for ${target.displayName} from ${target.role} to ${newRole}.`
      );
      notify('success', `${target.displayName} is now assigned the ${newRole} role.`);
    },
    [activeRole, cloudConnected, firebaseUser, notify, recordAuditEvent, users]
  );

  const value: WorkspaceContextValue = {
    authReady,
    firebaseUser,
    cloudConnected,
    currentUser,
    activeRole,
    can,
    switchDemoPersona,
    signInGoogle,
    signOutGoogle,
    users,
    criteria,
    evidence,
    generatedDocs,
    submission,
    auditLogs,
    templates,
    trainingSamples,
    institutionConfig,
    loadingData,
    notification,
    notify,
    dismissNotification,
    addEvidence,
    reviewEvidence,
    updateEvidenceMetadata,
    correctEvidenceClassification,
    deleteEvidence,
    addCriterion,
    updateCriterion,
    deleteCriterion,
    importCriteriaCsv,
    saveGeneratedDoc,
    updateGeneratedDocStatus,
    saveTemplate,
    deleteTemplate,
    updateInstitutionConfig,
    toggleSubmissionChecklist,
    toggleSubmissionDocument,
    updateSubmissionStatus,
    updateUserRole,
    recordAuditEvent,
  };

  return <WorkspaceContext.Provider value={value}>{children}</WorkspaceContext.Provider>;
}

export function useWorkspace() {
  const ctx = useContext(WorkspaceContext);
  if (!ctx) {
    throw new Error('useWorkspace must be used within a WorkspaceProvider.');
  }
  return ctx;
}
