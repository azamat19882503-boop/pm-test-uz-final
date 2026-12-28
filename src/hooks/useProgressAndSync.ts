import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type {
  OfflineReportPayload,
  OfflineSessionPayload,
  Question,
  QuestionAttempt,
  QuestionReport,
  ReportReason,
  Subject,
  UserProfile,
} from '../types.ts';
import {
  createQuestionReportInDb,
  persistBatchedXpUpdate,
  persistSessionProgress,
} from '../lib/firebase.ts';
import { computeNextStreak, getTodayDateKey } from '../lib/gamification.ts';
import {
  computePrognosticScore,
  computeSkillTreeProgress,
  computeTimeManagementAnalysis,
  getTargetIrtLevelFromTheta,
  IRT_META,
} from '../lib/skillTree.ts';
import {
  dedupeQueueById,
  type EcosystemLocalState,
  getDueErrorBankItems,
  hydratePendingFromIndexedDB,
  loadEcoState,
  recordSessionInEcoState,
  saveEcoState,
  useOnlineStatus,
} from '../lib/offlineSync.ts';
import { logExamAttemptToServer } from '../lib/adminTracker.ts';
import type { TelegramSession } from '../lib/telegramWebApp.ts';
import type { ServerSubStatus } from './useAppAuth.ts';

const LOCAL_STATE_KEY = 'pm_mentis_local_v1';
const PROGRESS_WRITE_DEBOUNCE_MS = 20_000;

export interface LocalProgress {
  xp: number;
  streak: number;
  lastSessionDate: string;
  lastActiveDate?: string;
  wrongIds: string[];
  completedIds: string[];
}

function loadLocalProgress(): LocalProgress {
  try {
    const raw = window.localStorage.getItem(LOCAL_STATE_KEY);
    if (!raw) {
      return { xp: 0, streak: 0, lastSessionDate: '', lastActiveDate: '', wrongIds: [], completedIds: [] };
    }
    const parsed = JSON.parse(raw);
    return {
      xp: Number(parsed.xp) || 0,
      streak: Number(parsed.streak) || 0,
      lastSessionDate: typeof parsed.lastSessionDate === 'string' ? parsed.lastSessionDate : '',
      lastActiveDate: typeof parsed.lastActiveDate === 'string' ? parsed.lastActiveDate : '',
      wrongIds: Array.isArray(parsed.wrongIds) ? parsed.wrongIds : [],
      completedIds: Array.isArray(parsed.completedIds) ? parsed.completedIds : [],
    };
  } catch {
    return { xp: 0, streak: 0, lastSessionDate: '', lastActiveDate: '', wrongIds: [], completedIds: [] };
  }
}

interface UseProgressAndSyncParams {
  questions: Question[];
  userProfile: UserProfile | null;
  setUserProfile: React.Dispatch<React.SetStateAction<UserProfile | null>>;
  telegramSession: TelegramSession | null;
  serverSubStatus: ServerSubStatus | null;
  isAdmin: boolean;
  refreshPublicData: (adminFlag: boolean, forceRefresh?: boolean) => Promise<void>;
  setReports: React.Dispatch<React.SetStateAction<QuestionReport[]>>;
}

export function useProgressAndSync({
  questions,
  userProfile,
  setUserProfile,
  telegramSession,
  serverSubStatus,
  isAdmin,
  refreshPublicData,
  setReports,
}: UseProgressAndSyncParams) {
  const online = useOnlineStatus();
  const [localProgress, setLocalProgress] = useState<LocalProgress>(() => loadLocalProgress());
  const [ecoState, setEcoState] = useState<EcosystemLocalState>(() => loadEcoState('guest'));
  const [syncingQueue, setSyncingQueue] = useState(false);
  const [syncedNoticeCount, setSyncedNoticeCount] = useState(0);
  const flushingRef = useRef(false);
  const pendingXpWriteRef = useRef<number | null>(null);
  const debounceTimerRef = useRef<number | null>(null);
  const latestProfileRef = useRef<UserProfile | null>(userProfile);
  latestProfileRef.current = userProfile;
  const onlineRef = useRef(online);
  onlineRef.current = online;

  const currentUid = userProfile?.uid || 'guest';

  const flushDebouncedProgress = useCallback(async () => {
    if (debounceTimerRef.current !== null) {
      window.clearTimeout(debounceTimerRef.current);
      debounceTimerRef.current = null;
    }
    const pendingXp = pendingXpWriteRef.current;
    const profile = latestProfileRef.current;
    if (pendingXp === null || !profile || !onlineRef.current) return;
    pendingXpWriteRef.current = null;
    try {
      await persistBatchedXpUpdate({
        profile,
        nextXp: pendingXp,
        lastActiveDate: new Date().toISOString(),
      });
    } catch {
      // Preserve pending XP for next debounce tick or session completion flush
      if (pendingXpWriteRef.current === null || pendingXp > pendingXpWriteRef.current) {
        pendingXpWriteRef.current = pendingXp;
      }
    }
  }, []);

  const scheduleDebouncedXpWrite = useCallback(
    (nextXp: number) => {
      pendingXpWriteRef.current = Math.max(pendingXpWriteRef.current ?? 0, nextXp);
      if (debounceTimerRef.current !== null) {
        window.clearTimeout(debounceTimerRef.current);
      }
      debounceTimerRef.current = window.setTimeout(() => {
        debounceTimerRef.current = null;
        void flushDebouncedProgress();
      }, PROGRESS_WRITE_DEBOUNCE_MS);
    },
    [flushDebouncedProgress],
  );

  useEffect(() => {
    const handleVisibilityChange = () => {
      if (document.visibilityState === 'hidden') {
        void flushDebouncedProgress();
      }
    };
    const handlePageHide = () => {
      void flushDebouncedProgress();
    };
    document.addEventListener('visibilitychange', handleVisibilityChange);
    window.addEventListener('pagehide', handlePageHide);
    return () => {
      document.removeEventListener('visibilitychange', handleVisibilityChange);
      window.removeEventListener('pagehide', handlePageHide);
      void flushDebouncedProgress();
    };
  }, [flushDebouncedProgress]);

  const updateEcoState = useCallback(
    (updater: (prev: EcosystemLocalState) => EcosystemLocalState) => {
      setEcoState((prev) => {
        const next = updater(prev);
        saveEcoState(currentUid, next);
        return next;
      });
    },
    [currentUid],
  );

  // Reload per-user ecoState when account switches and restore any orphaned IndexedDB queue items
  useEffect(() => {
    let active = true;
    const local = loadEcoState(currentUid);
    setEcoState(local);

    void hydratePendingFromIndexedDB(currentUid).then((idbQueue) => {
      if (!active || !idbQueue) return;
      if (idbQueue.pendingSessions.length === 0 && idbQueue.pendingReports.length === 0) return;

      setEcoState((prev) => {
        const mergedSessions = dedupeQueueById([...prev.pendingSessions, ...idbQueue.pendingSessions]);
        const mergedReports = dedupeQueueById([...prev.pendingReports, ...idbQueue.pendingReports]);
        if (
          mergedSessions.length === prev.pendingSessions.length &&
          mergedReports.length === prev.pendingReports.length
        ) {
          return prev;
        }
        const next = {
          ...prev,
          pendingSessions: mergedSessions,
          pendingReports: mergedReports,
        };
        saveEcoState(currentUid, next);
        return next;
      });
    });

    return () => {
      active = false;
    };
  }, [currentUid]);

  // Flush offline queue automatically when back online and signed in (mutex-locked to avoid double XP)
  const flushOfflineQueue = useCallback(async () => {
    if (!online || !userProfile || flushingRef.current) return;
    const pendingSessions = ecoState.pendingSessions;
    const pendingReports = ecoState.pendingReports;
    if (pendingSessions.length === 0 && pendingReports.length === 0) return;

    flushingRef.current = true;
    setSyncingQueue(true);
    const syncedSessionIds = new Set<string>();
    const syncedReportIds = new Set<string>();
    let workingProfile = userProfile;

    try {
      for (const s of pendingSessions) {
        try {
          const nextXp = workingProfile.xp + s.xpEarned;
          const nextStreak = computeNextStreak(workingProfile.lastSessionDate, workingProfile.streak);
          const nextBestStreak = Math.max(workingProfile.bestStreak, nextStreak);
          const newlyEarnedOwl = !workingProfile.goldenOwlEarned && nextStreak >= 7;
          const nextGoldenOwl = workingProfile.goldenOwlEarned || nextStreak >= 7;
          const nextMockTickets = workingProfile.mockTickets + (newlyEarnedOwl ? 1 : 0);

          const wrongSet = new Set([...s.wrongIds, ...workingProfile.wrongQuestionIds]);
          for (const cid of s.completedIds) wrongSet.delete(cid);
          const nextWrongIds = Array.from(wrongSet).slice(0, 50);
          const nextCompletedIds = Array.from(
            new Set([...s.completedIds, ...workingProfile.completedQuestionIds]),
          ).slice(0, 200);

          const sessionActiveIso = new Date(s.createdAtMs || Date.now()).toISOString();
          await persistSessionProgress({
            profile: workingProfile,
            nextXp,
            nextStreak,
            nextBestStreak,
            nextGoldenOwl,
            nextMockTickets,
            nextTotalAnswered: workingProfile.totalAnswered + s.totalCount,
            nextTotalCorrect: workingProfile.totalCorrect + s.correctCount,
            nextWrongIds,
            nextCompletedIds,
            lastActiveDate: sessionActiveIso,
            session: {
              id: s.id,
              userId: workingProfile.uid,
              subject: s.subject,
              correctCount: s.correctCount,
              totalCount: s.totalCount,
              xpEarned: s.xpEarned,
              durationSeconds: s.durationSeconds,
              dateKey: s.dateKey,
            },
            attempts: s.attempts.map((a) => ({ ...a, userId: workingProfile.uid })),
          });

          workingProfile = {
            ...workingProfile,
            xp: nextXp,
            streak: nextStreak,
            bestStreak: nextBestStreak,
            lastSessionDate: s.dateKey,
            lastActiveDate: sessionActiveIso,
            goldenOwlEarned: nextGoldenOwl,
            mockTickets: nextMockTickets,
            totalAnswered: workingProfile.totalAnswered + s.totalCount,
            totalCorrect: workingProfile.totalCorrect + s.correctCount,
            wrongQuestionIds: nextWrongIds,
            completedQuestionIds: nextCompletedIds,
          };
          syncedSessionIds.add(s.id);
        } catch {
          // Leave failed item in queue for next retry
        }
      }

      for (const r of pendingReports) {
        try {
          await createQuestionReportInDb({
            id: r.id,
            questionId: r.questionId,
            questionPrompt: r.questionPrompt,
            subject: r.subject,
            reason: r.reason,
            note: r.note,
            reporterUid: workingProfile.uid,
            reporterName: workingProfile.displayName,
          });
          syncedReportIds.add(r.id);
        } catch {
          // Leave failed report in queue
        }
      }

      if (syncedSessionIds.size > 0) {
        setUserProfile(workingProfile);
      }
      if (syncedSessionIds.size > 0 || syncedReportIds.size > 0) {
        updateEcoState((prev) => ({
          ...prev,
          pendingSessions: prev.pendingSessions.filter((x) => !syncedSessionIds.has(x.id)),
          pendingReports: prev.pendingReports.filter((x) => !syncedReportIds.has(x.id)),
        }));
        setSyncedNoticeCount(syncedSessionIds.size + syncedReportIds.size);
        if (syncedReportIds.size > 0 && isAdmin) {
          await refreshPublicData(true);
        }
      }
    } finally {
      flushingRef.current = false;
      setSyncingQueue(false);
    }
  }, [
    online,
    userProfile,
    setUserProfile,
    ecoState.pendingSessions,
    ecoState.pendingReports,
    updateEcoState,
    refreshPublicData,
    isAdmin,
  ]);

  useEffect(() => {
    if (online && userProfile && (ecoState.pendingSessions.length > 0 || ecoState.pendingReports.length > 0)) {
      void flushOfflineQueue();
    }
  }, [online, userProfile, ecoState.pendingSessions.length, ecoState.pendingReports.length, flushOfflineQueue]);

  const handleCompleteSession = async (result: {
    subject: Subject | 'aralash';
    correctCount: number;
    totalCount: number;
    xpEarned: number;
    durationSeconds: number;
    attempts: Omit<QuestionAttempt, 'createdAt'>[];
    wrongIds: string[];
    completedIds: string[];
    detailedEntries: { question: Question; isCorrect: boolean; durationSeconds: number }[];
  }) => {
    const today = getTodayDateKey();

    updateEcoState((prev) => recordSessionInEcoState(prev, result.detailedEntries));

    logExamAttemptToServer({
      studentName: userProfile?.displayName || 'Mehmon o‘quvchi',
      isGuest: !userProfile,
      section:
        result.subject === 'aralash'
          ? 'Aralash sinov'
          : result.subject === 'matematika'
            ? 'Matematika mashqi'
            : result.subject === 'mantiq'
              ? 'Mantiq mashqi'
              : 'Ingliz tili mashqi',
      grade: userProfile?.grade || '4-sinf',
      correctCount: result.correctCount,
      totalQuestions: result.totalCount,
      durationSeconds: result.durationSeconds,
    });

    const cleanAttempts = result.attempts.filter((a) => !a.questionId.startsWith('dyn_'));
    const sessionId = `ses_${Date.now()}`;

    if (userProfile && online) {
      // Cancel any pending debounced XP write since session persistence writes the authoritative total
      if (debounceTimerRef.current !== null) {
        window.clearTimeout(debounceTimerRef.current);
        debounceTimerRef.current = null;
      }
      const priorPendingXp = pendingXpWriteRef.current;
      const baseXp =
        priorPendingXp !== null ? Math.max(userProfile.xp, priorPendingXp) : userProfile.xp;
      pendingXpWriteRef.current = null;

      try {
        const nextXp = baseXp + result.xpEarned;
        const nextStreak = computeNextStreak(userProfile.lastSessionDate, userProfile.streak);
        const nextBestStreak = Math.max(userProfile.bestStreak, nextStreak);
        const newlyEarnedOwl = !userProfile.goldenOwlEarned && nextStreak >= 7;
        const nextGoldenOwl = userProfile.goldenOwlEarned || nextStreak >= 7;
        const nextMockTickets = userProfile.mockTickets + (newlyEarnedOwl ? 1 : 0);

        const nextWrongSet = new Set([...result.wrongIds, ...userProfile.wrongQuestionIds]);
        for (const cid of result.completedIds) nextWrongSet.delete(cid);
        const nextWrongIds = Array.from(nextWrongSet).slice(0, 50);
        const nextCompletedIds = Array.from(
          new Set([...result.completedIds, ...userProfile.completedQuestionIds]),
        ).slice(0, 200);

        const activeIso = new Date().toISOString();
        await Promise.race([
          persistSessionProgress({
            profile: userProfile,
            nextXp,
            nextStreak,
            nextBestStreak,
            nextGoldenOwl,
            nextMockTickets,
            nextTotalAnswered: userProfile.totalAnswered + result.totalCount,
            nextTotalCorrect: userProfile.totalCorrect + result.correctCount,
            nextWrongIds,
            nextCompletedIds,
            lastActiveDate: activeIso,
            session: {
              id: sessionId,
              userId: userProfile.uid,
              subject: result.subject,
              correctCount: result.correctCount,
              totalCount: result.totalCount,
              xpEarned: result.xpEarned,
              durationSeconds: result.durationSeconds,
              dateKey: today,
            },
            attempts: cleanAttempts.map((a) => ({ ...a, userId: userProfile.uid })),
          }),
          new Promise<never>((_, reject) => {
            window.setTimeout(() => reject(new Error('offline-timeout')), 8000);
          }),
        ]);

        setUserProfile({
          ...userProfile,
          xp: nextXp,
          streak: nextStreak,
          bestStreak: nextBestStreak,
          lastSessionDate: today,
          lastActiveDate: activeIso,
          goldenOwlEarned: nextGoldenOwl,
          mockTickets: nextMockTickets,
          totalAnswered: userProfile.totalAnswered + result.totalCount,
          totalCorrect: userProfile.totalCorrect + result.correctCount,
          wrongQuestionIds: nextWrongIds,
          completedQuestionIds: nextCompletedIds,
        });
        // Cached leaderboard row is updated in-place by persistSessionProgress (0 extra reads)
        return;
      } catch {
        // Restore any pending debounced Arena XP so it isn't lost on fallback
        if (priorPendingXp !== null) {
          pendingXpWriteRef.current = Math.max(pendingXpWriteRef.current ?? 0, priorPendingXp);
        }
        // Queue for automatic retry if network dropped or stalled mid-session
      }
    }

    if (userProfile) {
      const queuedSession: OfflineSessionPayload = {
        id: sessionId,
        subject: result.subject,
        correctCount: result.correctCount,
        totalCount: result.totalCount,
        xpEarned: result.xpEarned,
        durationSeconds: result.durationSeconds,
        dateKey: today,
        attempts: cleanAttempts,
        wrongIds: result.wrongIds,
        completedIds: result.completedIds,
        createdAtMs: Date.now(),
      };
      updateEcoState((prev) => ({
        ...prev,
        pendingSessions: dedupeQueueById([...prev.pendingSessions, queuedSession]),
      }));
    } else {
      const nextStreak = computeNextStreak(localProgress.lastSessionDate, localProgress.streak);
      const nextWrongSet = new Set([...result.wrongIds, ...localProgress.wrongIds]);
      for (const cid of result.completedIds) nextWrongSet.delete(cid);
      const next: LocalProgress = {
        xp: localProgress.xp + result.xpEarned,
        streak: nextStreak,
        lastSessionDate: today,
        lastActiveDate: new Date().toISOString(),
        wrongIds: Array.from(nextWrongSet).slice(0, 50),
        completedIds: Array.from(
          new Set([...result.completedIds, ...localProgress.completedIds]),
        ).slice(0, 200),
      };
      setLocalProgress(next);
      window.localStorage.setItem(LOCAL_STATE_KEY, JSON.stringify(next));
    }
  };

  const handleReportQuestion = useCallback(
    async (params: {
      question: Question;
      reason: ReportReason;
      note: string;
    }): Promise<'sent' | 'queued'> => {
      const reportId = `rep_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
      if (userProfile && online) {
        try {
          await createQuestionReportInDb({
            id: reportId,
            questionId: params.question.id,
            questionPrompt: params.question.prompt,
            subject: params.question.subject,
            reason: params.reason,
            note: params.note,
            reporterUid: userProfile.uid,
            reporterName: userProfile.displayName,
          });
          if (isAdmin) {
            await refreshPublicData(true);
          }
          return 'sent';
        } catch {
          // Fall through to offline queue
        }
      }

      const queued: OfflineReportPayload = {
        id: reportId,
        questionId: params.question.id,
        questionPrompt: params.question.prompt,
        subject: params.question.subject,
        reason: params.reason,
        note: params.note,
        createdAtMs: Date.now(),
      };
      updateEcoState((prev) => ({
        ...prev,
        pendingReports: [...prev.pendingReports, queued],
      }));
      setReports((prev) => [
        {
          id: reportId,
          questionId: params.question.id,
          questionPrompt: params.question.prompt,
          subject: params.question.subject,
          reason: params.reason,
          note: params.note,
          reporterUid: userProfile?.uid || 'guest_local',
          reporterName: userProfile?.displayName || 'Mehmon o‘quvchi',
          status: 'open',
        },
        ...prev,
      ]);
      return 'queued';
    },
    [userProfile, online, isAdmin, updateEcoState, refreshPublicData, setReports],
  );

  const handleAddArenaXp = useCallback(
    (earnedXp: number) => {
      if (earnedXp <= 0) return;
      if (userProfile) {
        setUserProfile((prev) => {
          if (!prev) return null;
          const nextXp = prev.xp + earnedXp;
          // Batch & debounce Firestore write (once every 20s instead of every mini-game answer)
          scheduleDebouncedXpWrite(nextXp);
          return { ...prev, xp: nextXp };
        });
      } else {
        setLocalProgress((prev) => {
          const next = { ...prev, xp: prev.xp + earnedXp };
          try {
            window.localStorage.setItem(LOCAL_STATE_KEY, JSON.stringify(next));
          } catch {
            // ignore storage errors
          }
          return next;
        });
      }
    },
    [userProfile, setUserProfile, scheduleDebouncedXpWrite],
  );

  const completedIds = userProfile ? userProfile.completedQuestionIds : localProgress.completedIds;
  const dueErrorsCount = useMemo(
    () => getDueErrorBankItems(ecoState.errorBank, false).length,
    [ecoState.errorBank],
  );
  const skillTreeSummary = useMemo(
    () => computeSkillTreeProgress(questions, ecoState.timings, completedIds),
    [questions, ecoState.timings, completedIds],
  );
  const timeDiagSummary = useMemo(
    () => computeTimeManagementAnalysis(ecoState.timings),
    [ecoState.timings],
  );
  const prognosticSummary = useMemo(
    () =>
      computePrognosticScore({
        timings: ecoState.timings,
        skillTree: skillTreeSummary,
        theta: ecoState.theta,
        totalAnsweredFallback: userProfile?.totalAnswered || localProgress.completedIds.length,
        totalCorrectFallback: userProfile?.totalCorrect || localProgress.completedIds.length,
      }),
    [ecoState.timings, skillTreeSummary, ecoState.theta, userProfile, localProgress.completedIds.length],
  );

  const displayedUserProfile = useMemo<UserProfile | null>(() => {
    if (userProfile) {
      const base: UserProfile =
        ecoState.pendingSessions.length === 0
          ? userProfile
          : (() => {
              let addedXp = 0;
              let addedAnswered = 0;
              let addedCorrect = 0;
              const wrongSet = new Set(userProfile.wrongQuestionIds);
              const completedSet = new Set(userProfile.completedQuestionIds);
              for (const s of ecoState.pendingSessions) {
                addedXp += s.xpEarned;
                addedAnswered += s.totalCount;
                addedCorrect += s.correctCount;
                for (const wid of s.wrongIds) wrongSet.add(wid);
                for (const cid of s.completedIds) {
                  wrongSet.delete(cid);
                  completedSet.add(cid);
                }
              }
              return {
                ...userProfile,
                xp: userProfile.xp + addedXp,
                totalAnswered: userProfile.totalAnswered + addedAnswered,
                totalCorrect: userProfile.totalCorrect + addedCorrect,
                wrongQuestionIds: Array.from(wrongSet).slice(0, 50),
                completedQuestionIds: Array.from(completedSet).slice(0, 200),
              };
            })();

      const serverActive = Boolean(
        serverSubStatus?.isPremium &&
          (!serverSubStatus.subscriptionEndDate || serverSubStatus.subscriptionEndDate > Date.now()),
      );
      if (serverActive) {
        const mergedEnd =
          serverSubStatus?.subscriptionEndDate ??
          base.subscriptionEndDate ??
          base.proExpiresAt ??
          null;
        return {
          ...base,
          isPro: true,
          isPremium: true,
          plan: 'pro',
          proExpiresAt: mergedEnd,
          subscriptionEndDate: mergedEnd,
          telegramChatId: serverSubStatus?.telegramChatId || base.telegramChatId,
        };
      }
      if (serverSubStatus?.telegramChatId && !base.telegramChatId) {
        return { ...base, telegramChatId: serverSubStatus.telegramChatId };
      }
      return base;
    }

    if (!telegramSession) return null;
    const isProActive = Boolean(
      telegramSession.isPro &&
        (!telegramSession.proExpiresAt || telegramSession.proExpiresAt > Date.now()),
    );
    return {
      uid: `tg_${telegramSession.telegramId}`,
      displayName: telegramSession.displayName,
      email: '',
      district: '',
      school: '',
      grade: '4-sinf',
      plan: isProActive ? 'pro' : 'start',
      role: 'student',
      xp: localProgress.xp,
      streak: localProgress.streak,
      bestStreak: localProgress.streak,
      lastSessionDate: localProgress.lastSessionDate,
      lastActiveDate: localProgress.lastActiveDate || '',
      goldenOwlEarned: false,
      mockTickets: 0,
      aiExplanationsUsedToday: 0,
      aiUsageDate: '',
      totalAnswered: localProgress.completedIds.length + localProgress.wrongIds.length,
      totalCorrect: localProgress.completedIds.length,
      wrongQuestionIds: localProgress.wrongIds,
      completedQuestionIds: localProgress.completedIds,
      isPro: isProActive,
      proExpiresAt: isProActive ? telegramSession.proExpiresAt : null,
      isPremium: isProActive,
      subscriptionEndDate: isProActive ? telegramSession.proExpiresAt : null,
      telegramChatId: telegramSession.telegramId,
    };
  }, [userProfile, ecoState.pendingSessions, telegramSession, localProgress, serverSubStatus]);

  const pendingSyncCount = ecoState.pendingSessions.length + ecoState.pendingReports.length;
  const telegramCode = useMemo(() => {
    if (displayedUserProfile?.uid) {
      return (
        displayedUserProfile.uid.replace(/[^A-Za-z0-9]/g, '').slice(0, 10).toUpperCase() ||
        'PMSTUDENT'
      );
    }
    return 'PMSTUDENT';
  }, [displayedUserProfile?.uid]);
  const currentIrtLevel = getTargetIrtLevelFromTheta(ecoState.theta);
  const irtLevelLabel = IRT_META[currentIrtLevel].shortLabel;
  const weakestTopicTitle = useMemo(() => {
    const practiced = skillTreeSummary.filter((n) => n.attempts > 0);
    if (practiced.length === 0) return 'Fazoviy shakllar';
    return [...practiced].sort((a, b) => a.masteryPercent - b.masteryPercent)[0].node.title;
  }, [skillTreeSummary]);

  return {
    online,
    localProgress,
    ecoState,
    syncingQueue,
    syncedNoticeCount,
    setSyncedNoticeCount,
    pendingSyncCount,
    flushOfflineQueue,
    handleCompleteSession,
    handleReportQuestion,
    handleAddArenaXp,
    flushDebouncedProgress,
    displayedUserProfile,
    completedIds,
    dueErrorsCount,
    skillTreeSummary,
    timeDiagSummary,
    prognosticSummary,
    telegramCode,
    currentIrtLevel,
    irtLevelLabel,
    weakestTopicTitle,
  };
}
