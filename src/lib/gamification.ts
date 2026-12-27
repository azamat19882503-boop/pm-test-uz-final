import type { Difficulty, Subject } from '../types.ts';

export interface RankInfo {
  title: string;
  minXp: number;
  maxXp: number | null;
  nextTitle: string | null;
  progressPercent: number;
  xpToNext: number;
}

export const RANKS = [
  { title: 'Izlanuvchi', minXp: 0, maxXp: 500 },
  { title: 'Bilimdon', minXp: 500, maxXp: 1500 },
  { title: 'Mantiq Ustasi', minXp: 1500, maxXp: 3500 },
  { title: 'Prezident maktabi nomzodi', minXp: 3500, maxXp: null },
] as const;

export function getRankInfo(xp: number): RankInfo {
  const safeXp = Math.max(0, Math.floor(xp));
  for (let i = 0; i < RANKS.length; i++) {
    const current = RANKS[i];
    if (current.maxXp === null || safeXp < current.maxXp) {
      const next = RANKS[i + 1] ?? null;
      const span = current.maxXp === null ? 1 : current.maxXp - current.minXp;
      const progressPercent =
        current.maxXp === null ? 100 : Math.min(100, Math.round(((safeXp - current.minXp) / span) * 100));
      const xpToNext = current.maxXp === null ? 0 : Math.max(0, current.maxXp - safeXp);
      return {
        title: current.title,
        minXp: current.minXp,
        maxXp: current.maxXp,
        nextTitle: next ? next.title : null,
        progressPercent,
        xpToNext,
      };
    }
  }
  return {
    title: 'Izlanuvchi',
    minXp: 0,
    maxXp: 500,
    nextTitle: 'Bilimdon',
    progressPercent: 0,
    xpToNext: 500,
  };
}

export function getTodayDateKey(date = new Date()): string {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

export function getYesterdayDateKey(): string {
  const d = new Date();
  d.setDate(d.getDate() - 1);
  return getTodayDateKey(d);
}

export function computeNextStreak(lastSessionDate: string, currentStreak: number): number {
  const today = getTodayDateKey();
  const yesterday = getYesterdayDateKey();
  if (lastSessionDate === today) {
    return Math.max(1, currentStreak);
  }
  if (lastSessionDate === yesterday) {
    return currentStreak + 1;
  }
  return 1;
}

export const SUBJECT_LABELS: Record<Subject, string> = {
  matematika: 'Matematika',
  mantiq: 'Mantiq',
  ingliz_tili: 'Ingliz tili',
};

export const DIFFICULTY_LABELS: Record<Difficulty, string> = {
  oson: 'Oson',
  orta: "O‘rta",
  qiyin: 'Qiyin',
};

export const UZBEK_DISTRICTS = [
  'Nurota tumani',
  'Navoiy shahri',
  'Chilonzor tumani',
  'Yunusobod tumani',
  'Samarqand shahri',
  'Buxoro shahri',
  'Andijon shahri',
  "Farg‘ona shahri",
  'Namangan shahri',
  'Qarshi shahri',
  'Urganch shahri',
  'Nukus shahri',
];

export const ADMIN_EMAILS = [
  'azamat19882503@gmail.com',
  'sarvinoz19941403@gmail.com',
] as const;

export const ADMIN_EMAIL = ADMIN_EMAILS[0];
