import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowRight,
  Check,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Clock,
  GraduationCap,
  Lightbulb,
  Lock,
  Maximize2,
  Minimize2,
  PanelLeftClose,
  PanelLeftOpen,
  Pause,
  Play,
  RotateCcw,
  Search,
  Unlock,
  XCircle,
} from 'lucide-react';
import type { Difficulty, Question, Subject, UserGrade } from '../types.ts';
import { MONTH_DEFINITIONS, getQuestionMonth } from '../lib/curriculum.ts';
import { SUBJECT_LABELS } from '../lib/gamification.ts';
import { ContentProtectionGuard } from './ContentProtectionGuard.tsx';
import { QuestionVisual } from './QuestionVisual.tsx';
import { ThemeToggle } from './ThemeToggle.tsx';
import { ZoomControl } from './ZoomControl.tsx';
import { OPTION_LETTERS, formatTimer } from '../lib/examUtils.ts';

interface WeeklySimulatorViewProps {
  questions: Question[];
  userGrade?: UserGrade;
  isAdmin?: boolean;
  isUnlocked?: boolean;
  onAddXp?: (xp: number) => void;
  onDayCompleted?: (result: {
    section: string;
    correctCount: number;
    totalQuestions: number;
    durationSeconds: number;
  }) => void;
}

const STORAGE_KEY = 'pm_weekly_sim_progress_v1';
const TOTAL_WEEKS = 36;
const TOTAL_DAYS = 7;

const DAY_META = [
  { day: 1, short: 'Dush', full: 'Dushanba' },
  { day: 2, short: 'Sesh', full: 'Seshanba' },
  { day: 3, short: 'Chor', full: 'Chorshanba' },
  { day: 4, short: 'Pay', full: 'Payshanba' },
  { day: 5, short: 'Juma', full: 'Juma' },
  { day: 6, short: 'Shan', full: 'Shanba' },
  { day: 7, short: 'Yak', full: 'Yakshanba' },
] as const;

const WEEK_TOPIC_SUMMARIES: Record<number, string> = {
  1: '1-bosqich A, B, C matematika va ingliz tili grammatikasi asoslari',
  2: 'Kasrlar, foizlar, mantiqiy ketma-ketlik va zamonlar',
  3: 'O‘rta arifmetik, EKUB/EKUK, Dirixle tamoyili va shartli gaplar',
  4: '1-oy yakuniy nazorat haftasi va katta sinov',
  5: 'Foizlar, qarshi harakat, oxiridan boshiga yechish va majhul nisbat',
  6: 'Masshtab, quvib yetish, pallali tarozi va tasdiq savollar',
  7: 'O‘rta arifmetik, aralashmalar, bo‘yalgan kub va mantiqiy tartib',
  8: '2-oy yakuniy nazorat haftasi va katta sinov',
  9: 'Ehtimollik, nisbatlar, diagrammalar va matnni tushunish',
  10: 'Geometrik shakllar, yuza, perimetr va fazoviy fikrlash',
  11: 'Tezlik-vaqt-masofa, birgalikda ish va murakkab tahlil',
  12: '1-bosqich yakuniy katta imtihon haftasi',
  13: 'Chuqurlashtirilgan kasr va foizli masalalar',
  14: 'Kombinatorika asoslari va mantiqiy jadval masalalari',
  15: 'Harakat va uchrashish masalalari, ingliz tili matnlari',
  16: '4-oy yakuniy nazorat haftasi va katta sinov',
  17: 'Tenglamalar tuzish, yoshga oid masalalar va so‘z boyligi',
  18: 'Soat va kalendar masalalari, ketma-ketliklarni topish',
  19: 'Kub va parallelepiped hajmi, qiyin mantiqiy boshqotirmalar',
  20: '5-oy yakuniy nazorat haftasi va katta sinov',
  21: 'Aralashmalar, konsentratsiya va muammoli masalalar',
  22: 'Grafiklar, jadvallar va ma’lumotlarni tahlil qilish',
  23: 'Murakkab tanqidiy fikrlash va mantiqiy xulosa chiqarish',
  24: '2-bosqich yakuniy katta imtihon haftasi',
  25: 'Imtihon uslubidagi tanqidiy fikrlash to‘plami',
  26: 'Tezkor hisoblash usullari va vaqtni to‘g‘ri taqsimlash',
  27: 'Olimpiada darajasidagi muammoli masalalar',
  28: '7-oy yakuniy nazorat haftasi va katta sinov',
  29: 'To‘liq sinov mashqlari va kengaytirilgan tahlil',
  30: 'Ingliz tili matnlari va grammatik nozikliklar',
  31: 'Qiyin matematika va fazoviy mantiqiy topshiriqlar',
  32: '8-oy yakuniy nazorat haftasi va katta sinov',
  33: 'Yakuniy tayyorgarlik: 1-katta sinov haftasi',
  34: 'Yakuniy tayyorgarlik: 2-katta sinov haftasi',
  35: 'Yakuniy tayyorgarlik: tezkor takrorlash haftasi',
  36: 'Katta final sinovi va g‘alaba haftasi',
};

const TIER_LABELS: Record<Difficulty, string> = {
  oson: 'A-toifa',
  orta: 'B-toifa',
  qiyin: 'C-toifa',
};

interface SimulatorProgress {
  /** Keys formatted as "w{week}_d{day}" for days completed with 100% */
  completedDays: string[];
  /** Keys formatted as "w{week}_d{day}" that already awarded XP */
  xpAwardedDays: string[];
  /** Saved answers per day: { "w1_d1": { [questionId]: optionIndex } } */
  answersByDay: Record<string, Record<string, number>>;
}

function loadProgress(): SimulatorProgress {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) {
      return { completedDays: [], xpAwardedDays: [], answersByDay: {} };
    }
    const parsed = JSON.parse(raw) as Partial<SimulatorProgress>;
    return {
      completedDays: Array.isArray(parsed.completedDays) ? parsed.completedDays : [],
      xpAwardedDays: Array.isArray(parsed.xpAwardedDays) ? parsed.xpAwardedDays : [],
      answersByDay:
        parsed.answersByDay && typeof parsed.answersByDay === 'object' ? parsed.answersByDay : {},
    };
  } catch {
    return { completedDays: [], xpAwardedDays: [], answersByDay: {} };
  }
}

function saveProgress(progress: SimulatorProgress) {
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(progress));
  } catch {
    // ignore storage quota errors
  }
}

function dayKey(week: number, day: number): string {
  return `w${week}_d${day}`;
}

function getBadgeLabel(q: Question): string {
  if (q.subject === 'mantiq') {
    const domainLabel =
      q.domain === 'problem_solving' ? 'Muammoli masalalar' : 'Tanqidiy fikrlash';
    return `${domainLabel} • ${TIER_LABELS[q.difficulty] || 'A-toifa'}`;
  }
  const subj: Subject = q.subject;
  return `${SUBJECT_LABELS[subj] || 'Matematika'} • ${TIER_LABELS[q.difficulty] || 'A-toifa'}`;
}

export function WeeklySimulatorView({
  questions,
  userGrade = '4-sinf',
  isAdmin = false,
  isUnlocked = false,
  onAddXp,
  onDayCompleted,
}: WeeklySimulatorViewProps) {
  const canBypassLocks = isAdmin || isUnlocked;

  const [progress, setProgress] = useState<SimulatorProgress>(() => loadProgress());
  const [selectedWeek, setSelectedWeek] = useState(1);
  const [selectedDay, setSelectedDay] = useState(1);
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedMonth, setSelectedMonth] = useState<number | 'all'>('all');
  const [sidebarOpenMobile, setSidebarOpenMobile] = useState(false);
  const [fullscreen, setFullscreen] = useState(false);

  // Countdown timer state (25m / 60m presets)
  const [timerPresetMinutes, setTimerPresetMinutes] = useState<25 | 60>(25);
  const [secondsLeft, setSecondsLeft] = useState(25 * 60);
  const [timerRunning, setTimerRunning] = useState(false);

  const feedTopRef = useRef<HTMLDivElement | null>(null);
  const dayAttemptStartRef = useRef<Record<string, number>>({});

  useEffect(() => {
    saveProgress(progress);
  }, [progress]);

  useEffect(() => {
    if (!timerRunning) return;
    const id = window.setInterval(() => {
      setSecondsLeft((prev) => {
        if (prev <= 1) {
          setTimerRunning(false);
          return 0;
        }
        return prev - 1;
      });
    }, 1000);
    return () => window.clearInterval(id);
  }, [timerRunning]);

  // Escape exits fullscreen cleanly
  useEffect(() => {
    if (!fullscreen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setFullscreen(false);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [fullscreen]);

  const publishedQuestions = useMemo(
    () => questions.filter((q) => q.status === 'published' || !q.status),
    [questions],
  );

  // Group real questions by week (1..36) and determine readable topic summaries
  const questionsByWeek = useMemo(() => {
    const map = new Map<number, Question[]>();
    for (let w = 1; w <= TOTAL_WEEKS; w++) map.set(w, []);
    for (const q of publishedQuestions) {
      const w = Math.min(TOTAL_WEEKS, Math.max(1, Number(q.week) || 1));
      map.get(w)?.push(q);
    }
    return map;
  }, [publishedQuestions]);

  // Build deterministic 36 week items
  const weeksData = useMemo(() => {
    return Array.from({ length: TOTAL_WEEKS }, (_, idx) => {
      const week = idx + 1;
      const month = getQuestionMonth(week);
      const weekQs = questionsByWeek.get(week) || [];
      const uniqueTopics = Array.from(
        new Set(
          weekQs
            .map((q) => (q.topic || '').trim())
            .filter((t) => t.length > 0 && t.length <= 42),
        ),
      ).slice(0, 3);
      const summary =
        uniqueTopics.length > 0
          ? uniqueTopics.join(', ')
          : WEEK_TOPIC_SUMMARIES[week] || MONTH_DEFINITIONS[month - 1]?.subtitle || `${month}-oy mashqlari`;
      return {
        week,
        month,
        monthLabel: `${month}-Oy`,
        title: `${week}-Hafta`,
        summary,
        questionCount: weekQs.length,
      };
    });
  }, [questionsByWeek]);

  const completedSet = useMemo(() => new Set(progress.completedDays), [progress.completedDays]);

  const isWeekUnlocked = useCallback(
    (week: number) => {
      if (canBypassLocks || week === 1) return true;
      // Previous week's Day 7 completed unlocks the next week
      return completedSet.has(dayKey(week - 1, TOTAL_DAYS));
    },
    [canBypassLocks, completedSet],
  );

  const isDayUnlocked = useCallback(
    (week: number, day: number) => {
      if (canBypassLocks) return true;
      if (!isWeekUnlocked(week)) return false;
      if (day === 1) return true;
      return completedSet.has(dayKey(week, day - 1));
    },
    [canBypassLocks, completedSet, isWeekUnlocked],
  );

  const filteredWeeks = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return weeksData.filter((item) => {
      if (selectedMonth !== 'all' && item.month !== selectedMonth) return false;
      if (!q) return true;
      return (
        item.title.toLowerCase().includes(q) ||
        item.monthLabel.toLowerCase().includes(q) ||
        item.summary.toLowerCase().includes(q) ||
        String(item.week).includes(q)
      );
    });
  }, [weeksData, selectedMonth, searchQuery]);

  // Distribute real questions into 7 rich days for the selected week
  const dayQuestions = useMemo(() => {
    const weekQs = questionsByWeek.get(selectedWeek) || [];
    const month = getQuestionMonth(selectedWeek);
    const sameMonthPool = publishedQuestions.filter((q) => getQuestionMonth(q.week) === month);
    const poolSource =
      weekQs.length >= 21
        ? weekQs
        : sameMonthPool.length >= 21
          ? [...weekQs, ...sameMonthPool.filter((q) => q.week !== selectedWeek)]
          : [...weekQs, ...publishedQuestions.filter((q) => q.week !== selectedWeek)];

    if (poolSource.length === 0) return [];

    // Deterministic rotation by week + day so each day feels distinct
    const TARGET_PER_DAY = weekQs.length >= 35 ? Math.min(8, Math.ceil(weekQs.length / 7)) : 5;
    const result: Question[] = [];
    const seen = new Set<string>();

    if (weekQs.length > 0) {
      // Round-robin assignment of the week's own questions first
      for (let i = 0; i < weekQs.length; i++) {
        if ((i % TOTAL_DAYS) + 1 === selectedDay) {
          const item = weekQs[i];
          if (!seen.has(item.id)) {
            seen.add(item.id);
            result.push(item);
          }
        }
      }
    }

    // Pad up to TARGET_PER_DAY from the broader curriculum pool so no day looks empty
    let cursor = ((selectedWeek - 1) * 37 + (selectedDay - 1) * 5) % poolSource.length;
    let attempts = 0;
    while (result.length < TARGET_PER_DAY && attempts < poolSource.length) {
      const candidate = poolSource[cursor % poolSource.length];
      if (!seen.has(candidate.id)) {
        seen.add(candidate.id);
        result.push(candidate);
      }
      cursor += 1;
      attempts += 1;
    }

    return result;
  }, [publishedQuestions, questionsByWeek, selectedDay, selectedWeek]);

  const currentKey = dayKey(selectedWeek, selectedDay);
  const currentAnswers = progress.answersByDay[currentKey] || {};

  const answeredCount = useMemo(
    () => dayQuestions.filter((q) => currentAnswers[q.id] !== undefined).length,
    [dayQuestions, currentAnswers],
  );
  const correctCount = useMemo(
    () => dayQuestions.filter((q) => currentAnswers[q.id] === q.correctIndex).length,
    [dayQuestions, currentAnswers],
  );
  const allAnswered = dayQuestions.length > 0 && answeredCount === dayQuestions.length;
  const accuracyPercent =
    dayQuestions.length > 0 ? Math.round((correctCount / dayQuestions.length) * 100) : 0;
  const dayPerfect = allAnswered && correctCount === dayQuestions.length;

  const openDaysInWeekCount = useMemo(() => {
    let count = 0;
    for (let d = 1; d <= TOTAL_DAYS; d++) {
      if (isDayUnlocked(selectedWeek, d)) count += 1;
    }
    return count;
  }, [isDayUnlocked, selectedWeek]);

  const currentWeekInfo = weeksData[selectedWeek - 1] || weeksData[0];
  const currentDayMeta = DAY_META[selectedDay - 1] || DAY_META[0];
  const gradeLabel = userGrade === '3-sinf' ? '3-Sinf' : '4-Sinf';

  const handleSelectOption = (question: Question, optionIdx: number) => {
    if (currentAnswers[question.id] !== undefined) return;
    if (!dayAttemptStartRef.current[currentKey]) {
      dayAttemptStartRef.current[currentKey] = Date.now();
    }
    const nextDayAnswers = { ...currentAnswers, [question.id]: optionIdx };
    const nextAllAnswered =
      dayQuestions.length > 0 &&
      dayQuestions.every((q) => nextDayAnswers[q.id] !== undefined);
    const nextCorrectCount = dayQuestions.filter(
      (q) => nextDayAnswers[q.id] === q.correctIndex,
    ).length;
    const nextAllCorrect = dayQuestions.length > 0 && nextCorrectCount === dayQuestions.length;

    let shouldAwardXp = false;
    setProgress((prev) => {
      const nextCompleted = new Set(prev.completedDays);
      const nextAwarded = new Set(prev.xpAwardedDays);
      if (nextAllCorrect) {
        nextCompleted.add(currentKey);
        if (!nextAwarded.has(currentKey)) {
          nextAwarded.add(currentKey);
          shouldAwardXp = true;
        }
      }
      return {
        completedDays: Array.from(nextCompleted),
        xpAwardedDays: Array.from(nextAwarded),
        answersByDay: {
          ...prev.answersByDay,
          [currentKey]: nextDayAnswers,
        },
      };
    });

    if (shouldAwardXp && onAddXp) {
      onAddXp(dayQuestions.length * 10);
    }

    if (nextAllAnswered && onDayCompleted) {
      const startedAt = dayAttemptStartRef.current[currentKey] || Date.now();
      const timerElapsed = Math.max(0, timerPresetMinutes * 60 - secondsLeft);
      const wallElapsed = Math.max(1, Math.min(14400, Math.round((Date.now() - startedAt) / 1000)));
      onDayCompleted({
        section: `Haftalik sinov: ${selectedWeek}-hafta, ${selectedDay}-kun`.slice(0, 80),
        correctCount: nextCorrectCount,
        totalQuestions: dayQuestions.length,
        durationSeconds: timerElapsed > 0 ? timerElapsed : wallElapsed,
      });
    }
  };

  const handleRetryDay = () => {
    delete dayAttemptStartRef.current[currentKey];
    setProgress((prev) => {
      const nextAnswers = { ...prev.answersByDay };
      delete nextAnswers[currentKey];
      return {
        ...prev,
        answersByDay: nextAnswers,
      };
    });
    feedTopRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  };

  const handleSelectWeek = (week: number) => {
    if (!isWeekUnlocked(week)) return;
    setSelectedWeek(week);
    setSelectedDay(1);
    setSidebarOpenMobile(false);
    feedTopRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  };

  const handlePrevWeek = () => {
    if (selectedWeek <= 1) return;
    handleSelectWeek(selectedWeek - 1);
  };

  const handleNextWeek = () => {
    if (selectedWeek >= TOTAL_WEEKS) return;
    if (!isWeekUnlocked(selectedWeek + 1)) return;
    handleSelectWeek(selectedWeek + 1);
  };

  const handleAdvanceNextDay = () => {
    if (selectedDay < TOTAL_DAYS) {
      if (isDayUnlocked(selectedWeek, selectedDay + 1)) {
        setSelectedDay(selectedDay + 1);
        feedTopRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
      }
      return;
    }
    if (selectedWeek < TOTAL_WEEKS && isWeekUnlocked(selectedWeek + 1)) {
      setSelectedWeek(selectedWeek + 1);
      setSelectedDay(1);
      feedTopRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }
  };

  const handleSetTimerPreset = (minutes: 25 | 60) => {
    setTimerRunning(false);
    setTimerPresetMinutes(minutes);
    setSecondsLeft(minutes * 60);
  };

  const handleToggleTimer = () => {
    if (secondsLeft === 0) {
      setSecondsLeft(timerPresetMinutes * 60);
      setTimerRunning(true);
      return;
    }
    setTimerRunning((prev) => !prev);
  };

  const handleResetTimer = () => {
    setTimerRunning(false);
    setSecondsLeft(timerPresetMinutes * 60);
  };

  const containerCls = fullscreen
    ? 'fixed inset-0 z-50 bg-[#F3F6FB] flex flex-col overflow-hidden'
    : 'max-w-[1280px] mx-auto px-4 sm:px-6 lg:px-8 py-4 sm:py-5';

  const shellCls = fullscreen
    ? 'flex flex-1 min-h-0 overflow-hidden'
    : 'flex flex-col lg:flex-row bg-white border border-[#D6E4F7] rounded-2xl overflow-hidden shadow-[0_12px_36px_-22px_rgba(37,99,235,0.24)] min-h-[76vh]';

  return (
    <div className={containerCls}>
      <div className={shellCls}>
        {/* Mobile sidebar drawer backdrop */}
        {sidebarOpenMobile && (
          <div
            className="fixed inset-0 z-40 bg-[#0F2140]/45 backdrop-blur-[1px] lg:hidden"
            onClick={() => setSidebarOpenMobile(false)}
          />
        )}

        {/* Left Sidebar: 36-week Curriculum Search & Month Filter */}
        <aside
          className={`${
            sidebarOpenMobile
              ? 'fixed inset-y-0 left-0 z-50 flex w-[290px] max-w-[85vw] shadow-2xl'
              : 'hidden lg:flex'
          } lg:static lg:w-[280px] xl:w-[292px] shrink-0 flex-col bg-white border-r border-[#E2E8F0] ${
            fullscreen ? 'h-full' : 'lg:max-h-[calc(100vh-140px)]'
          }`}
        >
          {/* Search + Mobile Close */}
          <div className="p-3 border-b border-[#EEF2F7] space-y-2.5 shrink-0">
            <div className="flex items-center gap-2">
              <div className="relative flex-1">
                <Search className="w-4 h-4 text-[#94A3B8] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Hafta yoki mavzu..."
                  aria-label="Hafta yoki mavzuni qidirish"
                  className="w-full h-9 pl-9 pr-3 rounded-lg border border-[#CBD5E1] bg-white text-sm text-[#0F2140] placeholder:text-[#94A3B8] focus:outline-none focus:ring-2 focus:ring-[#2563EB]/25 focus:border-[#2563EB]"
                />
              </div>
              <button
                type="button"
                onClick={() => setSidebarOpenMobile(false)}
                aria-label="Haftalar ro‘yxatini yopish"
                className="lg:hidden w-9 h-9 rounded-lg border border-[#E2E8F0] text-[#475569] flex items-center justify-center cursor-pointer"
              >
                <PanelLeftClose className="w-4 h-4" />
              </button>
            </div>

            {/* Month Filter Tabs */}
            <div className="flex items-center gap-1.5 overflow-x-auto pb-1 no-scrollbar">
              <button
                type="button"
                onClick={() => setSelectedMonth('all')}
                className={`h-7 px-3 rounded-md text-xs font-bold whitespace-nowrap transition-colors cursor-pointer shrink-0 ${
                  selectedMonth === 'all'
                    ? 'bg-[#0F2952] text-white'
                    : 'bg-[#F8FAFC] text-[#334155] border border-[#E2E8F0] hover:bg-[#EFF6FF]'
                }`}
              >
                Barchasi
              </button>
              {MONTH_DEFINITIONS.map((m) => (
                <button
                  key={m.month}
                  type="button"
                  onClick={() => setSelectedMonth(m.month)}
                  className={`h-7 px-2.5 rounded-md text-xs font-semibold whitespace-nowrap transition-colors cursor-pointer shrink-0 ${
                    selectedMonth === m.month
                      ? 'bg-[#0F2952] text-white'
                      : 'bg-white text-[#334155] border border-[#E2E8F0] hover:bg-[#EFF6FF]'
                  }`}
                >
                  {m.month}-Oy
                </button>
              ))}
            </div>
          </div>

          {/* Scrollable 36-week list */}
          <div className="flex-1 overflow-y-auto divide-y divide-[#EEF2F7]">
            {filteredWeeks.length === 0 ? (
              <div className="p-5 text-center text-xs text-[#64748B]">
                Mos hafta yoki mavzu topilmadi.
              </div>
            ) : (
              filteredWeeks.map((item) => {
                const unlocked = isWeekUnlocked(item.week);
                const active = item.week === selectedWeek;
                const weekDone = completedSet.has(dayKey(item.week, TOTAL_DAYS));
                return (
                  <button
                    key={item.week}
                    type="button"
                    onClick={() => handleSelectWeek(item.week)}
                    disabled={!unlocked}
                    className={`w-full text-left px-3.5 py-3 transition-colors border-l-[3px] ${
                      active
                        ? 'bg-[#EFF6FF] border-l-[#1D4ED8]'
                        : unlocked
                          ? 'bg-white border-l-transparent hover:bg-[#F8FAFC] cursor-pointer'
                          : 'bg-white border-l-transparent opacity-75 cursor-not-allowed'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span
                        className={`text-sm font-bold ${
                          active
                            ? 'text-[#0F2952]'
                            : unlocked
                              ? 'text-[#1E293B]'
                              : 'text-[#64748B]'
                        }`}
                      >
                        {item.title}
                      </span>
                      {unlocked ? (
                        <span
                          className={`inline-flex items-center gap-1 text-[11px] font-semibold ${
                            weekDone ? 'text-[#059669]' : 'text-[#1D4ED8]'
                          }`}
                        >
                          {weekDone ? (
                            <>
                              <Check className="w-3 h-3" />
                              Tayyor
                            </>
                          ) : (
                            <>
                              <Unlock className="w-3 h-3" />
                              Ochiq
                            </>
                          )}
                        </span>
                      ) : (
                        <span className="inline-flex items-center gap-1 text-[11px] font-medium text-[#94A3B8]">
                          <Lock className="w-3 h-3" />
                          Qulf
                        </span>
                      )}
                    </div>
                    <div className="text-[11px] font-medium text-[#64748B] mt-0.5">
                      {item.monthLabel}
                    </div>
                    <p className="text-[11.5px] leading-snug text-[#64748B] mt-1 line-clamp-2">
                      {item.summary}
                    </p>
                  </button>
                );
              })
            )}
          </div>
        </aside>

        {/* Right Main Workspace */}
        <section className="flex-1 min-w-0 flex flex-col bg-[#F1F5FB]">
          {/* Compact Top Status Bar */}
          <div className="bg-white border-b border-[#E2E8F0] px-4 sm:px-5 py-2.5 flex items-center justify-between gap-3 shrink-0">
            <div className="flex items-center gap-2.5 min-w-0">
              <button
                type="button"
                onClick={() => setSidebarOpenMobile(true)}
                aria-label="Haftalar ro‘yxatini ochish"
                className="lg:hidden h-8 px-2.5 rounded-lg border border-[#CBD5E1] bg-white text-[#0F2952] text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer shrink-0"
              >
                <PanelLeftOpen className="w-3.5 h-3.5" />
                <span>Haftalar</span>
              </button>
              <div className="min-w-0">
                <div className="flex items-center gap-2 text-sm font-bold text-[#0F2140] truncate">
                  <span>{currentWeekInfo.title}</span>
                  <span className="text-[#94A3B8]">·</span>
                  <span className="font-medium text-[#475569]">{currentWeekInfo.monthLabel}</span>
                  {canBypassLocks && (
                    <span className="px-1.5 py-0.5 rounded bg-[#EFF6FF] border border-[#BFDBFE] text-[#1D4ED8] text-[10px] font-bold shrink-0">
                      Ustoz
                    </span>
                  )}
                </div>
                <p className="text-[11.5px] text-[#64748B] truncate">
                  {openDaysInWeekCount}/7 kun ochiq · Keyingi kun uchun 100% natija
                </p>
              </div>
            </div>

            <div className="flex items-center gap-1.5 shrink-0">
              <button
                type="button"
                onClick={handlePrevWeek}
                disabled={selectedWeek <= 1}
                aria-label="Oldingi hafta"
                className="w-8 h-8 rounded-lg border border-[#CBD5E1] bg-white text-[#334155] hover:bg-[#EFF6FF] hover:text-[#1D4ED8] disabled:opacity-40 disabled:cursor-not-allowed flex items-center justify-center cursor-pointer transition-colors"
              >
                <ChevronLeft className="w-4 h-4" />
              </button>
              <button
                type="button"
                onClick={handleNextWeek}
                disabled={selectedWeek >= TOTAL_WEEKS || !isWeekUnlocked(selectedWeek + 1)}
                aria-label="Keyingi hafta"
                className="w-8 h-8 rounded-lg border border-[#CBD5E1] bg-white text-[#334155] hover:bg-[#EFF6FF] hover:text-[#1D4ED8] disabled:opacity-40 disabled:cursor-not-allowed flex items-center justify-center cursor-pointer transition-colors"
              >
                <ChevronRight className="w-4 h-4" />
              </button>
              <ZoomControl compact />
              <ThemeToggle compact />
              <button
                type="button"
                onClick={() => setFullscreen((prev) => !prev)}
                aria-label={fullscreen ? 'To‘liq ekrandan chiqish' : 'To‘liq ekran rejimi'}
                title={fullscreen ? 'Kichik rejimga qaytish (Esc)' : 'To‘liq ekran rejimi'}
                className={`w-8 h-8 rounded-lg border flex items-center justify-center cursor-pointer transition-colors ${
                  fullscreen
                    ? 'border-[#0F2952] bg-[#0F2952] text-white'
                    : 'border-[#0F2952]/70 bg-white text-[#0F2952] hover:bg-[#EFF6FF]'
                }`}
              >
                {fullscreen ? (
                  <Minimize2 className="w-3.5 h-3.5" />
                ) : (
                  <Maximize2 className="w-3.5 h-3.5" />
                )}
              </button>
            </div>
          </div>

          {/* Scrollable Body */}
          <div className="flex-1 overflow-y-auto px-3 sm:px-5 py-4 space-y-4">
            <div ref={feedTopRef} className="scroll-mt-4" />

            {/* Blue Gradient Hero Banner with Countdown Timer */}
            <div className="rounded-xl bg-gradient-to-r from-[#1E40AF] via-[#2563EB] to-[#3B82F6] text-white px-4 sm:px-6 py-4 shadow-[0_10px_28px_-14px_rgba(37,99,235,0.6)] flex flex-col md:flex-row md:items-center md:justify-between gap-4">
              <div className="min-w-0">
                <h1 className="text-base sm:text-lg lg:text-[20px] font-extrabold tracking-tight flex items-center gap-2 leading-snug">
                  <GraduationCap className="w-5 h-5 shrink-0 text-[#DBEAFE]" />
                  <span>
                    Haftalik sinov imtihoni — {gradeLabel} ({currentWeekInfo.monthLabel},{' '}
                    {currentWeekInfo.title})
                  </span>
                </h1>
                <p className="text-xs sm:text-[13px] text-white/90 mt-1">
                  Qog‘ozsiz 100% Raqamli Rejim: Kompyuter va Telefon Uchun
                </p>
              </div>

              {/* Timer Controls */}
              <div className="inline-flex flex-wrap items-center gap-1.5 bg-white/18 backdrop-blur-xs border border-white/25 rounded-xl px-2.5 py-2 self-start md:self-auto shrink-0">
                <div className="inline-flex items-center gap-1.5 px-1.5 font-mono text-sm font-extrabold tabular-nums">
                  <Clock className="w-4 h-4 text-[#BFDBFE]" />
                  <span>{formatTimer(secondsLeft)}</span>
                </div>
                <button
                  type="button"
                  onClick={() => handleSetTimerPreset(25)}
                  className={`h-7 px-2.5 rounded-md text-xs font-bold transition-colors cursor-pointer ${
                    timerPresetMinutes === 25 && !timerRunning
                      ? 'bg-white text-[#1D4ED8]'
                      : 'bg-white/90 text-[#1E3A8A] hover:bg-white'
                  }`}
                >
                  25m
                </button>
                <button
                  type="button"
                  onClick={() => handleSetTimerPreset(60)}
                  className={`h-7 px-2.5 rounded-md text-xs font-bold transition-colors cursor-pointer ${
                    timerPresetMinutes === 60 && !timerRunning
                      ? 'bg-white text-[#1D4ED8]'
                      : 'bg-white/90 text-[#1E3A8A] hover:bg-white'
                  }`}
                >
                  60m
                </button>
                <button
                  type="button"
                  onClick={handleToggleTimer}
                  className="h-7 px-3 rounded-md bg-white text-[#1D4ED8] hover:bg-[#EFF6FF] text-xs font-extrabold inline-flex items-center gap-1 shadow-xs cursor-pointer"
                >
                  {timerRunning ? (
                    <>
                      <Pause className="w-3 h-3" />
                      <span>Pauza</span>
                    </>
                  ) : (
                    <>
                      <Play className="w-3 h-3" />
                      <span>Start</span>
                    </>
                  )}
                </button>
                {(timerRunning || secondsLeft !== timerPresetMinutes * 60) && (
                  <button
                    type="button"
                    onClick={handleResetTimer}
                    aria-label="Taymerni qayta o‘rnatish"
                    className="h-7 w-7 rounded-md bg-white/20 hover:bg-white/30 text-white flex items-center justify-center cursor-pointer"
                  >
                    <RotateCcw className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>
            </div>

            {/* 7-Day Selector Tab Strip */}
            <div className="flex items-center gap-2 overflow-x-auto pb-1.5">
              {DAY_META.map((d) => {
                const key = dayKey(selectedWeek, d.day);
                const unlocked = isDayUnlocked(selectedWeek, d.day);
                const completed = completedSet.has(key);
                const active = d.day === selectedDay;
                return (
                  <button
                    key={d.day}
                    type="button"
                    disabled={!unlocked}
                    onClick={() => {
                      if (!unlocked) return;
                      setSelectedDay(d.day);
                    }}
                    className={`h-9 px-3.5 rounded-lg text-xs sm:text-[13px] font-bold inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 transition-all border ${
                      active
                        ? 'bg-[#15803D] border-[#15803D] text-white shadow-sm'
                        : completed
                          ? 'bg-[#DCFCE7] border-[#86EFAC] text-[#166534] hover:bg-[#BBF7D0] cursor-pointer'
                          : unlocked
                            ? 'bg-white border-[#CBD5E1] text-[#1E293B] hover:border-[#2563EB] hover:text-[#1D4ED8] cursor-pointer'
                            : 'bg-[#E8EEF5] border-[#D8E1EC] text-[#94A3B8] cursor-not-allowed'
                    }`}
                  >
                    {!unlocked && <Lock className="w-3 h-3 shrink-0" />}
                    <span>
                      {d.day}-Kun ({d.short})
                    </span>
                    {(completed || (active && dayPerfect)) && (
                      <Check className="w-3.5 h-3.5 shrink-0" />
                    )}
                  </button>
                );
              })}
            </div>

            {/* Main Questions Feed Container */}
            <ContentProtectionGuard>
              <div className="bg-white rounded-2xl border border-[#DCE5F2] shadow-[0_8px_28px_-20px_rgba(15,33,64,0.22)] p-4 sm:p-6 max-w-[980px] mx-auto w-full">
                {/* Section Title Row */}
                <div className="flex flex-wrap items-center justify-between gap-2 pb-4 border-b border-[#E2E8F0]">
                  <h2 className="text-sm sm:text-base font-extrabold text-[#1D4ED8]">
                    {currentWeekInfo.title} · {currentWeekInfo.summary}
                  </h2>
                  <span className="px-2.5 py-1 rounded-md bg-[#EFF6FF] border border-[#DBEAFE] text-[#1D4ED8] text-xs font-bold whitespace-nowrap">
                    ({currentDayMeta.full})
                  </span>
                </div>

                {/* Vertical Stack of Question Cards */}
                {dayQuestions.length === 0 ? (
                  <div className="py-12 text-center text-sm text-[#64748B]">
                    Bu hafta uchun hozircha savollar topilmadi.
                  </div>
                ) : (
                  <div className="mt-4 space-y-4">
                    {dayQuestions.map((q, qIdx) => {
                      const chosenIdx = currentAnswers[q.id];
                      const hasAnswered = chosenIdx !== undefined;
                      const isCorrectChoice = chosenIdx === q.correctIndex;
                      const hasOptionVisuals =
                        Boolean(q.optionSvgs?.some(Boolean)) ||
                        Boolean(q.optionImages?.some(Boolean));

                      return (
                        <article
                          key={q.id}
                          className="rounded-xl border border-[#E2E8F0] bg-white p-4 sm:p-5 transition-colors"
                        >
                          {/* Subject & Tier Badge */}
                          <div className="mb-2.5 flex items-center justify-between gap-2 flex-wrap">
                            <span className="inline-flex items-center px-2.5 py-0.5 rounded-md bg-[#EFF6FF] border border-[#DBEAFE] text-[#1D4ED8] text-[11px] font-bold">
                              {getBadgeLabel(q)}
                            </span>
                            {hasAnswered && (
                              <span
                                className={`inline-flex items-center gap-1 text-[11px] font-bold ${
                                  isCorrectChoice ? 'text-[#15803D]' : 'text-[#DC2626]'
                                }`}
                              >
                                {isCorrectChoice ? (
                                  <>
                                    <CheckCircle2 className="w-3.5 h-3.5" />
                                    To‘g‘ri
                                  </>
                                ) : (
                                  <>
                                    <XCircle className="w-3.5 h-3.5" />
                                    Noto‘g‘ri
                                  </>
                                )}
                              </span>
                            )}
                          </div>

                          {/* Question Prompt */}
                          <p className="text-[14.5px] sm:text-[15.5px] font-bold text-[#0F2140] leading-relaxed">
                            {qIdx + 1}. {q.prompt}
                          </p>

                          {/* Optional Visual */}
                          {(q.imageSvg || q.imageDataUrl) && (
                            <div className="mt-3">
                              <QuestionVisual
                                svg={q.imageSvg}
                                dataUrl={q.imageDataUrl}
                                alt={`Savol ${qIdx + 1} chizmasi`}
                              />
                            </div>
                          )}

                          {/* Options Grid (matches screenshot: 3 across on desktop, D wraps cleanly) */}
                          <div
                            className={`mt-3.5 grid gap-2.5 ${
                              hasOptionVisuals
                                ? 'grid-cols-1 sm:grid-cols-2'
                                : 'grid-cols-1 sm:grid-cols-2 lg:grid-cols-3'
                            }`}
                          >
                            {q.options.map((optText, optIdx) => {
                              const isSelected = chosenIdx === optIdx;
                              const isRightOption = optIdx === q.correctIndex;
                              let cls =
                                'border-[#CBD5E1] bg-white text-[#1E293B] hover:border-[#2563EB] hover:bg-[#F8FAFC] cursor-pointer';
                              if (hasAnswered) {
                                if (isRightOption) {
                                  cls =
                                    'border-[#16A34A] bg-[#ECFDF5] text-[#15803D] font-bold';
                                } else if (isSelected && !isRightOption) {
                                  cls =
                                    'border-[#EF4444] bg-[#FEF2F2] text-[#DC2626] font-semibold';
                                } else {
                                  cls = 'border-[#E2E8F0] bg-white text-[#64748B]';
                                }
                              }

                              const optSvg = q.optionSvgs?.[optIdx];
                              const optImg = q.optionImages?.[optIdx];

                              return (
                                <button
                                  key={optIdx}
                                  type="button"
                                  disabled={hasAnswered}
                                  onClick={() => handleSelectOption(q, optIdx)}
                                  className={`min-h-[42px] px-3.5 py-2 rounded-lg border-[1.5px] text-left text-sm transition-all flex items-center gap-2 ${cls}`}
                                >
                                  <span className="shrink-0 font-bold">
                                    {OPTION_LETTERS[optIdx]})
                                  </span>
                                  <span className="min-w-0 flex-1 leading-snug">
                                    {optText}
                                    {(optSvg || optImg) && (
                                      <span className="block mt-1.5">
                                        <QuestionVisual
                                          svg={optSvg}
                                          dataUrl={optImg}
                                          alt={`${OPTION_LETTERS[optIdx]} varianti`}
                                          compact
                                          allowZoom={false}
                                        />
                                      </span>
                                    )}
                                  </span>
                                </button>
                              );
                            })}
                          </div>

                          {/* Instant Inline Explanation Box */}
                          {hasAnswered && (
                            <div className="mt-3.5 rounded-lg border border-[#DBEAFE] bg-[#EFF6FF] px-3.5 py-2.5 flex items-start gap-2 text-xs sm:text-[13px] text-[#1E40AF]">
                              <Lightbulb className="w-4 h-4 shrink-0 text-[#D97706] mt-0.5" />
                              <div className="leading-relaxed">
                                <span className="font-bold">Yechim: </span>
                                <span>
                                  {q.explanation ||
                                    `To‘g‘ri javob: ${OPTION_LETTERS[q.correctIndex]}) ${q.options[q.correctIndex]}.`}
                                </span>
                              </div>
                            </div>
                          )}
                        </article>
                      );
                    })}
                  </div>
                )}

                {/* Day Summary & Action Footer */}
                {dayQuestions.length > 0 && (
                  <div className="mt-5 pt-4 border-t border-[#E2E8F0] flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
                    <div className="text-xs sm:text-sm text-[#334155]">
                      <span className="font-bold text-[#0F2140]">
                        Natija: {correctCount}/{dayQuestions.length} to‘g‘ri
                      </span>
                      <span className="mx-1.5 text-[#94A3B8]">·</span>
                      <span
                        className={`font-bold ${
                          dayPerfect
                            ? 'text-[#15803D]'
                            : allAnswered
                              ? 'text-[#D97706]'
                              : 'text-[#64748B]'
                        }`}
                      >
                        {accuracyPercent}%
                      </span>
                      {answeredCount < dayQuestions.length && (
                        <span className="ml-2 text-[#64748B]">
                          ({answeredCount}/{dayQuestions.length} savol belgilandi)
                        </span>
                      )}
                      {dayPerfect && (
                        <span className="ml-2 inline-flex items-center gap-1 text-[#15803D] font-bold">
                          <CheckCircle2 className="w-3.5 h-3.5" />
                          Keyingi kun ochildi!
                        </span>
                      )}
                    </div>

                    <div className="flex flex-wrap items-center gap-2">
                      {answeredCount > 0 && (
                        <button
                          type="button"
                          onClick={handleRetryDay}
                          className="h-9 px-3.5 rounded-lg border border-[#CBD5E1] bg-white hover:bg-[#F8FAFC] text-[#334155] text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
                        >
                          <RotateCcw className="w-3.5 h-3.5" />
                          <span>Qayta ishlash</span>
                        </button>
                      )}
                      {(dayPerfect || canBypassLocks) &&
                        (selectedDay < TOTAL_DAYS || selectedWeek < TOTAL_WEEKS) && (
                          <button
                            type="button"
                            onClick={handleAdvanceNextDay}
                            className="h-9 px-4 rounded-lg bg-[#15803D] hover:bg-[#166534] text-white text-xs font-bold inline-flex items-center gap-1.5 shadow-xs cursor-pointer"
                          >
                            <span>
                              {selectedDay < TOTAL_DAYS
                                ? `${selectedDay + 1}-Kunga o‘tish`
                                : `${selectedWeek + 1}-Haftaga o‘tish`}
                            </span>
                            <ArrowRight className="w-3.5 h-3.5" />
                          </button>
                        )}
                    </div>
                  </div>
                )}
              </div>
            </ContentProtectionGuard>
          </div>
        </section>
      </div>
    </div>
  );
}
