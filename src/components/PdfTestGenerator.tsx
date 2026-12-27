import { useEffect, useMemo, useState } from 'react';
import {
  CheckCircle2,
  FileText,
  Lock,
  Printer,
  Shuffle,
  SlidersHorizontal,
  X,
} from 'lucide-react';
import type { Difficulty, Question, Subject } from '../types.ts';
import { DIFFICULTY_LABELS, SUBJECT_LABELS } from '../lib/gamification.ts';
import { PREMIUM_FEATURES, type PremiumFeatureInfo } from '../lib/accessControl.ts';
import { QuestionVisual } from './QuestionVisual.tsx';
import { PremiumBadge } from './PremiumBadge.tsx';

interface PdfTestGeneratorProps {
  questions: Question[];
  open: boolean;
  onClose: () => void;
  isPremium?: boolean;
  onOpenSubscription?: (info?: PremiumFeatureInfo) => void;
}

type SubjectFilter = 'all' | Subject;
type DifficultyFilter = 'all' | Difficulty;
type GradeFilter = 'all' | '3-sinf' | '4-sinf';

const LETTERS = ['A', 'B', 'C', 'D'] as const;
const COUNT_OPTIONS = [5, 10, 15, 20, 30, 40] as const;

function mulberry32(seed: number) {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function seededShuffle<T>(items: T[], seed: number): T[] {
  const arr = [...items];
  const rand = mulberry32(seed);
  for (let i = arr.length - 1; i > 0; i -= 1) {
    const j = Math.floor(rand() * (i + 1));
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr;
}

function hasQuestionVisual(q: Question): boolean {
  return Boolean(q.imageSvg?.trim() || q.imageDataUrl?.trim());
}

function hasOptionVisuals(q: Question): boolean {
  const svgs = q.optionSvgs?.some((s) => Boolean(s?.trim()));
  const imgs = q.optionImages?.some((s) => Boolean(s?.trim()));
  return Boolean(svgs || imgs);
}

function getTodayFormattedUz(): string {
  const now = new Date();
  const dd = String(now.getDate()).padStart(2, '0');
  const mm = String(now.getMonth() + 1).padStart(2, '0');
  const yyyy = now.getFullYear();
  return `${dd}.${mm}.${yyyy}`;
}

export function PdfTestGenerator({
  questions,
  open,
  onClose,
  isPremium = true,
  onOpenSubscription,
}: PdfTestGeneratorProps) {
  const [subject, setSubject] = useState<SubjectFilter>('all');
  const [topic, setTopic] = useState<string>('all');
  const [difficulty, setDifficulty] = useState<DifficultyFilter>('all');
  const [grade, setGrade] = useState<GradeFilter>('all');
  const [count, setCount] = useState<number>(10);
  const [seed, setSeed] = useState<number>(1);
  const [customTitle, setCustomTitle] = useState<string>('');
  const [includeExplanations, setIncludeExplanations] = useState<boolean>(true);
  const [includeVisuals, setIncludeVisuals] = useState<boolean>(true);
  const [includeScratchpad, setIncludeScratchpad] = useState<boolean>(false);
  const [showControls, setShowControls] = useState<boolean>(true);

  useEffect(() => {
    if (!open) return;
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  }, [open, onClose]);

  const publishedQuestions = useMemo(
    () => questions.filter((q) => q.status === 'published' || !q.status),
    [questions],
  );

  // Topics available for current subject/difficulty/grade
  const baseFiltered = useMemo(() => {
    return publishedQuestions.filter((q) => {
      if (subject !== 'all' && q.subject !== subject) return false;
      if (difficulty !== 'all' && q.difficulty !== difficulty) return false;
      if (grade !== 'all' && q.grade !== grade && q.grade !== '3-4-sinf') return false;
      return true;
    });
  }, [publishedQuestions, subject, difficulty, grade]);

  const topicOptions = useMemo(() => {
    const map = new Map<string, number>();
    for (const q of baseFiltered) {
      const key = q.topic?.trim() || 'Umumiy';
      map.set(key, (map.get(key) || 0) + 1);
    }
    return Array.from(map.entries()).sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]));
  }, [baseFiltered]);

  // Reset topic when no longer valid after filter change
  useEffect(() => {
    if (topic !== 'all' && !topicOptions.some(([t]) => t === topic)) {
      setTopic('all');
    }
  }, [topic, topicOptions]);

  const matchingQuestions = useMemo(() => {
    if (topic === 'all') return baseFiltered;
    return baseFiltered.filter((q) => (q.topic?.trim() || 'Umumiy') === topic);
  }, [baseFiltered, topic]);

  const selectedQuestions = useMemo(() => {
    if (matchingQuestions.length === 0) return [];
    const target = Math.min(count, matchingQuestions.length);
    const ordered =
      seed === 1 ? matchingQuestions : seededShuffle(matchingQuestions, seed * 7919 + 13);
    return ordered.slice(0, target);
  }, [matchingQuestions, count, seed]);

  const generatedTitle = useMemo(() => {
    if (customTitle.trim()) return customTitle.trim();
    const subjLabel = subject === 'all' ? 'Aralash fanlar' : SUBJECT_LABELS[subject];
    if (topic !== 'all') return `${subjLabel} — ${topic}`;
    return `PM-Ustoz: ${subjLabel} bo‘yicha test varaqasi`;
  }, [customTitle, subject, topic]);

  const todayDate = useMemo(() => getTodayFormattedUz(), []);

  if (!open) return null;

  const handlePrint = () => {
    if (!isPremium) {
      onOpenSubscription?.(PREMIUM_FEATURES.print_library);
      return;
    }
    window.print();
  };

  return (
    <div
      className="print-modal-root fixed inset-0 z-[70] bg-[#0F2140]/60 backdrop-blur-sm overflow-y-auto p-3 sm:p-6 flex justify-center items-start"
      role="dialog"
      aria-modal="true"
      aria-label="A4 PDF test yaratish oynasi"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="w-full max-w-[1160px] rounded-3xl bg-[#F4F7FC] border border-[#D6E4F7] shadow-[0_32px_80px_-20px_rgba(15,33,64,0.45)] overflow-hidden my-auto">
        {/* Top Modal Action Bar (hidden on print) */}
        <div className="no-print sticky top-0 z-10 bg-white/95 backdrop-blur-sm border-b border-[#D6E4F7] px-4 sm:px-6 py-3.5 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-10 h-10 rounded-xl bg-gradient-to-br from-[#2563EB] to-[#0D9488] text-white flex items-center justify-center shrink-0 shadow-[0_6px_14px_-6px_rgba(37,99,235,0.55)]">
              <FileText className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <h2 className="font-display text-base sm:text-lg font-extrabold text-[#0F2140] leading-tight truncate">
                A4 PDF Test Generator
              </h2>
              <p className="text-xs text-[#425470]">
                {selectedQuestions.length} ta savol tayyor · {matchingQuestions.length} ta mos savoldan
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => setShowControls((prev) => !prev)}
              className="btn-secondary-soft px-3.5 py-2 rounded-xl text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
            >
              <SlidersHorizontal className="w-4 h-4" />
              <span>{showControls ? 'Sozlamalarni yashirish' : 'Sozlamalar'}</span>
            </button>
            <button
              type="button"
              onClick={() => setSeed((s) => s + 1)}
              disabled={matchingQuestions.length <= 1}
              className="btn-secondary-soft px-3.5 py-2 rounded-xl text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
            >
              <Shuffle className="w-4 h-4" />
              <span>Aralashtirish</span>
            </button>
            <button
              type="button"
              onClick={handlePrint}
              disabled={selectedQuestions.length === 0}
              className={`${
                isPremium ? 'btn-primary-soft' : 'btn-gold-soft'
              } px-4 py-2 rounded-xl text-xs sm:text-sm font-bold inline-flex items-center gap-2 cursor-pointer disabled:opacity-50`}
            >
              {isPremium ? <Printer className="w-4 h-4" /> : <Lock className="w-4 h-4" />}
              <span>PDF / Chop etish (A4)</span>
              {!isPremium && <PremiumBadge tone="gold" />}
            </button>
            <button
              type="button"
              onClick={onClose}
              aria-label="Oynani yopish"
              className="w-9 h-9 rounded-xl border border-[#D6E4F7] bg-white hover:bg-[#EFF6FF] text-[#425470] hover:text-[#0F2140] flex items-center justify-center cursor-pointer transition-colors"
            >
              <X className="w-4.5 h-4.5" />
            </button>
          </div>
        </div>

        {/* Settings Panel (hidden on print) */}
        {showControls && (
          <div className="no-print bg-white border-b border-[#D6E4F7] px-4 sm:px-6 py-4 space-y-4">
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3">
              {/* Subject */}
              <label className="space-y-1 text-xs">
                <span className="font-bold text-[#0F2140]">Fan</span>
                <select
                  value={subject}
                  onChange={(e) => setSubject(e.target.value as SubjectFilter)}
                  className="w-full h-10 px-3 rounded-xl border border-[#D6E4F7] bg-[#F8FBFF] text-sm font-medium text-[#0F2140] focus:outline-none focus:ring-2 focus:ring-[#2563EB]"
                >
                  <option value="all">Barcha fanlar</option>
                  <option value="matematika">{SUBJECT_LABELS.matematika}</option>
                  <option value="mantiq">{SUBJECT_LABELS.mantiq}</option>
                  <option value="ingliz_tili">{SUBJECT_LABELS.ingliz_tili}</option>
                </select>
              </label>

              {/* Topic */}
              <label className="space-y-1 text-xs">
                <span className="font-bold text-[#0F2140]">Mavzu</span>
                <select
                  value={topic}
                  onChange={(e) => setTopic(e.target.value)}
                  className="w-full h-10 px-3 rounded-xl border border-[#D6E4F7] bg-[#F8FBFF] text-sm font-medium text-[#0F2140] focus:outline-none focus:ring-2 focus:ring-[#2563EB]"
                >
                  <option value="all">Barcha mavzular ({baseFiltered.length})</option>
                  {topicOptions.map(([name, qty]) => (
                    <option key={name} value={name}>
                      {name} ({qty})
                    </option>
                  ))}
                </select>
              </label>

              {/* Difficulty */}
              <label className="space-y-1 text-xs">
                <span className="font-bold text-[#0F2140]">Qiyinlik</span>
                <select
                  value={difficulty}
                  onChange={(e) => setDifficulty(e.target.value as DifficultyFilter)}
                  className="w-full h-10 px-3 rounded-xl border border-[#D6E4F7] bg-[#F8FBFF] text-sm font-medium text-[#0F2140] focus:outline-none focus:ring-2 focus:ring-[#2563EB]"
                >
                  <option value="all">Barcha darajalar</option>
                  <option value="oson">{DIFFICULTY_LABELS.oson}</option>
                  <option value="orta">{DIFFICULTY_LABELS.orta}</option>
                  <option value="qiyin">{DIFFICULTY_LABELS.qiyin}</option>
                </select>
              </label>

              {/* Grade */}
              <label className="space-y-1 text-xs">
                <span className="font-bold text-[#0F2140]">Sinf</span>
                <select
                  value={grade}
                  onChange={(e) => setGrade(e.target.value as GradeFilter)}
                  className="w-full h-10 px-3 rounded-xl border border-[#D6E4F7] bg-[#F8FBFF] text-sm font-medium text-[#0F2140] focus:outline-none focus:ring-2 focus:ring-[#2563EB]"
                >
                  <option value="all">3–4-sinf</option>
                  <option value="3-sinf">3-sinf</option>
                  <option value="4-sinf">4-sinf</option>
                </select>
              </label>

              {/* Count */}
              <label className="space-y-1 text-xs">
                <span className="font-bold text-[#0F2140]">Savollar soni</span>
                <select
                  value={count}
                  onChange={(e) => setCount(Number(e.target.value))}
                  className="w-full h-10 px-3 rounded-xl border border-[#D6E4F7] bg-[#F8FBFF] text-sm font-medium text-[#0F2140] focus:outline-none focus:ring-2 focus:ring-[#2563EB]"
                >
                  {COUNT_OPTIONS.map((n) => (
                    <option key={n} value={n}>
                      {n} ta savol
                    </option>
                  ))}
                </select>
              </label>
            </div>

            <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3 pt-1">
              <label className="flex-1 max-w-md flex items-center gap-2 text-xs">
                <span className="font-bold text-[#0F2140] whitespace-nowrap">Sarlavha:</span>
                <input
                  type="text"
                  value={customTitle}
                  onChange={(e) => setCustomTitle(e.target.value)}
                  maxLength={90}
                  placeholder="Masalan: Haftalik nazorat ishi — 1-variant"
                  className="w-full h-9 px-3 rounded-xl border border-[#D6E4F7] bg-[#F8FBFF] text-sm text-[#0F2140] placeholder:text-[#617492] focus:outline-none focus:ring-2 focus:ring-[#2563EB]"
                />
              </label>

              <div className="flex flex-wrap items-center gap-x-5 gap-y-2 text-xs font-semibold text-[#0F2140]">
                <label className="inline-flex items-center gap-2 cursor-pointer select-none">
                  <input
                    type="checkbox"
                    checked={includeExplanations}
                    onChange={(e) => setIncludeExplanations(e.target.checked)}
                    className="w-4 h-4 rounded accent-[#2563EB]"
                  />
                  <span>Kalitda yechim izohi</span>
                </label>
                <label className="inline-flex items-center gap-2 cursor-pointer select-none">
                  <input
                    type="checkbox"
                    checked={includeVisuals}
                    onChange={(e) => setIncludeVisuals(e.target.checked)}
                    className="w-4 h-4 rounded accent-[#2563EB]"
                  />
                  <span>Chizmalar bilan</span>
                </label>
                <label className="inline-flex items-center gap-2 cursor-pointer select-none">
                  <input
                    type="checkbox"
                    checked={includeScratchpad}
                    onChange={(e) => setIncludeScratchpad(e.target.checked)}
                    className="w-4 h-4 rounded accent-[#2563EB]"
                  />
                  <span>Qoralama joyi</span>
                </label>
              </div>
            </div>
          </div>
        )}

        {/* A4 Sheet Preview / Printable Content */}
        <div className="p-4 sm:p-8 flex justify-center">
          <div className="printable-exam-area w-full max-w-[210mm] bg-[#FFFFFF] text-[#10203A] border border-[#CBD5E1] shadow-[0_18px_40px_-24px_rgba(15,33,64,0.3)] rounded-2xl p-6 sm:p-10 space-y-6 print:border-0 print:shadow-none print:rounded-none print:p-0">
            {/* Test Page Header: PM-Ustoz logo, title, student info & date */}
            <header className="border-b-2 border-[#0F2140] pb-4 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-4">
                <div className="flex items-center gap-3">
                  <div
                    aria-hidden="true"
                    className="w-12 h-12 rounded-2xl bg-[#1D4ED8] text-[#FFFFFF] flex items-center justify-center shrink-0"
                    style={{ WebkitPrintColorAdjust: 'exact', printColorAdjust: 'exact' }}
                  >
                    <svg
                      viewBox="0 0 32 32"
                      fill="none"
                      className="w-7 h-7"
                      xmlns="http://www.w3.org/2000/svg"
                    >
                      <path
                        d="M16 5L4 11L16 17L28 11L16 5Z"
                        fill="#FFFFFF"
                        fillOpacity="0.95"
                      />
                      <path
                        d="M9 14.5V21C9 21 12.2 24 16 24C19.8 24 23 21 23 21V14.5L16 18L9 14.5Z"
                        fill="#FBBF24"
                      />
                      <path
                        d="M27 12.5V20"
                        stroke="#FFFFFF"
                        strokeWidth="2"
                        strokeLinecap="round"
                      />
                      <circle cx="27" cy="21.5" r="1.8" fill="#FBBF24" />
                    </svg>
                  </div>
                  <div>
                    <div className="font-display text-2xl font-extrabold tracking-tight text-[#0F2140] leading-none">
                      PM-Ustoz
                    </div>
                    <p className="text-xs font-semibold text-[#425470] mt-1">
                      Prezident maktablariga aqlli tayyorgarlik
                    </p>
                  </div>
                </div>

                <div className="text-right">
                  <div className="text-xs font-bold uppercase tracking-wider text-[#1D4ED8]">
                    {subject === 'all' ? 'Aralash fanlar' : SUBJECT_LABELS[subject]}
                  </div>
                  <div className="text-xs text-[#425470] font-medium mt-0.5 tabular-nums">
                    Jami: <strong className="text-[#0F2140]">{selectedQuestions.length} ta savol</strong>
                    {difficulty !== 'all' && ` · ${DIFFICULTY_LABELS[difficulty]}`}
                    {grade !== 'all' && ` · ${grade}`}
                  </div>
                </div>
              </div>

              <div className="pt-1">
                <h1 className="font-display text-xl sm:text-2xl font-extrabold text-[#0F2140] leading-snug">
                  {generatedTitle}
                </h1>
              </div>

              {/* Student Name / Class / Date / Score Write-in Strip */}
              <div className="grid grid-cols-1 sm:grid-cols-12 gap-3 pt-1">
                <div className="sm:col-span-5 rounded-xl border border-[#94A3B8] px-3 py-2.5">
                  <span className="block text-[11px] font-bold uppercase tracking-wide text-[#425470]">
                    O‘quvchining ismi va familiyasi
                  </span>
                  <div className="h-5 border-b border-dotted border-[#64748B] mt-1" />
                </div>
                <div className="sm:col-span-2 rounded-xl border border-[#94A3B8] px-3 py-2.5">
                  <span className="block text-[11px] font-bold uppercase tracking-wide text-[#425470]">
                    Sinf
                  </span>
                  <div className="h-5 border-b border-dotted border-[#64748B] mt-1 text-sm font-semibold text-[#0F2140]">
                    {grade !== 'all' ? grade : ''}
                  </div>
                </div>
                <div className="sm:col-span-3 rounded-xl border border-[#94A3B8] px-3 py-2.5">
                  <span className="block text-[11px] font-bold uppercase tracking-wide text-[#425470]">
                    Sana
                  </span>
                  <div className="h-5 border-b border-dotted border-[#64748B] mt-1 text-sm font-semibold text-[#0F2140] tabular-nums">
                    {todayDate}
                  </div>
                </div>
                <div className="sm:col-span-2 rounded-xl border border-[#94A3B8] px-3 py-2.5">
                  <span className="block text-[11px] font-bold uppercase tracking-wide text-[#425470]">
                    Natija
                  </span>
                  <div className="h-5 flex items-end justify-end text-sm font-bold text-[#0F2140] tabular-nums">
                    _____ / {selectedQuestions.length}
                  </div>
                </div>
              </div>

              <p className="text-xs sm:text-[13px] text-[#334155] bg-[#F1F5F9] rounded-lg px-3 py-2 font-medium">
                <strong>Ko‘rsatma:</strong> Har bir savolni diqqat bilan o‘qing va faqat bitta to‘g‘ri javob harfini (A, B, C yoki D) aylana ichiga oling.
              </p>
            </header>

            {/* Questions List */}
            {selectedQuestions.length === 0 ? (
              <div className="py-16 text-center space-y-2 border border-dashed border-[#CBD5E1] rounded-2xl">
                <p className="text-base font-bold text-[#0F2140]">
                  Tanlangan filtrlar bo‘yicha savol topilmadi
                </p>
                <p className="text-sm text-[#425470]">
                  Boshqa mavzu, sinf yoki qiyinlik darajasini tanlab ko‘ring.
                </p>
              </div>
            ) : (
              <div className="space-y-5">
                {selectedQuestions.map((q, idx) => {
                  const showOptVisuals = includeVisuals && hasOptionVisuals(q);
                  const maxOptLen = q.options.reduce((m, o) => Math.max(m, o.length), 0);
                  const twoColOptions = !showOptVisuals && maxOptLen <= 34;

                  return (
                    <article
                      key={q.id}
                      className="break-inside-avoid rounded-xl border border-[#CBD5E1] p-4 space-y-3"
                    >
                      <div className="flex items-start gap-3">
                        <span
                          className="w-8 h-8 rounded-lg bg-[#EFF6FF] border border-[#93C5FD] text-[#1D4ED8] font-mono text-sm font-extrabold flex items-center justify-center shrink-0 tabular-nums mt-0.5"
                          style={{ WebkitPrintColorAdjust: 'exact', printColorAdjust: 'exact' }}
                        >
                          {idx + 1}
                        </span>
                        <div className="min-w-0 flex-1 space-y-1.5">
                          <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[11px] font-bold text-[#425470]">
                            <span className="text-[#1D4ED8]">{SUBJECT_LABELS[q.subject]}</span>
                            <span aria-hidden="true">·</span>
                            <span>{q.topic}</span>
                          </div>
                          <p className="text-[15.5px] sm:text-base font-semibold leading-relaxed text-[#0F2140] whitespace-pre-line">
                            {q.prompt}
                          </p>
                        </div>
                      </div>

                      {includeVisuals && hasQuestionVisual(q) && (
                        <div className="pl-11">
                          <QuestionVisual
                            svg={q.imageSvg}
                            dataUrl={q.imageDataUrl}
                            alt={`${idx + 1}-savol chizmasi`}
                            allowZoom={false}
                          />
                        </div>
                      )}

                      <div
                        className={`pl-11 grid gap-2.5 ${
                          showOptVisuals
                            ? 'grid-cols-2 sm:grid-cols-4'
                            : twoColOptions
                              ? 'grid-cols-1 sm:grid-cols-2'
                              : 'grid-cols-1'
                        }`}
                      >
                        {q.options.map((opt, optIdx) => {
                          const letter = LETTERS[optIdx] || String(optIdx + 1);
                          const optSvg = showOptVisuals ? q.optionSvgs?.[optIdx] : undefined;
                          const optImg = showOptVisuals ? q.optionImages?.[optIdx] : undefined;
                          return (
                            <div
                              key={`${q.id}-${letter}`}
                              className="flex items-start gap-2.5 text-[15px] leading-snug text-[#1E293B]"
                            >
                              <span className="w-6 h-6 rounded-full border-[1.5px] border-[#475569] text-[#0F2140] font-bold text-xs flex items-center justify-center shrink-0 mt-0.5">
                                {letter}
                              </span>
                              <div className="min-w-0 flex-1 space-y-1">
                                {(optSvg || optImg) && (
                                  <QuestionVisual
                                    svg={optSvg}
                                    dataUrl={optImg}
                                    alt={`${letter} variant`}
                                    compact
                                    allowZoom={false}
                                  />
                                )}
                                <span className="font-medium break-words">{opt}</span>
                              </div>
                            </div>
                          );
                        })}
                      </div>

                      {includeScratchpad && (
                        <div className="ml-11 mt-2 h-16 rounded-lg border border-dashed border-[#94A3B8] bg-[#F8FAFC] px-2.5 py-1">
                          <span className="text-[10px] font-bold uppercase tracking-wide text-[#64748B]">
                            Yechim uchun joy
                          </span>
                        </div>
                      )}
                    </article>
                  );
                })}
              </div>
            )}

            {/* Answer Key — Separate Final Page */}
            {selectedQuestions.length > 0 && (
              <section className="break-before-page pt-6 border-t-2 border-dashed border-[#94A3B8] print:border-t-0 print:pt-0 space-y-5">
                <div className="flex flex-wrap items-center justify-between gap-3 border-b-2 border-[#0F2140] pb-3">
                  <div className="flex items-center gap-2.5">
                    <div
                      aria-hidden="true"
                      className="w-9 h-9 rounded-xl bg-[#059669] text-[#FFFFFF] flex items-center justify-center shrink-0"
                      style={{ WebkitPrintColorAdjust: 'exact', printColorAdjust: 'exact' }}
                    >
                      <CheckCircle2 className="w-5 h-5" />
                    </div>
                    <div>
                      <h2 className="font-display text-xl font-extrabold text-[#0F2140] leading-tight">
                        To‘g‘ri javoblar kaliti
                      </h2>
                      <p className="text-xs font-semibold text-[#425470]">
                        PM-Ustoz · {generatedTitle} · {todayDate}
                      </p>
                    </div>
                  </div>
                  <span className="text-xs font-bold text-[#059669] tabular-nums">
                    Ota-ona va ustoz uchun
                  </span>
                </div>

                {/* Compact grid of answers */}
                <div className="grid grid-cols-5 sm:grid-cols-10 gap-2">
                  {selectedQuestions.map((q, idx) => (
                    <div
                      key={`key-${q.id}`}
                      className="rounded-lg border border-[#CBD5E1] bg-[#F8FAFC] px-2 py-2 text-center break-inside-avoid"
                      style={{ WebkitPrintColorAdjust: 'exact', printColorAdjust: 'exact' }}
                    >
                      <div className="text-[11px] font-bold text-[#425470] tabular-nums">
                        {idx + 1}
                      </div>
                      <div className="text-base font-extrabold text-[#059669] leading-tight mt-0.5">
                        {LETTERS[q.correctIndex] || '?'}
                      </div>
                    </div>
                  ))}
                </div>

                {/* Detailed step-by-step solutions */}
                {includeExplanations && (
                  <div className="space-y-2.5 pt-2">
                    <h3 className="font-display text-sm font-extrabold uppercase tracking-wide text-[#0F2140]">
                      Qisqa yechim va izohlar
                    </h3>
                    <div className="divide-y divide-[#E2E8F0] border border-[#CBD5E1] rounded-xl px-4">
                      {selectedQuestions.map((q, idx) => {
                        const letter = LETTERS[q.correctIndex] || '?';
                        const correctText = q.options[q.correctIndex] || '';
                        return (
                          <div key={`exp-${q.id}`} className="py-2.5 text-[13.5px] leading-relaxed break-inside-avoid">
                            <span className="font-bold text-[#0F2140] tabular-nums">
                              {idx + 1}. To‘g‘ri javob: {letter}
                              {correctText ? ` (${correctText})` : ''}.
                            </span>{' '}
                            <span className="text-[#334155]">
                              {q.explanation || 'Savol sharti ketma-ket tahlil qilib yechiladi.'}
                            </span>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                )}

                <footer className="pt-4 border-t border-[#CBD5E1] flex items-center justify-between text-[11px] font-semibold text-[#64748B]">
                  <span>PM-Ustoz — Prezident maktablariga aqlli tayyorgarlik</span>
                  <span className="tabular-nums">
                    Jami savollar: {selectedQuestions.length} ta · {todayDate}
                  </span>
                </footer>
              </section>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
