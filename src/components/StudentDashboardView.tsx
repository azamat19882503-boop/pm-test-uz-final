import { useMemo, useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  Award,
  BarChart3,
  BookOpen,
  Calculator,
  CalendarDays,
  CheckCircle2,
  ChevronDown,
  ClipboardCheck,
  ClipboardList,
  Compass,
  Crown,
  FileCheck2,
  Flame,
  HeartHandshake,
  Map as MapIcon,
  Play,
  RefreshCw,
  Rocket,
  RotateCcw,
  Swords,
  Trophy,
} from 'lucide-react';
import type { AppView } from '../types.ts';
import { getRankInfo, RANKS } from '../lib/gamification.ts';
import {
  computeCurriculumSummary,
  getQuestionMonth,
  isFinalMockWeek,
  isMockWeek,
  MONTH_DEFINITIONS,
  STAGE_DEFINITIONS,
  type StageNumber,
} from '../lib/curriculum.ts';
import { PlatformGuideSection } from './PlatformGuideSection.tsx';
import { CertificateModal, type CertificateData } from './CertificateModal.tsx';
import { SubscriptionModal } from './SubscriptionModal.tsx';
import { progressWidthClass, SUBJECT_CARDS, type HomeViewProps } from './homeData.ts';
import { StudentProgressSummary } from './shared/StudentProgressSummary.tsx';
import {
  DAILY_FREE_LIMIT,
  DAILY_FREE_LIMIT_MESSAGE,
  getDailyFreeUsage,
  isUserSubscriptionActive,
  PREMIUM_FEATURES,
  type PremiumFeatureInfo,
} from '../lib/accessControl.ts';
import { PremiumBadge } from './PremiumBadge.tsx';
import { isTelegramWebApp } from '../lib/telegramWebApp.ts';

const STAGE_STYLES: Record<
  StageNumber,
  {
    tint: string;
    iconSolid: string;
    countText: string;
    actionText: string;
    barBg: string;
    topBar: string;
    monthHover: string;
    borderActive: string;
  }
> = {
  1: {
    tint: 'bg-[#EFF6FF]',
    iconSolid:
      'bg-gradient-to-br from-[#3B82F6] to-[#2563EB] text-white shadow-[0_8px_18px_-8px_rgba(37,99,235,0.6)]',
    countText: 'text-[#1D4ED8]',
    actionText: 'text-[#1D4ED8] hover:text-[#1E40AF]',
    barBg: 'bg-gradient-to-r from-[#2563EB] to-[#38BDF8]',
    topBar: 'bg-gradient-to-r from-[#2563EB] to-[#38BDF8]',
    monthHover: 'hover:bg-[#EFF6FF] hover:border-[#93C5FD]',
    borderActive: 'border-[#2563EB]',
  },
  2: {
    tint: 'bg-[#F0FDFA]',
    iconSolid:
      'bg-gradient-to-br from-[#14B8A6] to-[#0D9488] text-white shadow-[0_8px_18px_-8px_rgba(13,148,136,0.6)]',
    countText: 'text-[#0F766E]',
    actionText: 'text-[#0F766E] hover:text-[#115E59]',
    barBg: 'bg-gradient-to-r from-[#0D9488] to-[#34D399]',
    topBar: 'bg-gradient-to-r from-[#0D9488] to-[#34D399]',
    monthHover: 'hover:bg-[#F0FDFA] hover:border-[#5EEAD4]',
    borderActive: 'border-[#0D9488]',
  },
  3: {
    tint: 'bg-[#FFFBEB]',
    iconSolid:
      'bg-gradient-to-br from-[#FBBF24] to-[#D97706] text-white shadow-[0_8px_18px_-8px_rgba(217,119,6,0.6)]',
    countText: 'text-[#B45309]',
    actionText: 'text-[#B45309] hover:text-[#92400E]',
    barBg: 'bg-gradient-to-r from-[#F59E0B] to-[#EA580C]',
    topBar: 'bg-gradient-to-r from-[#F59E0B] to-[#EA580C]',
    monthHover: 'hover:bg-[#FFFBEB] hover:border-[#FCD34D]',
    borderActive: 'border-[#D97706]',
  },
};

const STAGE_ICONS: Record<StageNumber, typeof Compass> = {
  1: Compass,
  2: Rocket,
  3: Trophy,
};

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

  const roadmapProgress = useMemo(() => {
    const completedSet = new Set(completedIds);
    const byWeek: Record<
      number,
      {
        week: number;
        month: number;
        total: number;
        completed: number;
        isDone: boolean;
        isMock: boolean;
        isFinalMock: boolean;
      }
    > = {};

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

    const byStage: Record<
      StageNumber,
      {
        completedWeeks: number;
        totalWeeks: number;
        remainingWeeks: number;
        completedQuestions: number;
        totalQuestions: number;
        pct: number;
        nextWeek: number | null;
      }
    > = {
      1: {
        completedWeeks: 0,
        totalWeeks: 12,
        remainingWeeks: 12,
        completedQuestions: 0,
        totalQuestions: 0,
        pct: 0,
        nextWeek: null,
      },
      2: {
        completedWeeks: 0,
        totalWeeks: 12,
        remainingWeeks: 12,
        completedQuestions: 0,
        totalQuestions: 0,
        pct: 0,
        nextWeek: null,
      },
      3: {
        completedWeeks: 0,
        totalWeeks: 12,
        remainingWeeks: 12,
        completedQuestions: 0,
        totalQuestions: 0,
        pct: 0,
        nextWeek: null,
      },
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
      <div className={`space-y-8 sm:space-y-10 pt-6 sm:pt-8 ${bottomPad}`}>
        <section className="max-w-[1280px] mx-auto px-4 sm:px-6 lg:px-8 space-y-5">
          <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-2">
            <div>
              <p className="text-xs font-semibold tracking-wide text-[#059669]">
                Ota-ona vositalari
              </p>
              <h1 className="font-display text-2xl sm:text-3xl font-extrabold text-[#0F2140] tracking-[-0.024em]">
                Kabinet, tahlil va nazorat
              </h1>
            </div>
            <button
              type="button"
              onClick={() => onNavigate('parent')}
              className="btn-primary-soft px-5 py-2.5 rounded-xl text-xs sm:text-sm font-bold inline-flex items-center gap-2 whitespace-nowrap self-start sm:self-auto cursor-pointer"
            >
              <BookOpen className="w-4 h-4 shrink-0" />
              <span>Haftalik hisobot va tariflar</span>
            </button>
          </div>

          <div
            className={`grid grid-cols-1 gap-4 ${
              showAdmin ? 'sm:grid-cols-2 lg:grid-cols-4' : 'md:grid-cols-3'
            }`}
          >
            {[
              {
                title: 'Ota-ona kabineti',
                desc: 'Haftalik xulosa, chop etiladigan PDF va obuna',
                icon: HeartHandshake,
                iconBg:
                  'bg-gradient-to-br from-[#FB923C] to-[#EA580C] text-white shadow-[0_8px_18px_-8px_rgba(234,88,12,0.65)]',
                cardTint: 'bg-gradient-to-br from-white to-[#FFF7ED] hover:border-[#FB923C]',
                titleHover: 'group-hover:text-[#C2410C]',
                view: 'parent' as AppView,
              },
              {
                title: 'Natija va vaqt tahlili',
                desc: 'Kuchli va zaif mavzular, xatolar savatchasi va tezlik',
                icon: BarChart3,
                iconBg:
                  'bg-gradient-to-br from-[#14B8A6] to-[#059669] text-white shadow-[0_8px_18px_-8px_rgba(13,148,136,0.65)]',
                cardTint: 'bg-gradient-to-br from-white to-[#F0FDFA] hover:border-[#2DD4BF]',
                titleHover: 'group-hover:text-[#0F766E]',
                view: 'analytics' as AppView,
              },
              {
                title: 'Respublika reytingi',
                desc: 'Viloyat va maktablar kesimida o‘quvchining o‘rni',
                icon: Trophy,
                iconBg:
                  'bg-gradient-to-br from-[#3B82F6] to-[#2563EB] text-white shadow-[0_8px_18px_-8px_rgba(37,99,235,0.65)]',
                cardTint: 'bg-gradient-to-br from-white to-[#EFF6FF] hover:border-[#60A5FA]',
                titleHover: 'group-hover:text-[#1D4ED8]',
                view: 'ranking' as AppView,
              },
              ...(showAdmin
                ? [
                    {
                      title: 'Ustozlar bo‘limi',
                      desc: 'Vazifa berish, guruh nazorati va varaqalar',
                      icon: ClipboardList,
                      iconBg:
                        'bg-gradient-to-br from-[#FBBF24] to-[#D97706] text-white shadow-[0_8px_18px_-8px_rgba(217,119,6,0.65)]',
                      cardTint: 'bg-gradient-to-br from-white to-[#FFFBEB] hover:border-[#FBBF24]',
                      titleHover: 'group-hover:text-[#B45309]',
                      view: 'admin' as AppView,
                    },
                  ]
                : []),
            ].map((card) => {
              const Icon = card.icon;
              return (
                <button
                  key={card.title}
                  type="button"
                  onClick={() => onNavigate(card.view)}
                  className={`card-soft card-vibrant-hover rounded-2xl p-5 text-left flex items-start gap-4 cursor-pointer group ${card.cardTint}`}
                >
                  <div
                    className={`w-11 h-11 rounded-2xl flex items-center justify-center shrink-0 ${card.iconBg}`}
                  >
                    <Icon className="w-5 h-5" />
                  </div>
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <div
                        className={`font-display font-bold text-sm sm:text-[15px] text-[#0F2140] transition-colors ${card.titleHover}`}
                      >
                        {card.title}
                      </div>
                      {!isSubscriptionActive && (card.view === 'parent' || card.view === 'analytics') && (
                        <PremiumBadge tone="gold" />
                      )}
                    </div>
                    <p className="text-xs text-[#425470] mt-1 leading-snug">{card.desc}</p>
                  </div>
                </button>
              );
            })}
          </div>
        </section>

        <section className="max-w-[1280px] mx-auto px-4 sm:px-6 lg:px-8 space-y-4">
          <div className="card-soft rounded-3xl overflow-hidden">
            <div
              aria-hidden="true"
              className="h-1.5 w-full bg-[linear-gradient(90deg,#2563EB_0%,#0D9488_36%,#F59E0B_70%,#EA580C_100%)]"
            />
            <div className="p-5 sm:p-6 grid grid-cols-2 lg:grid-cols-4 gap-5 lg:gap-8 lg:divide-x divide-[#E3ECF8]">
              <button
                type="button"
                onClick={() => onNavigate('skilltree')}
                className="text-left group cursor-pointer"
              >
                <p className="font-mono tabular-nums text-2xl sm:text-3xl font-bold text-[#2563EB] group-hover:underline">
                  {summary.total} ta
                </p>
                <p className="text-xs sm:text-sm text-[#425470] mt-1 font-medium">
                  Savollar bazasi ·{' '}
                  {irtLevelLabel.startsWith('A')
                    ? 'Boshlang‘ich'
                    : irtLevelLabel.startsWith('B')
                      ? 'O‘rta'
                      : 'Yuqori'}
                </p>
              </button>
              <button
                type="button"
                onClick={() => onNavigate('analytics')}
                className="text-left lg:pl-8 group cursor-pointer"
              >
                <p className="font-mono tabular-nums text-2xl sm:text-3xl font-bold text-[#0D9488] group-hover:underline">
                  {prognosticPercent > 0 ? `${prognosticPercent}%` : '—'}
                </p>
                <p className="text-xs sm:text-sm text-[#425470] mt-1 font-medium">
                  Kutilayotgan natija
                </p>
              </button>
              <button
                type="button"
                onClick={() => (onLaunchMode ? onLaunchMode('error_bank') : onNavigate('analytics'))}
                className="text-left lg:pl-8 group cursor-pointer"
              >
                <p className="font-mono tabular-nums text-2xl sm:text-3xl font-bold text-[#EA580C] group-hover:underline">
                  {dueErrorsCount} ta
                </p>
                <p className="text-xs sm:text-sm text-[#425470] mt-1 font-medium">
                  Bugungi xatolar
                </p>
              </button>
              <button
                type="button"
                onClick={() => (onLaunchMode ? onLaunchMode('omr') : onNavigate('session'))}
                className="text-left lg:pl-8 group cursor-pointer"
              >
                <p className="font-mono tabular-nums text-xl sm:text-2xl font-bold text-[#D97706] group-hover:underline">
                  40 savol
                </p>
                <p className="text-xs sm:text-sm text-[#425470] mt-1 font-medium">
                  Imtihon javoblar varaqasi
                </p>
              </button>
            </div>
          </div>

          <div className="card-soft rounded-3xl p-5 sm:p-6">
            <StudentProgressSummary
              totalXp={currentXp}
              currentStreak={currentStreak}
              timings={timings}
              skillTree={skillTree}
              weakTopicLabel={weakTopicLabel}
              curriculumProgress={{
                overallPct: roadmapProgress.overallPct,
                completedWeeks: roadmapProgress.totalCompletedWeeks,
                totalWeeks: 36,
                remainingQuestions: roadmapProgress.remainingQuestions,
              }}
              onOpenAnalytics={() => onNavigate('analytics')}
            />
          </div>

          <div className="card-soft rounded-2xl overflow-hidden">
            <button
              type="button"
              aria-expanded={statsOpen}
              onClick={() => setStatsOpen((prev) => !prev)}
              className="w-full px-5 py-3.5 flex items-center justify-between gap-3 text-left hover:bg-[#F5F9FF]/70 transition-colors cursor-pointer"
            >
              <span className="text-sm font-bold text-[#0F2140]">
                Baza tarkibi va batafsil statistika ({summary.total} ta savol)
              </span>
              <ChevronDown
                className={`w-4 h-4 text-[#425470] shrink-0 transition-transform duration-200 ${
                  statsOpen ? 'rotate-180 text-[#2563EB]' : ''
                }`}
              />
            </button>
            {statsOpen && (
              <div className="px-5 pb-5 pt-2 border-t border-[#E6EEF7] flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4 lg:gap-0 divide-y lg:divide-y-0 lg:divide-x divide-[#E6EEF7]">
                <div className="pt-0 lg:px-5 lg:flex-auto text-center">
                  <p className="text-xs font-medium text-slate-500 mb-1">Fanlar bo‘yicha</p>
                  <p className="text-[13px] xl:text-sm font-medium text-[#10203A] tabular-nums lg:whitespace-nowrap">
                    <span className="whitespace-nowrap">
                      Matematika -{' '}
                      <span className="font-mono font-semibold text-[#2563EB]">
                        {summary.bySubject.matematika} ta
                      </span>
                    </span>
                    <span className="mx-1.5 xl:mx-2 text-slate-300">·</span>
                    <span className="whitespace-nowrap">
                      Mantiq -{' '}
                      <span className="font-mono font-semibold text-[#0D9488]">
                        {summary.bySubject.mantiq} ta
                      </span>
                    </span>
                    <span className="mx-1.5 xl:mx-2 text-slate-300">·</span>
                    <span className="whitespace-nowrap">
                      Ingliz tili -{' '}
                      <span className="font-mono font-semibold text-[#EA580C]">
                        {summary.bySubject.ingliz_tili} ta
                      </span>
                    </span>
                  </p>
                </div>
                <div className="pt-4 lg:pt-0 lg:px-5 lg:flex-auto text-center">
                  <p className="text-xs font-medium text-slate-500 mb-1">Qiyinlik darajasi</p>
                  <p className="text-[13px] xl:text-sm font-medium text-[#10203A] tabular-nums lg:whitespace-nowrap">
                    <span className="whitespace-nowrap">
                      Oson - <span className="font-mono font-semibold">{summary.byDifficulty.oson} ta</span>
                    </span>
                    <span className="mx-1.5 xl:mx-2 text-slate-300">·</span>
                    <span className="whitespace-nowrap">
                      O‘rta -{' '}
                      <span className="font-mono font-semibold">{summary.byDifficulty.orta} ta</span>
                    </span>
                    <span className="mx-1.5 xl:mx-2 text-slate-300">·</span>
                    <span className="whitespace-nowrap">
                      Qiyin -{' '}
                      <span className="font-mono font-semibold">{summary.byDifficulty.qiyin} ta</span>
                    </span>
                  </p>
                </div>
                <div className="pt-4 lg:pt-0 lg:px-5 lg:flex-auto text-center">
                  <p className="text-xs font-medium text-slate-500 mb-1">Savollar tarkibi</p>
                  <p className="text-[13px] xl:text-sm font-medium text-[#10203A] tabular-nums lg:whitespace-nowrap">
                    <span className="whitespace-nowrap">
                      Bepul -{' '}
                      <span className="font-mono font-semibold text-[#059669]">
                        {summary.freeCount} ta
                      </span>
                    </span>
                    <span className="mx-1.5 xl:mx-2 text-slate-300">·</span>
                    <span className="whitespace-nowrap">
                      To‘liq obuna -{' '}
                      <span className="font-mono font-semibold text-[#2563EB]">
                        {summary.proCount} ta
                      </span>
                    </span>
                  </p>
                </div>
              </div>
            )}
          </div>
        </section>
      </div>
    );
  }

  return (
    <div className={`space-y-8 sm:space-y-10 pt-5 sm:pt-7 ${bottomPad}`}>
      {/* Top Action Card: Daily 5-Question Practice + Streak + Score (no ads/promos) */}
      <section className="max-w-[1280px] mx-auto px-4 sm:px-6 lg:px-8 space-y-5">
        <div className="card-soft rounded-3xl overflow-hidden bg-gradient-to-br from-white via-[#F5FAFF] to-[#EFF6FF]">
          <div className="h-1.5 w-full bg-gradient-to-r from-[#2563EB] via-[#0D9488] to-[#F59E0B]" aria-hidden="true" />
          <div className="p-5 sm:p-7 flex flex-col lg:flex-row lg:items-center justify-between gap-5">
            <div className="space-y-3">
              <div className="space-y-1">
                <h1 className="font-display text-2xl sm:text-3xl font-extrabold text-[#0F2140] tracking-[-0.025em]">
                  {firstName ? `Salom, ${firstName}!` : 'Bugungi mashqlar tayyor'}
                </h1>
                <p className="text-sm text-[#425470]">
                  Darajangiz: <span className="font-bold text-[#0F2140]">{rank.title}</span>
                  {' · '}
                  <span className="tabular-nums">
                    {roadmapProgress.totalCompletedQuestions} / {summary.total} savol yechilgan
                  </span>
                </p>
              </div>

              <div className="grid grid-cols-3 gap-2.5 sm:gap-3 max-w-md">
                <div className="rounded-2xl bg-white border border-[#E2ECF8] px-3 sm:px-4 py-2.5">
                  <p className="text-[11px] font-medium text-[#617492]">Ketma-ketlik</p>
                  <p className="font-mono tabular-nums text-base sm:text-lg font-extrabold text-[#EA580C] inline-flex items-center gap-1 mt-0.5">
                    <Flame className="w-4 h-4 shrink-0" />
                    <span>{currentStreak} kun</span>
                  </p>
                </div>
                <div className="rounded-2xl bg-white border border-[#E2ECF8] px-3 sm:px-4 py-2.5">
                  <p className="text-[11px] font-medium text-[#617492]">Ballar</p>
                  <p className="font-mono tabular-nums text-base sm:text-lg font-extrabold text-[#1D4ED8] mt-0.5">
                    {currentXp} XP
                  </p>
                </div>
                <div className="rounded-2xl bg-white border border-[#E2ECF8] px-3 sm:px-4 py-2.5">
                  <p className="text-[11px] font-medium text-[#617492]">Xatolar</p>
                  <p className="font-mono tabular-nums text-base sm:text-lg font-extrabold text-[#0F766E] mt-0.5">
                    {dueErrorsCount} ta
                  </p>
                </div>
              </div>
            </div>

            <div className="flex flex-col sm:flex-row lg:flex-col items-stretch gap-2.5 shrink-0">
              {dailyLimitReached ? (
                <button
                  type="button"
                  onClick={() => setSubModalOpen(true)}
                  className="btn-gold-soft inline-flex items-center justify-center gap-2.5 px-7 py-4 text-base font-extrabold rounded-2xl whitespace-nowrap cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#D97706] focus-visible:ring-offset-2"
                >
                  <Crown className="w-5 h-5 shrink-0" />
                  <span>Obunani faollashtirish</span>
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => onStartSection({ questionCount: 5 })}
                  className="btn-primary-soft inline-flex items-center justify-center gap-2.5 px-7 py-4 text-base font-extrabold rounded-2xl shadow-[0_14px_30px_-10px_rgba(37,99,235,0.55)] whitespace-nowrap cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#2563EB] focus-visible:ring-offset-2"
                >
                  <Play className="w-5 h-5 fill-current shrink-0" />
                  <span>Bugungi 5 ta kunlik mashq</span>
                </button>
              )}

              {!isSubscriptionActive && !dailyLimitReached && (
                <p className="text-[11px] font-semibold text-[#059669] text-center">
                  Bepul tarif: bugun 1 marta (5 ta savol) ochiq
                </p>
              )}

              {dueErrorsCount > 0 && (
                <button
                  type="button"
                  onClick={() => (onLaunchMode ? onLaunchMode('error_bank') : onNavigate('analytics'))}
                  className="btn-secondary-soft inline-flex items-center justify-center gap-2 px-5 py-2.5 text-xs sm:text-sm font-bold text-[#C2410C] border-[#FED7AA] hover:border-[#FB923C] rounded-xl whitespace-nowrap cursor-pointer"
                >
                  <RotateCcw className="w-4 h-4 shrink-0" />
                  <span>Xatolarni qayta ishlash ({dueErrorsCount} ta)</span>
                </button>
              )}
            </div>
          </div>

          {dailyLimitReached && (
            <div className="px-5 sm:px-7 py-4 bg-[#FFFBEB] border-t border-[#FCD34D] flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <p className="text-xs sm:text-sm font-semibold text-[#92400E] leading-relaxed">
                {DAILY_FREE_LIMIT_MESSAGE}
              </p>
              <button
                type="button"
                onClick={() => setSubModalOpen(true)}
                className="btn-gold-soft h-10 px-4 rounded-xl text-xs font-bold inline-flex items-center justify-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer"
              >
                <Crown className="w-3.5 h-3.5" />
                <span>Obunani faollashtirish</span>
              </button>
            </div>
          )}

          {/* Subscription status strip */}
          <div className="px-5 sm:px-7 py-3.5 bg-[#F8FAFE] border-t border-[#E2ECF8] flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-2.5 text-xs sm:text-sm">
              <span
                className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-lg border font-bold ${
                  isSubscriptionActive
                    ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
                    : 'bg-slate-100 border-slate-200 text-slate-700'
                }`}
              >
                <Crown className={`w-3.5 h-3.5 ${isSubscriptionActive ? 'text-emerald-600' : 'text-slate-500'}`} />
                <span>Obuna holati: {isSubscriptionActive ? 'Faol' : 'Faol emas'}</span>
              </span>
              {isSubscriptionActive ? (
                <span className="text-slate-600 font-medium">
                  Tugash sanasi: <strong className="text-[#0F2140]">{subscriptionEndLabel}</strong>
                </span>
              ) : (
                <span className="text-slate-500">
                  Barcha testlar va tushuntirishlarni ochish uchun obunani faollashtiring.
                </span>
              )}
            </div>
            <div className="flex flex-wrap items-center gap-2 shrink-0">
              {onRefreshSubscriptionStatus && (
                <button
                  type="button"
                  onClick={() => void onRefreshSubscriptionStatus()}
                  disabled={refreshingSubscription}
                  className="h-9 px-3 rounded-xl border border-[#CBD5E1] bg-white hover:bg-slate-50 text-xs font-semibold text-slate-700 inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-60"
                >
                  <RefreshCw className={`w-3.5 h-3.5 ${refreshingSubscription ? 'animate-spin' : ''}`} />
                  <span>Yangilash</span>
                </button>
              )}
              <button
                type="button"
                onClick={() => setSubModalOpen(true)}
                className="h-9 px-4 rounded-xl bg-[#2563EB] hover:bg-[#1D4ED8] text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer transition-colors"
              >
                <Crown className="w-3.5 h-3.5" />
                <span>{isSubscriptionActive ? 'Muddatni uzaytirish' : 'Obunani faollashtirish'}</span>
              </button>
            </div>
          </div>
        </div>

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

        {/* Core Workspaces */}
        <div className="space-y-3">
          <h2 className="font-display text-lg sm:text-xl font-bold text-[#0F2140]">
            Asosiy bo‘limlar
          </h2>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5 sm:gap-4">
            {[
              {
                title: 'Bilimlar xaritasi',
                desc: 'Mavzular, darajalar va bo‘limlar bo‘yicha mashq',
                icon: MapIcon,
                iconBg:
                  'bg-gradient-to-br from-[#0284C7] to-[#2563EB] text-white shadow-[0_8px_18px_-8px_rgba(2,132,199,0.65)]',
                cardTint: 'bg-gradient-to-br from-white to-[#F0F9FF] hover:border-[#38BDF8]',
                titleHover: 'group-hover:text-[#0284C7]',
                onClick: () =>
                  onOpenWorkspace ? onOpenWorkspace('map') : onNavigate('skilltree'),
              },
              {
                title: 'Haftalik sinov (1–36)',
                desc: '9 oylik reja va taymerli sinov testlari',
                icon: CalendarDays,
                iconBg:
                  'bg-gradient-to-br from-[#1E40AF] to-[#2563EB] text-white shadow-[0_8px_18px_-8px_rgba(30,64,175,0.65)]',
                cardTint: 'bg-gradient-to-br from-white to-[#EFF6FF] hover:border-[#60A5FA]',
                titleHover: 'group-hover:text-[#1D4ED8]',
                premiumFeature: PREMIUM_FEATURES.weekly,
                onClick: () =>
                  onOpenWorkspace ? onOpenWorkspace('weekly') : onNavigate('session'),
              },
              {
                title: '1- va 2-bosqich imtihon',
                desc: '30/40 savollik to‘liq sinov imtihonlari',
                icon: ClipboardCheck,
                iconBg:
                  'bg-gradient-to-br from-[#1E3A8A] to-[#4F46E5] text-white shadow-[0_8px_18px_-8px_rgba(67,56,202,0.65)]',
                cardTint: 'bg-gradient-to-br from-white to-[#EEF2FF] hover:border-[#818CF8]',
                titleHover: 'group-hover:text-[#3730A3]',
                premiumFeature: PREMIUM_FEATURES.full_exam,
                onClick: () =>
                  onOpenWorkspace ? onOpenWorkspace('full_exam') : onNavigate('session'),
              },
              {
                title: 'Elektron qo‘llanma',
                desc: 'Oltin formulalar, qoidalar va fleshkartalar',
                icon: BookOpen,
                iconBg:
                  'bg-gradient-to-br from-[#0A1938] to-[#1E3A8A] text-white shadow-[0_8px_18px_-8px_rgba(15,23,42,0.65)]',
                cardTint: 'bg-gradient-to-br from-white to-[#F8FAFC] hover:border-[#64748B]',
                titleHover: 'group-hover:text-[#0F2140]',
                onClick: () =>
                  onOpenWorkspace ? onOpenWorkspace('handbook') : onNavigate('skilltree'),
              },
              {
                title: `Bugungi xatolar (${dueErrorsCount})`,
                desc: 'Xato savollarni qayta ishlab mustahkamlash',
                icon: RotateCcw,
                iconBg:
                  'bg-gradient-to-br from-[#FB923C] to-[#EA580C] text-white shadow-[0_8px_18px_-8px_rgba(234,88,12,0.65)]',
                cardTint: 'bg-gradient-to-br from-white to-[#FFF7ED] hover:border-[#FB923C]',
                titleHover: 'group-hover:text-[#C2410C]',
                onClick: () =>
                  onLaunchMode ? onLaunchMode('error_bank') : onNavigate('analytics'),
              },
              {
                title: 'Javoblar varaqasi (OMR)',
                desc: 'Haqiqiy imtihon blankini to‘ldirish mashqi',
                icon: FileCheck2,
                iconBg:
                  'bg-gradient-to-br from-[#FBBF24] to-[#D97706] text-white shadow-[0_8px_18px_-8px_rgba(217,119,6,0.65)]',
                cardTint: 'bg-gradient-to-br from-white to-[#FFFBEB] hover:border-[#FBBF24]',
                titleHover: 'group-hover:text-[#B45309]',
                premiumFeature: PREMIUM_FEATURES.omr,
                onClick: () => (onLaunchMode ? onLaunchMode('omr') : onNavigate('session')),
              },
              {
                title: 'Bilimlar bellashuvi',
                desc: '5 daqiqalik o‘yin va respublika reytingi',
                icon: Swords,
                iconBg:
                  'bg-gradient-to-br from-[#3B82F6] to-[#4F46E5] text-white shadow-[0_8px_18px_-8px_rgba(37,99,235,0.65)]',
                cardTint: 'bg-gradient-to-br from-white to-[#EFF6FF] hover:border-[#60A5FA]',
                titleHover: 'group-hover:text-[#1D4ED8]',
                onClick: () => onNavigate('arena'),
              },
              {
                title: 'Tezkor trenajyorlar',
                desc: 'Tez hisoblash, kublar va qog‘oz buklash',
                icon: Calculator,
                iconBg:
                  'bg-gradient-to-br from-[#14B8A6] to-[#059669] text-white shadow-[0_8px_18px_-8px_rgba(13,148,136,0.65)]',
                cardTint: 'bg-gradient-to-br from-white to-[#F0FDFA] hover:border-[#2DD4BF]',
                titleHover: 'group-hover:text-[#0F766E]',
                onClick: () => onNavigate('trainers'),
              },
            ].map((card) => {
              const Icon = card.icon;
              const isLockedCard = !isSubscriptionActive && Boolean(card.premiumFeature);
              return (
                <button
                  key={card.title}
                  type="button"
                  onClick={() => {
                    if (isLockedCard && card.premiumFeature) {
                      openSubModal(card.premiumFeature);
                      return;
                    }
                    card.onClick();
                  }}
                  className={`card-soft card-vibrant-hover rounded-2xl p-4 sm:p-5 text-left flex items-start gap-3.5 cursor-pointer group ${card.cardTint}`}
                >
                  <div
                    className={`w-10 h-10 rounded-xl flex items-center justify-center shrink-0 ${card.iconBg}`}
                  >
                    <Icon className="w-5 h-5" />
                  </div>
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <div
                        className={`font-display font-bold text-sm text-[#0F2140] transition-colors ${card.titleHover}`}
                      >
                        {card.title}
                      </div>
                      {isLockedCard && <PremiumBadge tone="gold" />}
                    </div>
                    <p className="text-xs text-[#425470] mt-0.5 leading-snug">{card.desc}</p>
                  </div>
                </button>
              );
            })}
          </div>
        </div>
      </section>

      {/* Quick Subject Launch Strip */}
      <section className="max-w-[1280px] mx-auto px-4 sm:px-6 lg:px-8 space-y-3">
        <h2 className="font-display text-lg sm:text-xl font-bold text-[#0F2140]">
          Fan bo‘yicha mashq
        </h2>
        <div className="grid grid-cols-1 md:grid-cols-3 gap-3.5">
          {SUBJECT_CARDS.map((card) => (
            <button
              key={card.id}
              type="button"
              onClick={() => onStartSection({ subject: card.id, questionCount: 5 })}
              className={`group card-soft card-vibrant-hover rounded-2xl overflow-hidden text-left flex items-stretch cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#2563EB] ${card.borderHover}`}
            >
              <div className={`w-1.5 shrink-0 ${card.topBar}`} aria-hidden="true" />
              <div className="p-4 flex items-center justify-between gap-3 flex-1 min-w-0">
                <div className="min-w-0">
                  <p className="font-display text-sm sm:text-base font-bold text-[#0F2140] truncate">
                    {card.title}
                  </p>
                  <p className="text-xs text-[#617492] mt-0.5 truncate">{card.topics}</p>
                </div>
                <span className={`inline-flex items-center gap-1 text-xs font-bold whitespace-nowrap shrink-0 ${card.accentText}`}>
                  <span>5 ta</span>
                  <ArrowRight className="w-3.5 h-3.5 transition-transform duration-150 group-hover:translate-x-0.5" />
                </span>
              </div>
            </button>
          ))}
        </div>
      </section>

      {/* 9-Month Curriculum Progress & Week Map */}
      <section className="max-w-[1280px] mx-auto px-4 sm:px-6 lg:px-8 space-y-5">
        <div className="flex flex-col md:flex-row md:items-end justify-between gap-3">
          <div>
            <p className="text-xs font-semibold tracking-wide text-[#2563EB] mb-1">
              O‘quv rejasi
            </p>
            <h2 className="font-display text-xl sm:text-2xl font-bold text-[#10203A] tracking-tight">
              9 oylik dastur — {roadmapProgress.totalCompletedWeeks} / 36 hafta
            </h2>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => onStartSection({ section: 'mock', questionCount: 15 })}
              className="px-3.5 py-2 text-xs font-semibold text-[#1D4ED8] bg-[#EFF6FF] hover:bg-[#DBEAFE] rounded-xl transition-colors whitespace-nowrap cursor-pointer"
            >
              Oylik test: {summary.mockCount} ta
            </button>
            <button
              type="button"
              onClick={() => onStartSection({ section: 'final_mock', questionCount: 15 })}
              className="px-3.5 py-2 text-xs font-semibold text-[#B45309] bg-[#FEF3C7] hover:bg-[#FDE68A] rounded-xl transition-colors whitespace-nowrap cursor-pointer"
            >
              Yakuniy imtihon
            </button>
            <button
              type="button"
              onClick={() =>
                onOpenWorkspace
                  ? onOpenWorkspace('exams')
                  : onLaunchMode
                    ? onLaunchMode('omr')
                    : onNavigate('session')
              }
              className="px-3.5 py-2 text-xs font-semibold text-[#3730A3] bg-[#EEF2FF] hover:bg-[#E0E7FF] rounded-xl transition-colors whitespace-nowrap cursor-pointer"
            >
              Sertifikatli test
            </button>
          </div>
        </div>

        {selectedStage === null ? (
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
            {STAGE_DEFINITIONS.map((stDef) => {
              const stProg = roadmapProgress.byStage[stDef.stage];
              const sectionKey = `stage_${stDef.stage}` as const;
              const stageMonths = MONTH_DEFINITIONS.filter((m) => m.stage === stDef.stage);
              const stStyle = STAGE_STYLES[stDef.stage];
              const StageIcon = STAGE_ICONS[stDef.stage];
              return (
                <div
                  key={stDef.stage}
                  className="card-soft card-vibrant-hover rounded-3xl overflow-hidden flex flex-col justify-between"
                >
                  <div className={`h-1.5 w-full ${stStyle.topBar}`} aria-hidden="true" />
                  <div className="p-5 sm:p-6 flex flex-col justify-between flex-1 gap-4">
                    <div className="space-y-3.5">
                      <div className="flex items-center gap-3">
                        <div
                          className={`w-10 h-10 rounded-xl ${stStyle.iconSolid} flex items-center justify-center shrink-0`}
                        >
                          <StageIcon className="w-5 h-5" />
                        </div>
                        <h3 className="font-display text-base sm:text-lg font-bold text-[#0F2140] leading-snug">
                          {stDef.title}
                        </h3>
                      </div>

                      <div className="space-y-1.5">
                        <div className="flex items-center justify-between text-xs font-medium text-[#425470] tabular-nums">
                          <span>
                            {stProg.completedWeeks} / {stProg.totalWeeks} hafta
                          </span>
                          <span className={`font-mono font-bold ${stStyle.countText}`}>
                            {stProg.pct}%
                          </span>
                        </div>
                        <div className="w-full h-2.5 rounded-full bg-[#E6EEF7] overflow-hidden">
                          <div
                            className={`h-full rounded-full ${stStyle.barBg} transition-all duration-300 ${progressWidthClass(
                              stProg.pct,
                            )}`}
                          />
                        </div>
                      </div>

                      <div className="grid grid-cols-3 gap-2">
                        {stageMonths.map((mo) => {
                          const moStats = summary.byMonth[mo.month];
                          return (
                            <button
                              key={mo.month}
                              type="button"
                              onClick={() =>
                                onStartSection({
                                  section: sectionKey,
                                  month: mo.month,
                                  questionCount: 5,
                                })
                              }
                              className={`px-2.5 py-2 rounded-xl bg-[#F5F9FF] border border-[#E2ECF8] text-left transition-colors cursor-pointer min-w-0 ${stStyle.monthHover}`}
                            >
                              <p className="text-xs font-bold text-[#0F2140]">{mo.title}</p>
                              <p className="font-mono tabular-nums text-[11px] text-[#425470] mt-0.5">
                                {moStats.total} savol
                              </p>
                            </button>
                          );
                        })}
                      </div>
                    </div>

                    <div className="pt-3.5 border-t border-[#E6EEF7] flex items-center justify-between gap-3">
                      <button
                        type="button"
                        onClick={() => setSelectedStage(stDef.stage)}
                        className={`inline-flex items-center gap-1.5 text-sm font-bold transition-colors cursor-pointer ${stStyle.actionText}`}
                      >
                        <span>Haftalar jadvali</span>
                        <ArrowRight className="w-4 h-4" />
                      </button>
                      {stProg.pct >= 100 ? (
                        <button
                          type="button"
                          onClick={() =>
                            setCertData({
                              studentName: userProfile?.displayName || '',
                              achievementTitle: `9 oylik tayyorlov — ${stDef.title}`,
                              scoreLabel: `${stProg.completedWeeks}/${stProg.totalWeeks} hafta bajarildi`,
                              percent: 100,
                            })
                          }
                          className="btn-gold-soft h-8 px-3 rounded-lg text-[11px] font-bold inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
                        >
                          <Award className="w-3.5 h-3.5" />
                          <span>Sertifikat</span>
                        </button>
                      ) : (
                        <button
                          type="button"
                          onClick={() =>
                            onStartSection({
                              section: sectionKey,
                              week: stageMonths[stageMonths.length - 1].mockWeek,
                              questionCount: 15,
                            })
                          }
                          className="text-xs font-semibold text-[#425470] hover:text-[#0F2140] transition-colors cursor-pointer"
                        >
                          {stageMonths[stageMonths.length - 1].mockWeek}-hafta sinovi →
                        </button>
                      )}
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        ) : (
          (() => {
            const stDef = STAGE_DEFINITIONS.find((s) => s.stage === selectedStage)!;
            const stProg = roadmapProgress.byStage[selectedStage];
            const stStyle = STAGE_STYLES[selectedStage];
            const StageIcon = STAGE_ICONS[selectedStage];
            const sectionKey = `stage_${selectedStage}` as const;
            const weeks = Array.from(
              { length: stDef.weekEnd - stDef.weekStart + 1 },
              (_, i) => stDef.weekStart + i,
            );
            const activeWeekNum = stProg.nextWeek ?? stDef.weekStart;

            return (
              <div className="card-soft rounded-3xl p-5 sm:p-7 space-y-5">
                <div className="flex flex-wrap items-center justify-between gap-4 pb-4 border-b border-[#E6EEF7]">
                  <button
                    type="button"
                    onClick={() => setSelectedStage(null)}
                    className="inline-flex items-center gap-2 px-4 py-2 text-xs sm:text-sm font-semibold text-[#2563EB] bg-[#EFF6FF] hover:bg-[#DBEAFE] rounded-xl transition-colors cursor-pointer"
                  >
                    <ArrowLeft className="w-4 h-4" />
                    <span>Bosqichlar</span>
                  </button>

                  <div className="flex items-center gap-2.5">
                    <div
                      className={`w-9 h-9 rounded-xl ${stStyle.tint} ${stStyle.countText} flex items-center justify-center shrink-0`}
                    >
                      <StageIcon className="w-4.5 h-4.5" />
                    </div>
                    <h3 className="font-display text-lg font-bold text-[#10203A] leading-tight">
                      {stDef.title}
                    </h3>
                  </div>

                  <span className="px-3.5 py-1.5 rounded-xl bg-[#FEF3C7] text-[#92400E] text-xs font-mono font-semibold tabular-nums">
                    {stProg.remainingWeeks > 0 ? `${stProg.remainingWeeks} hafta qoldi` : 'Bajarilgan'}
                  </span>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3.5">
                  {weeks.map((weekNum) => {
                    const info = roadmapProgress.byWeek[weekNum];
                    const isCurrent = !info.isDone && weekNum === activeWeekNum;
                    const cardCls = info.isDone
                      ? 'bg-[#ECFDF5] border-[#059669]/60 hover:border-[#059669]'
                      : isCurrent
                        ? `bg-[#EFF6FF] ${stStyle.borderActive} border-2 shadow-[0_8px_20px_-10px_rgba(37,99,235,0.3)]`
                        : 'bg-[#F8FAFD] border-[#DDE6F2] hover:border-[#2563EB]/60 hover:bg-white';

                    return (
                      <button
                        key={weekNum}
                        type="button"
                        onClick={() =>
                          onStartSection({
                            section: sectionKey,
                            month: info.month,
                            week: weekNum,
                            questionCount: info.isMock ? 15 : 5,
                          })
                        }
                        className={`p-4 rounded-2xl border text-left transition-all cursor-pointer flex items-center justify-between gap-3 ${cardCls}`}
                      >
                        <div className="space-y-1">
                          <div className="flex items-center gap-2">
                            {info.isDone ? (
                              <CheckCircle2 className="w-4 h-4 text-[#059669] shrink-0" />
                            ) : isCurrent ? (
                              <Flame className="w-4 h-4 text-[#2563EB] shrink-0" />
                            ) : (
                              <Play className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                            )}
                            <span className="font-display text-sm font-bold text-[#10203A]">
                              {weekNum}-hafta
                            </span>
                            {info.isFinalMock ? (
                              <span className="text-[11px] font-mono font-semibold text-[#B45309]">
                                Yakuniy
                              </span>
                            ) : info.isMock ? (
                              <span className="text-[11px] font-mono font-semibold text-[#2563EB]">
                                Oylik test
                              </span>
                            ) : null}
                          </div>
                          <p className="text-xs text-slate-600 pl-6">
                            {info.month}-oy ·{' '}
                            {info.isDone ? 'Bajarilgan' : isCurrent ? 'Joriy hafta' : 'Tayyor'}
                          </p>
                        </div>
                        <span className="font-mono tabular-nums text-xs font-semibold text-slate-700 shrink-0">
                          {info.completed}/{info.total}
                        </span>
                      </button>
                    );
                  })}
                </div>

                <div className="pt-4 border-t border-[#E6EEF7] flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                  <div className="flex-1 space-y-2">
                    <div className="flex items-center justify-between text-xs sm:text-sm font-semibold text-[#10203A] tabular-nums">
                      <span>
                        {selectedStage < 3 ? 'Keyingi bosqichgacha:' : 'Yakuniy maqsadgacha:'}
                      </span>
                      <span className="font-mono">
                        {stProg.completedWeeks} / {stProg.totalWeeks} hafta ({stProg.pct}%)
                      </span>
                    </div>
                    <div className="w-full h-2.5 rounded-full bg-[#E6EEF7] overflow-hidden">
                      <div
                        className={`h-full rounded-full bg-[#059669] transition-all duration-300 ${progressWidthClass(
                          stProg.pct,
                        )}`}
                      />
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() =>
                      onStartSection({
                        section: sectionKey,
                        month: getQuestionMonth(activeWeekNum),
                        week: activeWeekNum,
                        questionCount: isMockWeek(activeWeekNum) ? 15 : 5,
                      })
                    }
                    className="btn-primary-soft inline-flex items-center justify-center gap-2 px-6 py-3 text-sm font-semibold rounded-2xl whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    <span>{activeWeekNum}-haftani boshlash</span>
                    <ArrowRight className="w-4 h-4" />
                  </button>
                </div>
              </div>
            );
          })()
        )}
      </section>

      {/* Compact Rank Ladder (progress-focused, no promo clutter) */}
      <section className="max-w-[1280px] mx-auto px-4 sm:px-6 lg:px-8">
        <div className="card-soft rounded-2xl p-5 sm:p-6 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs sm:text-sm">
            <span className="font-display font-bold text-[#0F2140]">Darajalar zinapoyasi</span>
            <span className="font-mono tabular-nums font-bold text-[#1D4ED8]">
              {currentXp} XP · {rank.title}
            </span>
          </div>
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 sm:gap-3">
            {RANKS.map((r, idx) => {
              const achieved = currentXp >= r.minXp;
              const rankColors = [
                'bg-[#EFF6FF] border-[#BFDBFE] text-[#1E3A8A]',
                'bg-[#F0FDFA] border-[#99F6E4] text-[#115E59]',
                'bg-[#FFFBEB] border-[#FCD34D] text-[#92400E]',
                'bg-[#FFF7ED] border-[#FDBA74] text-[#9A3412]',
              ];
              return (
                <div
                  key={r.title}
                  className={`p-3 rounded-xl border transition-colors ${
                    achieved
                      ? rankColors[idx % rankColors.length]
                      : 'bg-white/80 border-[#E2ECF8] text-[#425470]'
                  }`}
                >
                  <p className={`font-mono tabular-nums text-[11px] font-bold ${achieved ? '' : 'text-slate-500'}`}>
                    {r.maxXp ? `${r.minXp}–${r.maxXp}` : `${r.minXp}+`} ball
                  </p>
                  <p className="text-xs font-bold mt-1 leading-snug">{r.title}</p>
                </div>
              );
            })}
          </div>
        </div>
      </section>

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
