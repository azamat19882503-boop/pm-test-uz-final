import type { AppView, HomeTab } from '../../types.ts';
import { PWAInstallButton } from '../PWAWidgets.tsx';
import { ShareButton } from '../ShareButton.tsx';

interface AppFooterProps {
  inTelegramWebApp: boolean;
  showAdminUi: boolean;
  onSelectHomeTab: (tab: HomeTab) => void;
  onNavigate: (view: AppView) => void;
}

export function AppFooter({
  inTelegramWebApp,
  showAdminUi,
  onSelectHomeTab,
  onNavigate,
}: AppFooterProps) {
  return (
    <footer
      className={`relative bg-white/95 backdrop-blur-sm border-t border-[#D6E4F7] ${
        inTelegramWebApp ? 'pb-0' : 'pb-20 md:pb-0'
      }`}
    >
      <div
        aria-hidden="true"
        className="h-[3px] w-full bg-[linear-gradient(90deg,#2563EB_0%,#0D9488_38%,#F59E0B_72%,#EA580C_100%)]"
      />
      <div className="max-w-[1280px] mx-auto px-6 lg:px-8 py-8 flex flex-col sm:flex-row items-center justify-between gap-4 text-xs text-[#425470]">
        <div className="flex flex-col sm:flex-row items-center gap-2 sm:gap-4">
          <span className="font-display text-base font-extrabold text-gradient-brand">PM-Ustoz</span>
          <span className="hidden sm:inline text-slate-300" aria-hidden="true">·</span>
          <span>Prezident maktablariga tayyorlov platformasi · 3–4-sinf</span>
        </div>
        <div className="flex flex-wrap items-center justify-center gap-x-5 gap-y-2.5 font-medium">
          <button
            type="button"
            onClick={() => onSelectHomeTab('home')}
            className="hover:text-[#2563EB] transition-colors cursor-pointer whitespace-nowrap"
          >
            Bosh sahifa
          </button>
          <button
            type="button"
            onClick={() => onSelectHomeTab('student')}
            className="hover:text-[#2563EB] transition-colors cursor-pointer whitespace-nowrap"
          >
            O‘quvchi sahifasi
          </button>
          <button
            type="button"
            onClick={() => onSelectHomeTab('parent')}
            className="hover:text-[#2563EB] transition-colors cursor-pointer whitespace-nowrap"
          >
            Ota-ona sahifasi
          </button>
          <button
            type="button"
            onClick={() => onSelectHomeTab('guide')}
            className="hover:text-[#2563EB] transition-colors cursor-pointer whitespace-nowrap"
          >
            Yo‘riqnoma
          </button>
          {showAdminUi && (
            <button
              type="button"
              onClick={() => onNavigate('admin')}
              className="hover:text-[#2563EB] transition-colors cursor-pointer whitespace-nowrap"
            >
              Ustoz paneli
            </button>
          )}
          <ShareButton
            compact
            variant="gold"
            label="Ulashish"
            text="Men PM-Ustoz platformasida Prezident maktabi imtihoniga tayyorlanyapman! Sen ham kirib ko‘r:"
          />
          <PWAInstallButton compact />
        </div>
      </div>
    </footer>
  );
}
