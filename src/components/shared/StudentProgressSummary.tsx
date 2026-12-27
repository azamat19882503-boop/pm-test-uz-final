import { useMemo } from 'react';
import { Award, Flame, Target } from 'lucide-react';
import type { AttemptTimingRecord, Subject } from '../../types.ts';
import { SKILL_NODES, type NodeMasteryStatus } from '../../lib/skillTree.ts';
import { progressWidthClass } from '../homeData.ts';

export const SUBJECT_SUMMARY_META: Record<
  Subject,
  { label: string; barCls: string; trackCls: string; textCls: string; badgeCls: string }
> = {
  matematika: {
    label: 'Matematika',
    barCls: 'bg-gradient-to-r from-[#2563EB] to-[#38BDF8]',
    trackCls: 'bg-[#DBEAFE]',
    textCls: 'text-[#1D4ED8]',
    badgeCls: 'bg-[#EFF6FF] border-[#BFDBFE] text-[#1D4ED8]',
  },
  mantiq: {
    label: 'Mantiq',
    barCls: 'bg-gradient-to-r from-[#0D9488] to-[#34D399]',
    trackCls: 'bg-[#CCFBF1]',
    textCls: 'text-[#0F766E]',
    badgeCls: 'bg-[#F0FDFA] border-[#99F6E4] text-[#0F766E]',
  },
  ingliz_tili: {
    label: 'Ingliz tili',
    barCls: 'bg-gradient-to-r from-[#D97706] to-[#FBBF24]',
    trackCls: 'bg-[#FEF3C7]',
    textCls: 'text-[#B45309]',
    badgeCls: 'bg-[#FFFBEB] border-[#FDE68A] text-[#B45309]',
  },
};

const UZ_WEEKDAYS = ['Ya', 'Du', 'Se', 'Ch', 'Pa', 'Ju', 'Sh'];

export interface WeeklyStudentSummary {
  totalSolved: number;
  totalCorrect: number;
  accuracyPercent: number;
  avgSeconds7d: number;
  activeDays: number;
  dayBuckets: Array<{
    key: string;
    label: string;
    solved: number;
    correct: number;
    accuracy: number;
    isToday: boolean;
  }>;
  maxDaySolved: number;
  subjectRows: Array<{
    subject: Subject;
    label: string;
    solved: number;
    correct: number;
    accuracy: number;
  }>;
  strongestSubjectLabel: string;
  strongestSubjectPct: number;
  strongestFromAllTime: boolean;
  practiceTopicLabel: string;
  practiceTopicPct: number | null;
  weakSubjectForAi: string;
  achievement: {
    title: string;
    note: string;
    tone: string;
  };
}

export function computeWeeklyStudentSummary(
  timings: AttemptTimingRecord[] = [],
  skillTree: NodeMasteryStatus[] = [],
  weakTopicLabel = 'Fazoviy shakllar',
): WeeklyStudentSummary {
  const now = Date.now();
  const sevenDaysMs = 7 * 24 * 60 * 60 * 1000;
  const cutoffMs = now - sevenDaysMs;
  const recent = timings.filter((t) => Number.isFinite(t.timestamp) && t.timestamp >= cutoffMs);

  const totalSolved = recent.length;
  const totalCorrect = recent.filter((t) => t.isCorrect).length;
  const accuracyPercent = totalSolved > 0 ? Math.round((totalCorrect / totalSolved) * 100) : 0;
  const avgSeconds7d =
    totalSolved > 0
      ? Math.round(recent.reduce((acc, t) => acc + Math.max(0, t.durationSeconds || 0), 0) / totalSolved)
      : 0;

  const today = new Date(now);
  today.setHours(0, 0, 0, 0);
  const dayBuckets: WeeklyStudentSummary['dayBuckets'] = [];
  const bucketMap = new Map<string, WeeklyStudentSummary['dayBuckets'][number]>();

  for (let i = 6; i >= 0; i--) {
    const d = new Date(today.getTime() - i * 24 * 60 * 60 * 1000);
    const key = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
    const bucket = {
      key,
      label: UZ_WEEKDAYS[d.getDay()],
      solved: 0,
      correct: 0,
      accuracy: 0,
      isToday: i === 0,
    };
    dayBuckets.push(bucket);
    bucketMap.set(key, bucket);
  }

  const bySubject = new Map<Subject, { solved: number; correct: number }>();
  const byNode = new Map<string, { solved: number; correct: number; subject: Subject }>();

  for (const item of recent) {
    const d = new Date(item.timestamp);
    const key = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
    const b = bucketMap.get(key);
    if (b) {
      b.solved += 1;
      if (item.isCorrect) b.correct += 1;
    }
    const prevSubj = bySubject.get(item.subject) || { solved: 0, correct: 0 };
    bySubject.set(item.subject, {
      solved: prevSubj.solved + 1,
      correct: prevSubj.correct + (item.isCorrect ? 1 : 0),
    });
    if (item.nodeId) {
      const prevNode = byNode.get(item.nodeId) || { solved: 0, correct: 0, subject: item.subject };
      byNode.set(item.nodeId, {
        solved: prevNode.solved + 1,
        correct: prevNode.correct + (item.isCorrect ? 1 : 0),
        subject: item.subject,
      });
    }
  }

  for (const b of dayBuckets) {
    b.accuracy = b.solved > 0 ? Math.round((b.correct / b.solved) * 100) : 0;
  }

  const activeDays = dayBuckets.filter((b) => b.solved > 0).length;
  const maxDaySolved = Math.max(1, ...dayBuckets.map((b) => b.solved));

  const subjectRows = (['matematika', 'mantiq', 'ingliz_tili'] as Subject[]).map((subject) => {
    const stats = bySubject.get(subject) || { solved: 0, correct: 0 };
    const accuracy = stats.solved > 0 ? Math.round((stats.correct / stats.solved) * 100) : 0;
    return {
      subject,
      label: SUBJECT_SUMMARY_META[subject].label,
      solved: stats.solved,
      correct: stats.correct,
      accuracy,
    };
  });

  const practicedSubjects = subjectRows.filter((s) => s.solved > 0);
  let strongestSubjectLabel = 'Hali aniqlanmadi';
  let strongestSubjectPct = 0;
  let strongestFromAllTime = false;

  if (practicedSubjects.length > 0) {
    const best = [...practicedSubjects].sort((a, b) => b.accuracy - a.accuracy || b.solved - a.solved)[0];
    strongestSubjectLabel = best.label;
    strongestSubjectPct = best.accuracy;
  } else {
    const practicedNodes = skillTree.filter((n) => n.attempts > 0);
    if (practicedNodes.length > 0) {
      const bestNode = [...practicedNodes].sort((a, b) => b.masteryPercent - a.masteryPercent)[0];
      const domainKey: Subject =
        bestNode.node.domain === 'ingliz_tili'
          ? 'ingliz_tili'
          : bestNode.node.domain === 'matematika'
            ? 'matematika'
            : 'mantiq';
      strongestSubjectLabel = SUBJECT_SUMMARY_META[domainKey].label;
      strongestSubjectPct = bestNode.masteryPercent;
      strongestFromAllTime = true;
    }
  }

  const nodeTitleMap = new Map(SKILL_NODES.map((n) => [n.id, n.title]));
  let practiceTopicLabel = weakTopicLabel;
  let practiceTopicPct: number | null = null;
  let weakSubjectForAi = 'Mantiq';

  if (byNode.size > 0) {
    const rankedNodes = Array.from(byNode.entries())
      .map(([nodeId, stat]) => ({
        nodeId,
        title: nodeTitleMap.get(nodeId) || weakTopicLabel,
        subject: stat.subject,
        solved: stat.solved,
        accuracy: Math.round((stat.correct / stat.solved) * 100),
      }))
      .sort((a, b) => a.accuracy - b.accuracy || b.solved - a.solved);
    practiceTopicLabel = rankedNodes[0].title;
    practiceTopicPct = rankedNodes[0].accuracy;
    weakSubjectForAi = SUBJECT_SUMMARY_META[rankedNodes[0].subject].label;
  } else {
    const practicedNodes = skillTree.filter((n) => n.attempts > 0);
    if (practicedNodes.length > 0) {
      const weakest = [...practicedNodes].sort((a, b) => a.masteryPercent - b.masteryPercent)[0];
      practiceTopicLabel = weakest.node.title;
      practiceTopicPct = weakest.masteryPercent;
    }
  }

  const achievement =
    totalSolved >= 30 && accuracyPercent >= 80
      ? { title: 'Oltin natija', note: 'Bu hafta zo‘r sur’at va yuqori aniqlik!', tone: 'bg-amber-50 border-amber-200 text-amber-900' }
      : totalSolved >= 15 && accuracyPercent >= 70
        ? { title: 'Barqaror o‘sish', note: 'Muntazam mashqlar o‘z samarasini bermoqda.', tone: 'bg-emerald-50 border-emerald-200 text-emerald-900' }
        : totalSolved >= 5
          ? { title: 'Faol boshlanish', note: 'Har kuni 15 daqiqa davom ettirsak natija yanada oshadi.', tone: 'bg-blue-50 border-blue-200 text-blue-900' }
          : totalSolved >= 1
            ? { title: 'Yaxshi qadam', note: 'Ilk mashqlar bajarildi — ketma-ketlikni ushlab turing!', tone: 'bg-teal-50 border-teal-200 text-teal-900' }
            : { title: 'Haftani boshlashga tayyor', note: 'Bugun 1 ta qisqa mashqdan boshlasangiz natija shu yerda chiqadi.', tone: 'bg-slate-50 border-slate-200 text-slate-700' };

  return {
    totalSolved,
    totalCorrect,
    accuracyPercent,
    avgSeconds7d,
    activeDays,
    dayBuckets,
    maxDaySolved,
    subjectRows,
    strongestSubjectLabel,
    strongestSubjectPct,
    strongestFromAllTime,
    practiceTopicLabel,
    practiceTopicPct,
    weakSubjectForAi,
    achievement,
  };
}

export interface StudentProgressSummaryProps {
  totalXp: number;
  currentStreak: number;
  timings?: AttemptTimingRecord[];
  skillTree?: NodeMasteryStatus[];
  weakTopicLabel?: string;
  summary?: WeeklyStudentSummary;
  showKpis?: boolean;
  curriculumProgress?: {
    overallPct: number;
    completedWeeks: number;
    totalWeeks?: number;
    remainingQuestions: number;
  };
  compact?: boolean;
  onOpenAnalytics?: () => void;
}

export function StudentProgressSummary({
  totalXp,
  currentStreak,
  timings = [],
  skillTree = [],
  weakTopicLabel = 'Fazoviy shakllar',
  summary: providedSummary,
  showKpis = true,
  curriculumProgress,
  compact = false,
  onOpenAnalytics,
}: StudentProgressSummaryProps) {
  const computedSummary = useMemo(
    () =>
      providedSummary ?? computeWeeklyStudentSummary(timings, skillTree, weakTopicLabel),
    [providedSummary, skillTree, timings, weakTopicLabel],
  );

  const cardPad = compact ? 'p-4' : 'p-5';
  const kpiPad = compact ? 'p-3.5' : 'p-4';

  return (
    <div className={compact ? 'space-y-4' : 'space-y-5'}>
      {showKpis && (
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3.5">
          <div className={`rounded-2xl bg-[#EFF6FF] border border-[#BFDBFE] ${kpiPad}`}>
            <div className="text-[11px] font-semibold text-[#1E40AF]">Yechilgan savollar</div>
            <div className="font-mono text-2xl sm:text-3xl font-extrabold text-[#0F2140] tabular-nums mt-1">
              {computedSummary.totalSolved} ta
            </div>
            <div className="text-[11px] text-[#3B82F6] mt-0.5 font-medium">
              {computedSummary.activeDays} / 7 kun faol
            </div>
          </div>

          <div className={`rounded-2xl bg-[#ECFDF5] border border-[#A7F3D0] ${kpiPad}`}>
            <div className="text-[11px] font-semibold text-[#047857]">To‘g‘ri javoblar</div>
            <div className="font-mono text-2xl sm:text-3xl font-extrabold text-[#065F46] tabular-nums mt-1">
              {computedSummary.totalSolved > 0 ? `${computedSummary.accuracyPercent}%` : '—'}
            </div>
            <div className="text-[11px] text-[#059669] mt-0.5 font-medium">
              {computedSummary.totalSolved > 0
                ? `${computedSummary.totalCorrect} / ${computedSummary.totalSolved} to‘g‘ri`
                : 'Hali test yechilmagan'}
            </div>
          </div>

          <div className={`rounded-2xl bg-[#FFFBEB] border border-[#FDE68A] ${kpiPad}`}>
            <div className="text-[11px] font-semibold text-[#B45309] flex items-center gap-1">
              <Award className="w-3.5 h-3.5" />
              <span>Kuchli fani</span>
            </div>
            <div className="font-display text-lg sm:text-xl font-extrabold text-[#78350F] mt-1 leading-tight">
              {computedSummary.strongestSubjectLabel}
            </div>
            <div className="text-[11px] text-[#D97706] mt-0.5 font-medium">
              {computedSummary.strongestSubjectPct > 0
                ? `${computedSummary.strongestSubjectPct}% natija${computedSummary.strongestFromAllTime ? ' (umumiy)' : ''}`
                : 'Bir necha testdan keyin chiqadi'}
            </div>
          </div>

          <div className={`rounded-2xl bg-[#FFF1F2] border border-[#FECDD3] ${kpiPad}`}>
            <div className="text-[11px] font-semibold text-[#BE123C] flex items-center gap-1">
              <Target className="w-3.5 h-3.5" />
              <span>Ko‘proq mashq kerak</span>
            </div>
            <div className="font-display text-base sm:text-lg font-extrabold text-[#881337] mt-1 leading-tight">
              {computedSummary.practiceTopicLabel}
            </div>
            <div className="text-[11px] text-[#E11D48] mt-0.5 font-medium">
              {computedSummary.practiceTopicPct !== null
                ? `${computedSummary.practiceTopicPct}% o‘zlashtirish`
                : 'Asosiy tavsiya mavzusi'}
            </div>
          </div>
        </div>
      )}

      {curriculumProgress && (
        <div className="card-soft rounded-2xl p-5 sm:p-6 space-y-4 bg-gradient-to-r from-white via-[#F5FAFF] to-[#F0FDFA]">
          <div className="grid grid-cols-3 gap-4 sm:gap-6 divide-x divide-[#DBE7F7]">
            <div>
              <p className="font-mono tabular-nums text-xl sm:text-2xl font-bold text-[#059669]">
                {curriculumProgress.overallPct}%
              </p>
              <p className="text-xs text-[#425470] font-medium mt-0.5">Bajarildi</p>
            </div>
            <div className="pl-4 sm:pl-6">
              <p className="font-mono tabular-nums text-xl sm:text-2xl font-bold text-[#2563EB]">
                {curriculumProgress.completedWeeks} / {curriculumProgress.totalWeeks ?? 36}
              </p>
              <p className="text-xs text-[#425470] font-medium mt-0.5">Bajarilgan hafta</p>
            </div>
            <div className="pl-4 sm:pl-6">
              <p className="font-mono tabular-nums text-xl sm:text-2xl font-bold text-[#D97706]">
                {curriculumProgress.remainingQuestions} ta
              </p>
              <p className="text-xs text-[#425470] font-medium mt-0.5">Qolgan savol</p>
            </div>
          </div>
          <div className="w-full h-3 rounded-full bg-[#E6EEF7] overflow-hidden">
            <div
              className={`h-full rounded-full bg-gradient-to-r from-[#2563EB] via-[#0D9488] to-[#10B981] transition-all duration-300 ${progressWidthClass(
                Math.max(curriculumProgress.overallPct, 5),
              )}`}
            />
          </div>
        </div>
      )}

      <div className={`grid grid-cols-1 lg:grid-cols-12 ${compact ? 'gap-4' : 'gap-5'} items-stretch`}>
        <div className={`lg:col-span-7 rounded-2xl bg-[#F8FAFD] border border-[#DDE6F2] ${cardPad} space-y-4`}>
          <div className="flex items-center justify-between gap-2">
            <h3 className="text-sm font-bold text-[#0F2140]">
              Fanlar bo‘yicha natija (oxirgi 7 kun)
            </h3>
            <span
              className={`inline-flex items-center gap-1 px-2.5 py-0.5 rounded-lg border text-[11px] font-bold shrink-0 ${computedSummary.achievement.tone}`}
            >
              <Flame className="w-3 h-3" />
              {computedSummary.achievement.title}
            </span>
          </div>

          <div className="space-y-3.5">
            {computedSummary.subjectRows.map((row) => {
              const meta = SUBJECT_SUMMARY_META[row.subject];
              const fillWidth = row.solved > 0 ? progressWidthClass(row.accuracy) : 'w-0';
              return (
                <div key={row.subject} className="space-y-1.5">
                  <div className="flex items-center justify-between gap-2 text-xs sm:text-sm">
                    <span className="font-bold text-[#0F2140]">{row.label}</span>
                    <span className="font-mono text-xs font-bold text-slate-600 tabular-nums">
                      {row.solved > 0
                        ? `${row.accuracy}% (${row.correct}/${row.solved} ta)`
                        : '0 ta savol'}
                    </span>
                  </div>
                  <div className={`w-full h-3.5 rounded-full overflow-hidden ${meta.trackCls}`}>
                    <div
                      className={`h-full rounded-full transition-all duration-500 ${meta.barCls} ${fillWidth}`}
                      role="progressbar"
                      aria-valuenow={row.accuracy}
                      aria-valuemin={0}
                      aria-valuemax={100}
                      aria-label={`${row.label} natijasi`}
                    />
                  </div>
                </div>
              );
            })}
          </div>

          <p className="text-xs text-slate-600 pt-1">
            <strong className="text-[#0F2140]">{computedSummary.achievement.title}:</strong>{' '}
            {computedSummary.achievement.note}{' '}
            {totalXp > 0 &&
              `Jami ball: ${totalXp} ball${currentStreak > 0 ? `, ketma-ketlik: ${currentStreak} kun` : ''}.`}
          </p>
        </div>

        <div className={`lg:col-span-5 rounded-2xl bg-[#F8FAFD] border border-[#DDE6F2] ${cardPad} flex flex-col justify-between gap-4`}>
          <div className="flex items-center justify-between gap-2">
            <h3 className="text-sm font-bold text-[#0F2140]">Kunlik faollik</h3>
            <span className="text-[11px] font-semibold text-slate-500">
              {computedSummary.activeDays} / 7 kun
            </span>
          </div>

          <div className="space-y-2">
            {computedSummary.dayBuckets.map((day) => {
              const pctOfMax =
                day.solved > 0
                  ? Math.max(15, Math.round((day.solved / computedSummary.maxDaySolved) * 100))
                  : 0;
              const barTone =
                day.solved === 0
                  ? 'bg-slate-200'
                  : day.accuracy >= 75
                    ? 'bg-gradient-to-r from-[#10B981] to-[#34D399]'
                    : day.accuracy >= 50
                      ? 'bg-gradient-to-r from-[#F59E0B] to-[#FBBF24]'
                      : 'bg-gradient-to-r from-[#F43F5E] to-[#FB7185]';
              return (
                <div
                  key={day.key}
                  className="grid grid-cols-[36px_1fr_54px] items-center gap-2.5 text-xs"
                >
                  <span className={`font-bold ${day.isToday ? 'text-[#2563EB]' : 'text-slate-600'}`}>
                    {day.isToday ? 'Bugun' : day.label}
                  </span>
                  <div className="h-3 rounded-full bg-slate-200/80 overflow-hidden">
                    <div
                      className={`h-full rounded-full transition-all duration-500 ${barTone} ${progressWidthClass(pctOfMax)}`}
                    />
                  </div>
                  <span className="font-mono text-[11px] font-semibold text-slate-600 text-right tabular-nums">
                    {day.solved > 0 ? `${day.solved} ta` : '—'}
                  </span>
                </div>
              );
            })}
          </div>

          <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[10.5px] text-slate-500 pt-1">
            <span className="inline-flex items-center gap-1">
              <span className="w-2.5 h-2.5 rounded-full bg-[#10B981]" /> 75%+ zo‘r
            </span>
            <span className="inline-flex items-center gap-1">
              <span className="w-2.5 h-2.5 rounded-full bg-[#F59E0B]" /> 50–74% yaxshi
            </span>
            <span className="inline-flex items-center gap-1">
              <span className="w-2.5 h-2.5 rounded-full bg-[#F43F5E]" /> Takrorlash kerak
            </span>
          </div>
        </div>
      </div>

      {onOpenAnalytics && (
        <div className="flex justify-end">
          <button
            type="button"
            onClick={onOpenAnalytics}
            className="btn-secondary-soft h-9 px-4 rounded-xl text-xs font-bold cursor-pointer"
          >
            Batafsil natija va vaqt tahlilini ochish →
          </button>
        </div>
      )}
    </div>
  );
}
