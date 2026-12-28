import {
  BarChart3,
  BookOpen,
  Calculator,
  ClipboardCheck,
  Map as MapIcon,
  Users,
  Zap,
} from 'lucide-react';
import type { AppView } from '../../types.ts';
import type { SessionLaunchConfig } from '../DailySessionView.tsx';

interface SessionHubTabsProps {
  activeView: AppView;
  sessionSubMode: 'practice' | 'exam';
  onLaunchPractice: (config: SessionLaunchConfig) => void;
  onSelectExam: () => void;
  onSelectTrainers: () => void;
}

export function SessionHubTabs({
  activeView,
  sessionSubMode,
  onLaunchPractice,
  onSelectExam,
  onSelectTrainers,
}: SessionHubTabsProps) {
  return (
    <div className="no-print max-w-[1280px] mx-auto px-4 sm:px-6 lg:px-8 pt-5 sm:pt-6">
      <div
        role="tablist"
        aria-label="Mashq va Imtihon bo‘limlari"
        className="inline-flex flex-wrap gap-1.5 p-1.5 rounded-2xl bg-white border-[1.5px] border-[#D6E4F7] shadow-[0_6px_20px_-14px_rgba(37,99,235,0.28)]"
      >
        <button
          type="button"
          role="tab"
          aria-selected={activeView === 'session' && sessionSubMode === 'practice'}
          onClick={() => onLaunchPractice({ mode: 'adaptive', openSetup: true })}
          className={`h-10 px-4 rounded-xl text-xs sm:text-sm font-bold inline-flex items-center gap-2 transition-all cursor-pointer whitespace-nowrap ${
            activeView === 'session' && sessionSubMode === 'practice'
              ? 'bg-gradient-to-r from-[#2563EB] via-[#0284C7] to-[#0D9488] text-white shadow-sm'
              : 'text-[#425470] hover:bg-[#EFF6FF] hover:text-[#0F2140]'
          }`}
        >
          <Zap className="w-4 h-4 shrink-0" />
          <span>Kunlik mashq</span>
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={activeView === 'session' && sessionSubMode === 'exam'}
          onClick={onSelectExam}
          className={`h-10 px-4 rounded-xl text-xs sm:text-sm font-bold inline-flex items-center gap-2 transition-all cursor-pointer whitespace-nowrap ${
            activeView === 'session' && sessionSubMode === 'exam'
              ? 'bg-gradient-to-r from-[#1E3A8A] via-[#2563EB] to-[#0284C7] text-white shadow-sm'
              : 'text-[#425470] hover:bg-[#EFF6FF] hover:text-[#0F2140]'
          }`}
        >
          <ClipboardCheck className="w-4 h-4 shrink-0" />
          <span>Sinov imtihoni</span>
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={activeView === 'trainers'}
          onClick={onSelectTrainers}
          className={`h-10 px-4 rounded-xl text-xs sm:text-sm font-bold inline-flex items-center gap-2 transition-all cursor-pointer whitespace-nowrap ${
            activeView === 'trainers'
              ? 'bg-gradient-to-r from-[#0D9488] to-[#059669] text-white shadow-sm'
              : 'text-[#425470] hover:bg-[#F0FDFA] hover:text-[#0F2140]'
          }`}
        >
          <Calculator className="w-4 h-4 shrink-0" />
          <span>Aqlli mashqlar</span>
        </button>
      </div>
    </div>
  );
}

interface AnalyticsParentHubTabsProps {
  activeView: AppView;
  onNavigate: (view: AppView) => void;
}

export function AnalyticsParentHubTabs({ activeView, onNavigate }: AnalyticsParentHubTabsProps) {
  return (
    <div className="no-print max-w-[1280px] mx-auto px-4 sm:px-6 lg:px-8 pt-5 sm:pt-6">
      <div
        role="tablist"
        aria-label="Natija va Ota-ona bo‘limlari"
        className="inline-flex flex-wrap gap-1.5 p-1.5 rounded-2xl bg-white border-[1.5px] border-[#D6E4F7] shadow-[0_6px_20px_-14px_rgba(37,99,235,0.28)]"
      >
        <button
          type="button"
          role="tab"
          aria-selected={activeView === 'analytics'}
          onClick={() => onNavigate('analytics')}
          className={`h-10 px-4 rounded-xl text-xs sm:text-sm font-bold inline-flex items-center gap-2 transition-all cursor-pointer whitespace-nowrap ${
            activeView === 'analytics'
              ? 'bg-gradient-to-r from-[#2563EB] via-[#0284C7] to-[#0D9488] text-white shadow-sm'
              : 'text-[#425470] hover:bg-[#EFF6FF] hover:text-[#0F2140]'
          }`}
        >
          <BarChart3 className="w-4 h-4 shrink-0" />
          <span>Natijalarim</span>
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={activeView === 'parent'}
          onClick={() => onNavigate('parent')}
          className={`h-10 px-4 rounded-xl text-xs sm:text-sm font-bold inline-flex items-center gap-2 transition-all cursor-pointer whitespace-nowrap ${
            activeView === 'parent'
              ? 'bg-gradient-to-r from-[#0D9488] to-[#059669] text-white shadow-sm'
              : 'text-[#425470] hover:bg-[#EFF6FF] hover:text-[#0F2140]'
          }`}
        >
          <Users className="w-4 h-4 shrink-0" />
          <span>Ota-ona va PDF</span>
        </button>
      </div>
    </div>
  );
}

interface SkillTreeSubTabsProps {
  skilltreeSubMode: 'map' | 'handbook';
  onChangeMode: (mode: 'map' | 'handbook') => void;
}

export function SkillTreeSubTabs({ skilltreeSubMode, onChangeMode }: SkillTreeSubTabsProps) {
  return (
    <div className="no-print max-w-[1280px] mx-auto px-4 sm:px-6 lg:px-8 pt-5 sm:pt-6">
      <div
        role="tablist"
        aria-label="Mavzular bo‘limlari"
        className="inline-flex flex-wrap gap-1.5 p-1.5 rounded-2xl bg-white border-[1.5px] border-[#D6E4F7] shadow-[0_6px_20px_-14px_rgba(37,99,235,0.28)]"
      >
        <button
          type="button"
          role="tab"
          aria-selected={skilltreeSubMode === 'map'}
          onClick={() => onChangeMode('map')}
          className={`h-10 px-4 rounded-xl text-xs sm:text-sm font-bold inline-flex items-center gap-2 transition-all cursor-pointer whitespace-nowrap ${
            skilltreeSubMode === 'map'
              ? 'bg-gradient-to-r from-[#2563EB] via-[#0284C7] to-[#0D9488] text-white shadow-sm'
              : 'text-[#425470] hover:bg-[#EFF6FF] hover:text-[#0F2140]'
          }`}
        >
          <MapIcon className="w-4 h-4 shrink-0" />
          <span>Bilimlar xaritasi</span>
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={skilltreeSubMode === 'handbook'}
          onClick={() => onChangeMode('handbook')}
          className={`h-10 px-4 rounded-xl text-xs sm:text-sm font-bold inline-flex items-center gap-2 transition-all cursor-pointer whitespace-nowrap ${
            skilltreeSubMode === 'handbook'
              ? 'bg-gradient-to-r from-[#0A1938] to-[#1E3A8A] text-white shadow-sm'
              : 'text-[#425470] hover:bg-[#EFF6FF] hover:text-[#0F2140]'
          }`}
        >
          <BookOpen className="w-4 h-4 shrink-0" />
          <span>Tezkor Elektron Qo‘llanma</span>
        </button>
      </div>
    </div>
  );
}
