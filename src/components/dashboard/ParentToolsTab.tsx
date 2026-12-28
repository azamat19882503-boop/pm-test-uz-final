import {
  BarChart3,
  BookOpen,
  ChevronDown,
  ClipboardList,
  HeartHandshake,
  Trophy,
} from 'lucide-react';
import type { AppView, AttemptTimingRecord, SessionMode } from '../../types.ts';
import { computeCurriculumSummary } from '../../lib/curriculum.ts';
import type { NodeMasteryStatus } from '../../lib/skillTree.ts';
import { StudentProgressSummary } from '../shared/StudentProgressSummary.tsx';
import { PremiumBadge } from '../PremiumBadge.tsx';
import type { RoadmapProgress } from './dashboardTypes.ts';

interface ParentToolsTabProps {
  bottomPad: string;
  showAdmin: boolean;
  isSubscriptionActive: boolean;
  summary: ReturnType<typeof computeCurriculumSummary>;
  irtLevelLabel: string;
  prognosticPercent: number;
  dueErrorsCount: number;
  currentXp: number;
  currentStreak: number;
  timings: AttemptTimingRecord[];
  skillTree: NodeMasteryStatus[];
  weakTopicLabel?: string;
  roadmapProgress: RoadmapProgress;
  statsOpen: boolean;
  onToggleStats: () => void;
  onNavigate: (view: AppView) => void;
  onLaunchMode?: (mode: SessionMode) => void;
}

export function ParentToolsTab({
  bottomPad,
  showAdmin,
  isSubscriptionActive,
  summary,
  irtLevelLabel,
  prognosticPercent,
  dueErrorsCount,
  currentXp,
  currentStreak,
  timings,
  skillTree,
  weakTopicLabel,
  roadmapProgress,
  statsOpen,
  onToggleStats,
  onNavigate,
  onLaunchMode,
}: ParentToolsTabProps) {
  const cards = [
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
  ];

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
          {cards.map((card) => {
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
            onClick={onToggleStats}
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
