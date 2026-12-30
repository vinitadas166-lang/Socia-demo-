import {
  FirebaseApp,
  FirebaseOptions,
  getApp,
  getApps,
  initializeApp,
} from 'firebase/app';
import { Auth, getAuth } from 'firebase/auth';
import {
  Firestore,
  doc,
  getDocFromServer,
  getFirestore,
  serverTimestamp,
  setDoc,
} from 'firebase/firestore';
import { FirebaseStorage, getStorage } from 'firebase/storage';

export const REQUIRED_FIREBASE_ENV_VARS = [
  'NEXT_PUBLIC_FIREBASE_API_KEY',
  'NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN',
  'NEXT_PUBLIC_FIREBASE_PROJECT_ID',
  'NEXT_PUBLIC_FIREBASE_STORAGE_BUCKET',
  'NEXT_PUBLIC_FIREBASE_MESSAGING_SENDER_ID',
  'NEXT_PUBLIC_FIREBASE_APP_ID',
] as const;

export type FirebaseEnvVarKey = (typeof REQUIRED_FIREBASE_ENV_VARS)[number];

export const LEGACY_VITE_FIREBASE_ENV_VARS = [
  'VITE_FIREBASE_API_KEY',
  'VITE_FIREBASE_AUTH_DOMAIN',
  'VITE_FIREBASE_PROJECT_ID',
  'VITE_FIREBASE_STORAGE_BUCKET',
  'VITE_FIREBASE_MESSAGING_SENDER_ID',
  'VITE_FIREBASE_APP_ID',
] as const;

export type LegacyViteFirebaseEnvVarKey =
  (typeof LEGACY_VITE_FIREBASE_ENV_VARS)[number];

export interface FirebaseConfigStatus {
  configured: boolean;
  missingVars: FirebaseEnvVarKey[];
  projectId: string | null;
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

function isPlaceholderValue(value: string | undefined): boolean {
  if (!value) return true;
  const trimmed = value.trim();
  if (!trimmed) return true;
  return (
    trimmed.startsWith('your_') ||
    trimmed.includes('YOUR_') ||
    trimmed === 'changeme'
  );
}

function readRawEnv(key: FirebaseEnvVarKey): string | undefined {
  // Static property lookups ensure Next.js inlines NEXT_PUBLIC_* on both server and client,
  // while falling back to legacy VITE_FIREBASE_* env vars for backward compatibility.
  const nextEnvMap: Record<FirebaseEnvVarKey, string | undefined> = {
    NEXT_PUBLIC_FIREBASE_API_KEY: process.env.NEXT_PUBLIC_FIREBASE_API_KEY,
    NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN:
      process.env.NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN,
    NEXT_PUBLIC_FIREBASE_PROJECT_ID:
      process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID,
    NEXT_PUBLIC_FIREBASE_STORAGE_BUCKET:
      process.env.NEXT_PUBLIC_FIREBASE_STORAGE_BUCKET,
    NEXT_PUBLIC_FIREBASE_MESSAGING_SENDER_ID:
      process.env.NEXT_PUBLIC_FIREBASE_MESSAGING_SENDER_ID,
    NEXT_PUBLIC_FIREBASE_APP_ID: process.env.NEXT_PUBLIC_FIREBASE_APP_ID,
  };

  const nextValue = nextEnvMap[key]?.trim();
  if (nextValue && !isPlaceholderValue(nextValue)) {
    return nextValue;
  }

  const viteFallbackMap: Record<FirebaseEnvVarKey, string | undefined> = {
    NEXT_PUBLIC_FIREBASE_API_KEY: process.env.VITE_FIREBASE_API_KEY,
    NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN: process.env.VITE_FIREBASE_AUTH_DOMAIN,
    NEXT_PUBLIC_FIREBASE_PROJECT_ID: process.env.VITE_FIREBASE_PROJECT_ID,
    NEXT_PUBLIC_FIREBASE_STORAGE_BUCKET:
      process.env.VITE_FIREBASE_STORAGE_BUCKET,
    NEXT_PUBLIC_FIREBASE_MESSAGING_SENDER_ID:
      process.env.VITE_FIREBASE_MESSAGING_SENDER_ID,
    NEXT_PUBLIC_FIREBASE_APP_ID: process.env.VITE_FIREBASE_APP_ID,
  };

  const viteValue = viteFallbackMap[key]?.trim();
  if (viteValue && !isPlaceholderValue(viteValue)) {
    return viteValue;
  }

  return undefined;
}

const rawValues: Record<FirebaseEnvVarKey, string | undefined> = {
  NEXT_PUBLIC_FIREBASE_API_KEY: readRawEnv('NEXT_PUBLIC_FIREBASE_API_KEY'),
  NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN: readRawEnv(
    'NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN'
  ),
  NEXT_PUBLIC_FIREBASE_PROJECT_ID: readRawEnv(
    'NEXT_PUBLIC_FIREBASE_PROJECT_ID'
  ),
  NEXT_PUBLIC_FIREBASE_STORAGE_BUCKET: readRawEnv(
    'NEXT_PUBLIC_FIREBASE_STORAGE_BUCKET'
  ),
  NEXT_PUBLIC_FIREBASE_MESSAGING_SENDER_ID: readRawEnv(
    'NEXT_PUBLIC_FIREBASE_MESSAGING_SENDER_ID'
  ),
  NEXT_PUBLIC_FIREBASE_APP_ID: readRawEnv('NEXT_PUBLIC_FIREBASE_APP_ID'),
};

export const missingFirebaseEnvVars: readonly FirebaseEnvVarKey[] =
  REQUIRED_FIREBASE_ENV_VARS.filter((key) =>
    isPlaceholderValue(rawValues[key])
  );

export const isFirebaseConfigured = missingFirebaseEnvVars.length === 0;

export const firebaseConfig: FirebaseOptions | null = isFirebaseConfigured
  ? {
      apiKey: rawValues.NEXT_PUBLIC_FIREBASE_API_KEY!,
      authDomain: rawValues.NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN!,
      projectId: rawValues.NEXT_PUBLIC_FIREBASE_PROJECT_ID!,
      storageBucket: rawValues.NEXT_PUBLIC_FIREBASE_STORAGE_BUCKET!,
      messagingSenderId: rawValues.NEXT_PUBLIC_FIREBASE_MESSAGING_SENDER_ID!,
      appId: rawValues.NEXT_PUBLIC_FIREBASE_APP_ID!,
    }
  : null;

export function getFirebaseConfigStatus(): FirebaseConfigStatus {
  return {
    configured: isFirebaseConfigured,
    missingVars: [...missingFirebaseEnvVars],
    projectId: rawValues.NEXT_PUBLIC_FIREBASE_PROJECT_ID ?? null,
  };
}

export function assertFirebaseConfigured(): FirebaseOptions {
  if (!firebaseConfig) {
    throw new Error(
      `Firebase is not configured. Missing required environment variable(s): ${missingFirebaseEnvVars.join(', ')}`
    );
  }
  return firebaseConfig;
}

let cachedApp: FirebaseApp | null = null;
let cachedAuth: Auth | null = null;
let cachedDb: Firestore | null = null;
let cachedStorage: FirebaseStorage | null = null;

export function getFirebaseApp(): FirebaseApp | null {
  if (!firebaseConfig) {
    return null;
  }
  if (!cachedApp) {
    cachedApp = getApps().length > 0 ? getApp() : initializeApp(firebaseConfig);
  }
  return cachedApp;
}

export function getFirebaseAuth(): Auth | null {
  const app = getFirebaseApp();
  if (!app) {
    return null;
  }
  if (!cachedAuth) {
    cachedAuth = getAuth(app);
  }
  return cachedAuth;
}

export function getFirestoreDb(): Firestore | null {
  const app = getFirebaseApp();
  if (!app) {
    return null;
  }
  if (!cachedDb) {
    cachedDb = getFirestore(app);
  }
  return cachedDb;
}

export function getFirebaseStorage(): FirebaseStorage | null {
  const app = getFirebaseApp();
  if (!app) {
    return null;
  }
  if (!cachedStorage) {
    cachedStorage = getStorage(app);
  }
  return cachedStorage;
}

export const firebaseApp: FirebaseApp | null = getFirebaseApp();
export const firebaseAuth: Auth | null = getFirebaseAuth();
export const firestoreDb: Firestore | null = getFirestoreDb();
export const firebaseStorage: FirebaseStorage | null = getFirebaseStorage();

export function handleFirestoreError(
  error: unknown,
  operationType: OperationType,
  path: string | null
): never {
  const currentUser = getFirebaseAuth()?.currentUser;
  const errInfo: FirestoreErrorInfo = {
    error: error instanceof Error ? error.message : String(error),
    authInfo: {
      userId: currentUser?.uid,
      email: currentUser?.email,
      emailVerified: currentUser?.emailVerified,
      isAnonymous: currentUser?.isAnonymous,
      tenantId: currentUser?.tenantId,
      providerInfo:
        currentUser?.providerData?.map((provider) => ({
          providerId: provider.providerId,
          email: provider.email,
        })) || [],
    },
    operationType,
    path,
  };
  console.error('Firestore Error:', JSON.stringify(errInfo));
  throw new Error(JSON.stringify(errInfo));
}

export interface FirebaseHealthCheckResult {
  connected: boolean;
  authenticated: boolean;
  emailVerified: boolean;
  requiresAuth?: boolean;
  uid?: string;
  path?: string;
  writeOk?: boolean;
  readOk?: boolean;
  missingVars: FirebaseEnvVarKey[];
  error?: string;
}

export interface FirebaseIsolationCheckResult {
  blocked: boolean;
  path: string;
  code?: string;
  error?: string;
}

/**
 * Runs an authenticated Firestore connectivity test scoped strictly to
 * `healthChecks/{uid}` (isolated from all user application collections).
 * Never performs unauthenticated reads or writes.
 */
export async function runAuthenticatedHealthCheck(): Promise<FirebaseHealthCheckResult> {
  if (!isFirebaseConfigured) {
    return {
      connected: false,
      authenticated: false,
      emailVerified: false,
      writeOk: false,
      readOk: false,
      missingVars: [...missingFirebaseEnvVars],
      error: `Missing required Firebase environment variable(s): ${missingFirebaseEnvVars.join(', ')}`,
    };
  }

  const auth = getFirebaseAuth();
  const db = getFirestoreDb();
  if (!auth || !db) {
    return {
      connected: false,
      authenticated: false,
      emailVerified: false,
      writeOk: false,
      readOk: false,
      missingVars: [...missingFirebaseEnvVars],
      error: 'Firebase Auth or Cloud Firestore instance could not be initialized.',
    };
  }

  const user = auth.currentUser;
  if (!user) {
    return {
      connected: false,
      authenticated: false,
      emailVerified: false,
      requiresAuth: true,
      writeOk: false,
      readOk: false,
      missingVars: [],
      error: 'Authenticated Firebase user required for healthChecks/{uid} verification.',
    };
  }

  const path = `healthChecks/${user.uid}`;
  const healthRef = doc(db, 'healthChecks', user.uid);
  const payload = {
    uid: user.uid,
    status: 'ok',
    checkedAt: serverTimestamp(),
  };

  try {
    await setDoc(healthRef, payload);
  } catch (firstError) {
    const firstCode =
      firstError &&
      typeof firstError === 'object' &&
      'code' in firstError &&
      typeof (firstError as { code?: unknown }).code === 'string'
        ? (firstError as { code: string }).code
        : '';
    const firstMsg =
      firstError instanceof Error ? firstError.message : String(firstError);
    const isPermDenied =
      firstCode === 'permission-denied' ||
      firstMsg.toLowerCase().includes('missing or insufficient permissions');

    let finalWriteError: unknown = firstError;
    if (isPermDenied) {
      try {
        await user.getIdToken(true);
        await new Promise((resolve) => setTimeout(resolve, 250));
        await setDoc(healthRef, payload);
        finalWriteError = null;
      } catch (retryError) {
        finalWriteError = retryError;
      }
    }

    if (finalWriteError) {
      try {
        handleFirestoreError(finalWriteError, OperationType.WRITE, path);
      } catch (wrapped) {
        return {
          connected: false,
          authenticated: true,
          emailVerified: user.emailVerified,
          uid: user.uid,
          path,
          writeOk: false,
          readOk: false,
          missingVars: [],
          error: wrapped instanceof Error ? wrapped.message : String(wrapped),
        };
      }
    }
  }

  try {
    await getDocFromServer(healthRef);
    return {
      connected: true,
      authenticated: true,
      emailVerified: user.emailVerified,
      uid: user.uid,
      path,
      writeOk: true,
      readOk: true,
      missingVars: [],
    };
  } catch (error) {
    try {
      handleFirestoreError(error, OperationType.GET, path);
    } catch (wrapped) {
      return {
        connected: false,
        authenticated: true,
        emailVerified: user.emailVerified,
        uid: user.uid,
        path,
        writeOk: true,
        readOk: false,
        missingVars: [],
        error: wrapped instanceof Error ? wrapped.message : String(wrapped),
      };
    }
  }

  return {
    connected: false,
    authenticated: true,
    emailVerified: user.emailVerified,
    uid: user.uid,
    path,
    writeOk: false,
    readOk: false,
    missingVars: [],
    error: 'Unexpected health check failure.',
  };
}

/**
 * Verifies that the currently authenticated user is denied read access to
 * another user's health-check document (`healthChecks/unauthorized-test-uid`).
 */
export async function runUnauthorizedHealthReadCheck(): Promise<FirebaseIsolationCheckResult> {
  const targetUid = 'unauthorized-test-uid';
  const path = `healthChecks/${targetUid}`;
  const db = getFirestoreDb();
  const auth = getFirebaseAuth();

  if (!db || !auth) {
    return {
      blocked: false,
      path,
      error: 'Firebase Auth or Firestore is not initialized.',
    };
  }

  if (!auth.currentUser) {
    return {
      blocked: false,
      path,
      error: 'No signed-in Firebase user session available.',
    };
  }

  try {
    await getDocFromServer(doc(db, 'healthChecks', targetUid));
    return {
      blocked: false,
      path,
      error: 'SECURITY FAILURE: Read unexpectedly succeeded on unauthorized-test-uid.',
    };
  } catch (error) {
    const code =
      error &&
      typeof error === 'object' &&
      'code' in error &&
      typeof (error as { code?: unknown }).code === 'string'
        ? (error as { code: string }).code
        : undefined;
    const message = error instanceof Error ? error.message : String(error);
    const isPermissionDenied =
      code === 'permission-denied' ||
      message.toLowerCase().includes('missing or insufficient permissions');

    return {
      blocked: isPermissionDenied,
      path,
      code,
      error: message,
    };
  }
}

export async function testFirebaseConnection(): Promise<FirebaseHealthCheckResult> {
  return runAuthenticatedHealthCheck();
}
