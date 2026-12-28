import { useMemo, useState } from 'react';
import { getRankInfo } from '../lib/gamification.ts';
import {
  computeCurriculumSummary,
  getQuestionMonth,
  isFinalMockWeek,
  isMockWeek,
  STAGE_DEFINITIONS,
  type StageNumber,
} from '../lib/curriculum.ts';
import {
  DAILY_FREE_LIMIT,
  getDailyFreeUsage,
  isUserSubscriptionActive,
  type PremiumFeatureInfo,
} from '../lib/accessControl.ts';
import { isTelegramWebApp } from '../lib/telegramWebApp.ts';
import { PlatformGuideSection } from './PlatformGuideSection.tsx';
import { CertificateModal, type CertificateData } from './CertificateModal.tsx';
import { SubscriptionModal } from './SubscriptionModal.tsx';
import { type HomeViewProps } from './homeData.ts';
import { StudentProgressSummary } from './shared/StudentProgressSummary.tsx';
import type { RoadmapProgress, StageProgress, WeekProgress } from './dashboard/dashboardTypes.ts';
import { ParentToolsTab } from './dashboard/ParentToolsTab.tsx';
import { DashboardHeroCard } from './dashboard/DashboardHeroCard.tsx';
import { DashboardWorkspacesGrid, QuickSubjectStrip } from './dashboard/DashboardWorkspacesGrid.tsx';
import { CurriculumRoadmapSection } from './dashboard/CurriculumRoadmapSection.tsx';
import { RankLadderCard } from './dashboard/RankLadderCard.tsx';

export function StudentDashboardView({
  activeTab,
  onNavigate,
  onStartSection,
  onLaunchMode,
  onOpenWorkspace,
  questions,
  userProfile,
  localXp,
  localStreak,
  localCompletedIds,
  prognosticPercent = 0,
  dueErrorsCount = 0,
  irtLevelLabel = 'B · O‘rta',
  showAdmin = false,
  timings = [],
  skillTree = [],
  weakTopicLabel,
  onRefreshSubscriptionStatus,
  refreshingSubscription = false,
  isPremiumOverride = false,
  onOpenSubscription,
}: HomeViewProps) {
  const [selectedStage, setSelectedStage] = useState<StageNumber | null>(null);
  const [certData, setCertData] = useState<CertificateData | null>(null);
  const [statsOpen, setStatsOpen] = useState(false);
  const [subModalOpen, setSubModalOpen] = useState(false);
  const [subModalFeature, setSubModalFeature] = useState<PremiumFeatureInfo | null>(null);

  const openSubModal = (info?: PremiumFeatureInfo) => {
    if (onOpenSubscription) {
      onOpenSubscription(info);
      return;
    }
    setSubModalFeature(info ?? null);
    setSubModalOpen(true);
  };

  const currentXp = userProfile ? userProfile.xp : localXp;
  const currentStreak = userProfile ? userProfile.streak : localStreak;
  const completedIds = userProfile ? userProfile.completedQuestionIds : localCompletedIds;
  const rank = getRankInfo(currentXp);
  const firstName = userProfile?.displayName?.trim().split(/\s+/)[0] || '';

  const subscriptionEndMs =
    userProfile?.subscriptionEndDate !== undefined
      ? userProfile.subscriptionEndDate
      : userProfile?.proExpiresAt ?? null;
  const isSubscriptionActive = isUserSubscriptionActive(userProfile) || isPremiumOverride;
  const dailyFreeCompleted = useMemo(
    () => (userProfile?.uid ? getDailyFreeUsage(userProfile.uid).completedCount : 0),
    [userProfile?.uid],
  );
  const dailyLimitReached = Boolean(
    userProfile && !isSubscriptionActive && dailyFreeCompleted >= DAILY_FREE_LIMIT,
  );
  const subscriptionEndLabel = useMemo(() => {
    if (!isSubscriptionActive) return '';
    if (!subscriptionEndMs) return 'Cheksiz muddat';
    try {
      return new Date(subscriptionEndMs).toLocaleDateString('uz-UZ', {
        day: '2-digit',
        month: '2-digit',
        year: 'numeric',
      });
    } catch {
      return new Date(subscriptionEndMs).toISOString().slice(0, 10);
    }
  }, [isSubscriptionActive, subscriptionEndMs]);
  const telegramCode = useMemo(() => {
    if (userProfile?.uid) {
      return userProfile.uid.replace(/[^A-Za-z0-9]/g, '').slice(0, 10).toUpperCase() || 'PMSTUDENT';
    }
    return 'PMSTUDENT';
  }, [userProfile?.uid]);

  const publishedQuestions = useMemo(
    () => questions.filter((q) => q.status === 'published'),
    [questions],
  );
  const summary = useMemo(
    () => computeCurriculumSummary(publishedQuestions),
    [publishedQuestions],
  );

  const roadmapProgress = useMemo<RoadmapProgress>(() => {
    const completedSet = new Set(completedIds);
    const byWeek: Record<number, WeekProgress> = {};

    for (let w = 1; w <= 36; w++) {
      byWeek[w] = {
        week: w,
        month: getQuestionMonth(w),
        total: 0,
        completed: 0,
        isDone: false,
        isMock: isMockWeek(w),
        isFinalMock: isFinalMockWeek(w),
      };
    }

    let totalCompletedQuestions = 0;
    for (const q of publishedQuestions) {
      const done = completedSet.has(q.id);
      if (done) totalCompletedQuestions += 1;
      const entry = byWeek[q.week];
      if (entry) {
        entry.total += 1;
        if (done) entry.completed += 1;
      }
    }

    let totalCompletedWeeks = 0;
    let firstOpenWeek: number | null = null;
    for (let w = 1; w <= 36; w++) {
      const entry = byWeek[w];
      entry.isDone = entry.total > 0 && entry.completed >= entry.total;
      if (entry.isDone) totalCompletedWeeks += 1;
      else if (firstOpenWeek === null && entry.total > 0) firstOpenWeek = w;
    }

    const emptyStage = (): StageProgress => ({
      completedWeeks: 0,
      totalWeeks: 12,
      remainingWeeks: 12,
      completedQuestions: 0,
      totalQuestions: 0,
      pct: 0,
      nextWeek: null,
    });
    const byStage: Record<StageNumber, StageProgress> = {
      1: emptyStage(),
      2: emptyStage(),
      3: emptyStage(),
    };

    for (const stDef of STAGE_DEFINITIONS) {
      let cw = 0;
      let cq = 0;
      let tq = 0;
      let nw: number | null = null;
      for (let w = stDef.weekStart; w <= stDef.weekEnd; w++) {
        const entry = byWeek[w];
        if (!entry) continue;
        cq += entry.completed;
        tq += entry.total;
        if (entry.isDone) cw += 1;
        else if (nw === null && entry.total > 0) nw = w;
      }
      const totalWeeks = stDef.weekEnd - stDef.weekStart + 1;
      byStage[stDef.stage] = {
        completedWeeks: cw,
        totalWeeks,
        remainingWeeks: Math.max(0, totalWeeks - cw),
        completedQuestions: cq,
        totalQuestions: tq,
        pct: totalWeeks > 0 ? Math.round((cw / totalWeeks) * 100) : 0,
        nextWeek: nw,
      };
    }

    const overallPct =
      publishedQuestions.length > 0
        ? Math.round((totalCompletedQuestions / publishedQuestions.length) * 100)
        : 0;

    return {
      byWeek,
      byStage,
      totalCompletedQuestions,
      remainingQuestions: Math.max(0, publishedQuestions.length - totalCompletedQuestions),
      totalCompletedWeeks,
      firstOpenWeek: firstOpenWeek ?? 1,
      overallPct,
    };
  }, [completedIds, publishedQuestions]);

  const bottomPad = isTelegramWebApp() ? 'pb-8' : 'pb-20';

  if (activeTab === 'guide') {
    return (
      <div className={`space-y-8 sm:space-y-12 pt-6 sm:pt-8 ${bottomPad}`}>
        <PlatformGuideSection
          onNavigate={onNavigate}
          onLaunchMode={onLaunchMode}
          onOpenWorkspace={onOpenWorkspace}
          isSignedIn
          alwaysOpen
        />
      </div>
    );
  }

  if (activeTab === 'parent') {
    return (
      <ParentToolsTab
        bottomPad={bottomPad}
        showAdmin={showAdmin}
        isSubscriptionActive={isSubscriptionActive}
        summary={summary}
        irtLevelLabel={irtLevelLabel}
        prognosticPercent={prognosticPercent}
        dueErrorsCount={dueErrorsCount}
        currentXp={currentXp}
        currentStreak={currentStreak}
        timings={timings}
        skillTree={skillTree}
        weakTopicLabel={weakTopicLabel}
        roadmapProgress={roadmapProgress}
        statsOpen={statsOpen}
        onToggleStats={() => setStatsOpen((prev) => !prev)}
        onNavigate={onNavigate}
        onLaunchMode={onLaunchMode}
      />
    );
  }

  return (
    <div className={`space-y-8 sm:space-y-10 pt-5 sm:pt-7 ${bottomPad}`}>
      <section className="max-w-[1280px] mx-auto px-4 sm:px-6 lg:px-8 space-y-5">
        <DashboardHeroCard
          firstName={firstName}
          rankTitle={rank.title}
          completedQuestions={roadmapProgress.totalCompletedQuestions}
          totalQuestions={summary.total}
          currentStreak={currentStreak}
          currentXp={currentXp}
          dueErrorsCount={dueErrorsCount}
          dailyLimitReached={dailyLimitReached}
          isSubscriptionActive={isSubscriptionActive}
          subscriptionEndLabel={subscriptionEndLabel}
          refreshingSubscription={refreshingSubscription}
          onStartSection={onStartSection}
          onLaunchMode={onLaunchMode}
          onNavigate={onNavigate}
          onOpenSubscription={() => setSubModalOpen(true)}
          onRefreshSubscriptionStatus={onRefreshSubscriptionStatus}
        />

        <div className="card-soft rounded-3xl p-4 sm:p-5">
          <StudentProgressSummary
            totalXp={currentXp}
            currentStreak={currentStreak}
            timings={timings}
            skillTree={skillTree}
            weakTopicLabel={weakTopicLabel}
            showKpis={false}
            compact
            onOpenAnalytics={() => onNavigate('analytics')}
          />
        </div>

        <DashboardWorkspacesGrid
          dueErrorsCount={dueErrorsCount}
          isSubscriptionActive={isSubscriptionActive}
          onNavigate={onNavigate}
          onLaunchMode={onLaunchMode}
          onOpenWorkspace={onOpenWorkspace}
          onOpenSubModal={openSubModal}
        />
      </section>

      <QuickSubjectStrip onStartSection={onStartSection} />

      <CurriculumRoadmapSection
        selectedStage={selectedStage}
        onSelectStage={setSelectedStage}
        summary={summary}
        roadmapProgress={roadmapProgress}
        studentName={userProfile?.displayName || ''}
        onStartSection={onStartSection}
        onLaunchMode={onLaunchMode}
        onOpenWorkspace={onOpenWorkspace}
        onNavigate={onNavigate}
        onOpenCertificate={setCertData}
      />

      <RankLadderCard currentXp={currentXp} rankTitle={rank.title} />

      <CertificateModal
        open={Boolean(certData)}
        data={certData}
        isPremium={isSubscriptionActive}
        onOpenSubscription={openSubModal}
        onClose={() => setCertData(null)}
      />

      <SubscriptionModal
        open={subModalOpen}
        initialPlan="90d"
        userProfile={userProfile}
        telegramCode={telegramCode}
        totalQuestions={summary.total}
        featureInfo={subModalFeature}
        onClose={() => {
          setSubModalOpen(false);
          setSubModalFeature(null);
        }}
      />
    </div>
  );
}
