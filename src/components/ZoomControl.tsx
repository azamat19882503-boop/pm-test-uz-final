import { useEffect, useState } from 'react';
import { Minus, Plus, RotateCcw } from 'lucide-react';

const STORAGE_KEY = 'pm_ui_scale_v1';
const ZOOM_EVENT = 'pm-zoom-change';

const MIN_SCALE = 90;
const MAX_SCALE = 125;
const STEP = 5;
const DEFAULT_SCALE = 100;

function clampScale(value: number): number {
  if (!Number.isFinite(value)) return DEFAULT_SCALE;
  return Math.min(MAX_SCALE, Math.max(MIN_SCALE, Math.round(value / STEP) * STEP));
}

export function getInitialScale(): number {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (raw) return clampScale(Number(raw));
  } catch {
    // ignore storage errors
  }
  return DEFAULT_SCALE;
}

export function applyScale(scale: number) {
  const safe = clampScale(scale);
  document.documentElement.style.fontSize = `${(16 * safe) / 100}px`;
  try {
    window.localStorage.setItem(STORAGE_KEY, String(safe));
  } catch {
    // ignore storage errors
  }
  window.dispatchEvent(new CustomEvent<number>(ZOOM_EVENT, { detail: safe }));
}

interface ZoomControlProps {
  compact?: boolean;
  className?: string;
}

export function ZoomControl({ compact = false, className = '' }: ZoomControlProps) {
  const [scale, setScale] = useState<number>(() => getInitialScale());

  useEffect(() => {
    const initial = getInitialScale();
    setScale(initial);
    // Normalize any previously saved out-of-range value (e.g. 85% or 130%) to 90–125%
    applyScale(initial);

    const onZoomChange = (e: Event) => {
      const next = (e as CustomEvent<number>).detail;
      if (typeof next === 'number') setScale(clampScale(next));
    };
    const onStorage = (e: StorageEvent) => {
      if (e.key !== STORAGE_KEY || !e.newValue) return;
      const next = clampScale(Number(e.newValue));
      setScale(next);
      document.documentElement.style.fontSize = `${(16 * next) / 100}px`;
    };
    window.addEventListener(ZOOM_EVENT, onZoomChange);
    window.addEventListener('storage', onStorage);
    return () => {
      window.removeEventListener(ZOOM_EVENT, onZoomChange);
      window.removeEventListener('storage', onStorage);
    };
  }, []);

  const handleStep = (delta: number) => {
    const next = clampScale(scale + delta);
    setScale(next);
    applyScale(next);
  };

  const handleReset = () => {
    setScale(DEFAULT_SCALE);
    applyScale(DEFAULT_SCALE);
  };

  const isModified = scale !== DEFAULT_SCALE;
  const btnSize = compact ? 'w-7 h-7' : 'w-8 h-8';
  const resetSize = compact ? 'h-7 px-1.5 text-[10px]' : 'h-8 px-2 text-[11px]';

  return (
    <div
      role="group"
      aria-label="Ekran o‘lchamini o‘zgartirish (90%–125%)"
      className={`inline-flex items-center rounded-xl border border-[#CBD5E1] dark:border-slate-600 bg-white dark:bg-slate-800 overflow-hidden shrink-0 max-w-full ${className}`}
    >
      <button
        type="button"
        onClick={() => handleStep(-STEP)}
        disabled={scale <= MIN_SCALE}
        aria-label="Shriftni kichiklashtirish (minimum 90%)"
        title={`Kichiklashtirish (${scale}% · min ${MIN_SCALE}%)`}
        className={`${btnSize} flex items-center justify-center border-r border-[#E2E8F0] dark:border-slate-700 text-[#334155] dark:text-slate-200 hover:bg-[#EFF6FF] dark:hover:bg-slate-700 hover:text-[#1D4ED8] dark:hover:text-blue-300 disabled:opacity-35 disabled:cursor-not-allowed transition-colors cursor-pointer shrink-0`}
      >
        <Minus className="w-3.5 h-3.5" />
      </button>

      <button
        type="button"
        onClick={handleReset}
        disabled={!isModified}
        aria-label={`Standart holatga qaytarish (100%), hozirgi: ${scale}%`}
        title={isModified ? 'Standart holatga qaytarish (100%)' : 'Standart o‘lcham (100%)'}
        className={`${resetSize} inline-flex items-center justify-center gap-1 border-r border-[#E2E8F0] dark:border-slate-700 font-mono font-bold tabular-nums transition-colors shrink-0 ${
          isModified
            ? 'bg-[#EFF6FF] dark:bg-blue-950/70 text-[#1D4ED8] dark:text-blue-300 hover:bg-[#DBEAFE] dark:hover:bg-blue-900/70 cursor-pointer'
            : 'text-[#64748B] dark:text-slate-400 cursor-default'
        }`}
      >
        {isModified && <RotateCcw className="w-2.5 h-2.5 shrink-0" aria-hidden="true" />}
        <span>{scale}%</span>
      </button>

      <button
        type="button"
        onClick={() => handleStep(STEP)}
        disabled={scale >= MAX_SCALE}
        aria-label="Shriftni kattalashtirish (maksimum 125%)"
        title={`Kattalashtirish (${scale}% · max ${MAX_SCALE}%)`}
        className={`${btnSize} flex items-center justify-center text-[#334155] dark:text-slate-200 hover:bg-[#EFF6FF] dark:hover:bg-slate-700 hover:text-[#1D4ED8] dark:hover:text-blue-300 disabled:opacity-35 disabled:cursor-not-allowed transition-colors cursor-pointer shrink-0`}
      >
        <Plus className="w-3.5 h-3.5" />
      </button>
    </div>
  );
}
