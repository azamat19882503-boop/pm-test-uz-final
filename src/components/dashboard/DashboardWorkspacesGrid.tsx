import {
  ArrowRight,
  BookOpen,
  Calculator,
  CalendarDays,
  ClipboardCheck,
  FileCheck2,
  Map as MapIcon,
  RotateCcw,
  Swords,
} from 'lucide-react';
import { PREMIUM_FEATURES, type PremiumFeatureInfo } from '../../lib/accessControl.ts';
import type { PresetFilter } from '../../lib/curriculum.ts';
import type { AppView, SessionMode } from '../../types.ts';
import { SUBJECT_CARDS } from '../homeData.ts';
import { PremiumBadge } from '../PremiumBadge.tsx';

interface DashboardWorkspacesGridProps {
  dueErrorsCount: number;
  isSubscriptionActive: boolean;
  onNavigate: (view: AppView) => void;
  onLaunchMode?: (mode: SessionMode) => void;
  onOpenWorkspace?: (target: 'weekly' | 'full_exam' | 'handbook' | 'map' | 'exams') => void;
  onOpenSubModal: (info: PremiumFeatureInfo) => void;
}

export function DashboardWorkspacesGrid({
  dueErrorsCount,
  isSubscriptionActive,
  onNavigate,
  onLaunchMode,
  onOpenWorkspace,
  onOpenSubModal,
}: DashboardWorkspacesGridProps) {
  const workspaceCards = [
    {
      title: 'Bilimlar xaritasi',
      desc: 'Mavzular, darajalar va bo‘limlar bo‘yicha mashq',
      icon: MapIcon,
      iconBg:
        'bg-gradient-to-br from-[#0284C7] to-[#2563EB] text-white shadow-[0_8px_18px_-8px_rgba(2,132,199,0.65)]',
      cardTint: 'bg-gradient-to-br from-white to-[#F0F9FF] hover:border-[#38BDF8]',
      titleHover: 'group-hover:text-[#0284C7]',
      onClick: () => (onOpenWorkspace ? onOpenWorkspace('map') : onNavigate('skilltree')),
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
      onClick: () => (onOpenWorkspace ? onOpenWorkspace('weekly') : onNavigate('session')),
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
      onClick: () => (onOpenWorkspace ? onOpenWorkspace('full_exam') : onNavigate('session')),
    },
    {
      title: 'Elektron qo‘llanma',
      desc: 'Oltin formulalar, qoidalar va fleshkartalar',
      icon: BookOpen,
      iconBg:
        'bg-gradient-to-br from-[#0A1938] to-[#1E3A8A] text-white shadow-[0_8px_18px_-8px_rgba(15,23,42,0.65)]',
      cardTint: 'bg-gradient-to-br from-white to-[#F8FAFC] hover:border-[#64748B]',
      titleHover: 'group-hover:text-[#0F2140]',
      onClick: () => (onOpenWorkspace ? onOpenWorkspace('handbook') : onNavigate('skilltree')),
    },
    {
      title: `Bugungi xatolar (${dueErrorsCount})`,
      desc: 'Xato savollarni qayta ishlab mustahkamlash',
      icon: RotateCcw,
      iconBg:
        'bg-gradient-to-br from-[#FB923C] to-[#EA580C] text-white shadow-[0_8px_18px_-8px_rgba(234,88,12,0.65)]',
      cardTint: 'bg-gradient-to-br from-white to-[#FFF7ED] hover:border-[#FB923C]',
      titleHover: 'group-hover:text-[#C2410C]',
      onClick: () => (onLaunchMode ? onLaunchMode('error_bank') : onNavigate('analytics')),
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
  ];

  return (
    <div className="space-y-3">
      <h2 className="font-display text-lg sm:text-xl font-bold text-[#0F2140]">
        Asosiy bo‘limlar
      </h2>

      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5 sm:gap-4">
        {workspaceCards.map((card) => {
          const Icon = card.icon;
          const isLockedCard = !isSubscriptionActive && Boolean(card.premiumFeature);
          return (
            <button
              key={card.title}
              type="button"
              onClick={() => {
                if (isLockedCard && card.premiumFeature) {
                  onOpenSubModal(card.premiumFeature);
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
  );
}

interface QuickSubjectStripProps {
  onStartSection: (preset: PresetFilter) => void;
}

export function QuickSubjectStrip({ onStartSection }: QuickSubjectStripProps) {
  return (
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
              <span
                className={`inline-flex items-center gap-1 text-xs font-bold whitespace-nowrap shrink-0 ${card.accentText}`}
              >
                <span>5 ta</span>
                <ArrowRight className="w-3.5 h-3.5 transition-transform duration-150 group-hover:translate-x-0.5" />
              </span>
            </div>
          </button>
        ))}
      </div>
    </section>
  );
}
