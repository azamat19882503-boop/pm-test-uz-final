import { RotateCcw, Trophy } from 'lucide-react';
import { formatTimer } from '../../lib/examUtils.ts';
import type { ExamSectionDef } from './examConfig.ts';

interface ExamResultBannerProps {
  totalCorrect: number;
  totalSlots: number;
  percent: number;
  sectionScores: Record<'A' | 'B' | 'C', number>;
  sections: ExamSectionDef[];
  elapsedSeconds: number;
  onRestart: () => void;
}

export function ExamResultBanner({
  totalCorrect,
  totalSlots,
  percent,
  sectionScores,
  sections,
  elapsedSeconds,
  onRestart,
}: ExamResultBannerProps) {
  return (
    <div className="rounded-xl border border-[#BFDBFE] bg-gradient-to-r from-[#EFF6FF] to-[#ECFDF5] p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
      <div>
        <div className="inline-flex items-center gap-1.5 text-xs font-bold text-[#1D4ED8] mb-1">
          <Trophy className="w-4 h-4 text-[#D97706]" />
          <span>Imtihon natijasi</span>
        </div>
        <div className="text-xl sm:text-2xl font-extrabold text-[#0F2140] tabular-nums">
          {totalCorrect} / {totalSlots} to‘g‘ri{' '}
          <span className="text-[#15803D]">({percent}%)</span>
        </div>
        <div className="mt-1.5 flex flex-wrap gap-2 text-xs font-semibold text-[#334155]">
          {sections.map((s) => (
            <span key={s.id} className={`px-2 py-0.5 rounded bg-white border ${s.badgeClass}`}>
              {s.tierLabel}: {sectionScores[s.id]}/{s.endIndex - s.startIndex}
            </span>
          ))}
          <span className="px-2 py-0.5 rounded bg-white border border-[#E2E8F0] text-[#475569]">
            Sarflangan vaqt: {formatTimer(elapsedSeconds)}
          </span>
        </div>
      </div>
      <button
        type="button"
        onClick={onRestart}
        className="h-10 px-4 rounded-xl bg-[#1D4ED8] hover:bg-[#1E40AF] text-white text-xs sm:text-sm font-bold inline-flex items-center justify-center gap-1.5 cursor-pointer shrink-0"
      >
        <RotateCcw className="w-4 h-4" />
        <span>Yangidan Boshlash</span>
      </button>
    </div>
  );
}
