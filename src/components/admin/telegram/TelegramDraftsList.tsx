import { useEffect, useMemo, useState } from 'react';
import { Inbox, Search, Trash2 } from 'lucide-react';
import type { TelegramDraftItem } from '../types';
import { ADMIN_PAGE_SIZE, AdminPagination } from '../AdminPagination.tsx';
import { LETTERS } from './telegramHelpers.ts';

interface TelegramDraftsListProps {
  drafts: TelegramDraftItem[];
  onApproveDraft: (draft: TelegramDraftItem) => Promise<void>;
  onDeleteDraft: (id: string) => Promise<void>;
}

export function TelegramDraftsList({
  drafts,
  onApproveDraft,
  onDeleteDraft,
}: TelegramDraftsListProps) {
  const [searchQuery, setSearchQuery] = useState('');
  const [page, setPage] = useState(1);

  const filteredDrafts = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return drafts;
    return drafts.filter(
      (d) =>
        d.prompt.toLowerCase().includes(q) ||
        d.fromName.toLowerCase().includes(q) ||
        d.source.toLowerCase().includes(q),
    );
  }, [drafts, searchQuery]);

  useEffect(() => {
    setPage(1);
  }, [searchQuery, drafts.length]);

  const safePage = Math.min(page, Math.max(1, Math.ceil(filteredDrafts.length / ADMIN_PAGE_SIZE)));
  const pageDrafts = useMemo(() => {
    const start = (safePage - 1) * ADMIN_PAGE_SIZE;
    return filteredDrafts.slice(start, start + ADMIN_PAGE_SIZE);
  }, [filteredDrafts, safePage]);

  return (
    <div className="rounded-2xl border border-[#DCE6F5] bg-white p-5 sm:p-6 space-y-4">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <div className="h-9 w-9 rounded-xl bg-[#EBF3FF] text-[#0F62FE] flex items-center justify-center shrink-0">
            <Inbox className="h-4.5 w-4.5" />
          </div>
          <div>
            <h3 className="text-[15.5px] font-bold text-[#0F1E3A]">
              Telegramdan kelganlar ({filteredDrafts.length})
            </h3>
            <p className="text-[12px] text-[#5B6B82]">
              Admin botga forward qilingan Quiz va savol matnlari bu yerda qoralama sifatida yig‘iladi.
            </p>
          </div>
        </div>

        {drafts.length > 0 && (
          <label className="relative block w-full sm:w-64">
            <Search className="w-3.5 h-3.5 text-[#64748B] absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Savol, muallif yoki manba..."
              className="w-full h-9 pl-8 pr-3 rounded-xl border border-[#D4E0F0] bg-[#F8FAFD] text-[12.5px] text-[#0F1E3A]"
            />
          </label>
        )}
      </div>

      {filteredDrafts.length === 0 ? (
        <div className="py-8 text-center text-[13px] text-[#6C7E98] rounded-xl border border-dashed border-[#D4E0F0]">
          {drafts.length === 0
            ? 'Hozircha yangi qoralamalar yo‘q.'
            : 'Qidiruv bo‘yicha qoralama topilmadi.'}
        </div>
      ) : (
        <div className="space-y-3">
          {pageDrafts.map((d) => (
            <div
              key={d.id}
              className="rounded-xl border border-[#E2EAF5] bg-[#FAFCFF] p-4 flex flex-col lg:flex-row lg:items-center justify-between gap-3"
            >
              <div className="min-w-0 flex-1">
                <div className="text-[11px] font-bold text-[#5B6B82] uppercase">
                  {d.source} · {d.fromName} · {new Date(d.createdAt).toLocaleString('uz-UZ')}
                </div>
                <div className="text-[13.5px] font-bold text-[#0F1E3A] mt-1">{d.prompt}</div>
                <div className="text-[12px] text-[#475569] mt-1">
                  {d.options.map((opt, idx) => (
                    <span key={idx} className={`mr-3 ${idx === d.correctIndex ? 'font-bold text-[#15803D]' : ''}`}>
                      {LETTERS[idx]}) {opt}
                    </span>
                  ))}
                </div>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                <button
                  type="button"
                  onClick={() => onApproveDraft(d)}
                  className="px-3 py-1.5 rounded-lg bg-[#16A34A] text-white text-[12px] font-semibold hover:bg-[#15803D] cursor-pointer"
                >
                  Bazaga qo‘shish
                </button>
                <button
                  type="button"
                  onClick={() => onDeleteDraft(d.id)}
                  className="h-8 w-8 inline-flex items-center justify-center rounded-lg border border-[#E2EAF5] text-[#7C8EA8] hover:text-[#DC2626] cursor-pointer"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                </button>
              </div>
            </div>
          ))}

          <AdminPagination
            page={safePage}
            totalItems={filteredDrafts.length}
            onPageChange={setPage}
            itemLabel="ta qoralama"
          />
        </div>
      )}
    </div>
  );
}
