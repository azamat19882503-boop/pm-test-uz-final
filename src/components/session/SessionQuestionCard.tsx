import type { ReactNode } from 'react';
import { CheckCircle2, XCircle } from 'lucide-react';
import type { Question } from '../../types.ts';
import { OPTION_LETTERS } from '../../lib/examUtils.ts';
import { QuestionVisual } from '../QuestionVisual.tsx';

interface SessionQuestionCardProps {
  question: Question;
  isProjector: boolean;
  projectorReveal: boolean;
  submitted: boolean;
  selectedOption: number | null;
  thumbDraftOption: number | null;
  onSelectOption: (optionIndex: number) => void;
  children?: ReactNode;
}

export function SessionQuestionCard({
  question,
  isProjector,
  projectorReveal,
  submitted,
  selectedOption,
  thumbDraftOption,
  onSelectOption,
  children,
}: SessionQuestionCardProps) {
  const hasVisualOptions =
    Boolean(question.optionSvgs?.some((s) => Boolean(s))) ||
    Boolean(question.optionImages?.some((s) => Boolean(s)));
  const revealNow = submitted || projectorReveal;

  return (
    <div className="card-soft rounded-3xl overflow-hidden">
      <div
        aria-hidden="true"
        className={`h-1.5 w-full ${
          question.subject === 'mantiq'
            ? 'bg-gradient-to-r from-[#0D9488] to-[#10B981]'
            : question.subject === 'ingliz_tili'
              ? 'bg-gradient-to-r from-[#EA580C] to-[#F59E0B]'
              : 'bg-gradient-to-r from-[#2563EB] to-[#38BDF8]'
        }`}
      />
      <div
        className={
          isProjector
            ? 'p-5 sm:p-10 lg:p-12 space-y-8 min-w-0'
            : 'p-4 sm:p-8 space-y-5 sm:space-y-6 min-w-0'
        }
      >
        <div className={isProjector ? 'space-y-6 min-w-0' : 'space-y-4 min-w-0'}>
          <div
            className={
              isProjector
                ? 'text-base sm:text-lg font-bold text-[#2563EB] break-words'
                : 'text-xs font-semibold text-[#425470] break-words'
            }
          >
            {question.topic} · {question.grade}
          </div>
          <h2
            className={
              isProjector
                ? 'font-display text-2xl sm:text-4xl lg:text-[42px] font-extrabold text-[#0F2140] leading-[1.3] whitespace-pre-line break-words [overflow-wrap:anywhere]'
                : 'font-display text-lg sm:text-2xl font-bold text-[#0F2140] leading-relaxed whitespace-pre-line break-words [overflow-wrap:anywhere]'
            }
          >
            {question.prompt}
          </h2>
          {(question.imageSvg || question.imageDataUrl) && (
            <QuestionVisual
              svg={question.imageSvg}
              dataUrl={question.imageDataUrl}
              alt={`${question.topic} chizmasi`}
              className={isProjector ? 'max-w-2xl [&>div]:max-w-2xl' : ''}
            />
          )}
        </div>

        {/* Options */}
        <div
          className={
            isProjector
              ? 'space-y-4 w-full min-w-0'
              : hasVisualOptions
                ? 'grid grid-cols-1 sm:grid-cols-2 gap-3 min-w-0'
                : 'space-y-2.5 min-w-0'
          }
        >
          {question.options.map((opt, idx) => {
            const isSelected = submitted ? selectedOption === idx : thumbDraftOption === idx;
            const isCorrectOpt = idx === question.correctIndex;
            const optSvg = question.optionSvgs?.[idx];
            const optImg = question.optionImages?.[idx];

            let cls = 'bg-white border-[#DDE6F2] text-[#10203A] hover:border-[#2563EB] hover:bg-[#F8FAFD]';
            if (revealNow) {
              if (isCorrectOpt) {
                cls = 'bg-emerald-50 border-emerald-500 text-emerald-950 ring-2 ring-emerald-400/40';
              } else if (submitted && isSelected && !isCorrectOpt) {
                cls = 'bg-red-50 border-red-400 text-red-950';
              } else {
                cls = 'bg-slate-50 border-slate-200 text-slate-500';
              }
            } else if (isSelected) {
              cls = 'bg-[#EFF6FF] border-[#2563EB] text-[#0F2140] ring-2 ring-[#2563EB]/25';
            }

            return (
              <button
                key={idx}
                type="button"
                disabled={submitted}
                onClick={() => onSelectOption(idx)}
                className={`w-full min-w-0 overflow-hidden text-left rounded-2xl border-2 flex items-start justify-between gap-2.5 sm:gap-3 transition-all ${
                  isProjector ? 'p-4 sm:p-6' : 'rounded-xl border p-3 sm:p-4'
                } ${submitted ? 'cursor-default' : 'cursor-pointer'} ${cls}`}
              >
                <div
                  className={`flex items-start min-w-0 flex-1 ${
                    isProjector ? 'gap-4 sm:gap-5' : 'gap-2.5 sm:gap-3.5'
                  }`}
                >
                  <span
                    className={`font-mono font-bold shrink-0 flex items-center justify-center border-2 ${
                      isProjector
                        ? 'w-12 h-12 sm:w-14 sm:h-14 rounded-2xl text-xl sm:text-2xl'
                        : 'w-8 h-8 rounded-lg text-xs border mt-0.5'
                    } ${
                      revealNow && isCorrectOpt
                        ? 'bg-emerald-600 border-emerald-600 text-white'
                        : submitted && isSelected && !isCorrectOpt
                          ? 'bg-red-600 border-red-600 text-white'
                          : !submitted && isSelected
                            ? 'bg-[#2563EB] border-[#2563EB] text-white'
                            : 'bg-[#F4F7FC] border-[#DDE6F2] text-[#10203A]'
                    }`}
                  >
                    {OPTION_LETTERS[idx]}
                  </span>
                  <div className="space-y-2 min-w-0 flex-1">
                    {(optSvg || optImg) && (
                      <QuestionVisual
                        svg={optSvg}
                        dataUrl={optImg}
                        compact={!isProjector}
                        allowZoom={false}
                        alt={`${OPTION_LETTERS[idx]} varianti rasmi`}
                      />
                    )}
                    {opt && (
                      <span
                        className={
                          isProjector
                            ? 'block text-lg sm:text-2xl lg:text-[28px] font-bold leading-snug break-words [overflow-wrap:anywhere]'
                            : 'block text-sm sm:text-base font-medium leading-snug break-words [overflow-wrap:anywhere]'
                        }
                      >
                        {opt}
                      </span>
                    )}
                  </div>
                </div>
                {revealNow && isCorrectOpt && (
                  <CheckCircle2
                    className={
                      isProjector
                        ? 'w-8 h-8 sm:w-9 sm:h-9 text-emerald-600 shrink-0 mt-1'
                        : 'w-5 h-5 text-emerald-600 shrink-0 mt-1'
                    }
                  />
                )}
                {submitted && isSelected && !isCorrectOpt && (
                  <XCircle
                    className={
                      isProjector
                        ? 'w-8 h-8 sm:w-9 sm:h-9 text-red-600 shrink-0 mt-1'
                        : 'w-5 h-5 text-red-600 shrink-0 mt-1'
                    }
                  />
                )}
              </button>
            );
          })}
        </div>

        {/* Projector Explanation Banner when teacher reveals answer without submitting */}
        {isProjector && projectorReveal && !submitted && (
          <div className="p-6 rounded-2xl bg-emerald-50 border-2 border-emerald-300 space-y-2">
            <div className="text-base font-extrabold text-emerald-900">
              To‘g‘ri javob: {OPTION_LETTERS[question.correctIndex]} — Yechim izohi
            </div>
            <p className="text-xl sm:text-2xl font-medium text-emerald-950 leading-relaxed">
              {question.explanation}
            </p>
          </div>
        )}

        {children}
      </div>
    </div>
  );
}
