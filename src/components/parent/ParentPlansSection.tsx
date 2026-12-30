import { Check, Crown, RefreshCw } from 'lucide-react';
import {
  formatUzs,
  SUBSCRIPTION_PLANS,
  type PaidSubscriptionPlan,
} from '../SubscriptionModal.tsx';

interface ParentPlansSectionProps {
  isProActive: boolean;
  freeQuestions: number;
  subscriptionEndLabel?: string;
  refreshingSubscription?: boolean;
  onRefreshSubscriptionStatus?: () => Promise<void> | void;
  onSelectPlan: (planId: PaidSubscriptionPlan) => void;
}

export function ParentPlansSection({
  isProActive,
  freeQuestions,
  subscriptionEndLabel,
  refreshingSubscription = false,
  onRefreshSubscriptionStatus,
  onSelectPlan,
}: ParentPlansSectionProps) {
  return (
    <section id="tariflar" className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3">
        <div>
          <p className="text-xs font-bold text-[#2563EB] flex items-center gap-1.5">
            <Crown className="w-3.5 h-3.5" />
            <span>Tariflar va Obuna</span>
          </p>
          <h2 className="font-display text-2xl sm:text-3xl font-bold text-[#10203A] mt-1">
            Farzandingiz uchun eng qulay tarifni tanlang
          </h2>
          <p className="text-sm text-slate-600 mt-1">
            «Bepul» va «To‘liq obuna» farqlari bilan tanishing. To‘lov cheki skrinshotini saytga yuklang yoki Telegram orqali yuboring — obuna tezda faollashtiriladi.
          </p>
        </div>
      </div>

      {/* Current Subscription Status Strip */}
      <div className="rounded-2xl bg-[#F8FAFE] border border-[#DCE7F7] px-5 py-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2.5 text-xs sm:text-sm">
          <span
            className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-lg border font-bold ${
              isProActive
                ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
                : 'bg-slate-100 border-slate-200 text-slate-700'
            }`}
          >
            <Crown className={`w-3.5 h-3.5 ${isProActive ? 'text-emerald-600' : 'text-slate-500'}`} />
            <span>Joriy holat: {isProActive ? 'To‘liq obuna (Faol)' : 'Bepul tarif (Faol emas)'}</span>
          </span>
          {isProActive && subscriptionEndLabel ? (
            <span className="text-slate-600 font-medium">
              Tugash sanasi: <strong className="text-[#0F2140]">{subscriptionEndLabel}</strong>
            </span>
          ) : (
            <span className="text-slate-500">
              Barcha mavzular, PDF materiallar va to‘liq tahlillarni ochish uchun tarifni tanlang.
            </span>
          )}
        </div>
        {onRefreshSubscriptionStatus && (
          <button
            type="button"
            onClick={() => void onRefreshSubscriptionStatus()}
            disabled={refreshingSubscription}
            className="h-9 px-3.5 rounded-xl border border-[#CBD5E1] bg-white hover:bg-slate-50 text-xs font-semibold text-slate-700 inline-flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-60 shrink-0"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${refreshingSubscription ? 'animate-spin' : ''}`} />
            <span>Holatni yangilash</span>
          </button>
        )}
      </div>

      {/* 3 Paid Plans Grid */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-5 items-stretch">
        {SUBSCRIPTION_PLANS.map((plan) => {
          const isPopular = Boolean(plan.highlighted);
          return (
            <div
              key={plan.id}
              className={`rounded-3xl p-6 sm:p-7 flex flex-col justify-between border-[1.5px] transition-all ${
                isPopular
                  ? 'surface-championship text-white border-[#1E40AF] shadow-[0_22px_44px_-18px_rgba(15,33,64,0.5)]'
                  : 'bg-white text-[#0F2140] border-[#D6E4F7] shadow-[0_10px_28px_-16px_rgba(15,33,64,0.12)] hover:border-[#93C5FD]'
              }`}
            >
              <div>
                <div className="flex items-center justify-between gap-2 mb-3">
                  <span
                    className={`text-sm font-extrabold ${
                      isPopular ? 'text-[#FCD34D]' : 'text-[#2563EB]'
                    }`}
                  >
                    {plan.label} ({plan.shortLabel})
                  </span>
                  {plan.badge && (
                    <span
                      className={`px-2.5 py-0.5 rounded-lg text-[11px] font-bold ${
                        isPopular
                          ? 'bg-[#FCD34D] text-[#0F2140]'
                          : 'bg-emerald-50 border border-emerald-200 text-emerald-800'
                      }`}
                    >
                      {plan.badge}
                    </span>
                  )}
                </div>

                <p className="font-mono tabular-nums text-2xl sm:text-3xl font-bold">
                  {formatUzs(plan.priceUzs)}
                </p>
                <p
                  className={`text-xs font-medium mt-1 ${
                    isPopular ? 'text-slate-200' : 'text-slate-500'
                  }`}
                >
                  {plan.monthlyEquivalent}
                </p>
                <p
                  className={`text-xs mt-2 leading-relaxed ${
                    isPopular ? 'text-slate-300' : 'text-slate-600'
                  }`}
                >
                  {plan.subtitle}
                </p>

                <ul className="mt-5 space-y-2.5 text-sm">
                  {plan.benefits.map((feat) => (
                    <li
                      key={feat}
                      className={`leading-snug flex items-start gap-2.5 ${
                        isPopular ? 'text-slate-100' : 'text-slate-700'
                      }`}
                    >
                      <Check
                        className={`w-4 h-4 shrink-0 mt-0.5 ${
                          isPopular ? 'text-[#FCD34D]' : 'text-[#059669]'
                        }`}
                      />
                      <span>{feat}</span>
                    </li>
                  ))}
                </ul>
              </div>

              <div className="mt-6 pt-5 border-t border-current/10">
                <button
                  type="button"
                  onClick={() => onSelectPlan(plan.id)}
                  className={`w-full h-11 rounded-2xl text-sm font-bold inline-flex items-center justify-center gap-2 transition-colors cursor-pointer ${
                    isProActive
                      ? isPopular
                        ? 'bg-white/15 hover:bg-white/25 text-white border border-white/25'
                        : 'bg-[#F8FAFD] hover:bg-[#EFF6FF] text-slate-700 border border-[#CBD5E1]'
                      : isPopular
                        ? 'bg-[#FCD34D] hover:bg-[#FDE047] text-[#0F2140]'
                        : 'bg-[#EFF6FF] hover:bg-[#DBEAFE] text-[#1D4ED8] border border-[#BFDBFE]'
                  }`}
                >
                  <Crown className="w-4 h-4" />
                  <span>{isProActive ? 'Muddatni uzaytirish' : `${plan.label}ni tanlash`}</span>
                </button>
              </div>
            </div>
          );
        })}
      </div>

      {/* Free Start Strip (hidden for active subscribers) */}
      {!isProActive && (
        <div className="rounded-2xl bg-[#F8FAFD] border border-[#DDE6F2] p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="space-y-1">
            <div className="text-sm font-bold text-[#0F2140]">
              Avval bepul sinab ko‘rmoqchimisiz? — Bepul (Start) · 0 so‘m
            </div>
            <p className="text-xs text-slate-600">
              1-bosqichning dastlabki <strong>{freeQuestions} ta bepul savoli</strong>, kuniga 3 ta batafsil tushuntirish va umumiy respublika reytingi har doim ochiq.
            </p>
          </div>
          <button
            type="button"
            onClick={() => onSelectPlan('90d')}
            className="btn-secondary-soft h-10 px-4 rounded-xl text-xs font-bold whitespace-nowrap shrink-0 cursor-pointer"
          >
            Chek yuklash / Telegram orqali ulanish →
          </button>
        </div>
      )}
    </section>
  );
}
