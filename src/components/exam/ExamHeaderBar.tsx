import { ArrowLeft, Clock, Maximize2, Minimize2, Pause, Play, Target } from 'lucide-react';
import { formatTimer } from '../../lib/examUtils.ts';
import { ThemeToggle } from '../ThemeToggle.tsx';
import { ZoomControl } from '../ZoomControl.tsx';
import { getBannerAccent, type ExamCardConfig } from './examConfig.ts';

interface ExamHeaderBarProps {
  activeConfig: ExamCardConfig;
  subVariant: 1 | 2 | 3;
  endNumber: number;
  fullscreen: boolean;
  secondsLeft: number;
  timerRunning: boolean;
  submitted: boolean;
  onBackToList: () => void;
  onSwitchSubVariant: (v: 1 | 2 | 3) => void;
  onToggleFullscreen: () => void;
  onToggleTimer: () => void;
  onResetTimer: () => void;
}

export function ExamHeaderBar({
  activeConfig,
  subVariant,
  endNumber,
  fullscreen,
  secondsLeft,
  timerRunning,
  submitted,
  onBackToList,
  onSwitchSubVariant,
  onToggleFullscreen,
  onToggleTimer,
  onResetTimer,
}: ExamHeaderBarProps) {
  return (
    <>
      {/* Top White Action Bar */}
      <div
        className={`bg-white border-b border-[#E2E8F0] px-4 sm:px-5 py-2.5 flex items-center justify-between gap-3 shrink-0 ${
          fullscreen ? '' : 'rounded-t-2xl'
        }`}
      >
        <div className="flex items-center gap-3 min-w-0">
          <button
            type="button"
            onClick={onBackToList}
            className="h-8 px-3 rounded-lg border border-[#CBD5E1] bg-white hover:bg-[#F8FAFC] text-[#0F2140] text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer shrink-0 transition-colors"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            <span>Ro‘yxat</span>
          </button>
          <div className="min-w-0">
            <div className="text-sm font-extrabold text-[#0F2140] truncate">
              {activeConfig.title}
            </div>
            <div className="text-[11.5px] text-[#64748B] truncate">
              {activeConfig.eyebrow}
              {activeConfig.multiVariant ? ` · ${subVariant}-Variant` : ''} ·{' '}
              {activeConfig.startNumber}–{endNumber} savol · {activeConfig.durationMinutes} daq
            </div>
          </div>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          {activeConfig.multiVariant && (
            <div className="hidden sm:inline-flex items-center gap-1 p-0.5 rounded-lg bg-[#F1F5F9] border border-[#E2E8F0]">
              {([1, 2, 3] as const).map((v) => (
                <button
                  key={v}
                  type="button"
                  onClick={() => onSwitchSubVariant(v)}
                  className={`h-7 px-2.5 rounded-md text-xs font-bold cursor-pointer transition-colors ${
                    subVariant === v
                      ? 'bg-[#1E3A8A] text-white'
                      : 'text-[#475569] hover:text-[#0F2140]'
                  }`}
                >
                  {v}-Var
                </button>
              ))}
            </div>
          )}

          <ZoomControl compact />
          <ThemeToggle compact />
          <button
            type="button"
            onClick={onToggleFullscreen}
            aria-label={fullscreen ? 'To‘liq ekrandan chiqish' : 'To‘liq ekran rejimi'}
            title={fullscreen ? 'Kichik rejim (Esc)' : 'To‘liq ekran rejimi'}
            className={`w-8 h-8 rounded-lg border flex items-center justify-center cursor-pointer transition-colors shrink-0 ${
              fullscreen
                ? 'border-[#1E3A8A] bg-[#1E3A8A] text-white'
                : 'border-[#CBD5E1] bg-white text-[#334155] hover:bg-[#EFF6FF] hover:text-[#1D4ED8]'
            }`}
          >
            {fullscreen ? <Minimize2 className="w-3.5 h-3.5" /> : <Maximize2 className="w-3.5 h-3.5" />}
          </button>
        </div>
      </div>

      {/* Full-Width Colored Hero Banner */}
      <div
        className={`bg-gradient-to-r ${getBannerAccent(activeConfig.subject)} text-white px-4 sm:px-6 py-3.5 flex flex-col md:flex-row md:items-center md:justify-between gap-3 shrink-0`}
      >
        <div className="min-w-0">
          <h1 className="text-[15px] sm:text-lg font-extrabold tracking-tight flex items-center gap-2 leading-snug">
            <Target className="w-5 h-5 text-[#FDE68A] shrink-0" />
            <span>
              {activeConfig.bannerTitle}
              {activeConfig.multiVariant ? ` · ${subVariant}-Variant` : ''}
            </span>
          </h1>
          <p className="text-xs text-white/90 mt-0.5">{activeConfig.bannerSubtitle}</p>
        </div>

        <div className="inline-flex items-center gap-1.5 bg-white/15 backdrop-blur-xs border border-white/25 rounded-xl px-2.5 py-1.5 self-start md:self-auto shrink-0">
          <div className="inline-flex items-center gap-1.5 px-1.5 font-mono text-sm font-extrabold tabular-nums">
            <Clock className="w-4 h-4 text-[#BFDBFE]" />
            <span>{formatTimer(secondsLeft)}</span>
          </div>
          <button
            type="button"
            onClick={onToggleTimer}
            disabled={submitted}
            className="h-7 px-3 rounded-md bg-white text-[#1E3A8A] hover:bg-[#EFF6FF] disabled:opacity-60 text-xs font-extrabold inline-flex items-center gap-1 cursor-pointer"
          >
            {timerRunning ? (
              <>
                <Pause className="w-3 h-3" />
                <span>Pauza</span>
              </>
            ) : (
              <>
                <Play className="w-3 h-3" />
                <span>Start</span>
              </>
            )}
          </button>
          <button
            type="button"
            onClick={onResetTimer}
            className="h-7 px-2.5 rounded-md bg-white/90 hover:bg-white text-[#1E3A8A] text-xs font-bold cursor-pointer"
          >
            {activeConfig.durationMinutes}m
          </button>
        </div>
      </div>

      {/* Mobile 3-variant switcher */}
      {activeConfig.multiVariant && (
        <div className="sm:hidden bg-white border-b border-[#E2E8F0] px-4 py-2 flex items-center gap-1.5">
          {([1, 2, 3] as const).map((v) => (
            <button
              key={v}
              type="button"
              onClick={() => onSwitchSubVariant(v)}
              className={`flex-1 h-8 rounded-lg text-xs font-bold cursor-pointer border ${
                subVariant === v
                  ? 'bg-[#1E3A8A] border-[#1E3A8A] text-white'
                  : 'bg-[#F8FAFC] border-[#CBD5E1] text-[#334155]'
              }`}
            >
              {v}-Variant
            </button>
          ))}
        </div>
      )}
    </>
  );
}
