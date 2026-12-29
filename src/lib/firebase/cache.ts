import {
  collection,
  doc,
  getDoc,
  getDocs,
  limit,
  orderBy,
  query,
  runTransaction,
  serverTimestamp,
  where,
} from 'firebase/firestore';
import type { LeaderboardEntry, PublicActivity, Question } from '../../types.ts';
import {
  auth,
  db,
  handleFirestoreError,
  isFirebaseConfigured,
  OperationType,
} from './core.ts';

export const CACHE_QUESTIONS_KEY = 'pm_cached_questions';
export const CACHE_VERSION_KEY = 'pm_cached_version';
const CACHE_SCOPE_KEY = 'pm_cached_questions_scope';
const CACHE_QUESTIONS_TS_KEY = 'pm_cached_questions_ts';
const CACHE_QUESTIONS_META_TS_KEY = 'pm_cached_questions_meta_ts';

export const CACHE_PUBLISHED_Q_KEY = 'pm_cache_published_questions_v1';
export const CACHE_ADMIN_Q_KEY = 'pm_cache_admin_questions_v1';
const CACHE_VERSION_TTL_KEY = 'pm_cache_questions_version_v1';
const CACHE_SYSTEM_META_KEY = 'pm_cache_system_metadata_v1';
export const CACHE_LEADERBOARD_KEY = 'pm_cache_leaderboard_v1';
export const CACHE_STUDENTS_KEY = 'pm_cache_students_v1';
export const CACHE_REPORTS_KEY = 'pm_cache_reports_v1';
export const CACHE_ADMIN_UIDS_KEY = 'pm_cache_admin_uids_v1';
const CACHE_PUBLIC_ACTIVITIES_KEY = 'pm_cache_public_activities_v1';
const CACHE_LIVE_ACTIVITY_ENABLED_KEY = 'pm_cache_live_activity_enabled_v1';

export const CACHE_TTL_15_MIN = 15 * 60 * 1000;
export const CACHE_TTL_30_MIN = 30 * 60 * 1000;
export const CACHE_TTL_12_HOURS = 12 * 60 * 60 * 1000;
export const CACHE_TTL_24_HOURS = 24 * 60 * 60 * 1000;
export const LEADERBOARD_QUERY_LIMIT = 50;

export interface SystemMetadataInfo {
  questionsVersion: number;
  liveActivityEnabled: boolean;
  updatedAtMs: number;
}

interface TtlCacheEntry<T> {
  data: T;
  savedAt: number;
}

const memoryTtlCache = new Map<string, TtlCacheEntry<unknown>>();
let inFlightSystemMetaPromise: Promise<SystemMetadataInfo> | null = null;

export function readTtlCache<T>(key: string, ttlMs: number): T | null {
  const now = Date.now();
  const mem = memoryTtlCache.get(key) as TtlCacheEntry<T> | undefined;
  if (mem && now - mem.savedAt < ttlMs) {
    return mem.data;
  }
  try {
    const raw = window.localStorage.getItem(key);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as TtlCacheEntry<T>;
    if (!parsed || typeof parsed.savedAt !== 'number') return null;
    if (now - parsed.savedAt >= ttlMs) return null;
    memoryTtlCache.set(key, parsed);
    return parsed.data;
  } catch {
    return null;
  }
}

export function writeTtlCache<T>(key: string, data: T): void {
  const entry: TtlCacheEntry<T> = { data, savedAt: Date.now() };
  memoryTtlCache.set(key, entry);
  try {
    window.localStorage.setItem(key, JSON.stringify(entry));
  } catch {
    // Gracefully fall back to in-memory cache when localStorage quota is full
  }
}

export function invalidateTtlCache(key: string): void {
  memoryTtlCache.delete(key);
  try {
    window.localStorage.removeItem(key);
  } catch {
    // ignore storage errors
  }
}

export function invalidateQuestionCaches(): void {
  invalidateTtlCache(CACHE_PUBLISHED_Q_KEY);
  invalidateTtlCache(CACHE_ADMIN_Q_KEY);
  invalidateTtlCache(CACHE_VERSION_TTL_KEY);
  invalidateTtlCache(CACHE_SYSTEM_META_KEY);
  try {
    window.localStorage.removeItem(CACHE_QUESTIONS_TS_KEY);
  } catch {
    // ignore storage errors
  }
}

function writeSystemMetadataCache(meta: SystemMetadataInfo): void {
  writeTtlCache(CACHE_SYSTEM_META_KEY, meta);
  writeTtlCache(CACHE_VERSION_TTL_KEY, meta.questionsVersion);
  writeTtlCache(CACHE_LIVE_ACTIVITY_ENABLED_KEY, meta.liveActivityEnabled);
}

/** Update the current user's cached leaderboard row in-place to avoid re-reading 50 docs after every session. */
export function upsertCachedLeaderboardEntry(entry: LeaderboardEntry): void {
  const existing = readTtlCache<LeaderboardEntry[]>(CACHE_LEADERBOARD_KEY, CACHE_TTL_15_MIN);
  if (!existing) return;
  const next = [...existing.filter((item) => item.userId !== entry.userId), entry]
    .sort((a, b) => b.xp - a.xp)
    .slice(0, LEADERBOARD_QUERY_LIMIT);
  writeTtlCache(CACHE_LEADERBOARD_KEY, next);
}

/** Patch cached question lists in-place after an admin edit to avoid re-downloading the full collection. */
export function patchCachedQuestions(
  updater: (items: Question[]) => Question[],
  version?: number,
  isAdminScope?: boolean,
): void {
  const pubCached = readTtlCache<Question[]>(CACHE_PUBLISHED_Q_KEY, CACHE_TTL_24_HOURS);
  if (pubCached) {
    writeTtlCache(
      CACHE_PUBLISHED_Q_KEY,
      updater(pubCached).filter((q) => q.status === 'published'),
    );
  }
  const admCached = readTtlCache<Question[]>(CACHE_ADMIN_Q_KEY, CACHE_TTL_24_HOURS);
  if (admCached) {
    writeTtlCache(CACHE_ADMIN_Q_KEY, updater(admCached));
  }
  const mainCached = readCachedQuestions();
  if (mainCached) {
    const nextList = updater(mainCached.questions);
    writeCachedQuestions(
      nextList,
      version ?? mainCached.version,
      isAdminScope ?? mainCached.isAdminScope,
      mainCached.remoteUpdatedAtMs,
    );
  }
}

export function readCachedQuestions(): {
  questions: Question[];
  version: number;
  isAdminScope: boolean;
  isFresh: boolean;
  remoteUpdatedAtMs: number;
} | null {
  try {
    const rawVersion = window.localStorage.getItem(CACHE_VERSION_KEY);
    const rawQuestions = window.localStorage.getItem(CACHE_QUESTIONS_KEY);
    if (!rawVersion || !rawQuestions) return null;
    const version = Number(rawVersion);
    if (!Number.isInteger(version) || version < 1) return null;
    const parsed = JSON.parse(rawQuestions);
    if (!Array.isArray(parsed) || parsed.length === 0) return null;
    const isAdminScope = window.localStorage.getItem(CACHE_SCOPE_KEY) === 'admin';
    const savedAt = Number(window.localStorage.getItem(CACHE_QUESTIONS_TS_KEY) || 0);
    const remoteUpdatedAtMs = Number(window.localStorage.getItem(CACHE_QUESTIONS_META_TS_KEY) || 0);
    const isFresh = savedAt > 0 && Date.now() - savedAt < CACHE_TTL_24_HOURS;
    return {
      questions: parsed as Question[],
      version,
      isAdminScope,
      isFresh,
      remoteUpdatedAtMs: Number.isFinite(remoteUpdatedAtMs) ? remoteUpdatedAtMs : 0,
    };
  } catch {
    return null;
  }
}

export function writeCachedQuestions(
  questions: Question[],
  version: number,
  isAdminScope: boolean,
  remoteUpdatedAtMs = 0,
): void {
  try {
    window.localStorage.setItem(CACHE_QUESTIONS_KEY, JSON.stringify(questions));
    window.localStorage.setItem(CACHE_VERSION_KEY, String(version));
    window.localStorage.setItem(CACHE_SCOPE_KEY, isAdminScope ? 'admin' : 'public');
    window.localStorage.setItem(CACHE_QUESTIONS_TS_KEY, String(Date.now()));
    if (remoteUpdatedAtMs > 0) {
      window.localStorage.setItem(CACHE_QUESTIONS_META_TS_KEY, String(remoteUpdatedAtMs));
    }
  } catch {
    // Gracefully skip if localStorage quota is full (e.g., many cropped images)
  }
}

/**
 * Fetches the lightweight `system/metadata` sentinel document once per 12h TTL
 * (deduping concurrent callers) so question version checks and live-activity
 * flags share a single Firestore read.
 */
export async function fetchSystemMetadata(opts?: {
  forceRefresh?: boolean;
}): Promise<SystemMetadataInfo> {
  if (!isFirebaseConfigured || !db) {
    return { questionsVersion: 1, liveActivityEnabled: false, updatedAtMs: 0 };
  }
  if (!opts?.forceRefresh) {
    const cached = readTtlCache<SystemMetadataInfo>(CACHE_SYSTEM_META_KEY, CACHE_TTL_12_HOURS);
    if (cached !== null) return cached;
  }
  if (inFlightSystemMetaPromise && !opts?.forceRefresh) {
    return inFlightSystemMetaPromise;
  }
  let request: Promise<SystemMetadataInfo> | null = null;
  request = (async (): Promise<SystemMetadataInfo> => {
    try {
      const snap = await getDoc(doc(db, 'system', 'metadata'));
      const data = snap.exists() ? snap.data() : undefined;
      const rawV = Number(data?.questionsVersion);
      const questionsVersion = Number.isInteger(rawV) && rawV >= 1 ? rawV : 1;
      const liveActivityEnabled =
        typeof data?.liveActivityEnabled === 'boolean' ? data.liveActivityEnabled : true;
      const rawUpdated = data?.updatedAt as { toMillis?: () => number } | number | undefined;
      const updatedAtMs =
        typeof rawUpdated === 'number'
          ? rawUpdated
          : typeof rawUpdated?.toMillis === 'function'
            ? rawUpdated.toMillis()
            : 0;
      const meta: SystemMetadataInfo = { questionsVersion, liveActivityEnabled, updatedAtMs };
      writeSystemMetadataCache(meta);
      return meta;
    } catch {
      const stale = readTtlCache<SystemMetadataInfo>(CACHE_SYSTEM_META_KEY, Number.MAX_SAFE_INTEGER);
      return stale ?? { questionsVersion: 1, liveActivityEnabled: true, updatedAtMs: 0 };
    } finally {
      if (inFlightSystemMetaPromise === request) {
        inFlightSystemMetaPromise = null;
      }
    }
  })();
  inFlightSystemMetaPromise = request;
  return request;
}

export async function fetchQuestionsVersion(opts?: { forceRefresh?: boolean }): Promise<number> {
  const meta = await fetchSystemMetadata(opts);
  return meta.questionsVersion;
}

export async function bumpQuestionsVersion(adminUid?: string): Promise<number> {
  const uid = adminUid || auth.currentUser?.uid || '';
  const metaRef = doc(db, 'system', 'metadata');
  try {
    const prevLive =
      readTtlCache<SystemMetadataInfo>(CACHE_SYSTEM_META_KEY, Number.MAX_SAFE_INTEGER)
        ?.liveActivityEnabled ?? true;
    const nextVersion = await runTransaction(db, async (tx) => {
      const snap = await tx.get(metaRef);
      const current = snap.exists() ? Number(snap.data()?.questionsVersion) || 1 : 0;
      const next = Math.max(1, current + 1);
      const payload: Record<string, unknown> = {
        questionsVersion: next,
        updatedAt: serverTimestamp(),
      };
      if (uid && /^[a-zA-Z0-9_-]{1,128}$/.test(uid)) {
        payload.updatedBy = uid;
      }
      if (snap.exists()) {
        tx.update(metaRef, payload);
      } else {
        tx.set(metaRef, payload);
      }
      return next;
    });
    invalidateQuestionCaches();
    writeSystemMetadataCache({
      questionsVersion: nextVersion,
      liveActivityEnabled: prevLive,
      updatedAtMs: Date.now(),
    });
    return nextVersion;
  } catch (error) {
    console.warn('questionsVersion bump warning:', error);
    return 1;
  }
}

export async function fetchLiveActivityEnabled(opts?: {
  forceRefresh?: boolean;
}): Promise<boolean> {
  const meta = await fetchSystemMetadata(opts);
  return meta.liveActivityEnabled;
}

export async function setLiveActivityEnabled(
  enabled: boolean,
  adminUid?: string,
): Promise<boolean> {
  if (!isFirebaseConfigured || !db) return enabled;
  const uid = adminUid || auth.currentUser?.uid || '';
  const metaRef = doc(db, 'system', 'metadata');
  try {
    const currentVersion = await runTransaction(db, async (tx) => {
      const snap = await tx.get(metaRef);
      const v = snap.exists() ? Math.max(1, Number(snap.data()?.questionsVersion) || 1) : 1;
      const payload: Record<string, unknown> = {
        questionsVersion: v,
        liveActivityEnabled: enabled,
        updatedAt: serverTimestamp(),
      };
      if (uid && /^[a-zA-Z0-9_-]{1,128}$/.test(uid)) {
        payload.updatedBy = uid;
      }
      if (snap.exists()) {
        tx.update(metaRef, payload);
      } else {
        tx.set(metaRef, payload);
      }
      return v;
    });
    const prevMeta = readTtlCache<SystemMetadataInfo>(CACHE_SYSTEM_META_KEY, Number.MAX_SAFE_INTEGER);
    writeSystemMetadataCache({
      questionsVersion: currentVersion,
      liveActivityEnabled: enabled,
      updatedAtMs: prevMeta?.updatedAtMs || Date.now(),
    });
    return enabled;
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, 'system/metadata');
  }
}

export async function fetchPublicActivities(opts?: {
  forceRefresh?: boolean;
}): Promise<PublicActivity[]> {
  if (!isFirebaseConfigured || !db) return [];
  if (!opts?.forceRefresh) {
    const cached = readTtlCache<PublicActivity[]>(CACHE_PUBLIC_ACTIVITIES_KEY, CACHE_TTL_15_MIN);
    if (cached) return cached;
  }
  try {
    const cutoff = new Date(Date.now() - 7 * 24 * 60 * 60 * 1000);
    const cutoffKey = `${cutoff.getFullYear()}-${String(cutoff.getMonth() + 1).padStart(2, '0')}-${String(cutoff.getDate()).padStart(2, '0')}`;
    const q = query(
      collection(db, 'publicActivities'),
      where('dateKey', '>=', cutoffKey),
      orderBy('dateKey', 'desc'),
      limit(20),
    );
    const snap = await getDocs(q);
    const items = snap.docs
      .map((d) => d.data() as PublicActivity)
      .sort((a, b) => {
        const aMs = (a.createdAt as { toMillis?: () => number } | undefined)?.toMillis?.() ?? 0;
        const bMs = (b.createdAt as { toMillis?: () => number } | undefined)?.toMillis?.() ?? 0;
        return bMs - aMs || b.dateKey.localeCompare(a.dateKey);
      });
    writeTtlCache(CACHE_PUBLIC_ACTIVITIES_KEY, items);
    return items;
  } catch {
    return [];
  }
}
