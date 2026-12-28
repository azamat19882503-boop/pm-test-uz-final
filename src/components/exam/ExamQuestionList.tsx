import { CheckCircle2, Lightbulb, XCircle } from 'lucide-react';
import type { Question } from '../../types.ts';
import { OPTION_LETTERS } from '../../lib/examUtils.ts';
import { QuestionVisual } from '../QuestionVisual.tsx';
import type { ExamSectionDef } from './examConfig.ts';

interface ExamQuestionListProps {
  attemptStorageKey: string;
  startNumber: number;
  sections: ExamSectionDef[];
  examQuestions: Question[];
  answers: Record<number, number>;
  submitted: boolean;
  highlightedSlot: number | null;
  onSelectOption: (slotIndex: number, optionIndex: number) => void;
}

export function ExamQuestionList({
  attemptStorageKey,
  startNumber,
  sections,
  examQuestions,
  answers,
  submitted,
  highlightedSlot,
  onSelectOption,
}: ExamQuestionListProps) {
  if (examQuestions.length === 0) {
    return (
      <div className="py-16 text-center text-sm text-[#64748B]">
        Hozircha nashr qilingan savollar mavjud emas.
      </div>
    );
  }

  return (
    <>
      {sections.map((section) => {
        const slice = examQuestions.slice(section.startIndex, section.endIndex);
        if (slice.length === 0) return null;

        return (
          <div key={section.id} className="space-y-4">
            <h2 className="text-[13.5px] sm:text-[15px] font-extrabold text-[#1E3A8A] pb-2.5 border-b border-[#E2E8F0]">
              {section.title}
            </h2>

            <div className="space-y-4">
              {slice.map((q, localIdx) => {
                const slotIndex = section.startIndex + localIdx;
                const num = startNumber + slotIndex;
                const chosen = answers[slotIndex];
                const hasChosen = chosen !== undefined;
                const isCorrect = submitted && chosen === q.correctIndex;
                const isHighlighted = highlightedSlot === slotIndex;
                const hasOptionVisuals =
                  Boolean(q.optionSvgs?.some(Boolean)) ||
                  Boolean(q.optionImages?.some(Boolean));

                return (
                  <article
                    key={`${attemptStorageKey}_${slotIndex}_${q.id}`}
                    id={`full-exam-q-${slotIndex}`}
                    className={`rounded-xl border bg-white p-4 sm:p-5 transition-all scroll-mt-24 ${
                      isHighlighted
                        ? 'border-[#2563EB] ring-4 ring-[#2563EB]/20'
                        : 'border-[#E2E8F0]'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2 mb-2.5 flex-wrap">
                      <span
                        className={`inline-flex items-center px-2.5 py-0.5 rounded-md border text-[11px] font-bold ${section.badgeClass}`}
                      >
                        {section.tierLabel} • №{num}
                      </span>

                      {submitted && (
                        <span
                          className={`inline-flex items-center gap-1 text-[11px] font-bold ${
                            isCorrect
                              ? 'text-[#15803D]'
                              : hasChosen
                                ? 'text-[#DC2626]'
                                : 'text-[#64748B]'
                          }`}
                        >
                          {isCorrect ? (
                            <>
                              <CheckCircle2 className="w-3.5 h-3.5" />
                              To‘g‘ri
                            </>
                          ) : hasChosen ? (
                            <>
                              <XCircle className="w-3.5 h-3.5" />
                              Noto‘g‘ri
                            </>
                          ) : (
                            'Belgilangan emas'
                          )}
                        </span>
                      )}
                    </div>

                    <p className="text-[14.5px] sm:text-[15px] font-bold text-[#0F2140] leading-relaxed">
                      {num}. {q.prompt}
                    </p>

                    {(q.imageSvg || q.imageDataUrl) && (
                      <div className="mt-3">
                        <QuestionVisual
                          svg={q.imageSvg}
                          dataUrl={q.imageDataUrl}
                          alt={`Savol ${num} chizmasi`}
                        />
                      </div>
                    )}

                    <div
                      className={`mt-3.5 grid gap-2.5 ${
                        hasOptionVisuals
                          ? 'grid-cols-1 sm:grid-cols-2'
                          : 'grid-cols-1 sm:grid-cols-2 lg:grid-cols-3'
                      }`}
                    >
                      {q.options.map((optText, optIdx) => {
                        const isSelected = chosen === optIdx;
                        const isRight = optIdx === q.correctIndex;

                        let btnCls =
                          'border-[#CBD5E1] bg-white text-[#1E293B] hover:border-[#2563EB] hover:bg-[#F8FAFC] cursor-pointer';
                        if (!submitted && isSelected) {
                          btnCls =
                            'border-[#2563EB] bg-[#EFF6FF] text-[#1D4ED8] font-bold shadow-xs cursor-pointer';
                        } else if (submitted) {
                          if (isRight) {
                            btnCls = 'border-[#16A34A] bg-[#ECFDF5] text-[#15803D] font-bold';
                          } else if (isSelected && !isRight) {
                            btnCls = 'border-[#EF4444] bg-[#FEF2F2] text-[#DC2626] font-semibold';
                          } else {
                            btnCls = 'border-[#E2E8F0] bg-white text-[#64748B]';
                          }
                        }

                        const optSvg = q.optionSvgs?.[optIdx];
                        const optImg = q.optionImages?.[optIdx];

                        return (
                          <button
                            key={optIdx}
                            type="button"
                            disabled={submitted}
                            onClick={() => onSelectOption(slotIndex, optIdx)}
                            className={`min-h-[42px] px-3.5 py-2 rounded-lg border-[1.5px] text-left text-sm transition-all flex items-center gap-2 ${btnCls}`}
                          >
                            <span className="shrink-0 font-bold">{OPTION_LETTERS[optIdx]})</span>
                            <span className="min-w-0 flex-1 leading-snug">
                              {optText}
                              {(optSvg || optImg) && (
                                <span className="block mt-1.5">
                                  <QuestionVisual
                                    svg={optSvg}
                                    dataUrl={optImg}
                                    alt={`${OPTION_LETTERS[optIdx]} varianti`}
                                    compact
                                    allowZoom={false}
                                  />
                                </span>
                              )}
                            </span>
                          </button>
                        );
                      })}
                    </div>

                    {submitted && (
                      <div className="mt-3.5 rounded-lg border border-[#DBEAFE] bg-[#EFF6FF] px-3.5 py-2.5 flex items-start gap-2 text-xs sm:text-[13px] text-[#1E40AF]">
                        <Lightbulb className="w-4 h-4 shrink-0 text-[#D97706] mt-0.5" />
                        <div className="leading-relaxed">
                          <span className="font-bold">Yechim: </span>
                          <span>
                            {q.explanation ||
                              `To‘g‘ri javob: ${OPTION_LETTERS[q.correctIndex]}) ${q.options[q.correctIndex]}.`}
                          </span>
                        </div>
                      </div>
                    )}
                  </article>
                );
              })}
            </div>
          </div>
        );
      })}
    </>
  );
}
