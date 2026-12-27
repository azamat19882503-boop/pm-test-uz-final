import { BookOpen, GraduationCap, HeartHandshake, Home, ShieldCheck } from 'lucide-react';
import type { AppView, HomeTab } from '../types.ts';
import { isTelegramWebApp } from '../lib/telegramWebApp.ts';

interface MobileBottomNavProps {
  activeView: AppView;
  activeTab: HomeTab;
  onSelectTab: (tab: HomeTab) => void;
  onNavigate: (view: AppView) => void;
  showAdmin?: boolean;
}

const TAB_ITEMS: {
  id: HomeTab;
  label: string;
  childViews: AppView[];
  icon: typeof Home;
  activeIconBg: string;
  activeText: string;
}[] = [
  {
    id: 'home',
    label: 'Bosh sahifa',
    childViews: [],
    icon: Home,
    activeIconBg: 'bg-[#EFF6FF] text-[#1D4ED8]',
    activeText: 'text-[#1D4ED8]',
  },
  {
    id: 'student',
    label: 'O‘quvchi',
    childViews: ['skilltree', 'session', 'trainers', 'arena', 'ranking'],
    icon: GraduationCap,
    activeIconBg: 'bg-[#EEF2FF] text-[#3730A3]',
    activeText: 'text-[#1D4ED8]',
  },
  {
    id: 'parent',
    label: 'Ota-ona',
    childViews: ['analytics', 'parent'],
    icon: HeartHandshake,
    activeIconBg: 'bg-[#F0FDFA] text-[#0F766E]',
    activeText: 'text-[#0F766E]',
  },
  {
    id: 'guide',
    label: 'Yo‘riqnoma',
    childViews: [],
    icon: BookOpen,
    activeIconBg: 'bg-[#FFF7ED] text-[#C2410C]',
    activeText: 'text-[#C2410C]',
  },
];

export function MobileBottomNav({
  activeView,
  activeTab,
  onSelectTab,
  onNavigate,
  showAdmin = false,
}: MobileBottomNavProps) {
  if (isTelegramWebApp()) return null;

  const isTabActive = (item: (typeof TAB_ITEMS)[number]) => {
    if (activeView === 'home') return activeTab === item.id;
    return item.childViews.includes(activeView);
  };

  return (
    <nav
      aria-label="Mobil pastki menyu"
      className="no-print mobile-bottom-nav md:hidden fixed inset-x-0 bottom-0 z-40 bg-white/95 backdrop-blur-md border-t border-[#D6E4F7] shadow-[0_-8px_28px_-14px_rgba(15,33,64,0.22)] pb-[env(safe-area-inset-bottom)]"
    >
      {showAdmin && (
        <div className="px-3 pt-2 pb-1 flex justify-end">
          <button
            type="button"
            onClick={() => onNavigate('admin')}
            className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-lg text-[11px] font-bold text-white shadow-sm cursor-pointer ${
              activeView === 'admin'
                ? 'bg-gradient-to-r from-[#0F172A] via-[#312E81] to-[#581C87] ring-1 ring-[#A78BFA]'
                : 'bg-gradient-to-r from-[#1E3A8A] via-[#4338CA] to-[#7C3AED]'
            }`}
          >
            <ShieldCheck className="w-3.5 h-3.5" />
            <span>Ustoz paneli</span>
          </button>
        </div>
      )}
      <div className="grid grid-cols-4 items-center px-1.5 py-2 gap-0.5">
        {TAB_ITEMS.map((item) => {
          const Icon = item.icon;
          const isActive = isTabActive(item);

          return (
            <button
              key={item.id}
              type="button"
              onClick={() => onSelectTab(item.id)}
              aria-current={isActive ? 'page' : undefined}
              aria-label={item.label}
              className="flex flex-col items-center justify-center py-1 gap-1 cursor-pointer focus-visible:outline-none"
            >
              <span
                className={`w-11 h-7 rounded-xl flex items-center justify-center transition-colors ${
                  isActive ? item.activeIconBg : 'text-[#617492]'
                }`}
              >
                <Icon className="w-[18px] h-[18px]" />
              </span>
              <span
                className={`text-[11px] leading-tight text-center ${
                  isActive ? `${item.activeText} font-bold` : 'text-[#617492] font-semibold'
                }`}
              >
                {item.label}
              </span>
            </button>
          );
        })}
      </div>
    </nav>
  );
}
