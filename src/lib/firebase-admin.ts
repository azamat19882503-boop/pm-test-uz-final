import fs from 'fs';
import path from 'path';
import {
  cert,
  getApp,
  getApps,
  initializeApp,
  type App,
  type AppOptions,
  type ServiceAccount,
} from 'firebase-admin/app';
import { getAuth } from 'firebase-admin/auth';
import { getFirestore, type Firestore } from 'firebase-admin/firestore';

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
const serviceAccount = parseServiceAccountFromEnv();

function resolveFirebaseProjectId(): string | undefined {
  const fromEnv = (
    process.env.FIREBASE_PROJECT_ID ||
    process.env.VITE_FIREBASE_PROJECT_ID ||
    ''
  ).trim();
  if (fromEnv) return fromEnv;

  const saProjectId =
    serviceAccount && typeof (serviceAccount as { project_id?: unknown }).project_id === 'string'
      ? String((serviceAccount as { project_id?: string }).project_id).trim()
      : serviceAccount?.projectId?.trim() || '';
  if (saProjectId) return saProjectId;

  return typeof localConfig.projectId === 'string' && localConfig.projectId.trim()
    ? localConfig.projectId.trim()
    : undefined;
}

function resolveFirebaseDatabaseId(): string {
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

export const firebaseProjectId = resolveFirebaseProjectId();
export const firebaseDatabaseId = resolveFirebaseDatabaseId();
export const hasExplicitAdminCredentials = Boolean(
  serviceAccount || (process.env.GOOGLE_APPLICATION_CREDENTIALS || '').trim(),
);

function initAdminApp(): App {
  if (getApps().length > 0) return getApp();
  const options: AppOptions = {};
  if (firebaseProjectId) options.projectId = firebaseProjectId;
  if (serviceAccount) options.credential = cert(serviceAccount);
  return Object.keys(options).length > 0 ? initializeApp(options) : initializeApp();
}

export const adminApp: App = initAdminApp();
export const adminAuth = getAuth(adminApp);

function initAdminFirestore(): Firestore {
  return firebaseDatabaseId && firebaseDatabaseId !== '(default)'
    ? getFirestore(adminApp, firebaseDatabaseId)
    : getFirestore(adminApp);
}

export const adminDb: Firestore = initAdminFirestore();
