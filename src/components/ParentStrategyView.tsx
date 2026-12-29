import { useMemo, useState } from 'react';
import { Lock, Send, TrendingUp } from 'lucide-react';
import type { AttemptTimingRecord, Question, UserProfile } from '../types.ts';
import type { NodeMasteryStatus } from '../lib/skillTree.ts';
import {
  isUserSubscriptionActive,
  PREMIUM_FEATURES,
  type PremiumFeatureInfo,
} from '../lib/accessControl.ts';
import { PrintLibrarySection } from './PrintLibrary.tsx';
import { PremiumBadge } from './PremiumBadge.tsx';
import {
  computeWeeklyStudentSummary,
  StudentProgressSummary,
} from './shared/StudentProgressSummary.tsx';
import { SubscriptionModal, type PaidSubscriptionPlan } from './SubscriptionModal.tsx';
import { getOrCreateTelegramCode } from './parent/parentData.ts';
import { ParentPlansSection } from './parent/ParentPlansSection.tsx';
import { ParentReportSection } from './parent/ParentReportSection.tsx';

interface ParentStrategyViewProps {
  userProfile: UserProfile | null;
  localXp: number;
  localStreak: number;
  totalQuestions: number;
  freeQuestions: number;
  prognosticPercent?: number;
  avgSeconds?: number;
  dueErrorsCount?: number;
  weakTopicLabel?: string;
  onOpenAnalytics?: () => void;
  questions?: Question[];
  timings?: AttemptTimingRecord[];
  skillTree?: NodeMasteryStatus[];
  isAdmin?: boolean;
  onRefreshSubscriptionStatus?: () => Promise<void> | void;
  refreshingSubscription?: boolean;
}

export function ParentStrategyView({
  userProfile,
  localXp,
  localStreak,
  totalQuestions,
  freeQuestions,
  prognosticPercent = 0,
  avgSeconds = 0,
  dueErrorsCount = 0,
  weakTopicLabel = 'Fazoviy shakllar',
  onOpenAnalytics,
  questions = [],
  timings = [],
  skillTree = [],
  isAdmin = false,
  onRefreshSubscriptionStatus,
  refreshingSubscription = false,
}: ParentStrategyViewProps) {
  const studentDisplay = userProfile?.displayName?.split(' ')[0] || 'Farzandingiz';
  const totalXp = userProfile ? userProfile.xp : localXp;
  const currentStreak = userProfile ? userProfile.streak : localStreak;

  const weeklySummary = useMemo(
    () => computeWeeklyStudentSummary(timings, skillTree, weakTopicLabel),
    [skillTree, timings, weakTopicLabel],
  );

  const telegramShareText = useMemo(() => {
    const childName = userProfile?.displayName?.trim() || studentDisplay;
    const lines = [
      `PM-Ustoz — Haftalik natija hisoboti`,
      `O‘quvchi: ${childName}`,
      `To‘plangan ball: ${totalXp} ball${currentStreak > 0 ? ` · Ketma-ketlik: ${currentStreak} kun` : ''}`,
      weeklySummary.totalSolved > 0
        ? `Oxirgi 7 kun: ${weeklySummary.totalSolved} ta savol yechildi, ${weeklySummary.accuracyPercent}% to‘g‘ri (${weeklySummary.activeDays}/7 faol kun)`
        : `Oxirgi 7 kun: hali yangi test yechilmagan (tayyorgarlikni boshlashga tayyor)`,
    ];
    if (weeklySummary.strongestSubjectPct > 0) {
      lines.push(`Kuchli fani: ${weeklySummary.strongestSubjectLabel} (${weeklySummary.strongestSubjectPct}%)`);
    }
    lines.push(
      `Ko‘proq mashq kerak: ${weeklySummary.practiceTopicLabel}${weeklySummary.practiceTopicPct !== null ? ` (${weeklySummary.practiceTopicPct}%)` : ''}`,
    );
    lines.push(`Haftalik yutuq: ${weeklySummary.achievement.title}`);
    return lines.join('\n');
  }, [currentStreak, studentDisplay, totalXp, userProfile?.displayName, weeklySummary]);

  const telegramCode = useMemo(
    () => getOrCreateTelegramCode(userProfile?.uid),
    [userProfile?.uid],
  );

  const [paymentModalOpen, setPaymentModalOpen] = useState(false);
  const [selectedPlanId, setSelectedPlanId] = useState<PaidSubscriptionPlan>('90d');
  const [modalFeatureInfo, setModalFeatureInfo] = useState<PremiumFeatureInfo | null>(null);

  const isProActive = isUserSubscriptionActive(userProfile) || isAdmin;
  const subscriptionEndMs =
    userProfile?.subscriptionEndDate !== undefined
      ? userProfile.subscriptionEndDate
      : userProfile?.proExpiresAt ?? null;
  const subscriptionEndLabel = useMemo(() => {
    if (!isProActive) return '';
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
  }, [isProActive, subscriptionEndMs]);

  const openPlanModal = (planId: PaidSubscriptionPlan, info?: PremiumFeatureInfo | null) => {
    setSelectedPlanId(planId);
    setModalFeatureInfo(info ?? null);
    setPaymentModalOpen(true);
  };

  const openFeatureLockModal = (info?: PremiumFeatureInfo) => {
    openPlanModal('90d', info ?? PREMIUM_FEATURES.parent_analytics);
  };

  return (
    <div className="max-w-[1280px] mx-auto px-4 sm:px-6 lg:px-8 py-8 pb-20 space-y-10">
      {/* 1. Farzand natijasi va vaqt tahlili */}
      <section className="card-soft rounded-3xl overflow-hidden">
        <div className="h-1.5 w-full bg-gradient-to-r from-[#059669] via-[#0D9488] to-[#2563EB]" aria-hidden="true" />
        <div className="p-6 sm:p-8 space-y-6">
          <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-4">
            <div className="space-y-1">
              <div className="flex flex-wrap items-center gap-2">
                <p className="text-xs font-bold text-[#059669] flex items-center gap-1.5">
                  <TrendingUp className="w-3.5 h-3.5" />
                  <span>Ota-ona sahifasi · Natija va vaqt tahlili</span>
                </p>
                {!isProActive && <PremiumBadge tone="gold" />}
              </div>
              <h1 className="font-display text-2xl sm:text-3xl font-extrabold text-[#0F2140] tracking-tight">
                {studentDisplay}ning natijasi va tayyorgarlik tezligi
              </h1>
              <p className="text-xs sm:text-sm text-[#425470]">
                Kuchli va zaif mavzular xaritasi, savol yechish tezligi hamda kutilayotgan imtihon balli.
              </p>
            </div>

            <div className="grid grid-cols-3 gap-2.5 sm:gap-3 lg:min-w-[360px]">
              <div className="rounded-xl bg-[#EFF6FF] border border-[#BFDBFE] p-3">
                <div className="text-[11px] font-medium text-[#1E40AF]">Kutilayotgan ball</div>
                <div className="font-mono text-lg sm:text-xl font-extrabold text-[#0F2140] tabular-nums">
                  {prognosticPercent > 0 ? `${prognosticPercent}%` : '—'}
                </div>
              </div>
              <div className="rounded-xl bg-[#F0FDFA] border border-[#99F6E4] p-3">
                <div className="text-[11px] font-medium text-[#0F766E]">O‘rtacha tezlik</div>
                <div className="font-mono text-lg sm:text-xl font-extrabold text-[#0F2140] tabular-nums">
                  {avgSeconds > 0 ? `${avgSeconds}s` : '—'}
                </div>
              </div>
              <div className="rounded-xl bg-[#FFF7ED] border border-[#FED7AA] p-3">
                <div className="text-[11px] font-medium text-[#C2410C]">Xato navbati</div>
                <div className="font-mono text-lg sm:text-xl font-extrabold text-[#C2410C] tabular-nums">
                  {dueErrorsCount} ta
                </div>
              </div>
            </div>
          </div>

          <div className="relative">
            <div className={!isProActive ? 'blur-[6px] opacity-60 pointer-events-none select-none' : ''}>
              <StudentProgressSummary
                totalXp={totalXp}
                currentStreak={currentStreak}
                summary={weeklySummary}
                onOpenAnalytics={onOpenAnalytics}
              />
            </div>

            {!isProActive && (
              <div className="absolute inset-0 bg-gradient-to-t from-white/95 via-white/75 to-white/40 backdrop-blur-[1px] rounded-2xl flex flex-col items-center justify-center p-5 text-center gap-3">
                <div className="w-12 h-12 rounded-2xl bg-[#FFFBEB] border border-[#FCD34D] text-[#D97706] flex items-center justify-center">
                  <Lock className="w-5 h-5" />
                </div>
                <div className="space-y-1 max-w-md">
                  <h2 className="font-display text-base sm:text-lg font-extrabold text-[#0F2140]">
                    Batafsil ota-onalar tahlili va individual tavsiyalar
                  </h2>
                  <p className="text-xs sm:text-sm text-[#425470] leading-relaxed">
                    {PREMIUM_FEATURES.parent_analytics.benefit}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => openFeatureLockModal(PREMIUM_FEATURES.parent_analytics)}
                  className="btn-primary-soft h-11 px-5 rounded-xl text-xs sm:text-sm font-bold inline-flex items-center gap-2 cursor-pointer"
                >
                  <Send className="w-4 h-4" />
                  <span>Telegram bot orqali 1 daqiqada faollashtirish</span>
                </button>
              </div>
            )}
          </div>
        </div>
      </section>

      {/* 2. Haftalik Telegram hisoboti */}
      <ParentReportSection
        userProfile={userProfile}
        studentDisplay={studentDisplay}
        totalXp={totalXp}
        currentStreak={currentStreak}
        totalSolved={weeklySummary.totalSolved}
        totalCorrect={weeklySummary.totalCorrect}
        weakSubjectForAi={weeklySummary.weakSubjectForAi}
        telegramShareText={telegramShareText}
        telegramCode={telegramCode}
        isProActive={isProActive}
        onUnlockFeature={openFeatureLockModal}
      />

      {/* 3. Chop etiladigan PDF materiallar */}
      {questions.length > 0 ? (
        <PrintLibrarySection
          questions={questions}
          isPremium={isProActive}
          onOpenSubscription={openFeatureLockModal}
        />
      ) : (
        <section className="card-soft rounded-3xl p-6 sm:p-8 space-y-2">
          <h2 className="font-display text-xl font-bold text-[#10203A]">
            Chop etiladigan PDF materiallar
          </h2>
          <p className="text-sm text-[#425470]">
            Uyda chop etish uchun PDF testlar va 40 savollik javoblar varaqasi yuklanmoqda...
          </p>
        </section>
      )}

      {/* 4. Tariflar va obuna boshqaruvi */}
      <ParentPlansSection
        isProActive={isProActive}
        freeQuestions={freeQuestions}
        subscriptionEndLabel={subscriptionEndLabel}
        refreshingSubscription={refreshingSubscription}
        onRefreshSubscriptionStatus={onRefreshSubscriptionStatus}
        onSelectPlan={(planId) => openPlanModal(planId)}
      />

      <SubscriptionModal
        open={paymentModalOpen}
        initialPlan={selectedPlanId}
        userProfile={userProfile}
        telegramCode={telegramCode}
        totalQuestions={totalQuestions}
        featureInfo={modalFeatureInfo}
        onClose={() => {
          setPaymentModalOpen(false);
          setModalFeatureInfo(null);
        }}
      />
    </div>
  );
}
