import { useEffect, useState } from 'react';
import type {
  AttemptTimingRecord,
  ErrorBankItem,
  OfflineReportPayload,
  OfflineSessionPayload,
  Question,
} from '../types.ts';
import { classifyQuestionSkill, getQuestionIrtLevel, updateIrtTheta } from './skillTree.ts';

const STORE_PREFIX = 'pm_ustoz_eco_v2_';
const DAY_MS = 24 * 60 * 60 * 1000;
const MAX_PENDING_SESSIONS = 100;
const MAX_PENDING_REPORTS = 60;

// Lightweight zero-dependency IndexedDB mirror so queued offline test results
// and XP survive localStorage quota limits or sudden browser refreshes.
const IDB_NAME = 'pm_ustoz_offline_v1';
const IDB_STORE = 'eco_queue';
const IDB_VERSION = 1;

interface IndexedDbQueueRecord {
  uid: string;
  pendingSessions: OfflineSessionPayload[];
  pendingReports: OfflineReportPayload[];
  updatedAt: number;
}

export interface EcosystemLocalState {
  theta: number;
  timings: AttemptTimingRecord[];
  errorBank: ErrorBankItem[];
  pendingSessions: OfflineSessionPayload[];
  pendingReports: OfflineReportPayload[];
}

const DEFAULT_STATE: EcosystemLocalState = {
  theta: 0.0,
  timings: [],
  errorBank: [],
  pendingSessions: [],
  pendingReports: [],
};

function getKey(uid: string | null | undefined): string {
  return `${STORE_PREFIX}${uid || 'guest'}`;
}

export function dedupeQueueById<T extends { id: string }>(items: T[]): T[] {
  const seen = new Set<string>();
  const out: T[] = [];
  for (const item of items) {
    if (!item || !item.id || seen.has(item.id)) continue;
    seen.add(item.id);
    out.push(item);
  }
  return out;
}

function openOfflineDb(): Promise<IDBDatabase | null> {
  if (typeof window === 'undefined' || !('indexedDB' in window)) {
    return Promise.resolve(null);
  }
  return new Promise((resolve) => {
    try {
      const req = window.indexedDB.open(IDB_NAME, IDB_VERSION);
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains(IDB_STORE)) {
          db.createObjectStore(IDB_STORE, { keyPath: 'uid' });
        }
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => resolve(null);
      req.onblocked = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
}

function mirrorPendingToIndexedDB(
  uid: string,
  pendingSessions: OfflineSessionPayload[],
  pendingReports: OfflineReportPayload[],
): void {
  void openOfflineDb().then((db) => {
    if (!db) return;
    try {
      const tx = db.transaction(IDB_STORE, 'readwrite');
      const store = tx.objectStore(IDB_STORE);
      const record: IndexedDbQueueRecord = {
        uid,
        pendingSessions: pendingSessions.slice(-MAX_PENDING_SESSIONS),
        pendingReports: pendingReports.slice(-MAX_PENDING_REPORTS),
        updatedAt: Date.now(),
      };
      store.put(record);
    } catch {
      // Ignore IndexedDB quota/privacy mode failures safely
    }
  });
}

export async function hydratePendingFromIndexedDB(
  uid: string | null | undefined,
): Promise<{
  pendingSessions: OfflineSessionPayload[];
  pendingReports: OfflineReportPayload[];
} | null> {
  const safeUid = uid || 'guest';
  const db = await openOfflineDb();
  if (!db) return null;
  return new Promise((resolve) => {
    try {
      const tx = db.transaction(IDB_STORE, 'readonly');
      const req = tx.objectStore(IDB_STORE).get(safeUid);
      req.onsuccess = () => {
        const record = req.result as IndexedDbQueueRecord | undefined;
        if (!record) {
          resolve(null);
          return;
        }
        resolve({
          pendingSessions: Array.isArray(record.pendingSessions)
            ? dedupeQueueById(record.pendingSessions)
            : [],
          pendingReports: Array.isArray(record.pendingReports)
            ? dedupeQueueById(record.pendingReports)
            : [],
        });
      };
      req.onerror = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
}

export function loadEcoState(uid: string | null | undefined): EcosystemLocalState {
  try {
    const raw = window.localStorage.getItem(getKey(uid));
    if (!raw) return { ...DEFAULT_STATE };
    const parsed = JSON.parse(raw);
    return {
      theta: typeof parsed.theta === 'number' && Number.isFinite(parsed.theta) ? parsed.theta : 0,
      timings: Array.isArray(parsed.timings) ? parsed.timings.slice(-500) : [],
      errorBank: Array.isArray(parsed.errorBank) ? parsed.errorBank.slice(-200) : [],
      pendingSessions: Array.isArray(parsed.pendingSessions)
        ? dedupeQueueById(parsed.pendingSessions)
        : [],
      pendingReports: Array.isArray(parsed.pendingReports)
        ? dedupeQueueById(parsed.pendingReports)
        : [],
    };
  } catch {
    return { ...DEFAULT_STATE };
  }
}

export function saveEcoState(uid: string | null | undefined, state: EcosystemLocalState): void {
  const safeUid = uid || 'guest';
  const cleanSessions = dedupeQueueById(state.pendingSessions).slice(-MAX_PENDING_SESSIONS);
  const cleanReports = dedupeQueueById(state.pendingReports).slice(-MAX_PENDING_REPORTS);

  try {
    const trimmed: EcosystemLocalState = {
      theta: Math.max(-2.0, Math.min(2.2, Math.round(state.theta * 100) / 100)),
      timings: state.timings.slice(-500),
      errorBank: state.errorBank.slice(-200),
      pendingSessions: cleanSessions,
      pendingReports: cleanReports,
    };
    window.localStorage.setItem(getKey(safeUid), JSON.stringify(trimmed));
  } catch {
    // Fallback: if localStorage quota is tight, try preserving at least the pending queue
    try {
      const minimal: EcosystemLocalState = {
        theta: Math.max(-2.0, Math.min(2.2, Math.round(state.theta * 100) / 100)),
        timings: state.timings.slice(-80),
        errorBank: state.errorBank.slice(-80),
        pendingSessions: cleanSessions,
        pendingReports: cleanReports,
      };
      window.localStorage.setItem(getKey(safeUid), JSON.stringify(minimal));
    } catch {
      // IndexedDB mirror below still keeps the queue safe
    }
  }

  mirrorPendingToIndexedDB(safeUid, cleanSessions, cleanReports);
}

/**
 * Applies session answers into the local IRT theta, attempt timings history,
 * and 3 / 7 / 14-day spaced repetition Error Bank.
 */
export function recordSessionInEcoState(
  prev: EcosystemLocalState,
  entries: {
    question: Question;
    isCorrect: boolean;
    durationSeconds: number;
  }[],
): EcosystemLocalState {
  const now = Date.now();
  let nextTheta = prev.theta;
  const newTimings: AttemptTimingRecord[] = [];
  const bankMap = new Map<string, ErrorBankItem>();
  for (const item of prev.errorBank) {
    bankMap.set(item.questionId, item);
  }

  for (const { question, isCorrect, durationSeconds } of entries) {
    const irtLevel = getQuestionIrtLevel(question.difficulty);
    const { domain, nodeId } = classifyQuestionSkill(question);
    nextTheta = updateIrtTheta(nextTheta, irtLevel, isCorrect);

    newTimings.push({
      id: `tm_${now}_${Math.random().toString(36).slice(2, 7)}`,
      questionId: question.id,
      subject: question.subject,
      domain,
      nodeId,
      irtLevel,
      isCorrect,
      durationSeconds: Math.max(1, Math.min(3600, Math.round(durationSeconds))),
      timestamp: now,
    });

    const existing = bankMap.get(question.id);
    if (!isCorrect) {
      // Reset to 3-day review cycle when answered wrong
      bankMap.set(question.id, {
        questionId: question.id,
        subject: question.subject,
        domain,
        nodeId,
        irtLevel,
        topic: question.topic,
        prompt: question.prompt,
        options: question.options,
        correctIndex: question.correctIndex,
        explanation: question.explanation,
        addedAt: existing?.addedAt || now,
        reviewStage: 0,
        intervalDays: 3,
        nextReviewAt: now + 3 * DAY_MS,
        wrongCount: (existing?.wrongCount || 0) + 1,
        lastReviewedAt: now,
      });
    } else if (existing && existing.reviewStage < 3) {
      // Advance spaced repetition interval: 3 -> 7 -> 14 -> mastered
      const nextStage = (existing.reviewStage + 1) as 1 | 2 | 3;
      if (nextStage === 1) {
        bankMap.set(question.id, {
          ...existing,
          reviewStage: 1,
          intervalDays: 7,
          nextReviewAt: now + 7 * DAY_MS,
          lastReviewedAt: now,
        });
      } else if (nextStage === 2) {
        bankMap.set(question.id, {
          ...existing,
          reviewStage: 2,
          intervalDays: 14,
          nextReviewAt: now + 14 * DAY_MS,
          lastReviewedAt: now,
        });
      } else {
        bankMap.set(question.id, {
          ...existing,
          reviewStage: 3,
          intervalDays: 14,
          nextReviewAt: now + 365 * DAY_MS,
          lastReviewedAt: now,
        });
      }
    }
  }

  return {
    ...prev,
    theta: nextTheta,
    timings: [...prev.timings, ...newTimings].slice(-500),
    errorBank: Array.from(bankMap.values()).sort((a, b) => a.nextReviewAt - b.nextReviewAt),
  };
}

export function getDueErrorBankItems(items: ErrorBankItem[], includeAllActive = false): ErrorBankItem[] {
  const now = Date.now();
  return items.filter((item) => {
    if (item.reviewStage >= 3) return false;
    return includeAllActive || item.nextReviewAt <= now;
  });
}

export function getErrorBankAsQuestions(items: ErrorBankItem[]): Question[] {
  return items.map((item) => ({
    id: item.questionId,
    subject: item.subject,
    difficulty: item.irtLevel === 'A' ? 'oson' : item.irtLevel === 'B' ? 'orta' : 'qiyin',
    week: 1,
    grade: '3-4-sinf',
    topic: item.topic,
    prompt: item.prompt,
    options: item.options,
    correctIndex: item.correctIndex,
    explanation: item.explanation,
    isFreeTier: true,
    status: 'published',
    totalAttempts: item.wrongCount,
    wrongAttempts: item.wrongCount,
    createdBy: 'error_bank',
    domain: item.domain,
    nodeId: item.nodeId,
  }));
}

export function useOnlineStatus(): boolean {
  const [online, setOnline] = useState<boolean>(
    typeof navigator !== 'undefined' ? navigator.onLine : true,
  );

  useEffect(() => {
    const syncStatus = () => {
      if (typeof navigator !== 'undefined') {
        setOnline(navigator.onLine);
      }
    };
    const onOnline = () => setOnline(true);
    const onOffline = () => setOnline(false);

    window.addEventListener('online', onOnline);
    window.addEventListener('offline', onOffline);
    window.addEventListener('focus', syncStatus);
    document.addEventListener('visibilitychange', syncStatus);
    return () => {
      window.removeEventListener('online', onOnline);
      window.removeEventListener('offline', onOffline);
      window.removeEventListener('focus', syncStatus);
      document.removeEventListener('visibilitychange', syncStatus);
    };
  }, []);

  return online;
}

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>;
}

export function usePWAInstall() {
  const [deferredPrompt, setDeferredPrompt] = useState<BeforeInstallPromptEvent | null>(null);
  const [isInstalled, setIsInstalled] = useState(false);

  const isIOS =
    typeof navigator !== 'undefined' &&
    /iPad|iPhone|iPod/.test(navigator.userAgent) &&
    !(window as unknown as { MSStream?: unknown }).MSStream;

  useEffect(() => {
    const standalone =
      window.matchMedia('(display-mode: standalone)').matches ||
      (window.navigator as unknown as { standalone?: boolean }).standalone === true;
    setIsInstalled(standalone);

    const handleBefore = (e: Event) => {
      e.preventDefault();
      setDeferredPrompt(e as BeforeInstallPromptEvent);
    };
    const handleInstalled = () => {
      setIsInstalled(true);
      setDeferredPrompt(null);
    };

    window.addEventListener('beforeinstallprompt', handleBefore);
    window.addEventListener('appinstalled', handleInstalled);
    return () => {
      window.removeEventListener('beforeinstallprompt', handleBefore);
      window.removeEventListener('appinstalled', handleInstalled);
    };
  }, []);

  const promptInstall = async (): Promise<boolean> => {
    if (!deferredPrompt) return false;
    await deferredPrompt.prompt();
    const { outcome } = await deferredPrompt.userChoice;
    if (outcome === 'accepted') {
      setIsInstalled(true);
      setDeferredPrompt(null);
      return true;
    }
    return false;
  };

  return {
    canPrompt: Boolean(deferredPrompt),
    isInstalled,
    isIOS,
    promptInstall,
  };
}
