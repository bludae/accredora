'use client';

import { initializeApp, getApps, getApp } from 'firebase/app';
import { getAuth, GoogleAuthProvider } from 'firebase/auth';
import { getFirestore, doc, getDocFromServer } from 'firebase/firestore';
import { getStorage, ref, uploadBytes, getDownloadURL } from 'firebase/storage';
import firebaseConfig from '@/firebase-applet-config.json';

const app = getApps().length > 0 ? getApp() : initializeApp(firebaseConfig);

export const db = getFirestore(app, firebaseConfig.firestoreDatabaseId);
export const auth = getAuth(app);
export const storage = getStorage(app);
export const googleProvider = new GoogleAuthProvider();

export const MAX_UPLOAD_BYTES = 15 * 1024 * 1024; // 15 MB hard ceiling

export const ALLOWED_EXTENSIONS = [
  'pdf',
  'docx',
  'xlsx',
  'csv',
  'txt',
  'md',
  'json',
  'jpg',
  'jpeg',
  'png',
  'webp',
] as const;

export function isAllowedEvidenceFile(fileName: string, sizeBytes: number): {
  ok: boolean;
  error?: string;
} {
  const ext = fileName.split('.').pop()?.toLowerCase() || '';
  if (!(ALLOWED_EXTENSIONS as readonly string[]).includes(ext)) {
    return {
      ok: false,
      error: `Unsupported file type ".${ext}". Allowed: ${ALLOWED_EXTENSIONS.join(', ')}.`,
    };
  }
  if (sizeBytes > MAX_UPLOAD_BYTES) {
    return {
      ok: false,
      error: 'File exceeds the 15 MB upload limit.',
    };
  }
  return { ok: true };
}

export async function computeClientSha256(file: Blob): Promise<string> {
  const buffer = await file.arrayBuffer();
  if (typeof crypto !== 'undefined' && crypto.subtle) {
    const hashBuffer = await crypto.subtle.digest('SHA-256', buffer);
    return Array.from(new Uint8Array(hashBuffer))
      .map((b) => b.toString(16).padStart(2, '0'))
      .join('');
  }
  return '';
}

export async function uploadEvidenceFile(
  file: Blob,
  fileName: string,
  evidenceId: string,
  cloudConnected: boolean
): Promise<{ storagePath: string; downloadUrl: string; sha256: string }> {
  const sha256 = await computeClientSha256(file);
  const safeName = fileName.replace(/[^a-zA-Z0-9._\-]/g, '_').slice(0, 120);

  if (cloudConnected && auth.currentUser) {
    const storagePath = `evidence/${auth.currentUser.uid}/${evidenceId}/${safeName}`;
    try {
      const storageRef = ref(storage, storagePath);
      await uploadBytes(storageRef, file, {
        contentType: file.type || 'application/octet-stream',
        customMetadata: { sha256 },
      });
      const downloadUrl = await getDownloadURL(storageRef);
      return { storagePath, downloadUrl, sha256 };
    } catch (error) {
      console.warn('Firebase Storage upload fallback to local blob URL:', error);
    }
  }

  // Graceful local browser preview URL when operating in unauthenticated Demo mode
  const localUrl = typeof URL !== 'undefined' ? URL.createObjectURL(file) : '';
  return {
    storagePath: `local-demo/${evidenceId}/${safeName}`,
    downloadUrl: localUrl,
    sha256,
  };
}

export async function uploadModelJsonToStorage(
  modelId: string,
  serializedJson: string,
  cloudConnected: boolean
): Promise<string | null> {
  if (!cloudConnected || !auth.currentUser) return null;
  try {
    const storagePath = `ml-models/${modelId}-${Date.now()}.json`;
    const storageRef = ref(storage, storagePath);
    const blob = new Blob([serializedJson], { type: 'application/json' });
    await uploadBytes(storageRef, blob, { contentType: 'application/json' });
    return storagePath;
  } catch (error) {
    console.warn('Model JSON Storage upload skipped:', error);
    return null;
  }
}

export enum OperationType {
  CREATE = 'create',
  UPDATE = 'update',
  DELETE = 'delete',
  LIST = 'list',
  GET = 'get',
  WRITE = 'write',
}

export interface FirestoreErrorInfo {
  error: string;
  operationType: OperationType;
  path: string | null;
  authInfo: {
    userId?: string | null;
    email?: string | null;
    emailVerified?: boolean | null;
    isAnonymous?: boolean | null;
    tenantId?: string | null;
    providerInfo?: {
      providerId?: string | null;
      email?: string | null;
    }[];
  };
}

export function handleFirestoreError(
  error: unknown,
  operationType: OperationType,
  path: string | null
): never {
  const errInfo: FirestoreErrorInfo = {
    error: error instanceof Error ? error.message : String(error),
    authInfo: {
      userId: auth.currentUser?.uid,
      email: auth.currentUser?.email,
      emailVerified: auth.currentUser?.emailVerified,
      isAnonymous: auth.currentUser?.isAnonymous,
      tenantId: auth.currentUser?.tenantId,
      providerInfo:
        auth.currentUser?.providerData?.map((provider) => ({
          providerId: provider.providerId,
          email: provider.email,
        })) || [],
    },
    operationType,
    path,
  };
  console.error('Firestore Error: ', JSON.stringify(errInfo));
  throw new Error(JSON.stringify(errInfo));
}

let connectionTested = false;

export async function testConnection(): Promise<boolean> {
  if (connectionTested) return true;
  connectionTested = true;
  try {
    await getDocFromServer(doc(db, 'test', 'connection'));
    return true;
  } catch (error) {
    if (error instanceof Error && error.message.includes('the client is offline')) {
      console.error('Please check your Firebase configuration.');
      return false;
    }
    return true;
  }
}
