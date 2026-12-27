import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  Calculator,
  CheckCircle2,
  ClipboardList,
  Clock,
  Lightbulb,
  Maximize2,
  Minimize2,
  Pause,
  Play,
  RotateCcw,
  Target,
  Trophy,
  X,
  XCircle,
} from 'lucide-react';
import type { Difficulty, Question, Subject } from '../types.ts';
import { ContentProtectionGuard } from './ContentProtectionGuard.tsx';
import { QuestionVisual } from './QuestionVisual.tsx';
import { ThemeToggle } from './ThemeToggle.tsx';
import { ZoomControl } from './ZoomControl.tsx';
import { OPTION_LETTERS, formatTimer } from '../lib/examUtils.ts';

interface FullExamSheetViewProps {
  questions: Question[];
  onAddXp?: (xp: number) => void;
}

type CatalogFilter = 'all' | 'stage1_math' | 'stage2_logic' | 'stage2_english';

interface ExamCardConfig {
  id: string;
  filterGroup: Exclude<CatalogFilter, 'all'>;
  eyebrow: string;
  title: string;
  description: string;
  rangeLabel: string;
  subject: Subject;
  stage: 1 | 2;
  variant: 1 | 2 | 3;
  questionCount: 30 | 40;
  startNumber: 1 | 41;
  durationMinutes: 60 | 65;
  multiVariant?: boolean;
  bannerTitle: string;
  bannerSubtitle: string;
}

interface ExamSectionDef {
  id: 'A' | 'B' | 'C';
  startIndex: number;
  endIndex: number;
  title: string;
  tierLabel: string;
  badgeClass: string;
}

interface VariantBestRecord {
  bestCorrect: number;
  total: number;
  completedAt: string;
}

const HISTORY_STORAGE_KEY = 'pm_full_exam_history_v2';
const NOTES_STORAGE_KEY = 'pm_full_exam_notes_v2';

const FILTER_TABS: { id: CatalogFilter; label: string }[] = [
  { id: 'all', label: 'Barchasi' },
  { id: 'stage1_math', label: '1-Bosqich Matematika' },
  { id: 'stage2_logic', label: '2-Bosqich Mantiq' },
  { id: 'stage2_english', label: '2-Bosqich B1 Ingliz' },
];

const EXAM_CARDS: ExamCardConfig[] = [
  {
    id: 's1_math_v1',
    filterGroup: 'stage1_math',
    eyebrow: '1-Bosqich · 1-Variant',
    title: 'Matematika Aqlli Mashqi',
    description: 'A, B va C toifa olimpiada masalalari, batafsil yechim va tezkor taymer bilan.',
    rangeLabel: '1–30 savol',
    subject: 'matematika',
    stage: 1,
    variant: 1,
    questionCount: 30,
    startNumber: 1,
    durationMinutes: 60,
    bannerTitle: 'Prezident Maktabi 1-Bosqich To‘liq Mashqi (30 Savol • Matematika)',
    bannerSubtitle: '10 ta A-toifa + 10 ta B-toifa + 10 ta C-toifa · Haqiqiy Imtihon Standarti (60:00)',
  },
  {
    id: 's1_math_v2',
    filterGroup: 'stage1_math',
    eyebrow: '1-Bosqich · 2-Variant',
    title: 'Matematika',
    description: 'Ikkinchi mustaqil variant — A, B va C toifa olimpiada masalalari, batafsil yechim va tezkor taymer bilan.',
    rangeLabel: '1–30 savol',
    subject: 'matematika',
    stage: 1,
    variant: 2,
    questionCount: 30,
    startNumber: 1,
    durationMinutes: 60,
    bannerTitle: 'Prezident Maktabi 1-Bosqich: Matematika (30 Savol • 2-Variant)',
    bannerSubtitle: '10 ta A-toifa + 10 ta B-toifa + 10 ta C-toifa · Haqiqiy Imtihon Standarti (60:00)',
  },
  {
    id: 's2_logic_v1',
    filterGroup: 'stage2_logic',
    eyebrow: '2-Bosqich · 1-Qism · 1-Variant',
    title: 'Mantiq: Tanqidiy fikrlash va muammoli masalalar',
    description: 'Dalillarni tahlil qilish, jadval, fazoviy va mantiqiy masalalar to‘plami.',
    rangeLabel: '1–40 savol',
    subject: 'mantiq',
    stage: 2,
    variant: 1,
    questionCount: 40,
    startNumber: 1,
    durationMinutes: 65,
    bannerTitle: '2-Bosqich 1-Qism: Mantiq sinov imtihoni (40 Savol • 1-Variant)',
    bannerSubtitle: 'Tanqidiy fikrlash va muammoli masalalar · Cambridge uslubida (65:00)',
  },
  {
    id: 's2_logic_v2',
    filterGroup: 'stage2_logic',
    eyebrow: '2-Bosqich · 1-Qism · 2-Variant',
    title: 'Mantiq: Tanqidiy fikrlash va muammoli masalalar',
    description: 'Ikkinchi mustaqil variant — murakkabroq mantiqiy tuzoqlar va algoritmlar.',
    rangeLabel: '1–40 savol',
    subject: 'mantiq',
    stage: 2,
    variant: 2,
    questionCount: 40,
    startNumber: 1,
    durationMinutes: 65,
    bannerTitle: '2-Bosqich 1-Qism: Mantiq sinov imtihoni (40 Savol • 2-Variant)',
    bannerSubtitle: 'Tanqidiy fikrlash va muammoli masalalar · Cambridge uslubida (65:00)',
  },
  {
    id: 's2_logic_v3',
    filterGroup: 'stage2_logic',
    eyebrow: '2-Bosqich · 1-Qism · 3-Variant',
    title: 'Mantiq: Tanqidiy fikrlash va muammoli masalalar',
    description: 'Uchinchi yakuniy variant — to‘liq Cambridge uslubidagi sinov testi.',
    rangeLabel: '1–40 savol',
    subject: 'mantiq',
    stage: 2,
    variant: 3,
    questionCount: 40,
    startNumber: 1,
    durationMinutes: 65,
    bannerTitle: '2-Bosqich 1-Qism: Mantiq sinov imtihoni (40 Savol • 3-Variant)',
    bannerSubtitle: 'Tanqidiy fikrlash va muammoli masalalar · Cambridge uslubida (65:00)',
  },
  {
    id: 's2_eng_v1',
    filterGroup: 'stage2_english',
    eyebrow: '2-Bosqich · 2-Qism · 1-Variant',
    title: 'B1 Ingliz tili: O‘qib tushunish va grammatika',
    description: 'Akademik matnlar, grammatika, so‘z yasash va mazmunga oid savollar.',
    rangeLabel: '41–80 savol',
    subject: 'ingliz_tili',
    stage: 2,
    variant: 1,
    questionCount: 40,
    startNumber: 41,
    durationMinutes: 65,
    bannerTitle: '2-Bosqich 2-Qism: B1 Ingliz tili (41–80 Savol • 1-Variant)',
    bannerSubtitle: 'O‘qib tushunish va grammatika · Haqiqiy Imtihon Standarti (65:00)',
  },
  {
    id: 's2_eng_v2',
    filterGroup: 'stage2_english',
    eyebrow: '2-Bosqich · 2-Qism · 2-Variant',
    title: 'B1 Ingliz tili: O‘qib tushunish va grammatika',
    description: 'Ikkinchi B1 darajadagi ingliz tili imtihon varianti.',
    rangeLabel: '41–80 savol',
    subject: 'ingliz_tili',
    stage: 2,
    variant: 2,
    questionCount: 40,
    startNumber: 41,
    durationMinutes: 65,
    bannerTitle: '2-Bosqich 2-Qism: B1 Ingliz tili (41–80 Savol • 2-Variant)',
    bannerSubtitle: 'O‘qib tushunish va grammatika · Haqiqiy Imtihon Standarti (65:00)',
  },
  {
    id: 's2_eng_v3',
    filterGroup: 'stage2_english',
    eyebrow: '2-Bosqich · 2-Qism · 3-Variant',
    title: 'B1 Ingliz tili: O‘qib tushunish va grammatika',
    description: 'Uchinchi yakuniy B1 ingliz tili sinov imtihoni.',
    rangeLabel: '41–80 savol',
    subject: 'ingliz_tili',
    stage: 2,
    variant: 3,
    questionCount: 40,
    startNumber: 41,
    durationMinutes: 65,
    bannerTitle: '2-Bosqich 2-Qism: B1 Ingliz tili (41–80 Savol • 3-Variant)',
    bannerSubtitle: 'O‘qib tushunish va grammatika · Haqiqiy Imtihon Standarti (65:00)',
  },
];

function getSectionsForExam(config: ExamCardConfig): ExamSectionDef[] {
  const s = config.startNumber;
  if (config.questionCount === 30) {
    return [
      {
        id: 'A',
        startIndex: 0,
        endIndex: 10,
        title: `I BO‘LIM: A-TOIFA SAVOLLAR (${s}–${s + 9} • Bazaviy Tezlik — Tavsiya etilgan vaqt: 10 daqiqa)`,
        tierLabel: 'A-Toifa',
        badgeClass: 'bg-[#ECFDF5] border-[#A7F3D0] text-[#047857]',
      },
      {
        id: 'B',
        startIndex: 10,
        endIndex: 20,
        title: `II BO‘LIM: B-TOIFA SAVOLLAR (${s + 10}–${s + 19} • O‘rta Mantiq va Tahlil — Tavsiya etilgan vaqt: 20 daqiqa)`,
        tierLabel: 'B-Toifa',
        badgeClass: 'bg-[#EFF6FF] border-[#BFDBFE] text-[#1D4ED8]',
      },
      {
        id: 'C',
        startIndex: 20,
        endIndex: 30,
        title: `III BO‘LIM: C-TOIFA SAVOLLAR (${s + 20}–${s + 29} • Murakkab Masalalar — Tavsiya etilgan vaqt: 30 daqiqa)`,
        tierLabel: 'C-Toifa',
        badgeClass: 'bg-[#F5F3FF] border-[#DDD6FE] text-[#6D28D9]',
      },
    ];
  }
  return [
    {
      id: 'A',
      startIndex: 0,
      endIndex: 14,
      title: `I BO‘LIM: A-TOIFA SAVOLLAR (${s}–${s + 13} • Asosiy ko‘nikmalar — Tavsiya etilgan vaqt: 18 daqiqa)`,
      tierLabel: 'A-Toifa',
      badgeClass: 'bg-[#ECFDF5] border-[#A7F3D0] text-[#047857]',
    },
    {
      id: 'B',
      startIndex: 14,
      endIndex: 28,
      title: `II BO‘LIM: B-TOIFA SAVOLLAR (${s + 14}–${s + 27} • Chuqur tahlil — Tavsiya etilgan vaqt: 24 daqiqa)`,
      tierLabel: 'B-Toifa',
      badgeClass: 'bg-[#EFF6FF] border-[#BFDBFE] text-[#1D4ED8]',
    },
    {
      id: 'C',
      startIndex: 28,
      endIndex: 40,
      title: `III BO‘LIM: C-TOIFA SAVOLLAR (${s + 28}–${s + 39} • Murakkab topshiriqlar — Tavsiya etilgan vaqt: 23 daqiqa)`,
      tierLabel: 'C-Toifa',
      badgeClass: 'bg-[#F5F3FF] border-[#DDD6FE] text-[#6D28D9]',
    },
  ];
}

function getBannerAccent(subject: Subject): string {
  if (subject === 'mantiq') return 'from-[#3730A3] via-[#4338CA] to-[#6366F1]';
  if (subject === 'ingliz_tili') return 'from-[#065F46] via-[#047857] to-[#0D9488]';
  return 'from-[#1E3A8A] via-[#1D4ED8] to-[#2563EB]';
}

function loadHistory(): Record<string, VariantBestRecord> {
  try {
    const raw = window.localStorage.getItem(HISTORY_STORAGE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === 'object' ? parsed : {};
  } catch {
    return {};
  }
}

function saveHistory(history: Record<string, VariantBestRecord>) {
  try {
    window.localStorage.setItem(HISTORY_STORAGE_KEY, JSON.stringify(history));
  } catch {
    // ignore storage quota errors
  }
}

function loadNotes(): Record<string, string> {
  try {
    const raw = window.localStorage.getItem(NOTES_STORAGE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === 'object' ? parsed : {};
  } catch {
    return {};
  }
}

function saveNotes(notes: Record<string, string>) {
  try {
    window.localStorage.setItem(NOTES_STORAGE_KEY, JSON.stringify(notes));
  } catch {
    // ignore storage quota errors
  }
}

function buildExamQuestions(
  pool: Question[],
  config: ExamCardConfig,
  variantOverride: 1 | 2 | 3,
): Question[] {
  if (pool.length === 0) return [];
  const total = config.questionCount;
  const aEnd = total === 30 ? 10 : 14;
  const bEnd = total === 30 ? 20 : 28;
  const offset = (config.stage - 1) * 17 + (variantOverride - 1) * 11;

  const rotate = (arr: Question[], shift: number): Question[] => {
    if (arr.length <= 1) return arr;
    const s = ((shift % arr.length) + arr.length) % arr.length;
    return [...arr.slice(s), ...arr.slice(0, s)];
  };

  const subjPool = pool.filter((q) => q.subject === config.subject);
  const otherPool = pool.filter((q) => q.subject !== config.subject);

  const byDiff = (items: Question[], diff: Difficulty) =>
    rotate(
      items.filter((q) => q.difficulty === diff),
      offset,
    );

  const chosen: Question[] = [];
  const usedIds = new Set<string>();

  const take = (source: Question[], count: number) => {
    for (const q of source) {
      if (chosen.length >= count) break;
      if (!usedIds.has(q.id)) {
        usedIds.add(q.id);
        chosen.push(q);
      }
    }
  };

  // Fill A-toifa
  take(byDiff(subjPool, 'oson'), aEnd);
  take(rotate(subjPool, offset), aEnd);
  take(byDiff(otherPool, 'oson'), aEnd);
  take(rotate(pool, offset), aEnd);

  // Fill B-toifa
  take(byDiff(subjPool, 'orta'), bEnd);
  take(rotate(subjPool, offset + 5), bEnd);
  take(byDiff(otherPool, 'orta'), bEnd);
  take(rotate(pool, offset + 13), bEnd);

  // Fill C-toifa
  take(byDiff(subjPool, 'qiyin'), total);
  take(rotate(subjPool, offset + 9), total);
  take(byDiff(otherPool, 'qiyin'), total);
  take(rotate(pool, offset + 21), total);

  // Fallback if total published bank has fewer than `total` unique questions
  let idx = 0;
  while (chosen.length < total && pool.length > 0) {
    const src = pool[(idx + offset) % pool.length];
    chosen.push(src);
    idx += 1;
  }

  return chosen.slice(0, total);
}

export function FullExamSheetView({ questions, onAddXp }: FullExamSheetViewProps) {
  const [mode, setMode] = useState<'list' | 'exam'>('list');
  const [catalogFilter, setCatalogFilter] = useState<CatalogFilter>('all');
  const [activeCardId, setActiveCardId] = useState<string>(EXAM_CARDS[0].id);
  const [subVariant, setSubVariant] = useState<1 | 2 | 3>(1);
  const [fullscreen, setFullscreen] = useState(false);
  const [mobilePanelOpen, setMobilePanelOpen] = useState(false);

  const [answers, setAnswers] = useState<Record<number, number>>({});
  const [submitted, setSubmitted] = useState(false);
  const [confirmFinishOpen, setConfirmFinishOpen] = useState(false);
  const [highlightedSlot, setHighlightedSlot] = useState<number | null>(null);

  const [secondsLeft, setSecondsLeft] = useState(60 * 60);
  const [timerRunning, setTimerRunning] = useState(false);

  const [history, setHistory] = useState<Record<string, VariantBestRecord>>(() => loadHistory());
  const [notesMap, setNotesMap] = useState<Record<string, string>>(() => loadNotes());

  const topRef = useRef<HTMLDivElement | null>(null);
  const highlightTimerRef = useRef<number | null>(null);

  const activeConfig = useMemo(
    () => EXAM_CARDS.find((c) => c.id === activeCardId) || EXAM_CARDS[0],
    [activeCardId],
  );

  const effectiveVariant: 1 | 2 | 3 = activeConfig.multiVariant ? subVariant : activeConfig.variant;
  const attemptStorageKey = activeConfig.multiVariant
    ? `${activeConfig.id}_v${effectiveVariant}`
    : activeConfig.id;

  const publishedPool = useMemo(
    () => questions.filter((q) => q.status === 'published' || !q.status),
    [questions],
  );

  const examQuestions = useMemo(
    () => buildExamQuestions(publishedPool, activeConfig, effectiveVariant),
    [publishedPool, activeConfig, effectiveVariant],
  );

  const sections = useMemo(() => getSectionsForExam(activeConfig), [activeConfig]);
  const totalSlots = examQuestions.length;
  const endNumber = activeConfig.startNumber + totalSlots - 1;
  const answeredCount = useMemo(
    () => Object.keys(answers).filter((k) => Number(k) < totalSlots).length,
    [answers, totalSlots],
  );

  const currentNote = notesMap[attemptStorageKey] || '';

  useEffect(() => {
    saveHistory(history);
  }, [history]);

  useEffect(() => {
    saveNotes(notesMap);
  }, [notesMap]);

  useEffect(() => {
    if (!timerRunning || submitted) return;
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
  }, [timerRunning, submitted]);

  useEffect(() => {
    if (!fullscreen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setFullscreen(false);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [fullscreen]);

  useEffect(() => {
    return () => {
      if (highlightTimerRef.current !== null) {
        window.clearTimeout(highlightTimerRef.current);
      }
    };
  }, []);

  const scoreSummary = useMemo(() => {
    let totalCorrect = 0;
    const sectionScores = { A: 0, B: 0, C: 0 };
    for (let i = 0; i < totalSlots; i++) {
      if (answers[i] === examQuestions[i].correctIndex) {
        totalCorrect += 1;
        const sec = sections.find((s) => i >= s.startIndex && i < s.endIndex);
        if (sec) sectionScores[sec.id] += 1;
      }
    }
    const percent = totalSlots > 0 ? Math.round((totalCorrect / totalSlots) * 100) : 0;
    return { totalCorrect, percent, sectionScores };
  }, [answers, examQuestions, sections, totalSlots]);

  const handleSelectOption = (slotIndex: number, optionIndex: number) => {
    if (submitted) return;
    setAnswers((prev) => ({ ...prev, [slotIndex]: optionIndex }));
    setConfirmFinishOpen(false);
  };

  const finalizeExam = useCallback(() => {
    setSubmitted(true);
    setTimerRunning(false);
    setConfirmFinishOpen(false);

    let correct = 0;
    for (let i = 0; i < examQuestions.length; i++) {
      if (answers[i] === examQuestions[i].correctIndex) correct += 1;
    }

    setHistory((prev) => {
      const existing = prev[attemptStorageKey];
      if (!existing || correct >= existing.bestCorrect) {
        return {
          ...prev,
          [attemptStorageKey]: {
            bestCorrect: correct,
            total: examQuestions.length,
            completedAt: new Date().toISOString().slice(0, 10),
          },
        };
      }
      return prev;
    });

    if (onAddXp && correct > 0) {
      onAddXp(correct * 5);
    }

    topRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }, [answers, attemptStorageKey, examQuestions, onAddXp]);

  const handleFinishClick = () => {
    if (submitted) return;
    if (answeredCount < totalSlots && !confirmFinishOpen) {
      setConfirmFinishOpen(true);
      return;
    }
    finalizeExam();
  };

  const handleRestart = () => {
    setAnswers({});
    setSubmitted(false);
    setConfirmFinishOpen(false);
    setTimerRunning(false);
    setSecondsLeft(activeConfig.durationMinutes * 60);
    topRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  };

  const handleOpenCard = (card: ExamCardConfig) => {
    setActiveCardId(card.id);
    setSubVariant(1);
    setAnswers({});
    setSubmitted(false);
    setConfirmFinishOpen(false);
    setTimerRunning(false);
    setSecondsLeft(card.durationMinutes * 60);
    setMode('exam');
    topRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  };

  const handleSwitchSubVariant = (v: 1 | 2 | 3) => {
    if (v === subVariant) return;
    setSubVariant(v);
    setAnswers({});
    setSubmitted(false);
    setConfirmFinishOpen(false);
    setTimerRunning(false);
    setSecondsLeft(activeConfig.durationMinutes * 60);
    topRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  };

  const handleJumpToQuestion = (slotIndex: number) => {
    const el = document.getElementById(`full-exam-q-${slotIndex}`);
    if (el) {
      el.scrollIntoView({ behavior: 'smooth', block: 'center' });
    }
    setHighlightedSlot(slotIndex);
    if (highlightTimerRef.current !== null) {
      window.clearTimeout(highlightTimerRef.current);
    }
    highlightTimerRef.current = window.setTimeout(() => {
      setHighlightedSlot(null);
      highlightTimerRef.current = null;
    }, 1200);
  };

  const handleNoteChange = (val: string) => {
    setNotesMap((prev) => ({ ...prev, [attemptStorageKey]: val }));
  };

  const elapsedSeconds = Math.max(0, activeConfig.durationMinutes * 60 - secondsLeft);

  const visibleCards = useMemo(
    () =>
      catalogFilter === 'all'
        ? EXAM_CARDS
        : EXAM_CARDS.filter((c) => c.filterGroup === catalogFilter),
    [catalogFilter],
  );

  // ==================== CATALOG SCREEN (matches attached 8-card screenshot) ====================
  if (mode === 'list') {
    return (
      <section className="max-w-[1280px] mx-auto px-4 sm:px-6 lg:px-8 py-5 sm:py-6">
        <div className="space-y-5">
          {/* Header */}
          <div>
            <h1 className="font-display text-2xl sm:text-[28px] font-extrabold text-[#0F2140] tracking-tight">
              1- va 2-Bosqich Sinov Imtihonlari
            </h1>
            <p className="text-xs sm:text-sm text-[#64748B] mt-1">
              Barcha variantlar cheklovsiz ochiq. Real imtihon vaqtida yechib, natijani darhol
              tekshiring.
            </p>
          </div>

          {/* 4 Filter Pills */}
          <div className="flex flex-wrap items-center gap-2">
            {FILTER_TABS.map((tab) => {
              const active = catalogFilter === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setCatalogFilter(tab.id)}
                  className={`h-9 px-4 rounded-lg text-xs sm:text-[13px] font-bold transition-colors cursor-pointer border ${
                    active
                      ? 'bg-[#1E3A8A] border-[#1E3A8A] text-white shadow-xs'
                      : 'bg-white border-[#E2E8F0] text-[#334155] hover:bg-[#EFF6FF] hover:border-[#BFDBFE]'
                  }`}
                >
                  {tab.label}
                </button>
              );
            })}
          </div>

          {/* 3-Column Card Grid (Exact 8 Cards) */}
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
            {visibleCards.map((card) => {
              const record = card.multiVariant
                ? ([1, 2, 3] as const)
                    .map((v) => history[`${card.id}_v${v}`])
                    .filter(Boolean)
                    .sort((a, b) => b.bestCorrect - a.bestCorrect)[0]
                : history[card.id];

              return (
                <button
                  key={card.id}
                  type="button"
                  onClick={() => handleOpenCard(card)}
                  className="text-left rounded-xl border border-[#E2E8F0] bg-white hover:border-[#2563EB] hover:shadow-[0_12px_28px_-18px_rgba(37,99,235,0.4)] p-5 flex flex-col justify-between min-h-[168px] transition-all cursor-pointer group"
                >
                  <div>
                    <div className="flex items-center justify-between gap-2 mb-1.5">
                      <span className="text-[11.5px] font-bold text-[#1D4ED8]">{card.eyebrow}</span>
                      {record && (
                        <span className="inline-flex items-center gap-1 text-[11px] font-bold text-[#059669]">
                          <Trophy className="w-3 h-3" />
                          {record.bestCorrect}/{record.total}
                        </span>
                      )}
                    </div>
                    <h2 className="text-[15.5px] sm:text-base font-extrabold text-[#0F2140] leading-snug group-hover:text-[#1D4ED8] transition-colors">
                      {card.title}
                    </h2>
                    <p className="text-[12.5px] text-[#64748B] mt-2 leading-relaxed line-clamp-2">
                      {card.description}
                    </p>
                  </div>

                  <div className="mt-5 pt-3 border-t border-[#F1F5F9] flex items-center justify-between gap-2 text-xs">
                    <span className="inline-flex items-center gap-1.5 text-[#64748B] font-mono text-[11.5px]">
                      <span>{card.rangeLabel}</span>
                      <span>·</span>
                      <Clock className="w-3 h-3 text-[#94A3B8]" />
                      <span>{card.durationMinutes} daq</span>
                    </span>
                    <span className="font-bold text-[#1E3A8A] group-hover:translate-x-0.5 transition-transform whitespace-nowrap">
                      Boshlash →
                    </span>
                  </div>
                </button>
              );
            })}
          </div>
        </div>
      </section>
    );
  }

  // ==================== EXAM WORKSPACE ====================
  const outerCls = fullscreen
    ? 'fixed inset-0 z-50 bg-[#EEF2F7] flex flex-col overflow-hidden'
    : 'max-w-[1280px] mx-auto px-4 sm:px-6 lg:px-8 py-4 sm:py-5';

  const cardShellCls = fullscreen
    ? 'flex flex-col flex-1 min-h-0 overflow-hidden bg-[#EEF2F7]'
    : 'flex flex-col rounded-2xl border border-[#D6E4F7] bg-[#EEF2F7] shadow-[0_12px_36px_-22px_rgba(37,99,235,0.24)]';

  return (
    <div className={outerCls}>
      <div className={cardShellCls}>
        {/* Top White Action Bar */}
        <div
          className={`bg-white border-b border-[#E2E8F0] px-4 sm:px-5 py-2.5 flex items-center justify-between gap-3 shrink-0 ${
            fullscreen ? '' : 'rounded-t-2xl'
          }`}
        >
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMode('list')}
              className="h-8 px-3 rounded-lg border border-[#CBD5E1] bg-white hover:bg-[#F8FAFC] text-[#0F2140] text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer shrink-0 transition-colors"
            >
              <ArrowLeft className="w-3.5 h-3.5" />
              <span>Ro‘yxat</span>
            </button>
            <div className="min-w-0">
              <div className="text-sm font-extrabold text-[#0F2140] truncate">
                {activeConfig.title}
              </div>
              <div className="text-[11.5px] text-[#64748B] truncate">
                {activeConfig.eyebrow}
                {activeConfig.multiVariant ? ` · ${subVariant}-Variant` : ''} ·{' '}
                {activeConfig.startNumber}–{endNumber} savol · {activeConfig.durationMinutes} daq
              </div>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            {activeConfig.multiVariant && (
              <div className="hidden sm:inline-flex items-center gap-1 p-0.5 rounded-lg bg-[#F1F5F9] border border-[#E2E8F0]">
                {([1, 2, 3] as const).map((v) => (
                  <button
                    key={v}
                    type="button"
                    onClick={() => handleSwitchSubVariant(v)}
                    className={`h-7 px-2.5 rounded-md text-xs font-bold cursor-pointer transition-colors ${
                      subVariant === v
                        ? 'bg-[#1E3A8A] text-white'
                        : 'text-[#475569] hover:text-[#0F2140]'
                    }`}
                  >
                    {v}-Var
                  </button>
                ))}
              </div>
            )}

            <ZoomControl compact />
            <ThemeToggle compact />
            <button
              type="button"
              onClick={() => setFullscreen((prev) => !prev)}
              aria-label={fullscreen ? 'To‘liq ekrandan chiqish' : 'To‘liq ekran rejimi'}
              title={fullscreen ? 'Kichik rejim (Esc)' : 'To‘liq ekran rejimi'}
              className={`w-8 h-8 rounded-lg border flex items-center justify-center cursor-pointer transition-colors shrink-0 ${
                fullscreen
                  ? 'border-[#1E3A8A] bg-[#1E3A8A] text-white'
                  : 'border-[#CBD5E1] bg-white text-[#334155] hover:bg-[#EFF6FF] hover:text-[#1D4ED8]'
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

        {/* Full-Width Colored Hero Banner */}
        <div
          className={`bg-gradient-to-r ${getBannerAccent(activeConfig.subject)} text-white px-4 sm:px-6 py-3.5 flex flex-col md:flex-row md:items-center md:justify-between gap-3 shrink-0`}
        >
          <div className="min-w-0">
            <h1 className="text-[15px] sm:text-lg font-extrabold tracking-tight flex items-center gap-2 leading-snug">
              <Target className="w-5 h-5 text-[#FDE68A] shrink-0" />
              <span>
                {activeConfig.bannerTitle}
                {activeConfig.multiVariant ? ` · ${subVariant}-Variant` : ''}
              </span>
            </h1>
            <p className="text-xs text-white/90 mt-0.5">{activeConfig.bannerSubtitle}</p>
          </div>

          <div className="inline-flex items-center gap-1.5 bg-white/15 backdrop-blur-xs border border-white/25 rounded-xl px-2.5 py-1.5 self-start md:self-auto shrink-0">
            <div className="inline-flex items-center gap-1.5 px-1.5 font-mono text-sm font-extrabold tabular-nums">
              <Clock className="w-4 h-4 text-[#BFDBFE]" />
              <span>{formatTimer(secondsLeft)}</span>
            </div>
            <button
              type="button"
              onClick={() => {
                if (submitted) return;
                if (secondsLeft === 0) setSecondsLeft(activeConfig.durationMinutes * 60);
                setTimerRunning((prev) => !prev);
              }}
              disabled={submitted}
              className="h-7 px-3 rounded-md bg-white text-[#1E3A8A] hover:bg-[#EFF6FF] disabled:opacity-60 text-xs font-extrabold inline-flex items-center gap-1 cursor-pointer"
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
            <button
              type="button"
              onClick={() => {
                setTimerRunning(false);
                setSecondsLeft(activeConfig.durationMinutes * 60);
              }}
              className="h-7 px-2.5 rounded-md bg-white/90 hover:bg-white text-[#1E3A8A] text-xs font-bold cursor-pointer"
            >
              {activeConfig.durationMinutes}m
            </button>
          </div>
        </div>

        {/* Mobile 3-variant switcher */}
        {activeConfig.multiVariant && (
          <div className="sm:hidden bg-white border-b border-[#E2E8F0] px-4 py-2 flex items-center gap-1.5">
            {([1, 2, 3] as const).map((v) => (
              <button
                key={v}
                type="button"
                onClick={() => handleSwitchSubVariant(v)}
                className={`flex-1 h-8 rounded-lg text-xs font-bold cursor-pointer border ${
                  subVariant === v
                    ? 'bg-[#1E3A8A] border-[#1E3A8A] text-white'
                    : 'bg-[#F8FAFC] border-[#CBD5E1] text-[#334155]'
                }`}
              >
                {v}-Variant
              </button>
            ))}
          </div>
        )}

        {/* Two-Column Exam Body (scrolls natively on normal view so sticky panel always works) */}
        <div
          className={`px-3 sm:px-5 lg:px-6 py-4 sm:py-5 ${
            fullscreen ? 'flex-1 min-h-0 overflow-y-auto' : 'rounded-b-2xl'
          }`}
        >
          <div ref={topRef} className="scroll-mt-24" />

          <div className="grid grid-cols-1 lg:grid-cols-[minmax(0,1fr)_308px] gap-5 items-start">
            {/* Left Main Question Column */}
            <ContentProtectionGuard>
              <div className="bg-white rounded-2xl border border-[#DCE5F2] shadow-[0_8px_28px_-20px_rgba(15,33,64,0.2)] p-4 sm:p-6 space-y-6">
                {submitted && (
                  <div className="rounded-xl border border-[#BFDBFE] bg-gradient-to-r from-[#EFF6FF] to-[#ECFDF5] p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
                    <div>
                      <div className="inline-flex items-center gap-1.5 text-xs font-bold text-[#1D4ED8] mb-1">
                        <Trophy className="w-4 h-4 text-[#D97706]" />
                        <span>Imtihon natijasi</span>
                      </div>
                      <div className="text-xl sm:text-2xl font-extrabold text-[#0F2140] tabular-nums">
                        {scoreSummary.totalCorrect} / {totalSlots} to‘g‘ri{' '}
                        <span className="text-[#15803D]">({scoreSummary.percent}%)</span>
                      </div>
                      <div className="mt-1.5 flex flex-wrap gap-2 text-xs font-semibold text-[#334155]">
                        {sections.map((s) => (
                          <span
                            key={s.id}
                            className={`px-2 py-0.5 rounded bg-white border ${s.badgeClass}`}
                          >
                            {s.tierLabel}: {scoreSummary.sectionScores[s.id]}/
                            {s.endIndex - s.startIndex}
                          </span>
                        ))}
                        <span className="px-2 py-0.5 rounded bg-white border border-[#E2E8F0] text-[#475569]">
                          Sarflangan vaqt: {formatTimer(elapsedSeconds)}
                        </span>
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={handleRestart}
                      className="h-10 px-4 rounded-xl bg-[#1D4ED8] hover:bg-[#1E40AF] text-white text-xs sm:text-sm font-bold inline-flex items-center justify-center gap-1.5 cursor-pointer shrink-0"
                    >
                      <RotateCcw className="w-4 h-4" />
                      <span>Yangidan Boshlash</span>
                    </button>
                  </div>
                )}

                {totalSlots === 0 ? (
                  <div className="py-16 text-center text-sm text-[#64748B]">
                    Hozircha nashr qilingan savollar mavjud emas.
                  </div>
                ) : (
                  sections.map((section) => {
                    const slice = examQuestions.slice(section.startIndex, section.endIndex);
                    if (slice.length === 0) return null;

                    return (
                      <div key={section.id} className="space-y-4">
                        <h2 className="text-[13.5px] sm:text-[15px] font-extrabold text-[#1E3A8A] pb-2.5 border-b border-[#E2E8F0]">
                          {section.title}
                        </h2>

                        <div className="space-y-4">
                          {slice.map((q, localIdx) => {
                            const slotIndex = section.startIndex + localIdx;
                            const num = activeConfig.startNumber + slotIndex;
                            const chosen = answers[slotIndex];
                            const hasChosen = chosen !== undefined;
                            const isCorrect = submitted && chosen === q.correctIndex;
                            const isHighlighted = highlightedSlot === slotIndex;
                            const hasOptionVisuals =
                              Boolean(q.optionSvgs?.some(Boolean)) ||
                              Boolean(q.optionImages?.some(Boolean));

                            return (
                              <article
                                key={`${attemptStorageKey}_${slotIndex}_${q.id}`}
                                id={`full-exam-q-${slotIndex}`}
                                className={`rounded-xl border bg-white p-4 sm:p-5 transition-all scroll-mt-24 ${
                                  isHighlighted
                                    ? 'border-[#2563EB] ring-4 ring-[#2563EB]/20'
                                    : 'border-[#E2E8F0]'
                                }`}
                              >
                                <div className="flex items-center justify-between gap-2 mb-2.5 flex-wrap">
                                  <span
                                    className={`inline-flex items-center px-2.5 py-0.5 rounded-md border text-[11px] font-bold ${section.badgeClass}`}
                                  >
                                    {section.tierLabel} • №{num}
                                  </span>

                                  {submitted && (
                                    <span
                                      className={`inline-flex items-center gap-1 text-[11px] font-bold ${
                                        isCorrect
                                          ? 'text-[#15803D]'
                                          : hasChosen
                                            ? 'text-[#DC2626]'
                                            : 'text-[#64748B]'
                                      }`}
                                    >
                                      {isCorrect ? (
                                        <>
                                          <CheckCircle2 className="w-3.5 h-3.5" />
                                          To‘g‘ri
                                        </>
                                      ) : hasChosen ? (
                                        <>
                                          <XCircle className="w-3.5 h-3.5" />
                                          Noto‘g‘ri
                                        </>
                                      ) : (
                                        'Belgilangan emas'
                                      )}
                                    </span>
                                  )}
                                </div>

                                <p className="text-[14.5px] sm:text-[15px] font-bold text-[#0F2140] leading-relaxed">
                                  {num}. {q.prompt}
                                </p>

                                {(q.imageSvg || q.imageDataUrl) && (
                                  <div className="mt-3">
                                    <QuestionVisual
                                      svg={q.imageSvg}
                                      dataUrl={q.imageDataUrl}
                                      alt={`Savol ${num} chizmasi`}
                                    />
                                  </div>
                                )}

                                <div
                                  className={`mt-3.5 grid gap-2.5 ${
                                    hasOptionVisuals
                                      ? 'grid-cols-1 sm:grid-cols-2'
                                      : 'grid-cols-1 sm:grid-cols-2 lg:grid-cols-3'
                                  }`}
                                >
                                  {q.options.map((optText, optIdx) => {
                                    const isSelected = chosen === optIdx;
                                    const isRight = optIdx === q.correctIndex;

                                    let btnCls =
                                      'border-[#CBD5E1] bg-white text-[#1E293B] hover:border-[#2563EB] hover:bg-[#F8FAFC] cursor-pointer';
                                    if (!submitted && isSelected) {
                                      btnCls =
                                        'border-[#2563EB] bg-[#EFF6FF] text-[#1D4ED8] font-bold shadow-xs cursor-pointer';
                                    } else if (submitted) {
                                      if (isRight) {
                                        btnCls =
                                          'border-[#16A34A] bg-[#ECFDF5] text-[#15803D] font-bold';
                                      } else if (isSelected && !isRight) {
                                        btnCls =
                                          'border-[#EF4444] bg-[#FEF2F2] text-[#DC2626] font-semibold';
                                      } else {
                                        btnCls = 'border-[#E2E8F0] bg-white text-[#64748B]';
                                      }
                                    }

                                    const optSvg = q.optionSvgs?.[optIdx];
                                    const optImg = q.optionImages?.[optIdx];

                                    return (
                                      <button
                                        key={optIdx}
                                        type="button"
                                        disabled={submitted}
                                        onClick={() => handleSelectOption(slotIndex, optIdx)}
                                        className={`min-h-[42px] px-3.5 py-2 rounded-lg border-[1.5px] text-left text-sm transition-all flex items-center gap-2 ${btnCls}`}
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

                                {submitted && (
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
                      </div>
                    );
                  })
                )}
              </div>
            </ContentProtectionGuard>

            {/* Right Sticky Sidebar: Answer Map + Digital Scratchpad (always visible while scrolling) */}
            <aside
              className={`space-y-3.5 lg:sticky self-start lg:overflow-y-auto ${
                fullscreen
                  ? 'lg:top-4 lg:max-h-[calc(100vh-140px)]'
                  : 'lg:top-[76px] lg:max-h-[calc(100vh-92px)]'
              } pb-2`}
            >
              <div className="bg-white rounded-2xl border border-[#DCE5F2] shadow-[0_8px_28px_-20px_rgba(15,33,64,0.2)] p-4">
                <h2 className="text-[14.5px] font-extrabold text-[#1E3A8A] flex items-start gap-2 leading-snug">
                  <ClipboardList className="w-4 h-4 text-[#D97706] shrink-0 mt-0.5" />
                  <span>
                    Imtihon javoblar xaritasi ({activeConfig.startNumber}–{endNumber})
                  </span>
                </h2>
                <p className="text-xs text-[#64748B] mt-2">
                  Belgilangan:{' '}
                  <strong className="text-[#0F2140] tabular-nums">{answeredCount}</strong> /{' '}
                  {totalSlots} savol
                </p>

                <div className="mt-3 grid grid-cols-5 gap-1.5">
                  {examQuestions.map((q, slotIdx) => {
                    const num = activeConfig.startNumber + slotIdx;
                    const isAnswered = answers[slotIdx] !== undefined;
                    const isRight = submitted && answers[slotIdx] === q.correctIndex;
                    const isWrong = submitted && isAnswered && !isRight;

                    let cellCls =
                      'bg-white border-[#CBD5E1] text-[#0F2140] hover:border-[#2563EB] hover:bg-[#EFF6FF]';
                    if (submitted) {
                      if (isRight) {
                        cellCls = 'bg-[#16A34A] border-[#16A34A] text-white';
                      } else if (isWrong) {
                        cellCls = 'bg-[#DC2626] border-[#DC2626] text-white';
                      } else {
                        cellCls = 'bg-[#E2E8F0] border-[#CBD5E1] text-[#64748B]';
                      }
                    } else if (isAnswered) {
                      cellCls = 'bg-[#2563EB] border-[#2563EB] text-white shadow-xs';
                    }

                    return (
                      <button
                        key={slotIdx}
                        type="button"
                        onClick={() => handleJumpToQuestion(slotIdx)}
                        className={`h-8 rounded-md border text-xs font-bold tabular-nums transition-colors cursor-pointer ${cellCls}`}
                      >
                        {num}
                      </button>
                    );
                  })}
                </div>

                <div className="mt-4 space-y-2">
                  {!submitted ? (
                    <>
                      <button
                        type="button"
                        onClick={handleFinishClick}
                        className="w-full h-11 px-4 rounded-xl bg-[#1D4ED8] hover:bg-[#1E40AF] text-white text-xs sm:text-[13px] font-extrabold inline-flex items-center justify-center gap-2 shadow-sm cursor-pointer transition-colors"
                      >
                        <CheckCircle2 className="w-4 h-4 shrink-0 text-[#86EFAC]" />
                        <span>Imtihonni Yakunlash va Tekshirish</span>
                      </button>

                      {confirmFinishOpen && (
                        <div className="rounded-lg border border-[#FDE68A] bg-[#FFFBEB] p-2.5 text-[11.5px] text-[#92400E] space-y-2">
                          <p className="font-semibold leading-snug">
                            Hali {totalSlots - answeredCount} ta savol belgilanmagan. Baribir
                            tekshirilsinmi?
                          </p>
                          <div className="flex items-center gap-1.5">
                            <button
                              type="button"
                              onClick={finalizeExam}
                              className="flex-1 h-7 rounded-md bg-[#D97706] hover:bg-[#B45309] text-white text-[11px] font-bold cursor-pointer"
                            >
                              Ha, tekshirish
                            </button>
                            <button
                              type="button"
                              onClick={() => setConfirmFinishOpen(false)}
                              className="flex-1 h-7 rounded-md bg-white border border-[#FCD34D] text-[#92400E] text-[11px] font-bold cursor-pointer"
                            >
                              Davom etish
                            </button>
                          </div>
                        </div>
                      )}
                    </>
                  ) : (
                    <div className="w-full py-2.5 px-3 rounded-xl bg-[#ECFDF5] border border-[#A7F3D0] text-center text-xs font-extrabold text-[#047857]">
                      Natija: {scoreSummary.totalCorrect}/{totalSlots} ({scoreSummary.percent}%)
                    </div>
                  )}

                  <button
                    type="button"
                    onClick={handleRestart}
                    className="w-full h-9 px-4 rounded-xl bg-[#E8EEF7] hover:bg-[#DCE5F2] text-[#1E3A8A] text-xs font-bold inline-flex items-center justify-center gap-1.5 cursor-pointer transition-colors"
                  >
                    <RotateCcw className="w-3.5 h-3.5" />
                    <span>Yangidan Boshlash</span>
                  </button>
                </div>
              </div>

              <div
                data-allow-interact="true"
                className="bg-white rounded-2xl border border-[#DCE5F2] shadow-[0_8px_28px_-20px_rgba(15,33,64,0.2)] p-4"
              >
                <h2 className="text-[14px] font-extrabold text-[#1E3A8A] flex items-center gap-2">
                  <Calculator className="w-4 h-4 text-[#DC2626] shrink-0" />
                  <span>Raqamli Qoralama</span>
                </h2>
                <textarea
                  value={currentNote}
                  onChange={(e) => handleNoteChange(e.target.value)}
                  placeholder="Hisob-kitoblar va tenglamalarni shu yerga yozing..."
                  aria-label="Raqamli qoralama"
                  className="mt-2.5 w-full min-h-[104px] rounded-xl border border-[#E2E8F0] bg-[#FEFCE8] px-3 py-2 font-mono text-xs text-[#334155] placeholder:text-[#94A3B8] focus:outline-none focus:ring-2 focus:ring-[#2563EB]/25 focus:border-[#2563EB] resize-y leading-relaxed"
                />
              </div>
            </aside>
          </div>
        </div>
      </div>

      {/* Mobile / Tablet floating quick-access bar so map & scratchpad stay reachable while scrolling */}
      <div className="lg:hidden fixed bottom-20 md:bottom-5 right-4 z-40">
        <button
          type="button"
          onClick={() => setMobilePanelOpen(true)}
          className="h-11 px-4 rounded-full bg-[#1E3A8A] hover:bg-[#1D4ED8] text-white text-xs font-extrabold shadow-xl inline-flex items-center gap-2 cursor-pointer border border-white/20"
        >
          <ClipboardList className="w-4 h-4 text-[#FDE68A]" />
          <span>
            Xarita ({answeredCount}/{totalSlots})
          </span>
        </button>
      </div>

      {/* Mobile Drawer for Answer Map & Scratchpad */}
      {mobilePanelOpen && (
        <div
          className="lg:hidden fixed inset-0 z-50 bg-[#0F2140]/55 backdrop-blur-[1px] flex items-end justify-center"
          onClick={() => setMobilePanelOpen(false)}
        >
          <div
            data-allow-interact="true"
            className="bg-white w-full max-w-lg rounded-t-3xl max-h-[82vh] overflow-y-auto p-5 space-y-4 shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between gap-2 pb-2 border-b border-[#E2E8F0]">
              <h3 className="text-sm font-extrabold text-[#1E3A8A] flex items-center gap-2">
                <ClipboardList className="w-4 h-4 text-[#D97706]" />
                <span>
                  Imtihon javoblar xaritasi ({activeConfig.startNumber}–{endNumber})
                </span>
              </h3>
              <button
                type="button"
                onClick={() => setMobilePanelOpen(false)}
                aria-label="Yopish"
                className="w-8 h-8 rounded-lg bg-[#F1F5F9] text-[#334155] flex items-center justify-center cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="grid grid-cols-5 gap-1.5">
              {examQuestions.map((q, slotIdx) => {
                const num = activeConfig.startNumber + slotIdx;
                const isAnswered = answers[slotIdx] !== undefined;
                const isRight = submitted && answers[slotIdx] === q.correctIndex;
                const isWrong = submitted && isAnswered && !isRight;
                let cellCls = 'bg-white border-[#CBD5E1] text-[#0F2140]';
                if (submitted) {
                  cellCls = isRight
                    ? 'bg-[#16A34A] border-[#16A34A] text-white'
                    : isWrong
                      ? 'bg-[#DC2626] border-[#DC2626] text-white'
                      : 'bg-[#E2E8F0] border-[#CBD5E1] text-[#64748B]';
                } else if (isAnswered) {
                  cellCls = 'bg-[#2563EB] border-[#2563EB] text-white';
                }
                return (
                  <button
                    key={slotIdx}
                    type="button"
                    onClick={() => {
                      setMobilePanelOpen(false);
                      handleJumpToQuestion(slotIdx);
                    }}
                    className={`h-8 rounded-md border text-xs font-bold tabular-nums cursor-pointer ${cellCls}`}
                  >
                    {num}
                  </button>
                );
              })}
            </div>

            <div className="space-y-2">
              {!submitted && (
                <button
                  type="button"
                  onClick={() => {
                    setMobilePanelOpen(false);
                    handleFinishClick();
                  }}
                  className="w-full h-10 px-4 rounded-xl bg-[#1D4ED8] text-white text-xs font-extrabold inline-flex items-center justify-center gap-2 cursor-pointer"
                >
                  <CheckCircle2 className="w-4 h-4 text-[#86EFAC]" />
                  <span>Imtihonni Yakunlash va Tekshirish</span>
                </button>
              )}
              <button
                type="button"
                onClick={() => {
                  setMobilePanelOpen(false);
                  handleRestart();
                }}
                className="w-full h-9 px-4 rounded-xl bg-[#E8EEF7] text-[#1E3A8A] text-xs font-bold inline-flex items-center justify-center gap-1.5 cursor-pointer"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                <span>Yangidan Boshlash</span>
              </button>
            </div>

            <div className="pt-2 border-t border-[#E2E8F0]">
              <h4 className="text-xs font-extrabold text-[#1E3A8A] flex items-center gap-1.5 mb-2">
                <Calculator className="w-3.5 h-3.5 text-[#DC2626]" />
                <span>Raqamli Qoralama</span>
              </h4>
              <textarea
                value={currentNote}
                onChange={(e) => handleNoteChange(e.target.value)}
                placeholder="Hisob-kitoblar va tenglamalarni shu yerga yozing..."
                className="w-full min-h-[100px] rounded-xl border border-[#E2E8F0] bg-[#FEFCE8] px-3 py-2 font-mono text-xs text-[#334155] focus:outline-none focus:ring-2 focus:ring-[#2563EB]/25 resize-y"
              />
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
