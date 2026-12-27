import { useMemo, useState } from 'react';
import { Bell, Calculator, Check, ChevronDown, Copy, Crown, FileText, HeartHandshake, HelpCircle, Loader2, Lock, Send, ShieldCheck, TrendingUp } from 'lucide-react';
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
import {
  formatUzs,
  SUBSCRIPTION_PLANS,
  SubscriptionModal,
  type PaidSubscriptionPlan,
} from './SubscriptionModal.tsx';

const PM_CUTOFFS: { city: string; cutoff: number }[] = [
  { city: 'Toshkent shahri', cutoff: 84 },
  { city: 'Buxoro', cutoff: 79 },
  { city: 'Samarqand', cutoff: 78 },
  { city: 'Nurafshon (Toshkent vil.)', cutoff: 78 },
  { city: 'Farg‘ona', cutoff: 77 },
  { city: 'Navoiy', cutoff: 76 },
  { city: 'Andijon', cutoff: 76 },
  { city: 'Namangan', cutoff: 75 },
  { city: 'Urganch (Xorazm)', cutoff: 75 },
  { city: 'Qarshi (Qashqadaryo)', cutoff: 74 },
  { city: 'Jizzax', cutoff: 74 },
  { city: 'Termiz (Surxondaryo)', cutoff: 73 },
  { city: 'Guliston (Sirdaryo)', cutoff: 73 },
  { city: 'Nukus (Qoraqalpog‘iston)', cutoff: 72 },
];

const PSYCH_GUIDES = [
  {
    title: 'Stressni kamaytirish: “Xato — bu o‘sish qadami”',
    body: "Boladan har doim 100% natija talab qilmang. Noto‘g‘ri yechilgan masala — imtihongacha tuzatish mumkin bo‘lgan sovg‘a sifatida qabul qilinsin.",
  },
  {
    title: 'Uyqu va kun tartibi',
    body: "3–4-sinf o‘quvchisi kuniga kamida 9–10 soat uxlashi shart. Kechqurun soat 21:00 dan keyin yangi mantiqiy masala emas, tinch o‘yin yoki kitob o‘qish foydaliroq.",
  },
  {
    title: 'To‘g‘ri maqtov usuli',
    body: "«Sen juda aqllisan» emas, balki «Bugun oxirigacha sabr bilan o‘ylab ko‘rganing zo‘r bo‘ldi!» deb maqtang — bu qiyin savoldan qo‘rqmaslikni shakllantiradi.",
  },
  {
    title: 'Imtihon tongi oltin qoidasi',
    body: "Imtihon kuni ertalab yangi mavzu takrorlamang. Yengil nonushta, iliq tabassum va «Men senga ishonaman» degan bitta gap eng kuchli yordamdir.",
  },
];

const DIGEST_TIME_KEY = 'pm_ustoz_telegram_digest_time_v1';
const TELEGRAM_CODE_KEY = 'pm_ustoz_telegram_link_code_v1';

const PARENT_FAQS = [
  {
    q: 'Farzandim kuniga necha daqiqa shug‘ullanishi kerak?',
    a: 'Prezident maktabi imtihoniga stresssiz tayyorlanish uchun kuniga 15 daqiqa yetarli. Muhimi — uzluksiz ketma-ketlik (har kuni oz-ozdan).',
  },
  {
    q: 'Telegram ulash kodi (PM-XXXX) nima uchun kerak?',
    a: 'Bu kod farzandingizning profilini ota-ona hisoboti bilan bog‘laydi. Kechki yoki haftalik xulosalarni osongina ulashish va farzandingiz yutuqlarini kuzatish uchun undan foydalaning.',
  },
  {
    q: 'Internet bo‘lmaganda ham mashq qilish mumkinmi?',
    a: 'Ha! «Uyda chop etish uchun PDF materiallar» bo‘limidan 40 talik javoblar varaqasi va 1-, 2-bosqich sinov testlarini printerdan chiqarib qog‘ozda ishlatishingiz mumkin.',
  },
  {
    q: 'Bepul tarif bilan PRO obunaning farqi nimada?',
    a: 'Bepul tarifda 1-bosqichning dastlabki savollari va reyting ochiq bo‘ladi. PRO obuna esa barcha 9 oylik dastur, cheksiz Shaxsiy Repetitor va yakshanba olimpiadalarini to‘liq ochadi.',
  },
  {
    q: 'Sertifikatni qanday olish mumkin?',
    a: '«Mashq va Imtihon» bo‘limidagi 1-bosqich (30 savol) yoki 2-bosqich (40 savol) Haqiqiy Imtihonini 70% dan yuqori natija bilan yakunlaganingizda Shaxsiy Sertifikatni PNG yoki PDF sifatida yuklab olish tugmasi paydo bo‘ladi.',
  },
];

function getOrCreateTelegramCode(uid?: string): string {
  if (uid) {
    let hash = 0;
    for (let i = 0; i < uid.length; i++) {
      hash = (hash * 31 + uid.charCodeAt(i)) % 9000;
    }
    return `PM-${1000 + Math.abs(hash)}`;
  }
  try {
    const existing = window.localStorage.getItem(TELEGRAM_CODE_KEY);
    if (existing && /^PM-\d{4}$/.test(existing)) return existing;
    const generated = `PM-${1000 + Math.floor(Math.random() * 9000)}`;
    window.localStorage.setItem(TELEGRAM_CODE_KEY, generated);
    return generated;
  } catch {
    return 'PM-4821';
  }
}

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
  const [selectedCity, setSelectedCity] = useState(PM_CUTOFFS[0].city);
  const seedScore = prognosticPercent > 0 ? prognosticPercent : 72;
  const [mockScores, setMockScores] = useState<number[]>([
    Math.max(40, seedScore - 4),
    Math.max(40, seedScore - 1),
    seedScore,
    Math.min(100, seedScore + 2),
    Math.min(100, seedScore + 3),
  ]);
  const [digestTime, setDigestTime] = useState(() => {
    try {
      return window.localStorage.getItem(DIGEST_TIME_KEY) || '20:00';
    } catch {
      return '20:00';
    }
  });
  const [copiedDigest, setCopiedDigest] = useState(false);

  const selectedCutoff = useMemo(
    () => PM_CUTOFFS.find((c) => c.city === selectedCity) || PM_CUTOFFS[0],
    [selectedCity],
  );
  const mockAverage = useMemo(
    () => Math.round(mockScores.reduce((acc, s) => acc + s, 0) / mockScores.length),
    [mockScores],
  );
  const gap = mockAverage - selectedCutoff.cutoff;
  const oddsStatus =
    gap >= 3
      ? { label: 'Yuqori ehtimol (85%+)', cls: 'text-emerald-800 bg-emerald-50 border-emerald-200' }
      : gap >= -4
        ? { label: 'Chegara zonasida (50–75%)', cls: 'text-amber-900 bg-amber-50 border-amber-200' }
        : { label: 'Yana tayyorlanish kerak (<45%)', cls: 'text-red-900 bg-red-50 border-red-200' };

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

  const digestSolved = weeklySummary.totalSolved > 0 ? weeklySummary.totalSolved : 0;
  const digestCorrect = weeklySummary.totalCorrect;
  const eveningDigestText =
    digestSolved > 0
      ? `PM-Ustoz haftalik hisoboti (${digestTime})\nOxirgi 7 kunda ${studentDisplay} ${digestSolved} ta savol yechdi, shundan ${digestCorrect} tasi to‘g‘ri (${weeklySummary.accuracyPercent}%).\nKuchli fani: ${weeklySummary.strongestSubjectLabel}.\nKo‘proq mashq kerak: ${weeklySummary.practiceTopicLabel}.\nXatolar navbati: ${dueErrorsCount} ta savol.`
      : `PM-Ustoz eslatmasi (${digestTime})\n${studentDisplay} bilan bugun 15 daqiqa mashq qilishni unutmang!\nTavsiya etilgan mavzu: ${weeklySummary.practiceTopicLabel}.\nTakrorlash navbati: ${dueErrorsCount} ta savol.`;

  const telegramCode = useMemo(
    () => getOrCreateTelegramCode(userProfile?.uid),
    [userProfile?.uid],
  );
  const [copiedCode, setCopiedCode] = useState(false);
  const [openFaqIndex, setOpenFaqIndex] = useState<number | null>(null);
  const [faqSectionOpen, setFaqSectionOpen] = useState(false);
  const [paymentModalOpen, setPaymentModalOpen] = useState(false);
  const [selectedPlanId, setSelectedPlanId] = useState<PaidSubscriptionPlan>('90d');
  const [modalFeatureInfo, setModalFeatureInfo] = useState<PremiumFeatureInfo | null>(null);

  const [reportText, setReportText] = useState('');
  const [reportLoading, setReportLoading] = useState(false);
  const [reportError, setReportError] = useState('');
  const [copiedReport, setCopiedReport] = useState(false);

  const isProActive = isUserSubscriptionActive(userProfile) || isAdmin;

  const openPlanModal = (planId: PaidSubscriptionPlan, info?: PremiumFeatureInfo | null) => {
    setSelectedPlanId(planId);
    setModalFeatureInfo(info ?? null);
    setPaymentModalOpen(true);
  };

  const openFeatureLockModal = (info?: PremiumFeatureInfo) => {
    openPlanModal('90d', info ?? PREMIUM_FEATURES.parent_analytics);
  };

  const handleGenerateReport = async () => {
    setReportLoading(true);
    setReportError('');
    try {
      const answered = weeklySummary.totalSolved > 0 ? weeklySummary.totalSolved : userProfile?.totalAnswered || 0;
      const correct = weeklySummary.totalSolved > 0 ? weeklySummary.totalCorrect : userProfile?.totalCorrect || 0;
      const accuracy = answered > 0 ? Math.round((correct / answered) * 100) : 0;
      const res = await fetch('/api/ai/weekly-report', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          studentName: userProfile?.displayName || studentDisplay,
          xp: totalXp,
          streak: currentStreak,
          totalAnswered: answered,
          accuracy,
          weakSubject: weeklySummary.weakSubjectForAi,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || "Hisobot yaratishda xatolik yuz berdi.");
      }
      setReportText(data.report);
    } catch (err) {
      setReportError(err instanceof Error ? err.message : "Bog‘lanishda xatolik.");
    } finally {
      setReportLoading(false);
    }
  };

  const copyText = async (text: string, type: 'code' | 'report') => {
    try {
      await navigator.clipboard.writeText(text);
      if (type === 'code') {
        setCopiedCode(true);
        window.setTimeout(() => setCopiedCode(false), 2000);
      } else {
        setCopiedReport(true);
        window.setTimeout(() => setCopiedReport(false), 2000);
      }
    } catch {
      // Clipboard API fallback ignored gracefully
    }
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
      <section className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-stretch">
        {/* Admission Odds Calculator */}
        <div className="lg:col-span-7 card-soft rounded-3xl p-7 sm:p-8 space-y-5">
          <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3">
            <div>
              <p className="text-xs font-semibold text-[#2563EB] flex items-center gap-1.5">
                <Calculator className="w-3.5 h-3.5" />
                <span>Qabul shanslari kalkulyatori</span>
              </p>
              <h2 className="font-display text-xl sm:text-2xl font-bold text-[#10203A] mt-1">
                Hududlar kesimida o‘tish bali bilan solishtirish
              </h2>
            </div>
            <select
              value={selectedCity}
              onChange={(e) => setSelectedCity(e.target.value)}
              className="h-10 px-3 rounded-xl border border-[#DDE6F2] bg-[#F8FAFD] text-xs font-semibold text-[#10203A]"
            >
              {PM_CUTOFFS.map((item) => (
                <option key={item.city} value={item.city}>
                  {item.city} ({item.cutoff}%)
                </option>
              ))}
            </select>
          </div>

          <div className="grid grid-cols-5 gap-2.5">
            {mockScores.map((val, idx) => (
              <label key={idx} className="space-y-1 text-center">
                <span className="block text-[11px] font-medium text-slate-500">Sinov {idx + 1}</span>
                <input
                  type="number"
                  min={0}
                  max={100}
                  value={val}
                  onChange={(e) => {
                    const n = Math.max(0, Math.min(100, Number(e.target.value) || 0));
                    setMockScores((prev) => prev.map((x, i) => (i === idx ? n : x)));
                  }}
                  className="w-full h-11 px-2 rounded-xl border border-[#DDE6F2] bg-white text-center font-mono text-sm font-bold text-[#10203A] tabular-nums"
                />
              </label>
            ))}
          </div>

          <div className={`rounded-2xl border p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4 ${oddsStatus.cls}`}>
            <div>
              <div className="text-xs font-semibold opacity-80">Oxirgi 5 ta sinov o‘rtachasi</div>
              <div className="font-mono text-3xl font-bold tabular-nums mt-0.5">
                {mockAverage}%{' '}
                <span className="text-sm font-medium opacity-75">
                  / {selectedCutoff.city} chegarasi: {selectedCutoff.cutoff}%
                </span>
              </div>
            </div>
            <div className="text-sm font-bold shrink-0">{oddsStatus.label}</div>
          </div>
          <p className="text-[11px] text-slate-500">
            Eslatma: hududiy o‘tish ballari o‘tgan yilgi taxminiy ko‘rsatkichlarga asoslangan orientirdir.
          </p>
        </div>

        {/* Daily Evening Telegram Digest */}
        <div className="lg:col-span-5 card-soft rounded-3xl p-7 sm:p-8 flex flex-col justify-between gap-5">
          <div className="space-y-3">
            <div className="flex items-center justify-between gap-2">
              <p className="text-xs font-semibold text-[#0D9488] flex items-center gap-1.5">
                <Bell className="w-3.5 h-3.5" />
                <span>Telegram kechki hisobot</span>
              </p>
              <select
                value={digestTime}
                onChange={(e) => {
                  setDigestTime(e.target.value);
                  try {
                    window.localStorage.setItem(DIGEST_TIME_KEY, e.target.value);
                  } catch {
                    // ignore storage error
                  }
                }}
                className="h-8 px-2.5 rounded-lg border border-[#DDE6F2] bg-[#F8FAFD] font-mono text-xs font-semibold text-[#10203A]"
              >
                <option value="19:00">19:00</option>
                <option value="20:00">20:00</option>
                <option value="21:00">21:00</option>
              </select>
            </div>
            <h2 className="font-display text-xl font-bold text-[#10203A]">
              Har kuni kechqurun qisqa xulosa
            </h2>
            <div className="p-4 rounded-2xl bg-[#F4F7FC] border border-[#DDE6F2] text-xs sm:text-sm leading-relaxed text-[#10203A] whitespace-pre-line font-medium">
              {eveningDigestText}
            </div>
          </div>

          <div className="space-y-2.5">
            <button
              type="button"
              onClick={async () => {
                try {
                  await navigator.clipboard.writeText(eveningDigestText);
                  setCopiedDigest(true);
                  window.setTimeout(() => setCopiedDigest(false), 2000);
                } catch {
                  // ignore clipboard error
                }
              }}
              className="w-full h-10 px-4 rounded-xl bg-[#10203A] hover:bg-[#1E3354] text-white text-xs font-semibold inline-flex items-center justify-center gap-2 cursor-pointer"
            >
              {copiedDigest ? <Check className="w-4 h-4 text-[#6EE7B7]" /> : <Copy className="w-4 h-4" />}
              <span>{copiedDigest ? 'Hisobot nusxalandi' : 'Bugungi hisobotni nusxalash'}</span>
            </button>
            <p className="text-[11px] text-slate-500 text-center">
              Kechqurun ota-onalarga qisqa hisobot yuborish uchun tayyor matn ({digestTime}).
            </p>
          </div>
        </div>
      </section>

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
              To‘lov cheki skrinshotini saytga yuklang yoki Telegram orqali 1 tugma bilan yuboring — obuna tezda faollashtiriladi.
            </p>
          </div>
          {isProActive && (
            <span className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-800 text-xs font-bold w-fit shrink-0">
              <Crown className="w-3.5 h-3.5" />
              <span>PRO obunangiz faol</span>
            </span>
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
                    onClick={() => openPlanModal(plan.id)}
                    className={`w-full h-11 rounded-2xl text-sm font-bold inline-flex items-center justify-center gap-2 transition-colors cursor-pointer ${
                      isPopular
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

        {/* Free Start Strip */}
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
            onClick={() => openPlanModal('90d')}
            className="btn-secondary-soft h-10 px-4 rounded-xl text-xs font-bold whitespace-nowrap shrink-0 cursor-pointer"
          >
            Chek yuklash / Telegram orqali ulanish →
          </button>
        </div>
      </section>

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
      <section className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-stretch">
        <div className="lg:col-span-7 card-soft rounded-3xl p-7 sm:p-8 flex flex-col justify-between gap-6">
          <div className="space-y-2">
            <h2 className="font-display text-xl font-bold text-[#10203A]">
              Samimiy haftalik xulosa (matn ko‘rinishida)
            </h2>
            <p className="text-sm text-slate-600">
              Oxirgi 7 kunlik ko‘rsatkichlar asosida ota-onaga tayyor matnli hisobot yarating va Telegramda ulashing.
            </p>
          </div>

          {reportError && (
            <div className="p-3.5 bg-red-50 border border-red-200 rounded-xl text-xs font-medium text-red-900">
              {reportError}
            </div>
          )}

          {reportText ? (
            <div className="p-5 bg-[#F4F7FC] border border-[#DDE6F2] rounded-2xl text-sm leading-relaxed text-[#10203A] whitespace-pre-line flex-1">
              {reportText}
            </div>
          ) : (
            <div className="p-6 bg-[#F4F7FC] border border-dashed border-[#C7D4E6] rounded-2xl text-sm text-slate-600 flex-1 whitespace-pre-line leading-relaxed">
              {telegramShareText}
            </div>
          )}

          <div className="flex flex-wrap items-center gap-2.5">
            <ShareButton
              mode="telegram"
              variant="telegram"
              label="Natijani Telegram'da ulashish"
              text={reportText || telegramShareText}
            />
            <button
              type="button"
              onClick={() => {
                if (!isProActive) {
                  openFeatureLockModal(PREMIUM_FEATURES.parent_analytics);
                  return;
                }
                void handleGenerateReport();
              }}
              disabled={reportLoading}
              className={`${
                isProActive ? 'btn-primary-soft' : 'btn-gold-soft'
              } inline-flex items-center gap-2 h-11 px-5 text-sm font-semibold disabled:opacity-60 rounded-2xl cursor-pointer`}
            >
              {reportLoading ? (
                <Loader2 className="w-4 h-4 animate-spin" />
              ) : isProActive ? (
                <FileText className="w-4 h-4" />
              ) : (
                <Lock className="w-4 h-4" />
              )}
              <span>
                {reportLoading
                  ? 'Yaratilmoqda...'
                  : isProActive
                    ? 'Batafsil matn yaratish'
                    : 'AI hisobotni ochish'}
              </span>
            </button>
            <button
              type="button"
              onClick={() => copyText(reportText || telegramShareText, 'report')}
              className="inline-flex items-center gap-1.5 h-11 px-4 text-sm font-semibold text-[#10203A] bg-[#EFF4FB] hover:bg-[#E2ECFA] rounded-2xl cursor-pointer"
            >
              {copiedReport ? <Check className="w-4 h-4 text-[#059669]" /> : <Copy className="w-4 h-4" />}
              <span>{copiedReport ? 'Nusxalandi' : 'Nusxalash'}</span>
            </button>
          </div>
        </div>

        {/* Telegram Link Code Card */}
        <div className="lg:col-span-5 card-soft rounded-3xl p-7 sm:p-8 flex flex-col justify-between gap-6">
          <div className="space-y-3">
            <p className="text-xs font-bold text-[#0284C7] flex items-center gap-1.5">
              <Send className="w-3.5 h-3.5" />
              <span>Telegram ulash kodi</span>
            </p>
            <h2 className="font-display text-xl font-bold text-[#10203A]">
              Farzandingiz profilini ulash kodi
            </h2>
            <p className="text-sm text-slate-600 leading-relaxed">
              Ushbu shaxsiy kod orqali ota-ona Telegramida haftalik va kunlik natijalarni tezda bog‘lash mumkin.
            </p>
          </div>

          <div className="rounded-2xl bg-gradient-to-br from-[#EFF6FF] to-[#E0F2FE] border-[1.5px] border-[#93C5FD] p-5 text-center space-y-3">
            <div className="text-[11px] font-semibold text-[#1D4ED8] uppercase tracking-wider">
              Sizning maxsus kodingiz
            </div>
            <div className="font-mono text-3xl sm:text-4xl font-extrabold text-[#0F2140] tracking-widest tabular-nums">
              {telegramCode}
            </div>
            <button
              type="button"
              onClick={() => copyText(telegramCode, 'code')}
              className="btn-primary-soft h-10 px-5 rounded-xl text-xs font-bold inline-flex items-center justify-center gap-2 cursor-pointer"
            >
              {copiedCode ? <Check className="w-4 h-4 text-emerald-200" /> : <Copy className="w-4 h-4" />}
              <span>{copiedCode ? 'Kod nusxalandi!' : 'Kodni nusxalash'}</span>
            </button>
          </div>

          <ol className="text-xs text-slate-600 space-y-1.5 list-decimal list-inside">
            <li>Yuqoridagi <strong className="text-[#0F2140]">{telegramCode}</strong> kodini nusxalab oling.</li>
            <li>Ota-ona uchun hisobotni saqlang yoki oilaviy Telegram guruhingizga yuboring.</li>
          </ol>
        </div>
      </section>

      {/* Parent FAQ Accordion */}
      <section className="card-soft rounded-3xl overflow-hidden">
        <button
          type="button"
          onClick={() => setFaqSectionOpen((v) => !v)}
          aria-expanded={faqSectionOpen}
          className="w-full px-6 sm:px-8 py-5 flex items-center justify-between gap-4 text-left hover:bg-[#F5F9FF] transition-colors cursor-pointer"
        >
          <span className="font-display text-lg sm:text-xl font-bold text-[#0F2140] flex items-center gap-2.5">
            <HelpCircle className="w-5 h-5 text-[#2563EB] shrink-0" />
            <span>Ota-onalar uchun ko‘p beriladigan savollar (FAQ)</span>
          </span>
          <ChevronDown
            className={`w-5 h-5 text-slate-500 transition-transform shrink-0 ${
              faqSectionOpen ? 'rotate-180' : ''
            }`}
          />
        </button>

        {faqSectionOpen && (
          <div className="px-6 sm:px-8 pb-6 divide-y divide-[#E6EEF7] border-t border-[#E6EEF7]">
            {PARENT_FAQS.map((item, idx) => {
              const isOpen = openFaqIndex === idx;
              return (
                <div key={item.q} className="py-3.5">
                  <button
                    type="button"
                    onClick={() => setOpenFaqIndex(isOpen ? null : idx)}
                    aria-expanded={isOpen}
                    className="w-full flex items-center justify-between gap-3 text-left text-sm font-bold text-[#10203A] cursor-pointer"
                  >
                    <span>{item.q}</span>
                    <ChevronDown
                      className={`w-4 h-4 text-slate-400 transition-transform shrink-0 ${
                        isOpen ? 'rotate-180' : ''
                      }`}
                    />
                  </button>
                  {isOpen && (
                    <p className="mt-2 text-sm text-[#425470] leading-relaxed">
                      {item.a}
                    </p>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </section>
    </div>
  );
}
