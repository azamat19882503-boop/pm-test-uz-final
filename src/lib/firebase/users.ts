import type { User } from 'firebase/auth';
import {
  collection,
  doc,
  getDoc,
  getDocs,
  limit,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  writeBatch,
} from 'firebase/firestore';
import type {
  LeaderboardEntry,
  QuestionAttempt,
  SessionRecord,
  UserGrade,
  UserProfile,
} from '../../types.ts';
import { getTodayDateKey } from '../gamification.ts';
import {
  CACHE_LEADERBOARD_KEY,
  CACHE_STUDENTS_KEY,
  CACHE_TTL_15_MIN,
  invalidateTtlCache,
  LEADERBOARD_QUERY_LIMIT,
  readTtlCache,
  upsertCachedLeaderboardEntry,
  writeTtlCache,
} from './cache.ts';
import {
  db,
  handleFirestoreError,
  isFirebaseConfigured,
  isUserAdminEmail,
  OperationType,
} from './core.ts';
import {
  fetchCollectionPaginated,
  STUDENTS_MAX_PAGES,
  STUDENTS_PAGE_SIZE,
} from './pagination.ts';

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
    const items = await fetchCollectionPaginated<UserProfile>({
      collectionName: 'users',
      pageSize: STUDENTS_PAGE_SIZE,
      maxPages: STUDENTS_MAX_PAGES,
    });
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
