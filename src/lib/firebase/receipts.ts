import {
  collection,
  doc,
  getDocs,
  limit,
  orderBy,
  query,
  serverTimestamp,
  Timestamp,
  updateDoc,
} from 'firebase/firestore';
import {
  activeFirestoreDatabaseId,
  auth,
  db,
  isFirebaseConfigured,
} from './core.ts';

export const PAYMENT_RECEIPTS_COLLECTION = 'paymentReceipts';

export interface FirestorePaymentReceipt {
  id: string;
  userId: string;
  telegramId: string;
  siteUserId?: string;
  fullName: string;
  username: string;
  contact?: string;
  tariff: '1d' | '30d' | '90d' | '180d' | '365d' | 'unlimited';
  plan: '1d' | '30d' | '90d' | '180d' | '365d' | 'unlimited';
  days: number;
  amount: number;
  amountUzs: number;
  status: 'pending' | 'approved' | 'rejected';
  fileId: string;
  receiptUrl: string;
  receiptNote: string;
  source: 'telegram' | 'web';
  hasInlineImage?: boolean;
  receiptImage?: string;
  expiresAt: number | null;
  reviewedBy?: string;
  createdAtMs: number;
  updatedAtMs: number;
}

export interface FetchPaymentReceiptsResult {
  receipts: FirestorePaymentReceipt[];
  databaseId: string;
  configured: boolean;
  error?: string;
  errorCode?: string;
}

function toMillis(val: unknown): number {
  if (val instanceof Timestamp) return val.toMillis();
  if (typeof val === 'number' && Number.isFinite(val)) return val;
  if (val && typeof val === 'object' && 'toMillis' in val && typeof (val as { toMillis?: unknown }).toMillis === 'function') {
    try {
      return Number((val as { toMillis: () => number }).toMillis()) || 0;
    } catch {
      return 0;
    }
  }
  if (typeof val === 'string') {
    const parsed = Date.parse(val);
    return Number.isFinite(parsed) ? parsed : 0;
  }
  return 0;
}

const VALID_PLANS = new Set(['1d', '30d', '90d', '180d', '365d', 'unlimited']);

export async function fetchPaymentReceiptsForAdmin(): Promise<FetchPaymentReceiptsResult> {
  if (!isFirebaseConfigured || !db) {
    return {
      receipts: [],
      databaseId: activeFirestoreDatabaseId,
      configured: false,
      error: 'Firebase mijoz sozlamalari (VITE_FIREBASE_*) kiritilmagan.',
      errorCode: 'firebase/not-configured',
    };
  }

  if (!auth?.currentUser) {
    return {
      receipts: [],
      databaseId: activeFirestoreDatabaseId,
      configured: true,
      error: 'Firestore cheklarini ko‘rish uchun administrator sifatida Google orqali kiring.',
      errorCode: 'auth/unauthenticated',
    };
  }

  const mapReceiptDoc = (docSnap: { id: string; data: () => unknown }): FirestorePaymentReceipt => {
    const d = (docSnap.data() || {}) as Record<string, unknown>;
    const rawPlan = String(d.tariff || d.plan || '30d');
    const plan = (VALID_PLANS.has(rawPlan) ? rawPlan : '30d') as FirestorePaymentReceipt['plan'];
    const rawStatus = String(d.status || 'pending');
    const status: FirestorePaymentReceipt['status'] =
      rawStatus === 'approved' || rawStatus === 'rejected' ? rawStatus : 'pending';
    const amount = Number(d.amount ?? d.amountUzs ?? 0) || 0;
    const createdAtMs = toMillis(d.createdAt) || Date.now();
    const updatedAtMs = toMillis(d.updatedAt) || createdAtMs;
    const fileId = typeof d.fileId === 'string' ? d.fileId.trim() : '';
    const receiptUrl =
      typeof d.receiptUrl === 'string' && d.receiptUrl.trim()
        ? d.receiptUrl.trim()
        : fileId
          ? `/api/telegram/file?file_id=${encodeURIComponent(fileId)}`
          : '';

    return {
      id: docSnap.id,
      userId: typeof d.userId === 'string' && d.userId.trim() ? d.userId.trim() : docSnap.id,
      telegramId: typeof d.telegramId === 'string' ? d.telegramId.trim() : '',
      siteUserId: typeof d.siteUserId === 'string' && d.siteUserId.trim() ? d.siteUserId.trim() : undefined,
      fullName: typeof d.fullName === 'string' && d.fullName.trim() ? d.fullName.trim() : 'Foydalanuvchi',
      username: typeof d.username === 'string' ? d.username.trim().replace(/^@+/, '') : '',
      contact: typeof d.contact === 'string' && d.contact.trim() ? d.contact.trim() : undefined,
      tariff: plan,
      plan,
      days: Number(d.days) || 30,
      amount,
      amountUzs: amount,
      status,
      fileId,
      receiptUrl,
      receiptNote: typeof d.receiptNote === 'string' ? d.receiptNote.trim() : '',
      source: d.source === 'web' ? 'web' : 'telegram',
      hasInlineImage: Boolean(d.hasInlineImage || (typeof d.receiptImage === 'string' && d.receiptImage.length > 32) || (typeof d.receiptImageDataUrl === 'string' && d.receiptImageDataUrl.length > 32)),
      receiptImage:
        typeof d.receiptImage === 'string' && d.receiptImage.trim()
          ? d.receiptImage.trim()
          : typeof d.receiptImageDataUrl === 'string' && d.receiptImageDataUrl.trim()
            ? d.receiptImageDataUrl.trim()
            : undefined,
      expiresAt: typeof d.expiresAt === 'number' && Number.isFinite(d.expiresAt) ? d.expiresAt : null,
      reviewedBy: typeof d.reviewedBy === 'string' ? d.reviewedBy : undefined,
      createdAtMs,
      updatedAtMs,
    };
  };

  try {
    const colRef = collection(db, PAYMENT_RECEIPTS_COLLECTION);
    let snap;
    try {
      snap = await getDocs(query(colRef, orderBy('updatedAt', 'desc'), limit(200)));
    } catch (orderedErr) {
      const orderedCode =
        orderedErr && typeof orderedErr === 'object' && 'code' in orderedErr
          ? String((orderedErr as { code?: unknown }).code || '')
          : '';
      if (orderedCode === 'permission-denied' || orderedCode === 'unauthenticated') {
        throw orderedErr;
      }
      console.warn('[paymentReceipts] Falling back to unordered query:', {
        databaseId: activeFirestoreDatabaseId,
        code: orderedCode,
      });
      snap = await getDocs(query(colRef, limit(200)));
    }
    const receipts = snap.docs
      .map(mapReceiptDoc)
      .sort((a, b) => (b.updatedAtMs || b.createdAtMs) - (a.updatedAtMs || a.createdAtMs));

    return {
      receipts,
      databaseId: activeFirestoreDatabaseId,
      configured: true,
    };
  } catch (err) {
    const code =
      err && typeof err === 'object' && 'code' in err
        ? String((err as { code?: unknown }).code || '')
        : '';
    const message = err instanceof Error ? err.message : String(err);
    if (code === 'permission-denied') {
      console.warn('[paymentReceipts] Missing Firestore rules for paymentReceipts on DB:', activeFirestoreDatabaseId);
    } else {
      console.error('[paymentReceipts] Client Firestore query failed:', {
        databaseId: activeFirestoreDatabaseId,
        code,
        message,
      });
    }
    return {
      receipts: [],
      databaseId: activeFirestoreDatabaseId,
      configured: true,
      error: message,
      errorCode: code || 'unknown',
    };
  }
}

export async function updatePaymentReceiptStatusInClientDb(
  docId: string,
  status: 'approved' | 'rejected',
  opts?: {
    tariff?: FirestorePaymentReceipt['tariff'];
    days?: number;
    amount?: number;
    expiresAt?: number | null;
    reviewedBy?: string;
  },
): Promise<void> {
  if (!isFirebaseConfigured || !db || !docId.trim()) return;
  const patch: Record<string, unknown> = {
    status,
    updatedAt: serverTimestamp(),
    reviewedAt: serverTimestamp(),
    reviewedBy: (opts?.reviewedBy || 'admin_panel').slice(0, 120),
  };
  if (opts?.tariff) {
    patch.tariff = opts.tariff;
    patch.plan = opts.tariff;
  }
  if (typeof opts?.days === 'number' && Number.isFinite(opts.days)) {
    patch.days = Math.max(0, Math.min(3650, Math.floor(opts.days)));
  }
  if (typeof opts?.amount === 'number' && Number.isFinite(opts.amount)) {
    const amt = Math.max(0, Math.min(100_000_000, Math.floor(opts.amount)));
    patch.amount = amt;
    patch.amountUzs = amt;
  }
  if (opts?.expiresAt !== undefined) {
    patch.expiresAt = typeof opts.expiresAt === 'number' && Number.isFinite(opts.expiresAt)
      ? Math.floor(opts.expiresAt)
      : null;
  }
  try {
    await updateDoc(doc(db, PAYMENT_RECEIPTS_COLLECTION, docId.trim()), patch);
  } catch (err) {
    console.error('[paymentReceipts] Client status update failed:', {
      databaseId: activeFirestoreDatabaseId,
      docId: docId.trim(),
      status,
      message: err instanceof Error ? err.message : String(err),
    });
    throw err;
  }
}
