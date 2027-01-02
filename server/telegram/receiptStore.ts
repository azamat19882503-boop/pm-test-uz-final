import {
  getFirebaseDatabaseId,
  getFirebaseProjectId,
} from '../firebaseToken.js';
import type { SubPlan } from '../shared.js';

export const PAYMENT_RECEIPTS_COLLECTION = 'paymentReceipts';

export type PaymentReceiptStatus = 'pending' | 'approved' | 'rejected';

export interface PaymentReceiptWriteInput {
  id?: string;
  userId: string;
  telegramId: string;
  siteUserId?: string;
  fullName: string;
  username?: string;
  contact?: string;
  tariff: SubPlan;
  days: number;
  amount: number;
  status: PaymentReceiptStatus;
  fileId?: string;
  receiptNote?: string;
  source: 'telegram' | 'web';
  hasInlineImage?: boolean;
  receiptImage?: string;
  expiresAt?: number | null;
  reviewedBy?: string;
  createdAtMs?: number;
  updatedAtMs?: number;
}

export interface ReceiptWriteResult {
  ok: boolean;
  id?: string;
  databaseId: string;
  skipped?: boolean;
  error?: string;
  code?: string;
}

export interface ReceiptStatusUpdateResult {
  ok: boolean;
  updatedCount: number;
  skipped?: boolean;
  databaseId: string;
  code?: string;
  error?: string;
}

export interface LastReceiptWriteDiagnostic {
  ok: boolean;
  skipped?: boolean;
  at: number;
  docId: string;
  databaseId: string;
  status: PaymentReceiptStatus;
  code?: string;
  error?: string;
}

let lastReceiptWriteDiagnostic: LastReceiptWriteDiagnostic | null = null;

export function getLastReceiptWriteDiagnostic(): LastReceiptWriteDiagnostic | null {
  return lastReceiptWriteDiagnostic;
}

function recordWriteDiagnostic(entry: LastReceiptWriteDiagnostic): void {
  lastReceiptWriteDiagnostic = entry;
}

export function sanitizeReceiptDocId(raw: string): string {
  const cleaned = String(raw || '')
    .trim()
    .replace(/[^a-zA-Z0-9_-]/g, '_')
    .slice(0, 120);
  return cleaned || `rcpt_${Date.now()}`;
}

export function buildTelegramReceiptFileUrl(fileId: string): string {
  const clean = String(fileId || '').trim();
  if (!/^[A-Za-z0-9_-]{10,200}$/.test(clean)) return '';
  return `/api/telegram/file?file_id=${encodeURIComponent(clean)}`;
}

function getErrCode(err: unknown): string {
  if (err && typeof err === 'object' && 'code' in err) {
    return String((err as { code?: unknown }).code ?? '');
  }
  return '';
}

function getErrMessage(err: unknown): string {
  return err instanceof Error ? err.message : String(err);
}

function hasExplicitAdminCredentialsEnv(): boolean {
  return Boolean(
    (process.env.FIREBASE_SERVICE_ACCOUNT_JSON || '').trim() ||
      (process.env.FIREBASE_SERVICE_ACCOUNT_KEY || '').trim() ||
      (process.env.FIREBASE_SERVICE_ACCOUNT || '').trim() ||
      (process.env.GOOGLE_APPLICATION_CREDENTIALS || '').trim(),
  );
}

async function loadLazyFirestore(): Promise<{
  db: import('firebase-admin/firestore').Firestore;
  Timestamp: typeof import('firebase-admin/firestore').Timestamp;
  databaseId: string;
} | null> {
  if (!hasExplicitAdminCredentialsEnv()) {
    return null;
  }
  try {
    const [{ getAdminDb, getFirebaseAdminDatabaseId }, firestoreMod] = await Promise.all([
      import('../../src/lib/firebase-admin.js'),
      import('firebase-admin/firestore'),
    ]);
    const db = await getAdminDb();
    if (!db) return null;
    return {
      db,
      Timestamp: firestoreMod.Timestamp,
      databaseId: getFirebaseAdminDatabaseId(),
    };
  } catch (err) {
    console.error('[paymentReceipts] Could not load firebase-admin/firestore:', {
      projectId: getFirebaseProjectId() || '(unset)',
      databaseId: getFirebaseDatabaseId(),
      message: getErrMessage(err),
    });
    return null;
  }
}

let loggedMissingCredsOnce = false;

/**
 * Persists a payment receipt metadata document into the configured named Firestore
 * database (`paymentReceipts`). Uses lazy dynamic imports so serverless routes
 * never fail on cold-start when Admin SDK credentials are not configured.
 */
export async function savePaymentReceiptToFirestore(
  input: PaymentReceiptWriteInput,
): Promise<ReceiptWriteResult> {
  const docId = sanitizeReceiptDocId(input.id || input.userId || input.telegramId);
  const databaseId = getFirebaseDatabaseId();
  const fsCtx = await loadLazyFirestore();
  if (!fsCtx) {
    if (!loggedMissingCredsOnce) {
      loggedMissingCredsOnce = true;
      console.warn(
        '[paymentReceipts] Skipping server-side Firestore write: FIREBASE_SERVICE_ACCOUNT_JSON / GOOGLE_APPLICATION_CREDENTIALS is not configured.',
      );
    }
    const diag: LastReceiptWriteDiagnostic = {
      ok: false,
      skipped: true,
      at: Date.now(),
      docId,
      databaseId,
      status: input.status,
      code: 'missing-admin-credentials',
      error: 'Server Admin SDK credentials are not configured.',
    };
    recordWriteDiagnostic(diag);
    return {
      ok: false,
      skipped: true,
      id: docId,
      databaseId,
      code: diag.code,
      error: diag.error,
    };
  }

  const nowMs =
    typeof input.updatedAtMs === 'number' && Number.isFinite(input.updatedAtMs)
      ? input.updatedAtMs
      : Date.now();
  const createdMs =
    typeof input.createdAtMs === 'number' && Number.isFinite(input.createdAtMs)
      ? input.createdAtMs
      : nowMs;
  const safeFileId = String(input.fileId || '').trim().slice(0, 200);
  const receiptUrl = buildTelegramReceiptFileUrl(safeFileId);
  const safeDays = Math.max(0, Math.min(3650, Math.floor(Number(input.days) || 0)));
  const safeAmount = Math.max(0, Math.min(100_000_000, Math.floor(Number(input.amount) || 0)));

  const rawInlineImg = typeof input.receiptImage === 'string' ? input.receiptImage.trim() : '';
  const safeReceiptImage =
    rawInlineImg.length > 32 &&
    rawInlineImg.length <= 215_000 &&
    /^data:image\/(jpeg|png|webp);base64,[A-Za-z0-9+/=]+$/.test(rawInlineImg)
      ? rawInlineImg
      : '';

  const payload: Record<string, unknown> = {
    id: docId,
    userId: String(input.userId || input.telegramId).trim().slice(0, 128),
    telegramId: String(input.telegramId || '').trim().slice(0, 64),
    siteUserId: String(input.siteUserId || '').trim().slice(0, 128),
    fullName: String(input.fullName || 'Foydalanuvchi').trim().slice(0, 100),
    username: String(input.username || '').trim().replace(/^@+/, '').slice(0, 60),
    contact: String(input.contact || '').trim().slice(0, 80),
    tariff: input.tariff,
    plan: input.tariff,
    days: safeDays,
    amount: safeAmount,
    amountUzs: safeAmount,
    status: input.status,
    fileId: safeFileId,
    receiptUrl,
    receiptNote: String(input.receiptNote || '').trim().slice(0, 320),
    source: input.source,
    hasInlineImage: Boolean(input.hasInlineImage || safeReceiptImage),
    expiresAt:
      typeof input.expiresAt === 'number' && Number.isFinite(input.expiresAt)
        ? Math.floor(input.expiresAt)
        : null,
    createdAt: fsCtx.Timestamp.fromMillis(createdMs),
    updatedAt: fsCtx.Timestamp.fromMillis(nowMs),
  };

  if (safeReceiptImage) {
    payload.receiptImage = safeReceiptImage;
  }

  if (input.reviewedBy) {
    payload.reviewedBy = String(input.reviewedBy).trim().slice(0, 120);
    payload.reviewedAt = fsCtx.Timestamp.fromMillis(nowMs);
  } else if (input.status === 'pending') {
    payload.reviewedBy = '';
    payload.reviewedAt = null;
  }

  try {
    await fsCtx.db
      .collection(PAYMENT_RECEIPTS_COLLECTION)
      .doc(docId)
      .set(payload, { merge: true });
    recordWriteDiagnostic({
      ok: true,
      at: Date.now(),
      docId,
      databaseId: fsCtx.databaseId,
      status: input.status,
    });
    return { ok: true, id: docId, databaseId: fsCtx.databaseId };
  } catch (err) {
    const code = getErrCode(err);
    const message = getErrMessage(err);
    console.error('[paymentReceipts] Failed to save receipt to Firestore:', {
      projectId: getFirebaseProjectId() || '(unset)',
      databaseId: fsCtx.databaseId,
      docId,
      telegramId: input.telegramId,
      source: input.source,
      code,
      message,
    });
    recordWriteDiagnostic({
      ok: false,
      at: Date.now(),
      docId,
      databaseId: fsCtx.databaseId,
      status: input.status,
      code,
      error: message.slice(0, 240),
    });
    return { ok: false, id: docId, databaseId: fsCtx.databaseId, code, error: message };
  }
}

/**
 * Updates status metadata on an existing payment receipt doc in Firestore.
 * Queries by both docId and `telegramId` fallback so records created under either
 * siteUserId or telegramId stay synchronized.
 */
export async function updatePaymentReceiptStatusInFirestore(opts: {
  docIds: string[];
  telegramId?: string;
  status: PaymentReceiptStatus;
  tariff?: SubPlan;
  days?: number;
  amount?: number;
  expiresAt?: number | null;
  reviewedBy?: string;
}): Promise<ReceiptStatusUpdateResult> {
  const databaseId = getFirebaseDatabaseId();
  const fsCtx = await loadLazyFirestore();
  if (!fsCtx) {
    return {
      ok: false,
      updatedCount: 0,
      skipped: true,
      databaseId,
      code: 'missing-admin-credentials',
      error: 'Server Admin SDK credentials are not configured.',
    };
  }

  const nowTs = fsCtx.Timestamp.fromMillis(Date.now());
  const patch: Record<string, unknown> = {
    status: opts.status,
    updatedAt: nowTs,
    reviewedBy: String(opts.reviewedBy || 'admin_panel').trim().slice(0, 120),
    reviewedAt: nowTs,
  };
  if (opts.tariff) {
    patch.tariff = opts.tariff;
    patch.plan = opts.tariff;
  }
  if (typeof opts.days === 'number' && Number.isFinite(opts.days)) {
    patch.days = Math.max(0, Math.min(3650, Math.floor(opts.days)));
  }
  if (typeof opts.amount === 'number' && Number.isFinite(opts.amount)) {
    const amt = Math.max(0, Math.min(100_000_000, Math.floor(opts.amount)));
    patch.amount = amt;
    patch.amountUzs = amt;
  }
  if (opts.expiresAt !== undefined) {
    patch.expiresAt =
      typeof opts.expiresAt === 'number' && Number.isFinite(opts.expiresAt)
        ? Math.floor(opts.expiresAt)
        : null;
  }

  const targetIds = new Set<string>(
    opts.docIds.map((id) => String(id || '').trim()).filter(Boolean).map(sanitizeReceiptDocId),
  );
  if (opts.telegramId && /^\d{5,20}$/.test(opts.telegramId.trim())) {
    targetIds.add(sanitizeReceiptDocId(opts.telegramId.trim()));
  }

  try {
    const col = fsCtx.db.collection(PAYMENT_RECEIPTS_COLLECTION);
    if (opts.telegramId && /^\d{5,20}$/.test(opts.telegramId.trim())) {
      const snap = await col
        .where('telegramId', '==', opts.telegramId.trim())
        .limit(10)
        .get();
      for (const docSnap of snap.docs) {
        targetIds.add(docSnap.id);
      }
    }
    const existingChecks = await Promise.all(
      Array.from(targetIds).map(async (id) => {
        const ref = col.doc(id);
        const snap = await ref.get();
        return snap.exists ? ref : null;
      }),
    );
    const existingRefs = existingChecks.filter((ref): ref is NonNullable<typeof ref> => ref !== null);
    await Promise.all(existingRefs.map((ref) => ref.update(patch)));
    if (existingRefs.length > 0) {
      recordWriteDiagnostic({
        ok: true,
        at: Date.now(),
        docId: existingRefs[0].id,
        databaseId: fsCtx.databaseId,
        status: opts.status,
      });
    }
    return {
      ok: true,
      updatedCount: existingRefs.length,
      databaseId: fsCtx.databaseId,
    };
  } catch (err) {
    const code = getErrCode(err);
    const message = getErrMessage(err);
    console.error('[paymentReceipts] Failed to update receipt status in Firestore:', {
      projectId: getFirebaseProjectId() || '(unset)',
      databaseId: fsCtx.databaseId,
      telegramId: opts.telegramId || '',
      status: opts.status,
      code,
      message,
    });
    recordWriteDiagnostic({
      ok: false,
      at: Date.now(),
      docId: Array.from(targetIds)[0] || opts.telegramId || 'unknown',
      databaseId: fsCtx.databaseId,
      status: opts.status,
      code,
      error: message.slice(0, 240),
    });
    return {
      ok: false,
      updatedCount: 0,
      databaseId: fsCtx.databaseId,
      code,
      error: message,
    };
  }
}
