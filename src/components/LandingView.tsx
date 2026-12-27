import {
  ArrowRight,
  BookOpen,
  CheckCircle2,
  LogIn,
  Play,
  ShieldCheck,
  Trophy,
} from 'lucide-react';
import type { HomeViewProps } from './homeData.ts';
import { SUBJECT_CARDS } from './homeData.ts';
import { PWAInstallButton } from './PWAWidgets.tsx';
import { PlatformGuideSection } from './PlatformGuideSection.tsx';
import { ExamCountdownBanner } from './ExamCountdownBanner.tsx';
import { isTelegramWebApp } from '../lib/telegramWebApp.ts';

export function LandingView({
  activeTab,
  onNavigate,
  onStartSection,
  onLaunchMode,
  onOpenWorkspace,
  onOpenLogin,
}: HomeViewProps) {
  const bottomPad = isTelegramWebApp() ? 'pb-8' : 'pb-20';

  if (activeTab === 'guide') {
    return (
      <div className={`space-y-8 sm:space-y-12 pt-6 sm:pt-8 ${bottomPad}`}>
        <PlatformGuideSection
          onNavigate={onNavigate}
          onLaunchMode={onLaunchMode}
          onOpenWorkspace={onOpenWorkspace}
          isSignedIn={false}
          alwaysOpen
        />
      </div>
    );
  }

  const startFreeFiveTest = () => onStartSection({ section: 'free', questionCount: 5 });

  return (
    <div className={`space-y-10 sm:space-y-14 pt-6 sm:pt-8 ${bottomPad}`}>
      {/* Compact Hero for Guests (shown on home/student/parent tabs unless guide) */}
      {activeTab !== 'parent' && (
        <section className="pb-2 surface-hero">
          <div className="max-w-[1280px] mx-auto px-4 sm:px-6 lg:px-8">
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 lg:gap-12 items-stretch">
              <div className="lg:col-span-6 flex flex-col justify-center">
                <p className="text-xs sm:text-[13px] font-bold tracking-wide text-gradient-brand mb-3">
                  3–4-sinf o‘quvchilari va ota-onalari uchun
                </p>
                <h1 className="font-display text-[clamp(1.9rem,3.4vw,2.95rem)] leading-[1.1] font-extrabold tracking-[-0.03em] text-[#0F2140] [text-wrap:balance] mb-4">
                  Prezident maktablariga{' '}
                  <span className="text-gradient-brand">ishonchli va tizimli</span>{' '}
                  tayyorgarlik
                </h1>
                <p className="text-[15px] sm:text-base leading-[1.68] text-[#425470] max-w-[52ch] mb-6">
                  Kuniga 10–15 daqiqalik qisqa mashqlar bilan bola mustaqil fikrlashni o‘rganadi.
                  Ro‘yxatdan o‘tmasdan hoziroq 5 ta bepul sinov savolini yechib ko‘ring.
                </p>

                <div className="flex flex-wrap items-center gap-3">
                  <button
                    type="button"
                    onClick={startFreeFiveTest}
                    className="btn-primary-soft inline-flex items-center justify-center gap-2.5 px-6 sm:px-7 py-3.5 text-[15px] sm:text-base font-extrabold rounded-2xl shadow-[0_14px_30px_-10px_rgba(37,99,235,0.55)] cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#2563EB] focus-visible:ring-offset-2"
                  >
                    <Play className="w-5 h-5 fill-current shrink-0" />
                    <span>Bepul 5 ta sinov testini yechib ko‘rish</span>
                  </button>

                  {onOpenLogin && (
                    <button
                      type="button"
                      onClick={onOpenLogin}
                      className="btn-secondary-soft inline-flex items-center justify-center gap-2 px-5 py-3.5 text-sm sm:text-[15px] font-bold rounded-2xl cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0088CC]"
                    >
                      <LogIn className="w-4 h-4 text-[#0088CC] shrink-0" />
                      <span>Kirish</span>
                    </button>
                  )}
                </div>

                <div className="flex flex-wrap items-center gap-x-5 gap-y-2 mt-5 text-xs sm:text-[13px] font-medium text-[#425470]">
                  <span className="inline-flex items-center gap-1.5">
                    <CheckCircle2 className="w-4 h-4 text-[#059669] shrink-0" />
                    Ro‘yxatdan o‘tish shart emas
                  </span>
                  <span className="inline-flex items-center gap-1.5">
                    <CheckCircle2 className="w-4 h-4 text-[#059669] shrink-0" />
                    Tushunarli o‘zbekcha izohlar
                  </span>
                  <PWAInstallButton compact />
                </div>
              </div>

              <div className="lg:col-span-6 hidden sm:block">
                <div className="relative h-[300px] lg:h-full lg:min-h-[340px] rounded-3xl overflow-hidden bg-gradient-to-br from-[#BFDBFE] via-[#DBEAFE] to-[#CCFBF1] border-2 border-white shadow-[0_24px_48px_-20px_rgba(37,99,235,0.32)]">
                  <img
                    src="/assets/images/hero_uzbek_student_photo.webp"
                    alt="Yorug‘ xonada geometriya masalasini yechayotgan 4-sinf o‘quvchisi"
                    width={960}
                    height={717}
                    loading="eager"
                    decoding="async"
                    fetchPriority="high"
                    referrerPolicy="no-referrer"
                    className="w-full h-full object-cover object-[center_25%]"
                  />
                </div>
              </div>
            </div>
          </div>
        </section>
      )}

      {/* Exam Countdown Timer (100% open to everyone) */}
      <ExamCountdownBanner />

      {/* 3 Core Subjects */}
      <section className="max-w-[1280px] mx-auto px-4 sm:px-6 lg:px-8 space-y-6">
        <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-2">
          <div className="space-y-1">
            <p className="text-xs font-semibold tracking-wide text-[#2563EB]">
              Imtihon fanlari
            </p>
            <h2 className="font-display text-2xl sm:text-3xl font-extrabold text-[#0F2140] tracking-[-0.024em] leading-tight">
              3 ta asosiy fan bo‘yicha sinab ko‘ring
            </h2>
          </div>
          <p className="text-xs sm:text-sm text-[#617492]">
            Har bir fandan 5 ta bepul savol darhol ochiladi
          </p>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-3.5 md:gap-6">
          {SUBJECT_CARDS.map((card) => (
            <button
              key={card.id}
              type="button"
              onClick={() =>
                onStartSection({ subject: card.id, section: 'free', questionCount: 5 })
              }
              className={`group card-soft card-vibrant-hover rounded-2xl md:rounded-3xl overflow-hidden text-left flex flex-row md:flex-col items-stretch md:justify-between cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#2563EB] ${card.borderHover}`}
            >
              <div className={`w-1.5 md:w-full md:h-1.5 shrink-0 ${card.topBar}`} aria-hidden="true" />
              <div className={`w-24 sm:w-28 md:w-full md:aspect-[4/3] shrink-0 overflow-hidden ${card.surfaceClass}`}>
                <img
                  src={card.image}
                  alt={card.alt}
                  width={720}
                  height={538}
                  loading="lazy"
                  decoding="async"
                  referrerPolicy="no-referrer"
                  className="w-full h-full object-cover transition-transform duration-300 group-hover:scale-[1.04]"
                />
              </div>
              <div className="p-3.5 sm:p-4 md:p-6 flex flex-col justify-between flex-1 gap-2 md:gap-4 min-w-0">
                <div className="space-y-1.5">
                  <p className="text-[11px] font-semibold text-[#617492] hidden md:block">
                    {card.topics}
                  </p>
                  <h3 className="font-display text-base md:text-xl font-bold text-[#0F2140] leading-snug tracking-[-0.015em]">
                    {card.title}
                  </h3>
                  <p className="text-xs md:text-[14px] text-[#425470] leading-snug md:leading-[1.6] line-clamp-2 md:line-clamp-none">
                    {card.description}
                  </p>
                </div>
                <span className={`inline-flex items-center gap-1.5 text-xs md:text-sm font-bold whitespace-nowrap ${card.accentText}`}>
                  <span>5 ta testni yechish</span>
                  <ArrowRight className="w-3.5 h-3.5 md:w-4 md:h-4 transition-transform duration-150 group-hover:translate-x-1" />
                </span>
              </div>
            </button>
          ))}
        </div>
      </section>

      {/* Benefits for Parents */}
      <section className="max-w-[1280px] mx-auto px-4 sm:px-6 lg:px-8">
        <div className="card-soft rounded-3xl overflow-hidden grid grid-cols-1 lg:grid-cols-12 items-stretch">
          <div className="lg:col-span-6 h-56 lg:h-full lg:min-h-[320px] bg-[#DBEAFE] overflow-hidden">
            <img
              src="/assets/images/parent_child_study.webp"
              alt="Farzandi bilan birga tayyorlanayotgan ona"
              width={800}
              height={447}
              loading="lazy"
              decoding="async"
              referrerPolicy="no-referrer"
              className="w-full h-full object-cover object-center"
            />
          </div>
          <div className="lg:col-span-6 p-6 sm:p-8 lg:p-10 flex flex-col justify-between gap-6">
            <div className="space-y-4">
              <div className="space-y-2">
                <p className="text-xs font-semibold tracking-wide text-[#059669] flex items-center gap-1.5">
                  <ShieldCheck className="w-4 h-4 shrink-0" />
                  <span>Ota-onalar uchun qulayliklar</span>
                </p>
                <h2 className="font-display text-2xl sm:text-[1.85rem] font-extrabold text-[#0F2140] tracking-[-0.025em] leading-[1.18]">
                  Farzandingiz natijasi har doim ko‘z o‘ngingizda
                </h2>
              </div>
              <p className="text-sm sm:text-[15px] text-[#425470] leading-[1.68] max-w-[52ch]">
                Murakkab hisobotlarsiz, tushunarli ko‘rsatkichlar orqali bola qaysi fanda kuchli
                va qaysi mavzuda ko‘proq mashq qilishi kerakligini darhol ko‘rasiz.
              </p>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 sm:gap-4 pt-4 border-t border-[#E6EEF7]">
                <div>
                  <p className="font-display text-sm font-bold text-[#0F2140]">
                    Haftalik hisobot
                  </p>
                  <p className="text-xs text-[#617492] mt-0.5 leading-snug">
                    1 tugma bilan Telegram’da ulashing
                  </p>
                </div>
                <div>
                  <p className="font-display text-sm font-bold text-[#0F2140]">
                    Xatolar tahlili
                  </p>
                  <p className="text-xs text-[#617492] mt-0.5 leading-snug">
                    Qaysi mavzuda ko‘proq mashq kerak
                  </p>
                </div>
                <div>
                  <p className="font-display text-sm font-bold text-[#0F2140]">
                    PDF va imtihon mashqi
                  </p>
                  <p className="text-xs text-[#617492] mt-0.5 leading-snug">
                    Chop etish va javoblar varaqasi
                  </p>
                </div>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-3 pt-4 border-t border-[#E6EEF7]">
              <button
                type="button"
                onClick={startFreeFiveTest}
                className="btn-primary-soft px-5 py-2.5 rounded-xl text-xs sm:text-sm font-bold inline-flex items-center gap-2 whitespace-nowrap cursor-pointer"
              >
                <Play className="w-4 h-4 fill-current shrink-0" />
                <span>Bepul sinab ko‘rish</span>
              </button>
              <button
                type="button"
                onClick={() => onNavigate('parent')}
                className="btn-secondary-soft px-4 py-2.5 rounded-xl text-xs sm:text-sm font-bold inline-flex items-center gap-2 whitespace-nowrap cursor-pointer"
              >
                <BookOpen className="w-4 h-4 shrink-0 text-[#059669]" />
                <span>Tariflar va ota-ona bo‘limi</span>
              </button>
              <button
                type="button"
                onClick={() => onNavigate('ranking')}
                className="btn-secondary-soft px-4 py-2.5 rounded-xl text-xs sm:text-sm font-bold inline-flex items-center gap-2 whitespace-nowrap cursor-pointer"
              >
                <Trophy className="w-4 h-4 shrink-0 text-[#2563EB]" />
                <span>Reyting</span>
              </button>
            </div>
          </div>
        </div>
      </section>

      {/* Open 3-Step Guide & Full Platform Info */}
      <PlatformGuideSection
        onNavigate={onNavigate}
        onLaunchMode={onLaunchMode}
        onOpenWorkspace={onOpenWorkspace}
        isSignedIn={false}
        alwaysOpen
      />
    </div>
  );
}
