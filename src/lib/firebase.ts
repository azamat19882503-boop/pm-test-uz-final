import { initializeApp } from 'firebase/app';
import {
  getAuth,
  GoogleAuthProvider,
  signInWithPopup,
  signOut as firebaseSignOut,
  type User,
} from 'firebase/auth';
import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocFromServer,
  getDocs,
  getDocsFromCache,
  getFirestore,
  initializeFirestore,
  limit,
  orderBy,
  persistentLocalCache,
  persistentMultipleTabManager,
  query,
  runTransaction,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  writeBatch,
} from 'firebase/firestore';
import type {
  LeaderboardEntry,
  PublicActivity,
  Question,
  QuestionAttempt,
  QuestionReport,
  ReportReason,
  ReportStatus,
  SessionRecord,
  Subject,
  UserGrade,
  UserProfile,
} from '../types.ts';
import { ADMIN_EMAILS, getTodayDateKey } from './gamification.ts';
import { loadAllStarterQuestions } from './questions/index.ts';
import {
  DEFAULT_DEDUPE_THRESHOLD,
  computePromptSimilarity,
  deduplicateIncomingQuestions,
  findDuplicateQuestionGroups,
  normalizeForCompare,
} from './questionDedupe.ts';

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
  firestoreDatabaseId: readEnvOrFallback(
    import.meta.env.VITE_FIREBASE_DATABASE_ID,
    localFallback.firestoreDatabaseId,
  ),
};

export const isFirebaseConfigured = Boolean(
  firebaseConfig.apiKey && firebaseConfig.projectId && firebaseConfig.appId,
);

const app = isFirebaseConfigured ? initializeApp(firebaseConfig) : null;

function createFirestoreDb() {
  if (!app) return null;
  const dbId = firebaseConfig.firestoreDatabaseId || undefined;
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
  if (!isFirebaseConfigured || !db) return false;
  try {
    const snap = await getDoc(doc(db, 'admins', user.uid));
    return snap.exists();
  } catch {
    return false;
  }
}

export async function ensureUserProfile(user: User): Promise<UserProfile> {
  const userPath = `users/${user.uid}`;
  try {
    const ref = doc(db, 'users', user.uid);
    const snap = await getDoc(ref);
    if (snap.exists()) {
      return snap.data() as UserProfile;
    }

    const displayName = (user.displayName || user.email?.split('@')[0] || "O'quvchi").slice(0, 80);
    const profile: UserProfile = {
      uid: user.uid,
      displayName,
      email: (user.email || '').slice(0, 160),
      district: 'Nurota tumani',
      school: '1-sonli IDUM',
      grade: '4-sinf',
      plan: 'start',
      role: isUserAdminEmail(user) ? 'teacher' : 'student',
      xp: 0,
      streak: 0,
      bestStreak: 0,
      lastSessionDate: '',
      lastActiveDate: '',
      goldenOwlEarned: false,
      mockTickets: 0,
      aiExplanationsUsedToday: 0,
      aiUsageDate: getTodayDateKey(),
      totalAnswered: 0,
      totalCorrect: 0,
      wrongQuestionIds: [],
      completedQuestionIds: [],
    };

    await setDoc(ref, {
      ...profile,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });

    const boardRef = doc(db, 'leaderboard', user.uid);
    await setDoc(boardRef, {
      userId: user.uid,
      displayName: profile.displayName,
      district: profile.district,
      school: profile.school,
      grade: profile.grade,
      xp: profile.xp,
      streak: profile.streak,
      goldenOwlEarned: profile.goldenOwlEarned,
      updatedAt: serverTimestamp(),
    });

    return profile;
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, userPath);
  }
}

export async function updateUserProfileInfo(
  uid: string,
  updates: Partial<{
    displayName: string;
    district: string;
    school: string;
    grade: UserGrade;
  }>,
): Promise<void> {
  const userPath = `users/${uid}`;
  try {
    const clean: Record<string, unknown> = { updatedAt: serverTimestamp() };
    const boardClean: Record<string, unknown> = { updatedAt: serverTimestamp() };
    if (updates.displayName !== undefined) {
      const val = updates.displayName.trim().slice(0, 80) || "O'quvchi";
      clean.displayName = val;
      boardClean.displayName = val;
    }
    if (updates.district !== undefined) {
      const val = updates.district.trim().slice(0, 60) || 'Nurota tumani';
      clean.district = val;
      boardClean.district = val;
    }
    if (updates.school !== undefined) {
      const val = updates.school.trim().slice(0, 100) || '1-maktab';
      clean.school = val;
      boardClean.school = val;
    }
    if (updates.grade !== undefined) {
      clean.grade = updates.grade;
      boardClean.grade = updates.grade;
    }
    const batch = writeBatch(db);
    batch.update(doc(db, 'users', uid), clean);
    batch.update(doc(db, 'leaderboard', uid), boardClean);
    await batch.commit();
    const existingBoard = readTtlCache<LeaderboardEntry[]>(CACHE_LEADERBOARD_KEY, CACHE_TTL_15_MIN);
    const existingRow = existingBoard?.find((entry) => entry.userId === uid);
    if (existingRow) {
      upsertCachedLeaderboardEntry({
        ...existingRow,
        ...(updates.displayName !== undefined ? { displayName: String(boardClean.displayName) } : {}),
        ...(updates.district !== undefined ? { district: String(boardClean.district) } : {}),
        ...(updates.school !== undefined ? { school: String(boardClean.school) } : {}),
        ...(updates.grade !== undefined ? { grade: updates.grade } : {}),
      });
    }
    invalidateTtlCache(CACHE_STUDENTS_KEY);
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, userPath);
  }
}

export async function updateUserSubscriptionInDb(
  uid: string,
  opts: {
    isPro: boolean;
    durationDays: 30 | 90 | 180 | 365 | 'unlimited' | 0;
    expiresAtOverride?: number | null;
    telegramChatId?: string;
  },
): Promise<{
  isPro: boolean;
  proExpiresAt: number | null;
  isPremium: boolean;
  subscriptionEndDate: number | null;
  plan: 'start' | 'pro';
  telegramChatId?: string;
}> {
  const userPath = `users/${uid}`;
  const isPro = Boolean(opts.isPro);
  const proExpiresAt: number | null = !isPro
    ? null
    : opts.expiresAtOverride !== undefined
      ? opts.expiresAtOverride
      : opts.durationDays === 'unlimited'
        ? null
        : Date.now() + Number(opts.durationDays) * 24 * 60 * 60 * 1000;
  const plan: 'start' | 'pro' = isPro ? 'pro' : 'start';
  const payload: Record<string, unknown> = {
    isPro,
    proExpiresAt,
    isPremium: isPro,
    subscriptionEndDate: proExpiresAt,
    plan,
    updatedAt: serverTimestamp(),
  };
  if (typeof opts.telegramChatId === 'string' && /^\d{5,20}$/.test(opts.telegramChatId.trim())) {
    payload.telegramChatId = opts.telegramChatId.trim();
  }
  try {
    await updateDoc(doc(db, 'users', uid), payload);
    invalidateTtlCache(CACHE_STUDENTS_KEY);
    return {
      isPro,
      proExpiresAt,
      isPremium: isPro,
      subscriptionEndDate: proExpiresAt,
      plan,
      ...(payload.telegramChatId ? { telegramChatId: String(payload.telegramChatId) } : {}),
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, userPath);
  }
}

export async function persistSessionProgress(params: {
  profile: UserProfile;
  nextXp: number;
  nextStreak: number;
  nextBestStreak: number;
  nextGoldenOwl: boolean;
  nextMockTickets: number;
  nextTotalAnswered: number;
  nextTotalCorrect: number;
  nextWrongIds: string[];
  nextCompletedIds: string[];
  lastActiveDate?: string;
  session: Omit<SessionRecord, 'createdAt'>;
  attempts: Omit<QuestionAttempt, 'createdAt'>[];
}): Promise<void> {
  const { profile } = params;
  const userPath = `users/${profile.uid}`;
  try {
    const batch = writeBatch(db);
    const today = getTodayDateKey();

    const userRef = doc(db, 'users', profile.uid);
    batch.update(userRef, {
      xp: Math.min(100000, Math.max(0, Math.floor(params.nextXp))),
      streak: Math.min(3650, Math.max(0, Math.floor(params.nextStreak))),
      bestStreak: Math.min(3650, Math.max(params.nextStreak, Math.floor(params.nextBestStreak))),
      lastSessionDate: today,
      lastActiveDate: params.lastActiveDate || new Date().toISOString(),
      goldenOwlEarned: params.nextGoldenOwl,
      mockTickets: Math.min(500, Math.max(0, Math.floor(params.nextMockTickets))),
      totalAnswered: Math.min(100000, Math.max(0, Math.floor(params.nextTotalAnswered))),
      totalCorrect: Math.min(params.nextTotalAnswered, Math.max(0, Math.floor(params.nextTotalCorrect))),
      wrongQuestionIds: params.nextWrongIds.slice(0, 50),
      completedQuestionIds: params.nextCompletedIds.slice(0, 200),
      updatedAt: serverTimestamp(),
    });

    const boardRef = doc(db, 'leaderboard', profile.uid);
    batch.set(
      boardRef,
      {
        userId: profile.uid,
        displayName: profile.displayName.slice(0, 80),
        district: profile.district.slice(0, 60),
        school: profile.school.slice(0, 100),
        grade: profile.grade,
        xp: Math.min(100000, Math.max(0, Math.floor(params.nextXp))),
        streak: Math.min(3650, Math.max(0, Math.floor(params.nextStreak))),
        goldenOwlEarned: params.nextGoldenOwl,
        updatedAt: serverTimestamp(),
      },
      { merge: false },
    );

    const sessionRef = doc(db, 'sessions', params.session.id);
    batch.set(sessionRef, {
      ...params.session,
      createdAt: serverTimestamp(),
    });

    for (const attempt of params.attempts) {
      const attemptRef = doc(db, 'attempts', attempt.id);
      const cleanAttempt: Record<string, unknown> = {
        id: attempt.id,
        userId: attempt.userId,
        questionId: attempt.questionId,
        subject: attempt.subject,
        isCorrect: attempt.isCorrect,
        selectedIndex: attempt.selectedIndex,
        createdAt: serverTimestamp(),
      };
      if (typeof attempt.durationSeconds === 'number' && Number.isFinite(attempt.durationSeconds)) {
        cleanAttempt.durationSeconds = Math.max(0, Math.min(3600, Math.round(attempt.durationSeconds)));
      }
      if (attempt.irtLevel === 'A' || attempt.irtLevel === 'B' || attempt.irtLevel === 'C') {
        cleanAttempt.irtLevel = attempt.irtLevel;
      }
      batch.set(attemptRef, cleanAttempt);
    }

    if (
      params.session.totalCount >= 3 &&
      params.session.totalCount <= 50 &&
      params.session.correctCount / params.session.totalCount >= 0.6
    ) {
      const firstName = (profile.displayName || '').trim().split(/\s+/)[0]?.slice(0, 40) || '';
      if (firstName.length >= 1) {
        const actId = `act_${params.session.id}`.replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 64);
        const actRef = doc(db, 'publicActivities', actId);
        batch.set(actRef, {
          id: actId,
          userId: profile.uid,
          firstName,
          grade: profile.grade,
          subject: params.session.subject,
          correctCount: Math.min(params.session.totalCount, Math.max(0, Math.floor(params.session.correctCount))),
          totalCount: Math.min(50, Math.max(1, Math.floor(params.session.totalCount))),
          streak: Math.min(3650, Math.max(0, Math.floor(params.nextStreak))),
          dateKey: params.session.dateKey,
          createdAt: serverTimestamp(),
        });
      }
    }

    await batch.commit();
    upsertCachedLeaderboardEntry({
      userId: profile.uid,
      displayName: profile.displayName.slice(0, 80),
      district: profile.district.slice(0, 60),
      school: profile.school.slice(0, 100),
      grade: profile.grade,
      xp: Math.min(100000, Math.max(0, Math.floor(params.nextXp))),
      streak: Math.min(3650, Math.max(0, Math.floor(params.nextStreak))),
      goldenOwlEarned: params.nextGoldenOwl,
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, userPath);
  }
}

export async function persistBatchedXpUpdate(params: {
  profile: UserProfile;
  nextXp: number;
  lastActiveDate?: string;
}): Promise<void> {
  const { profile } = params;
  const userPath = `users/${profile.uid}`;
  const clampedXp = Math.min(100000, Math.max(0, Math.floor(params.nextXp)));
  try {
    const batch = writeBatch(db);
    batch.update(doc(db, 'users', profile.uid), {
      xp: clampedXp,
      lastActiveDate: params.lastActiveDate || new Date().toISOString(),
      updatedAt: serverTimestamp(),
    });
    batch.update(doc(db, 'leaderboard', profile.uid), {
      xp: clampedXp,
      updatedAt: serverTimestamp(),
    });
    await batch.commit();
    upsertCachedLeaderboardEntry({
      userId: profile.uid,
      displayName: profile.displayName.slice(0, 80),
      district: profile.district.slice(0, 60),
      school: profile.school.slice(0, 100),
      grade: profile.grade,
      xp: clampedXp,
      streak: Math.min(3650, Math.max(0, Math.floor(profile.streak))),
      goldenOwlEarned: profile.goldenOwlEarned,
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, userPath);
  }
}

export async function recordAiExplanationUsage(
  uid: string,
  currentCount: number,
  usageDate: string,
): Promise<{ count: number; date: string }> {
  const today = getTodayDateKey();
  const nextCount = usageDate === today ? currentCount + 1 : 1;
  try {
    await updateDoc(doc(db, 'users', uid), {
      aiExplanationsUsedToday: Math.min(500, nextCount),
      aiUsageDate: today,
      updatedAt: serverTimestamp(),
    });
    return { count: nextCount, date: today };
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `users/${uid}`);
  }
}

export const CACHE_QUESTIONS_KEY = 'pm_cached_questions';
export const CACHE_VERSION_KEY = 'pm_cached_version';
const CACHE_SCOPE_KEY = 'pm_cached_questions_scope';
const CACHE_QUESTIONS_TS_KEY = 'pm_cached_questions_ts';
const CACHE_QUESTIONS_META_TS_KEY = 'pm_cached_questions_meta_ts';

const CACHE_PUBLISHED_Q_KEY = 'pm_cache_published_questions_v1';
const CACHE_ADMIN_Q_KEY = 'pm_cache_admin_questions_v1';
const CACHE_VERSION_TTL_KEY = 'pm_cache_questions_version_v1';
const CACHE_SYSTEM_META_KEY = 'pm_cache_system_metadata_v1';
const CACHE_LEADERBOARD_KEY = 'pm_cache_leaderboard_v1';
const CACHE_STUDENTS_KEY = 'pm_cache_students_v1';
const CACHE_REPORTS_KEY = 'pm_cache_reports_v1';
const CACHE_ADMIN_UIDS_KEY = 'pm_cache_admin_uids_v1';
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

function readTtlCache<T>(key: string, ttlMs: number): T | null {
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

function writeTtlCache<T>(key: string, data: T): void {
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

function invalidateQuestionCaches(): void {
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

function attachOptionalVisualFields(
  target: Record<string, unknown>,
  data: Partial<Pick<Question, 'imageSvg' | 'imageDataUrl' | 'optionSvgs' | 'optionImages'>>,
): void {
  if (typeof data.imageSvg === 'string' && data.imageSvg.trim()) {
    target.imageSvg = data.imageSvg.trim().slice(0, 25000);
  }
  if (
    typeof data.imageDataUrl === 'string' &&
    data.imageDataUrl.length <= 150000 &&
    (data.imageDataUrl === '' || /^data:image\/(webp|jpeg|png);base64,[A-Za-z0-9+/=]+$/.test(data.imageDataUrl))
  ) {
    if (data.imageDataUrl) target.imageDataUrl = data.imageDataUrl;
  }
  if (Array.isArray(data.optionSvgs) && data.optionSvgs.length === 4) {
    target.optionSvgs = data.optionSvgs.map((s) => (typeof s === 'string' ? s.trim().slice(0, 8000) : ''));
  }
  if (Array.isArray(data.optionImages) && data.optionImages.length === 4) {
    target.optionImages = data.optionImages.map((s) =>
      typeof s === 'string' &&
      s.length <= 45000 &&
      (s === '' || /^data:image\/(webp|jpeg|png);base64,[A-Za-z0-9+/=]+$/.test(s))
        ? s
        : '',
    );
  }
}

export async function fetchPublishedQuestions(opts?: {
  forceRefresh?: boolean;
  preferIndexedDbCache?: boolean;
}): Promise<Question[]> {
  if (!isFirebaseConfigured || !db) return [];
  if (!opts?.forceRefresh) {
    const cached = readTtlCache<Question[]>(CACHE_PUBLISHED_Q_KEY, CACHE_TTL_24_HOURS);
    if (cached && cached.length > 0) return cached;
  }
  const q = query(
    collection(db, 'questions'),
    where('status', '==', 'published'),
    limit(2000),
  );
  if (!opts?.forceRefresh && opts?.preferIndexedDbCache) {
    try {
      const idbSnap = await getDocsFromCache(q);
      if (!idbSnap.empty) {
        const items = idbSnap.docs.map((d) => d.data() as Question);
        writeTtlCache(CACHE_PUBLISHED_Q_KEY, items);
        return items;
      }
    } catch {
      // Cache empty or unavailable — fall through to network fetch
    }
  }
  try {
    const snap = await getDocs(q);
    const items = snap.docs.map((d) => d.data() as Question);
    if (items.length > 0) writeTtlCache(CACHE_PUBLISHED_Q_KEY, items);
    return items;
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, 'questions');
  }
}

export async function fetchAllQuestionsForAdmin(opts?: {
  forceRefresh?: boolean;
  preferIndexedDbCache?: boolean;
}): Promise<Question[]> {
  if (!isFirebaseConfigured || !db) return [];
  if (!opts?.forceRefresh) {
    const cached = readTtlCache<Question[]>(CACHE_ADMIN_Q_KEY, CACHE_TTL_24_HOURS);
    if (cached && cached.length > 0) return cached;
  }
  const q = query(collection(db, 'questions'), limit(2000));
  if (!opts?.forceRefresh && opts?.preferIndexedDbCache) {
    try {
      const idbSnap = await getDocsFromCache(q);
      if (!idbSnap.empty) {
        const items = idbSnap.docs.map((d) => d.data() as Question);
        writeTtlCache(CACHE_ADMIN_Q_KEY, items);
        return items;
      }
    } catch {
      // Cache empty or unavailable — fall through to network fetch
    }
  }
  try {
    const snap = await getDocs(q);
    const items = snap.docs.map((d) => d.data() as Question);
    if (items.length > 0) writeTtlCache(CACHE_ADMIN_Q_KEY, items);
    return items;
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, 'questions');
  }
}

async function deleteQuestionIdsInBatches(ids: string[]): Promise<number> {
  if (ids.length === 0) return 0;
  let deleted = 0;
  const chunkSize = 200;
  for (let i = 0; i < ids.length; i += chunkSize) {
    const slice = ids.slice(i, i + chunkSize);
    const batch = writeBatch(db);
    for (const id of slice) {
      batch.delete(doc(db, 'questions', id));
      deleted += 1;
    }
    await batch.commit();
  }
  return deleted;
}

export async function deduplicateQuestionsInDb(
  adminUid: string,
): Promise<{ scanned: number; kept: number; deleted: number }> {
  try {
    const existing = await fetchAllQuestionsForAdmin();
    const { keepIds, deleteIds } = findDuplicateQuestionGroups(existing, DEFAULT_DEDUPE_THRESHOLD);
    const deleted = await deleteQuestionIdsInBatches(deleteIds);
    if (deleted > 0) {
      await bumpQuestionsVersion(adminUid);
    }
    return {
      scanned: existing.length,
      kept: keepIds.length,
      deleted,
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, 'questions');
  }
}

export async function createQuestionInDb(
  adminUid: string,
  data: Omit<Question, 'totalAttempts' | 'wrongAttempts' | 'createdBy' | 'createdAt' | 'updatedAt'>,
): Promise<{ created: boolean; deletedDuplicates: number; skippedDuplicates: number; nextVersion?: number }> {
  const path = `questions/${data.id}`;
  try {
    const existing = await fetchAllQuestionsForAdmin({ preferIndexedDbCache: true });
    const { uniqueIncoming, skippedDuplicates, deleteExistingIds } = deduplicateIncomingQuestions(
      [data],
      existing,
      DEFAULT_DEDUPE_THRESHOLD,
    );

    const deletedDuplicates = await deleteQuestionIdsInBatches(deleteExistingIds);

    if (uniqueIncoming.length === 0) {
      const nextVersion = deletedDuplicates > 0 ? await bumpQuestionsVersion(adminUid) : undefined;
      return { created: false, deletedDuplicates, skippedDuplicates, nextVersion };
    }

    const payload: Record<string, unknown> = {
      id: data.id,
      subject: data.subject,
      difficulty: data.difficulty,
      week: Math.max(1, Math.min(36, Math.floor(data.week))),
      grade: data.grade,
      topic: data.topic.trim().slice(0, 100),
      prompt: data.prompt.trim().slice(0, 600),
      options: data.options.map((opt) => opt.trim().slice(0, 200)),
      correctIndex: Math.max(0, Math.min(3, Math.floor(data.correctIndex))),
      explanation: data.explanation.trim().slice(0, 800),
      isFreeTier: Boolean(data.isFreeTier),
      status: data.status,
      totalAttempts: 0,
      wrongAttempts: 0,
      createdBy: adminUid,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    };
    attachOptionalVisualFields(payload, data);
    await setDoc(doc(db, 'questions', data.id), payload);
    const nextVersion = await bumpQuestionsVersion(adminUid);
    return { created: true, deletedDuplicates, skippedDuplicates: 0, nextVersion };
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function createQuestionsBatchWithReportInDb(
  adminUid: string,
  items: Omit<Question, 'totalAttempts' | 'wrongAttempts' | 'createdBy' | 'createdAt' | 'updatedAt'>[],
): Promise<{ added: number; skippedDuplicates: number; deletedDuplicates: number }> {
  if (items.length === 0) {
    return { added: 0, skippedDuplicates: 0, deletedDuplicates: 0 };
  }
  try {
    const existing = await fetchAllQuestionsForAdmin();
    const { uniqueIncoming, skippedDuplicates, deleteExistingIds } = deduplicateIncomingQuestions(
      items,
      existing,
      DEFAULT_DEDUPE_THRESHOLD,
    );

    const deletedDuplicates = await deleteQuestionIdsInBatches(deleteExistingIds);

    let added = 0;
    const hasHeavyVisuals = uniqueIncoming.some(
      (item) =>
        Boolean(item.imageDataUrl) ||
        Boolean(item.imageSvg) ||
        Boolean(item.optionImages?.some(Boolean)) ||
        Boolean(item.optionSvgs?.some(Boolean)),
    );
    const chunkSize = hasHeavyVisuals ? 15 : 100;
    for (let i = 0; i < uniqueIncoming.length; i += chunkSize) {
      const slice = uniqueIncoming.slice(i, i + chunkSize);
      const batch = writeBatch(db);
      for (const data of slice) {
        const ref = doc(db, 'questions', data.id);
        const payload: Record<string, unknown> = {
          id: data.id,
          subject: data.subject,
          difficulty: data.difficulty,
          week: Math.max(1, Math.min(36, Math.floor(data.week))),
          grade: data.grade,
          topic: data.topic.trim().slice(0, 100),
          prompt: data.prompt.trim().slice(0, 600),
          options: data.options.map((opt) => opt.trim().slice(0, 200)),
          correctIndex: Math.max(0, Math.min(3, Math.floor(data.correctIndex))),
          explanation: data.explanation.trim().slice(0, 800),
          isFreeTier: Boolean(data.isFreeTier),
          status: data.status,
          totalAttempts: 0,
          wrongAttempts: 0,
          createdBy: adminUid,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        };
        attachOptionalVisualFields(payload, data);
        batch.set(ref, payload, { merge: false });
        added += 1;
      }
      await batch.commit();
    }

    if (added > 0 || deletedDuplicates > 0) {
      await bumpQuestionsVersion(adminUid);
    }
    return { added, skippedDuplicates, deletedDuplicates };
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, 'questions');
  }
}

export async function createQuestionsBatchInDb(
  adminUid: string,
  items: Omit<Question, 'totalAttempts' | 'wrongAttempts' | 'createdBy' | 'createdAt' | 'updatedAt'>[],
): Promise<number> {
  const res = await createQuestionsBatchWithReportInDb(adminUid, items);
  return res.added;
}

/** Restore missing questions from a JSON backup without modifying or deleting any existing records */
export async function restoreQuestionsFromBackupInDb(
  adminUid: string,
  items: Omit<Question, 'totalAttempts' | 'wrongAttempts' | 'createdBy' | 'createdAt' | 'updatedAt'>[],
): Promise<{ totalInFile: number; added: number; skippedExisting: number }> {
  if (items.length === 0) {
    return { totalInFile: 0, added: 0, skippedExisting: 0 };
  }
  try {
    const existing = await fetchAllQuestionsForAdmin({ forceRefresh: true });
    const existingIds = new Set(existing.map((q) => q.id));
    const promptIndex = existing.map((q) => normalizeForCompare(q.prompt)).filter(Boolean);

    const toRestore: Omit<
      Question,
      'totalAttempts' | 'wrongAttempts' | 'createdBy' | 'createdAt' | 'updatedAt'
    >[] = [];
    let skippedExisting = 0;

    for (const item of items) {
      if (existingIds.has(item.id)) {
        skippedExisting += 1;
        continue;
      }
      const norm = normalizeForCompare(item.prompt);
      const isDuplicatePrompt =
        Boolean(norm) &&
        promptIndex.some((existingNorm) => computePromptSimilarity(norm, existingNorm) >= DEFAULT_DEDUPE_THRESHOLD);
      if (isDuplicatePrompt) {
        skippedExisting += 1;
        continue;
      }
      toRestore.push(item);
      existingIds.add(item.id);
      if (norm) promptIndex.push(norm);
    }

    let added = 0;
    const hasHeavyVisuals = toRestore.some(
      (item) =>
        Boolean(item.imageDataUrl) ||
        Boolean(item.imageSvg) ||
        Boolean(item.optionImages?.some(Boolean)) ||
        Boolean(item.optionSvgs?.some(Boolean)),
    );
    const chunkSize = hasHeavyVisuals ? 15 : 100;
    for (let i = 0; i < toRestore.length; i += chunkSize) {
      const slice = toRestore.slice(i, i + chunkSize);
      const batch = writeBatch(db);
      for (const data of slice) {
        const ref = doc(db, 'questions', data.id);
        const payload: Record<string, unknown> = {
          id: data.id,
          subject: data.subject,
          difficulty: data.difficulty,
          week: Math.max(1, Math.min(36, Math.floor(data.week))),
          grade: data.grade,
          topic: data.topic.trim().slice(0, 100),
          prompt: data.prompt.trim().slice(0, 600),
          options: data.options.map((opt) => opt.trim().slice(0, 200)),
          correctIndex: Math.max(0, Math.min(3, Math.floor(data.correctIndex))),
          explanation: data.explanation.trim().slice(0, 800),
          isFreeTier: Boolean(data.isFreeTier),
          status: data.status,
          totalAttempts: 0,
          wrongAttempts: 0,
          createdBy: adminUid,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        };
        attachOptionalVisualFields(payload, data);
        batch.set(ref, payload, { merge: false });
        added += 1;
      }
      await batch.commit();
    }

    if (added > 0) {
      await bumpQuestionsVersion(adminUid);
    }
    return {
      totalInFile: items.length,
      added,
      skippedExisting,
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, 'questions');
  }
}

export async function updateQuestionInDb(
  id: string,
  data: Partial<Omit<Question, 'id' | 'createdBy' | 'createdAt' | 'updatedAt'>>,
  adminUid?: string,
): Promise<number> {
  const path = `questions/${id}`;
  try {
    const clean: Record<string, unknown> = { updatedAt: serverTimestamp() };
    if (data.subject !== undefined) clean.subject = data.subject;
    if (data.difficulty !== undefined) clean.difficulty = data.difficulty;
    if (data.week !== undefined) clean.week = Math.max(1, Math.min(36, Math.floor(data.week)));
    if (data.grade !== undefined) clean.grade = data.grade;
    if (data.topic !== undefined) clean.topic = data.topic.trim().slice(0, 100);
    if (data.prompt !== undefined) clean.prompt = data.prompt.trim().slice(0, 600);
    if (data.options !== undefined) clean.options = data.options.map((o) => o.trim().slice(0, 200));
    if (data.correctIndex !== undefined) clean.correctIndex = Math.max(0, Math.min(3, Math.floor(data.correctIndex)));
    if (data.explanation !== undefined) clean.explanation = data.explanation.trim().slice(0, 800);
    if (data.isFreeTier !== undefined) clean.isFreeTier = Boolean(data.isFreeTier);
    if (data.status !== undefined) clean.status = data.status;
    attachOptionalVisualFields(clean, data);

    await updateDoc(doc(db, 'questions', id), clean);
    return await bumpQuestionsVersion(adminUid);
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function deleteQuestionInDb(id: string, adminUid?: string): Promise<number> {
  const path = `questions/${id}`;
  try {
    await deleteDoc(doc(db, 'questions', id));
    return await bumpQuestionsVersion(adminUid);
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function seedStarterQuestionsToDb(
  adminUid: string,
  onProgress?: (done: number, total: number) => void,
): Promise<number> {
  try {
    const [existing, starterQuestions] = await Promise.all([
      fetchAllQuestionsForAdmin(),
      loadAllStarterQuestions(),
    ]);
    const { uniqueIncoming, deleteExistingIds } = deduplicateIncomingQuestions(
      starterQuestions,
      existing,
      DEFAULT_DEDUPE_THRESHOLD,
    );
    const deletedDuplicates = await deleteQuestionIdsInBatches(deleteExistingIds);

    let added = 0;
    const chunkSize = 50;
    for (let i = 0; i < uniqueIncoming.length; i += chunkSize) {
      const slice = uniqueIncoming.slice(i, i + chunkSize);
      const batch = writeBatch(db);
      for (const q of slice) {
        const ref = doc(db, 'questions', q.id);
        batch.set(
          ref,
          {
            ...q,
            createdBy: adminUid,
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          },
          { merge: false },
        );
        added += 1;
      }
      await batch.commit();
      onProgress?.(added, uniqueIncoming.length);
    }
    if (added > 0 || deletedDuplicates > 0) {
      await bumpQuestionsVersion(adminUid);
    }
    return added;
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, 'questions');
  }
}

export async function fetchLeaderboard(opts?: {
  forceRefresh?: boolean;
}): Promise<LeaderboardEntry[]> {
  if (!isFirebaseConfigured || !db) return [];
  if (!opts?.forceRefresh) {
    const cached = readTtlCache<LeaderboardEntry[]>(CACHE_LEADERBOARD_KEY, CACHE_TTL_15_MIN);
    if (cached) return cached;
  }
  try {
    const q = query(
      collection(db, 'leaderboard'),
      where('xp', '>=', 0),
      orderBy('xp', 'desc'),
      limit(LEADERBOARD_QUERY_LIMIT),
    );
    const snap = await getDocs(q);
    const items = snap.docs.map((d) => d.data() as LeaderboardEntry);
    writeTtlCache(CACHE_LEADERBOARD_KEY, items);
    return items;
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, 'leaderboard');
  }
}

export async function fetchStudentsForAdmin(opts?: {
  forceRefresh?: boolean;
}): Promise<UserProfile[]> {
  if (!isFirebaseConfigured || !db) return [];
  if (!opts?.forceRefresh) {
    const cached = readTtlCache<UserProfile[]>(CACHE_STUDENTS_KEY, CACHE_TTL_15_MIN);
    if (cached) return cached;
  }
  try {
    const q = query(collection(db, 'users'), limit(100));
    const snap = await getDocs(q);
    const items = snap.docs.map((d) => d.data() as UserProfile);
    writeTtlCache(CACHE_STUDENTS_KEY, items);
    return items;
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, 'users');
  }
}

export async function fetchUserSessions(uid: string): Promise<SessionRecord[]> {
  if (!isFirebaseConfigured || !db) return [];
  try {
    const q = query(
      collection(db, 'sessions'),
      where('userId', '==', uid),
      orderBy('createdAt', 'desc'),
      limit(20),
    );
    const snap = await getDocs(q);
    return snap.docs.map((d) => d.data() as SessionRecord);
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, 'sessions');
  }
}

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
  void email;
  void grantedBy;
  const safeUid = uid.trim();
  const path = `admins/${safeUid}`;
  try {
    await setDoc(doc(db, 'admins', safeUid), {
      uid: safeUid,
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
