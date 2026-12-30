import {
  collection,
  deleteDoc,
  doc,
  getDocs,
  limit,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
} from 'firebase/firestore';
import type { QuestionReport, ReportReason, ReportStatus, Subject } from '../../types.ts';
import {
  CACHE_ADMIN_UIDS_KEY,
  CACHE_REPORTS_KEY,
  CACHE_TTL_15_MIN,
  CACHE_TTL_30_MIN,
  invalidateTtlCache,
  readTtlCache,
  writeTtlCache,
} from './cache.ts';
import {
  db,
  handleFirestoreError,
  isFirebaseConfigured,
  OperationType,
} from './core.ts';

export async function createQuestionReportInDb(params: {
  id?: string;
  questionId: string;
  questionPrompt: string;
  subject: Subject;
  reason: ReportReason;
  note: string;
  reporterUid: string;
  reporterName: string;
}): Promise<void> {
  const reportId = (params.id || `rep_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`)
    .replace(/[^a-zA-Z0-9_-]/g, '')
    .slice(0, 64);
  const path = `questionReports/${reportId}`;
  try {
    await setDoc(doc(db, 'questionReports', reportId), {
      id: reportId,
      questionId: params.questionId.replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 64) || 'unknown_q',
      questionPrompt: params.questionPrompt.trim().slice(0, 600),
      subject: params.subject,
      reason: params.reason,
      note: params.note.trim().slice(0, 400),
      reporterUid: params.reporterUid,
      reporterName: (params.reporterName || "O'quvchi").trim().slice(0, 80),
      status: 'open',
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    invalidateTtlCache(CACHE_REPORTS_KEY);
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function fetchQuestionReportsForAdmin(opts?: {
  forceRefresh?: boolean;
}): Promise<QuestionReport[]> {
  if (!isFirebaseConfigured || !db) return [];
  if (!opts?.forceRefresh) {
    const cached = readTtlCache<QuestionReport[]>(CACHE_REPORTS_KEY, CACHE_TTL_15_MIN);
    if (cached) return cached;
  }
  try {
    const q = query(
      collection(db, 'questionReports'),
      orderBy('createdAt', 'desc'),
      limit(150),
    );
    const snap = await getDocs(q);
    const items = snap.docs.map((d) => d.data() as QuestionReport);
    writeTtlCache(CACHE_REPORTS_KEY, items);
    return items;
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, 'questionReports');
  }
}

export async function updateQuestionReportStatusInDb(
  reportId: string,
  status: ReportStatus,
): Promise<void> {
  const path = `questionReports/${reportId}`;
  try {
    await updateDoc(doc(db, 'questionReports', reportId), {
      status,
      updatedAt: serverTimestamp(),
    });
    invalidateTtlCache(CACHE_REPORTS_KEY);
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function deleteQuestionReportInDb(reportId: string): Promise<void> {
  const path = `questionReports/${reportId}`;
  try {
    await deleteDoc(doc(db, 'questionReports', reportId));
    invalidateTtlCache(CACHE_REPORTS_KEY);
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function fetchAdminUids(opts?: { forceRefresh?: boolean }): Promise<string[]> {
  if (!isFirebaseConfigured || !db) return [];
  if (!opts?.forceRefresh) {
    const cached = readTtlCache<string[]>(CACHE_ADMIN_UIDS_KEY, CACHE_TTL_30_MIN);
    if (cached) return cached;
  }
  try {
    const q = query(collection(db, 'admins'), limit(50));
    const snap = await getDocs(q);
    const ids = snap.docs.map((d) => d.id);
    writeTtlCache(CACHE_ADMIN_UIDS_KEY, ids);
    return ids;
  } catch (error) {
    console.warn('Could not fetch admin UIDs:', error);
    return [];
  }
}

export async function grantAdminRoleInDb(uid: string, email: string, grantedBy: string): Promise<void> {
  const safeUid = uid.trim();
  const safeEmail = email.trim().toLowerCase().slice(0, 160);
  const safeGrantedBy = (grantedBy.trim() || 'admin').slice(0, 160);
  const path = `admins/${safeUid}`;
  try {
    await setDoc(doc(db, 'admins', safeUid), {
      uid: safeUid,
      email: safeEmail,
      grantedBy: safeGrantedBy,
      createdAt: serverTimestamp(),
    });
    invalidateTtlCache(CACHE_ADMIN_UIDS_KEY);
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function revokeAdminRoleInDb(uid: string): Promise<void> {
  const safeUid = uid.trim();
  const path = `admins/${safeUid}`;
  try {
    await deleteDoc(doc(db, 'admins', safeUid));
    invalidateTtlCache(CACHE_ADMIN_UIDS_KEY);
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}
