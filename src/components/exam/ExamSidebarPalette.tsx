import { Calculator, CheckCircle2, ClipboardList, RotateCcw, X } from 'lucide-react';
import type { Question } from '../../types.ts';

interface ExamSidebarPaletteProps {
  fullscreen: boolean;
  startNumber: number;
  endNumber: number;
  examQuestions: Question[];
  answers: Record<number, number>;
  answeredCount: number;
  submitted: boolean;
  confirmFinishOpen: boolean;
  scoreCorrect: number;
  scorePercent: number;
  currentNote: string;
  onJumpToQuestion: (slotIndex: number) => void;
  onFinishClick: () => void;
  onConfirmFinalize: () => void;
  onCancelConfirm: () => void;
  onRestart: () => void;
  onNoteChange: (val: string) => void;
}

export function ExamSidebarPalette({
  fullscreen,
  startNumber,
  endNumber,
  examQuestions,
  answers,
  answeredCount,
  submitted,
  confirmFinishOpen,
  scoreCorrect,
  scorePercent,
  currentNote,
  onJumpToQuestion,
  onFinishClick,
  onConfirmFinalize,
  onCancelConfirm,
  onRestart,
  onNoteChange,
}: ExamSidebarPaletteProps) {
  const totalSlots = examQuestions.length;

  return (
    <aside
      className={`space-y-3.5 lg:sticky self-start lg:overflow-y-auto ${
        fullscreen
          ? 'lg:top-4 lg:max-h-[calc(100vh-140px)]'
          : 'lg:top-[76px] lg:max-h-[calc(100vh-92px)]'
      } pb-2`}
    >
      <div className="bg-white rounded-2xl border border-[#DCE5F2] shadow-[0_8px_28px_-20px_rgba(15,33,64,0.2)] p-4">
        <h2 className="text-[14.5px] font-extrabold text-[#1E3A8A] flex items-start gap-2 leading-snug">
          <ClipboardList className="w-4 h-4 text-[#D97706] shrink-0 mt-0.5" />
          <span>
            Imtihon javoblar xaritasi ({startNumber}–{endNumber})
          </span>
        </h2>
        <p className="text-xs text-[#64748B] mt-2">
          Belgilangan:{' '}
          <strong className="text-[#0F2140] tabular-nums">{answeredCount}</strong> / {totalSlots}{' '}
          savol
        </p>

        <div className="mt-3 grid grid-cols-5 gap-1.5">
          {examQuestions.map((q, slotIdx) => {
            const num = startNumber + slotIdx;
            const isAnswered = answers[slotIdx] !== undefined;
            const isRight = submitted && answers[slotIdx] === q.correctIndex;
            const isWrong = submitted && isAnswered && !isRight;

            let cellCls =
              'bg-white border-[#CBD5E1] text-[#0F2140] hover:border-[#2563EB] hover:bg-[#EFF6FF]';
            if (submitted) {
              if (isRight) {
                cellCls = 'bg-[#16A34A] border-[#16A34A] text-white';
              } else if (isWrong) {
                cellCls = 'bg-[#DC2626] border-[#DC2626] text-white';
              } else {
                cellCls = 'bg-[#E2E8F0] border-[#CBD5E1] text-[#64748B]';
              }
            } else if (isAnswered) {
              cellCls = 'bg-[#2563EB] border-[#2563EB] text-white shadow-xs';
            }

            return (
              <button
                key={slotIdx}
                type="button"
                onClick={() => onJumpToQuestion(slotIdx)}
                className={`h-8 rounded-md border text-xs font-bold tabular-nums transition-colors cursor-pointer ${cellCls}`}
              >
                {num}
              </button>
            );
          })}
        </div>

        <div className="mt-4 space-y-2">
          {!submitted ? (
            <>
              <button
                type="button"
                onClick={onFinishClick}
                className="w-full h-11 px-4 rounded-xl bg-[#1D4ED8] hover:bg-[#1E40AF] text-white text-xs sm:text-[13px] font-extrabold inline-flex items-center justify-center gap-2 shadow-sm cursor-pointer transition-colors"
              >
                <CheckCircle2 className="w-4 h-4 shrink-0 text-[#86EFAC]" />
                <span>Imtihonni Yakunlash va Tekshirish</span>
              </button>

              {confirmFinishOpen && (
                <div className="rounded-lg border border-[#FDE68A] bg-[#FFFBEB] p-2.5 text-[11.5px] text-[#92400E] space-y-2">
                  <p className="font-semibold leading-snug">
                    Hali {totalSlots - answeredCount} ta savol belgilanmagan. Baribir tekshirilsinmi?
                  </p>
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={onConfirmFinalize}
                      className="flex-1 h-7 rounded-md bg-[#D97706] hover:bg-[#B45309] text-white text-[11px] font-bold cursor-pointer"
                    >
                      Ha, tekshirish
                    </button>
                    <button
                      type="button"
                      onClick={onCancelConfirm}
                      className="flex-1 h-7 rounded-md bg-white border border-[#FCD34D] text-[#92400E] text-[11px] font-bold cursor-pointer"
                    >
                      Davom etish
                    </button>
                  </div>
                </div>
              )}
            </>
          ) : (
            <div className="w-full py-2.5 px-3 rounded-xl bg-[#ECFDF5] border border-[#A7F3D0] text-center text-xs font-extrabold text-[#047857]">
              Natija: {scoreCorrect}/{totalSlots} ({scorePercent}%)
            </div>
          )}

          <button
            type="button"
            onClick={onRestart}
            className="w-full h-9 px-4 rounded-xl bg-[#E8EEF7] hover:bg-[#DCE5F2] text-[#1E3A8A] text-xs font-bold inline-flex items-center justify-center gap-1.5 cursor-pointer transition-colors"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            <span>Yangidan Boshlash</span>
          </button>
        </div>
      </div>

      <div
        data-allow-interact="true"
        className="bg-white rounded-2xl border border-[#DCE5F2] shadow-[0_8px_28px_-20px_rgba(15,33,64,0.2)] p-4"
      >
        <h2 className="text-[14px] font-extrabold text-[#1E3A8A] flex items-center gap-2">
          <Calculator className="w-4 h-4 text-[#DC2626] shrink-0" />
          <span>Raqamli Qoralama</span>
        </h2>
        <textarea
          value={currentNote}
          onChange={(e) => onNoteChange(e.target.value)}
          placeholder="Hisob-kitoblar va tenglamalarni shu yerga yozing..."
          aria-label="Raqamli qoralama"
          className="mt-2.5 w-full min-h-[104px] rounded-xl border border-[#E2E8F0] bg-[#FEFCE8] px-3 py-2 font-mono text-xs text-[#334155] placeholder:text-[#94A3B8] focus:outline-none focus:ring-2 focus:ring-[#2563EB]/25 focus:border-[#2563EB] resize-y leading-relaxed"
        />
      </div>
    </aside>
  );
}

interface ExamMobileDrawerProps {
  open: boolean;
  startNumber: number;
  endNumber: number;
  examQuestions: Question[];
  answers: Record<number, number>;
  answeredCount: number;
  submitted: boolean;
  currentNote: string;
  onOpen: () => void;
  onClose: () => void;
  onJumpToQuestion: (slotIndex: number) => void;
  onFinishClick: () => void;
  onRestart: () => void;
  onNoteChange: (val: string) => void;
}

export function ExamMobileDrawer({
  open,
  startNumber,
  endNumber,
  examQuestions,
  answers,
  answeredCount,
  submitted,
  currentNote,
  onOpen,
  onClose,
  onJumpToQuestion,
  onFinishClick,
  onRestart,
  onNoteChange,
}: ExamMobileDrawerProps) {
  const totalSlots = examQuestions.length;

  return (
    <>
      <div className="lg:hidden fixed bottom-20 md:bottom-5 right-4 z-40">
        <button
          type="button"
          onClick={onOpen}
          className="h-11 px-4 rounded-full bg-[#1E3A8A] hover:bg-[#1D4ED8] text-white text-xs font-extrabold shadow-xl inline-flex items-center gap-2 cursor-pointer border border-white/20"
        >
          <ClipboardList className="w-4 h-4 text-[#FDE68A]" />
          <span>
            Xarita ({answeredCount}/{totalSlots})
          </span>
        </button>
      </div>

      {open && (
        <div
          className="lg:hidden fixed inset-0 z-50 bg-[#0F2140]/55 backdrop-blur-[1px] flex items-end justify-center"
          onClick={onClose}
        >
          <div
            data-allow-interact="true"
            className="bg-white w-full max-w-lg rounded-t-3xl max-h-[82vh] overflow-y-auto p-5 space-y-4 shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between gap-2 pb-2 border-b border-[#E2E8F0]">
              <h3 className="text-sm font-extrabold text-[#1E3A8A] flex items-center gap-2">
                <ClipboardList className="w-4 h-4 text-[#D97706]" />
                <span>
                  Imtihon javoblar xaritasi ({startNumber}–{endNumber})
                </span>
              </h3>
              <button
                type="button"
                onClick={onClose}
                aria-label="Yopish"
                className="w-8 h-8 rounded-lg bg-[#F1F5F9] text-[#334155] flex items-center justify-center cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="grid grid-cols-5 gap-1.5">
              {examQuestions.map((q, slotIdx) => {
                const num = startNumber + slotIdx;
                const isAnswered = answers[slotIdx] !== undefined;
                const isRight = submitted && answers[slotIdx] === q.correctIndex;
                const isWrong = submitted && isAnswered && !isRight;
                let cellCls = 'bg-white border-[#CBD5E1] text-[#0F2140]';
                if (submitted) {
                  cellCls = isRight
                    ? 'bg-[#16A34A] border-[#16A34A] text-white'
                    : isWrong
                      ? 'bg-[#DC2626] border-[#DC2626] text-white'
                      : 'bg-[#E2E8F0] border-[#CBD5E1] text-[#64748B]';
                } else if (isAnswered) {
                  cellCls = 'bg-[#2563EB] border-[#2563EB] text-white';
                }
                return (
                  <button
                    key={slotIdx}
                    type="button"
                    onClick={() => {
                      onClose();
                      onJumpToQuestion(slotIdx);
                    }}
                    className={`h-8 rounded-md border text-xs font-bold tabular-nums cursor-pointer ${cellCls}`}
                  >
                    {num}
                  </button>
                );
              })}
            </div>

            <div className="space-y-2">
              {!submitted && (
                <button
                  type="button"
                  onClick={() => {
                    onClose();
                    onFinishClick();
                  }}
                  className="w-full h-10 px-4 rounded-xl bg-[#1D4ED8] text-white text-xs font-extrabold inline-flex items-center justify-center gap-2 cursor-pointer"
                >
                  <CheckCircle2 className="w-4 h-4 text-[#86EFAC]" />
                  <span>Imtihonni Yakunlash va Tekshirish</span>
                </button>
              )}
              <button
                type="button"
                onClick={() => {
                  onClose();
                  onRestart();
                }}
                className="w-full h-9 px-4 rounded-xl bg-[#E8EEF7] text-[#1E3A8A] text-xs font-bold inline-flex items-center justify-center gap-1.5 cursor-pointer"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                <span>Yangidan Boshlash</span>
              </button>
            </div>

            <div className="pt-2 border-t border-[#E2E8F0]">
              <h4 className="text-xs font-extrabold text-[#1E3A8A] flex items-center gap-1.5 mb-2">
                <Calculator className="w-3.5 h-3.5 text-[#DC2626]" />
                <span>Raqamli Qoralama</span>
              </h4>
              <textarea
                value={currentNote}
                onChange={(e) => onNoteChange(e.target.value)}
                placeholder="Hisob-kitoblar va tenglamalarni shu yerga yozing..."
                className="w-full min-h-[100px] rounded-xl border border-[#E2E8F0] bg-[#FEFCE8] px-3 py-2 font-mono text-xs text-[#334155] focus:outline-none focus:ring-2 focus:ring-[#2563EB]/25 resize-y"
              />
            </div>
          </div>
        </div>
      )}
    </>
  );
}
