import { useCallback, useEffect, useRef, useState } from 'react';
import type { User } from 'firebase/auth';
import type {
  AppView,
  HomeTab,
  LeaderboardEntry,
  Question,
  QuestionReport,
  ReportStatus,
  Subject,
  UserProfile,
} from '../types.ts';
import type { SessionLaunchConfig } from '../components/DailySessionView.tsx';
import {
  createQuestionInDb,
  createQuestionsBatchWithReportInDb,
  deduplicateQuestionsInDb,
  deleteQuestionInDb,
  deleteQuestionReportInDb,
  fetchAllQuestionsForAdmin,
  fetchLeaderboard,
  fetchPublishedQuestions,
  fetchQuestionReportsForAdmin,
  fetchStudentsForAdmin,
  fetchSystemMetadata,
  patchCachedQuestions,
  readCachedQuestions,
  restoreQuestionsFromBackupInDb,
  seedStarterQuestionsToDb,
  setLiveActivityEnabled,
  testConnection,
  updateQuestionInDb,
  updateQuestionReportStatusInDb,
  updateUserSubscriptionInDb,
  writeCachedQuestions,
} from '../lib/firebase.ts';
import { adminFetch } from '../lib/adminApi.ts';
import { SAMPLE_LEADERBOARD } from '../lib/seedData.ts';
import {
  hasLoadedAllStarterQuestions,
  hasLoadedSubjectQuestions,
  loadAllStarterQuestions,
  loadQuestionsBySubject,
} from '../lib/questions/index.ts';
import {
  DEFAULT_DEDUPE_THRESHOLD,
  deduplicateIncomingQuestions,
  findDuplicateQuestionGroups,
} from '../lib/questionDedupe.ts';

export function useQuestionsData() {
  const [questions, setQuestions] = useState<Question[]>(() => readCachedQuestions()?.questions || []);
  const questionsRef = useRef<Question[]>(questions);
  questionsRef.current = questions;
  const [questionsLoading, setQuestionsLoading] = useState(false);
  const loadingTasksRef = useRef(0);
  const remoteDbQuestionsRef = useRef<Question[]>([]);
  const remoteVersionRef = useRef<number | null>(null);
  const remoteUpdatedAtMsRef = useRef<number>(0);
  const allStarterHydratedRef = useRef(false);
  const activeSubjectOnlyRef = useRef<Subject | null>(null);

  const [leaderboard, setLeaderboard] = useState<LeaderboardEntry[]>(SAMPLE_LEADERBOARD);
  const [students, setStudents] = useState<UserProfile[]>([]);
  const [reports, setReports] = useState<QuestionReport[]>([]);
  const reportsRef = useRef<QuestionReport[]>(reports);
  reportsRef.current = reports;
  const [liveActivityEnabled, setLiveActivityEnabledState] = useState(true);

  useEffect(() => {
    testConnection();
  }, []);

  const mergeQuestionLists = useCallback((base: Question[], overrides: Question[]): Question[] => {
    const mergedMap = new Map<string, Question>();
    for (const q of base) mergedMap.set(q.id, q);
    for (const dq of overrides) mergedMap.set(dq.id, dq);
    return Array.from(mergedMap.values());
  }, []);

  const beginQuestionsLoad = useCallback(() => {
    loadingTasksRef.current += 1;
    setQuestionsLoading(true);
  }, []);

  const endQuestionsLoad = useCallback(() => {
    loadingTasksRef.current = Math.max(0, loadingTasksRef.current - 1);
    if (loadingTasksRef.current === 0) {
      setQuestionsLoading(false);
    }
  }, []);

  const ensureSubjectQuestionsLoaded = useCallback(
    async (subject: Subject): Promise<Question[]> => {
      if (allStarterHydratedRef.current) {
        return questionsRef.current;
      }
      const alreadyCached = hasLoadedSubjectQuestions(subject);
      if (!alreadyCached) beginQuestionsLoad();
      try {
        const subjectList = await loadQuestionsBySubject(subject);
        if (allStarterHydratedRef.current) {
          return questionsRef.current;
        }
        const merged = mergeQuestionLists(subjectList, remoteDbQuestionsRef.current);
        setQuestions((prev) => {
          const existing = prev.length > 0 ? prev : remoteDbQuestionsRef.current;
          return mergeQuestionLists(subjectList, existing);
        });
        return merged;
      } finally {
        if (!alreadyCached) endQuestionsLoad();
      }
    },
    [beginQuestionsLoad, endQuestionsLoad, mergeQuestionLists],
  );

  const ensureAllQuestionsLoaded = useCallback(
    async (adminFlagOverride?: boolean): Promise<Question[]> => {
      if (allStarterHydratedRef.current && hasLoadedAllStarterQuestions()) {
        return questionsRef.current;
      }
      const alreadyCached = hasLoadedAllStarterQuestions();
      if (!alreadyCached) beginQuestionsLoad();
      try {
        const starterList = await loadAllStarterQuestions();
        const dbList = remoteDbQuestionsRef.current;
        const mergedList = mergeQuestionLists(starterList, dbList);
        allStarterHydratedRef.current = true;
        activeSubjectOnlyRef.current = null;
        setQuestions(mergedList);
        if (remoteVersionRef.current !== null && dbList.length > 0) {
          writeCachedQuestions(
            mergedList,
            remoteVersionRef.current,
            Boolean(adminFlagOverride),
            remoteUpdatedAtMsRef.current,
          );
        }
        return mergedList;
      } finally {
        if (!alreadyCached) endQuestionsLoad();
      }
    },
    [beginQuestionsLoad, endQuestionsLoad, mergeQuestionLists],
  );

  const refreshPublicData = useCallback(
    async (adminFlag: boolean, forceRefresh = false) => {
      const cached = readCachedQuestions();
      let liveEnabled = true;
      try {
        // Single lightweight read (cached 12h) checks version, timestamp, and liveActivityEnabled together
        const remoteMeta = await fetchSystemMetadata({ forceRefresh });
        liveEnabled = remoteMeta.liveActivityEnabled;
        remoteVersionRef.current = remoteMeta.questionsVersion;
        remoteUpdatedAtMsRef.current = remoteMeta.updatedAtMs;
        setLiveActivityEnabledState(liveEnabled);

        const versionMatches = cached !== null && cached.version === remoteMeta.questionsVersion;
        const timestampFresh =
          cached !== null &&
          (remoteMeta.updatedAtMs === 0 || cached.remoteUpdatedAtMs >= remoteMeta.updatedAtMs);
        const scopeMatches = cached !== null && (!adminFlag || cached.isAdminScope);

        const canUseCachedQuestions =
          !forceRefresh && cached !== null && scopeMatches && versionMatches && (cached.isFresh || timestampFresh);

        if (canUseCachedQuestions && cached) {
          remoteDbQuestionsRef.current = cached.questions;
          if (cached.questions.length > 100) {
            allStarterHydratedRef.current = true;
          }
          setQuestions(cached.questions);
          if (!cached.isFresh) {
            // Refresh local TTL timestamp without re-downloading any question documents
            writeCachedQuestions(
              cached.questions,
              remoteMeta.questionsVersion,
              adminFlag,
              remoteMeta.updatedAtMs,
            );
          }
        } else {
          const preferIndexedDbCache = !forceRefresh && versionMatches;
          const dbQuestions = adminFlag
            ? await fetchAllQuestionsForAdmin({ forceRefresh, preferIndexedDbCache })
            : await fetchPublishedQuestions({ forceRefresh, preferIndexedDbCache });
          remoteDbQuestionsRef.current = dbQuestions;
          if (allStarterHydratedRef.current || forceRefresh) {
            const starterList = await loadAllStarterQuestions();
            const mergedList = mergeQuestionLists(starterList, dbQuestions);
            allStarterHydratedRef.current = true;
            setQuestions(mergedList);
            writeCachedQuestions(
              mergedList,
              remoteMeta.questionsVersion,
              adminFlag,
              remoteMeta.updatedAtMs,
            );
          } else if (dbQuestions.length > 0) {
            setQuestions(dbQuestions);
            // Persist even before full starter hydration so repeat reloads stay at 0 collection reads
            writeCachedQuestions(
              dbQuestions,
              remoteMeta.questionsVersion,
              adminFlag,
              remoteMeta.updatedAtMs,
            );
          }
        }
      } catch {
        if (cached && cached.questions.length > 0) {
          remoteDbQuestionsRef.current = cached.questions;
          if (cached.questions.length > 100) {
            allStarterHydratedRef.current = true;
          }
          setQuestions(cached.questions);
        }
      }

      try {
        const dbBoard = await fetchLeaderboard({ forceRefresh });
        if (dbBoard.length > 0) {
          const existingIds = new Set(dbBoard.map((b) => b.userId));
          const merged = [
            ...dbBoard,
            ...SAMPLE_LEADERBOARD.filter((s) => !existingIds.has(s.userId)),
          ].sort((a, b) => b.xp - a.xp);
          setLeaderboard(merged);
        }
      } catch {
        // Keep starter leaderboard snapshot
      }

      if (adminFlag) {
        const mergedMap = new Map<string, QuestionReport>();
        try {
          const dbReports = await fetchQuestionReportsForAdmin({ forceRefresh });
          for (const r of dbReports) {
            mergedMap.set(r.id, { ...r, source: 'firestore' });
          }
        } catch {
          // Keep server reports if Firestore read fails
        }
        try {
          const res = await adminFetch('/api/admin/reports');
          if (res.ok) {
            const payload = (await res.json().catch(() => null)) as {
              reports?: QuestionReport[];
            } | null;
            if (Array.isArray(payload?.reports)) {
              for (const sr of payload.reports) {
                const existing = mergedMap.get(sr.id);
                if (existing) {
                  mergedMap.set(sr.id, {
                    ...existing,
                    status: sr.status,
                    adminNote: sr.adminNote ?? existing.adminNote,
                    resolvedAt: sr.resolvedAt ?? existing.resolvedAt,
                    reporterTelegramId: sr.reporterTelegramId || existing.reporterTelegramId,
                  });
                } else {
                  mergedMap.set(sr.id, { ...sr, source: 'server' });
                }
              }
            }
          }
        } catch {
          // Keep Firestore reports if server API unavailable
        }
        if (mergedMap.size > 0) {
          const toMs = (raw: unknown): number => {
            if (typeof raw === 'number' && Number.isFinite(raw)) return raw;
            if (raw && typeof raw === 'object') {
              const o = raw as { toDate?: () => Date; seconds?: number };
              if (typeof o.toDate === 'function') {
                try {
                  return o.toDate().getTime();
                } catch {
                  return 0;
                }
              }
              if (typeof o.seconds === 'number') return o.seconds * 1000;
            }
            return 0;
          };
          const combined = Array.from(mergedMap.values()).sort(
            (a, b) => toMs(b.createdAt) - toMs(a.createdAt),
          );
          setReports(combined);
        }
      }
    },
    [mergeQuestionLists],
  );

  const loadAdminStudents = useCallback(async () => {
    try {
      const allStudents = await fetchStudentsForAdmin();
      setStudents(allStudents);
    } catch {
      // ignore silently if admin list unavailable
    }
  }, []);

  const clearStudents = useCallback(() => {
    setStudents([]);
    setReports([]);
  }, []);

  const setActiveSubjectOnly = useCallback((subject: Subject) => {
    activeSubjectOnlyRef.current = subject;
  }, []);

  const handleEnsureSessionQuestions = useCallback(
    async (subject: Subject | 'aralash', isAdmin: boolean): Promise<Question[]> => {
      if (subject === 'aralash') {
        return ensureAllQuestionsLoaded(isAdmin);
      }
      activeSubjectOnlyRef.current = subject;
      return ensureSubjectQuestionsLoaded(subject);
    },
    [ensureAllQuestionsLoaded, ensureSubjectQuestionsLoaded],
  );

  const createAdminHandlers = useCallback(
    (deps: {
      authUser: User | null;
      isAdmin: boolean;
      userProfile: UserProfile | null;
      setUserProfile: React.Dispatch<React.SetStateAction<UserProfile | null>>;
    }) => {
      const { authUser, isAdmin, userProfile, setUserProfile } = deps;

      const handleUpdateReportStatus = async (
        reportId: string,
        status: ReportStatus,
        adminNote?: string,
      ) => {
        const existing = reportsRef.current.find((r) => r.id === reportId);
        setReports((prev) =>
          prev.map((r) =>
            r.id === reportId
              ? {
                  ...r,
                  status,
                  ...(adminNote !== undefined ? { adminNote } : {}),
                  resolvedAt: status === 'open' ? null : Date.now(),
                }
              : r,
          ),
        );
        if (authUser && isAdmin) {
          try {
            await adminFetch(`/api/admin/reports/${encodeURIComponent(reportId)}`, {
              method: 'PATCH',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({
                status,
                ...(adminNote !== undefined ? { adminNote } : {}),
                ...(existing
                  ? {
                      questionId: existing.questionId,
                      questionPrompt: existing.questionPrompt,
                      subject: existing.subject,
                      reason: existing.reason,
                      note: existing.note,
                      reporterUid: existing.reporterUid,
                      reporterName: existing.reporterName,
                      reporterTelegramId: existing.reporterTelegramId || '',
                    }
                  : {}),
              }),
            });
          } catch {
            // Best-effort server status & Telegram notification sync
          }
          if (existing?.source !== 'server') {
            try {
              await updateQuestionReportStatusInDb(reportId, status);
            } catch {
              // Report may only exist on server
            }
          }
          await refreshPublicData(true, true);
        }
      };

      const handleDeleteReport = async (reportId: string) => {
        const existing = reportsRef.current.find((r) => r.id === reportId);
        setReports((prev) => prev.filter((r) => r.id !== reportId));
        if (authUser && isAdmin) {
          try {
            await adminFetch(`/api/admin/reports/${encodeURIComponent(reportId)}`, {
              method: 'DELETE',
            });
          } catch {
            // Best-effort server delete
          }
          if (existing?.source !== 'server') {
            try {
              await deleteQuestionReportInDb(reportId);
            } catch {
              // Report may only exist on server
            }
          }
        }
      };

      const handleSeedQuestions = async (onProgress?: (done: number, total: number) => void) => {
        if (!authUser || !isAdmin) return 0;
        const count = await seedStarterQuestionsToDb(authUser.uid, onProgress);
        await refreshPublicData(true, true);
        return count;
      };

      const handleCreateQuestion = async (
        q: Omit<Question, 'totalAttempts' | 'wrongAttempts' | 'createdBy' | 'createdAt' | 'updatedAt'>,
      ) => {
        if (authUser && isAdmin) {
          const res = await createQuestionInDb(authUser.uid, q);
          if (!res.created) {
            throw new Error(
              'Takrorlangan savol: bazada bu savolga 85%+ o‘xshash savol allaqachon mavjud. Qayta qo‘shish o‘tkazib yuborildi.',
            );
          }
          const createdItem: Question = {
            ...q,
            totalAttempts: 0,
            wrongAttempts: 0,
            createdBy: authUser.uid,
          };
          remoteDbQuestionsRef.current = [createdItem, ...remoteDbQuestionsRef.current];
          setQuestions((prev) => [createdItem, ...prev.filter((item) => item.id !== createdItem.id)]);
          const resolvedVersion = res.nextVersion ?? (remoteVersionRef.current ?? 1) + 1;
          patchCachedQuestions(
            (items) => [createdItem, ...items.filter((item) => item.id !== createdItem.id)],
            resolvedVersion,
            true,
          );
          remoteVersionRef.current = resolvedVersion;
          return;
        }
        const dedup = deduplicateIncomingQuestions([q], questions, DEFAULT_DEDUPE_THRESHOLD);
        const deleteSet = new Set(dedup.deleteExistingIds);
        const cleanedPrev = deleteSet.size > 0 ? questions.filter((item) => !deleteSet.has(item.id)) : questions;
        if (dedup.uniqueIncoming.length === 0) {
          if (deleteSet.size > 0) setQuestions(cleanedPrev);
          throw new Error(
            'Takrorlangan savol: bazada bu savolga 85%+ o‘xshash savol allaqachon mavjud. Qayta qo‘shish o‘tkazib yuborildi.',
          );
        }
        const localQ: Question = {
          ...dedup.uniqueIncoming[0],
          totalAttempts: 0,
          wrongAttempts: 0,
          createdBy: 'local_preview',
        };
        setQuestions([localQ, ...cleanedPrev]);
      };

      const handleCreateQuestionsBatch = async (
        items: Omit<Question, 'totalAttempts' | 'wrongAttempts' | 'createdBy' | 'createdAt' | 'updatedAt'>[],
      ): Promise<number> => {
        if (items.length === 0) return 0;
        if (authUser && isAdmin) {
          const res = await createQuestionsBatchWithReportInDb(authUser.uid, items);
          await refreshPublicData(true, true);
          return res.added;
        }
        const dedup = deduplicateIncomingQuestions(items, questions, DEFAULT_DEDUPE_THRESHOLD);
        const deleteSet = new Set(dedup.deleteExistingIds);
        const cleanedPrev = deleteSet.size > 0 ? questions.filter((item) => !deleteSet.has(item.id)) : questions;
        const localItems: Question[] = dedup.uniqueIncoming.map((q) => ({
          ...q,
          totalAttempts: 0,
          wrongAttempts: 0,
          createdBy: 'local_preview',
        }));
        setQuestions([...localItems, ...cleanedPrev]);
        return localItems.length;
      };

      const handleDeduplicateQuestions = async (): Promise<{
        scanned: number;
        kept: number;
        deleted: number;
      }> => {
        if (authUser && isAdmin) {
          const res = await deduplicateQuestionsInDb(authUser.uid);
          await refreshPublicData(true, true);
          return res;
        }
        const { keepIds, deleteIds } = findDuplicateQuestionGroups(questions, DEFAULT_DEDUPE_THRESHOLD);
        if (deleteIds.length > 0) {
          const deleteSet = new Set(deleteIds);
          setQuestions((prev) => prev.filter((q) => !deleteSet.has(q.id)));
        }
        return {
          scanned: questions.length,
          kept: keepIds.length,
          deleted: deleteIds.length,
        };
      };

      const handleFetchAllQuestionsForBackup = async (): Promise<Question[]> => {
        if (authUser && isAdmin) {
          const fresh = await fetchAllQuestionsForAdmin({ forceRefresh: true });
          setQuestions(fresh);
          return fresh;
        }
        return questions;
      };

      const handleRestoreBackup = async (
        items: Omit<Question, 'totalAttempts' | 'wrongAttempts' | 'createdBy' | 'createdAt' | 'updatedAt'>[],
      ): Promise<{ totalInFile: number; added: number; skippedExisting: number }> => {
        if (authUser && isAdmin) {
          const res = await restoreQuestionsFromBackupInDb(authUser.uid, items);
          if (res.added > 0) {
            await refreshPublicData(true, true);
          }
          return res;
        }
        const existingIds = new Set(questions.map((q) => q.id));
        const toAdd: Question[] = [];
        let skippedExisting = 0;
        for (const item of items) {
          if (existingIds.has(item.id)) {
            skippedExisting += 1;
            continue;
          }
          existingIds.add(item.id);
          toAdd.push({
            ...item,
            totalAttempts: 0,
            wrongAttempts: 0,
            createdBy: 'local_admin',
            createdAt: null,
            updatedAt: null,
          });
        }
        if (toAdd.length > 0) {
          setQuestions((prev) => [...toAdd, ...prev]);
        }
        return {
          totalInFile: items.length,
          added: toAdd.length,
          skippedExisting,
        };
      };

      const handleUpdateQuestion = async (
        id: string,
        data: Partial<Omit<Question, 'id' | 'createdBy' | 'createdAt' | 'updatedAt'>>,
      ) => {
        if (authUser && isAdmin) {
          const nextVersion = await updateQuestionInDb(id, data, authUser.uid);
          remoteDbQuestionsRef.current = remoteDbQuestionsRef.current.map((q) =>
            q.id === id ? { ...q, ...data } : q,
          );
          setQuestions((prev) => prev.map((q) => (q.id === id ? { ...q, ...data } : q)));
          patchCachedQuestions(
            (items) => items.map((q) => (q.id === id ? { ...q, ...data } : q)),
            nextVersion,
            true,
          );
          remoteVersionRef.current = nextVersion;
        } else {
          setQuestions((prev) => prev.map((q) => (q.id === id ? { ...q, ...data } : q)));
        }
      };

      const handleDeleteQuestion = async (id: string) => {
        if (authUser && isAdmin) {
          const nextVersion = await deleteQuestionInDb(id, authUser.uid);
          remoteDbQuestionsRef.current = remoteDbQuestionsRef.current.filter((q) => q.id !== id);
          setQuestions((prev) => prev.filter((q) => q.id !== id));
          patchCachedQuestions(
            (items) => items.filter((q) => q.id !== id),
            nextVersion,
            true,
          );
          remoteVersionRef.current = nextVersion;
        } else {
          setQuestions((prev) => prev.filter((q) => q.id !== id));
        }
      };

      const handleUpdateSubscription = async (
        uid: string,
        opts: {
          isPro: boolean;
          durationDays: 30 | 90 | 180 | 365 | 'unlimited' | 0;
          expiresAtOverride?: number | null;
          telegramChatId?: string;
        },
      ) => {
        if (authUser && isAdmin) {
          const updated = await updateUserSubscriptionInDb(uid, opts);
          setStudents((prev) => prev.map((s) => (s.uid === uid ? { ...s, ...updated } : s)));
          if (userProfile?.uid === uid) {
            setUserProfile((prev) => (prev ? { ...prev, ...updated } : null));
          }
        } else {
          const proExpiresAt = !opts.isPro
            ? null
            : opts.expiresAtOverride !== undefined
              ? opts.expiresAtOverride
              : opts.durationDays === 'unlimited'
                ? null
                : Date.now() + Number(opts.durationDays) * 24 * 60 * 60 * 1000;
          const plan: 'start' | 'pro' = opts.isPro ? 'pro' : 'start';
          setStudents((prev) =>
            prev.map((s) =>
              s.uid === uid
                ? {
                    ...s,
                    isPro: opts.isPro,
                    proExpiresAt,
                    isPremium: opts.isPro,
                    subscriptionEndDate: proExpiresAt,
                    plan,
                    ...(opts.telegramChatId ? { telegramChatId: opts.telegramChatId } : {}),
                  }
                : s,
            ),
          );
        }
      };

      const handleToggleLiveActivity = async (nextEnabled: boolean) => {
        const updated = await setLiveActivityEnabled(nextEnabled, authUser?.uid);
        setLiveActivityEnabledState(updated);
      };

      return {
        handleUpdateReportStatus,
        handleDeleteReport,
        handleSeedQuestions,
        handleCreateQuestion,
        handleCreateQuestionsBatch,
        handleDeduplicateQuestions,
        handleFetchAllQuestionsForBackup,
        handleRestoreBackup,
        handleUpdateQuestion,
        handleDeleteQuestion,
        handleUpdateSubscription,
        handleToggleLiveActivity,
      };
    },
    [questions, refreshPublicData],
  );

  return {
    questions,
    questionsLoading,
    leaderboard,
    students,
    reports,
    setReports,
    liveActivityEnabled,
    refreshPublicData,
    ensureSubjectQuestionsLoaded,
    ensureAllQuestionsLoaded,
    handleEnsureSessionQuestions,
    setActiveSubjectOnly,
    activeSubjectOnlyRef,
    loadAdminStudents,
    clearStudents,
    createAdminHandlers,
  };
}

export function useLazyQuestionLoader(params: {
  activeView: AppView;
  homeTab: HomeTab;
  isAdmin: boolean;
  sessionLaunch: SessionLaunchConfig | null;
  sessionSubMode: 'practice' | 'exam';
  activeSubjectOnlyRef: React.MutableRefObject<Subject | null>;
  ensureAllQuestionsLoaded: (adminFlagOverride?: boolean) => Promise<Question[]>;
  ensureSubjectQuestionsLoaded: (subject: Subject) => Promise<Question[]>;
}) {
  const {
    activeView,
    homeTab,
    isAdmin,
    sessionLaunch,
    sessionSubMode,
    activeSubjectOnlyRef,
    ensureAllQuestionsLoaded,
    ensureSubjectQuestionsLoaded,
  } = params;

  useEffect(() => {
    const needsFullBank =
      activeView === 'skilltree' ||
      activeView === 'analytics' ||
      activeView === 'arena' ||
      activeView === 'trainers' ||
      activeView === 'parent' ||
      activeView === 'admin' ||
      (activeView === 'home' && (homeTab === 'student' || homeTab === 'parent'));

    if (needsFullBank) {
      void ensureAllQuestionsLoaded(isAdmin);
      return;
    }

    if (activeView === 'session') {
      if (sessionSubMode === 'exam') {
        void ensureAllQuestionsLoaded(isAdmin);
        return;
      }
      const targetSubject = sessionLaunch?.preset?.subject;
      if (targetSubject && targetSubject !== 'aralash') {
        if (activeSubjectOnlyRef.current !== targetSubject) {
          activeSubjectOnlyRef.current = targetSubject;
        }
        void ensureSubjectQuestionsLoaded(targetSubject);
      } else if (sessionLaunch !== null || activeSubjectOnlyRef.current === null) {
        void ensureAllQuestionsLoaded(isAdmin);
      }
    }
  }, [
    activeView,
    homeTab,
    isAdmin,
    sessionLaunch,
    sessionSubMode,
    activeSubjectOnlyRef,
    ensureAllQuestionsLoaded,
    ensureSubjectQuestionsLoaded,
  ]);
}
