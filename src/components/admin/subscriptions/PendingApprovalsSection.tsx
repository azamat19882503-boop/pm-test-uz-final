import { useEffect, useMemo, useState } from 'react';
import { CheckCircle2, CloudUpload, Search, Send, XCircle } from 'lucide-react';
import type { PendingApprovalItem } from '../types';
import { ADMIN_PAGE_SIZE, AdminPagination } from '../AdminPagination.tsx';
import { formatDateTime, isLikelyFirestoreUid, PLAN_LABELS } from './subscriptionHelpers.ts';

interface PendingApprovalsSectionProps {
  approvals: PendingApprovalItem[];
  busy: boolean;
  onApprove: (item: PendingApprovalItem) => Promise<void>;
  onReject: (item: PendingApprovalItem) => Promise<void>;
  onSyncFirestore?: (item: PendingApprovalItem) => Promise<void>;
}

export function PendingApprovalsSection({
  approvals,
  busy,
  onApprove,
  onReject,
  onSyncFirestore,
}: PendingApprovalsSectionProps) {
  const [filter, setFilter] = useState<'all' | 'pending' | 'approved' | 'rejected'>('all');
  const [query, setQuery] = useState('');
  const [page, setPage] = useState(1);

  const counts = useMemo(() => {
    const pending = approvals.filter((a) => a.status === 'pending').length;
    const approved = approvals.filter((a) => a.status === 'approved').length;
    const rejected = approvals.filter((a) => a.status === 'rejected').length;
    return { pending, approved, rejected };
  }, [approvals]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return approvals
      .filter((a) => (filter === 'all' ? true : a.status === filter))
      .filter((a) => {
        if (!q) return true;
        return (
          a.fullName.toLowerCase().includes(q) ||
          a.userId.toLowerCase().includes(q) ||
          a.telegramChatId.toLowerCase().includes(q) ||
          (a.username || '').toLowerCase().includes(q)
        );
      })
      .sort((a, b) => {
        const aPend = a.status === 'pending' ? 1 : 0;
        const bPend = b.status === 'pending' ? 1 : 0;
        if (aPend !== bPend) return bPend - aPend;
        return b.updatedAt - a.updatedAt;
      });
  }, [approvals, filter, query]);

  useEffect(() => {
    setPage(1);
  }, [filter, query]);

  const safePage = Math.min(page, Math.max(1, Math.ceil(filtered.length / ADMIN_PAGE_SIZE)));
  const pageItems = useMemo(() => {
    const start = (safePage - 1) * ADMIN_PAGE_SIZE;
    return filtered.slice(start, start + ADMIN_PAGE_SIZE);
  }, [filtered, safePage]);

  if (approvals.length === 0) {
    return null;
  }

  return (
    <div className="rounded-2xl border border-[#BFDBFE] bg-gradient-to-br from-[#F8FBFF] to-white p-5 sm:p-6 space-y-4">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
        <div>
          <h3 className="text-[16px] font-bold text-[#0F1E3A] flex items-center gap-2">
            <Send className="w-4 h-4 text-[#2563EB]" />
            <span>Telegram botdan kelgan obuna so‘rovlari ({filtered.length})</span>
          </h3>
          <p className="text-[12px] text-[#5B6B82] mt-0.5">
            Saytdan Telegram botga o‘tgan foydalanuvchilarni shu yerning o‘zidan 1 tugma bilan tasdiqlab, Firestore bazasiga sinxronlashingiz mumkin.
          </p>
        </div>
        {counts.pending > 0 && (
          <span className="inline-flex items-center px-3 py-1 rounded-lg bg-[#FEF3C7] border border-[#FDE68A] text-[#B45309] text-[12px] font-bold w-fit shrink-0">
            {counts.pending} ta kutilmoqda
          </span>
        )}
      </div>

      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
        <div className="flex flex-wrap gap-1.5">
          {(
            [
              { id: 'all', label: 'Barchasi', count: approvals.length },
              { id: 'pending', label: 'Kutilmoqda', count: counts.pending },
              { id: 'approved', label: 'Tasdiqlangan', count: counts.approved },
              { id: 'rejected', label: 'Rad etilgan', count: counts.rejected },
            ] as const
          ).map((tab) => {
            const active = filter === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => setFilter(tab.id)}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-[12px] font-semibold border transition-colors cursor-pointer ${
                  active
                    ? tab.id === 'pending'
                      ? 'bg-[#D97706] border-[#D97706] text-white'
                      : 'bg-[#0F62FE] border-[#0F62FE] text-white'
                    : 'bg-white border-[#DCE6F5] text-[#334155] hover:bg-[#EFF6FF]'
                }`}
              >
                <span>{tab.label}</span>
                <span
                  className={`px-1.5 py-0.5 rounded-md text-[10.5px] font-bold tabular-nums ${
                    active ? 'bg-white/20 text-white' : 'bg-[#F1F5F9] text-[#475569]'
                  }`}
                >
                  {tab.count}
                </span>
              </button>
            );
          })}
        </div>

        <label className="relative block w-full lg:w-64">
          <Search className="w-3.5 h-3.5 text-[#64748B] absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Ism, User ID, Telegram ID..."
            className="w-full h-9 pl-8 pr-3 rounded-xl border border-[#D4E0F0] bg-white text-[12.5px] text-[#0F1E3A]"
          />
        </label>
      </div>

      {filtered.length === 0 ? (
        <div className="py-8 text-center text-[13px] text-[#6C7E98] rounded-xl border border-dashed border-[#D4E0F0] bg-white">
          Tanlangan filtr bo‘yicha Telegram so‘rovlari topilmadi.
        </div>
      ) : (
        <div className="space-y-2">
          <div className="overflow-x-auto rounded-xl border border-[#DCE6F5] bg-white">
            <table className="w-full text-left border-collapse min-w-[780px]">
              <thead className="bg-[#F6F9FD] border-b border-[#E2EAF5] text-[11px] font-bold text-[#5B6B82]">
                <tr>
                  <th className="py-3 px-4">Foydalanuvchi</th>
                  <th className="py-3 px-4">Tarif va Holat</th>
                  <th className="py-3 px-4">Muddat / Izoh</th>
                  <th className="py-3 px-4 text-right">Amallar</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#EEF3FA] text-[13px]">
                {pageItems.map((item) => {
                  const statusCls =
                    item.status === 'approved'
                      ? 'bg-[#E6F7EE] text-[#15803D] border-[#B7E4C7]'
                      : item.status === 'pending'
                        ? 'bg-[#FEF3C7] text-[#B45309] border-[#FDE68A]'
                        : 'bg-[#FEE2E2] text-[#B91C1C] border-[#FECACA]';
                  const statusLabel =
                    item.status === 'approved'
                      ? 'Tasdiqlangan'
                      : item.status === 'pending'
                        ? 'Kutilmoqda'
                        : 'Rad etilgan';
                  const endDateText = item.subscriptionEndDate
                    ? new Date(item.subscriptionEndDate).toLocaleDateString('uz-UZ', {
                        day: '2-digit',
                        month: '2-digit',
                        year: 'numeric',
                      })
                    : '—';

                  return (
                    <tr
                      key={item.userId}
                      className={item.status === 'pending' ? 'bg-[#FFFBEB]/60' : 'hover:bg-[#F9FBFE]'}
                    >
                      <td className="py-3 px-4 align-top">
                        <div className="font-bold text-[#0F1E3A]">
                          {item.fullName} {item.username ? `(@${item.username})` : ''}
                        </div>
                        <div className="text-[11px] font-mono text-[#475569] mt-0.5 break-all">
                          User ID: {item.userId}
                        </div>
                        <div className="text-[11px] text-[#64748B] mt-0.5">
                          {item.telegramChatId ? `TG Chat ID: ${item.telegramChatId}` : 'Sayt orqali chek'} · {formatDateTime(item.updatedAt)}
                        </div>
                      </td>
                      <td className="py-3 px-4 align-top">
                        <span className={`inline-flex px-2.5 py-0.5 rounded-lg border text-[11px] font-semibold ${statusCls}`}>
                          {statusLabel}
                        </span>
                        <div className="text-[12px] font-bold text-[#0F1E3A] mt-1">
                          {PLAN_LABELS[item.plan]}
                        </div>
                      </td>
                      <td className="py-3 px-4 align-top text-[12px] text-[#334155]">
                        <div>
                          Tugash sanasi: <strong>{endDateText}</strong>
                        </div>
                        {item.receiptNote && (
                          <div className="text-[11px] text-[#64748B] mt-0.5">{item.receiptNote}</div>
                        )}
                      </td>
                      <td className="py-3 px-4 align-top text-right">
                        <div className="inline-flex flex-wrap justify-end gap-1.5">
                          {item.status !== 'approved' && (
                            <button
                              type="button"
                              disabled={busy}
                              onClick={() => void onApprove(item)}
                              className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-[#16A34A] hover:bg-[#15803D] text-white text-[11.5px] font-bold cursor-pointer disabled:opacity-60"
                            >
                              <CheckCircle2 className="h-3.5 w-3.5" />
                              <span>Tasdiqlash ({item.days} kun)</span>
                            </button>
                          )}
                          {item.status === 'pending' && (
                            <button
                              type="button"
                              disabled={busy}
                              onClick={() => void onReject(item)}
                              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-[#FECACA] bg-[#FEF2F2] text-[#DC2626] text-[11.5px] font-semibold cursor-pointer disabled:opacity-60"
                            >
                              <XCircle className="h-3.5 w-3.5" />
                              <span>Rad etish</span>
                            </button>
                          )}
                          {(item.status === 'approved' || item.status === 'rejected') &&
                            onSyncFirestore &&
                            isLikelyFirestoreUid(item.userId) && (
                            <button
                              type="button"
                              disabled={busy}
                              onClick={() => void onSyncFirestore(item)}
                              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-[#BFDBFE] bg-[#EFF6FF] hover:bg-[#DBEAFE] text-[#1D4ED8] text-[11.5px] font-semibold cursor-pointer disabled:opacity-60"
                            >
                              <CloudUpload className="h-3.5 w-3.5" />
                              <span>Firestore ga yozish</span>
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>

          <AdminPagination
            page={safePage}
            totalItems={filtered.length}
            onPageChange={setPage}
            itemLabel="ta so‘rov"
          />
        </div>
      )}
    </div>
  );
}
