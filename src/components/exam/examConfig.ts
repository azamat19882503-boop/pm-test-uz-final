import type { Difficulty, Question, Subject } from '../../types.ts';

export type CatalogFilter = 'all' | 'stage1_math' | 'stage2_logic' | 'stage2_english';

export interface ExamCardConfig {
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

export interface ExamSectionDef {
  id: 'A' | 'B' | 'C';
  startIndex: number;
  endIndex: number;
  title: string;
  tierLabel: string;
  badgeClass: string;
}

export interface VariantBestRecord {
  bestCorrect: number;
  total: number;
  completedAt: string;
}

const HISTORY_STORAGE_KEY = 'pm_full_exam_history_v2';
const NOTES_STORAGE_KEY = 'pm_full_exam_notes_v2';

export const FILTER_TABS: { id: CatalogFilter; label: string }[] = [
  { id: 'all', label: 'Barchasi' },
  { id: 'stage1_math', label: '1-Bosqich Matematika' },
  { id: 'stage2_logic', label: '2-Bosqich Mantiq' },
  { id: 'stage2_english', label: '2-Bosqich B1 Ingliz' },
];

export const EXAM_CARDS: ExamCardConfig[] = [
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

export function getSectionsForExam(config: ExamCardConfig): ExamSectionDef[] {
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

export function getBannerAccent(subject: Subject): string {
  if (subject === 'mantiq') return 'from-[#3730A3] via-[#4338CA] to-[#6366F1]';
  if (subject === 'ingliz_tili') return 'from-[#065F46] via-[#047857] to-[#0D9488]';
  return 'from-[#1E3A8A] via-[#1D4ED8] to-[#2563EB]';
}

export function loadHistory(): Record<string, VariantBestRecord> {
  try {
    const raw = window.localStorage.getItem(HISTORY_STORAGE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === 'object' ? parsed : {};
  } catch {
    return {};
  }
}

export function saveHistory(history: Record<string, VariantBestRecord>) {
  try {
    window.localStorage.setItem(HISTORY_STORAGE_KEY, JSON.stringify(history));
  } catch {
    // ignore storage quota errors
  }
}

export function loadNotes(): Record<string, string> {
  try {
    const raw = window.localStorage.getItem(NOTES_STORAGE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === 'object' ? parsed : {};
  } catch {
    return {};
  }
}

export function saveNotes(notes: Record<string, string>) {
  try {
    window.localStorage.setItem(NOTES_STORAGE_KEY, JSON.stringify(notes));
  } catch {
    // ignore storage quota errors
  }
}

export function buildExamQuestions(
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
