import { lazy, Suspense } from 'react';
import type {
  AppView,
  HomeTab,
  IrtLevel,
  LeaderboardEntry,
  Question,
  QuestionAttempt,
  QuestionReport,
  ReportReason,
  ReportStatus,
  Subject,
  UserGrade,
  UserProfile,
} from '../../types.ts';
import type { PresetFilter } from '../../lib/curriculum.ts';
import type { EcosystemLocalState } from '../../lib/offlineSync.ts';
import type { PremiumFeatureInfo } from '../../lib/accessControl.ts';
import type { NodeMasteryStatus } from '../../lib/skillTree.ts';
import type { LocalProgress } from '../../hooks/useProgressAndSync.ts';
import type { SessionLaunchConfig } from '../DailySessionView.tsx';
import type { UnifiedExamMode } from '../UnifiedExamHub.tsx';
import { HomeView } from '../HomeView.tsx';
import { SkillTreeSubTabs } from './AppHubTabs.tsx';

const SkillTreeView = lazy(() =>
  import('../SkillTreeView.tsx').then((m) => ({ default: m.SkillTreeView })),
);
const DailySessionView = lazy(() =>
  import('../DailySessionView.tsx').then((m) => ({ default: m.DailySessionView })),
);
const AnalyticsView = lazy(() =>
  import('../AnalyticsView.tsx').then((m) => ({ default: m.AnalyticsView })),
);
const ArenaView = lazy(() =>
  import('../ArenaView.tsx').then((m) => ({ default: m.ArenaView })),
);
const TrainersView = lazy(() =>
  import('../TrainersView.tsx').then((m) => ({ default: m.TrainersView })),
);
const RankingView = lazy(() =>
  import('../RankingView.tsx').then((m) => ({ default: m.RankingView })),
);
const AdminPanelView = lazy(() =>
  import('../AdminPanelView.tsx').then((m) => ({ default: m.AdminPanelView })),
);
const ParentStrategyView = lazy(() =>
  import('../ParentStrategyView.tsx').then((m) => ({ default: m.ParentStrategyView })),
);
const PrintLibrarySection = lazy(() =>
  import('../PrintLibrary.tsx').then((m) => ({ default: m.PrintLibrarySection })),
);
const UnifiedExamHub = lazy(() =>
  import('../UnifiedExamHub.tsx').then((m) => ({ default: m.UnifiedExamHub })),
);
const QuickHandbookView = lazy(() =>
  import('../QuickHandbookView.tsx').then((m) => ({ default: m.QuickHandbookView })),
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

interface AppMainRoutesProps {
  activeView: AppView;
  homeTab: HomeTab;
  onTabChange: (tab: HomeTab) => void;
  onNavigate: (view: AppView) => void;
  sessionSubMode: 'practice' | 'exam';
  setSessionSubMode: (mode: 'practice' | 'exam') => void;
  examHubMode: UnifiedExamMode;
  setExamHubMode: (mode: UnifiedExamMode) => void;
  skilltreeSubMode: 'map' | 'handbook';
  setSkilltreeSubMode: (mode: 'map' | 'handbook') => void;
  sessionLaunch: SessionLaunchConfig | null;
  setSessionLaunch: (cfg: SessionLaunchConfig | null) => void;
  launchSession: (cfg: SessionLaunchConfig) => void;
  onOpenSessionWithPreset: (preset?: PresetFilter) => void;
  questions: Question[];
  questionsLoading: boolean;
  onEnsureSessionQuestions: (subject: Subject | 'aralash') => Promise<Question[]>;
  leaderboard: LeaderboardEntry[];
  students: UserProfile[];
  reports: QuestionReport[];
  userProfile: UserProfile | null;
  displayedUserProfile: UserProfile | null;
  localProgress: LocalProgress;
  ecoState: EcosystemLocalState;
  completedIds: string[];
  dueErrorsCount: number;
  skillTreeSummary: NodeMasteryStatus[];
  avgSeconds: number;
  prognosticPercent: number;
  currentIrtLevel: IrtLevel;
  irtLevelLabel: string;
  weakestTopicTitle: string;
  isAdmin: boolean;
  isAdminUnlocked: boolean;
  showAdminUi: boolean;
  isSignedIn: boolean;
  currentAdminEmail: string;
  isSubscriptionActive: boolean;
  liveActivityEnabled: boolean;
  projectorMode: boolean;
  onProjectorModeChange: (val: boolean) => void;
  onActiveQuizMobileChange: (val: boolean) => void;
  onOpenLogin: () => void;
  onOpenSubscription: (info?: PremiumFeatureInfo) => void;
  onRefreshSubscriptionStatus?: () => Promise<void>;
  refreshingSubscription: boolean;
  onSignIn: () => Promise<void>;
  onAddArenaXp: (xp: number) => void;
  onCompleteSession: (result: {
    subject: Subject | 'aralash';
    correctCount: number;
    totalCount: number;
    xpEarned: number;
    durationSeconds: number;
    attempts: Omit<QuestionAttempt, 'createdAt'>[];
    wrongIds: string[];
    completedIds: string[];
    detailedEntries: { question: Question; isCorrect: boolean; durationSeconds: number }[];
  }) => Promise<void>;
  onReportQuestion: (params: {
    question: Question;
    reason: ReportReason;
    note: string;
  }) => Promise<'sent' | 'queued'>;
  onAiUsed: () => Promise<void>;
  onUpdateProfile: (updates: {
    displayName: string;
    district: string;
    school: string;
    grade: UserGrade;
  }) => Promise<void>;
  onSeedQuestions: (onProgress?: (done: number, total: number) => void) => Promise<number>;
  onCreateQuestion: (
    q: Omit<Question, 'totalAttempts' | 'wrongAttempts' | 'createdBy' | 'createdAt' | 'updatedAt'>,
  ) => Promise<void>;
  onCreateQuestionsBatch: (
    items: Omit<Question, 'totalAttempts' | 'wrongAttempts' | 'createdBy' | 'createdAt' | 'updatedAt'>[],
  ) => Promise<number>;
  onDeduplicateQuestions: () => Promise<{ scanned: number; kept: number; deleted: number }>;
  onFetchAllQuestionsForBackup: () => Promise<Question[]>;
  onRestoreBackup: (
    items: Omit<Question, 'totalAttempts' | 'wrongAttempts' | 'createdBy' | 'createdAt' | 'updatedAt'>[],
  ) => Promise<{ totalInFile: number; added: number; skippedExisting: number }>;
  onUpdateQuestion: (
    id: string,
    data: Partial<Omit<Question, 'id' | 'createdBy' | 'createdAt' | 'updatedAt'>>,
  ) => Promise<void>;
  onDeleteQuestion: (id: string) => Promise<void>;
  onUpdateReportStatus: (reportId: string, status: ReportStatus, adminNote?: string) => Promise<void>;
  onDeleteReport: (reportId: string) => Promise<void>;
  onUpdateSubscription: (
    uid: string,
    opts: {
      isPro: boolean;
      durationDays: 30 | 90 | 180 | 365 | 'unlimited' | 0;
      expiresAtOverride?: number | null;
      telegramChatId?: string;
    },
  ) => Promise<void>;
  onToggleLiveActivity: (nextEnabled: boolean) => Promise<void>;
}

export function AppMainRoutes(props: AppMainRoutesProps) {
  const {
    activeView,
    homeTab,
    onTabChange,
    onNavigate,
    sessionSubMode,
    setSessionSubMode,
    examHubMode,
    setExamHubMode,
    skilltreeSubMode,
    setSkilltreeSubMode,
    sessionLaunch,
    setSessionLaunch,
    launchSession,
    onOpenSessionWithPreset,
    questions,
    questionsLoading,
    onEnsureSessionQuestions,
    leaderboard,
    students,
    reports,
    userProfile,
    displayedUserProfile,
    localProgress,
    ecoState,
    completedIds,
    dueErrorsCount,
    skillTreeSummary,
    avgSeconds,
    prognosticPercent,
    currentIrtLevel,
    irtLevelLabel,
    weakestTopicTitle,
    isAdmin,
    isAdminUnlocked,
    showAdminUi,
    isSignedIn,
    currentAdminEmail,
    isSubscriptionActive,
    liveActivityEnabled,
    projectorMode,
    onProjectorModeChange,
    onActiveQuizMobileChange,
    onOpenLogin,
    onOpenSubscription,
    onRefreshSubscriptionStatus,
    refreshingSubscription,
    onSignIn,
    onAddArenaXp,
    onCompleteSession,
    onReportQuestion,
    onAiUsed,
    onUpdateProfile,
    onSeedQuestions,
    onCreateQuestion,
    onCreateQuestionsBatch,
    onDeduplicateQuestions,
    onFetchAllQuestionsForBackup,
    onRestoreBackup,
    onUpdateQuestion,
    onDeleteQuestion,
    onUpdateReportStatus,
    onDeleteReport,
    onUpdateSubscription,
    onToggleLiveActivity,
  } = props;

  const isWaitingForQuestions = questionsLoading && questions.length === 0;

  return (
    <>
      {activeView === 'home' && homeTab !== 'parent' && (
        <HomeView
          activeTab={homeTab}
          onTabChange={onTabChange}
          onNavigate={onNavigate}
          onStartSection={onOpenSessionWithPreset}
          onLaunchMode={(m) => launchSession({ mode: m })}
          onOpenWorkspace={(target) => {
            if (target === 'handbook') {
              setSkilltreeSubMode('handbook');
              onNavigate('skilltree');
              return;
            }
            if (target === 'map') {
              setSkilltreeSubMode('map');
              onNavigate('skilltree');
              return;
            }
            if (target === 'exams') {
              setExamHubMode('omr');
              setSessionSubMode('exam');
              setSessionLaunch(null);
              onNavigate('session');
              return;
            }
            if (target === 'weekly' || target === 'full_exam') {
              setExamHubMode(target);
              setSessionSubMode('exam');
              setSessionLaunch(null);
              onNavigate('session');
            }
          }}
          questions={questions}
          userProfile={displayedUserProfile}
          localXp={localProgress.xp}
          localStreak={localProgress.streak}
          localCompletedIds={localProgress.completedIds}
          prognosticPercent={prognosticPercent}
          dueErrorsCount={dueErrorsCount}
          irtLevelLabel={irtLevelLabel}
          showAdmin={showAdminUi}
          timings={ecoState.timings}
          skillTree={skillTreeSummary}
          avgSeconds={avgSeconds}
          weakTopicLabel={weakestTopicTitle}
          onOpenLogin={onOpenLogin}
          onRefreshSubscriptionStatus={onRefreshSubscriptionStatus}
          refreshingSubscription={refreshingSubscription}
          isPremiumOverride={isAdminUnlocked}
          onOpenSubscription={onOpenSubscription}
        />
      )}

      <Suspense fallback={<ViewLoadingFallback />}>
        {isWaitingForQuestions &&
          (activeView === 'skilltree' ||
            activeView === 'session' ||
            activeView === 'analytics' ||
            activeView === 'arena' ||
            activeView === 'ranking' ||
            activeView === 'parent' ||
            (activeView === 'home' && homeTab === 'parent') ||
            activeView === 'admin') && <ViewLoadingFallback />}

        {activeView === 'skilltree' && !isWaitingForQuestions && (
          <>
            <SkillTreeSubTabs
              skilltreeSubMode={skilltreeSubMode}
              onChangeMode={setSkilltreeSubMode}
            />
            {skilltreeSubMode === 'handbook' ? (
              <QuickHandbookView
                isSubscriptionActive={isSubscriptionActive}
                onOpenSubscription={onOpenSubscription}
              />
            ) : (
              <SkillTreeView
                questions={questions}
                timings={ecoState.timings}
                completedIds={completedIds}
                theta={ecoState.theta}
                isSubscriptionActive={isSubscriptionActive}
                onOpenSubscription={onOpenSubscription}
                onStartNodePractice={(nodeId, m) => launchSession({ mode: m, nodeId })}
                onStartDynamicCatalog={(templateId) => launchSession({ mode: 'dynamic', templateId })}
              />
            )}
          </>
        )}

        {activeView === 'session' && !isWaitingForQuestions && sessionSubMode === 'exam' && (
          <UnifiedExamHub
            questions={questions}
            questionsLoading={questionsLoading}
            activeMode={examHubMode}
            onModeChange={setExamHubMode}
            userGrade={displayedUserProfile?.grade || userProfile?.grade || '4-sinf'}
            studentName={displayedUserProfile?.displayName || userProfile?.displayName || ''}
            isGuest={!isSignedIn}
            isAdmin={isAdmin}
            isUnlocked={isAdminUnlocked}
            isPremium={isSubscriptionActive}
            onOpenSubscription={onOpenSubscription}
            onAddXp={onAddArenaXp}
            onFinishOmr={onCompleteSession}
            onReportQuestion={onReportQuestion}
            onBackToPractice={() => {
              setSessionSubMode('practice');
              setSessionLaunch({ mode: 'adaptive', openSetup: true });
            }}
          />
        )}

        {activeView === 'session' && !isWaitingForQuestions && sessionSubMode === 'practice' && (
          <DailySessionView
            questions={questions}
            questionsLoading={questionsLoading}
            onEnsureSubjectQuestions={onEnsureSessionQuestions}
            launchConfig={sessionLaunch}
            onClearLaunchConfig={() => setSessionLaunch(null)}
            userProfile={displayedUserProfile}
            localWrongIds={localProgress.wrongIds}
            localXp={localProgress.xp}
            localStreak={localProgress.streak}
            theta={ecoState.theta}
            errorBank={ecoState.errorBank}
            onCompleteSession={onCompleteSession}
            onReportQuestion={onReportQuestion}
            onAiUsed={onAiUsed}
            onNavigateAnalytics={() => onNavigate('analytics')}
            onNavigateRanking={() => onNavigate('ranking')}
            projectorMode={projectorMode}
            onProjectorModeChange={onProjectorModeChange}
            onActiveQuizMobileChange={onActiveQuizMobileChange}
            isPremiumOverride={isAdminUnlocked}
            onOpenSubscription={onOpenSubscription}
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

        {activeView === 'analytics' && !isWaitingForQuestions && (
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

        {(activeView === 'arena' || activeView === 'ranking') && !isWaitingForQuestions && (
          <ArenaView
            questions={questions}
            leaderboard={leaderboard}
            userDisplayName={userProfile?.displayName || 'Mehmon o‘quvchi'}
            userDistrict={userProfile?.district || 'Toshkent'}
            userXp={userProfile ? userProfile.xp : localProgress.xp}
            irtLevel={currentIrtLevel}
            isSubscriptionActive={isSubscriptionActive}
            onAddArenaXp={onAddArenaXp}
            onLaunchOmr={() => launchSession({ mode: 'omr' })}
            initialTab={activeView === 'ranking' ? 'ranking' : 'duel'}
            onTabChange={(tab) => {
              if (tab === 'ranking' && activeView !== 'ranking') onNavigate('ranking');
              else if (tab !== 'ranking' && activeView === 'ranking') onNavigate('arena');
            }}
            rankingContent={
              <RankingView
                embedded
                entries={leaderboard}
                userProfile={displayedUserProfile}
                localXp={localProgress.xp}
                localStreak={localProgress.streak}
                onUpdateProfile={onUpdateProfile}
                onSignIn={onSignIn}
              />
            }
          />
        )}

        {activeView === 'trainers' && (
          <div className="space-y-12 pb-16">
            <TrainersView
              isPremium={isSubscriptionActive}
              onOpenSubscription={onOpenSubscription}
            />
            <div className="max-w-[1280px] mx-auto px-4 sm:px-6 lg:px-8">
              {isWaitingForQuestions ? (
                <ViewLoadingFallback />
              ) : (
                <PrintLibrarySection
                  questions={questions}
                  isPremium={isSubscriptionActive}
                  onOpenSubscription={onOpenSubscription}
                />
              )}
            </div>
          </div>
        )}

        {activeView === 'admin' && showAdminUi && !isWaitingForQuestions && (
          <AdminPanelView
            questions={questions}
            students={students}
            leaderboard={leaderboard}
            reports={reports}
            isAdmin={isAdmin}
            isUnlocked={isAdminUnlocked}
            isSignedIn={isSignedIn}
            onSignIn={onSignIn}
            onSeedQuestions={onSeedQuestions}
            onCreateQuestion={onCreateQuestion}
            onCreateQuestionsBatch={onCreateQuestionsBatch}
            onDeduplicateQuestions={onDeduplicateQuestions}
            onFetchAllQuestionsForBackup={onFetchAllQuestionsForBackup}
            onRestoreBackup={onRestoreBackup}
            onUpdateQuestion={onUpdateQuestion}
            onDeleteQuestion={onDeleteQuestion}
            onUpdateReportStatus={onUpdateReportStatus}
            onDeleteReport={onDeleteReport}
            onUpdateSubscription={onUpdateSubscription}
            liveActivityEnabled={liveActivityEnabled}
            onToggleLiveActivity={onToggleLiveActivity}
            currentAdminEmail={currentAdminEmail}
          />
        )}

        {(activeView === 'parent' || (activeView === 'home' && homeTab === 'parent')) && !isWaitingForQuestions && (
          <ParentStrategyView
            userProfile={displayedUserProfile}
            localXp={localProgress.xp}
            localStreak={localProgress.streak}
            totalQuestions={questions.filter((q) => q.status === 'published').length}
            freeQuestions={questions.filter((q) => q.status === 'published' && q.isFreeTier).length}
            prognosticPercent={prognosticPercent}
            avgSeconds={avgSeconds}
            dueErrorsCount={dueErrorsCount}
            weakTopicLabel={weakestTopicTitle}
            onOpenAnalytics={() => onNavigate('analytics')}
            questions={questions}
            timings={ecoState.timings}
            skillTree={skillTreeSummary}
            isAdmin={isAdminUnlocked}
            onRefreshSubscriptionStatus={onRefreshSubscriptionStatus}
            refreshingSubscription={refreshingSubscription}
          />
        )}
      </Suspense>
    </>
  );
}
