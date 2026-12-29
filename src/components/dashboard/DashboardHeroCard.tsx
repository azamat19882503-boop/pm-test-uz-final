import { Crown, Flame, Play, RefreshCw, RotateCcw } from 'lucide-react';
import { DAILY_FREE_LIMIT_MESSAGE } from '../../lib/accessControl.ts';
import type { PresetFilter } from '../../lib/curriculum.ts';
import type { AppView, SessionMode } from '../../types.ts';

interface DashboardHeroCardProps {
  firstName: string;
  rankTitle: string;
  completedQuestions: number;
  totalQuestions: number;
  currentStreak: number;
  currentXp: number;
  dueErrorsCount: number;
  dailyLimitReached: boolean;
  isSubscriptionActive: boolean;
  subscriptionEndLabel: string;
  refreshingSubscription: boolean;
  onStartSection: (preset: PresetFilter) => void;
  onLaunchMode?: (mode: SessionMode) => void;
  onNavigate: (view: AppView) => void;
  onOpenSubscription: () => void;
  onRefreshSubscriptionStatus?: () => Promise<void> | void;
}

export function DashboardHeroCard({
  firstName,
  rankTitle,
  completedQuestions,
  totalQuestions,
  currentStreak,
  currentXp,
  dueErrorsCount,
  dailyLimitReached,
  isSubscriptionActive,
  subscriptionEndLabel,
  refreshingSubscription,
  onStartSection,
  onLaunchMode,
  onNavigate,
  onOpenSubscription,
  onRefreshSubscriptionStatus,
}: DashboardHeroCardProps) {
  return (
    <div className="card-soft rounded-3xl overflow-hidden bg-gradient-to-br from-white via-[#F5FAFF] to-[#EFF6FF]">
      <div
        className="h-1.5 w-full bg-gradient-to-r from-[#2563EB] via-[#0D9488] to-[#F59E0B]"
        aria-hidden="true"
      />
      <div className="p-5 sm:p-7 flex flex-col lg:flex-row lg:items-center justify-between gap-5">
        <div className="space-y-3">
          <div className="space-y-1">
            <h1 className="font-display text-2xl sm:text-3xl font-extrabold text-[#0F2140] tracking-[-0.025em]">
              {firstName ? `Salom, ${firstName}!` : 'Bugungi mashqlar tayyor'}
            </h1>
            <p className="text-sm text-[#425470]">
              Darajangiz: <span className="font-bold text-[#0F2140]">{rankTitle}</span>
              {' · '}
              <span className="tabular-nums">
                {completedQuestions} / {totalQuestions} savol yechilgan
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
                {currentXp} ball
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
              onClick={onOpenSubscription}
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
            onClick={onOpenSubscription}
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
            <Crown
              className={`w-3.5 h-3.5 ${isSubscriptionActive ? 'text-emerald-600' : 'text-slate-500'}`}
            />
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
            onClick={onOpenSubscription}
            className="h-9 px-4 rounded-xl bg-[#2563EB] hover:bg-[#1D4ED8] text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer transition-colors"
          >
            <Crown className="w-3.5 h-3.5" />
            <span>{isSubscriptionActive ? 'Muddatni uzaytirish' : 'Obunani faollashtirish'}</span>
          </button>
        </div>
      </div>
    </div>
  );
}
