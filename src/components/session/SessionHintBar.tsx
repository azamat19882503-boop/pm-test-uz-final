import { HelpCircle } from 'lucide-react';
import { AudioHintButton } from '../AudioHintButton.tsx';

interface SessionHintBarProps {
  hintStep: number;
  hintText: string;
  hintLoading: boolean;
  hintError: string;
  onRequestHint: () => void;
}

export function SessionHintBar({
  hintStep,
  hintText,
  hintLoading,
  hintError,
  onRequestHint,
}: SessionHintBarProps) {
  return (
    <div className="space-y-3 pt-1">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <button
          type="button"
          onClick={onRequestHint}
          disabled={hintLoading || hintStep >= 2}
          className="h-9 px-3.5 rounded-xl border border-[#BFDBFE] bg-[#EFF6FF] hover:bg-[#DBEAFE] text-[#1D4ED8] text-xs font-semibold inline-flex items-center gap-1.5 disabled:opacity-60 cursor-pointer"
        >
          <span>
            {hintLoading
              ? 'Tayyorlanmoqda...'
              : hintStep === 0
                ? 'Yordam olish'
                : hintStep === 1
                  ? 'Yana yordam olish (2/2)'
                  : 'Yordam berildi'}
          </span>
        </button>
        <span className="text-[11px] text-slate-400 hidden sm:inline">
          Klaviatura: <span className="font-mono">1–4</span> yoki <span className="font-mono">A–D</span>
        </span>
      </div>

      {hintText && (
        <div className="p-3.5 rounded-xl bg-amber-50/70 border border-amber-200 text-xs sm:text-sm text-amber-950 leading-relaxed flex items-start gap-2.5">
          <HelpCircle className="w-4 h-4 text-amber-700 shrink-0 mt-0.5" />
          <div className="flex-1 space-y-2">
            <div>
              <div className="font-semibold text-amber-900 text-xs mb-0.5">
                Ustoz yordami (javobni ochmasdan):
              </div>
              {hintText}
            </div>
            <AudioHintButton text={hintText} label="Yordamni tinglash" lang="uz" compact />
          </div>
        </div>
      )}

      {hintError && (
        <div className="p-3 rounded-xl bg-red-50 border border-red-200 text-xs text-red-800">
          {hintError}
        </div>
      )}
    </div>
  );
}
