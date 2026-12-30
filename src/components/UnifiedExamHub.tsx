import { lazy, Suspense, useMemo } from 'react';
import { CalendarDays, ClipboardCheck, Crown, FileCheck2, Lock, Send } from 'lucide-react';
import type { Question, QuestionAttempt, ReportReason, Subject, UserGrade } from '../types.ts';
import { PREMIUM_FEATURES, type PremiumFeatureInfo } from '../lib/accessControl.ts';
import { logExamAttemptToServer } from '../lib/adminTracker.ts';
import { PremiumBadge } from './PremiumBadge.tsx';

export type UnifiedExamMode = 'omr' | 'weekly' | 'full_exam';

const OmrSimulatorView = lazy(() =>
  import('./OmrSimulatorView.tsx').then((m) => ({ default: m.OmrSimulatorView })),
);
const WeeklySimulatorView = lazy(() =>
  import('./WeeklySimulatorView.tsx').then((m) => ({ default: m.WeeklySimulatorView })),
);
const FullExamSheetView = lazy(() =>
  import('./FullExamSheetView.tsx').then((m) => ({ default: m.FullExamSheetView })),
);

function ExamModeFallback() {
  return (
    <div
      className="rounded-3xl border border-[#D6E4F7] bg-white p-8 space-y-4 animate-pulse"
      role="status"
      aria-live="polite"
    >
      <div className="h-6 w-52 rounded-xl bg-slate-200/80" />
      <div className="h-4 w-full max-w-md rounded-lg bg-slate-100" />
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4 pt-2">
        <div className="h-36 rounded-2xl bg-slate-100/90" />
        <div className="h-36 rounded-2xl bg-slate-100/90" />
      </div>
    </div>
  );
}

interface UnifiedExamHubProps {
  questions: Question[];
  questionsLoading?: boolean;
  activeMode: UnifiedExamMode;
  onModeChange: (mode: UnifiedExamMode) => void;
  userGrade?: UserGrade;
  studentName?: string;
  isGuest?: boolean;
  isAdmin?: boolean;
  isUnlocked?: boolean;
  isPremium?: boolean;
  onOpenSubscription?: (info?: PremiumFeatureInfo) => void;
  onAddXp?: (amount: number) => void;
  onFinishOmr: (result: {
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
  onBackToPractice: () => void;
}

const MODE_OPTIONS: {
  id: UnifiedExamMode;
  title: string;
  badge: string;
  desc: string;
  icon: typeof FileCheck2;
  activeRing: string;
  iconActive: string;
  iconIdle: string;
  badgeActive: string;
  badgeIdle: string;
}[] = [
  {
    id: 'omr',
    title: 'Javoblar varaqasi',
    badge: 'Doirachalar · Taymer',
    desc: 'Haqiqiy Prezident maktabi kabi doirachalarni bo‘yab ishlang, qoralama va sertifikat oling.',
    icon: FileCheck2,
    activeRing:
      'border-[#2563EB] bg-gradient-to-br from-[#EFF6FF] via-white to-[#DBEAFE]/70 shadow-[0_12px_28px_-14px_rgba(37,99,235,0.45)]',
    iconActive: 'bg-gradient-to-br from-[#2563EB] to-[#0284C7] text-white shadow-sm',
    iconIdle: 'bg-[#EFF6FF] text-[#1D4ED8]',
    badgeActive: 'bg-[#2563EB] text-white',
    badgeIdle: 'bg-[#EFF6FF] text-[#1D4ED8]',
  },
  {
    id: 'weekly',
    title: 'Haftalik sinov imtihoni',
    badge: '1–36 hafta',
    desc: 'Har hafta tartibli mashqlar, kunma-kun ochiladigan rejalar va vaqt hisoblagich.',
    icon: CalendarDays,
    activeRing:
      'border-[#0D9488] bg-gradient-to-br from-[#F0FDFA] via-white to-[#CCFBF1]/70 shadow-[0_12px_28px_-14px_rgba(13,148,136,0.45)]',
    iconActive: 'bg-gradient-to-br from-[#0D9488] to-[#059669] text-white shadow-sm',
    iconIdle: 'bg-[#F0FDFA] text-[#0F766E]',
    badgeActive: 'bg-[#0D9488] text-white',
    badgeIdle: 'bg-[#F0FDFA] text-[#0F766E]',
  },
  {
    id: 'full_exam',
    title: 'Bosqichli imtihonlar',
    badge: '30 / 40 savol',
    desc: '1- va 2-bosqich variantlari, savollar xaritasi, qoralama va eng yaxshi natijalar tarixi.',
    icon: ClipboardCheck,
    activeRing:
      'border-[#D97706] bg-gradient-to-br from-[#FFFBEB] via-white to-[#FEF3C7]/70 shadow-[0_12px_28px_-14px_rgba(217,119,6,0.45)]',
    iconActive: 'bg-gradient-to-br from-[#D97706] to-[#EA580C] text-white shadow-sm',
    iconIdle: 'bg-[#FFFBEB] text-[#B45309]',
    badgeActive: 'bg-[#D97706] text-white',
    badgeIdle: 'bg-[#FFFBEB] text-[#B45309]',
  },
];

export function UnifiedExamHub({
  questions,
  questionsLoading = false,
  activeMode,
  onModeChange,
  userGrade = '4-sinf',
  studentName = '',
  isGuest = false,
  isAdmin = false,
  isUnlocked = false,
  isPremium = true,
  onOpenSubscription,
  onAddXp,
  onFinishOmr,
  onReportQuestion,
  onBackToPractice,
}: UnifiedExamHubProps) {
  const canAccess = isPremium || isAdmin || isUnlocked;
  const publishedQuestions = useMemo(
    () => questions.filter((q) => q.status === 'published' || !q.status),
    [questions],
  );
  const activeFeature =
    activeMode === 'omr'
      ? PREMIUM_FEATURES.omr
      : activeMode === 'weekly'
        ? PREMIUM_FEATURES.weekly
        : PREMIUM_FEATURES.full_exam;

  return (
    <div className="max-w-[1280px] mx-auto px-4 sm:px-6 lg:px-8 py-5 sm:py-6 space-y-6">
      {/* Unified, kid-friendly Sinov imtihoni selector */}
      <section className="no-print space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-end sm:justify-between gap-2">
          <div>
            <h1 className="font-display text-2xl sm:text-3xl font-extrabold text-[#0F2140] tracking-tight">
              Sinov imtihoni
            </h1>
            <p className="text-sm text-[#425470] mt-1">
              O‘zingizga qulay imtihon turini tanlang — barchasida vaqt hisoblagich va natija tahlili bor.
            </p>
          </div>
          {!canAccess && <PremiumBadge />}
        </div>

        <div
          role="tablist"
          aria-label="Sinov imtihoni turlari"
          className="grid grid-cols-1 md:grid-cols-3 gap-3.5"
        >
          {MODE_OPTIONS.map((opt) => {
            const Icon = opt.icon;
            const isActive = activeMode === opt.id;
            const feature =
              opt.id === 'omr'
                ? PREMIUM_FEATURES.omr
                : opt.id === 'weekly'
                  ? PREMIUM_FEATURES.weekly
                  : PREMIUM_FEATURES.full_exam;
            return (
              <button
                key={opt.id}
                type="button"
                role="tab"
                aria-selected={isActive}
                onClick={() => {
                  onModeChange(opt.id);
                  if (!canAccess) {
                    onOpenSubscription?.(feature);
                  }
                }}
                className={`text-left rounded-2xl border-2 p-4 sm:p-5 transition-all cursor-pointer flex items-start gap-3.5 ${
                  isActive
                    ? opt.activeRing
                    : 'border-[#DDE6F2] bg-white hover:border-[#93C5FD] hover:bg-[#F8FBFF]'
                }`}
              >
                <div
                  className={`w-11 h-11 rounded-2xl flex items-center justify-center shrink-0 transition-colors ${
                    isActive ? opt.iconActive : opt.iconIdle
                  }`}
                >
                  <Icon className="w-5 h-5" />
                </div>
                <div className="min-w-0 flex-1 space-y-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-display font-extrabold text-sm sm:text-base text-[#0F2140]">
                      {opt.title}
                    </span>
                    <span
                      className={`text-[10px] font-bold px-2 py-0.5 rounded-full whitespace-nowrap ${
                        isActive ? opt.badgeActive : opt.badgeIdle
                      }`}
                    >
                      {opt.badge}
                    </span>
                    {!canAccess && <PremiumBadge tone="gold" />}
                  </div>
                  <p className="text-xs text-[#425470] leading-relaxed">{opt.desc}</p>
                </div>
              </button>
            );
          })}
        </div>
      </section>

      {/* Active exam experience or clean Premium lock card */}
      {!canAccess ? (
        <section className="card-soft rounded-3xl overflow-hidden border-[1.5px] border-[#FCD34D]">
          <div className="h-1.5 w-full bg-gradient-to-r from-[#F59E0B] via-[#2563EB] to-[#0D9488]" aria-hidden="true" />
          <div className="p-7 sm:p-10 text-center max-w-2xl mx-auto space-y-5">
            <div className="w-16 h-16 rounded-2xl bg-[#FFFBEB] border border-[#FCD34D] text-[#D97706] flex items-center justify-center mx-auto shadow-sm">
              <Lock className="w-7 h-7" />
            </div>
            <div className="space-y-2">
              <div className="flex items-center justify-center gap-2">
                <PremiumBadge />
              </div>
              <h2 className="font-display text-2xl sm:text-3xl font-extrabold text-[#0F2140]">
                {activeFeature.title}
              </h2>
              <p className="text-sm sm:text-base text-[#425470] leading-relaxed">
                {activeFeature.benefit}
              </p>
            </div>
            <div className="flex flex-wrap items-center justify-center gap-3 pt-1">
              <button
                type="button"
                onClick={() => onOpenSubscription?.(activeFeature)}
                className="btn-primary-soft h-12 px-6 rounded-2xl text-sm font-bold inline-flex items-center gap-2 cursor-pointer"
              >
                <Send className="w-4 h-4" />
                <span>Telegram bot orqali 1 daqiqada faollashtirish</span>
              </button>
              <button
                type="button"
                onClick={onBackToPractice}
                className="btn-secondary-soft h-12 px-5 rounded-2xl text-sm font-bold inline-flex items-center gap-2 cursor-pointer"
              >
                <Crown className="w-4 h-4 text-[#D97706]" />
                <span>Bepul kunlik mashqqa qaytish</span>
              </button>
            </div>
          </div>
        </section>
      ) : questionsLoading && publishedQuestions.length === 0 ? (
        <ExamModeFallback />
      ) : (
        <Suspense fallback={<ExamModeFallback />}>
          {activeMode === 'omr' && (
            <OmrSimulatorView
              questions={publishedQuestions}
              studentName={studentName}
              isPremium={canAccess}
              onOpenSubscription={onOpenSubscription}
              onFinish={onFinishOmr}
              onReportQuestion={onReportQuestion}
              onExit={onBackToPractice}
            />
          )}

          {activeMode === 'weekly' && (
            <WeeklySimulatorView
              questions={questions}
              userGrade={userGrade}
              isAdmin={isAdmin}
              isUnlocked={isUnlocked}
              onAddXp={onAddXp}
              onDayCompleted={(result) =>
                logExamAttemptToServer({
                  studentName: studentName || 'Mehmon',
                  isGuest,
                  grade: userGrade,
                  ...result,
                })
              }
            />
          )}

          {activeMode === 'full_exam' && (
            <FullExamSheetView
              questions={questions}
              onAddXp={onAddXp}
              onExamCompleted={(result) =>
                logExamAttemptToServer({
                  studentName: studentName || 'Mehmon',
                  isGuest,
                  grade: userGrade,
                  ...result,
                })
              }
            />
          )}
        </Suspense>
      )}
    </div>
  );
}
