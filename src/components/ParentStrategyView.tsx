import { useMemo, useState } from 'react';
import { HeartHandshake, Lock, Send, ShieldCheck, TrendingUp } from 'lucide-react';
import type { AttemptTimingRecord, Question, UserProfile } from '../types.ts';
import type { NodeMasteryStatus } from '../lib/skillTree.ts';
import {
  isUserSubscriptionActive,
  PREMIUM_FEATURES,
  type PremiumFeatureInfo,
} from '../lib/accessControl.ts';
import { PrintLibrarySection } from './PrintLibrary.tsx';
import { ShareButton } from './ShareButton.tsx';
import { PremiumBadge } from './PremiumBadge.tsx';
import {
  computeWeeklyStudentSummary,
  StudentProgressSummary,
} from './shared/StudentProgressSummary.tsx';
import { SubscriptionModal, type PaidSubscriptionPlan } from './SubscriptionModal.tsx';
import { getOrCreateTelegramCode, PSYCH_GUIDES } from './parent/parentData.ts';
import { AdmissionOddsAndDigest } from './parent/AdmissionOddsAndDigest.tsx';
import { ParentPlansSection } from './parent/ParentPlansSection.tsx';
import { ParentReportSection } from './parent/ParentReportSection.tsx';
import { ParentFaqAccordion } from './parent/ParentFaqAccordion.tsx';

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

  const openPlanModal = (planId: PaidSubscriptionPlan, info?: PremiumFeatureInfo | null) => {
    setSelectedPlanId(planId);
    setModalFeatureInfo(info ?? null);
    setPaymentModalOpen(true);
  };

  const openFeatureLockModal = (info?: PremiumFeatureInfo) => {
    openPlanModal('90d', info ?? PREMIUM_FEATURES.parent_analytics);
  };

  return (
    <div className="max-w-[1280px] mx-auto px-6 lg:px-8 py-10 pb-20 space-y-14">
      {/* Warm Family Trust Hero Split */}
      <section className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-stretch">
        <div className="lg:col-span-6 card-soft rounded-3xl overflow-hidden flex flex-col justify-center">
          <div className="h-1.5 w-full bg-gradient-to-r from-[#059669] via-[#0D9488] to-[#2563EB]" aria-hidden="true" />
          <div className="p-7 sm:p-10 flex flex-col justify-center gap-5 flex-1">
            <p className="text-sm font-bold text-[#059669] flex items-center gap-1.5">
              <ShieldCheck className="w-4 h-4" />
              <span>Ota-onalar nazorati va shaffof natija</span>
            </p>
            <h1 className="font-display text-3xl sm:text-4xl font-extrabold text-[#0F2140] tracking-tight leading-[1.15] [text-wrap:balance]">
              Farzandingiz rivojini har hafta xotirjam kuzatib boring
            </h1>
            <p className="text-sm sm:text-base text-[#425470] leading-relaxed">
              Kuniga atigi 15 daqiqalik tartibli mashqlar orqali bola Prezident maktabi
              imtihonlariga stresssiz tayyorlanadi. Siz esa barcha yutuq va takrorlanishi kerak
              bo‘lgan mavzularni aniq ko‘rasiz.
            </p>
            <div className="pt-3 border-t border-[#E6EEF7] flex flex-wrap gap-x-6 gap-y-2 text-xs font-semibold text-[#10203A] tabular-nums">
              <span>{totalQuestions} ta saralangan savol</span>
              <span className="text-slate-300" aria-hidden="true">·</span>
              <span>{freeQuestions} ta bepul boshlash</span>
              <span className="text-slate-300" aria-hidden="true">·</span>
              <span>Haftalik Telegram hisobot</span>
            </div>
            <div className="grid grid-cols-3 gap-3 pt-2">
              <div className="rounded-xl bg-[#F8FAFD] border border-[#DDE6F2] p-3">
                <div className="text-[11px] text-slate-500">Kutilayotgan natija</div>
                <div className="font-mono text-lg font-bold text-[#2563EB] tabular-nums">
                  {prognosticPercent > 0 ? `${prognosticPercent}%` : '—'}
                </div>
              </div>
              <div className="rounded-xl bg-[#F8FAFD] border border-[#DDE6F2] p-3">
                <div className="text-[11px] text-slate-500">O‘rtacha tezlik</div>
                <div className="font-mono text-lg font-bold text-[#10203A] tabular-nums">
                  {avgSeconds > 0 ? `${avgSeconds}s` : '—'}
                </div>
              </div>
              <div className="rounded-xl bg-[#F8FAFD] border border-[#DDE6F2] p-3">
                <div className="text-[11px] text-slate-500">Xato navbati</div>
                <div className="font-mono text-lg font-bold text-red-700 tabular-nums">
                  {dueErrorsCount} ta
                </div>
              </div>
            </div>
            {onOpenAnalytics && (
              <button
                type="button"
                onClick={onOpenAnalytics}
                className="btn-secondary-soft w-fit h-9 px-4 rounded-xl text-xs font-bold cursor-pointer"
              >
                Batafsil natija va vaqt tahlilini ochish →
              </button>
            )}
          </div>
        </div>

        <div className="lg:col-span-6">
          <div className="h-[280px] sm:h-[340px] lg:h-full rounded-3xl overflow-hidden bg-[#DBEAFE] border border-[#DDE6F2] shadow-[0_14px_38px_-18px_rgba(37,99,235,0.2)]">
            <img
              src="/assets/images/parent_child_study.webp"
              alt="Ona va bola birgalikda dars natijalarini ko‘rishmoqda"
              width={800}
              height={447}
              loading="eager"
              decoding="async"
              fetchPriority="high"
              referrerPolicy="no-referrer"
              className="w-full h-full object-cover object-center"
            />
          </div>
        </div>
      </section>

      {/* Oxirgi 7 kunlik haftalik natija xulosasi */}
      <section className="card-soft rounded-3xl overflow-hidden">
        <div className="h-1.5 w-full bg-gradient-to-r from-[#2563EB] via-[#0D9488] to-[#F59E0B]" aria-hidden="true" />
        <div className="p-6 sm:p-8 space-y-6">
          <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
            <div className="space-y-1">
              <div className="flex flex-wrap items-center gap-2">
                <p className="text-xs font-bold text-[#0D9488] flex items-center gap-1.5">
                  <TrendingUp className="w-3.5 h-3.5" />
                  <span>Oxirgi 7 kunlik natija xulosasi</span>
                </p>
                {!isProActive && <PremiumBadge tone="gold" />}
              </div>
              <h2 className="font-display text-xl sm:text-2xl font-extrabold text-[#0F2140]">
                {studentDisplay}ning haftalik tayyorgarligi bir qarashda
              </h2>
              <p className="text-xs sm:text-sm text-slate-600">
                Oddiy va rangli ko‘rsatkichlar orqali kuchli tomonlar hamda mashq kerak bo‘lgan mavzularni tezda ko‘ring.
              </p>
            </div>

            {isProActive && (
              <div className="flex flex-wrap items-center gap-2.5 shrink-0">
                <ShareButton
                  mode="telegram"
                  variant="telegram"
                  label="Natijani Telegram'da ulashish"
                  text={telegramShareText}
                />
                <ShareButton
                  mode="copy"
                  variant="secondary"
                  label="Matnni nusxalash"
                  copiedLabel="Nusxalandi!"
                  text={telegramShareText}
                  compact
                />
              </div>
            )}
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
                  <h3 className="font-display text-base sm:text-lg font-extrabold text-[#0F2140]">
                    Batafsil ota-onalar tahlili va individual tavsiyalar
                  </h3>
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

      {/* Print & PDF Library */}
      {questions.length > 0 && (
        <PrintLibrarySection
          questions={questions}
          isPremium={isProActive}
          onOpenSubscription={openFeatureLockModal}
        />
      )}

      {/* Deep Parent Ecosystem: Admission Odds + Daily Telegram Digest */}
      <AdmissionOddsAndDigest
        prognosticPercent={prognosticPercent}
        studentDisplay={studentDisplay}
        dueErrorsCount={dueErrorsCount}
        totalSolved={weeklySummary.totalSolved}
        totalCorrect={weeklySummary.totalCorrect}
        accuracyPercent={weeklySummary.accuracyPercent}
        strongestSubjectLabel={weeklySummary.strongestSubjectLabel}
        practiceTopicLabel={weeklySummary.practiceTopicLabel}
      />

      {/* Psychological Preparation Section */}
      <section className="space-y-5">
        <div>
          <p className="text-xs font-semibold text-[#EA580C] flex items-center gap-1.5">
            <HeartHandshake className="w-3.5 h-3.5" />
            <span>Psixologik tayyorgarlik bo‘limi</span>
          </p>
          <h2 className="font-display text-2xl font-bold text-[#10203A] mt-1">
            Farzandingizni imtihon oldidan xotirjam qo‘llab-quvvatlash bo‘yicha 4 ta qoida
          </h2>
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-5">
          {PSYCH_GUIDES.map((g, idx) => {
            const bars = [
              'from-[#2563EB] to-[#38BDF8]',
              'from-[#0D9488] to-[#34D399]',
              'from-[#F59E0B] to-[#FBBF24]',
              'from-[#EA580C] to-[#FB923C]',
            ];
            return (
              <article key={g.title} className="card-soft card-vibrant-hover rounded-2xl overflow-hidden flex flex-col">
                <div className={`h-1.5 w-full bg-gradient-to-r ${bars[idx % bars.length]}`} aria-hidden="true" />
                <div className="p-6 space-y-2.5 flex-1">
                  <h3 className="font-display font-bold text-base text-[#0F2140] leading-snug">
                    {g.title}
                  </h3>
                  <p className="text-xs sm:text-sm text-[#425470] leading-relaxed">{g.body}</p>
                </div>
              </article>
            );
          })}
        </div>
      </section>

      {/* Tariflar va Obuna */}
      <ParentPlansSection
        isProActive={isProActive}
        freeQuestions={freeQuestions}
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

      {/* Parent Weekly Report & Telegram Link Code */}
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

      {/* Parent FAQ Accordion */}
      <ParentFaqAccordion />
    </div>
  );
}
