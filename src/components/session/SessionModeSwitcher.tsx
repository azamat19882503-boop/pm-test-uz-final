import { RefreshCw, RotateCcw, TrendingUp } from 'lucide-react';
import { getTargetIrtLevelFromTheta, IRT_META } from '../../lib/skillTree.ts';
import type { SessionMode } from '../../types.ts';

interface SessionModeSwitcherProps {
  mode: SessionMode;
  theta: number;
  dueErrorsCount: number;
  onSelectMode: (mode: SessionMode) => void;
}

export function SessionModeSwitcher({
  mode,
  theta,
  dueErrorsCount,
  onSelectMode,
}: SessionModeSwitcherProps) {
  const modeTabs: { id: SessionMode; label: string; badge?: string }[] = [
    { id: 'adaptive', label: 'Adaptiv mashq' },
    { id: 'dynamic', label: 'Cheksiz mashq' },
    {
      id: 'error_bank',
      label: 'Xatolar savatchasi',
      badge: dueErrorsCount > 0 ? String(dueErrorsCount) : undefined,
    },
  ];

  return (
    <div className="flex flex-wrap items-center justify-between gap-3 min-w-0">
      <div className="inline-flex flex-wrap gap-1.5 p-1.5 rounded-2xl bg-white border-[1.5px] border-[#D6E4F7] shadow-sm max-w-full">
        {modeTabs.map((tab) => {
          const active = mode === tab.id;
          const activeCls =
            tab.id === 'dynamic'
              ? 'bg-gradient-to-r from-[#0D9488] to-[#059669] text-white shadow-sm'
              : tab.id === 'error_bank'
                ? 'bg-gradient-to-r from-[#EA580C] to-[#E11D48] text-white shadow-sm'
                : 'bg-gradient-to-r from-[#2563EB] to-[#0284C7] text-white shadow-sm';
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => onSelectMode(tab.id)}
              className={`min-h-9 px-3 py-1.5 rounded-xl text-xs font-bold inline-flex items-center gap-1.5 transition-all cursor-pointer max-w-full break-words leading-tight ${
                active
                  ? activeCls
                  : 'text-[#425470] hover:bg-[#EFF6FF] hover:text-[#0F2140]'
              }`}
            >
              {tab.id === 'dynamic' && <RefreshCw className="w-3.5 h-3.5" />}
              {tab.id === 'error_bank' && <RotateCcw className="w-3.5 h-3.5" />}
              {tab.id === 'adaptive' && <TrendingUp className="w-3.5 h-3.5" />}
              <span>{tab.label}</span>
              {tab.badge && (
                <span
                  className={`font-mono text-[10px] font-bold px-1.5 py-0.5 rounded-full tabular-nums ${
                    active ? 'bg-white text-[#E11D48]' : 'bg-red-100 text-red-700'
                  }`}
                >
                  {tab.badge}
                </span>
              )}
            </button>
          );
        })}
      </div>

      <div className="text-xs font-semibold text-[#425470] tabular-nums bg-white px-3.5 py-2 rounded-xl border border-[#D6E4F7]">
        Bilim darajangiz:{' '}
        <strong className="text-[#1D4ED8] font-mono">
          {IRT_META[getTargetIrtLevelFromTheta(theta)].label}
        </strong>
      </div>
    </div>
  );
}
