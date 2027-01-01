import fs from 'fs';
import path from 'path';
import type { App, AppOptions, ServiceAccount } from 'firebase-admin/app';
import type { Auth } from 'firebase-admin/auth';
import type { Firestore } from 'firebase-admin/firestore';

const DEFAULT_FIRESTORE_DATABASE_ID = 'ai-studio-c3465440-5192-48d1-8068-a2c48142d709';

interface LocalAppletConfig {
  projectId?: unknown;
  firestoreDatabaseId?: unknown;
}

function readLocalAppletConfig(): LocalAppletConfig {
  try {
    const configPath = path.resolve(process.cwd(), 'firebase-applet-config.json');
    if (!fs.existsSync(configPath)) return {};
    const parsed = JSON.parse(fs.readFileSync(configPath, 'utf8')) as LocalAppletConfig;
    return parsed && typeof parsed === 'object' ? parsed : {};
  } catch {
    return {};
  }
}

function parseServiceAccountFromEnv(): ServiceAccount | null {
  const raw = (
    process.env.FIREBASE_SERVICE_ACCOUNT_JSON ||
    process.env.FIREBASE_SERVICE_ACCOUNT_KEY ||
    process.env.FIREBASE_SERVICE_ACCOUNT ||
    ''
  ).trim();
  if (!raw) return null;
  try {
    const jsonText = raw.startsWith('{') ? raw : Buffer.from(raw, 'base64').toString('utf8');
    const parsed = JSON.parse(jsonText) as ServiceAccount & { private_key?: string };
    if (!parsed || typeof parsed !== 'object') return null;
    if (typeof parsed.privateKey === 'string') {
      parsed.privateKey = parsed.privateKey.replace(/\\n/g, '\n');
    } else if (typeof parsed.private_key === 'string') {
      parsed.private_key = parsed.private_key.replace(/\\n/g, '\n');
    }
    return parsed;
  } catch (err) {
    console.error('[firebase-admin] Failed to parse service account JSON from env:', err);
    return null;
  }
}

const localConfig = readLocalAppletConfig();

export function getFirebaseAdminProjectId(): string | undefined {
  const fromEnv = (
    process.env.FIREBASE_PROJECT_ID ||
    process.env.VITE_FIREBASE_PROJECT_ID ||
    ''
  ).trim();
  if (fromEnv) return fromEnv;

  const serviceAccount = parseServiceAccountFromEnv();
  const saProjectId =
    serviceAccount && typeof (serviceAccount as { project_id?: unknown }).project_id === 'string'
      ? String((serviceAccount as { project_id?: string }).project_id).trim()
      : serviceAccount?.projectId?.trim() || '';
  if (saProjectId) return saProjectId;

  return typeof localConfig.projectId === 'string' && localConfig.projectId.trim()
    ? localConfig.projectId.trim()
    : undefined;
}

export function getFirebaseAdminDatabaseId(): string {
  const fromEnv = (
    process.env.FIREBASE_DATABASE_ID ||
    process.env.VITE_FIREBASE_DATABASE_ID ||
    ''
  ).trim();
  if (fromEnv) return fromEnv;

  if (typeof localConfig.firestoreDatabaseId === 'string' && localConfig.firestoreDatabaseId.trim()) {
    return localConfig.firestoreDatabaseId.trim();
  }

  return DEFAULT_FIRESTORE_DATABASE_ID;
}

export function hasExplicitFirebaseAdminCredentials(): boolean {
  return Boolean(
    (process.env.FIREBASE_SERVICE_ACCOUNT_JSON || '').trim() ||
      (process.env.FIREBASE_SERVICE_ACCOUNT_KEY || '').trim() ||
      (process.env.FIREBASE_SERVICE_ACCOUNT || '').trim() ||
      (process.env.GOOGLE_APPLICATION_CREDENTIALS || '').trim(),
  );
}

export const firebaseProjectId = getFirebaseAdminProjectId();
export const firebaseDatabaseId = getFirebaseAdminDatabaseId();
export const hasExplicitAdminCredentials = hasExplicitFirebaseAdminCredentials();

let cachedAdminApp: App | null = null;
let cachedAdminDb: Firestore | null = null;
let cachedAdminAuth: Auth | null = null;
let initFailed = false;

/**
 * Lazily imports and initializes `firebase-admin/app` so serverless API routes
 * (`/api/admin`, `/api/telegram-webhook`) never crash at cold-start when the
 * Admin SDK or service-account credentials are unavailable.
 */
export async function getAdminApp(): Promise<App | null> {
  if (cachedAdminApp) return cachedAdminApp;
  if (initFailed) return null;

  try {
    const adminAppMod = await import('firebase-admin/app');
    if (adminAppMod.getApps().length > 0) {
      cachedAdminApp = adminAppMod.getApp();
      return cachedAdminApp;
    }

    const projectId = getFirebaseAdminProjectId();
    const serviceAccount = parseServiceAccountFromEnv();
    const options: AppOptions = {};
    if (projectId) options.projectId = projectId;
    if (serviceAccount) {
      options.credential = adminAppMod.cert(serviceAccount);
    }

    cachedAdminApp = Object.keys(options).length > 0
      ? adminAppMod.initializeApp(options)
      : adminAppMod.initializeApp();
    return cachedAdminApp;
  } catch (err) {
    initFailed = true;
    console.error('[firebase-admin] Lazy app initialization failed:', err);
    return null;
  }
}

export async function getAdminAuth(): Promise<Auth | null> {
  if (cachedAdminAuth) return cachedAdminAuth;
  const app = await getAdminApp();
  if (!app) return null;
  try {
    const { getAuth } = await import('firebase-admin/auth');
    cachedAdminAuth = getAuth(app);
    return cachedAdminAuth;
  } catch (err) {
    console.error('[firebase-admin] Lazy getAuth failed:', err);
    return null;
  }
}

export async function getAdminDb(): Promise<Firestore | null> {
  if (cachedAdminDb) return cachedAdminDb;
  if (!hasExplicitFirebaseAdminCredentials()) {
    return null;
  }
  const app = await getAdminApp();
  if (!app) return null;
  try {
    const { getFirestore } = await import('firebase-admin/firestore');
    const dbId = getFirebaseAdminDatabaseId();
    cachedAdminDb = dbId && dbId !== '(default)' ? getFirestore(app, dbId) : getFirestore(app);
    return cachedAdminDb;
  } catch (err) {
    console.error('[firebase-admin] Lazy getFirestore failed:', err);
    return null;
  }
}
