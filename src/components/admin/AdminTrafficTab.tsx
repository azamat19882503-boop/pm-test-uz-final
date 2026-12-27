import { BarChart3, Eye, Flame, Globe2, RefreshCw, UserCheck, Users } from 'lucide-react';
import type { TrafficRange, TrafficSummary } from './types';

interface AdminTrafficTabProps {
  traffic: TrafficSummary | null;
  range: TrafficRange;
  loading: boolean;
  onChangeRange: (next: TrafficRange) => void;
  onRefresh: () => void;
}

const RANGE_OPTIONS: Array<{ id: TrafficRange; label: string }> = [
  { id: 'today', label: 'Bugun' },
  { id: '7d', label: 'Oxirgi 7 kun' },
  { id: 'all', label: 'Barcha vaqt' },
];

export function AdminTrafficTab({
  traffic,
  range,
  loading,
  onChangeRange,
  onRefresh,
}: AdminTrafficTabProps) {
  const totalViews = traffic?.totalViews ?? 0;
  const rangeViews = traffic?.rangeViews ?? 0;
  const todayViews = traffic?.todayViews ?? 0;
  const todayUnique = traffic?.todayUnique ?? 0;
  const allUnique = traffic?.allUnique ?? 0;
  const topSection = traffic?.topSection;
  const sections = traffic?.sections ?? [];

  return (
    <div className="rounded-2xl border border-[#DCE6F5] bg-white p-5 sm:p-6 shadow-[0_2px_10px_rgba(20,40,80,0.03)]">
      {/* Header row */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 mb-5">
        <div className="flex items-start gap-3">
          <div className="h-10 w-10 shrink-0 rounded-xl bg-[#0F62FE] text-white flex items-center justify-center shadow-xs">
            <BarChart3 className="h-5 w-5" />
          </div>
          <div>
            <h2 className="text-[17px] font-bold text-[#0F1E3A] leading-tight">
              Tashriflar va Faollik Statistikasi
            </h2>
            <p className="text-[13px] text-[#5B6B82] mt-0.5">
              O‘quvchi va ota-onalar faolligi bo‘yicha jonli hisobot (faqat administratorlar uchun).
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="inline-flex rounded-xl border border-[#D4E0F0] bg-[#F4F8FD] p-1">
            {RANGE_OPTIONS.map((opt) => (
              <button
                key={opt.id}
                type="button"
                onClick={() => onChangeRange(opt.id)}
                className={`px-3 py-1.5 rounded-lg text-[12px] font-semibold transition-colors cursor-pointer ${
                  range === opt.id
                    ? 'bg-[#0F62FE] text-white shadow-xs'
                    : 'text-[#3B4C66] hover:text-[#0F1E3A]'
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>
          <button
            type="button"
            onClick={onRefresh}
            disabled={loading}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-[#D4E0F0] bg-white hover:bg-[#F4F8FD] text-[12.5px] font-semibold text-[#1A2B4B] transition-colors cursor-pointer disabled:opacity-60"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
            Yangilash
          </button>
        </div>
      </div>

      {/* 5 KPI Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3 mb-6">
        <div className="rounded-xl border border-[#E2EAF5] bg-[#F8FBFF] p-4">
          <div className="flex items-center justify-between mb-2">
            <span className="h-8 w-8 rounded-lg bg-[#E6F0FF] text-[#0F62FE] flex items-center justify-center">
              <Globe2 className="h-4 w-4" />
            </span>
            <span className="text-[11px] font-medium text-[#6C7E98] tabular-nums">
              {range === 'all' ? 'Barchasi' : `${rangeViews} tanlangan`}
            </span>
          </div>
          <div className="text-[26px] font-extrabold text-[#0F1E3A] tabular-nums leading-none">
            {totalViews}
          </div>
          <p className="text-[12px] text-[#5B6B82] mt-1.5">Umumiy ko‘rishlar soni</p>
        </div>

        <div className="rounded-xl border border-[#E2EAF5] bg-[#F8FBFF] p-4">
          <div className="flex items-center justify-between mb-2">
            <span className="h-8 w-8 rounded-lg bg-[#EEF2FF] text-[#4F46E5] flex items-center justify-center">
              <Eye className="h-4 w-4" />
            </span>
          </div>
          <div className="text-[26px] font-extrabold text-[#0F1E3A] tabular-nums leading-none">
            {todayViews}
          </div>
          <p className="text-[12px] text-[#5B6B82] mt-1.5">Bugungi jami sahifa ko‘rishlar</p>
        </div>

        <div className="rounded-xl border border-[#E2EAF5] bg-[#F8FBFF] p-4">
          <div className="flex items-center justify-between mb-2">
            <span className="h-8 w-8 rounded-lg bg-[#E0F2FE] text-[#0284C7] flex items-center justify-center">
              <UserCheck className="h-4 w-4" />
            </span>
          </div>
          <div className="text-[26px] font-extrabold text-[#0F1E3A] tabular-nums leading-none">
            {todayUnique}
          </div>
          <p className="text-[12px] text-[#5B6B82] mt-1.5">Bugungi noyob foydalanuvchilar</p>
        </div>

        <div className="rounded-xl border border-[#E2EAF5] bg-[#F8FBFF] p-4">
          <div className="flex items-center justify-between mb-2">
            <span className="h-8 w-8 rounded-lg bg-[#E6F7EE] text-[#15803D] flex items-center justify-center">
              <Users className="h-4 w-4" />
            </span>
          </div>
          <div className="text-[26px] font-extrabold text-[#0F1E3A] tabular-nums leading-none">
            {allUnique}
          </div>
          <p className="text-[12px] text-[#5B6B82] mt-1.5">Jami noyob foydalanuvchilar</p>
        </div>

        <div className="rounded-xl border border-[#E2EAF5] bg-[#F8FBFF] p-4">
          <div className="flex items-center justify-between mb-2">
            <span className="h-8 w-8 rounded-lg bg-[#FEF3C7] text-[#D97706] flex items-center justify-center">
              <Flame className="h-4 w-4" />
            </span>
            <span className="text-[11px] font-medium text-[#6C7E98] tabular-nums">
              {topSection ? `${topSection.views} ta tashrif` : '—'}
            </span>
          </div>
          <div className="text-[16px] font-bold text-[#0F1E3A] truncate leading-snug">
            {topSection ? topSection.label : 'Hozircha yo‘q'}
          </div>
          <p className="text-[12px] text-[#5B6B82] mt-1">Eng ommabop bo‘lim</p>
        </div>
      </div>

      {/* Section breakdown table */}
      <div className="rounded-xl border border-[#E2EAF5] overflow-hidden">
        <div className="flex flex-wrap items-center justify-between gap-2 px-4 py-3 bg-[#F6F9FD] border-b border-[#E2EAF5]">
          <span className="text-[13px] font-bold text-[#0F1E3A]">
            Bo‘limlar bo‘yicha batafsil jadval
          </span>
          <span className="text-[12px] text-[#5B6B82] tabular-nums">
            Tanlangan davrdagi ko‘rishlar: {rangeViews}
          </span>
        </div>

        {sections.length === 0 ? (
          <div className="py-10 px-4 text-center text-[13px] text-[#6C7E98]">
            Hozircha bu davr uchun tashriflar qayd etilmagan. Sayt sahifalari ochilishi bilan bu yerda jonli statistika paydo bo‘ladi.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse min-w-[640px]">
              <thead>
                <tr className="border-b border-[#E9EFF8] text-[10.5px] font-bold uppercase tracking-wider text-[#6C7E98] bg-white">
                  <th className="py-3 px-4">Bo‘lim nomi</th>
                  <th className="py-3 px-4 text-right">Bugungi noyob</th>
                  <th className="py-3 px-4 text-right">Jami noyob</th>
                  <th className="py-3 px-4 text-right">Umumiy tashriflar</th>
                  <th className="py-3 px-4 w-48">Ulush (%)</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#EEF3FA] text-[13px]">
                {sections.map((sec) => (
                  <tr key={sec.path} className="hover:bg-[#F9FBFE] transition-colors">
                    <td className="py-3 px-4">
                      <div className="font-semibold text-[#0F1E3A]">{sec.label}</div>
                      <div className="text-[11px] font-mono text-[#7C8EA8]">{sec.path}</div>
                    </td>
                    <td className="py-3 px-4 text-right font-bold tabular-nums text-[#0F1E3A]">
                      {sec.todayUnique}
                    </td>
                    <td className="py-3 px-4 text-right font-bold tabular-nums text-[#0F1E3A]">
                      {sec.totalUnique}
                    </td>
                    <td className="py-3 px-4 text-right font-extrabold tabular-nums text-[#0F1E3A]">
                      {sec.totalViews}
                    </td>
                    <td className="py-3 px-4">
                      <div className="flex items-center gap-2.5">
                        <div className="flex-1 h-2 rounded-full bg-[#E8EEF7] overflow-hidden">
                          <div
                            className="h-full rounded-full bg-[#0F62FE] transition-all"
                            style={{ width: `${Math.max(2, Math.min(100, sec.sharePercent))}%` }}
                          />
                        </div>
                        <span className="w-9 text-right text-[12px] font-semibold tabular-nums text-[#3B4C66]">
                          {sec.sharePercent}%
                        </span>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}
