import { ArrowRight } from 'lucide-react';
import { OPTION_LETTERS } from '../../lib/examUtils.ts';

interface SessionMobileThumbBarProps {
  correctIndex: number;
  selectedOption: number | null;
  thumbDraftOption: number | null;
  submitted: boolean;
  isLastQuestion: boolean;
  onDraftSelect: (idx: number) => void;
  onConfirm: () => void;
  onNext: () => void;
}

export function SessionMobileThumbBar({
  correctIndex,
  selectedOption,
  thumbDraftOption,
  submitted,
  isLastQuestion,
  onDraftSelect,
  onConfirm,
  onNext,
}: SessionMobileThumbBarProps) {
  return (
    <div
      data-allow-interact="true"
      className="no-print md:hidden fixed inset-x-0 bottom-0 z-50 max-w-full overflow-x-hidden bg-white/95 backdrop-blur-md border-t border-[#D6E4F7] shadow-[0_-10px_28px_-12px_rgba(15,33,64,0.28)] px-3 pt-2.5 pb-[max(0.75rem,env(safe-area-inset-bottom))] space-y-2"
    >
      <div className="grid grid-cols-4 gap-2 min-w-0">
        {OPTION_LETTERS.map((letter, idx) => {
          const isCorrectOpt = idx === correctIndex;
          const isPicked = submitted ? selectedOption === idx : thumbDraftOption === idx;
          let btnCls = 'bg-[#F4F7FC] border-[#CBD5E1] text-[#0F2140] active:scale-95';
          if (submitted) {
            if (isCorrectOpt) btnCls = 'bg-emerald-600 border-emerald-600 text-white';
            else if (isPicked && !isCorrectOpt) btnCls = 'bg-red-600 border-red-600 text-white';
            else btnCls = 'bg-slate-100 border-slate-200 text-slate-400';
          } else if (isPicked) {
            btnCls = 'bg-[#2563EB] border-[#2563EB] text-white shadow-sm';
          }
          return (
            <button
              key={letter}
              type="button"
              disabled={submitted}
              onClick={() => onDraftSelect(idx)}
              className={`min-w-0 min-h-11 py-2 px-1 rounded-xl border-2 font-mono text-base font-extrabold transition-all cursor-pointer disabled:cursor-default ${btnCls}`}
              aria-label={`${letter} variantini tanlash`}
            >
              {letter}
            </button>
          );
        })}
      </div>
      <button
        type="button"
        disabled={!submitted && thumbDraftOption === null}
        onClick={() => {
          if (submitted) {
            onNext();
          } else if (thumbDraftOption !== null) {
            onConfirm();
          }
        }}
        className={`w-full h-12 rounded-xl text-sm font-extrabold inline-flex items-center justify-center gap-2 transition-all cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed ${
          submitted ? 'bg-emerald-600 hover:bg-emerald-700 text-white shadow-sm' : 'btn-primary-soft'
        }`}
      >
        <span>
          {submitted
            ? !isLastQuestion
              ? 'Keyingi savol'
              : 'Natijani ko‘rish'
            : thumbDraftOption !== null
              ? `Tasdiqlash (${OPTION_LETTERS[thumbDraftOption]})`
              : 'Variantni tanlang'}
        </span>
        <ArrowRight className="w-4 h-4" />
      </button>
    </div>
  );
}
