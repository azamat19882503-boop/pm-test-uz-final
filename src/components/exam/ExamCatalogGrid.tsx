import { Clock, Trophy } from 'lucide-react';
import {
  FILTER_TABS,
  type CatalogFilter,
  type ExamCardConfig,
  type VariantBestRecord,
} from './examConfig.ts';

interface ExamCatalogGridProps {
  catalogFilter: CatalogFilter;
  visibleCards: ExamCardConfig[];
  history: Record<string, VariantBestRecord>;
  onChangeFilter: (filter: CatalogFilter) => void;
  onOpenCard: (card: ExamCardConfig) => void;
}

export function ExamCatalogGrid({
  catalogFilter,
  visibleCards,
  history,
  onChangeFilter,
  onOpenCard,
}: ExamCatalogGridProps) {
  return (
    <section className="max-w-[1280px] mx-auto px-4 sm:px-6 lg:px-8 py-5 sm:py-6">
      <div className="space-y-5">
        <div>
          <h1 className="font-display text-2xl sm:text-[28px] font-extrabold text-[#0F2140] tracking-tight">
            1- va 2-Bosqich Sinov Imtihonlari
          </h1>
          <p className="text-xs sm:text-sm text-[#64748B] mt-1">
            Barcha variantlar cheklovsiz ochiq. Real imtihon vaqtida yechib, natijani darhol
            tekshiring.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {FILTER_TABS.map((tab) => {
            const active = catalogFilter === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => onChangeFilter(tab.id)}
                className={`h-9 px-4 rounded-lg text-xs sm:text-[13px] font-bold transition-colors cursor-pointer border ${
                  active
                    ? 'bg-[#1E3A8A] border-[#1E3A8A] text-white shadow-xs'
                    : 'bg-white border-[#E2E8F0] text-[#334155] hover:bg-[#EFF6FF] hover:border-[#BFDBFE]'
                }`}
              >
                {tab.label}
              </button>
            );
          })}
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {visibleCards.map((card) => {
            const record = card.multiVariant
              ? ([1, 2, 3] as const)
                  .map((v) => history[`${card.id}_v${v}`])
                  .filter(Boolean)
                  .sort((a, b) => b.bestCorrect - a.bestCorrect)[0]
              : history[card.id];

            return (
              <button
                key={card.id}
                type="button"
                onClick={() => onOpenCard(card)}
                className="text-left rounded-xl border border-[#E2E8F0] bg-white hover:border-[#2563EB] hover:shadow-[0_12px_28px_-18px_rgba(37,99,235,0.4)] p-5 flex flex-col justify-between min-h-[168px] transition-all cursor-pointer group"
              >
                <div>
                  <div className="flex items-center justify-between gap-2 mb-1.5">
                    <span className="text-[11.5px] font-bold text-[#1D4ED8]">{card.eyebrow}</span>
                    {record && (
                      <span className="inline-flex items-center gap-1 text-[11px] font-bold text-[#059669]">
                        <Trophy className="w-3 h-3" />
                        {record.bestCorrect}/{record.total}
                      </span>
                    )}
                  </div>
                  <h2 className="text-[15.5px] sm:text-base font-extrabold text-[#0F2140] leading-snug group-hover:text-[#1D4ED8] transition-colors">
                    {card.title}
                  </h2>
                  <p className="text-[12.5px] text-[#64748B] mt-2 leading-relaxed line-clamp-2">
                    {card.description}
                  </p>
                </div>

                <div className="mt-5 pt-3 border-t border-[#F1F5F9] flex items-center justify-between gap-2 text-xs">
                  <span className="inline-flex items-center gap-1.5 text-[#64748B] font-mono text-[11.5px]">
                    <span>{card.rangeLabel}</span>
                    <span>·</span>
                    <Clock className="w-3 h-3 text-[#94A3B8]" />
                    <span>{card.durationMinutes} daq</span>
                  </span>
                  <span className="font-bold text-[#1E3A8A] group-hover:translate-x-0.5 transition-transform whitespace-nowrap">
                    Boshlash →
                  </span>
                </div>
              </button>
            );
          })}
        </div>
      </div>
    </section>
  );
}
