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
import { auth } from '../lib/firebase/core.ts';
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
import { getOrCreateVisitorId, logExamAttemptToServer } from '../lib/adminTracker.ts';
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

  const postReportToServer = useCallback(
    async (payload: {
      id: string;
      questionId: string;
      questionPrompt: string;
      subject: Subject;
      reason: ReportReason;
      note: string;
      reporterName?: string;
      telegramId?: string;
      visitorId?: string;
    }): Promise<boolean> => {
      try {
        const headers: Record<string, string> = { 'Content-Type': 'application/json' };
        if (auth?.currentUser && userProfile) {
          try {
            const token = await auth.currentUser.getIdToken();
            if (token) headers.Authorization = `Bearer ${token}`;
          } catch {
            // continue without Bearer header
          }
        }
        const res = await fetch('/api/reports', {
          method: 'POST',
          headers,
          body: JSON.stringify(payload),
        });
        return res.ok;
      } catch {
        return false;
      }
    },
    [userProfile],
  );

  // Flush offline queue automatically when back online (sessions require sign-in; reports work for all users)
  const flushOfflineQueue = useCallback(async () => {
    if (!online || flushingRef.current) return;
    const pendingSessions = userProfile ? ecoState.pendingSessions : [];
    const pendingReports = ecoState.pendingReports;
    if (pendingSessions.length === 0 && pendingReports.length === 0) return;

    flushingRef.current = true;
    setSyncingQueue(true);
    const syncedSessionIds = new Set<string>();
    const syncedReportIds = new Set<string>();
    let workingProfile = userProfile;

    try {
      if (workingProfile) {
        let sessionProfile: UserProfile = workingProfile;
        for (const s of pendingSessions) {
          try {
            const nextXp = sessionProfile.xp + s.xpEarned;
            const nextStreak = computeNextStreak(sessionProfile.lastSessionDate, sessionProfile.streak);
            const nextBestStreak = Math.max(sessionProfile.bestStreak, nextStreak);
            const newlyEarnedOwl = !sessionProfile.goldenOwlEarned && nextStreak >= 7;
            const nextGoldenOwl = sessionProfile.goldenOwlEarned || nextStreak >= 7;
            const nextMockTickets = sessionProfile.mockTickets + (newlyEarnedOwl ? 1 : 0);

            const wrongSet = new Set([...s.wrongIds, ...sessionProfile.wrongQuestionIds]);
            for (const cid of s.completedIds) wrongSet.delete(cid);
            const nextWrongIds = Array.from(wrongSet).slice(0, 50);
            const nextCompletedIds = Array.from(
              new Set([...s.completedIds, ...sessionProfile.completedQuestionIds]),
            ).slice(0, 200);

            const sessionActiveIso = new Date(s.createdAtMs || Date.now()).toISOString();
            await persistSessionProgress({
              profile: sessionProfile,
              nextXp,
              nextStreak,
              nextBestStreak,
              nextGoldenOwl,
              nextMockTickets,
              nextTotalAnswered: sessionProfile.totalAnswered + s.totalCount,
              nextTotalCorrect: sessionProfile.totalCorrect + s.correctCount,
              nextWrongIds,
              nextCompletedIds,
              lastActiveDate: sessionActiveIso,
              session: {
                id: s.id,
                userId: sessionProfile.uid,
                subject: s.subject,
                correctCount: s.correctCount,
                totalCount: s.totalCount,
                xpEarned: s.xpEarned,
                durationSeconds: s.durationSeconds,
                dateKey: s.dateKey,
              },
              attempts: s.attempts.map((a) => ({ ...a, userId: sessionProfile.uid })),
            });

            sessionProfile = {
              ...sessionProfile,
              xp: nextXp,
              streak: nextStreak,
              bestStreak: nextBestStreak,
              lastSessionDate: s.dateKey,
              lastActiveDate: sessionActiveIso,
              goldenOwlEarned: nextGoldenOwl,
              mockTickets: nextMockTickets,
              totalAnswered: sessionProfile.totalAnswered + s.totalCount,
              totalCorrect: sessionProfile.totalCorrect + s.correctCount,
              wrongQuestionIds: nextWrongIds,
              completedQuestionIds: nextCompletedIds,
            };
            syncedSessionIds.add(s.id);
          } catch {
            // Leave failed item in queue for next retry
          }
        }
        workingProfile = sessionProfile;
      }

      const fallbackVisitorId = getOrCreateVisitorId();
      for (const r of pendingReports) {
        try {
          const reporterName =
            workingProfile?.displayName ||
            r.reporterName ||
            telegramSession?.displayName ||
            'Mehmon o‘quvchi';
          const telegramId =
            r.reporterTelegramId ||
            telegramSession?.telegramId ||
            workingProfile?.telegramChatId ||
            undefined;
          const visitorId = r.visitorId || fallbackVisitorId;

          const sentToServer = await postReportToServer({
            id: r.id,
            questionId: r.questionId,
            questionPrompt: r.questionPrompt,
            subject: r.subject,
            reason: r.reason,
            note: r.note,
            reporterName,
            telegramId,
            visitorId,
          });

          let sentToFirestore = false;
          if (workingProfile) {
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
              sentToFirestore = true;
            } catch {
              // Server copy may still have succeeded
            }
          }

          if (sentToServer || sentToFirestore) {
            syncedReportIds.add(r.id);
          }
        } catch {
          // Leave failed report in queue
        }
      }

      if (workingProfile && syncedSessionIds.size > 0) {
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
    telegramSession,
    setUserProfile,
    ecoState.pendingSessions,
    ecoState.pendingReports,
    updateEcoState,
    refreshPublicData,
    isAdmin,
    postReportToServer,
  ]);

  useEffect(() => {
    if (
      online &&
      ((userProfile && ecoState.pendingSessions.length > 0) || ecoState.pendingReports.length > 0)
    ) {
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
      const visitorId = getOrCreateVisitorId();
      const reporterName =
        userProfile?.displayName || telegramSession?.displayName || 'Mehmon o‘quvchi';
      const telegramId =
        telegramSession?.telegramId || userProfile?.telegramChatId || undefined;
      const reporterUid =
        userProfile?.uid || (telegramId ? `tg_${telegramId}` : `visitor_${visitorId}`);

      if (online) {
        let firestoreOk = false;
        if (userProfile) {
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
            firestoreOk = true;
          } catch {
            // Fall back to server API
          }
        }

        const serverOk = await postReportToServer({
          id: reportId,
          questionId: params.question.id,
          questionPrompt: params.question.prompt,
          subject: params.question.subject,
          reason: params.reason,
          note: params.note,
          reporterName,
          telegramId,
          visitorId,
        });

        if (firestoreOk || serverOk) {
          window.dispatchEvent(new Event('pm-reports-updated'));
          if (isAdmin) {
            await refreshPublicData(true);
          }
          return 'sent';
        }
      }

      const queued: OfflineReportPayload = {
        id: reportId,
        questionId: params.question.id,
        questionPrompt: params.question.prompt,
        subject: params.question.subject,
        reason: params.reason,
        note: params.note,
        reporterUid,
        reporterName,
        reporterTelegramId: telegramId,
        visitorId,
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
          reporterUid,
          reporterName,
          reporterTelegramId: telegramId,
          status: 'open',
          source: 'server',
        },
        ...prev,
      ]);
      return 'queued';
    },
    [userProfile, telegramSession, online, isAdmin, updateEcoState, refreshPublicData, setReports, postReportToServer],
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

      const nowMs = Date.now();
      const serverDenied =
        serverSubStatus?.status === 'rejected' || serverSubStatus?.status === 'blocked';
      if (serverDenied) {
        return {
          ...base,
          isPro: false,
          isPremium: false,
          plan: 'start',
          proExpiresAt: null,
          subscriptionEndDate: null,
          telegramChatId: serverSubStatus?.telegramChatId || base.telegramChatId,
        };
      }
      const serverEndMs = serverSubStatus
        ? serverSubStatus.subscriptionEndDate
        : undefined;
      const serverActive = Boolean(
        serverSubStatus?.isPremium &&
          (serverEndMs === null ||
            serverEndMs === undefined ||
            serverEndMs > nowMs),
      );
      if (serverActive) {
        const mergedEnd =
          serverSubStatus?.subscriptionEndDate !== undefined
            ? serverSubStatus.subscriptionEndDate
            : (base.subscriptionEndDate ?? base.proExpiresAt ?? null);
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
      const verifiedTgEnd =
        telegramSession?.verified && telegramSession.isPro
          ? telegramSession.proExpiresAt
          : undefined;
      const verifiedTgActive = Boolean(
        telegramSession?.verified &&
          telegramSession.isPro &&
          (verifiedTgEnd === null ||
            (typeof verifiedTgEnd === 'number' && verifiedTgEnd > nowMs)),
      );
      if (verifiedTgActive && telegramSession) {
        return {
          ...base,
          isPro: true,
          isPremium: true,
          plan: 'pro',
          proExpiresAt: telegramSession.proExpiresAt ?? null,
          subscriptionEndDate: telegramSession.proExpiresAt ?? null,
          telegramChatId: base.telegramChatId || telegramSession.telegramId,
        };
      }
      if (serverSubStatus?.telegramChatId && !base.telegramChatId) {
        return { ...base, telegramChatId: serverSubStatus.telegramChatId };
      }
      return base;
    }

    if (!telegramSession) return null;
    const nowMs = Date.now();
    const matchesServerTg =
      serverSubStatus && serverSubStatus.telegramChatId === telegramSession.telegramId;
    const serverDeniedTg = Boolean(
      matchesServerTg &&
        (serverSubStatus?.status === 'rejected' || serverSubStatus?.status === 'blocked'),
    );
    const serverActiveTg = Boolean(
      matchesServerTg &&
        !serverDeniedTg &&
        serverSubStatus?.isPremium &&
        (serverSubStatus.subscriptionEndDate === null ||
          serverSubStatus.subscriptionEndDate > nowMs),
    );
    const localTgProActive = Boolean(
      !serverDeniedTg &&
        telegramSession.isPro &&
        (telegramSession.proExpiresAt === null || telegramSession.proExpiresAt > nowMs),
    );
    const isProActive = serverActiveTg || localTgProActive;
    const effectiveEndDate = serverActiveTg
      ? (serverSubStatus?.subscriptionEndDate ?? null)
      : localTgProActive
        ? telegramSession.proExpiresAt
        : null;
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
      proExpiresAt: isProActive ? effectiveEndDate : null,
      isPremium: isProActive,
      subscriptionEndDate: isProActive ? effectiveEndDate : null,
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
