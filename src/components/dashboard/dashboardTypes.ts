import { Compass, Rocket, Trophy } from 'lucide-react';
import type { StageNumber } from '../../lib/curriculum.ts';

export interface WeekProgress {
  week: number;
  month: number;
  total: number;
  completed: number;
  isDone: boolean;
  isMock: boolean;
  isFinalMock: boolean;
}

export interface StageProgress {
  completedWeeks: number;
  totalWeeks: number;
  remainingWeeks: number;
  completedQuestions: number;
  totalQuestions: number;
  pct: number;
  nextWeek: number | null;
}

export interface RoadmapProgress {
  byWeek: Record<number, WeekProgress>;
  byStage: Record<StageNumber, StageProgress>;
  totalCompletedQuestions: number;
  remainingQuestions: number;
  totalCompletedWeeks: number;
  firstOpenWeek: number;
  overallPct: number;
}

export const STAGE_STYLES: Record<
  StageNumber,
  {
    tint: string;
    iconSolid: string;
    countText: string;
    actionText: string;
    barBg: string;
    topBar: string;
    monthHover: string;
    borderActive: string;
  }
> = {
  1: {
    tint: 'bg-[#EFF6FF]',
    iconSolid:
      'bg-gradient-to-br from-[#3B82F6] to-[#2563EB] text-white shadow-[0_8px_18px_-8px_rgba(37,99,235,0.6)]',
    countText: 'text-[#1D4ED8]',
    actionText: 'text-[#1D4ED8] hover:text-[#1E40AF]',
    barBg: 'bg-gradient-to-r from-[#2563EB] to-[#38BDF8]',
    topBar: 'bg-gradient-to-r from-[#2563EB] to-[#38BDF8]',
    monthHover: 'hover:bg-[#EFF6FF] hover:border-[#93C5FD]',
    borderActive: 'border-[#2563EB]',
  },
  2: {
    tint: 'bg-[#F0FDFA]',
    iconSolid:
      'bg-gradient-to-br from-[#14B8A6] to-[#0D9488] text-white shadow-[0_8px_18px_-8px_rgba(13,148,136,0.6)]',
    countText: 'text-[#0F766E]',
    actionText: 'text-[#0F766E] hover:text-[#115E59]',
    barBg: 'bg-gradient-to-r from-[#0D9488] to-[#34D399]',
    topBar: 'bg-gradient-to-r from-[#0D9488] to-[#34D399]',
    monthHover: 'hover:bg-[#F0FDFA] hover:border-[#5EEAD4]',
    borderActive: 'border-[#0D9488]',
  },
  3: {
    tint: 'bg-[#FFFBEB]',
    iconSolid:
      'bg-gradient-to-br from-[#FBBF24] to-[#D97706] text-white shadow-[0_8px_18px_-8px_rgba(217,119,6,0.6)]',
    countText: 'text-[#B45309]',
    actionText: 'text-[#B45309] hover:text-[#92400E]',
    barBg: 'bg-gradient-to-r from-[#F59E0B] to-[#EA580C]',
    topBar: 'bg-gradient-to-r from-[#F59E0B] to-[#EA580C]',
    monthHover: 'hover:bg-[#FFFBEB] hover:border-[#FCD34D]',
    borderActive: 'border-[#D97706]',
  },
};

export const STAGE_ICONS: Record<StageNumber, typeof Compass> = {
  1: Compass,
  2: Rocket,
  3: Trophy,
};
