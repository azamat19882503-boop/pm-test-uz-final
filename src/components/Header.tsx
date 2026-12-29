import { useRef, useState } from 'react';
import { BookOpen, GraduationCap, HeartHandshake, Home, LogIn, LogOut, Menu, Send, ShieldCheck, X } from 'lucide-react';
import type { AppView, HomeTab, UserProfile } from '../types.ts';
import { ThemeToggle } from './ThemeToggle.tsx';
import { ZoomControl } from './ZoomControl.tsx';

interface HeaderProps {
  activeView: AppView;
  activeTab: HomeTab;
  onSelectTab: (tab: HomeTab) => void;
  onNavigate: (view: AppView) => void;
  userProfile: UserProfile | null;
  authLoading: boolean;
  onSignIn: () => void;
  onSignOut: () => void;
  onOpenLogin?: () => void;
  isTelegramUser?: boolean;
  showAdmin?: boolean;
  onLogoSecretClick?: () => void;
}

const TAB_ITEMS: {
  id: HomeTab;
  label: string;
  icon: typeof Home;
  childViews: AppView[];
  activePill: string;
}[] = [
  {
    id: 'home',
    label: 'Bosh sahifa',
    icon: Home,
    childViews: [],
    activePill: 'bg-gradient-to-r from-[#2563EB] via-[#0284C7] to-[#0D9488] text-white shadow-[0_6px_16px_-6px_rgba(37,99,235,0.65)]',
  },
  {
    id: 'student',
    label: 'O‘quvchi sahifasi',
    icon: GraduationCap,
    childViews: ['skilltree', 'session', 'trainers', 'arena', 'ranking'],
    activePill: 'bg-gradient-to-r from-[#1E40AF] via-[#2563EB] to-[#4F46E5] text-white shadow-[0_6px_16px_-6px_rgba(37,99,235,0.65)]',
  },
  {
    id: 'parent',
    label: 'Ota-ona sahifasi',
    icon: HeartHandshake,
    childViews: ['analytics', 'parent'],
    activePill: 'bg-gradient-to-r from-[#059669] via-[#0D9488] to-[#0284C7] text-white shadow-[0_6px_16px_-6px_rgba(13,148,136,0.65)]',
  },
  {
    id: 'guide',
    label: 'Yo‘riqnoma',
    icon: BookOpen,
    childViews: [],
    activePill: 'bg-gradient-to-r from-[#D97706] via-[#EA580C] to-[#F59E0B] text-white shadow-[0_6px_16px_-6px_rgba(234,88,12,0.65)]',
  },
];

export function Header({
  activeView,
  activeTab,
  onSelectTab,
  onNavigate,
  userProfile,
  authLoading,
  onSignIn,
  onSignOut,
  onOpenLogin,
  isTelegramUser = false,
  showAdmin = false,
  onLogoSecretClick,
}: HeaderProps) {
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const logoClicksRef = useRef<number[]>([]);

  const handleSelectTab = (tab: HomeTab) => {
    onSelectTab(tab);
    setMobileMenuOpen(false);
  };

  const handleLogoClick = () => {
    const now = Date.now();
    const recent = logoClicksRef.current.filter((t) => now - t < 2500);
    recent.push(now);
    logoClicksRef.current = recent;
    if (recent.length >= 5) {
      logoClicksRef.current = [];
      onLogoSecretClick?.();
      return;
    }
    handleSelectTab('home');
  };

  const isTabActive = (item: (typeof TAB_ITEMS)[number]) => {
    if (activeView === 'home') return activeTab === item.id;
    return item.childViews.includes(activeView);
  };

  return (
    <header className="sticky top-0 z-40 bg-white/90 backdrop-blur-md border-b border-[#D6E4F7] shadow-[0_6px_20px_-14px_rgba(37,99,235,0.22)]">
      <div
        aria-hidden="true"
        className="h-[3px] w-full bg-[linear-gradient(90deg,#2563EB_0%,#0D9488_38%,#F59E0B_72%,#EA580C_100%)]"
      />
      <div className="max-w-[1280px] mx-auto px-4 md:px-5 lg:px-6 h-16 flex items-center justify-between gap-2 lg:gap-4">
        {/* Zone 1: Single clean wordmark (5 rapid clicks trigger admin PIN dialog) */}
        <button
          type="button"
          onClick={handleLogoClick}
          className="font-display text-xl font-extrabold tracking-tight text-gradient-brand hover:opacity-85 transition-opacity whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#2563EB] rounded-md"
        >
          PM-Ustoz
        </button>

        {/* Zone 2: Clean 3-section navigation (+ optional Admin button) */}
        <nav className="hidden md:flex items-center gap-1 lg:gap-2 min-w-0" aria-label="Asosiy menyu">
          {TAB_ITEMS.map((item) => {
            const Icon = item.icon;
            const isActive = isTabActive(item);
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => handleSelectTab(item.id)}
                aria-current={isActive ? 'page' : undefined}
                className={`h-10 px-2.5 lg:px-3.5 rounded-xl text-[12.5px] lg:text-[13.5px] font-bold inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 transition-all cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#2563EB] ${
                  isActive
                    ? item.activePill
                    : 'text-[#425470] hover:bg-[#EFF6FF] hover:text-[#0F2140]'
                }`}
              >
                <Icon className="w-4 h-4 shrink-0" />
                <span>{item.label}</span>
              </button>
            );
          })}

          {showAdmin && (
            <button
              type="button"
              onClick={() => {
                onNavigate('admin');
                setMobileMenuOpen(false);
              }}
              className={`ml-0.5 inline-flex items-center gap-1.5 h-10 px-3 lg:px-3.5 text-xs lg:text-[13px] font-bold rounded-xl transition-all whitespace-nowrap shrink-0 cursor-pointer shadow-[0_6px_16px_-6px_rgba(76,29,149,0.7)] ${
                activeView === 'admin'
                  ? 'bg-gradient-to-r from-[#0F172A] via-[#312E81] to-[#581C87] text-white ring-2 ring-[#A78BFA]'
                  : 'bg-gradient-to-r from-[#1E3A8A] via-[#4338CA] to-[#7C3AED] text-white hover:brightness-110'
              }`}
            >
              <ShieldCheck className="w-3.5 h-3.5 shrink-0" />
              <span>Ustoz paneli</span>
            </button>
          )}
        </nav>

        {/* Zone 3: Zoom (-/+), Theme toggle + Primary auth action */}
        <div className="flex items-center gap-1.5 lg:gap-2 shrink-0">
          <ZoomControl />
          <ThemeToggle />

          {authLoading ? (
            <div className="h-10 w-24 bg-[#E6F0FD] rounded-xl animate-pulse" />
          ) : userProfile ? (
            <button
              type="button"
              onClick={onSignOut}
              title={`${userProfile.displayName} — Chiqish`}
              className="flex items-center gap-2 px-3.5 lg:px-4 py-2 text-sm font-semibold text-[#0F2140] bg-gradient-to-b from-[#EFF6FF] to-[#E0F2FE] border border-[#BFDBFE] hover:border-[#3B82F6] rounded-xl transition-colors whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#2563EB]"
            >
              {isTelegramUser && <Send className="w-3.5 h-3.5 shrink-0 text-[#0088CC]" />}
              <span className="max-w-[96px] truncate">{userProfile.displayName.split(' ')[0]}</span>
              <LogOut className="w-3.5 h-3.5 shrink-0 text-[#2563EB]" />
            </button>
          ) : (
            <button
              type="button"
              onClick={onOpenLogin || onSignIn}
              className="flex items-center gap-1.5 h-10 px-3.5 lg:px-4 text-xs lg:text-sm font-bold text-white bg-[#0088CC] hover:bg-[#0077B3] rounded-xl transition-colors whitespace-nowrap shrink-0 cursor-pointer shadow-[0_6px_16px_-6px_rgba(0,136,204,0.65)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0088CC]"
            >
              <LogIn className="w-4 h-4 shrink-0" />
              <span>Kirish</span>
            </button>
          )}

          <button
            type="button"
            onClick={() => setMobileMenuOpen((prev) => !prev)}
            className="md:hidden p-2.5 text-[#0F2140] hover:bg-[#EFF6FF] rounded-xl transition-colors cursor-pointer"
            aria-label="Menyuni ochish"
          >
            {mobileMenuOpen ? <X className="w-5 h-5" /> : <Menu className="w-5 h-5" />}
          </button>
        </div>
      </div>

      {/* Mobile navigation drawer */}
      {mobileMenuOpen && (
        <nav
          className="md:hidden bg-white border-b border-[#D6E4F7] px-5 py-4 flex flex-col gap-1.5 shadow-lg"
          aria-label="Mobil menyu"
        >
          {TAB_ITEMS.map((item) => {
            const Icon = item.icon;
            const isActive = isTabActive(item);
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => handleSelectTab(item.id)}
                className={`text-left px-4 py-3 text-sm font-bold rounded-xl transition-colors cursor-pointer inline-flex items-center gap-2.5 ${
                  isActive
                    ? item.activePill
                    : 'text-[#0F2140] hover:bg-[#F5F9FF]'
                }`}
              >
                <Icon className="w-4 h-4 shrink-0" />
                <span>{item.label}</span>
              </button>
            );
          })}

          {showAdmin && (
            <button
              type="button"
              onClick={() => {
                onNavigate('admin');
                setMobileMenuOpen(false);
              }}
              className={`mt-1 text-left px-4 py-3 text-sm font-bold rounded-xl transition-all cursor-pointer inline-flex items-center gap-2 text-white shadow-sm ${
                activeView === 'admin'
                  ? 'bg-gradient-to-r from-[#0F172A] via-[#312E81] to-[#581C87] ring-2 ring-[#A78BFA]'
                  : 'bg-gradient-to-r from-[#1E3A8A] via-[#4338CA] to-[#7C3AED]'
              }`}
            >
              <ShieldCheck className="w-4 h-4" />
              <span>Ustoz paneli</span>
            </button>
          )}
        </nav>
      )}
    </header>
  );
}
