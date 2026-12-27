import type { UserProfile } from '../types.ts';
import { getTodayDateKey } from './gamification.ts';
import { SKILL_NODES } from './skillTree.ts';

export const DAILY_FREE_LIMIT = 5;

export const DAILY_FREE_LIMIT_MESSAGE =
  "Bugungi 5 ta bepul mashqni a'lo darajada bajardingiz! Ertaga yana 5 ta bepul savol ochiladi yoki hoziroq cheksiz mashqlar uchun obunani faollashtiring";

export const FREE_HANDBOOK_INTRO_COUNT = 3;

export const FREE_STARTER_NODE_IDS: ReadonlySet<string> = new Set(
  SKILL_NODES.filter((n) => n.order === 1).map((n) => n.id),
);

export function isFreeStarterNode(nodeId: string): boolean {
  return Boolean(nodeId && FREE_STARTER_NODE_IDS.has(nodeId));
}

export interface PremiumFeatureInfo {
  key: string;
  title: string;
  benefit: string;
}

export const PREMIUM_FEATURES: Record<
  | 'exams'
  | 'omr'
  | 'weekly'
  | 'full_exam'
  | 'skilltree'
  | 'trainers'
  | 'ai_tutor'
  | 'parent_analytics'
  | 'print_library'
  | 'certificate'
  | 'handbook',
  PremiumFeatureInfo
> = {
  exams: {
    key: 'exams',
    title: 'Sinov imtihonlari (40–60 savol)',
    benefit:
      'Haqiqiy Prezident maktabi muhitida vaqt bilan mashq qilish farzandingizda imtihon hayajonini kamaytiradi va ballini oshiradi.',
  },
  omr: {
    key: 'omr',
    title: 'Javoblar varaqasi (OMR)',
    benefit:
      'Doirachalarni to‘g‘ri bo‘yash va taymer bilan ishlash ko‘nikmasi haqiqiy imtihonda vaqt va ball yo‘qotmaslikka yordam beradi.',
  },
  weekly: {
    key: 'weekly',
    title: 'Haftalik sinov imtihoni (1–36 hafta)',
    benefit:
      '9 oylik tizimli reja asosida har hafta yangi sinov testlari farzandingizning o‘sishini muntazam mustahkamlaydi.',
  },
  full_exam: {
    key: 'full_exam',
    title: '1- va 2-bosqich to‘liq imtihonlari',
    benefit:
      '30 va 40 savollik rasmiy formatdagi imtihonlar orqali bola o‘zining real tayyorgarlik darajasini aniq bilib oladi.',
  },
  skilltree: {
    key: 'skilltree',
    title: 'Bilimlar xaritasi va cheksiz mashqlar',
    benefit:
      'Barcha fanlarning 2-mavzusidan boshlab murakkab mavzular va sonlari har safar o‘zgaradigan cheksiz misollar bolaga mustahkam poydevor beradi.',
  },
  trainers: {
    key: 'trainers',
    title: 'Interaktiv trenajyorlar',
    benefit:
      'O‘rta va olimpiada darajasidagi tez hisoblash, 3D kublar va qog‘oz buklash mashqlari mantiqiy tafakkur hamda tezlikni keskin oshiradi.',
  },
  ai_tutor: {
    key: 'ai_tutor',
    title: 'AI Ustoz batafsil tushuntirishi',
    benefit:
      'Har bir xato javobdan keyin oson usuldagi batafsil yechim va o‘xshash namuna masalalar bola mavzuni mustaqil tushunib olishiga yordam beradi.',
  },
  parent_analytics: {
    key: 'parent_analytics',
    title: 'Ota-onalar tahlil sahifasi',
    benefit:
      'Bolaning zaif mavzulari, haftalik o‘sish grafigi va individual tavsiyalar orqali uy tayyorgarligini aniq yo‘naltirasiz.',
  },
  print_library: {
    key: 'print_library',
    title: 'Chop etish kutubxonasi va PDF testlar',
    benefit:
      'A4 formatdagi tayyor test kitobchalari va javob varaqalarini chop etib, ekrandan tashqarida — qog‘ozda xotirjam mashq qildirish mumkin.',
  },
  certificate: {
    key: 'certificate',
    title: 'Rasmiy Faxriy Sertifikat',
    benefit:
      'Ism-familiya yozilgan yuqori sifatli PNG va PDF sertifikat farzandingizni yanada ko‘proq o‘qishga ruhlantiradi.',
  },
  handbook: {
    key: 'handbook',
    title: 'Elektron qo‘llanma (barcha formulalar)',
    benefit:
      'Matematika, mantiq va ingliz tilining barcha muhim qoidalari hamda fleshkartalari imtihon oldi tezkor takrorlash uchun qulay.',
  },
};

export function isUserSubscriptionActive(userProfile: UserProfile | null | undefined): boolean {
  if (!userProfile) return false;
  if ((userProfile.role as string) === 'admin') return true;
  const subscriptionEndMs =
    userProfile.subscriptionEndDate !== undefined
      ? userProfile.subscriptionEndDate
      : userProfile.proExpiresAt ?? null;
  return Boolean(
    (userProfile.isPremium ||
      userProfile.isPro ||
      userProfile.plan === 'pro' ||
      userProfile.plan === 'center') &&
      (subscriptionEndMs === null || subscriptionEndMs > Date.now()),
  );
}

const DAILY_FREE_STORAGE_PREFIX = 'pm_daily_free_v1_';

export interface DailyFreeUsage {
  date: string;
  completedCount: number;
}

function getStorageKey(uid: string): string {
  const safeUid = (uid || 'guest').replace(/[^A-Za-z0-9_-]/g, '_');
  return `${DAILY_FREE_STORAGE_PREFIX}${safeUid}`;
}

export function getDailyFreeUsage(uid: string): DailyFreeUsage {
  const today = getTodayDateKey();
  try {
    const raw = window.localStorage.getItem(getStorageKey(uid));
    if (!raw) return { date: today, completedCount: 0 };
    const parsed = JSON.parse(raw);
    if (parsed?.date !== today) {
      return { date: today, completedCount: 0 };
    }
    return {
      date: today,
      completedCount: Math.max(0, Number(parsed.completedCount) || 0),
    };
  } catch {
    return { date: today, completedCount: 0 };
  }
}

export function recordDailyFreeUsage(uid: string, completedInSession: number): DailyFreeUsage {
  const today = getTodayDateKey();
  const prev = getDailyFreeUsage(uid);
  const next: DailyFreeUsage = {
    date: today,
    completedCount: prev.completedCount + Math.max(0, completedInSession),
  };
  try {
    window.localStorage.setItem(getStorageKey(uid), JSON.stringify(next));
  } catch {
    // ignore storage errors
  }
  return next;
}

export function hasReachedDailyFreeLimit(uid: string): boolean {
  return getDailyFreeUsage(uid).completedCount >= DAILY_FREE_LIMIT;
}

export interface ExamCountdown {
  targetYear: number;
  days: number;
  hours: number;
  minutes: number;
  targetDateLabel: string;
}

/**
 * Returns remaining time until the next Presidential School 1st-stage exam season (July 1, 09:00).
 */
export function getExamCountdown(now = new Date()): ExamCountdown {
  const currentYear = now.getFullYear();
  let target = new Date(currentYear, 6, 1, 9, 0, 0, 0); // July 1
  if (target.getTime() <= now.getTime()) {
    target = new Date(currentYear + 1, 6, 1, 9, 0, 0, 0);
  }
  const diffMs = Math.max(0, target.getTime() - now.getTime());
  const totalMinutes = Math.floor(diffMs / 60000);
  const days = Math.floor(totalMinutes / (60 * 24));
  const hours = Math.floor((totalMinutes % (60 * 24)) / 60);
  const minutes = totalMinutes % 60;

  return {
    targetYear: target.getFullYear(),
    days,
    hours,
    minutes,
    targetDateLabel: `1-iyul, ${target.getFullYear()}-yil`,
  };
}
