import { useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  BarChart3,
  CheckCircle2,
  ChevronDown,
  Clock,
  RotateCcw,
  Target,
  TrendingUp,
} from 'lucide-react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import type { AttemptTimingRecord, ErrorBankItem, Question } from '../types.ts';
import {
  computePrognosticScore,
  computeSkillTreeProgress,
  computeTimeManagementAnalysis,
  getTargetIrtLevelFromTheta,
  IRT_META,
  SKILL_DOMAINS,
} from '../lib/skillTree.ts';
import { getDueErrorBankItems } from '../lib/offlineSync.ts';
import { StudyPlanWidget } from './StudyPlanWidget.tsx';

interface AnalyticsViewProps {
  questions: Question[];
  timings: AttemptTimingRecord[];
  errorBank: ErrorBankItem[];
  completedIds: string[];
  theta: number;
  studentName?: string;
  totalAnsweredFallback: number;
  totalCorrectFallback: number;
  onStartErrorBankReview: (includeAll: boolean) => void;
  onStartWeakNodePractice: (nodeId: string) => void;
  onOpenOmrExam: () => void;
}

export function AnalyticsView({
  questions,
  timings,
  errorBank,
  completedIds,
  theta,
  studentName = 'O‘quvchi',
  totalAnsweredFallback,
  totalCorrectFallback,
  onStartErrorBankReview,
  onStartWeakNodePractice,
  onOpenOmrExam,
}: AnalyticsViewProps) {
  const [srsFilter, setSrsFilter] = useState<'due' | '3' | '7' | '14' | 'mastered'>('due');
  const [topicsOpenMobile, setTopicsOpenMobile] = useState(false);

  const skillTree = useMemo(
    () => computeSkillTreeProgress(questions, timings, completedIds),
    [questions, timings, completedIds],
  );
  const timeDiag = useMemo(() => computeTimeManagementAnalysis(timings), [timings]);
  const prognostic = useMemo(
    () =>
      computePrognosticScore({
        timings,
        skillTree,
        theta,
        totalAnsweredFallback,
        totalCorrectFallback,
      }),
    [timings, skillTree, theta, totalAnsweredFallback, totalCorrectFallback],
  );

  const dueItems = useMemo(() => getDueErrorBankItems(errorBank, false), [errorBank]);
  const activeErrorItems = useMemo(() => getDueErrorBankItems(errorBank, true), [errorBank]);
  const stage3 = errorBank.filter((i) => i.reviewStage === 0);
  const stage7 = errorBank.filter((i) => i.reviewStage === 1);
  const stage14 = errorBank.filter((i) => i.reviewStage === 2);
  const stageMastered = errorBank.filter((i) => i.reviewStage === 3);

  const displayedErrors = useMemo(() => {
    if (srsFilter === 'due') return dueItems;
    if (srsFilter === '3') return stage3;
    if (srsFilter === '7') return stage7;
    if (srsFilter === '14') return stage14;
    return stageMastered;
  }, [srsFilter, dueItems, stage3, stage7, stage14, stageMastered]);

  const weakestNode = useMemo(() => {
    const practiced = skillTree.filter((n) => n.attempts > 0);
    if (practiced.length === 0) return null;
    return [...practiced].sort((a, b) => a.masteryPercent - b.masteryPercent)[0];
  }, [skillTree]);

  const currentLevel = getTargetIrtLevelFromTheta(theta);

  return (
    <div className="max-w-[1280px] mx-auto px-4 sm:px-6 lg:px-8 py-8 sm:py-10 space-y-8">
      {/* Page Title */}
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div className="space-y-1.5">
          <div className="text-sm font-bold text-gradient-brand">
            Chuqur diagnostika va tahlil
          </div>
          <h1 className="font-display text-3xl sm:text-4xl font-extrabold text-[#0F2140] tracking-tight">
            Natijalar tahlili va Xatolar savatchasi
          </h1>
          <p className="text-sm sm:text-base text-[#425470]">
            Fikrlash tezligi, zaif mavzular xaritasi, kutilayotgan imtihon natijasi va 3–7–14 kunlik takrorlash jadvali.
          </p>
        </div>

        <button
          type="button"
          onClick={onOpenOmrExam}
          className="btn-primary-soft h-11 px-5 rounded-xl text-sm font-bold inline-flex items-center justify-center gap-2 cursor-pointer shrink-0"
        >
          <Target className="w-4 h-4" />
          <span>Imtihon javoblar varaqasi</span>
        </button>
      </div>

      {/* Top Row: Prognostic Score + Time Management */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        {/* Prognostic Exam Score */}
        <section className="lg:col-span-5 card-soft rounded-3xl overflow-hidden flex flex-col justify-between bg-gradient-to-br from-white via-[#F5FAFF] to-[#EEF6FF]">
          <div className="h-1.5 w-full bg-gradient-to-r from-[#2563EB] via-[#4F46E5] to-[#059669]" aria-hidden="true" />
          <div className="p-6 flex flex-col justify-between flex-1 gap-5">
          <div className="flex items-start justify-between gap-4">
            <div>
              <div className="text-xs font-bold text-[#1D4ED8]">
                Kutilayotgan imtihon natijasi
              </div>
              <div className="mt-2 flex items-baseline gap-3">
                <span className="font-mono text-5xl font-bold text-[#10203A] tabular-nums tracking-tight">
                  {prognostic.projectedPercent}%
                </span>
                <span className="font-mono text-lg font-semibold text-[#2563EB] tabular-nums">
                  ≈ {prognostic.projectedOutOf40} / 40 ball
                </span>
              </div>
              <div className="mt-2 text-sm font-semibold text-[#10203A]">
                {prognostic.readinessLabel}
              </div>
              <div className="text-xs text-slate-500 mt-0.5">
                {prognostic.confidenceLabel} · Joriy daraja: {IRT_META[currentLevel].label}
              </div>
            </div>
            <div className="w-12 h-12 rounded-xl bg-[#EFF6FF] border border-[#BFDBFE] flex items-center justify-center text-[#2563EB] shrink-0">
              <TrendingUp className="w-6 h-6" />
            </div>
          </div>

          <div className="space-y-3 pt-4 border-t border-[#DDE6F2]">
            {[
              { label: 'Aniqlik (40% ulush)', val: prognostic.factors.accuracyScore, color: '#2563EB' },
              { label: 'Savol qiyinligi (25%)', val: prognostic.factors.irtScore, color: '#7C3AED' },
              { label: 'Mavzular qamrovi (20%)', val: prognostic.factors.masteryScore, color: '#059669' },
              { label: 'Vaqt barqarorligi (15%)', val: prognostic.factors.pacingScore, color: '#D97706' },
            ].map((row) => (
              <div key={row.label} className="space-y-1">
                <div className="flex items-center justify-between text-xs">
                  <span className="text-slate-600">{row.label}</span>
                  <span className="font-mono font-semibold text-[#10203A] tabular-nums">{row.val}%</span>
                </div>
                <div className="h-1.5 rounded-full bg-slate-100 overflow-hidden">
                  <div
                    className="h-full rounded-full transition-all duration-300"
                    style={{ width: `${row.val}%`, backgroundColor: row.color }}
                  />
                </div>
              </div>
            ))}
          </div>
          </div>
        </section>

        {/* Time Management Analysis */}
        <section className="lg:col-span-7 card-soft rounded-3xl overflow-hidden flex flex-col justify-between">
          <div className="h-1.5 w-full bg-gradient-to-r from-[#0D9488] via-[#2563EB] to-[#F59E0B]" aria-hidden="true" />
          <div className="p-6 flex flex-col justify-between flex-1 gap-4">
          <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3">
            <div>
              <div className="text-xs font-bold text-[#0F766E] flex items-center gap-1.5">
                <Clock className="w-3.5 h-3.5" />
                Vaqt menejmenti tahlili (soniya / savol)
              </div>
              <h2 className="font-display text-xl font-bold text-[#10203A] mt-1">
                {timeDiag.insightTitle}
              </h2>
            </div>
            <div className="text-left sm:text-right shrink-0">
              <div className="font-mono text-2xl font-bold text-[#10203A] tabular-nums">
                {timeDiag.totalTimed > 0 ? `${timeDiag.overallAvgSeconds}s` : '—'}
              </div>
              <div className="text-[11px] text-slate-500 tabular-nums">
                {timeDiag.totalTimed} ta o‘lchangan javob
              </div>
            </div>
          </div>

          {(() => {
            const isRushedUnder5 =
              timeDiag.rushedOverallAlert ||
              (timeDiag.totalTimed > 0 && timeDiag.overallAvgSeconds < 5);
            return (
              <div
                className={`p-3.5 rounded-xl border text-xs sm:text-sm leading-relaxed flex items-start gap-2.5 ${
                  isRushedUnder5
                    ? 'bg-red-50 border-red-300 text-red-900 font-semibold'
                    : timeDiag.slowEasyAlert || timeDiag.rushedHardAlert
                      ? 'bg-amber-50 border-amber-200 text-amber-950'
                      : 'bg-[#F8FAFD] border-[#DDE6F2] text-slate-700'
                }`}
              >
                {(isRushedUnder5 || timeDiag.slowEasyAlert || timeDiag.rushedHardAlert) && (
                  <AlertTriangle
                    className={`w-4 h-4 shrink-0 mt-0.5 ${isRushedUnder5 ? 'text-red-600' : 'text-amber-600'}`}
                  />
                )}
                <span>
                  {isRushedUnder5
                    ? 'Juda shoshilyapsiz! Savol shartini oxirigacha diqqat bilan o‘qib, keyin javob belgilang'
                    : timeDiag.insightMessage}
                </span>
              </div>
            );
          })()}

          <div className="h-52 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart
                data={timeDiag.byLevel.map((b) => ({
                  name: b.label,
                  "Sizning o‘rtacha (s)": b.avgSeconds,
                  "Me’yor (s)": b.targetSeconds,
                }))}
                margin={{ top: 8, right: 12, left: -16, bottom: 4 }}
              >
                <CartesianGrid strokeDasharray="3 3" stroke="#E5ECF5" vertical={false} />
                <XAxis dataKey="name" tick={{ fontSize: 12, fill: '#475569' }} />
                <YAxis tick={{ fontSize: 11, fill: '#64748B' }} unit="s" />
                <Tooltip
                  contentStyle={{
                    borderRadius: 12,
                    border: '1px solid #DDE6F2',
                    fontSize: 12,
                  }}
                />
                <Bar dataKey="Sizning o‘rtacha (s)" fill="#2563EB" radius={[6, 6, 0, 0]} maxBarSize={42} />
                <Bar dataKey="Me’yor (s)" fill="#CBD5E1" radius={[6, 6, 0, 0]} maxBarSize={42} />
              </BarChart>
            </ResponsiveContainer>
          </div>
          </div>
        </section>
      </div>

      {/* Weak-Spot Heatmap */}
      <section className="card-soft rounded-3xl p-6 space-y-5">
        <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3 pb-4 border-b border-[#D6E4F7]">
          <div>
            <div className="text-xs font-bold text-[#2563EB] flex items-center gap-1.5">
              <BarChart3 className="w-3.5 h-3.5" />
              Bilimlar xaritasi
            </div>
            <h2 className="font-display text-2xl font-bold text-[#10203A] mt-1">
              Mavzular bo‘yicha o‘zlashtirish holati
            </h2>
          </div>
          <div className="flex flex-wrap items-center gap-4 text-xs font-medium text-slate-600">
            <span className="inline-flex items-center gap-1.5">
              <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600" />
              Yaxshi (80%+)
            </span>
            <span className="inline-flex items-center gap-1.5">
              <Clock className="w-3.5 h-3.5 text-amber-600" />
              Mashq kerak (55–79%)
            </span>
            <span className="inline-flex items-center gap-1.5">
              <AlertTriangle className="w-3.5 h-3.5 text-red-600" />
              Zaif (&lt;55%)
            </span>
          </div>
        </div>

        <button
          type="button"
          onClick={() => setTopicsOpenMobile((v) => !v)}
          aria-expanded={topicsOpenMobile}
          className="md:hidden w-full h-11 px-4 rounded-xl border border-[#D6E4F7] bg-[#F5F9FF] text-[#0F2140] text-sm font-bold flex items-center justify-between cursor-pointer"
        >
          <span>Barcha {skillTree.length} ta mavzu bo‘yicha natijalar</span>
          <ChevronDown
            className={`w-4 h-4 text-[#2563EB] transition-transform ${topicsOpenMobile ? 'rotate-180' : ''}`}
          />
        </button>

        <div className={`${topicsOpenMobile ? 'block' : 'hidden'} md:block space-y-6`}>
          {SKILL_DOMAINS.map((domain) => {
            const nodes = skillTree.filter((n) => n.node.domain === domain.id);
            return (
              <div key={domain.id} className="space-y-2.5">
                <h3 className="font-display font-bold text-sm text-[#10203A]">{domain.title}</h3>
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 xl:grid-cols-5 gap-3">
                  {nodes.map((item) => {
                    const hasData = item.attempts > 0;
                    const toneClass = !hasData
                      ? 'bg-slate-50 border-slate-200 text-slate-600'
                      : item.masteryPercent >= 80
                        ? 'bg-emerald-50 border-emerald-200 text-emerald-950'
                        : item.masteryPercent >= 55
                          ? 'bg-amber-50 border-amber-200 text-amber-950'
                          : 'bg-red-50 border-red-200 text-red-950';

                    const statusText = !hasData
                      ? 'Yechilmagan'
                      : item.masteryPercent >= 80
                        ? 'Yaxshi'
                        : item.masteryPercent >= 55
                          ? 'Mashq kerak'
                          : 'Zaif nuqta';

                    return (
                      <button
                        key={item.node.id}
                        type="button"
                        onClick={() => onStartWeakNodePractice(item.node.id)}
                        className={`text-left rounded-xl border p-3.5 transition-transform hover:-translate-y-0.5 cursor-pointer flex flex-col justify-between gap-2 min-h-[104px] ${toneClass}`}
                      >
                        <div className="flex items-start justify-between gap-2">
                          <span className="text-xs font-bold leading-snug">{item.node.title}</span>
                          {hasData &&
                            (item.masteryPercent >= 80 ? (
                              <CheckCircle2 className="w-4 h-4 text-emerald-700 shrink-0" />
                            ) : item.masteryPercent >= 55 ? (
                              <Clock className="w-4 h-4 text-amber-700 shrink-0" />
                            ) : (
                              <AlertTriangle className="w-4 h-4 text-red-700 shrink-0" />
                            ))}
                        </div>
                        <div className="flex items-end justify-between gap-2 pt-1">
                          <div>
                            <div className="font-mono text-lg font-bold tabular-nums leading-none">
                              {hasData ? `${item.masteryPercent}%` : '—'}
                            </div>
                            <div className="text-[11px] opacity-80 mt-1">{statusText}</div>
                          </div>
                          {hasData && (
                            <div className="text-[11px] font-mono tabular-nums opacity-75">
                              {item.correct}/{item.attempts}
                              {item.avgSeconds > 0 ? ` · ${item.avgSeconds}s` : ''}
                            </div>
                          )}
                        </div>
                      </button>
                    );
                  })}
                </div>
              </div>
            );
          })}
        </div>

        {weakestNode && weakestNode.masteryPercent < 80 && (
          <div className="mt-2 pt-4 border-t border-[#DDE6F2] flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="text-sm text-slate-700">
              Tavsiya: eng ko‘p xato qilingan mavzu —{' '}
              <strong className="text-[#10203A]">{weakestNode.node.title}</strong> ({weakestNode.masteryPercent}%).
            </div>
            <button
              type="button"
              onClick={() => onStartWeakNodePractice(weakestNode.node.id)}
              className="h-9 px-4 rounded-lg bg-[#10203A] text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer shrink-0"
            >
              <span>Shu mavzuni kuchaytirish</span>
              <ArrowRight className="w-3.5 h-3.5" />
            </button>
          </div>
        )}
      </section>

      {/* Error Bank — Spaced Repetition (3, 7, 14 kun) */}
      <section className="card-soft rounded-2xl p-6 space-y-5">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div>
            <div className="text-xs font-bold text-[#DC2626] flex items-center gap-1.5">
              <RotateCcw className="w-3.5 h-3.5" />
              Qayta ishlash savatchasi (Xatolar savatchasi)
            </div>
            <h2 className="font-display text-2xl font-bold text-[#10203A] mt-1">
              3 · 7 · 14 kunlik intervalli takrorlash
            </h2>
            <p className="text-sm text-slate-600 mt-0.5">
              Xato qilingan har bir savol avtomatik ravishda 3, 7 va 14 kundan so‘ng qayta tekshiriladi.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            {dueItems.length > 0 && (
              <button
                type="button"
                onClick={() => onStartErrorBankReview(false)}
                className="h-10 px-4 rounded-xl bg-red-600 hover:bg-red-700 text-white text-xs font-semibold cursor-pointer"
              >
                Bugungi navbat ({dueItems.length})
              </button>
            )}
            {activeErrorItems.length > 0 && (
              <button
                type="button"
                onClick={() => onStartErrorBankReview(true)}
                className="h-10 px-4 rounded-xl border border-[#DDE6F2] bg-white hover:bg-slate-50 text-[#10203A] text-xs font-semibold cursor-pointer"
              >
                Barcha xatolar ({activeErrorItems.length})
              </button>
            )}
          </div>
        </div>

        {/* SRS Tabs */}
        <div className="flex flex-wrap items-center gap-2 border-b border-[#DDE6F2] pb-3">
          {[
            { id: 'due' as const, label: `Bugun qaytarish (${dueItems.length})` },
            { id: '3' as const, label: `3-kun sikli (${stage3.length})` },
            { id: '7' as const, label: `7-kun sikli (${stage7.length})` },
            { id: '14' as const, label: `14-kun sikli (${stage14.length})` },
            { id: 'mastered' as const, label: `Yopilgan (${stageMastered.length})` },
          ].map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setSrsFilter(tab.id)}
              className={`h-9 px-3.5 rounded-lg text-xs font-semibold transition-colors cursor-pointer ${
                srsFilter === tab.id
                  ? 'bg-[#10203A] text-white'
                  : 'bg-[#F8FAFD] text-slate-600 hover:bg-slate-100'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>

        {displayedErrors.length === 0 ? (
          <div className="py-10 text-center space-y-2">
            <CheckCircle2 className="w-8 h-8 text-emerald-600 mx-auto" />
            <div className="font-display font-bold text-base text-[#10203A]">
              Bu bo‘limda hozircha savollar yo‘q
            </div>
            <p className="text-xs text-slate-500 max-w-md mx-auto">
              Test yechish davomida xato qilingan savollar avtomatik ravishda shu yerga yig‘iladi va 3, 7, 14 kunlik takrorlashga qo‘yiladi.
            </p>
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
            {displayedErrors.slice(0, 10).map((item) => {
              const daysLeft = Math.max(
                0,
                Math.ceil((item.nextReviewAt - Date.now()) / (24 * 60 * 60 * 1000)),
              );
              return (
                <div
                  key={item.questionId}
                  className="rounded-xl border border-[#DDE6F2] bg-[#F8FAFD] p-4 space-y-2"
                >
                  <div className="flex items-center justify-between gap-2 text-[11px] font-medium text-slate-500">
                    <span>
                      {item.topic} · {IRT_META[item.irtLevel].shortLabel}
                    </span>
                    <span className="font-mono tabular-nums font-semibold text-[#10203A]">
                      {item.reviewStage >= 3
                        ? 'O‘zlashtirilgan'
                        : daysLeft === 0
                          ? 'Bugun navbatda'
                          : `${daysLeft} kundan so‘ng`}
                    </span>
                  </div>
                  <p className="text-sm font-medium text-[#10203A] line-clamp-2">{item.prompt}</p>
                  <div className="text-xs text-slate-600 tabular-nums">
                    Sikl: {item.intervalDays} kun · Xato soni: {item.wrongCount}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </section>

      {/* AI 7-Day Individual Study Plan Generator */}
      <StudyPlanWidget
        studentName={studentName}
        irtLevel={currentLevel}
        weakTopics={skillTree
          .filter((n) => n.attempts > 0 && n.masteryPercent < 80)
          .sort((a, b) => a.masteryPercent - b.masteryPercent)
          .slice(0, 4)
          .map((n) => n.node.title)}
      />
    </div>
  );
}
