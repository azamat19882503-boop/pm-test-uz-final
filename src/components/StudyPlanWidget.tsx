import { useState } from 'react';
import { CalendarDays, CheckCircle2, Circle, Loader2, Sparkles } from 'lucide-react';
import type { IrtLevel, StudyPlanData } from '../types.ts';
import { fetchWithTimeout, readJsonSafe } from '../lib/http.ts';

const STORAGE_KEY = 'pm_ustoz_study_plan_v1';

function loadPlan(): StudyPlanData | null {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    return raw ? (JSON.parse(raw) as StudyPlanData) : null;
  } catch {
    return null;
  }
}

interface StudyPlanWidgetProps {
  studentName: string;
  irtLevel: IrtLevel;
  weakTopics: string[];
}

export function StudyPlanWidget({
  studentName,
  irtLevel,
  weakTopics,
}: StudyPlanWidgetProps) {
  const [daysLeft, setDaysLeft] = useState(60);
  const [dailyMinutes, setDailyMinutes] = useState(30);
  const [plan, setPlan] = useState<StudyPlanData | null>(() => loadPlan());
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  const handleGenerate = async () => {
    setLoading(true);
    setError('');
    try {
      const res = await fetchWithTimeout(
        '/api/ai/study-plan',
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            studentName,
            daysLeft,
            dailyMinutes,
            irtLevel,
            weakTopics,
          }),
        },
        32_000,
      );
      const data = await readJsonSafe<{ plan?: StudyPlanData; error?: string }>(res);
      if (!res.ok || !data?.plan?.days?.length) {
        throw new Error(data?.error || 'O‘quv jadvali tuzib bo‘lmadi. Qayta urinib ko‘ring.');
      }
      const saved: StudyPlanData = {
        summary: data.plan.summary,
        days: data.plan.days,
        daysLeft,
        dailyMinutes,
        createdAt: Date.now(),
        completedDays: [],
      };
      setPlan(saved);
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(saved));
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Xatolik yuz berdi.');
    } finally {
      setLoading(false);
    }
  };

  const toggleDay = (idx: number) => {
    if (!plan) return;
    const set = new Set(plan.completedDays);
    if (set.has(idx)) set.delete(idx);
    else set.add(idx);
    const updated = { ...plan, completedDays: Array.from(set) };
    setPlan(updated);
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(updated));
  };

  return (
    <section className="card-soft rounded-3xl overflow-hidden">
      <div className="h-1.5 w-full bg-gradient-to-r from-[#2563EB] via-[#4F46E5] to-[#0D9488]" aria-hidden="true" />
      <div className="p-6 space-y-5">
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4 border-b border-[#D6E4F7] pb-4">
        <div>
          <div className="text-xs font-bold text-[#2563EB] flex items-center gap-1.5">
            <CalendarDays className="w-3.5 h-3.5" />
            Shaxsiy murabbiy · Individual o‘quv jadvali
          </div>
          <h2 className="font-display text-xl sm:text-2xl font-bold text-[#0F2140] mt-1">
            7 kunlik individual tayyorgarlik rejasi
          </h2>
          <p className="text-xs sm:text-sm text-slate-600 mt-0.5">
            Diagnostika natijasi, zaif mavzularingiz va imtihongacha qolgan kunlardan kelib chiqib tuziladi.
          </p>
        </div>

        <div className="flex flex-wrap items-end gap-2.5 shrink-0">
          <label className="space-y-1 text-[11px] font-semibold text-slate-600">
            <span>Qolgan kun</span>
            <input
              type="number"
              min={7}
              max={365}
              value={daysLeft}
              onChange={(e) => setDaysLeft(Math.max(7, Math.min(365, Number(e.target.value) || 60)))}
              className="block w-24 h-10 px-3 rounded-xl border border-[#DDE6F2] font-mono text-sm text-[#10203A] bg-white"
            />
          </label>
          <label className="space-y-1 text-[11px] font-semibold text-slate-600">
            <span>Kunlik vaqt (daq)</span>
            <select
              value={dailyMinutes}
              onChange={(e) => setDailyMinutes(Number(e.target.value))}
              className="block w-28 h-10 px-2.5 rounded-xl border border-[#DDE6F2] font-mono text-sm text-[#10203A] bg-white"
            >
              <option value={15}>15 daqiqa</option>
              <option value={30}>30 daqiqa</option>
              <option value={45}>45 daqiqa</option>
              <option value={60}>60 daqiqa</option>
            </select>
          </label>
          <button
            type="button"
            onClick={() => void handleGenerate()}
            disabled={loading}
            className="btn-primary-soft h-10 px-5 rounded-xl text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-60"
          >
            {loading ? (
              <Loader2 className="w-4 h-4 animate-spin" />
            ) : (
              <Sparkles className="w-4 h-4" />
            )}
            <span>{plan ? 'Jadvalni yangilash' : 'Reja tuzish'}</span>
          </button>
        </div>
      </div>

      {error && (
        <div className="p-3.5 rounded-xl bg-red-50 border border-red-200 text-xs text-red-800">
          {error}
        </div>
      )}

      {!plan ? (
        <div className="py-8 text-center text-sm text-slate-500">
          Imtihongacha qolgan kun va kunlik vaqtni belgilang, so‘ng <strong>“Reja tuzish”</strong> tugmasini bosing.
        </div>
      ) : (
        <div className="space-y-4">
          <div className="p-3.5 rounded-xl bg-[#EFF6FF] border border-[#BFDBFE] text-xs sm:text-sm text-[#1E3A8A] font-medium">
            {plan.summary}{' '}
            <span className="font-mono tabular-nums text-[#1D4ED8] ml-1">
              ({plan.completedDays.length}/{plan.days.length} bajarildi)
            </span>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-3">
            {plan.days.map((d, idx) => {
              const done = plan.completedDays.includes(idx);
              return (
                <button
                  key={`${d.day}_${idx}`}
                  type="button"
                  onClick={() => toggleDay(idx)}
                  className={`text-left rounded-xl border p-4 space-y-2 transition-colors cursor-pointer ${
                    done
                      ? 'bg-emerald-50/70 border-emerald-200'
                      : 'bg-white border-[#DDE6F2] hover:border-[#2563EB]'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-display font-bold text-sm text-[#10203A]">{d.day}</span>
                    {done ? (
                      <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
                    ) : (
                      <Circle className="w-4 h-4 text-slate-300 shrink-0" />
                    )}
                  </div>
                  <div className="text-[11px] font-semibold text-[#2563EB] tabular-nums">
                    {d.modeLabel} · {d.minutes} daq
                  </div>
                  <div className="text-xs font-bold text-[#10203A]">{d.focus}</div>
                  <p className="text-xs text-slate-600 leading-relaxed">{d.task}</p>
                </button>
              );
            })}
          </div>
        </div>
      )}
      </div>
    </section>
  );
}
