import { Crown, RefreshCw } from 'lucide-react';
import { ShareButton } from '../ShareButton.tsx';

interface SessionSummaryAttempt {
  isCorrect: boolean;
  durationSeconds: number;
}

interface SessionSummaryModalProps {
  attemptsLog: SessionSummaryAttempt[];
  onRestart: () => void;
  onNavigateAnalytics: () => void;
  onNavigateRanking: () => void;
  dailyLimitMessage?: string;
  allowRestartWithLimitMessage?: boolean;
  onOpenSubscription?: () => void;
}

export function SessionSummaryModal({
  attemptsLog,
  onRestart,
  onNavigateAnalytics,
  onNavigateRanking,
  dailyLimitMessage,
  allowRestartWithLimitMessage = false,
  onOpenSubscription,
}: SessionSummaryModalProps) {
  const totalCount = attemptsLog.length;
  const correctCount = attemptsLog.filter((a) => a.isCorrect).length;
  const accuracy = Math.round((correctCount / Math.max(1, totalCount)) * 100);
  const avgSeconds = Math.round(
    attemptsLog.reduce((s, a) => s + a.durationSeconds, 0) / Math.max(1, totalCount),
  );

  return (
    <div className="card-soft animate-pm-pop rounded-3xl overflow-hidden max-w-2xl mx-auto text-center">
      <div
        className="h-2 w-full bg-[linear-gradient(90deg,#2563EB_0%,#0D9488_38%,#F59E0B_72%,#EA580C_100%)]"
        aria-hidden="true"
      />
      <div className="p-7 sm:p-10 space-y-6 bg-gradient-to-b from-[#FFFBEB]/60 via-white to-white">
        <div className="w-20 h-20 rounded-3xl overflow-hidden border-2 border-[#FCD34D] shadow-[0_14px_26px_-12px_rgba(217,119,6,0.5)] mx-auto bg-[#FEF3C7]">
          <img
            src="/assets/images/medal_faxriy_yulduz_photo.webp"
            alt="Tabriklaymiz medali"
            width={320}
            height={320}
            loading="lazy"
            decoding="async"
            referrerPolicy="no-referrer"
            className="w-full h-full object-cover"
          />
        </div>
        <div className="space-y-1.5">
          <p className="text-xs font-bold text-[#059669]">Ajoyib natija!</p>
          <h2 className="font-display text-3xl font-extrabold text-[#0F2140]">
            Sessiya yakunlandi
          </h2>
          <p className="text-sm text-[#425470]">
            Natijangiz{' '}
            <strong className="font-mono text-[#1D4ED8] tabular-nums">
              {correctCount}/{totalCount}
            </strong>{' '}
            ({accuracy}%) · O‘rtacha vaqt:{' '}
            <strong className="font-mono text-[#0F2140] tabular-nums">{avgSeconds}s</strong>
          </p>
        </div>
        <div className="grid grid-cols-1 min-[340px]:grid-cols-3 gap-2 sm:gap-3 max-w-md mx-auto">
          <div className="rounded-2xl bg-[#EFF6FF] border border-[#BFDBFE] p-3 sm:p-3.5 min-w-0">
            <div className="text-[11px] font-semibold text-[#1E3A8A] break-words">To‘g‘ri</div>
            <div className="font-mono text-xl sm:text-2xl font-bold text-[#1D4ED8] tabular-nums">
              {correctCount}
            </div>
          </div>
          <div className="rounded-2xl bg-[#ECFDF5] border border-[#A7F3D0] p-3 sm:p-3.5 min-w-0">
            <div className="text-[11px] font-semibold text-[#065F46] break-words">Aniqlik</div>
            <div className="font-mono text-xl sm:text-2xl font-bold text-[#059669] tabular-nums">
              {accuracy}%
            </div>
          </div>
          <div className="rounded-2xl bg-[#FFFBEB] border border-[#FDE68A] p-3 sm:p-3.5 min-w-0">
            <div className="text-[11px] font-semibold text-[#92400E] break-words">O‘rtacha</div>
            <div className="font-mono text-xl sm:text-2xl font-bold text-[#D97706] tabular-nums">
              {avgSeconds}s
            </div>
          </div>
        </div>
        {dailyLimitMessage && (
          <div className="rounded-2xl border border-[#FCD34D] bg-[#FFFBEB] p-4 sm:p-5 text-center space-y-3 max-w-lg mx-auto">
            <p className="text-sm font-semibold text-[#92400E] leading-relaxed">
              {dailyLimitMessage}
            </p>
            {onOpenSubscription && (
              <button
                type="button"
                onClick={onOpenSubscription}
                className="btn-gold-soft h-11 px-6 rounded-xl text-sm font-bold inline-flex items-center justify-center gap-2 cursor-pointer"
              >
                <Crown className="w-4 h-4 shrink-0" />
                <span>Obunani faollashtirish</span>
              </button>
            )}
          </div>
        )}
        <p className="text-xs text-[#617492] max-w-md mx-auto">
          Mavzular roʻyxati, bilim darajangiz va 3–7–14 kunlik Xatolar savatchasi avtomatik yangilandi.
        </p>
        <div className="flex flex-wrap items-center justify-center gap-3 pt-2">
          {(!dailyLimitMessage || allowRestartWithLimitMessage) && (
            <button
              type="button"
              onClick={onRestart}
              className="btn-primary-soft h-11 px-5 rounded-xl text-sm font-bold inline-flex items-center gap-2 cursor-pointer"
            >
              <RefreshCw className="w-4 h-4" />
              <span>Yana mashq qilish</span>
            </button>
          )}
          <ShareButton
            variant="gold"
            label="Natijani ulashish"
            text={`Men PM-Ustozda ${correctCount}/${totalCount} (${accuracy}%) natija ko‘rsatdim! Sen ham sinab ko‘r:`}
          />
          <button
            type="button"
            onClick={onNavigateAnalytics}
            className="btn-secondary-soft h-11 px-5 rounded-xl text-sm font-bold cursor-pointer"
          >
            Natijalar tahlili
          </button>
          <button
            type="button"
            onClick={onNavigateRanking}
            className="btn-secondary-soft h-11 px-5 rounded-xl text-sm font-bold cursor-pointer"
          >
            Reyting
          </button>
        </div>
      </div>
    </div>
  );
}
