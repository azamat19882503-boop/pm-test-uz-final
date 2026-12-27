import { useEffect, useState } from 'react';
import { CalendarClock } from 'lucide-react';
import { getExamCountdown, type ExamCountdown } from '../lib/accessControl.ts';

interface ExamCountdownBannerProps {
  compact?: boolean;
}

export function ExamCountdownBanner({ compact = false }: ExamCountdownBannerProps) {
  const [countdown, setCountdown] = useState<ExamCountdown>(() => getExamCountdown());

  useEffect(() => {
    const id = window.setInterval(() => {
      setCountdown(getExamCountdown());
    }, 30000);
    return () => window.clearInterval(id);
  }, []);

  if (compact) {
    return (
      <div className="rounded-2xl border border-[#BFDBFE] bg-gradient-to-r from-[#EFF6FF] via-white to-[#F0FDFA] px-4 py-3 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2.5 min-w-0">
          <div className="w-9 h-9 rounded-xl bg-gradient-to-br from-[#2563EB] to-[#0D9488] text-white flex items-center justify-center shrink-0">
            <CalendarClock className="w-4.5 h-4.5" />
          </div>
          <div className="min-w-0">
            <p className="text-xs font-bold text-[#0F2140] leading-tight">
              Prezident maktabi imtihonigacha qolgan vaqt
            </p>
            <p className="text-[11px] text-[#425470]">
              Taxminiy boshlanish: {countdown.targetDateLabel}
            </p>
          </div>
        </div>
        <div className="flex items-center gap-2 font-mono tabular-nums text-xs sm:text-sm font-extrabold text-[#1D4ED8] shrink-0">
          <span className="px-2.5 py-1 rounded-lg bg-white border border-[#BFDBFE]">
            {countdown.days} kun
          </span>
          <span className="px-2.5 py-1 rounded-lg bg-white border border-[#BFDBFE]">
            {String(countdown.hours).padStart(2, '0')} soat
          </span>
          <span className="px-2.5 py-1 rounded-lg bg-white border border-[#BFDBFE]">
            {String(countdown.minutes).padStart(2, '0')} daq
          </span>
        </div>
      </div>
    );
  }

  return (
    <section
      aria-label="Prezident maktabi imtihonigacha qolgan vaqt"
      className="max-w-[1280px] mx-auto px-4 sm:px-6 lg:px-8"
    >
      <div className="card-soft rounded-3xl overflow-hidden bg-gradient-to-r from-[#0F2140] via-[#1E3A8A] to-[#0F766E] text-white">
        <div className="p-5 sm:p-7 flex flex-col lg:flex-row lg:items-center justify-between gap-5">
          <div className="flex items-start sm:items-center gap-3.5 min-w-0">
            <div className="w-12 h-12 rounded-2xl bg-white/15 border border-white/25 flex items-center justify-center shrink-0">
              <CalendarClock className="w-6 h-6 text-[#FDE68A]" />
            </div>
            <div className="min-w-0 space-y-1">
              <p className="text-xs font-bold uppercase tracking-wider text-[#FDE68A]">
                Barcha uchun ochiq · Imtihon taqvimi
              </p>
              <h2 className="font-display text-xl sm:text-2xl font-extrabold leading-tight">
                Prezident maktabi imtihonigacha qolgan vaqt
              </h2>
              <p className="text-xs sm:text-sm text-blue-100">
                Taxminiy 1-bosqich sanasi: <strong className="text-white">{countdown.targetDateLabel}</strong>. Har kuni 15 daqiqa mashq bilan tayyorlaning.
              </p>
            </div>
          </div>

          <div className="grid grid-cols-3 gap-2.5 sm:gap-3.5 shrink-0">
            <div className="rounded-2xl bg-white/12 border border-white/20 px-4 sm:px-5 py-3 text-center min-w-[82px]">
              <div className="font-mono text-2xl sm:text-3xl font-extrabold tabular-nums text-white leading-none">
                {countdown.days}
              </div>
              <div className="text-[11px] sm:text-xs font-semibold text-blue-100 mt-1">kun</div>
            </div>
            <div className="rounded-2xl bg-white/12 border border-white/20 px-4 sm:px-5 py-3 text-center min-w-[82px]">
              <div className="font-mono text-2xl sm:text-3xl font-extrabold tabular-nums text-white leading-none">
                {String(countdown.hours).padStart(2, '0')}
              </div>
              <div className="text-[11px] sm:text-xs font-semibold text-blue-100 mt-1">soat</div>
            </div>
            <div className="rounded-2xl bg-white/12 border border-white/20 px-4 sm:px-5 py-3 text-center min-w-[82px]">
              <div className="font-mono text-2xl sm:text-3xl font-extrabold tabular-nums text-white leading-none">
                {String(countdown.minutes).padStart(2, '0')}
              </div>
              <div className="text-[11px] sm:text-xs font-semibold text-blue-100 mt-1">daqiqa</div>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
