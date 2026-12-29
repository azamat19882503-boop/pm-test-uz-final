import { useMemo, useState } from 'react';
import {
  ArrowRight,
  Award,
  BookOpen,
  Calculator,
  FileCheck2,
  Flame,
  Map as MapIcon,
  Play,
  RotateCcw,
  Send,
  Swords,
} from 'lucide-react';
import { getRankInfo } from '../lib/gamification.ts';
import {
  DAILY_FREE_LIMIT,
  getDailyFreeUsage,
  isUserSubscriptionActive,
  PREMIUM_FEATURES,
  type PremiumFeatureInfo,
} from '../lib/accessControl.ts';
import { isTelegramWebApp } from '../lib/telegramWebApp.ts';
import type { Subject } from '../types.ts';
import { SubscriptionModal } from './SubscriptionModal.tsx';
import { PremiumBadge } from './PremiumBadge.tsx';
import { progressWidthClass, type HomeViewProps } from './homeData.ts';

function computeMedalsCount(xp: number, streak: number, completedCount: number): number {
  let medals = 0;
  if (completedCount >= 1) medals += 1;
  if (completedCount >= 15) medals += 1;
  if (completedCount >= 50) medals += 1;
  if (streak >= 3) medals += 1;
  if (streak >= 7) medals += 1;
  if (xp >= 200) medals += 1;
  if (xp >= 500) medals += 1;
  return medals;
}

const SUBJECT_MASTERY_META: { id: Subject; label: string; bar: string; track: string; text: string }[] = [
  { id: 'matematika', label: 'Matematika', bar: 'bg-[#2563EB]', track: 'bg-[#DBEAFE]', text: 'text-[#1D4ED8]' },
  { id: 'mantiq', label: 'Mantiq', bar: 'bg-[#0D9488]', track: 'bg-[#CCFBF1]', text: 'text-[#0F766E]' },
  { id: 'ingliz_tili', label: 'Ingliz tili', bar: 'bg-[#EA580C]', track: 'bg-[#FFEDD5]', text: 'text-[#C2410C]' },
];

export function StudentDashboardView({
  onNavigate,
  onStartSection,
  onLaunchMode,
  onOpenWorkspace,
  onOpenLogin,
  questions,
  userProfile,
  localXp,
  localStreak,
  localCompletedIds,
  dueErrorsCount = 0,
  skillTree = [],
  isPremiumOverride = false,
  onOpenSubscription,
}: HomeViewProps) {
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
  const displayName = userProfile?.displayName?.trim() || 'Mehmon o‘quvchi';
  const medalsCount = computeMedalsCount(currentXp, currentStreak, completedIds.length);

  const isSubscriptionActive = isUserSubscriptionActive(userProfile) || isPremiumOverride;
  const dailyFreeCompleted = useMemo(
    () => (userProfile?.uid ? getDailyFreeUsage(userProfile.uid).completedCount : 0),
    [userProfile?.uid],
  );
  const dailyLimitReached = Boolean(
    userProfile && !isSubscriptionActive && dailyFreeCompleted >= DAILY_FREE_LIMIT,
  );

  const telegramCode = useMemo(() => {
    if (userProfile?.uid) {
      return userProfile.uid.replace(/[^A-Za-z0-9]/g, '').slice(0, 10).toUpperCase() || 'PMSTUDENT';
    }
    return 'PMSTUDENT';
  }, [userProfile?.uid]);

  const publishedCount = useMemo(
    () => questions.filter((q) => q.status === 'published').length,
    [questions],
  );

  const subjectMastery = useMemo(() => {
    return SUBJECT_MASTERY_META.map((meta) => {
      const nodes = skillTree.filter((item) => {
        const domain = item.node.domain;
        if (meta.id === 'ingliz_tili') return domain === 'ingliz_tili';
        if (meta.id === 'matematika') return domain === 'matematika';
        return domain !== 'ingliz_tili' && domain !== 'matematika';
      });
      const pct =
        nodes.length > 0
          ? Math.round(nodes.reduce((sum, n) => sum + n.masteryPercent, 0) / nodes.length)
          : 0;
      return { ...meta, pct };
    });
  }, [skillTree]);

  const bottomPad = isTelegramWebApp() ? 'pb-8' : 'pb-20';
  const isOmrLocked = !isSubscriptionActive;

  return (
    <div className={`max-w-[1280px] mx-auto px-4 sm:px-6 lg:px-8 pt-6 sm:pt-8 space-y-6 ${bottomPad}`}>
      {/* Guest compact Telegram sync notice (no duplicate "Kirish" button text) */}
      {!userProfile && (
        <div
          role="note"
          className="rounded-2xl bg-[#EFF6FF] border border-[#BFDBFE] px-4 sm:px-5 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5"
        >
          <div className="flex items-center gap-2.5 text-xs sm:text-sm font-medium text-[#1E3A8A]">
            <Send className="w-4 h-4 text-[#0088CC] shrink-0" />
            <span>Natija va medallaringiz saqlanishi uchun Telegram orqali kiring</span>
          </div>
          {onOpenLogin && (
            <button
              type="button"
              onClick={onOpenLogin}
              className="text-xs font-bold text-[#0088CC] hover:text-[#006699] inline-flex items-center gap-1 whitespace-nowrap self-start sm:self-auto cursor-pointer"
            >
              <span>Telegram bilan ulash</span>
              <ArrowRight className="w-3.5 h-3.5" />
            </button>
          )}
        </div>
      )}

      {/* 1. O‘quvchi holati paneli */}
      <section className="card-soft rounded-3xl overflow-hidden bg-gradient-to-br from-white via-[#F5FAFF] to-[#EFF6FF]">
        <div
          className="h-1.5 w-full bg-gradient-to-r from-[#2563EB] via-[#0D9488] to-[#F59E0B]"
          aria-hidden="true"
        />
        <div className="p-5 sm:p-7 flex flex-col lg:flex-row lg:items-center justify-between gap-5">
          <div className="space-y-1">
            <p className="text-xs font-bold text-[#2563EB]">1 · O‘quvchi holati paneli</p>
            <h1 className="font-display text-2xl sm:text-3xl font-extrabold text-[#0F2140] tracking-[-0.025em]">
              {displayName}
            </h1>
            <p className="text-sm text-[#425470]">
              Daraja: <span className="font-bold text-[#0F2140]">{rank.title}</span>
              {' · '}
              <span className="tabular-nums">{completedIds.length} ta savol yechilgan</span>
            </p>
          </div>

          <div className="grid grid-cols-3 gap-2.5 sm:gap-3.5 lg:min-w-[400px]">
            <div className="rounded-2xl bg-white border border-[#E2ECF8] px-3.5 sm:px-4 py-3">
              <p className="text-[11px] font-medium text-[#617492]">Ballar</p>
              <p className="font-mono tabular-nums text-base sm:text-xl font-extrabold text-[#1D4ED8] mt-0.5">
                {currentXp} ball
              </p>
            </div>
            <div className="rounded-2xl bg-white border border-[#E2ECF8] px-3.5 sm:px-4 py-3">
              <p className="text-[11px] font-medium text-[#617492]">Ketma-ket kunlar</p>
              <p className="font-mono tabular-nums text-base sm:text-xl font-extrabold text-[#EA580C] inline-flex items-center gap-1 mt-0.5">
                <Flame className="w-4 h-4 shrink-0" />
                <span>{currentStreak} kun</span>
              </p>
            </div>
            <div className="rounded-2xl bg-white border border-[#E2ECF8] px-3.5 sm:px-4 py-3">
              <p className="text-[11px] font-medium text-[#617492]">Medallar</p>
              <p className="font-mono tabular-nums text-base sm:text-xl font-extrabold text-[#D97706] inline-flex items-center gap-1 mt-0.5">
                <Award className="w-4 h-4 shrink-0" />
                <span>{medalsCount} ta</span>
              </p>
            </div>
          </div>
        </div>
      </section>

      {/* 2–8. O‘quvchining 7 ta ishchi vositasi */}
      <section className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4 sm:gap-5 items-stretch">
        {/* 2. Kunlik 15-daqiqalik mashq (featured wide card on lg) */}
        <button
          type="button"
          onClick={() => {
            if (dailyLimitReached) {
              openSubModal(PREMIUM_FEATURES.weekly);
              return;
            }
            onStartSection({ questionCount: 5 });
          }}
          className="group lg:col-span-2 card-soft card-vibrant-hover rounded-3xl overflow-hidden text-left flex flex-col justify-between bg-gradient-to-br from-white via-[#F0F7FF] to-[#DBEAFE]/60 border-[1.5px] border-[#BFDBFE] hover:border-[#3B82F6] cursor-pointer"
        >
          <div className="h-1.5 w-full bg-gradient-to-r from-[#2563EB] to-[#0EA5E9]" aria-hidden="true" />
          <div className="p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-5 flex-1">
            <div className="flex items-start gap-4">
              <div className="w-12 h-12 rounded-2xl bg-gradient-to-br from-[#3B82F6] to-[#2563EB] text-white flex items-center justify-center shrink-0 shadow-[0_10px_20px_-8px_rgba(37,99,235,0.65)]">
                <Play className="w-5 h-5 fill-current" />
              </div>
              <div className="space-y-1">
                <p className="text-[11px] font-bold text-[#1D4ED8]">2 · Asosiy kundalik mashq</p>
                <h2 className="font-display text-lg sm:text-xl font-extrabold text-[#0F2140] leading-snug">
                  Kunlik 15-daqiqalik mashq
                </h2>
                <p className="text-xs sm:text-sm text-[#425470] leading-relaxed max-w-md">
                  Savollar darajangizga qarab avtomatik moslashadi. 5 ta saralangan savol va sodda o‘zbekcha tushuntirish.
                </p>
              </div>
            </div>
            <span className="btn-primary-soft px-5 py-3 rounded-xl text-xs sm:text-sm font-bold inline-flex items-center justify-center gap-2 whitespace-nowrap shrink-0">
              <span>{dailyLimitReached ? 'Obunani ochish' : 'Mashqni boshlash'}</span>
              <ArrowRight className="w-4 h-4 transition-transform group-hover:translate-x-1" />
            </span>
          </div>
        </button>

        {/* 4. Bugungi xatolar savatchasi */}
        <button
          type="button"
          onClick={() => (onLaunchMode ? onLaunchMode('error_bank') : onNavigate('analytics'))}
          className="group card-soft card-vibrant-hover rounded-3xl overflow-hidden text-left flex flex-col justify-between bg-gradient-to-br from-white to-[#FFF7ED] hover:border-[#FB923C] cursor-pointer"
        >
          <div className="h-1.5 w-full bg-gradient-to-r from-[#EA580C] to-[#F59E0B]" aria-hidden="true" />
          <div className="p-6 flex flex-col justify-between flex-1 gap-4">
            <div className="space-y-2.5">
              <div className="flex items-center justify-between gap-2">
                <div className="w-11 h-11 rounded-2xl bg-gradient-to-br from-[#FB923C] to-[#EA580C] text-white flex items-center justify-center shrink-0 shadow-[0_8px_18px_-8px_rgba(234,88,12,0.6)]">
                  <RotateCcw className="w-5 h-5" />
                </div>
                <span className="font-mono tabular-nums text-xs font-extrabold text-[#C2410C] bg-[#FFEDD5] px-2.5 py-1 rounded-lg">
                  {dueErrorsCount} ta
                </span>
              </div>
              <div>
                <p className="text-[11px] font-bold text-[#C2410C]">4 · Aqlli takrorlash</p>
                <h2 className="font-display text-lg font-bold text-[#0F2140] leading-snug mt-0.5">
                  Bugungi xatolar savatchasi
                </h2>
                <p className="text-xs text-[#425470] mt-1 leading-relaxed">
                  Xato savollarni 3, 7 va 14 kunlik tartibda qayta ishlab mustahkamlash.
                </p>
              </div>
            </div>
            <span className="inline-flex items-center gap-1.5 text-xs font-bold text-[#C2410C]">
              <span>Xatolarni ishlash</span>
              <ArrowRight className="w-3.5 h-3.5 transition-transform group-hover:translate-x-1" />
            </span>
          </div>
        </button>

        {/* 3. Bilimlar xaritasi (3 subject mastery percentages) */}
        <button
          type="button"
          onClick={() => (onOpenWorkspace ? onOpenWorkspace('map') : onNavigate('skilltree'))}
          className="group lg:col-span-2 card-soft card-vibrant-hover rounded-3xl overflow-hidden text-left flex flex-col justify-between bg-gradient-to-br from-white to-[#F0FDFA] hover:border-[#2DD4BF] cursor-pointer"
        >
          <div className="h-1.5 w-full bg-gradient-to-r from-[#0D9488] to-[#10B981]" aria-hidden="true" />
          <div className="p-6 flex flex-col justify-between flex-1 gap-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="flex items-start gap-3.5">
                <div className="w-11 h-11 rounded-2xl bg-gradient-to-br from-[#14B8A6] to-[#059669] text-white flex items-center justify-center shrink-0 shadow-[0_8px_18px_-8px_rgba(13,148,136,0.6)]">
                  <MapIcon className="w-5 h-5" />
                </div>
                <div>
                  <p className="text-[11px] font-bold text-[#0F766E]">3 · Mavzular va darajalar</p>
                  <h2 className="font-display text-lg font-bold text-[#0F2140] leading-snug mt-0.5">
                    Bilimlar xaritasi
                  </h2>
                  <p className="text-xs text-[#425470] mt-0.5">
                    3 ta fan mavzulari va joriy o‘zlashtirish foizlari
                  </p>
                </div>
              </div>
              <span className="inline-flex items-center gap-1.5 text-xs font-bold text-[#0F766E] whitespace-nowrap self-start sm:self-center">
                <span>Xaritani ochish</span>
                <ArrowRight className="w-3.5 h-3.5 transition-transform group-hover:translate-x-1" />
              </span>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3.5 pt-2">
              {subjectMastery.map((sub) => (
                <div key={sub.id} className="rounded-xl bg-white border border-[#E2ECF8] p-3 space-y-1.5">
                  <div className="flex items-center justify-between gap-2 text-xs">
                    <span className="font-bold text-[#0F2140]">{sub.label}</span>
                    <span className={`font-mono tabular-nums font-bold ${sub.text}`}>{sub.pct}%</span>
                  </div>
                  <div className={`w-full h-2 rounded-full overflow-hidden ${sub.track}`}>
                    <div className={`h-full rounded-full transition-all duration-500 ${sub.bar} ${progressWidthClass(sub.pct)}`} />
                  </div>
                </div>
              ))}
            </div>
          </div>
        </button>

        {/* 5. Imtihon javoblar varaqasi */}
        <button
          type="button"
          onClick={() => {
            if (isOmrLocked) {
              openSubModal(PREMIUM_FEATURES.omr);
              return;
            }
            if (onLaunchMode) onLaunchMode('omr');
            else onNavigate('session');
          }}
          className="group card-soft card-vibrant-hover rounded-3xl overflow-hidden text-left flex flex-col justify-between bg-gradient-to-br from-white to-[#FFFBEB] hover:border-[#FBBF24] cursor-pointer"
        >
          <div className="h-1.5 w-full bg-gradient-to-r from-[#F59E0B] to-[#D97706]" aria-hidden="true" />
          <div className="p-6 flex flex-col justify-between flex-1 gap-4">
            <div className="space-y-2.5">
              <div className="flex items-center justify-between gap-2">
                <div className="w-11 h-11 rounded-2xl bg-gradient-to-br from-[#FBBF24] to-[#D97706] text-white flex items-center justify-center shrink-0 shadow-[0_8px_18px_-8px_rgba(217,119,6,0.6)]">
                  <FileCheck2 className="w-5 h-5" />
                </div>
                {isOmrLocked && <PremiumBadge tone="gold" />}
              </div>
              <div>
                <p className="text-[11px] font-bold text-[#B45309]">5 · Haqiqiy imtihon mashqi</p>
                <h2 className="font-display text-lg font-bold text-[#0F2140] leading-snug mt-0.5">
                  Imtihon javoblar varaqasi
                </h2>
                <p className="text-xs text-[#425470] mt-1 leading-relaxed">
                  40 savollik doirachalar blankini xatosiz va tez to‘ldirish mashqi.
                </p>
              </div>
            </div>
            <span className="inline-flex items-center gap-1.5 text-xs font-bold text-[#B45309]">
              <span>Varaqani ochish</span>
              <ArrowRight className="w-3.5 h-3.5 transition-transform group-hover:translate-x-1" />
            </span>
          </div>
        </button>

        {/* 6. Tezkor matematika va mantiq */}
        <button
          type="button"
          onClick={() => onNavigate('trainers')}
          className="group card-soft card-vibrant-hover rounded-3xl overflow-hidden text-left flex flex-col justify-between bg-gradient-to-br from-white to-[#ECFDF5] hover:border-[#34D399] cursor-pointer"
        >
          <div className="h-1.5 w-full bg-gradient-to-r from-[#059669] to-[#0284C7]" aria-hidden="true" />
          <div className="p-6 flex flex-col justify-between flex-1 gap-4">
            <div className="space-y-2.5">
              <div className="w-11 h-11 rounded-2xl bg-gradient-to-br from-[#10B981] to-[#0284C7] text-white flex items-center justify-center shrink-0 shadow-[0_8px_18px_-8px_rgba(5,150,105,0.6)]">
                <Calculator className="w-5 h-5" />
              </div>
              <div>
                <p className="text-[11px] font-bold text-[#047857]">6 · Interaktiv trenajyorlar</p>
                <h2 className="font-display text-lg font-bold text-[#0F2140] leading-snug mt-0.5">
                  Tezkor matematika va mantiq
                </h2>
                <p className="text-xs text-[#425470] mt-1 leading-relaxed">
                  Tez hisoblash, kublar va qog‘oz buklash bo‘yicha qiziqarli mashqlar.
                </p>
              </div>
            </div>
            <span className="inline-flex items-center gap-1.5 text-xs font-bold text-[#047857]">
              <span>Mashqlarga o‘tish</span>
              <ArrowRight className="w-3.5 h-3.5 transition-transform group-hover:translate-x-1" />
            </span>
          </div>
        </button>

        {/* 7. Bilimlar bellashuvi */}
        <button
          type="button"
          onClick={() => onNavigate('arena')}
          className="group card-soft card-vibrant-hover rounded-3xl overflow-hidden text-left flex flex-col justify-between bg-gradient-to-br from-white to-[#EEF2FF] hover:border-[#818CF8] cursor-pointer"
        >
          <div className="h-1.5 w-full bg-gradient-to-r from-[#4F46E5] to-[#2563EB]" aria-hidden="true" />
          <div className="p-6 flex flex-col justify-between flex-1 gap-4">
            <div className="space-y-2.5">
              <div className="w-11 h-11 rounded-2xl bg-gradient-to-br from-[#6366F1] to-[#2563EB] text-white flex items-center justify-center shrink-0 shadow-[0_8px_18px_-8px_rgba(79,70,229,0.6)]">
                <Swords className="w-5 h-5" />
              </div>
              <div>
                <p className="text-[11px] font-bold text-[#4338CA]">7 · Liga va olimpiada</p>
                <h2 className="font-display text-lg font-bold text-[#0F2140] leading-snug mt-0.5">
                  Bilimlar bellashuvi
                </h2>
                <p className="text-xs text-[#425470] mt-1 leading-relaxed">
                  1v1 bellashuv, yakshanba olimpiadasi va Respublika reytingi.
                </p>
              </div>
            </div>
            <span className="inline-flex items-center gap-1.5 text-xs font-bold text-[#4338CA]">
              <span>Bellashish</span>
              <ArrowRight className="w-3.5 h-3.5 transition-transform group-hover:translate-x-1" />
            </span>
          </div>
        </button>

        {/* 8. Tezkor elektron qo‘llanma */}
        <button
          type="button"
          onClick={() => (onOpenWorkspace ? onOpenWorkspace('handbook') : onNavigate('skilltree'))}
          className="group card-soft card-vibrant-hover rounded-3xl overflow-hidden text-left flex flex-col justify-between bg-gradient-to-br from-white to-[#F8FAFC] hover:border-[#64748B] cursor-pointer"
        >
          <div className="h-1.5 w-full bg-gradient-to-r from-[#0F2140] to-[#1E3A8A]" aria-hidden="true" />
          <div className="p-6 flex flex-col justify-between flex-1 gap-4">
            <div className="space-y-2.5">
              <div className="w-11 h-11 rounded-2xl bg-gradient-to-br from-[#0F2140] to-[#1E3A8A] text-white flex items-center justify-center shrink-0 shadow-[0_8px_18px_-8px_rgba(15,33,64,0.6)]">
                <BookOpen className="w-5 h-5" />
              </div>
              <div>
                <p className="text-[11px] font-bold text-[#0F2140]">8 · Formulalar va fleshkartalar</p>
                <h2 className="font-display text-lg font-bold text-[#0F2140] leading-snug mt-0.5">
                  Tezkor elektron qo‘llanma
                </h2>
                <p className="text-xs text-[#425470] mt-1 leading-relaxed">
                  34 ta oltin formula va eslab qolish uchun interaktiv fleshkartalar.
                </p>
              </div>
            </div>
            <span className="inline-flex items-center gap-1.5 text-xs font-bold text-[#0F2140]">
              <span>Qo‘llanmani ochish</span>
              <ArrowRight className="w-3.5 h-3.5 transition-transform group-hover:translate-x-1" />
            </span>
          </div>
        </button>
      </section>

      <SubscriptionModal
        open={subModalOpen}
        initialPlan="90d"
        userProfile={userProfile}
        telegramCode={telegramCode}
        totalQuestions={publishedCount}
        featureInfo={subModalFeature}
        onClose={() => {
          setSubModalOpen(false);
          setSubModalFeature(null);
        }}
      />
    </div>
  );
}
