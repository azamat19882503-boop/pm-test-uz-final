import { useCallback, useEffect, useMemo, useState } from 'react';
import { Crown, Lock, LogIn } from 'lucide-react';
import type { AppView, HomeTab } from './types.ts';
import type { PresetFilter } from './lib/curriculum.ts';
import { isUserSubscriptionActive, type PremiumFeatureInfo } from './lib/accessControl.ts';
import { trackVisit } from './lib/adminTracker.ts';
import { fetchWithTimeout, readJsonSafe } from './lib/http.ts';
import type { SessionLaunchConfig } from './components/DailySessionView.tsx';
import type { UnifiedExamMode } from './components/UnifiedExamHub.tsx';
import { ErrorBoundary } from './components/ErrorBoundary.tsx';
import { Header } from './components/Header.tsx';
import { OfflineStatusBar } from './components/PWAWidgets.tsx';
import { MobileBottomNav } from './components/MobileBottomNav.tsx';
import { LiveActivityPopup } from './components/LiveActivityPopup.tsx';
import { AnalyticsParentHubTabs, SessionHubTabs } from './components/app/AppHubTabs.tsx';
import { AppFooter } from './components/app/AppFooter.tsx';
import { AppModals } from './components/app/AppModals.tsx';
import { AppMainRoutes } from './components/app/AppMainRoutes.tsx';
import { useAppAuth } from './hooks/useAppAuth.ts';
import { useLazyQuestionLoader, useQuestionsData } from './hooks/useQuestionsData.ts';
import { useProgressAndSync } from './hooks/useProgressAndSync.ts';

export default function App() {
  const [activeView, setActiveView] = useState<AppView>('home');
  const [homeTab, setHomeTab] = useState<HomeTab>('home');
  const [sessionLaunch, setSessionLaunch] = useState<SessionLaunchConfig | null>(null);
  const [sessionSubMode, setSessionSubMode] = useState<'practice' | 'exam'>('practice');
  const [examHubMode, setExamHubMode] = useState<UnifiedExamMode>('omr');
  const [skilltreeSubMode, setSkilltreeSubMode] = useState<'map' | 'handbook'>('map');
  const [projectorMode, setProjectorMode] = useState(false);
  const [mobileQuizActive, setMobileQuizActive] = useState(false);
  const [authModalOpen, setAuthModalOpen] = useState(false);
  const [globalSubModalOpen, setGlobalSubModalOpen] = useState(false);
  const [subModalFeature, setSubModalFeature] = useState<PremiumFeatureInfo | null>(null);
  const [systemGate, setSystemGate] = useState<{
    systemClosed: boolean;
    autoCloseDate: string;
  }>({ systemClosed: false, autoCloseDate: '' });

  const loadSystemGate = useCallback(() => {
    fetchWithTimeout('/api/subscriptions/config', {}, 10_000)
      .then((res) => (res.ok ? readJsonSafe<Record<string, unknown>>(res) : null))
      .then((data) => {
        if (!data || typeof data !== 'object') return;
        const autoCloseDate = typeof data.autoCloseDate === 'string' ? data.autoCloseDate : '';
        const autoCloseReached = Boolean(
          autoCloseDate &&
            /^\d{4}-\d{2}-\d{2}$/.test(autoCloseDate) &&
            Date.now() >= Date.parse(`${autoCloseDate}T00:00:00+05:00`),
        );
        setSystemGate({
          systemClosed: Boolean(data.systemClosed) || autoCloseReached,
          autoCloseDate,
        });
      })
      .catch(() => undefined);
  }, []);

  useEffect(() => {
    loadSystemGate();
    const onConfigUpdated = () => loadSystemGate();
    window.addEventListener('pm-system-config-updated', onConfigUpdated);
    return () => window.removeEventListener('pm-system-config-updated', onConfigUpdated);
  }, [loadSystemGate]);

  const questionsData = useQuestionsData();

  const authState = useAppAuth({
    refreshPublicData: questionsData.refreshPublicData,
    onAdminStudentsLoad: questionsData.loadAdminStudents,
    onAdminStudentsClear: questionsData.clearStudents,
  });

  const progress = useProgressAndSync({
    questions: questionsData.questions,
    userProfile: authState.userProfile,
    setUserProfile: authState.setUserProfile,
    telegramSession: authState.telegramSession,
    serverSubStatus: authState.serverSubStatus,
    isAdmin: authState.isAdmin,
    refreshPublicData: questionsData.refreshPublicData,
    setReports: questionsData.setReports,
  });

  useLazyQuestionLoader({
    activeView,
    homeTab,
    isAdmin: authState.isAdmin,
    sessionLaunch,
    sessionSubMode,
    activeSubjectOnlyRef: questionsData.activeSubjectOnlyRef,
    ensureAllQuestionsLoaded: questionsData.ensureAllQuestionsLoaded,
    ensureSubjectQuestionsLoaded: questionsData.ensureSubjectQuestionsLoaded,
  });

  useEffect(() => {
    if (!authState.showAdminUi && activeView === 'admin') {
      setActiveView('home');
    }
  }, [authState.showAdminUi, activeView]);

  useEffect(() => {
    window.scrollTo({ top: 0, behavior: 'auto' });
  }, [activeView, homeTab]);

  useEffect(() => {
    if (activeView !== 'session') {
      setProjectorMode(false);
      setMobileQuizActive(false);
    }
  }, [activeView]);

  const isSubscriptionActive =
    isUserSubscriptionActive(progress.displayedUserProfile) || authState.isAdminUnlocked;

  useEffect(() => {
    const viewLabels: Record<AppView, string> = {
      home:
        homeTab === 'student'
          ? 'O‘quvchi sahifasi'
          : homeTab === 'parent'
            ? 'Ota-ona sahifasi'
            : homeTab === 'guide'
              ? 'Yo‘riqnoma'
              : 'Bosh sahifa',
      skilltree: 'Mavzular xaritasi',
      session: 'Kunlik mashq',
      analytics: 'Natijalarim',
      arena: 'Do‘stlar bilan bellashuv',
      trainers: 'Aqlli mashqlar',
      ranking: 'Reyting',
      parent: 'Ota-ona va PDF',
      admin: 'Ustoz paneli',
    };
    const path = activeView === 'home' ? (homeTab === 'home' ? '/' : `/${homeTab}`) : `/${activeView}`;
    trackVisit({
      path,
      label: viewLabels[activeView] || activeView,
      eventType: 'page',
      displayName: progress.displayedUserProfile?.displayName || authState.telegramSession?.displayName,
      telegramId: progress.displayedUserProfile?.telegramChatId || authState.telegramSession?.telegramId,
      subscriberStatus: isSubscriptionActive ? 'active' : 'guest',
    });
  }, [
    activeView,
    homeTab,
    isSubscriptionActive,
    progress.displayedUserProfile?.displayName,
    progress.displayedUserProfile?.telegramChatId,
    authState.telegramSession?.displayName,
    authState.telegramSession?.telegramId,
  ]);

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

  const handleOpenSessionWithPreset = useCallback(
    (preset?: PresetFilter) => {
      if (preset?.subject && preset.subject !== 'aralash') {
        questionsData.setActiveSubjectOnly(preset.subject);
        void questionsData.ensureSubjectQuestionsLoaded(preset.subject);
      } else {
        void questionsData.ensureAllQuestionsLoaded(authState.isAdmin);
      }
      launchSession({ mode: 'adaptive', preset: preset || null });
    },
    [authState.isAdmin, launchSession, questionsData],
  );

  const openSubscriptionModal = useCallback((info?: PremiumFeatureInfo) => {
    setSubModalFeature(info ?? null);
    setGlobalSubModalOpen(true);
  }, []);

  const handleEnsureSessionQuestions = useCallback(
    (subject: 'matematika' | 'mantiq' | 'ingliz_tili' | 'aralash') =>
      questionsData.handleEnsureSessionQuestions(subject, authState.isAdmin),
    [authState.isAdmin, questionsData],
  );

  const adminHandlers = useMemo(
    () =>
      questionsData.createAdminHandlers({
        authUser: authState.authUser,
        isAdmin: authState.isAdmin,
        userProfile: authState.userProfile,
        setUserProfile: authState.setUserProfile,
      }),
    [questionsData, authState.authUser, authState.isAdmin, authState.userProfile, authState.setUserProfile],
  );

  const isClosedForUser =
    systemGate.systemClosed && !isSubscriptionActive && !authState.isAdmin && !authState.showAdminUi;

  const isProtectedClosedView =
    isClosedForUser &&
    (activeView === 'session' ||
      activeView === 'skilltree' ||
      activeView === 'analytics' ||
      activeView === 'arena' ||
      activeView === 'ranking' ||
      activeView === 'trainers' ||
      (activeView === 'home' && homeTab === 'student'));

  const publishedQuestionsCount = useMemo(
    () => questionsData.questions.filter((q) => q.status === 'published').length,
    [questionsData.questions],
  );

  return (
    <ErrorBoundary>
      <div className="min-h-screen flex flex-col text-[#0F2140]">
        {!projectorMode && (
          <Header
            activeView={activeView}
            activeTab={homeTab}
            onSelectTab={handleSelectHomeTab}
            onNavigate={setActiveView}
            userProfile={progress.displayedUserProfile}
            authLoading={!authState.authReady}
            onSignIn={authState.handleSignIn}
            onSignOut={authState.handleSignOut}
            onOpenLogin={() => {
              authState.setAuthBannerError('');
              setAuthModalOpen(true);
            }}
            isTelegramUser={Boolean(!authState.userProfile && authState.telegramSession)}
            showAdmin={authState.showAdminUi}
          />
        )}

        <OfflineStatusBar
          online={progress.online}
          pendingCount={progress.pendingSyncCount}
          syncing={progress.syncingQueue}
          syncedNoticeCount={progress.syncedNoticeCount}
          onSyncNow={() => void progress.flushOfflineQueue()}
          onDismissSyncedNotice={() => progress.setSyncedNoticeCount(0)}
        />

        {authState.authBannerError && !projectorMode && (
          <div className="max-w-[1280px] mx-auto px-6 lg:px-8 pt-4 w-full">
            <div
              role="alert"
              className="p-3.5 rounded-xl bg-red-50 border border-red-200 text-xs font-medium text-red-900 flex items-start justify-between gap-3"
            >
              <span className="leading-relaxed">{authState.authBannerError}</span>
              <button
                type="button"
                onClick={() => authState.setAuthBannerError('')}
                aria-label="Xabar oynasini yopish"
                className="text-red-500 hover:text-red-800 font-bold px-1 cursor-pointer shrink-0"
              >
                ×
              </button>
            </div>
          </div>
        )}

        <main className="flex-1">
          {isClosedForUser && !isProtectedClosedView && !projectorMode && (
            <div className="max-w-[1280px] mx-auto px-4 sm:px-6 lg:px-8 pt-4">
              <div className="rounded-2xl border border-[#FDE68A] bg-[#FFFBEB] px-4 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div className="flex items-start gap-2.5 text-xs sm:text-sm text-[#92400E]">
                  <Lock className="w-4 h-4 shrink-0 mt-0.5 text-[#D97706]" />
                  <span>
                    <strong>Platforma yopiq rejimda</strong>
                    {systemGate.autoCloseDate ? ` (${systemGate.autoCloseDate} sanasidan)` : ''}. Test va mashqlardan foydalanish uchun faol obuna talab etiladi.
                  </span>
                </div>
                <button
                  type="button"
                  onClick={() => openSubscriptionModal()}
                  className="px-3.5 py-2 rounded-xl bg-[#D97706] hover:bg-[#B45309] text-white text-xs font-bold inline-flex items-center justify-center gap-1.5 shrink-0 cursor-pointer"
                >
                  <Crown className="w-3.5 h-3.5" />
                  <span>Obunani faollashtirish</span>
                </button>
              </div>
            </div>
          )}

          {isProtectedClosedView ? (
            <section className="max-w-[760px] mx-auto px-4 sm:px-6 py-16">
              <div className="rounded-3xl border border-[#FDE68A] bg-white p-7 sm:p-10 text-center shadow-[0_24px_48px_-24px_rgba(15,33,64,0.22)] space-y-5">
                <div className="w-16 h-16 rounded-2xl bg-[#FEF3C7] border border-[#FDE68A] text-[#D97706] flex items-center justify-center mx-auto">
                  <Lock className="w-8 h-8" />
                </div>
                <div className="space-y-2">
                  <h2 className="font-display text-2xl sm:text-3xl font-extrabold text-[#0F2140]">
                    Platforma yopiq rejimda
                  </h2>
                  <p className="text-sm sm:text-base text-[#425470] leading-relaxed max-w-lg mx-auto">
                    {systemGate.autoCloseDate
                      ? `${systemGate.autoCloseDate} sanasidan boshlab platformaga kirish faqat faol PRO obunachilar uchun ochiq.`
                      : 'Hozirda testlar, mavzular xaritasi va sinov imtihonlaridan foydalanish uchun faol PRO obuna talab etiladi.'}
                  </p>
                </div>
                <div className="flex flex-wrap items-center justify-center gap-3 pt-1">
                  <button
                    type="button"
                    onClick={() => openSubscriptionModal()}
                    className="btn-primary-soft h-12 px-6 rounded-2xl text-sm font-bold inline-flex items-center gap-2 cursor-pointer"
                  >
                    <Crown className="w-4 h-4" />
                    <span>Obunani faollashtirish</span>
                  </button>
                  {!authState.authUser && !authState.telegramSession && (
                    <button
                      type="button"
                      onClick={() => {
                        authState.setAuthBannerError('');
                        setAuthModalOpen(true);
                      }}
                      className="h-12 px-5 rounded-2xl border border-[#CBD5E1] bg-white hover:bg-[#F8FAFD] text-sm font-bold text-[#0F2140] inline-flex items-center gap-2 cursor-pointer"
                    >
                      <LogIn className="w-4 h-4" />
                      <span>Akkauntga kirish</span>
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => handleSelectHomeTab('home')}
                    className="h-12 px-5 rounded-2xl bg-[#F1F5F9] hover:bg-[#E2E8F0] text-sm font-bold text-[#334155] cursor-pointer"
                  >
                    Bosh sahifa
                  </button>
                </div>
              </div>
            </section>
          ) : (
            <>
              {(activeView === 'session' || activeView === 'trainers') && !projectorMode && (
                <SessionHubTabs
                  activeView={activeView}
                  sessionSubMode={sessionSubMode}
                  onLaunchPractice={launchSession}
                  onSelectExam={() => {
                    setSessionSubMode('exam');
                    setSessionLaunch(null);
                    setActiveView('session');
                  }}
                  onSelectTrainers={() => setActiveView('trainers')}
                />
              )}

              {(activeView === 'analytics' || activeView === 'parent') && (
                <AnalyticsParentHubTabs activeView={activeView} onNavigate={setActiveView} />
              )}

              <AppMainRoutes
            activeView={activeView}
            homeTab={homeTab}
            onTabChange={handleSelectHomeTab}
            onNavigate={setActiveView}
            sessionSubMode={sessionSubMode}
            setSessionSubMode={setSessionSubMode}
            examHubMode={examHubMode}
            setExamHubMode={setExamHubMode}
            skilltreeSubMode={skilltreeSubMode}
            setSkilltreeSubMode={setSkilltreeSubMode}
            sessionLaunch={sessionLaunch}
            setSessionLaunch={setSessionLaunch}
            launchSession={launchSession}
            onOpenSessionWithPreset={handleOpenSessionWithPreset}
            questions={questionsData.questions}
            questionsLoading={questionsData.questionsLoading}
            onEnsureSessionQuestions={handleEnsureSessionQuestions}
            leaderboard={questionsData.leaderboard}
            students={questionsData.students}
            reports={questionsData.reports}
            userProfile={authState.userProfile}
            displayedUserProfile={progress.displayedUserProfile}
            localProgress={progress.localProgress}
            ecoState={progress.ecoState}
            completedIds={progress.completedIds}
            dueErrorsCount={progress.dueErrorsCount}
            skillTreeSummary={progress.skillTreeSummary}
            avgSeconds={progress.timeDiagSummary.overallAvgSeconds}
            prognosticPercent={progress.prognosticSummary.projectedPercent}
            currentIrtLevel={progress.currentIrtLevel}
            irtLevelLabel={progress.irtLevelLabel}
            weakestTopicTitle={progress.weakestTopicTitle}
            isAdmin={authState.isAdmin}
            isAdminUnlocked={authState.isAdminUnlocked}
            showAdminUi={authState.showAdminUi}
            isSignedIn={Boolean(authState.authUser)}
            currentAdminEmail={authState.authUser?.email || ''}
            isSubscriptionActive={isSubscriptionActive}
            liveActivityEnabled={questionsData.liveActivityEnabled}
            projectorMode={projectorMode}
            onProjectorModeChange={setProjectorMode}
            onActiveQuizMobileChange={setMobileQuizActive}
            onOpenLogin={() => setAuthModalOpen(true)}
            onOpenSubscription={openSubscriptionModal}
            onRefreshSubscriptionStatus={
              authState.authUser || authState.telegramSession
                ? authState.refreshSubscriptionStatus
                : undefined
            }
            refreshingSubscription={authState.refreshingSubscription}
            onSignIn={authState.handleSignIn}
            onAddArenaXp={progress.handleAddArenaXp}
            onCompleteSession={progress.handleCompleteSession}
            onReportQuestion={progress.handleReportQuestion}
            onAiUsed={authState.handleAiUsed}
            onUpdateProfile={authState.handleUpdateProfile}
            onSeedQuestions={adminHandlers.handleSeedQuestions}
            onCreateQuestion={adminHandlers.handleCreateQuestion}
            onCreateQuestionsBatch={adminHandlers.handleCreateQuestionsBatch}
            onDeduplicateQuestions={adminHandlers.handleDeduplicateQuestions}
            onFetchAllQuestionsForBackup={adminHandlers.handleFetchAllQuestionsForBackup}
            onRestoreBackup={adminHandlers.handleRestoreBackup}
            onUpdateQuestion={adminHandlers.handleUpdateQuestion}
            onDeleteQuestion={adminHandlers.handleDeleteQuestion}
            onUpdateReportStatus={adminHandlers.handleUpdateReportStatus}
            onDeleteReport={adminHandlers.handleDeleteReport}
            onUpdateSubscription={adminHandlers.handleUpdateSubscription}
            onToggleLiveActivity={adminHandlers.handleToggleLiveActivity}
          />
            </>
          )}
        </main>

        {!projectorMode && (
          <AppFooter
            inTelegramWebApp={authState.inTelegramWebApp}
            showAdminUi={authState.showAdminUi}
            onSelectHomeTab={handleSelectHomeTab}
            onNavigate={setActiveView}
          />
        )}

        {!projectorMode && !mobileQuizActive && !authState.inTelegramWebApp && (
          <MobileBottomNav
            activeView={activeView}
            activeTab={homeTab}
            onSelectTab={handleSelectHomeTab}
            onNavigate={setActiveView}
            showAdmin={authState.showAdminUi}
          />
        )}

        <AppModals
          authModalOpen={authModalOpen}
          authError={authState.authBannerError}
          onAuthClose={() => setAuthModalOpen(false)}
          onGoogleSignIn={authState.handleSignIn}
          onTelegramSession={authState.handleTelegramSession}
          subModalOpen={globalSubModalOpen}
          subModalFeature={subModalFeature}
          onSubModalClose={() => {
            setGlobalSubModalOpen(false);
            setSubModalFeature(null);
          }}
          displayedUserProfile={progress.displayedUserProfile}
          telegramCode={progress.telegramCode}
          publishedQuestionsCount={publishedQuestionsCount}
        />

        {!projectorMode && (activeView === 'home' || activeView === 'parent') && (
          <LiveActivityPopup
            enabled={questionsData.liveActivityEnabled}
            leaderboard={questionsData.leaderboard}
          />
        )}
      </div>
    </ErrorBoundary>
  );
}
