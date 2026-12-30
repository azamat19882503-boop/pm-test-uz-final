import { initializeApp } from 'firebase/app';
import {
  getAuth,
  GoogleAuthProvider,
  signInWithPopup,
  signOut as firebaseSignOut,
  type User,
} from 'firebase/auth';
import {
  doc,
  getDoc,
  getDocFromServer,
  getFirestore,
  initializeFirestore,
  persistentLocalCache,
  persistentMultipleTabManager,
} from 'firebase/firestore';
import { ADMIN_EMAILS } from '../gamification.ts';

declare const __LOCAL_FIREBASE_CONFIG__:
  | {
      apiKey?: string;
      authDomain?: string;
      projectId?: string;
      storageBucket?: string;
      messagingSenderId?: string;
      appId?: string;
      firestoreDatabaseId?: string;
    }
  | undefined;

const localFallback =
  typeof __LOCAL_FIREBASE_CONFIG__ !== 'undefined' && __LOCAL_FIREBASE_CONFIG__
    ? __LOCAL_FIREBASE_CONFIG__
    : {};

function readEnvOrFallback(envVal: string | undefined, fallbackVal: string | undefined): string {
  const trimmed = typeof envVal === 'string' ? envVal.trim() : '';
  return trimmed || (typeof fallbackVal === 'string' ? fallbackVal.trim() : '');
}

const DEFAULT_FIRESTORE_DATABASE_ID = 'ai-studio-c3465440-5192-48d1-8068-a2c48142d709';

const resolvedDatabaseId = readEnvOrFallback(
  import.meta.env.VITE_FIREBASE_DATABASE_ID,
  localFallback.firestoreDatabaseId,
) || DEFAULT_FIRESTORE_DATABASE_ID;

const firebaseConfig = {
  apiKey: readEnvOrFallback(import.meta.env.VITE_FIREBASE_API_KEY, localFallback.apiKey),
  authDomain: readEnvOrFallback(import.meta.env.VITE_FIREBASE_AUTH_DOMAIN, localFallback.authDomain),
  projectId: readEnvOrFallback(import.meta.env.VITE_FIREBASE_PROJECT_ID, localFallback.projectId),
  storageBucket: readEnvOrFallback(
    import.meta.env.VITE_FIREBASE_STORAGE_BUCKET,
    localFallback.storageBucket,
  ),
  messagingSenderId: readEnvOrFallback(
    import.meta.env.VITE_FIREBASE_MESSAGING_SENDER_ID,
    localFallback.messagingSenderId,
  ),
  appId: readEnvOrFallback(import.meta.env.VITE_FIREBASE_APP_ID, localFallback.appId),
  firestoreDatabaseId: resolvedDatabaseId,
};

export const activeFirestoreDatabaseId = resolvedDatabaseId;

export const isFirebaseConfigured = Boolean(
  firebaseConfig.apiKey && firebaseConfig.projectId && firebaseConfig.appId,
);

const app = isFirebaseConfigured ? initializeApp(firebaseConfig) : null;

function createFirestoreDb() {
  if (!app) return null;
  const dbId =
    firebaseConfig.firestoreDatabaseId && firebaseConfig.firestoreDatabaseId !== '(default)'
      ? firebaseConfig.firestoreDatabaseId
      : undefined;
  try {
    return initializeFirestore(
      app,
      {
        localCache: persistentLocalCache({
          tabManager: persistentMultipleTabManager(),
        }),
      },
      dbId,
    );
  } catch {
    // Fallback if already initialized (e.g. hot reload) or IndexedDB is unavailable in private mode
    return dbId ? getFirestore(app, dbId) : getFirestore(app);
  }
}

export const db = createFirestoreDb() as ReturnType<typeof getFirestore>;
export const auth = app ? getAuth(app) : (null as unknown as ReturnType<typeof getAuth>);

const googleProvider = new GoogleAuthProvider();
googleProvider.setCustomParameters({ prompt: 'select_account' });

export enum OperationType {
  CREATE = 'create',
  UPDATE = 'update',
  DELETE = 'delete',
  LIST = 'list',
  GET = 'get',
  WRITE = 'write',
}

interface FirestoreErrorInfo {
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
  path: string | null,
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
  console.error('Firestore Error:', JSON.stringify(errInfo));
  throw new Error(JSON.stringify(errInfo));
}

const CONN_CHECK_SESSION_KEY = 'pm_fb_conn_checked_v1';

export async function testConnection(): Promise<void> {
  if (!isFirebaseConfigured || !db) return;
  try {
    if (typeof window !== 'undefined' && window.sessionStorage.getItem(CONN_CHECK_SESSION_KEY) === '1') {
      return;
    }
    await getDocFromServer(doc(db, 'test', 'connection'));
    if (typeof window !== 'undefined') {
      window.sessionStorage.setItem(CONN_CHECK_SESSION_KEY, '1');
    }
  } catch (error) {
    if (error instanceof Error && error.message.includes('the client is offline')) {
      console.error('Please check your Firebase configuration.');
    }
  }
}

export async function signInWithGoogle(): Promise<User> {
  if (!isFirebaseConfigured || !auth) {
    const err = new Error('Firebase is not configured.');
    (err as Error & { code?: string }).code = 'auth/invalid-api-key';
    throw err;
  }
  const result = await signInWithPopup(auth, googleProvider);
  return result.user;
}

export async function signOutUser(): Promise<void> {
  if (!isFirebaseConfigured || !auth) return;
  await firebaseSignOut(auth);
}

export function isUserAdminEmail(user: User | null): boolean {
  const email = (user?.email || '').trim().toLowerCase();
  return Boolean(
    user &&
      user.emailVerified &&
      ADMIN_EMAILS.some((adminEmail) => adminEmail.toLowerCase() === email),
  );
}

export async function checkIsAdmin(user: User | null): Promise<boolean> {
  if (!user || !user.emailVerified) return false;
  const email = (user.email || '').trim().toLowerCase();
  if (ADMIN_EMAILS.some((adminEmail) => adminEmail.toLowerCase() === email)) return true;
  if (isFirebaseConfigured && db) {
    try {
      const snap = await getDoc(doc(db, 'admins', user.uid));
      if (snap.exists()) return true;
    } catch {
      // continue to server-side admin verification fallback
    }
  }
  try {
    const idToken = await user.getIdToken();
    if (!idToken) return false;
    const res = await fetch('/api/admin/me', {
      method: 'GET',
      headers: { Authorization: `Bearer ${idToken}` },
      signal: AbortSignal.timeout(6000),
    });
    if (!res.ok) return false;
    const data = (await res.json().catch(() => null)) as { isAdmin?: boolean } | null;
    return Boolean(data?.isAdmin);
  } catch {
    return false;
  }
}
