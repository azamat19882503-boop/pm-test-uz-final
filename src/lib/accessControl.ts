import type { Question, SkillDomain, Subject, UserProfile } from '../types.ts';
import { getTodayDateKey } from './gamification.ts';
import { classifyQuestionSkill, SKILL_NODES } from './skillTree.ts';

export const DAILY_FREE_LIMIT = 5;

export const DAILY_FREE_LIMIT_MESSAGE =
  "Bugungi 5 ta bepul mashqni a'lo darajada bajardingiz! Ertaga yana 5 ta bepul savol ochiladi yoki hoziroq cheksiz mashqlar uchun obunani faollashtiring";

export const FREE_HANDBOOK_INTRO_COUNT = 1;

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

/**
 * Parses a subscription expiry value into epoch milliseconds, preserving `null`
 * (unlimited) and returning `undefined` when missing or unparseable.
 */
export function parseTimestampMs(value: unknown): number | null | undefined {
  if (value === undefined) return undefined;
  if (value === null) return null;
  if (typeof value === 'number') {
    return Number.isFinite(value) && value > 0 ? value : value === 0 ? 0 : undefined;
  }
  if (typeof value === 'string') {
    const trimmed = value.trim();
    if (!trimmed) return undefined;
    if (/^\d+$/.test(trimmed)) {
      const num = Number(trimmed);
      return Number.isFinite(num) && num >= 0 ? num : undefined;
    }
    const parsed = Date.parse(trimmed);
    return Number.isFinite(parsed) && parsed > 0 ? parsed : undefined;
  }
  if (typeof value === 'object') {
    const maybeTs = value as { toMillis?: () => unknown; seconds?: unknown };
    if (typeof maybeTs.toMillis === 'function') {
      const ms = maybeTs.toMillis();
      if (typeof ms === 'number' && Number.isFinite(ms) && ms > 0) return ms;
    }
    if (typeof maybeTs.seconds === 'number' && Number.isFinite(maybeTs.seconds) && maybeTs.seconds > 0) {
      return maybeTs.seconds * 1000;
    }
  }
  return undefined;
}

/**
 * Resolves the effective subscription expiration timestamp (`null` = unlimited,
 * positive number = epoch ms, `0` = explicitly zeroed/expired).
 */
export function resolveUserSubscriptionEndMs(
  userProfile: Pick<UserProfile, 'subscriptionEndDate' | 'proExpiresAt'> | null | undefined,
): number | null {
  if (!userProfile) return null;
  const subEnd = parseTimestampMs(userProfile.subscriptionEndDate);
  const proEnd = parseTimestampMs(userProfile.proExpiresAt);
  if (subEnd === null) return null;
  if (typeof subEnd === 'number' && subEnd > 0) return subEnd;
  if (proEnd === null) return null;
  if (typeof proEnd === 'number' && proEnd > 0) return proEnd;
  if (subEnd === 0 || proEnd === 0) return 0;
  return null;
}

export function formatSubscriptionEndDateUz(endMs: number | null | undefined): string {
  if (!endMs || !Number.isFinite(endMs) || endMs <= 0) return 'Cheksiz muddat';
  try {
    return new Date(endMs).toLocaleDateString('uz-UZ', {
      day: '2-digit',
      month: '2-digit',
      year: 'numeric',
    });
  } catch {
    return new Date(endMs).toISOString().slice(0, 10);
  }
}

export function isUserSubscriptionActive(userProfile: UserProfile | null | undefined): boolean {
  if (!userProfile) return false;
  if ((userProfile.role as string) === 'admin') return true;
  const subscriptionEndMs = resolveUserSubscriptionEndMs(userProfile);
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

export type TrialScope = Subject | 'aralash' | `node_${SkillDomain}`;

export const DEVICE_TRIAL_LIMIT = 5;
export const DEVICE_TRIAL_STORAGE_KEY = 'pm_device_trial_v1';
export const DEVICE_TRIAL_REPLAY_MESSAGE =
  "Obunasiz rejimda har bir yo‘nalish bo‘yicha ko‘pi bilan 5 ta bepul sinov savoli taqdim etiladi. «Sinov testini qayta ishlash» tugmasi orqali o‘sha 5 ta savolni qayta ishlashingiz mumkin; yangi va cheksiz testlar uchun obunani faollashtiring.";

export function getNodeTrialScope(domain: SkillDomain): TrialScope {
  return `node_${domain}`;
}

export function getTrialFetchSubject(scope: TrialScope): Subject | 'aralash' {
  if (scope === 'aralash' || scope === 'node_problem_solving') return 'aralash';
  if (scope === 'node_matematika') return 'matematika';
  if (scope === 'node_critical_thinking') return 'mantiq';
  if (scope === 'node_ingliz_tili') return 'ingliz_tili';
  return scope;
}

export function matchesTrialScope(
  q: Pick<Question, 'subject' | 'topic' | 'prompt' | 'domain' | 'nodeId'>,
  scope: TrialScope,
): boolean {
  if (scope === 'aralash') return true;
  if (scope.startsWith('node_')) {
    const targetDomain = scope.slice('node_'.length) as SkillDomain;
    return classifyQuestionSkill(q).domain === targetDomain;
  }
  return q.subject === scope;
}

export function getDeviceTrialStorageKey(scope: TrialScope = 'aralash'): string {
  if (scope === 'aralash') return DEVICE_TRIAL_STORAGE_KEY;
  return `${DEVICE_TRIAL_STORAGE_KEY}_${scope}`;
}

interface StoredDeviceTrial {
  version: 1;
  savedAt: number;
  questionIds: string[];
  questions?: Question[];
}

function readRawDeviceTrial(scope: TrialScope = 'aralash'): StoredDeviceTrial | null {
  try {
    const raw = window.localStorage.getItem(getDeviceTrialStorageKey(scope));
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<StoredDeviceTrial> | null;
    if (!parsed || typeof parsed !== 'object') return null;
    const questionIds = Array.isArray(parsed.questionIds)
      ? parsed.questionIds.filter((id): id is string => typeof id === 'string' && id.trim().length > 0).slice(0, DEVICE_TRIAL_LIMIT)
      : [];
    const questions = Array.isArray(parsed.questions)
      ? parsed.questions
          .filter(
            (q): q is Question =>
              Boolean(
                q &&
                  typeof q === 'object' &&
                  typeof q.id === 'string' &&
                  typeof q.prompt === 'string' &&
                  Array.isArray(q.options) &&
                  q.options.length === 4 &&
                  matchesTrialScope(q, scope),
              ),
          )
          .slice(0, DEVICE_TRIAL_LIMIT)
      : undefined;
    if (questionIds.length === 0 && (!questions || questions.length === 0)) {
      return null;
    }
    return {
      version: 1,
      savedAt: typeof parsed.savedAt === 'number' ? parsed.savedAt : Date.now(),
      questionIds: questionIds.length > 0 ? questionIds : (questions || []).map((q) => q.id),
      ...(questions && questions.length > 0 ? { questions } : {}),
    };
  } catch {
    return null;
  }
}

export function hasDeviceTrialQuestions(scope: TrialScope = 'aralash'): boolean {
  return readRawDeviceTrial(scope) !== null;
}

export function getDeviceTrialQuestions(
  fallbackPool: Question[] = [],
  scope: TrialScope = 'aralash',
): Question[] {
  const stored = readRawDeviceTrial(scope);
  if (!stored) return [];
  if (stored.questions && stored.questions.length > 0) {
    const matching = stored.questions.filter((q) => matchesTrialScope(q, scope));
    if (matching.length > 0) {
      return matching.slice(0, DEVICE_TRIAL_LIMIT);
    }
  }
  if (fallbackPool.length === 0) return [];
  const byId = new Map<string, Question>();
  for (const q of fallbackPool) {
    if (matchesTrialScope(q, scope)) {
      byId.set(q.id, q);
    }
  }
  const resolved: Question[] = [];
  for (const id of stored.questionIds) {
    const match = byId.get(id);
    if (match) resolved.push(match);
  }
  return resolved.slice(0, DEVICE_TRIAL_LIMIT);
}

/**
 * Locks a device's 5-question trial test per subject/node scope once. Subsequent calls
 * preserve the original set so non-subscribed users always replay the same 5 questions.
 */
export function saveDeviceTrialQuestions(
  questions: Question[],
  scope: TrialScope = 'aralash',
  opts?: { forceReplace?: boolean },
): Question[] {
  const existing = opts?.forceReplace ? null : readRawDeviceTrial(scope);
  if (existing && existing.questions && existing.questions.length > 0) {
    const matching = existing.questions.filter((q) => matchesTrialScope(q, scope));
    if (matching.length > 0) {
      return matching.slice(0, DEVICE_TRIAL_LIMIT);
    }
  }
  const filtered = questions.filter((q) => matchesTrialScope(q, scope));
  const subset = filtered.slice(0, DEVICE_TRIAL_LIMIT);
  if (subset.length === 0) {
    return [];
  }
  if (existing) {
    return subset;
  }
  const storageKey = getDeviceTrialStorageKey(scope);
  const questionIds = subset.map((q) => q.id);
  const fullPayload: StoredDeviceTrial = {
    version: 1,
    savedAt: Date.now(),
    questionIds,
    questions: subset,
  };
  try {
    window.localStorage.setItem(storageKey, JSON.stringify(fullPayload));
  } catch {
    // Fallback to ID-only storage if localStorage quota is tight (e.g. embedded images)
    try {
      const compactPayload: StoredDeviceTrial = {
        version: 1,
        savedAt: Date.now(),
        questionIds,
      };
      window.localStorage.setItem(storageKey, JSON.stringify(compactPayload));
    } catch {
      // ignore storage errors
    }
  }
  return subset;
}

export const DUEL_TRIAL_LIMIT = 7;
export const DUEL_TRIAL_STORAGE_KEY = 'pm_duel_trial_v1';

function readRawDuelTrial(): StoredDeviceTrial | null {
  try {
    const raw = window.localStorage.getItem(DUEL_TRIAL_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<StoredDeviceTrial> | null;
    if (!parsed || typeof parsed !== 'object') return null;
    const questionIds = Array.isArray(parsed.questionIds)
      ? parsed.questionIds
          .filter((id): id is string => typeof id === 'string' && id.trim().length > 0)
          .slice(0, DUEL_TRIAL_LIMIT)
      : [];
    const questions = Array.isArray(parsed.questions)
      ? parsed.questions
          .filter(
            (q): q is Question =>
              Boolean(
                q &&
                  typeof q === 'object' &&
                  typeof q.id === 'string' &&
                  typeof q.prompt === 'string' &&
                  Array.isArray(q.options) &&
                  q.options.length === 4,
              ),
          )
          .slice(0, DUEL_TRIAL_LIMIT)
      : undefined;
    if (questionIds.length === 0 && (!questions || questions.length === 0)) {
      return null;
    }
    return {
      version: 1,
      savedAt: typeof parsed.savedAt === 'number' ? parsed.savedAt : Date.now(),
      questionIds: questionIds.length > 0 ? questionIds : (questions || []).map((q) => q.id),
      ...(questions && questions.length > 0 ? { questions } : {}),
    };
  } catch {
    return null;
  }
}

export function hasDuelTrialQuestions(): boolean {
  return readRawDuelTrial() !== null;
}

export function getDuelTrialQuestions(fallbackPool: Question[] = []): Question[] {
  const stored = readRawDuelTrial();
  if (!stored) return [];
  if (stored.questions && stored.questions.length > 0) {
    return stored.questions.slice(0, DUEL_TRIAL_LIMIT);
  }
  if (fallbackPool.length === 0) return [];
  const byId = new Map<string, Question>();
  for (const q of fallbackPool) {
    byId.set(q.id, q);
  }
  const resolved: Question[] = [];
  for (const id of stored.questionIds) {
    const match = byId.get(id);
    if (match) resolved.push(match);
  }
  return resolved.slice(0, DUEL_TRIAL_LIMIT);
}

/**
 * Locks a device's 7-question 1v1 duel set once. Subsequent calls preserve the
 * original 7 questions so unsubscribed users always replay the exact same set.
 */
export function saveDuelTrialQuestions(questions: Question[]): Question[] {
  const existing = readRawDuelTrial();
  if (existing && existing.questions && existing.questions.length > 0) {
    return existing.questions.slice(0, DUEL_TRIAL_LIMIT);
  }
  const subset = questions.slice(0, DUEL_TRIAL_LIMIT);
  if (subset.length === 0 || existing) {
    return subset;
  }
  const questionIds = subset.map((q) => q.id);
  const fullPayload: StoredDeviceTrial = {
    version: 1,
    savedAt: Date.now(),
    questionIds,
    questions: subset,
  };
  try {
    window.localStorage.setItem(DUEL_TRIAL_STORAGE_KEY, JSON.stringify(fullPayload));
  } catch {
    try {
      const compactPayload: StoredDeviceTrial = {
        version: 1,
        savedAt: Date.now(),
        questionIds,
      };
      window.localStorage.setItem(DUEL_TRIAL_STORAGE_KEY, JSON.stringify(compactPayload));
    } catch {
      // ignore storage errors
    }
  }
  return subset;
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
