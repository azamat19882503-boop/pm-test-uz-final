import { lazy, Suspense, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { onAuthStateChanged, type User } from 'firebase/auth';
import {
  BarChart3,
  BookOpen,
  Calculator,
  ClipboardCheck,
  Map as MapIcon,
  Swords,
  Users,
  Zap,
} from 'lucide-react';
import type {
  AppView,
  HomeTab,
  LeaderboardEntry,
  OfflineReportPayload,
  OfflineSessionPayload,
  Question,
  QuestionAttempt,
  QuestionReport,
  ReportReason,
  ReportStatus,
  Subject,
  UserGrade,
  UserProfile,
} from './types.ts';
import {
  auth,
  checkIsAdmin,
  createQuestionInDb,
  createQuestionsBatchWithReportInDb,
  createQuestionReportInDb,
  deduplicateQuestionsInDb,
  restoreQuestionsFromBackupInDb,
  deleteQuestionInDb,
  deleteQuestionReportInDb,
  ensureUserProfile,
  fetchAllQuestionsForAdmin,
  fetchLeaderboard,
  fetchLiveActivityEnabled,
  fetchPublishedQuestions,
  fetchQuestionReportsForAdmin,
  fetchQuestionsVersion,
  fetchStudentsForAdmin,
  persistSessionProgress,
  readCachedQuestions,
  recordAiExplanationUsage,
  seedStarterQuestionsToDb,
  setLiveActivityEnabled,
  signInWithGoogle,
  signOutUser,
  testConnection,
  updateQuestionInDb,
  updateQuestionReportStatusInDb,
  updateUserProfileInfo,
  updateUserSubscriptionInDb,
  writeCachedQuestions,
} from './lib/firebase.ts';
import { computeNextStreak, getTodayDateKey } from './lib/gamification.ts';
import type { PresetFilter } from './lib/curriculum.ts';
import {
  computePrognosticScore,
  computeSkillTreeProgress,
  computeTimeManagementAnalysis,
  getTargetIrtLevelFromTheta,
  IRT_META,
} from './lib/skillTree.ts';
import {
  dedupeQueueById,
  type EcosystemLocalState,
  getDueErrorBankItems,
  hydratePendingFromIndexedDB,
  loadEcoState,
  recordSessionInEcoState,
  saveEcoState,
  useOnlineStatus,
} from './lib/offlineSync.ts';
import { SAMPLE_LEADERBOARD } from './lib/seedData.ts';
import {
  hasLoadedAllStarterQuestions,
  hasLoadedSubjectQuestions,
  loadAllStarterQuestions,
  loadQuestionsBySubject,
} from './lib/questions/index.ts';
import {
  DEFAULT_DEDUPE_THRESHOLD,
  deduplicateIncomingQuestions,
  findDuplicateQuestionGroups,
} from './lib/questionDedupe.ts';
import { logExamAttemptToServer, trackVisit } from './lib/adminTracker.ts';
import { ErrorBoundary } from './components/ErrorBoundary.tsx';
import { Header } from './components/Header.tsx';
import { HomeView } from './components/HomeView.tsx';
import type { SessionLaunchConfig } from './components/DailySessionView.tsx';
import { OfflineStatusBar, PWAInstallButton } from './components/PWAWidgets.tsx';
import { ShareButton } from './components/ShareButton.tsx';
import { MobileBottomNav } from './components/MobileBottomNav.tsx';
import { LiveActivityPopup } from './components/LiveActivityPopup.tsx';
import { AuthModal } from './components/AuthModal.tsx';
import { SubscriptionModal } from './components/SubscriptionModal.tsx';
import { isUserSubscriptionActive, type PremiumFeatureInfo } from './lib/accessControl.ts';
import {
  buildGuestTelegramSession,
  getTelegramWebApp,
  initTelegramWebAppUi,
  isTelegramWebApp,
  loadStoredTelegramSession,
  saveStoredTelegramSession,
  type TelegramSession,
} from './lib/telegramWebApp.ts';

const SkillTreeView = lazy(() =>
  import('./components/SkillTreeView.tsx').then((m) => ({ default: m.SkillTreeView })),
);
const DailySessionView = lazy(() =>
  import('./components/DailySessionView.tsx').then((m) => ({ default: m.DailySessionView })),
);
const AnalyticsView = lazy(() =>
  import('./components/AnalyticsView.tsx').then((m) => ({ default: m.AnalyticsView })),
);
const ArenaView = lazy(() =>
  import('./components/ArenaView.tsx').then((m) => ({ default: m.ArenaView })),
);
const TrainersView = lazy(() =>
  import('./components/TrainersView.tsx').then((m) => ({ default: m.TrainersView })),
);
const RankingView = lazy(() =>
  import('./components/RankingView.tsx').then((m) => ({ default: m.RankingView })),
);
const AdminPanelView = lazy(() =>
  import('./components/AdminPanelView.tsx').then((m) => ({ default: m.AdminPanelView })),
);
const ParentStrategyView = lazy(() =>
  import('./components/ParentStrategyView.tsx').then((m) => ({ default: m.ParentStrategyView })),
);
const PrintLibrarySection = lazy(() =>
  import('./components/PrintLibrary.tsx').then((m) => ({ default: m.PrintLibrarySection })),
);
const UnifiedExamHub = lazy(() =>
  import('./components/UnifiedExamHub.tsx').then((m) => ({ default: m.UnifiedExamHub })),
);
import type { UnifiedExamMode } from './components/UnifiedExamHub.tsx';
const QuickHandbookView = lazy(() =>
  import('./components/QuickHandbookView.tsx').then((m) => ({ default: m.QuickHandbookView })),
);

function ViewLoadingFallback() {
  return (
    <div
      className="max-w-[1280px] mx-auto px-4 sm:px-6 lg:px-8 py-12"
      role="status"
      aria-live="polite"
    >
      <div className="rounded-3xl border border-[#D6E4F7] bg-white p-8 space-y-4 animate-pulse">
        <div className="h-6 w-56 rounded-xl bg-slate-200/80" />
        <div className="h-4 w-full max-w-md rounded-lg bg-slate-100" />
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4 pt-3">
          <div className="h-28 rounded-2xl bg-slate-100" />
          <div className="h-28 rounded-2xl bg-slate-100" />
          <div className="h-28 rounded-2xl bg-slate-100" />
        </div>
        <span className="sr-only">Bo‘lim yuklanmoqda...</span>
      </div>
    </div>
  );
}

const LOCAL_STATE_KEY = 'pm_mentis_local_v1';

interface LocalProgress {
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

export default function App() {
  const online = useOnlineStatus();
  const [activeView, setActiveView] = useState<AppView>('home');
  const [homeTab, setHomeTab] = useState<HomeTab>('home');
  const [authReady, setAuthReady] = useState(false);
  const [authUser, setAuthUser] = useState<User | null>(null);
  const [userProfile, setUserProfile] = useState<UserProfile | null>(null);
  const [telegramSession, setTelegramSession] = useState<TelegramSession | null>(() => loadStoredTelegramSession());
  const [serverSubStatus, setServerSubStatus] = useState<{
    isPremium: boolean;
    subscriptionEndDate: number | null;
    telegramChatId: string;
    status: string;
  } | null>(null);
  const [refreshingSubscription, setRefreshingSubscription] = useState(false);
  const [authModalOpen, setAuthModalOpen] = useState(false);
  const [globalSubModalOpen, setGlobalSubModalOpen] = useState(false);
  const [subModalFeature, setSubModalFeature] = useState<PremiumFeatureInfo | null>(null);
  const openSubscriptionModal = (info?: PremiumFeatureInfo) => {
    setSubModalFeature(info ?? null);
    setGlobalSubModalOpen(true);
  };
  const [inTelegramWebApp, setInTelegramWebApp] = useState<boolean>(() => isTelegramWebApp());
  useEffect(() => {
    setInTelegramWebApp(isTelegramWebApp());
  }, []);
  const [isAdmin, setIsAdmin] = useState(false);
  const [adminPinUnlocked, setAdminPinUnlocked] = useState<boolean>(() => {
    try {
      return window.sessionStorage.getItem('pm_admin_pin_unlocked_v1') === '1';
    } catch {
      return false;
    }
  });
  const [urlAdminMode] = useState<boolean>(() => {
    try {
      const param = new URLSearchParams(window.location.search).get('admin');
      return param === 'true' || param === '1';
    } catch {
      return false;
    }
  });
  const [pinModalOpen, setPinModalOpen] = useState(false);
  const [pinInput, setPinInput] = useState('');
  const [pinError, setPinError] = useState('');

  // Show the admin panel to verified admin emails, ?admin=true/?admin=1, or 2503 PIN unlock.
  const PREVIEW_AS_USER = false;
  const isAdminUnlocked = isAdmin || adminPinUnlocked || urlAdminMode;
  const showAdminUi = isAdminUnlocked && !PREVIEW_AS_USER;

  useEffect(() => {
    if (!showAdminUi && activeView === 'admin') {
      setActiveView('home');
    }
  }, [showAdminUi, activeView]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.ctrlKey && e.shiftKey && e.key.toLowerCase() === 'u') {
        e.preventDefault();
        setPinError('');
        setPinInput('');
        setPinModalOpen(true);
      } else if (e.key === 'Escape') {
        setPinModalOpen(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  useEffect(() => {
    window.scrollTo({ top: 0, behavior: 'auto' });
  }, [activeView]);

  useEffect(() => {
    const viewLabels: Record<string, { path: string; label: string }> = {
      home:
        homeTab === 'student'
          ? { path: '/oquvchi', label: 'O‘quvchi sahifasi' }
          : homeTab === 'parent'
            ? { path: '/ota-ona', label: 'Ota-ona sahifasi' }
            : homeTab === 'guide'
              ? { path: '/yoriqnoma', label: 'Yo‘riqnoma' }
              : { path: '/', label: 'Bosh sahifa' },
      skilltree: { path: '/mavzular', label: 'Bilimlar xaritasi' },
      session: { path: '/mashq', label: 'Mashq va Imtihon' },
      arena: { path: '/bellashuv', label: 'Bilimlar bellashuvi' },
      trainers: { path: '/trenajyor', label: 'Tezkor matematika va mantiq' },
      ranking: { path: '/reyting', label: 'Respublika reytingi' },
      analytics: { path: '/tahlil', label: 'Natija va vaqt tahlili' },
      parent: { path: '/ota-ona-kabinet', label: 'Ota-ona kabineti' },
      handbook: { path: '/qollanma', label: 'Tezkor elektron qo‘llanma' },
      admin: { path: '/admin', label: 'Ustoz boshqaruv paneli' },
    };
    const meta = viewLabels[activeView] || { path: `/${activeView}`, label: activeView };
    trackVisit({
      path: meta.path,
      label: meta.label,
      eventType: activeView === 'session' ? 'demo' : 'page',
      displayName: userProfile?.displayName || telegramSession?.displayName || '',
      telegramId: userProfile?.telegramChatId || telegramSession?.telegramId || '',
      subscriberStatus: userProfile?.isPro || telegramSession?.isPro ? 'active' : 'guest',
    });
  }, [
    activeView,
    homeTab,
    userProfile?.displayName,
    userProfile?.telegramChatId,
    userProfile?.isPro,
    telegramSession?.displayName,
    telegramSession?.telegramId,
    telegramSession?.isPro,
  ]);

  const handleTelegramSession = useCallback((session: TelegramSession) => {
    setTelegramSession(session);
    saveStoredTelegramSession(session);
    setAuthBannerError('');
    trackVisit({
      path: '/',
      label: 'Telegram kirish',
      eventType: 'bot',
      displayName: session.displayName,
      telegramId: session.telegramId,
      subscriberStatus: session.isPro ? 'active' : 'guest',
    });
  }, []);

  // Automatically detect Telegram Mini App (WebApp) and sign the user in seamlessly
  useEffect(() => {
    if (userProfile) return;
    let cancelled = false;
    let attempts = 0;

    const tryWebAppLogin = async () => {
      const wa = initTelegramWebAppUi() || getTelegramWebApp();
      if (!wa) {
        if (!cancelled && attempts < 4) {
          attempts += 1;
          window.setTimeout(() => void tryWebAppLogin(), 300);
        }
        return;
      }

      const initData = typeof wa.initData === 'string' ? wa.initData.trim() : '';
      const unsafeUser = wa.initDataUnsafe?.user;
      if (!initData && !unsafeUser?.id) return;

      if (initData) {
        try {
          const res = await fetch('/api/auth/telegram-webapp', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ initData }),
          });
          const data = await res.json().catch(() => null);
          if (cancelled) return;
          if (res.ok && data?.ok && data?.user) {
            handleTelegramSession(data.user as TelegramSession);
            return;
          }
          // Graceful non-privileged fallback when bot token is not configured yet
          if (res.status === 503 && unsafeUser?.id) {
            handleTelegramSession(buildGuestTelegramSession(unsafeUser));
            return;
          }
        } catch {
          if (!cancelled && unsafeUser?.id) {
            handleTelegramSession(buildGuestTelegramSession(unsafeUser));
          }
        }
        return;
      }

      if (!cancelled && unsafeUser?.id) {
        handleTelegramSession(buildGuestTelegramSession(unsafeUser));
      }
    };

    void tryWebAppLogin();
    return () => {
      cancelled = true;
    };
  }, [userProfile, handleTelegramSession]);

  const handlePinSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (pinInput.trim() === '2503') {
      setAdminPinUnlocked(true);
      try {
        window.sessionStorage.setItem('pm_admin_pin_unlocked_v1', '1');
      } catch {
        // ignore storage errors
      }
      setPinModalOpen(false);
      setPinInput('');
      setPinError('');
      setActiveView('admin');
    } else {
      setPinError('PIN-kod noto‘g‘ri. Qayta urinib ko‘ring.');
    }
  };

  const [questions, setQuestions] = useState<Question[]>(() => readCachedQuestions()?.questions || []);
  const [questionsLoading, setQuestionsLoading] = useState(false);
  const loadingTasksRef = useRef(0);
  const remoteDbQuestionsRef = useRef<Question[]>([]);
  const remoteVersionRef = useRef<number | null>(null);
  const allStarterHydratedRef = useRef(false);
  const activeSubjectOnlyRef = useRef<Subject | null>(null);
  const [leaderboard, setLeaderboard] = useState<LeaderboardEntry[]>(SAMPLE_LEADERBOARD);
  const [students, setStudents] = useState<UserProfile[]>([]);
  const [reports, setReports] = useState<QuestionReport[]>([]);
  const [liveActivityEnabled, setLiveActivityEnabledState] = useState(true);
  const [localProgress, setLocalProgress] = useState<LocalProgress>(() => loadLocalProgress());
  const [ecoState, setEcoState] = useState<EcosystemLocalState>(() => loadEcoState('guest'));
  const [syncingQueue, setSyncingQueue] = useState(false);
  const [syncedNoticeCount, setSyncedNoticeCount] = useState(0);
  const flushingRef = useRef(false);
  const [authBannerError, setAuthBannerError] = useState('');
  const [sessionLaunch, setSessionLaunch] = useState<SessionLaunchConfig | null>(null);
  const [sessionSubMode, setSessionSubMode] = useState<'practice' | 'exam'>('practice');
  const [examHubMode, setExamHubMode] = useState<UnifiedExamMode>('omr');
  const [skilltreeSubMode, setSkilltreeSubMode] = useState<'map' | 'handbook'>('map');
  const [projectorMode, setProjectorMode] = useState(false);
  const [mobileQuizActive, setMobileQuizActive] = useState(false);

  useEffect(() => {
    if (activeView !== 'session' && projectorMode) {
      setProjectorMode(false);
    }
    if (activeView !== 'session' && mobileQuizActive) {
      setMobileQuizActive(false);
    }
  }, [activeView, projectorMode, mobileQuizActive]);

  const handleSelectHomeTab = useCallback((tab: HomeTab) => {
    setHomeTab(tab);
    setActiveView('home');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }, []);

  const launchSession = useCallback((config: SessionLaunchConfig) => {
    if (config.mode === 'omr') {
      setExamHubMode('omr');
      setSessionSubMode('exam');
      setSessionLaunch(null);
      setActiveView('session');
      return;
    }
    setSessionSubMode('practice');
    setSessionLaunch(config);
    setActiveView('session');
  }, []);

  const currentUid = userProfile?.uid || 'guest';

  // Persist ecoState whenever it changes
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

  // Startup connection check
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
        return questions;
      }
      const alreadyCached = hasLoadedSubjectQuestions(subject);
      if (!alreadyCached) beginQuestionsLoad();
      try {
        const subjectList = await loadQuestionsBySubject(subject);
        if (allStarterHydratedRef.current) {
          return questions;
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
    [beginQuestionsLoad, endQuestionsLoad, mergeQuestionLists, questions],
  );

  const ensureAllQuestionsLoaded = useCallback(
    async (adminFlagOverride?: boolean): Promise<Question[]> => {
      if (allStarterHydratedRef.current && hasLoadedAllStarterQuestions()) {
        return questions;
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
          writeCachedQuestions(mergedList, remoteVersionRef.current, Boolean(adminFlagOverride));
        }
        return mergedList;
      } finally {
        if (!alreadyCached) endQuestionsLoad();
      }
    },
    [beginQuestionsLoad, endQuestionsLoad, mergeQuestionLists, questions],
  );

  const handleEnsureSessionQuestions = useCallback(
    async (subject: Subject | 'aralash'): Promise<Question[]> => {
      if (subject === 'aralash') {
        return ensureAllQuestionsLoaded(isAdmin);
      }
      activeSubjectOnlyRef.current = subject;
      return ensureSubjectQuestionsLoaded(subject);
    },
    [ensureAllQuestionsLoaded, ensureSubjectQuestionsLoaded, isAdmin],
  );

  // Load public questions using smart versioned localStorage cache, plus leaderboard & admin QA reports
  const refreshPublicData = useCallback(
    async (adminFlag: boolean, forceRefresh = false) => {
      const cached = readCachedQuestions();
      try {
        const hasFreshLocalCache =
          !forceRefresh &&
          cached !== null &&
          cached.isFresh &&
          (!adminFlag || cached.isAdminScope);

        if (hasFreshLocalCache && cached) {
          remoteVersionRef.current = cached.version;
          remoteDbQuestionsRef.current = cached.questions;
          allStarterHydratedRef.current = true;
          setQuestions(cached.questions);
        } else {
          const remoteVersion = await fetchQuestionsVersion({ forceRefresh });
          remoteVersionRef.current = remoteVersion;
          const canUseCache =
            !forceRefresh &&
            cached !== null &&
            cached.version === remoteVersion &&
            (!adminFlag || cached.isAdminScope);

          if (canUseCache && cached) {
            remoteDbQuestionsRef.current = cached.questions;
            allStarterHydratedRef.current = true;
            setQuestions(cached.questions);
            writeCachedQuestions(cached.questions, remoteVersion, adminFlag);
          } else {
            const dbQuestions = adminFlag
              ? await fetchAllQuestionsForAdmin({ forceRefresh })
              : await fetchPublishedQuestions({ forceRefresh });
            remoteDbQuestionsRef.current = dbQuestions;
            if (allStarterHydratedRef.current || forceRefresh) {
              const starterList = await loadAllStarterQuestions();
              const mergedList = mergeQuestionLists(starterList, dbQuestions);
              allStarterHydratedRef.current = true;
              setQuestions(mergedList);
              writeCachedQuestions(mergedList, remoteVersion, adminFlag);
            } else if (dbQuestions.length > 0) {
              setQuestions(dbQuestions);
            }
          }
        }
      } catch {
        if (cached && cached.questions.length > 0) {
          remoteDbQuestionsRef.current = cached.questions;
          allStarterHydratedRef.current = true;
          setQuestions(cached.questions);
        }
        // Defer starter question chunks until user opens a section that needs them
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

      try {
        const liveEnabled = await fetchLiveActivityEnabled({ forceRefresh });
        setLiveActivityEnabledState(liveEnabled);
      } catch {
        // Keep default live activity flag
      }

      if (adminFlag) {
        try {
          const dbReports = await fetchQuestionReportsForAdmin({ forceRefresh });
          setReports(dbReports);
        } catch {
          // Keep local QA list if unavailable
        }
      }
    },
    [mergeQuestionLists],
  );

  // Lazy-load starter question chunks only when the user visits a view/tab that needs them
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
    ensureAllQuestionsLoaded,
    ensureSubjectQuestionsLoaded,
  ]);

  useEffect(() => {
    const unsub = onAuthStateChanged(auth, async (user) => {
      setAuthUser(user);
      setAuthBannerError('');
      if (user) {
        try {
          const [profile, adminFlag] = await Promise.all([
            ensureUserProfile(user),
            checkIsAdmin(user),
          ]);
          setUserProfile(profile);
          setIsAdmin(adminFlag);
          await refreshPublicData(adminFlag);
          if (adminFlag) {
            try {
              const allStudents = await fetchStudentsForAdmin();
              setStudents(allStudents);
            } catch {
              // ignore silently if admin list unavailable
            }
          }
        } catch (err) {
          console.error('Auth hydration error:', err);
        }
      } else {
        setUserProfile(null);
        setIsAdmin(false);
        setStudents([]);
        await refreshPublicData(false);
      }
      setAuthReady(true);
    });
    return unsub;
  }, [refreshPublicData]);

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
        await refreshPublicData(isAdmin);
      }
    } finally {
      flushingRef.current = false;
      setSyncingQueue(false);
    }
  }, [online, userProfile, ecoState.pendingSessions, ecoState.pendingReports, updateEcoState, refreshPublicData, isAdmin]);

  useEffect(() => {
    if (online && userProfile && (ecoState.pendingSessions.length > 0 || ecoState.pendingReports.length > 0)) {
      void flushOfflineQueue();
    }
  }, [online, userProfile, ecoState.pendingSessions.length, ecoState.pendingReports.length, flushOfflineQueue]);

  const handleSignIn = async () => {
    setAuthBannerError('');
    try {
      await signInWithGoogle();
    } catch (err) {
      const code =
        typeof err === 'object' && err !== null && 'code' in err
          ? String((err as { code?: unknown }).code || '')
          : '';
      const rawMessage = err instanceof Error ? err.message : String(err);
      console.error('Google Sign-In error:', code || rawMessage, err);

      if (code === 'auth/popup-closed-by-user' || rawMessage.includes('popup-closed')) {
        setAuthBannerError("Kirish oynasi yopildi. Qayta urinib ko‘ring.");
      } else if (code === 'auth/cancelled-popup-request') {
        setAuthBannerError("Kirish oynasi bekor qilindi. «Kirish» tugmasini yana bir marta bosing.");
      } else if (code === 'auth/popup-blocked') {
        setAuthBannerError(
          "Brauzer Google kirish oynasini blokladi. Manzil satridan pop-up oynalarga ruxsat bering yoki saytni alohida tabda ochib kiring.",
        );
      } else if (code === 'auth/unauthorized-domain') {
        const host = typeof window !== 'undefined' ? window.location.hostname : '';
        setAuthBannerError(
          `Bu domen (${host}) Firebase ruxsat berilgan domenlar ro‘yxatida yo‘q (${code}). Firebase Console → Authentication → Settings → Authorized domains bo‘limiga shu domenni qo‘shing.`,
        );
      } else if (code === 'auth/operation-not-allowed') {
        setAuthBannerError(
          "Firebase Console’da Google kirish usuli yoqilmagan (auth/operation-not-allowed). Authentication → Sign-in method → Google bo‘limidan yoqing.",
        );
      } else if (code === 'auth/network-request-failed') {
        setAuthBannerError("Internet bilan bog‘lanishda xatolik. Tarmoqni tekshirib qayta urinib ko‘ring.");
      } else if (code === 'auth/web-storage-unsupported') {
        setAuthBannerError(
          "Brauzerda cookie/xotira bloklangan (auth/web-storage-unsupported). Saytni alohida oynada oching yoki cookie’larga ruxsat bering.",
        );
      } else {
        setAuthBannerError(
          `Google orqali kirishda xatolik yuz berdi${code ? ` (${code})` : ''}. Saytni yangilab yoki alohida oynada ochib qayta urinib ko‘ring.`,
        );
      }
    }
  };

  const handleSignOut = async () => {
    try {
      if (authUser) await signOutUser();
    } catch {
      // ignore sign-out error if only Telegram session was active
    }
    setUserProfile(null);
    setTelegramSession(null);
    saveStoredTelegramSession(null);
    setIsAdmin(false);
  };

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

    // Always update local IRT theta, attempt timing records, and 3/7/14-day Error Bank immediately
    updateEcoState((prev) => recordSessionInEcoState(prev, result.detailedEntries));

    // Record attempt for Admin audit table & Olympiad Top-10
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

    // Only keep Firestore-compatible attempt IDs (non-dynamic)
    const cleanAttempts = result.attempts.filter((a) => !a.questionId.startsWith('dyn_'));
    const sessionId = `ses_${Date.now()}`;

    if (userProfile && online) {
      try {
        const nextXp = userProfile.xp + result.xpEarned;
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
        await refreshPublicData(isAdmin);
        return;
      } catch {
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
      // Mirror in local preview so Admin tab shows immediately during same-session testing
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
    [userProfile, online, isAdmin, updateEcoState, refreshPublicData],
  );

  const handleUpdateReportStatus = async (reportId: string, status: ReportStatus) => {
    setReports((prev) => prev.map((r) => (r.id === reportId ? { ...r, status } : r)));
    if (authUser && isAdmin) {
      await updateQuestionReportStatusInDb(reportId, status);
      await refreshPublicData(true);
    }
  };

  const handleDeleteReport = async (reportId: string) => {
    setReports((prev) => prev.filter((r) => r.id !== reportId));
    if (authUser && isAdmin) {
      await deleteQuestionReportInDb(reportId);
    }
  };

  const handleAiUsed = async () => {
    if (!userProfile) return;
    try {
      const updated = await recordAiExplanationUsage(
        userProfile.uid,
        userProfile.aiExplanationsUsedToday,
        userProfile.aiUsageDate,
      );
      setUserProfile((prev) =>
        prev
          ? {
              ...prev,
              aiExplanationsUsedToday: updated.count,
              aiUsageDate: updated.date,
            }
          : null,
      );
    } catch {
      // ignore usage counter write failure silently
    }
  };

  const handleUpdateProfile = async (updates: {
    displayName: string;
    district: string;
    school: string;
    grade: UserGrade;
  }) => {
    if (!userProfile) return;
    await updateUserProfileInfo(userProfile.uid, updates);
    setUserProfile((prev) => (prev ? { ...prev, ...updates } : null));
    await refreshPublicData(isAdmin);
  };

  const handleOpenSessionWithPreset = useCallback(
    (preset?: PresetFilter) => {
      if (preset?.subject && preset.subject !== 'aralash') {
        activeSubjectOnlyRef.current = preset.subject;
        void ensureSubjectQuestionsLoaded(preset.subject);
      } else {
        void ensureAllQuestionsLoaded(isAdmin);
      }
      launchSession({ mode: 'adaptive', preset: preset || null });
    },
    [ensureAllQuestionsLoaded, ensureSubjectQuestionsLoaded, isAdmin, launchSession],
  );

  // Admin Question CRUD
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
      await refreshPublicData(true, true);
      if (!res.created) {
        throw new Error("Takrorlangan savol: bazada bu savolga 85%+ o‘xshash savol allaqachon mavjud. Qayta qo‘shish o‘tkazib yuborildi.");
      }
      return;
    }
    const dedup = deduplicateIncomingQuestions([q], questions, DEFAULT_DEDUPE_THRESHOLD);
    const deleteSet = new Set(dedup.deleteExistingIds);
    const cleanedPrev = deleteSet.size > 0 ? questions.filter((item) => !deleteSet.has(item.id)) : questions;
    if (dedup.uniqueIncoming.length === 0) {
      if (deleteSet.size > 0) setQuestions(cleanedPrev);
      throw new Error("Takrorlangan savol: bazada bu savolga 85%+ o‘xshash savol allaqachon mavjud. Qayta qo‘shish o‘tkazib yuborildi.");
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
      await updateQuestionInDb(id, data, authUser.uid);
      await refreshPublicData(true, true);
    } else {
      setQuestions((prev) => prev.map((q) => (q.id === id ? { ...q, ...data } : q)));
    }
  };

  const handleDeleteQuestion = async (id: string) => {
    if (authUser && isAdmin) {
      await deleteQuestionInDb(id, authUser.uid);
      await refreshPublicData(true, true);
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
      setStudents((prev) =>
        prev.map((s) => (s.uid === uid ? { ...s, ...updated } : s)),
      );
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

  const refreshSubscriptionStatus = useCallback(async () => {
    if (!authUser) {
      setServerSubStatus(null);
      return;
    }
    setRefreshingSubscription(true);
    try {
      const idToken = await authUser.getIdToken();
      const res = await fetch(`/api/subscriptions/status/${encodeURIComponent(authUser.uid)}`, {
        headers: { Authorization: `Bearer ${idToken}` },
      });
      if (!res.ok) return;
      const data = await res.json().catch(() => null);
      if (!data || typeof data !== 'object') return;
      setServerSubStatus({
        isPremium: Boolean(data.isPremium),
        subscriptionEndDate:
          typeof data.subscriptionEndDate === 'number' ? data.subscriptionEndDate : null,
        telegramChatId: typeof data.telegramChatId === 'string' ? data.telegramChatId : '',
        status: typeof data.status === 'string' ? data.status : 'none',
      });
    } catch {
      // ignore transient network errors
    } finally {
      setRefreshingSubscription(false);
    }
  }, [authUser]);

  useEffect(() => {
    if (!authUser) {
      setServerSubStatus(null);
      return;
    }
    void refreshSubscriptionStatus();
    const onFocus = () => {
      void refreshSubscriptionStatus();
    };
    window.addEventListener('focus', onFocus);
    return () => window.removeEventListener('focus', onFocus);
  }, [authUser, refreshSubscriptionStatus]);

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

  const handleAddArenaXp = useCallback(
    (earnedXp: number) => {
      if (earnedXp <= 0) return;
      if (userProfile) {
        setUserProfile((prev) => (prev ? { ...prev, xp: prev.xp + earnedXp } : null));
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
    [userProfile],
  );

  // Optimistic profile view merges queued offline sessions so students immediately see
  // their earned points while keeping `userProfile` as the clean Firestore snapshot (no double XP).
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
  const isSubscriptionActive = isUserSubscriptionActive(displayedUserProfile) || isAdminUnlocked;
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

  return (
    <ErrorBoundary>
      <div className="min-h-screen flex flex-col text-[#0F2140]">
        {!projectorMode && (
          <Header
            activeView={activeView}
            activeTab={homeTab}
            onSelectTab={handleSelectHomeTab}
            onNavigate={setActiveView}
            userProfile={displayedUserProfile}
            authLoading={!authReady}
            onSignIn={handleSignIn}
            onSignOut={handleSignOut}
            onOpenLogin={() => {
              setAuthBannerError('');
              setAuthModalOpen(true);
            }}
            isTelegramUser={Boolean(!userProfile && telegramSession)}
            showAdmin={showAdminUi}
            onLogoSecretClick={() => {
              setPinError('');
              setPinInput('');
              setPinModalOpen(true);
            }}
          />
        )}

        <OfflineStatusBar
          online={online}
          pendingCount={pendingSyncCount}
          syncing={syncingQueue}
          syncedNoticeCount={syncedNoticeCount}
          onSyncNow={() => void flushOfflineQueue()}
          onDismissSyncedNotice={() => setSyncedNoticeCount(0)}
        />

        {authBannerError && !projectorMode && (
          <div className="max-w-[1280px] mx-auto px-6 lg:px-8 pt-4 w-full">
            <div
              role="alert"
              className="p-3.5 rounded-xl bg-red-50 border border-red-200 text-xs font-medium text-red-900 flex items-start justify-between gap-3"
            >
              <span className="leading-relaxed">{authBannerError}</span>
              <button
                type="button"
                onClick={() => setAuthBannerError('')}
                aria-label="Xabar oynasini yopish"
                className="text-red-500 hover:text-red-800 font-bold px-1 cursor-pointer shrink-0"
              >
                ×
              </button>
            </div>
          </div>
        )}

        <main className="flex-1">
          {/* Unified Hub Tab Bar: Mashq va Imtihon (3 Clear Kid-Friendly Tabs) */}
          {(activeView === 'session' || activeView === 'trainers') && !projectorMode && (
            <div className="no-print max-w-[1280px] mx-auto px-4 sm:px-6 lg:px-8 pt-5 sm:pt-6">
              <div
                role="tablist"
                aria-label="Mashq va Imtihon bo‘limlari"
                className="inline-flex flex-wrap gap-1.5 p-1.5 rounded-2xl bg-white border-[1.5px] border-[#D6E4F7] shadow-[0_6px_20px_-14px_rgba(37,99,235,0.28)]"
              >
                <button
                  type="button"
                  role="tab"
                  aria-selected={activeView === 'session' && sessionSubMode === 'practice'}
                  onClick={() => launchSession({ mode: 'adaptive', openSetup: true })}
                  className={`h-10 px-4 rounded-xl text-xs sm:text-sm font-bold inline-flex items-center gap-2 transition-all cursor-pointer whitespace-nowrap ${
                    activeView === 'session' && sessionSubMode === 'practice'
                      ? 'bg-gradient-to-r from-[#2563EB] via-[#0284C7] to-[#0D9488] text-white shadow-sm'
                      : 'text-[#425470] hover:bg-[#EFF6FF] hover:text-[#0F2140]'
                  }`}
                >
                  <Zap className="w-4 h-4 shrink-0" />
                  <span>Kunlik mashq</span>
                </button>
                <button
                  type="button"
                  role="tab"
                  aria-selected={activeView === 'session' && sessionSubMode === 'exam'}
                  onClick={() => {
                    setSessionSubMode('exam');
                    setSessionLaunch(null);
                    setActiveView('session');
                  }}
                  className={`h-10 px-4 rounded-xl text-xs sm:text-sm font-bold inline-flex items-center gap-2 transition-all cursor-pointer whitespace-nowrap ${
                    activeView === 'session' && sessionSubMode === 'exam'
                      ? 'bg-gradient-to-r from-[#1E3A8A] via-[#2563EB] to-[#0284C7] text-white shadow-sm'
                      : 'text-[#425470] hover:bg-[#EFF6FF] hover:text-[#0F2140]'
                  }`}
                >
                  <ClipboardCheck className="w-4 h-4 shrink-0" />
                  <span>Sinov imtihoni</span>
                </button>
                <button
                  type="button"
                  role="tab"
                  aria-selected={activeView === 'trainers'}
                  onClick={() => setActiveView('trainers')}
                  className={`h-10 px-4 rounded-xl text-xs sm:text-sm font-bold inline-flex items-center gap-2 transition-all cursor-pointer whitespace-nowrap ${
                    activeView === 'trainers'
                      ? 'bg-gradient-to-r from-[#0D9488] to-[#059669] text-white shadow-sm'
                      : 'text-[#425470] hover:bg-[#F0FDFA] hover:text-[#0F2140]'
                  }`}
                >
                  <Calculator className="w-4 h-4 shrink-0" />
                  <span>Aqlli mashqlar</span>
                </button>
              </div>
            </div>
          )}

          {/* Unified Hub Tab Bar: Natija va Ota-ona */}
          {(activeView === 'analytics' || activeView === 'parent') && (
            <div className="no-print max-w-[1280px] mx-auto px-4 sm:px-6 lg:px-8 pt-5 sm:pt-6">
              <div
                role="tablist"
                aria-label="Natija va Ota-ona bo‘limlari"
                className="inline-flex flex-wrap gap-1.5 p-1.5 rounded-2xl bg-white border-[1.5px] border-[#D6E4F7] shadow-[0_6px_20px_-14px_rgba(37,99,235,0.28)]"
              >
                <button
                  type="button"
                  role="tab"
                  aria-selected={activeView === 'analytics'}
                  onClick={() => setActiveView('analytics')}
                  className={`h-10 px-4 rounded-xl text-xs sm:text-sm font-bold inline-flex items-center gap-2 transition-all cursor-pointer whitespace-nowrap ${
                    activeView === 'analytics'
                      ? 'bg-gradient-to-r from-[#2563EB] via-[#0284C7] to-[#0D9488] text-white shadow-sm'
                      : 'text-[#425470] hover:bg-[#EFF6FF] hover:text-[#0F2140]'
                  }`}
                >
                  <BarChart3 className="w-4 h-4 shrink-0" />
                  <span>Natijalarim</span>
                </button>
                <button
                  type="button"
                  role="tab"
                  aria-selected={activeView === 'parent'}
                  onClick={() => setActiveView('parent')}
                  className={`h-10 px-4 rounded-xl text-xs sm:text-sm font-bold inline-flex items-center gap-2 transition-all cursor-pointer whitespace-nowrap ${
                    activeView === 'parent'
                      ? 'bg-gradient-to-r from-[#0D9488] to-[#059669] text-white shadow-sm'
                      : 'text-[#425470] hover:bg-[#EFF6FF] hover:text-[#0F2140]'
                  }`}
                >
                  <Users className="w-4 h-4 shrink-0" />
                  <span>Ota-ona va PDF</span>
                </button>
              </div>
            </div>
          )}

          {activeView === 'home' && (
            <HomeView
              activeTab={homeTab}
              onTabChange={setHomeTab}
              onNavigate={setActiveView}
              onStartSection={handleOpenSessionWithPreset}
              onLaunchMode={(m) => launchSession({ mode: m })}
              onOpenWorkspace={(target) => {
                if (target === 'handbook') {
                  setSkilltreeSubMode('handbook');
                  setActiveView('skilltree');
                  return;
                }
                if (target === 'map') {
                  setSkilltreeSubMode('map');
                  setActiveView('skilltree');
                  return;
                }
                if (target === 'exams') {
                  setExamHubMode('omr');
                  setSessionSubMode('exam');
                  setSessionLaunch(null);
                  setActiveView('session');
                  return;
                }
                if (target === 'weekly' || target === 'full_exam') {
                  setExamHubMode(target);
                  setSessionSubMode('exam');
                  setSessionLaunch(null);
                  setActiveView('session');
                  return;
                }
              }}
              questions={questions}
              userProfile={displayedUserProfile}
              localXp={localProgress.xp}
              localStreak={localProgress.streak}
              localCompletedIds={localProgress.completedIds}
              prognosticPercent={prognosticSummary.projectedPercent}
              dueErrorsCount={dueErrorsCount}
              irtLevelLabel={irtLevelLabel}
              showAdmin={showAdminUi}
              timings={ecoState.timings}
              skillTree={skillTreeSummary}
              avgSeconds={timeDiagSummary.overallAvgSeconds}
              weakTopicLabel={weakestTopicTitle}
              onOpenLogin={() => setAuthModalOpen(true)}
              onRefreshSubscriptionStatus={authUser ? refreshSubscriptionStatus : undefined}
              refreshingSubscription={refreshingSubscription}
              isPremiumOverride={isAdminUnlocked}
              onOpenSubscription={openSubscriptionModal}
            />
          )}

          <Suspense fallback={<ViewLoadingFallback />}>
          {questionsLoading &&
            questions.length === 0 &&
            (activeView === 'skilltree' ||
              activeView === 'session' ||
              activeView === 'analytics' ||
              activeView === 'arena' ||
              activeView === 'parent' ||
              activeView === 'admin') && <ViewLoadingFallback />}
          {activeView === 'skilltree' && !(questionsLoading && questions.length === 0) && (
            <>
              <div className="no-print max-w-[1280px] mx-auto px-4 sm:px-6 lg:px-8 pt-5 sm:pt-6">
                <div
                  role="tablist"
                  aria-label="Mavzular bo‘limlari"
                  className="inline-flex flex-wrap gap-1.5 p-1.5 rounded-2xl bg-white border-[1.5px] border-[#D6E4F7] shadow-[0_6px_20px_-14px_rgba(37,99,235,0.28)]"
                >
                  <button
                    type="button"
                    role="tab"
                    aria-selected={skilltreeSubMode === 'map'}
                    onClick={() => setSkilltreeSubMode('map')}
                    className={`h-10 px-4 rounded-xl text-xs sm:text-sm font-bold inline-flex items-center gap-2 transition-all cursor-pointer whitespace-nowrap ${
                      skilltreeSubMode === 'map'
                        ? 'bg-gradient-to-r from-[#2563EB] via-[#0284C7] to-[#0D9488] text-white shadow-sm'
                        : 'text-[#425470] hover:bg-[#EFF6FF] hover:text-[#0F2140]'
                    }`}
                  >
                    <MapIcon className="w-4 h-4 shrink-0" />
                    <span>Bilimlar xaritasi</span>
                  </button>
                  <button
                    type="button"
                    role="tab"
                    aria-selected={skilltreeSubMode === 'handbook'}
                    onClick={() => setSkilltreeSubMode('handbook')}
                    className={`h-10 px-4 rounded-xl text-xs sm:text-sm font-bold inline-flex items-center gap-2 transition-all cursor-pointer whitespace-nowrap ${
                      skilltreeSubMode === 'handbook'
                        ? 'bg-gradient-to-r from-[#0A1938] to-[#1E3A8A] text-white shadow-sm'
                        : 'text-[#425470] hover:bg-[#EFF6FF] hover:text-[#0F2140]'
                    }`}
                  >
                    <BookOpen className="w-4 h-4 shrink-0" />
                    <span>Tezkor Elektron Qo‘llanma</span>
                  </button>
                </div>
              </div>

              {skilltreeSubMode === 'handbook' ? (
                <QuickHandbookView
                  isSubscriptionActive={isSubscriptionActive}
                  onOpenSubscription={openSubscriptionModal}
                />
              ) : (
                <SkillTreeView
                  questions={questions}
                  timings={ecoState.timings}
                  completedIds={completedIds}
                  theta={ecoState.theta}
                  isSubscriptionActive={isSubscriptionActive}
                  onOpenSubscription={openSubscriptionModal}
                  onStartNodePractice={(nodeId, m) => launchSession({ mode: m, nodeId })}
                  onStartDynamicCatalog={(templateId) => launchSession({ mode: 'dynamic', templateId })}
                />
              )}
            </>
          )}

          {activeView === 'session' && !(questionsLoading && questions.length === 0) && sessionSubMode === 'exam' && (
            <UnifiedExamHub
              questions={questions}
              questionsLoading={questionsLoading}
              activeMode={examHubMode}
              onModeChange={setExamHubMode}
              userGrade={userProfile?.grade || '4-sinf'}
              studentName={userProfile?.displayName || ''}
              isAdmin={isAdmin}
              isUnlocked={isAdminUnlocked}
              isPremium={isSubscriptionActive}
              onOpenSubscription={openSubscriptionModal}
              onAddXp={handleAddArenaXp}
              onFinishOmr={handleCompleteSession}
              onReportQuestion={handleReportQuestion}
              onBackToPractice={() => {
                setSessionSubMode('practice');
                setSessionLaunch({ mode: 'adaptive', openSetup: true });
              }}
            />
          )}

          {activeView === 'session' && !(questionsLoading && questions.length === 0) && sessionSubMode === 'practice' && (
            <DailySessionView
              questions={questions}
              questionsLoading={questionsLoading}
              onEnsureSubjectQuestions={handleEnsureSessionQuestions}
              launchConfig={sessionLaunch}
              onClearLaunchConfig={() => setSessionLaunch(null)}
              userProfile={displayedUserProfile}
              localWrongIds={localProgress.wrongIds}
              localXp={localProgress.xp}
              localStreak={localProgress.streak}
              theta={ecoState.theta}
              errorBank={ecoState.errorBank}
              onCompleteSession={handleCompleteSession}
              onReportQuestion={handleReportQuestion}
              onAiUsed={handleAiUsed}
              onNavigateAnalytics={() => setActiveView('analytics')}
              onNavigateRanking={() => setActiveView('ranking')}
              projectorMode={projectorMode}
              onProjectorModeChange={setProjectorMode}
              onActiveQuizMobileChange={setMobileQuizActive}
              isPremiumOverride={isAdminUnlocked}
              onOpenSubscription={openSubscriptionModal}
              onModeChange={(m) => {
                if (m === 'omr') {
                  setExamHubMode('omr');
                  setSessionSubMode('exam');
                } else {
                  setSessionSubMode('practice');
                }
              }}
            />
          )}

          {activeView === 'analytics' && !(questionsLoading && questions.length === 0) && (
            <AnalyticsView
              questions={questions}
              timings={ecoState.timings}
              errorBank={ecoState.errorBank}
              completedIds={completedIds}
              theta={ecoState.theta}
              studentName={userProfile?.displayName || 'O‘quvchi'}
              totalAnsweredFallback={userProfile?.totalAnswered || localProgress.completedIds.length}
              totalCorrectFallback={userProfile?.totalCorrect || localProgress.completedIds.length}
              onStartErrorBankReview={(includeAll) =>
                launchSession({ mode: 'error_bank', includeAllErrors: includeAll })
              }
              onStartWeakNodePractice={(nodeId) => launchSession({ mode: 'adaptive', nodeId })}
              onOpenOmrExam={() => launchSession({ mode: 'omr' })}
            />
          )}

          {(activeView === 'arena' || activeView === 'ranking') && !(questionsLoading && questions.length === 0) && (
            <ArenaView
              questions={questions}
              leaderboard={leaderboard}
              userDisplayName={userProfile?.displayName || 'Mehmon o‘quvchi'}
              userDistrict={userProfile?.district || 'Toshkent'}
              userXp={userProfile ? userProfile.xp : localProgress.xp}
              irtLevel={currentIrtLevel}
              onAddArenaXp={handleAddArenaXp}
              onLaunchOmr={() => launchSession({ mode: 'omr' })}
              initialTab={activeView === 'ranking' ? 'ranking' : 'duel'}
              onTabChange={(tab) => {
                if (tab === 'ranking' && activeView !== 'ranking') setActiveView('ranking');
                else if (tab !== 'ranking' && activeView === 'ranking') setActiveView('arena');
              }}
              rankingContent={
                <RankingView
                  embedded
                  entries={leaderboard}
                  userProfile={displayedUserProfile}
                  localXp={localProgress.xp}
                  localStreak={localProgress.streak}
                  onUpdateProfile={handleUpdateProfile}
                  onSignIn={handleSignIn}
                />
              }
            />
          )}

          {activeView === 'trainers' && (
            <div className="space-y-12 pb-16">
              <TrainersView
                isPremium={isSubscriptionActive}
                onOpenSubscription={openSubscriptionModal}
              />
              <div className="max-w-[1280px] mx-auto px-4 sm:px-6 lg:px-8">
                <PrintLibrarySection
                  questions={questions}
                  isPremium={isSubscriptionActive}
                  onOpenSubscription={openSubscriptionModal}
                />
              </div>
            </div>
          )}

          {activeView === 'admin' && showAdminUi && !(questionsLoading && questions.length === 0) && (
            <AdminPanelView
              questions={questions}
              students={students}
              leaderboard={leaderboard}
              reports={reports}
              isAdmin={isAdmin}
              isUnlocked={isAdminUnlocked}
              isSignedIn={Boolean(authUser)}
              onSignIn={handleSignIn}
              onSeedQuestions={handleSeedQuestions}
              onCreateQuestion={handleCreateQuestion}
              onCreateQuestionsBatch={handleCreateQuestionsBatch}
              onDeduplicateQuestions={handleDeduplicateQuestions}
              onFetchAllQuestionsForBackup={handleFetchAllQuestionsForBackup}
              onRestoreBackup={handleRestoreBackup}
              onUpdateQuestion={handleUpdateQuestion}
              onDeleteQuestion={handleDeleteQuestion}
              onUpdateReportStatus={handleUpdateReportStatus}
              onDeleteReport={handleDeleteReport}
              onUpdateSubscription={handleUpdateSubscription}
              liveActivityEnabled={liveActivityEnabled}
              onToggleLiveActivity={async (nextEnabled) => {
                const updated = await setLiveActivityEnabled(nextEnabled, authUser?.uid);
                setLiveActivityEnabledState(updated);
              }}
              currentAdminEmail={authUser?.email || ''}
            />
          )}

          {activeView === 'parent' && !(questionsLoading && questions.length === 0) && (
            <ParentStrategyView
              userProfile={displayedUserProfile}
              localXp={localProgress.xp}
              localStreak={localProgress.streak}
              totalQuestions={questions.filter((q) => q.status === 'published').length}
              freeQuestions={questions.filter((q) => q.status === 'published' && q.isFreeTier).length}
              prognosticPercent={prognosticSummary.projectedPercent}
              avgSeconds={timeDiagSummary.overallAvgSeconds}
              dueErrorsCount={dueErrorsCount}
              weakTopicLabel={weakestTopicTitle}
              onOpenAnalytics={() => setActiveView('analytics')}
              questions={questions}
              timings={ecoState.timings}
              skillTree={skillTreeSummary}
              isAdmin={isAdminUnlocked}
            />
          )}
          </Suspense>
        </main>

        {!projectorMode && (
          <footer
            className={`relative bg-white/95 backdrop-blur-sm border-t border-[#D6E4F7] ${
              inTelegramWebApp ? 'pb-0' : 'pb-20 md:pb-0'
            }`}
          >
          <div
            aria-hidden="true"
            className="h-[3px] w-full bg-[linear-gradient(90deg,#2563EB_0%,#0D9488_38%,#F59E0B_72%,#EA580C_100%)]"
          />
          <div className="max-w-[1280px] mx-auto px-6 lg:px-8 py-8 flex flex-col sm:flex-row items-center justify-between gap-4 text-xs text-[#425470]">
            <div className="flex flex-col sm:flex-row items-center gap-2 sm:gap-4">
              <span className="font-display text-base font-extrabold text-gradient-brand">PM-Ustoz</span>
              <span className="hidden sm:inline text-slate-300" aria-hidden="true">·</span>
              <span>Prezident maktablariga tayyorlov platformasi · 3–4-sinf</span>
            </div>
            <div className="flex flex-wrap items-center justify-center gap-x-5 gap-y-2.5 font-medium">
              <button
                type="button"
                onClick={() => handleSelectHomeTab('home')}
                className="hover:text-[#2563EB] transition-colors cursor-pointer whitespace-nowrap"
              >
                Bosh sahifa
              </button>
              <button
                type="button"
                onClick={() => handleSelectHomeTab('student')}
                className="hover:text-[#2563EB] transition-colors cursor-pointer whitespace-nowrap"
              >
                O‘quvchi sahifasi
              </button>
              <button
                type="button"
                onClick={() => handleSelectHomeTab('parent')}
                className="hover:text-[#2563EB] transition-colors cursor-pointer whitespace-nowrap"
              >
                Ota-ona sahifasi
              </button>
              <button
                type="button"
                onClick={() => handleSelectHomeTab('guide')}
                className="hover:text-[#2563EB] transition-colors cursor-pointer whitespace-nowrap"
              >
                Yo‘riqnoma
              </button>
              {showAdminUi && (
                <button
                  type="button"
                  onClick={() => setActiveView('admin')}
                  className="hover:text-[#2563EB] transition-colors cursor-pointer whitespace-nowrap"
                >
                  Ustoz paneli
                </button>
              )}
              <ShareButton
                compact
                variant="gold"
                label="Ulashish"
                text="Men PM-Ustoz platformasida Prezident maktabi imtihoniga tayyorlanyapman! Sen ham kirib ko‘r:"
              />
              <PWAInstallButton compact />
            </div>
          </div>
        </footer>
        )}

        {!projectorMode && !mobileQuizActive && !inTelegramWebApp && (
          <MobileBottomNav
            activeView={activeView}
            activeTab={homeTab}
            onSelectTab={handleSelectHomeTab}
            onNavigate={setActiveView}
            showAdmin={showAdminUi}
          />
        )}

        {pinModalOpen && (
          <div
            className="fixed inset-0 z-50 bg-[#0F2140]/60 backdrop-blur-sm flex items-center justify-center p-4"
            onClick={() => setPinModalOpen(false)}
            role="dialog"
            aria-modal="true"
            aria-labelledby="admin-pin-modal-title"
          >
            <form
              onSubmit={handlePinSubmit}
              onClick={(e) => e.stopPropagation()}
              className="bg-white rounded-3xl max-w-sm w-full p-6 shadow-[0_28px_60px_-20px_rgba(15,33,64,0.45)] border border-[#D6E4F7] space-y-4"
            >
              <div className="space-y-1">
                <h2 id="admin-pin-modal-title" className="font-display text-lg font-extrabold text-[#0F2140]">
                  Ustoz paneli PIN-kodi
                </h2>
                <p className="text-xs text-slate-600">
                  Ustoz boshqaruv panelini ochish uchun maxfiy 4 xonali PIN-kodni kiriting.
                </p>
              </div>
              <input
                type="password"
                inputMode="numeric"
                autoFocus
                maxLength={8}
                value={pinInput}
                onChange={(e) => {
                  setPinInput(e.target.value);
                  setPinError('');
                }}
                placeholder="••••"
                className="w-full h-12 px-4 rounded-2xl border-[1.5px] border-[#CBD5E1] text-center font-mono text-xl tracking-[0.4em] text-[#0F2140] focus:outline-none focus:border-[#4338CA]"
              />
              {pinError && (
                <p className="text-xs font-semibold text-red-600 text-center">{pinError}</p>
              )}
              <div className="flex gap-2.5">
                <button
                  type="button"
                  onClick={() => setPinModalOpen(false)}
                  className="flex-1 h-11 rounded-xl bg-slate-100 hover:bg-slate-200 text-sm font-semibold text-slate-700 cursor-pointer"
                >
                  Bekor qilish
                </button>
                <button
                  type="submit"
                  className="flex-1 h-11 rounded-xl bg-gradient-to-r from-[#1E3A8A] via-[#4338CA] to-[#7C3AED] text-white text-sm font-bold hover:brightness-110 cursor-pointer"
                >
                  Ochish
                </button>
              </div>
            </form>
          </div>
        )}

        <AuthModal
          open={authModalOpen}
          onClose={() => setAuthModalOpen(false)}
          onGoogleSignIn={handleSignIn}
          onTelegramSession={handleTelegramSession}
          authError={authBannerError}
        />

        <SubscriptionModal
          open={globalSubModalOpen}
          initialPlan="90d"
          userProfile={displayedUserProfile}
          telegramCode={telegramCode}
          totalQuestions={questions.filter((q) => q.status === 'published').length}
          featureInfo={subModalFeature}
          onClose={() => {
            setGlobalSubModalOpen(false);
            setSubModalFeature(null);
          }}
        />

        {!projectorMode && (activeView === 'home' || activeView === 'parent') && (
          <LiveActivityPopup enabled={liveActivityEnabled} leaderboard={leaderboard} />
        )}
      </div>
    </ErrorBoundary>
  );
}
