import { ChevronLeft, ChevronRight } from 'lucide-react';

export const ADMIN_PAGE_SIZE = 20;

interface AdminPaginationProps {
  page: number;
  pageSize?: number;
  totalItems: number;
  onPageChange: (nextPage: number) => void;
  itemLabel?: string;
}

function buildPageNumbers(current: number, totalPages: number): Array<number | 'ellipsis'> {
  if (totalPages <= 7) {
    return Array.from({ length: totalPages }, (_, i) => i + 1);
  }
  const pages: Array<number | 'ellipsis'> = [1];
  const start = Math.max(2, current - 1);
  const end = Math.min(totalPages - 1, current + 1);

  if (start > 2) pages.push('ellipsis');
  for (let p = start; p <= end; p += 1) pages.push(p);
  if (end < totalPages - 1) pages.push('ellipsis');

  pages.push(totalPages);
  return pages;
}

export function AdminPagination({
  page,
  pageSize = ADMIN_PAGE_SIZE,
  totalItems,
  onPageChange,
  itemLabel = 'ta yozuv',
}: AdminPaginationProps) {
  const totalPages = Math.max(1, Math.ceil(totalItems / pageSize));
  if (totalItems <= pageSize) return null;

  const safePage = Math.min(Math.max(1, page), totalPages);
  const startIdx = (safePage - 1) * pageSize + 1;
  const endIdx = Math.min(totalItems, safePage * pageSize);
  const numbers = buildPageNumbers(safePage, totalPages);

  return (
    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pt-3 border-t border-[#EEF3FA]">
      <div className="text-[12px] text-[#5B6B82] tabular-nums">
        Ko‘rsatilmoqda: <strong className="text-[#0F1E3A]">{startIdx}–{endIdx}</strong> / {totalItems} {itemLabel}
      </div>

      <div className="flex items-center gap-1 flex-wrap">
        <button
          type="button"
          disabled={safePage <= 1}
          onClick={() => onPageChange(safePage - 1)}
          aria-label="Oldingi sahifa"
          className="h-8 px-2.5 inline-flex items-center gap-1 rounded-lg border border-[#D4E0F0] bg-white text-[12px] font-semibold text-[#1A2B4B] hover:bg-[#F4F8FD] disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer"
        >
          <ChevronLeft className="h-3.5 w-3.5" />
          <span className="hidden sm:inline">Oldingi</span>
        </button>

        {numbers.map((item, idx) =>
          item === 'ellipsis' ? (
            <span key={`e-${idx}`} className="px-1.5 text-[12px] text-[#94A3B8] select-none">
              …
            </span>
          ) : (
            <button
              key={item}
              type="button"
              onClick={() => onPageChange(item)}
              aria-current={item === safePage ? 'page' : undefined}
              className={`h-8 min-w-8 px-2 rounded-lg border text-[12px] font-bold tabular-nums cursor-pointer transition-colors ${
                item === safePage
                  ? 'bg-[#0F62FE] border-[#0F62FE] text-white'
                  : 'bg-white border-[#D4E0F0] text-[#334155] hover:bg-[#EFF6FF]'
              }`}
            >
              {item}
            </button>
          ),
        )}

        <button
          type="button"
          disabled={safePage >= totalPages}
          onClick={() => onPageChange(safePage + 1)}
          aria-label="Keyingi sahifa"
          className="h-8 px-2.5 inline-flex items-center gap-1 rounded-lg border border-[#D4E0F0] bg-white text-[12px] font-semibold text-[#1A2B4B] hover:bg-[#F4F8FD] disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer"
        >
          <span className="hidden sm:inline">Keyingi</span>
          <ChevronRight className="h-3.5 w-3.5" />
        </button>
      </div>
    </div>
  );
}
