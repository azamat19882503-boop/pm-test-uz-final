import {
  AlertTriangle,
  ArrowLeft,
  ArrowRight,
  Clock,
  Eye,
  EyeOff,
  Minimize2,
  Monitor,
  PenTool,
} from 'lucide-react';
import { IRT_META } from '../../lib/skillTree.ts';
import type { IrtLevel, Question } from '../../types.ts';

interface SessionProgressHeaderProps {
  currentQuestion: Question;
  currentIdx: number;
  totalQuestions: number;
  currentIrtLevel: IrtLevel;
  questionElapsedSec: number;
  isProjector: boolean;
  projectorReveal: boolean;
  submitted: boolean;
  showScratchpad: boolean;
  onProjectorPrev: () => void;
  onProjectorNext: () => void;
  onToggleProjectorReveal: () => void;
  onToggleProjector: (active: boolean) => void;
  onToggleScratchpad: () => void;
  onReportQuestion: () => void;
}

export function SessionProgressHeader({
  currentQuestion,
  currentIdx,
  totalQuestions,
  currentIrtLevel,
  questionElapsedSec,
  isProjector,
  projectorReveal,
  submitted,
  showScratchpad,
  onProjectorPrev,
  onProjectorNext,
  onToggleProjectorReveal,
  onToggleProjector,
  onToggleScratchpad,
  onReportQuestion,
}: SessionProgressHeaderProps) {
  const progressPct = Math.max(4, ((currentIdx + (submitted ? 1 : 0)) / totalQuestions) * 100);

  return (
    <>
      {isProjector ? (
        <div className="rounded-2xl bg-white border border-[#D6E4F7] shadow-sm px-4 sm:px-6 py-3.5 flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-3">
            <span className="inline-flex items-center gap-2 text-sm font-bold text-[#1D4ED8]">
              <Monitor className="w-4 h-4" />
              Sinf doskasi rejimi
            </span>
            <span className="text-slate-300">·</span>
            <span className="font-mono text-base font-extrabold text-[#10203A] tabular-nums">
              Savol {currentIdx + 1} / {totalQuestions}
            </span>
            <span className="text-slate-300 hidden sm:inline">·</span>
            <span className="text-sm font-semibold text-slate-600 hidden sm:inline">
              {currentQuestion.topic}
            </span>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              disabled={currentIdx <= 0}
              onClick={onProjectorPrev}
              className="h-10 px-3.5 rounded-xl border border-[#DDE6F2] bg-white hover:bg-slate-50 text-sm font-bold text-[#10203A] inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-40"
            >
              <ArrowLeft className="w-4 h-4" />
              Oldingi
            </button>

            <button
              type="button"
              onClick={onToggleProjectorReveal}
              className={`h-10 px-4 rounded-xl text-sm font-bold inline-flex items-center gap-2 cursor-pointer transition-colors ${
                projectorReveal || submitted
                  ? 'bg-emerald-600 hover:bg-emerald-700 text-white'
                  : 'bg-amber-500 hover:bg-amber-600 text-white'
              }`}
            >
              {projectorReveal || submitted ? (
                <>
                  <EyeOff className="w-4 h-4" />
                  Javobni yashirish
                </>
              ) : (
                <>
                  <Eye className="w-4 h-4" />
                  Javobni ko‘rsatish
                </>
              )}
            </button>

            <button
              type="button"
              disabled={!submitted && currentIdx >= totalQuestions - 1}
              onClick={onProjectorNext}
              className="h-10 px-4 rounded-xl bg-[#2563EB] hover:bg-[#1D4ED8] text-white text-sm font-bold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-40"
            >
              {currentIdx < totalQuestions - 1 ? 'Keyingi' : 'Natija'}
              <ArrowRight className="w-4 h-4" />
            </button>

            <button
              type="button"
              onClick={onToggleScratchpad}
              className={`h-10 px-3.5 rounded-xl border text-sm font-semibold inline-flex items-center gap-1.5 cursor-pointer ${
                showScratchpad
                  ? 'bg-[#EFF6FF] border-[#2563EB] text-[#1D4ED8]'
                  : 'bg-white border-[#DDE6F2] text-slate-700 hover:bg-slate-50'
              }`}
            >
              <PenTool className="w-4 h-4" />
              Qoralama
            </button>

            <button
              type="button"
              onClick={() => onToggleProjector(false)}
              className="h-10 px-3.5 rounded-xl border border-slate-300 bg-slate-100 hover:bg-slate-200 text-sm font-bold text-[#10203A] inline-flex items-center gap-1.5 cursor-pointer"
            >
              <Minimize2 className="w-4 h-4" />
              Chiqish
            </button>
          </div>
        </div>
      ) : (
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <span className="font-mono text-sm font-bold text-[#10203A] tabular-nums">
              {currentIdx + 1} / {totalQuestions}
            </span>
            <span className="text-slate-300">·</span>
            <span className="text-xs font-semibold text-[#2563EB]">
              {IRT_META[currentIrtLevel].label}
            </span>
            {currentQuestion.isDynamic && (
              <>
                <span className="text-slate-300">·</span>
                <span className="text-xs font-semibold text-[#0D9488]">Cheksiz mashq</span>
              </>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <div
              className={`h-8 px-2.5 rounded-lg border text-xs font-mono font-semibold tabular-nums inline-flex items-center gap-1.5 ${
                questionElapsedSec > IRT_META[currentIrtLevel].targetSeconds * 1.4
                  ? 'bg-amber-50 border-amber-200 text-amber-800'
                  : 'bg-white border-[#DDE6F2] text-slate-700'
              }`}
            >
              <Clock className="w-3.5 h-3.5" />
              {questionElapsedSec}s
            </div>

            <button
              type="button"
              onClick={() => onToggleProjector(true)}
              className="hidden sm:inline-flex h-8 px-3 rounded-lg border border-[#BFDBFE] bg-[#EFF6FF] hover:bg-[#DBEAFE] text-[#1D4ED8] text-xs font-semibold items-center gap-1.5 cursor-pointer"
              title="Darsda katta ekranda/proyektorda ko‘rsatish"
            >
              <Monitor className="w-3.5 h-3.5" />
              <span>Sinf doskasi (Proyektor)</span>
            </button>

            <button
              type="button"
              onClick={onToggleScratchpad}
              className={`h-8 px-3 rounded-lg border text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer ${
                showScratchpad
                  ? 'bg-[#EFF6FF] border-[#2563EB] text-[#1D4ED8]'
                  : 'bg-white border-[#DDE6F2] text-slate-700 hover:bg-slate-50'
              }`}
            >
              <PenTool className="w-3.5 h-3.5" />
              Qoralama
            </button>

            <button
              type="button"
              onClick={onReportQuestion}
              className="h-8 px-3 rounded-lg border border-[#DDE6F2] bg-white text-slate-600 hover:bg-amber-50 hover:text-amber-800 text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
            >
              <AlertTriangle className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">Savolda xatolik bor</span>
            </button>
          </div>
        </div>
      )}

      {/* Progress Bar */}
      <div className="h-2.5 rounded-full bg-[#DCE8F8] overflow-hidden">
        <div
          className="h-full rounded-full bg-gradient-to-r from-[#2563EB] via-[#0D9488] to-[#10B981] transition-all duration-300"
          style={{ width: `${progressPct}%` }}
        />
      </div>
    </>
  );
}
