import { useMemo, useState } from 'react';
import { Bell, BellOff } from 'lucide-react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import type { Question } from '../../types.ts';
import { SUBJECT_LABELS } from '../../lib/gamification.ts';
import { computeCurriculumSummary, STAGE_DEFINITIONS } from '../../lib/curriculum.ts';
import { WEEKLY_ACTIVITY_DATA } from '../../lib/seedData.ts';
import { AdminTrafficTab } from './AdminTrafficTab.tsx';
import type { TrafficRange, TrafficSummary } from './types.ts';

export interface AdminStatsSummary {
  totalQuestions: number;
  totalAttempts: number;
  avgAccuracy: number;
  hardestSubject: string;
  subjectChartData: Array<{ fan: string; xatoFoizi: number; savollar: number }>;
  hardest: Array<Question & { errorRate: number }>;
}

interface AdminAnalyticsTabProps {
  questions: Question[];
  stats: AdminStatsSummary;
  traffic: TrafficSummary | null;
  trafficRange: TrafficRange;
  loading: boolean;
  liveActivityEnabled?: boolean;
  onToggleLiveActivity?: (nextEnabled: boolean) => Promise<void>;
  onChangeRange: (range: TrafficRange) => void;
  onRefresh: () => void;
}

export function AdminAnalyticsTab({
  questions,
  stats,
  traffic,
  trafficRange,
  loading,
  liveActivityEnabled = true,
  onToggleLiveActivity,
  onChangeRange,
  onRefresh,
}: AdminAnalyticsTabProps) {
  const curriculumSummary = useMemo(() => computeCurriculumSummary(questions), [questions]);
  const [togglingLive, setTogglingLive] = useState(false);

  const handleToggleLive = async () => {
    if (!onToggleLiveActivity || togglingLive) return;
    setTogglingLive(true);
    try {
      await onToggleLiveActivity(!liveActivityEnabled);
    } finally {
      setTogglingLive(false);
    }
  };

  return (
    <div className="space-y-6">
      {onToggleLiveActivity && (
        <div className="card-soft rounded-2xl p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-start gap-3">
            <div
              className={`h-10 w-10 rounded-xl flex items-center justify-center shrink-0 ${
                liveActivityEnabled
                  ? 'bg-[#E6F7EE] text-[#15803D]'
                  : 'bg-[#F1F5F9] text-[#64748B]'
              }`}
            >
              {liveActivityEnabled ? <Bell className="h-5 w-5" /> : <BellOff className="h-5 w-5" />}
            </div>
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <h3 className="text-[14.5px] font-bold text-[#0F1E3A]">
                  Jonli faollik bildirishnomalari
                </h3>
                <span
                  className={`px-2 py-0.5 rounded-md text-[11px] font-bold ${
                    liveActivityEnabled
                      ? 'bg-[#E6F7EE] text-[#15803D]'
                      : 'bg-[#F1F5F9] text-[#475569]'
                  }`}
                >
                  {liveActivityEnabled ? 'Yoqilgan' : 'O‘chirilgan'}
                </span>
              </div>
              <p className="text-[12px] text-[#5B6B82] mt-0.5">
                Faqat Firestore bazasidagi haqiqiy natijalarni (ismi bilan, maxfiy ma’lumotsiz) ko‘rsatadi. Agar yangi natija bo‘lmasa, popup chiqmaydi.
              </p>
            </div>
          </div>
          <button
            type="button"
            role="switch"
            aria-checked={liveActivityEnabled}
            disabled={togglingLive}
            onClick={() => void handleToggleLive()}
            className={`inline-flex items-center justify-center gap-2 px-4 py-2 rounded-xl text-[12.5px] font-bold cursor-pointer transition-colors disabled:opacity-60 shrink-0 ${
              liveActivityEnabled
                ? 'border border-[#FECACA] bg-[#FEF2F2] text-[#B91C1C] hover:bg-[#FEE2E2]'
                : 'bg-[#16A34A] text-white hover:bg-[#15803D]'
            }`}
          >
            {togglingLive
              ? 'Saqlanmoqda...'
              : liveActivityEnabled
                ? 'O‘chirib qo‘yish'
                : 'Yoqish'}
          </button>
        </div>
      )}

      <AdminTrafficTab
        traffic={traffic}
        range={trafficRange}
        loading={loading}
        onChangeRange={onChangeRange}
        onRefresh={onRefresh}
      />

      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="card-soft rounded-2xl p-5">
          <p className="text-xs font-medium text-slate-500">Faol savollar soni</p>
          <p className="font-mono tabular-nums text-2xl sm:text-3xl font-semibold text-[#2563EB] mt-1">
            {stats.totalQuestions}
          </p>
        </div>
        <div className="card-soft rounded-2xl p-5">
          <p className="text-xs font-medium text-slate-500">Jami urinishlar</p>
          <p className="font-mono tabular-nums text-2xl sm:text-3xl font-semibold text-[#10203A] mt-1">
            {stats.totalAttempts.toLocaleString('uz-UZ')}
          </p>
        </div>
        <div className="card-soft rounded-2xl p-5">
          <p className="text-xs font-medium text-slate-500">O‘rtacha aniqlik</p>
          <p className="font-mono tabular-nums text-2xl sm:text-3xl font-semibold text-[#059669] mt-1">
            {stats.avgAccuracy}%
          </p>
        </div>
        <div className="card-soft rounded-2xl p-5">
          <p className="text-xs font-medium text-slate-500">Eng ko‘p xato qilingan fan</p>
          <p className="text-base font-bold text-[#EA580C] mt-2 truncate">
            {stats.hardestSubject}
          </p>
        </div>
      </div>

      {/* Curriculum Distribution Overview */}
      <div className="card-soft rounded-3xl p-6 sm:p-7 space-y-5">
        <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3">
          <div>
            <h2 className="font-display text-lg font-bold text-[#10203A]">
              O‘quv dasturi bo‘yicha taqsimot ({curriculumSummary.total} ta savol)
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              3 bosqich · 9 oy · 36 hafta · {curriculumSummary.coreCount} asosiy haftalik +{' '}
              {curriculumSummary.extraCount} qo‘shimcha
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-slate-600 tabular-nums">
            <span>
              Oson:{' '}
              <strong className="font-mono text-[#10203A]">
                {curriculumSummary.byDifficulty.oson}
              </strong>
            </span>
            <span>
              O‘rta:{' '}
              <strong className="font-mono text-[#10203A]">
                {curriculumSummary.byDifficulty.orta}
              </strong>
            </span>
            <span>
              Qiyin:{' '}
              <strong className="font-mono text-[#10203A]">
                {curriculumSummary.byDifficulty.qiyin}
              </strong>
            </span>
            <span className="text-slate-300">|</span>
            <span>
              Bepul:{' '}
              <strong className="font-mono text-[#059669]">{curriculumSummary.freeCount}</strong>
            </span>
            <span>
              PRO:{' '}
              <strong className="font-mono text-[#2563EB]">{curriculumSummary.proCount}</strong>
            </span>
            <span>
              Haftalik sinov:{' '}
              <strong className="font-mono text-[#D97706]">{curriculumSummary.mockCount}</strong>
            </span>
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          {STAGE_DEFINITIONS.map((stDef) => {
            const stStats = curriculumSummary.byStage[stDef.stage];
            const tintCls =
              stDef.stage === 1
                ? 'bg-[#EFF6FF]'
                : stDef.stage === 2
                  ? 'bg-[#F0FDFA]'
                  : 'bg-[#FFFBEB]';
            const numCls =
              stDef.stage === 1
                ? 'text-[#2563EB]'
                : stDef.stage === 2
                  ? 'text-[#0D9488]'
                  : 'text-[#D97706]';
            return (
              <div key={stDef.stage} className={`p-5 rounded-2xl ${tintCls} space-y-2`}>
                <div className="flex items-center justify-between gap-2">
                  <span className="text-sm font-bold text-[#10203A]">{stDef.title}</span>
                  <span className={`font-mono tabular-nums text-xs font-bold ${numCls}`}>
                    {stStats.total} ta
                  </span>
                </div>
                <p className="text-[11px] font-mono text-slate-600">{stDef.subtitle}</p>
                <p className="text-xs text-slate-700 tabular-nums">
                  Mat: {stStats.bySubject.matematika} · Man: {stStats.bySubject.mantiq} · Ing:{' '}
                  {stStats.bySubject.ingliz_tili}
                </p>
                <p className="text-[11px] text-slate-500 tabular-nums">
                  {stStats.core} asosiy{stStats.extra > 0 ? ` + ${stStats.extra} qo‘shimcha` : ''} ·{' '}
                  {stStats.free} bepul
                </p>
              </div>
            );
          })}
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <div className="lg:col-span-7 card-soft rounded-3xl p-6">
          <div className="mb-5">
            <h2 className="font-display text-lg font-bold text-[#10203A]">
              Haftalik sessiyalar va faollik
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Oxirgi 7 kundagi 15-daqiqalik mikro-sessiyalar dinamikasi
            </p>
          </div>
          <div className="h-[260px] w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart
                data={WEEKLY_ACTIVITY_DATA}
                margin={{ top: 8, right: 8, left: -16, bottom: 0 }}
              >
                <CartesianGrid strokeDasharray="3 3" stroke="#E6EEF7" vertical={false} />
                <XAxis
                  dataKey="kun"
                  tick={{ fill: '#64748B', fontSize: 12 }}
                  axisLine={false}
                  tickLine={false}
                />
                <YAxis
                  tick={{ fill: '#64748B', fontSize: 12 }}
                  axisLine={false}
                  tickLine={false}
                />
                <Tooltip
                  contentStyle={{
                    backgroundColor: '#FFFFFF',
                    border: '1px solid #DDE6F2',
                    borderRadius: 12,
                    fontSize: 12,
                  }}
                />
                <Bar dataKey="sessiyalar" name="Sessiyalar" fill="#2563EB" radius={[8, 8, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>

        <div className="lg:col-span-5 card-soft rounded-3xl p-6">
          <div className="mb-5">
            <h2 className="font-display text-lg font-bold text-[#10203A]">
              Fanlar boʻyicha xato ulushi (%)
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Tushuntirishlarni kuchaytirish uchun ustuvor fanlar
            </p>
          </div>
          <div className="h-[260px] w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart
                data={stats.subjectChartData}
                margin={{ top: 8, right: 8, left: -16, bottom: 0 }}
              >
                <CartesianGrid strokeDasharray="3 3" stroke="#E6EEF7" vertical={false} />
                <XAxis
                  dataKey="fan"
                  tick={{ fill: '#64748B', fontSize: 12 }}
                  axisLine={false}
                  tickLine={false}
                />
                <YAxis
                  domain={[0, 100]}
                  tick={{ fill: '#64748B', fontSize: 12 }}
                  axisLine={false}
                  tickLine={false}
                />
                <Tooltip
                  contentStyle={{
                    backgroundColor: '#FFFFFF',
                    border: '1px solid #DDE6F2',
                    borderRadius: 12,
                    fontSize: 12,
                  }}
                />
                <Bar dataKey="xatoFoizi" name="Xato foizi (%)" fill="#EA580C" radius={[8, 8, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>
      </div>

      {/* Hardest Questions Table */}
      <div className="card-soft rounded-3xl overflow-hidden">
        <div className="px-6 py-4 border-b border-[#DDE6F2]">
          <h2 className="font-display text-lg font-bold text-[#10203A]">
            Eng ko‘p xato qilinayotgan savollar
          </h2>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="bg-slate-50 text-xs text-slate-500 border-b border-slate-200">
              <tr>
                <th className="text-left font-medium px-6 py-3">Savol va mavzu</th>
                <th className="text-left font-medium px-4 py-3 whitespace-nowrap">Fan</th>
                <th className="text-right font-medium px-4 py-3 whitespace-nowrap">Urinish</th>
                <th className="text-right font-medium px-6 py-3 whitespace-nowrap">Xato ulushi</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {stats.hardest.map((item) => (
                <tr key={item.id} className="hover:bg-slate-50/70">
                  <td className="px-6 py-3.5 max-w-md">
                    <p className="font-medium text-[#0F1B2D] truncate">{item.prompt}</p>
                    <p className="text-xs text-slate-500 mt-0.5">
                      {item.topic} · {item.week}-hafta
                    </p>
                  </td>
                  <td className="px-4 py-3.5 text-slate-600 whitespace-nowrap">
                    {SUBJECT_LABELS[item.subject]}
                  </td>
                  <td className="px-4 py-3.5 text-right font-mono tabular-nums text-slate-600">
                    {item.totalAttempts}
                  </td>
                  <td className="px-6 py-3.5 text-right font-mono tabular-nums font-semibold text-[#B91C1C]">
                    {item.errorRate}%
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
