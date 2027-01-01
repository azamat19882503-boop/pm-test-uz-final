import { ArrowRight, Lock, RefreshCw } from 'lucide-react';
import type { CloneQuestion, Question } from '../../types.ts';
import { OPTION_LETTERS } from '../../lib/examUtils.ts';
import { PREMIUM_FEATURES, type PremiumFeatureInfo } from '../../lib/accessControl.ts';
import { AudioHintButton } from '../AudioHintButton.tsx';
import { PremiumBadge } from '../PremiumBadge.tsx';

interface SessionExplanationBoxProps {
  question: Question;
  isLastQuestion: boolean;
  isPremium?: boolean;
  onOpenSubscription?: (info?: PremiumFeatureInfo) => void;
  aiExplainText: string;
  aiExplainLoading: boolean;
  aiExplainError: string;
  aiExplainDebug?: { model: string; status: number } | null;
  onAskAiExplain: () => void;
  twins: CloneQuestion[];
  twinsLoading: boolean;
  twinsError: string;
  twinSelections: Record<number, number>;
  onSelectTwinOption: (twinIdx: number, optionIdx: number) => void;
  onGenerateTwins: () => void;
  onNext: () => void;
}

export function SessionExplanationBox({
  question,
  isLastQuestion,
  isPremium = true,
  onOpenSubscription,
  aiExplainText,
  aiExplainLoading,
  aiExplainError,
  aiExplainDebug,
  onAskAiExplain,
  twins,
  twinsLoading,
  twinsError,
  twinSelections,
  onSelectTwinOption,
  onGenerateTwins,
  onNext,
}: SessionExplanationBoxProps) {
  if (!isPremium) {
    return (
      <div className="space-y-4 pt-4 border-t border-[#DDE6F2]">
        <div className="relative rounded-2xl border border-[#FCD34D] bg-[#F8FAFD] overflow-hidden p-4 sm:p-5">
          {/* Blurred preview */}
          <div
            className="select-none pointer-events-none blur-[5px] opacity-60 space-y-2"
            aria-hidden="true"
          >
            <div className="text-xs font-bold text-[#0F2140]">Yechim izohi va AI Ustoz</div>
            <p className="text-sm text-slate-700 leading-relaxed break-words">
              {question.explanation || 'Bu savolning qadamma-qadam yechimi va oson usul tushuntirishi mavjud.'}
            </p>
          </div>

          {/* Lock overlay */}
          <div className="absolute inset-0 bg-gradient-to-t from-white/95 via-white/80 to-white/60 backdrop-blur-[1px] flex flex-col items-center justify-center p-4 text-center gap-2.5">
            <PremiumBadge tone="gold" />
            <button
              type="button"
              onClick={() => onOpenSubscription?.(PREMIUM_FEATURES.ai_tutor)}
              className="btn-gold-soft min-h-10 px-4 py-2 rounded-xl text-xs sm:text-sm font-bold inline-flex items-center justify-center gap-2 cursor-pointer max-w-full leading-snug"
            >
              <Lock className="w-3.5 h-3.5 shrink-0" />
              <span>Batafsil yechim va ustoz tushuntirishini ko&apos;rish uchun obunani faollashtiring 🔒</span>
            </button>
          </div>
        </div>

        <div className="flex items-center justify-end">
          <button
            type="button"
            onClick={onNext}
            className="btn-primary-soft h-11 px-6 rounded-xl text-sm font-semibold inline-flex items-center gap-2 cursor-pointer"
          >
            <span>{isLastQuestion ? 'Natijani ko‘rish' : 'Keyingi savol'}</span>
            <ArrowRight className="w-4 h-4" />
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-4 pt-4 border-t border-[#DDE6F2]">
      <div className="p-4 rounded-xl bg-[#F8FAFD] border border-[#DDE6F2] space-y-2.5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="text-xs font-bold text-[#0F2140]">Yechim izohi</div>
          <AudioHintButton
            text={question.explanation}
            label="Ovozli tinglash"
            lang={question.subject === 'ingliz_tili' ? 'auto' : 'uz'}
            subject={question.subject}
            compact
          />
        </div>
        <p className="text-sm text-slate-700 leading-relaxed break-words [overflow-wrap:anywhere]">
          {question.explanation}
        </p>
      </div>

      {aiExplainText && (
        <div className="p-4 rounded-xl bg-[#EFF6FF] border border-[#BFDBFE] space-y-2.5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="text-xs font-bold text-[#1D4ED8]">Batafsil tushuntirish</div>
            <AudioHintButton
              text={aiExplainText}
              label="Ovozli tinglash"
              lang="uz"
              compact
            />
          </div>
          <p className="text-sm text-[#1E3A8A] leading-relaxed whitespace-pre-line break-words [overflow-wrap:anywhere]">
            {aiExplainText}
          </p>
          {aiExplainDebug && (
            <div className="pt-1.5 border-t border-[#BFDBFE]/70 text-[10px] text-[#1E3A8A]/65 font-mono">
              Texnik ma’lumot:{' '}
              {aiExplainDebug.status > 0 ? `HTTP ${aiExplainDebug.status}` : 'tarmoq xatosi'} ·{' '}
              {aiExplainDebug.model}
            </div>
          )}
        </div>
      )}

      {aiExplainError && (
        <div className="p-3 rounded-xl bg-red-50 border border-red-200 text-xs text-red-800">
          {aiExplainError}
        </div>
      )}

      {twinsError && twinsError !== aiExplainError && (
        <div className="p-3 rounded-xl bg-red-50 border border-red-200 text-xs text-red-800">
          {twinsError}
        </div>
      )}

      {twins.length > 0 && (
        <div className="rounded-2xl border border-[#DDD6FE] bg-[#F5F3FF]/60 p-4 sm:p-5 space-y-4 overflow-hidden">
          <div className="text-xs font-bold text-[#5B21B6]">
            3 ta “Namuna” masala — mantiqni mustahkamlash
          </div>
          <div className="space-y-4">
            {twins.map((tw, tIdx) => {
              const picked = twinSelections[tIdx];
              const answered = picked !== undefined;
              return (
                <div
                  key={tIdx}
                  className="rounded-xl bg-white border border-[#DDE6F2] p-3.5 sm:p-4 space-y-3 min-w-0 overflow-hidden"
                >
                  <div className="text-xs font-semibold text-slate-500 font-mono">
                    Namuna #{tIdx + 1}
                  </div>
                  <p className="text-sm font-semibold text-[#10203A] leading-snug break-words [overflow-wrap:anywhere]">
                    {tw.prompt}
                  </p>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                    {tw.options.map((opt, oIdx) => {
                      const isPicked = picked === oIdx;
                      const isOk = oIdx === tw.correctIndex;
                      let cls = 'bg-[#F8FAFD] border-[#DDE6F2] text-[#10203A] hover:border-[#7C3AED]';
                      if (answered) {
                        if (isOk) cls = 'bg-emerald-50 border-emerald-500 text-emerald-950';
                        else if (isPicked && !isOk) cls = 'bg-red-50 border-red-400 text-red-950';
                        else cls = 'bg-slate-50 border-slate-200 text-slate-500';
                      }
                      return (
                        <button
                          key={oIdx}
                          type="button"
                          disabled={answered}
                          onClick={() => onSelectTwinOption(tIdx, oIdx)}
                          className={`w-full min-w-0 text-left px-3 py-2 rounded-lg border text-xs font-medium cursor-pointer disabled:cursor-default break-words [overflow-wrap:anywhere] ${cls}`}
                        >
                          <strong className="font-mono mr-1.5">{OPTION_LETTERS[oIdx]})</strong>
                          {opt}
                        </button>
                      );
                    })}
                  </div>
                  {answered && tw.explanation && (
                    <p className="text-xs text-slate-600 pt-1 border-t border-slate-100 break-words [overflow-wrap:anywhere]">
                      {tw.explanation}
                    </p>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      )}

      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2">
          {!aiExplainText && (
            <button
              type="button"
              onClick={onAskAiExplain}
              disabled={aiExplainLoading}
              className="h-10 px-4 rounded-xl border border-[#BFDBFE] bg-white hover:bg-[#EFF6FF] text-[#1D4ED8] text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-60"
            >
              <span>{aiExplainLoading ? 'Tayyorlanmoqda...' : 'Batafsil tushuntirish'}</span>
            </button>
          )}
          {twins.length === 0 && (
            <button
              type="button"
              onClick={onGenerateTwins}
              disabled={twinsLoading}
              className="h-10 px-4 rounded-xl border border-[#DDD6FE] bg-[#F5F3FF] hover:bg-[#EDE9FE] text-[#6D28D9] text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-60"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${twinsLoading ? 'animate-spin' : ''}`} />
              <span>
                {twinsLoading ? '3 ta namuna tayyorlanmoqda...' : 'Yana 3 ta namuna ko‘rish'}
              </span>
            </button>
          )}
        </div>

        <button
          type="button"
          onClick={onNext}
          className="btn-primary-soft h-11 px-6 rounded-xl text-sm font-semibold inline-flex items-center gap-2 cursor-pointer"
        >
          <span>{isLastQuestion ? 'Natijani ko‘rish' : 'Keyingi savol'}</span>
          <ArrowRight className="w-4 h-4" />
        </button>
      </div>
    </div>
  );
}
