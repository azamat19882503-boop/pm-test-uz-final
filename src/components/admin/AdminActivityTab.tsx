import { useMemo, useState } from 'react';
import {
  Activity,
  Clock,
  RefreshCw,
  Search,
  UserCheck,
  UserMinus,
  Users,
  X,
} from 'lucide-react';
import type { VisitorItem } from './types';

interface AdminActivityTabProps {
  visitors: VisitorItem[];
  loading: boolean;
  onRefresh: () => void;
}

type FilterKey = 'all' | 'guest' | 'active' | 'pending_expired' | 'demo';

function formatTime(ts: number): string {
  const d = new Date(ts);
  const yyyy = d.getFullYear();
  const mm = String(d.getMonth() + 1).padStart(2, '0');
  const dd = String(d.getDate()).padStart(2, '0');
  const hh = String(d.getHours()).padStart(2, '0');
  const mi = String(d.getMinutes()).padStart(2, '0');
  return `${yyyy}-${mm}-${dd} ${hh}:${mi}`;
}

export function AdminActivityTab({ visitors, loading, onRefresh }: AdminActivityTabProps) {
  const [search, setSearch] = useState('');
  const [filter, setFilter] = useState<FilterKey>('all');
  const [selected, setSelected] = useState<VisitorItem | null>(null);

  const todayStart = useMemo(() => {
    const d = new Date();
    d.setHours(0, 0, 0, 0);
    return d.getTime();
  }, []);

  const stats = useMemo(() => {
    const total = visitors.length;
    const todayActive = visitors.filter((v) => v.lastSeen >= todayStart).length;
    const guests = visitors.filter((v) => v.subscriberStatus === 'guest').length;
    const active = visitors.filter((v) => v.subscriberStatus === 'active').length;
    const pendingExpired = visitors.filter(
      (v) => v.subscriberStatus === 'pending' || v.subscriberStatus === 'expired',
    ).length;
    const demoUsers = visitors.filter((v) => v.demoCount > 0 || v.examCount > 0).length;
    const totalActions = visitors.reduce((acc, v) => acc + v.history.length, 0);
    return { total, todayActive, guests, active, pendingExpired, demoUsers, totalActions };
  }, [visitors, todayStart]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return visitors.filter((v) => {
      if (filter === 'guest' && v.subscriberStatus !== 'guest') return false;
      if (filter === 'active' && v.subscriberStatus !== 'active') return false;
      if (
        filter === 'pending_expired' &&
        v.subscriberStatus !== 'pending' &&
        v.subscriberStatus !== 'expired'
      ) {
        return false;
      }
      if (filter === 'demo' && v.demoCount === 0 && v.examCount === 0) return false;

      if (!q) return true;
      return (
        v.displayName.toLowerCase().includes(q) ||
        v.telegramId.toLowerCase().includes(q) ||
        v.visitorId.toLowerCase().includes(q) ||
        v.device.toLowerCase().includes(q)
      );
    });
  }, [visitors, filter, search]);

  const filterChips: Array<{ id: FilterKey; label: string; count: number }> = [
    { id: 'all', label: 'Hammasi', count: stats.total },
    { id: 'guest', label: 'Obunasiz mehmonlar', count: stats.guests },
    { id: 'active', label: 'Faol obunachilar', count: stats.active },
    { id: 'pending_expired', label: 'Kutilmoqda / Tugagan', count: stats.pendingExpired },
    { id: 'demo', label: 'Demo ishlaganlar', count: stats.demoUsers },
  ];

  return (
    <div className="rounded-2xl border border-[#DCE6F5] bg-white p-5 sm:p-6 shadow-[0_2px_10px_rgba(20,40,80,0.03)]">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 mb-5">
        <div className="flex items-start gap-3">
          <div className="h-10 w-10 shrink-0 rounded-xl bg-[#0F62FE] text-white flex items-center justify-center">
            <Activity className="h-5 w-5" />
          </div>
          <div>
            <h2 className="text-[17px] font-bold text-[#0F1E3A] leading-tight">
              Saytga kirganlar va harakatlar tarixi
            </h2>
            <p className="text-[13px] text-[#5B6B82] mt-0.5">
              Obuna bo‘lmagan mehmonlar hamda faol obunachilar ro‘yxati va qadam-baqadam harakatlar jurnali.
            </p>
          </div>
        </div>
        <button
          type="button"
          onClick={onRefresh}
          disabled={loading}
          className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-[#D4E0F0] bg-white hover:bg-[#F4F8FD] text-[12.5px] font-semibold text-[#1A2B4B] transition-colors cursor-pointer self-start"
        >
          <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
          Yangilash
        </button>
      </div>

      {/* 4 KPI Cards */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 mb-5">
        <div className="rounded-xl border border-[#E2EAF5] bg-[#F8FBFF] p-4">
          <div className="flex items-center justify-between text-[12px] text-[#5B6B82]">
            <span>Jami kirganlar</span>
            <Users className="h-4 w-4 text-[#0F62FE]" />
          </div>
          <div className="text-[26px] font-extrabold text-[#0F1E3A] tabular-nums mt-1">
            {stats.total}
          </div>
          <p className="text-[11.5px] text-[#6C7E98] mt-1">Bugun faol: {stats.todayActive}</p>
        </div>

        <div className="rounded-xl border border-[#E2EAF5] bg-[#F8FBFF] p-4">
          <div className="flex items-center justify-between text-[12px] text-[#5B6B82]">
            <span>Obunasiz mehmonlar</span>
            <UserMinus className="h-4 w-4 text-[#64748B]" />
          </div>
          <div className="text-[26px] font-extrabold text-[#0F1E3A] tabular-nums mt-1">
            {stats.guests}
          </div>
          <p className="text-[11.5px] text-[#6C7E98] mt-1">Hali obuna olmaganlar</p>
        </div>

        <div className="rounded-xl border border-[#E2EAF5] bg-[#F8FBFF] p-4">
          <div className="flex items-center justify-between text-[12px] text-[#5B6B82]">
            <span>Faol obunachilar</span>
            <UserCheck className="h-4 w-4 text-[#16A34A]" />
          </div>
          <div className="text-[26px] font-extrabold text-[#0F1E3A] tabular-nums mt-1">
            {stats.active}
          </div>
          <p className="text-[11.5px] text-[#6C7E98] mt-1">
            Kutilmoqda / tugagan: {stats.pendingExpired}
          </p>
        </div>

        <div className="rounded-xl border border-[#E2EAF5] bg-[#F8FBFF] p-4">
          <div className="flex items-center justify-between text-[12px] text-[#5B6B82]">
            <span>Qayd etilgan harakatlar</span>
            <Activity className="h-4 w-4 text-[#0284C7]" />
          </div>
          <div className="text-[26px] font-extrabold text-[#0F1E3A] tabular-nums mt-1">
            {stats.totalActions}
          </div>
          <p className="text-[11.5px] text-[#6C7E98] mt-1">Sahifa, mashq, imtihon, bot</p>
        </div>
      </div>

      {/* Search + filter row */}
      <div className="flex flex-col lg:flex-row lg:items-center gap-3 mb-4">
        <div className="relative flex-1 max-w-sm">
          <Search className="h-4 w-4 text-[#8595AD] absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Ism, Telegram ID, mehmon kodi..."
            className="w-full pl-9 pr-3 py-2 rounded-xl border border-[#D4E0F0] text-[13px] text-[#0F1E3A] placeholder:text-[#8595AD] focus:outline-none focus:ring-2 focus:ring-[#0F62FE]/25 focus:border-[#0F62FE]"
          />
        </div>
        <div className="flex flex-wrap gap-1.5">
          {filterChips.map((chip) => (
            <button
              key={chip.id}
              type="button"
              onClick={() => setFilter(chip.id)}
              className={`px-3 py-1.5 rounded-xl text-[12px] font-semibold border transition-colors cursor-pointer ${
                filter === chip.id
                  ? 'bg-[#0F62FE] border-[#0F62FE] text-white'
                  : 'bg-white border-[#D4E0F0] text-[#3B4C66] hover:bg-[#F4F8FD]'
              }`}
            >
              {chip.label} ({chip.count})
            </button>
          ))}
        </div>
      </div>

      {/* Visitors Table */}
      <div className="rounded-xl border border-[#E2EAF5] overflow-hidden">
        {filtered.length === 0 ? (
          <div className="py-10 text-center text-[13px] text-[#6C7E98]">
            Tanlangan filtr bo‘yicha tashrifchilar topilmadi.
          </div>
        ) : (
          <div className="overflow-x-auto max-h-[520px] overflow-y-auto">
            <table className="w-full text-left border-collapse min-w-[760px]">
              <thead className="sticky top-0 bg-[#F6F9FD] z-10 border-b border-[#E2EAF5] text-[11px] font-bold text-[#5B6B82]">
                <tr>
                  <th className="py-3 px-4">Foydalanuvchi / Mehmon</th>
                  <th className="py-3 px-4">Obuna holati</th>
                  <th className="py-3 px-4">Ko‘rgan sahifalari va testlar</th>
                  <th className="py-3 px-4">Oxirgi harakat</th>
                  <th className="py-3 px-4 text-right">Tarix</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#EEF3FA] text-[13px]">
                {filtered.map((v) => {
                  const visitedKeys = Object.keys(v.pagesVisited);
                  const previewPaths = visitedKeys.slice(0, 3).join(', ');
                  const extra = visitedKeys.length > 3 ? ` +${visitedKeys.length - 3}` : '';
                  const lastEv = v.history[0];
                  const statusBadge =
                    v.subscriberStatus === 'active'
                      ? { label: 'Faol obuna', cls: 'bg-[#E6F7EE] text-[#15803D] border-[#B7E4C7]' }
                      : v.subscriberStatus === 'pending'
                        ? { label: 'Kutilmoqda', cls: 'bg-[#FEF3C7] text-[#B45309] border-[#FDE68A]' }
                        : v.subscriberStatus === 'expired'
                          ? { label: 'Tugagan', cls: 'bg-[#FEE2E2] text-[#B91C1C] border-[#FECACA]' }
                          : { label: 'Obunasiz mehmon', cls: 'bg-[#F1F5F9] text-[#475569] border-[#E2E8F0]' };

                  return (
                    <tr key={v.visitorId} className="hover:bg-[#F9FBFE]">
                      <td className="py-3 px-4">
                        <div className="font-bold text-[#0F1E3A]">{v.displayName}</div>
                        <div className="text-[11.5px] text-[#6C7E98]">
                          {v.telegramId ? `TG: ${v.telegramId}` : 'Mehmon tashrifi'} · {v.device}
                        </div>
                      </td>
                      <td className="py-3 px-4">
                        <span
                          className={`inline-flex items-center px-2.5 py-1 rounded-lg border text-[11px] font-semibold ${statusBadge.cls}`}
                        >
                          {statusBadge.label}
                        </span>
                      </td>
                      <td className="py-3 px-4">
                        <div className="font-mono text-[12px] text-[#1E293B]">
                          {previewPaths || '/'}
                          {extra}
                        </div>
                        <div className="text-[11.5px] text-[#6C7E98] mt-0.5 tabular-nums">
                          {v.totalPages} sahifa · {v.demoCount} mashq · {v.examCount} imtihon
                        </div>
                      </td>
                      <td className="py-3 px-4">
                        <div className="font-semibold text-[#0F1E3A] truncate max-w-[230px]">
                          {lastEv ? lastEv.label : 'Bosh sahifa'}
                        </div>
                        <div className="text-[11.5px] text-[#6C7E98] tabular-nums">
                          {formatTime(v.lastSeen)}
                        </div>
                      </td>
                      <td className="py-3 px-4 text-right">
                        <button
                          type="button"
                          onClick={() => setSelected(v)}
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-[#D4E0F0] bg-white hover:bg-[#EFF5FF] text-[12px] font-semibold text-[#0F1E3A] cursor-pointer"
                        >
                          <Clock className="h-3.5 w-3.5 text-[#0F62FE]" />
                          Tarix ({v.history.length})
                        </button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* History Modal */}
      {selected && (
        <div
          className="fixed inset-0 z-50 bg-[#0F1E3A]/45 backdrop-blur-xs flex items-center justify-center p-4"
          onClick={() => setSelected(null)}
        >
          <div
            className="w-full max-w-xl max-h-[80vh] flex flex-col rounded-2xl bg-white border border-[#DCE6F5] shadow-xl overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between px-5 py-4 border-b border-[#E6EEF8] bg-[#F8FBFF]">
              <div>
                <h3 className="text-[16px] font-bold text-[#0F1E3A]">{selected.displayName}</h3>
                <p className="text-[12px] text-[#5B6B82]">
                  {selected.device} · {selected.telegramId ? `Telegram ID: ${selected.telegramId}` : 'Mehmon'} · {selected.history.length} ta harakat
                </p>
              </div>
              <button
                type="button"
                onClick={() => setSelected(null)}
                className="h-8 w-8 rounded-lg border border-[#D4E0F0] bg-white flex items-center justify-center text-[#5B6B82] hover:text-[#0F1E3A] cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="flex-1 overflow-y-auto p-5 space-y-2.5">
              {selected.history.map((ev, i) => (
                <div
                  key={`${ev.ts}-${i}`}
                  className="flex items-start justify-between gap-3 rounded-xl border border-[#E6EEF8] bg-[#FAFCFF] px-3.5 py-2.5"
                >
                  <div>
                    <div className="text-[13px] font-semibold text-[#0F1E3A]">{ev.label}</div>
                    <div className="text-[11px] font-mono text-[#6C7E98] mt-0.5">{ev.path}</div>
                  </div>
                  <div className="text-right shrink-0">
                    <span className="inline-block px-2 py-0.5 rounded-md bg-[#EBF3FF] text-[#0F62FE] text-[10.5px] font-bold uppercase">
                      {ev.eventType}
                    </span>
                    <div className="text-[11px] text-[#6C7E98] tabular-nums mt-1">
                      {formatTime(ev.ts)}
                    </div>
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
