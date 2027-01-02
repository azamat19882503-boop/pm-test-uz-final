import crypto from 'crypto';
import fs from 'fs';
import type { Request, Response } from 'express';
import {
  getDefaultBotUsername,
  getDefaultChannelUsername,
  getDefaultSubBotUsername,
  normalizeSubBotHandle,
} from './platformConfig.js';

import {
  ADMIN_STATE_FILE,
  awaitPendingStateWrites,
  createStateMiddleware,
  fetchRemoteStateRaw,
  getAdminStateStorageMode,
  getRemoteStateDiagnostic,
  hasRemoteStateBackend,
  migrateLegacyTmpStateIfNeeded,
  queueRemoteStatePersist,
  writeStateFileAtomically,
  type RemoteStateDiagnostic,
} from './stateStore.js';

export {
  ADMIN_STATE_FILE,
  awaitPendingStateWrites,
  getAdminStateStorageMode,
  getRemoteStateDiagnostic,
  hasRemoteStateBackend,
  type RemoteStateDiagnostic,
};

export type SubPlan = '1d' | '30d' | '90d' | '180d' | '365d' | 'unlimited';
export type SubStatus = 'active' | 'pending' | 'expired' | 'blocked';

export interface ActivityEvent {
  ts: number;
  path: string;
  label: string;
  eventType: 'page' | 'demo' | 'exam' | 'bot' | 'code';
}

export interface VisitorRecord {
  visitorId: string;
  displayName: string;
  telegramId: string;
  device: string;
  subscriberStatus: 'guest' | 'active' | 'pending' | 'expired';
  firstSeen: number;
  lastSeen: number;
  pagesVisited: Record<string, number>;
  demoCount: number;
  examCount: number;
  history: ActivityEvent[];
}

export interface TrafficEvent {
  ts: number;
  visitorId: string;
  path: string;
  label: string;
}

export interface ExamAttemptRecord {
  id: string;
  visitorId: string;
  studentName: string;
  isGuest: boolean;
  section: string;
  grade: string;
  correctCount: number;
  totalQuestions: number;
  scorePercent: number;
  durationSeconds: number;
  createdAt: number;
}

export interface TelegramDraftRecord {
  id: string;
  source: 'quiz' | 'text' | 'photo';
  prompt: string;
  options: string[];
  correctIndex: number;
  explanation: string;
  subject: 'matematika' | 'mantiq' | 'ingliz_tili';
  fromName: string;
  createdAt: number;
}

export interface TelegramSubscriberRecord {
  telegramId: string;
  fullName: string;
  username: string;
  plan: SubPlan;
  status: SubStatus;
  amountUzs: number;
  createdAt: number;
  updatedAt: number;
  expiresAt: number | null; // null = unlimited or pending
  accessCode: string;
  deviceLabel: string;
  receiptNote: string;
  receiptFileId?: string;
  receiptUrl?: string;
  receiptImage?: string;
  receiptImageDataUrl?: string;
  source?: 'telegram' | 'web';
  contact?: string;
  siteUserId?: string;
  discountEligible?: boolean;
}

export interface TelegramLinkRecord {
  userId: string;
  telegramChatId: string;
  fullName: string;
  username: string;
  linkedAt: number;
}

export interface PendingApprovalRecord {
  userId: string;
  telegramChatId: string;
  fullName: string;
  username: string;
  plan: '30d' | '90d' | '180d' | '365d';
  days: 30 | 90 | 180 | 365;
  amountUzs: number;
  status: 'pending' | 'approved' | 'rejected';
  isPremium: boolean;
  subscriptionEndDate: number | null;
  receiptFileId?: string;
  receiptUrl?: string;
  receiptImage?: string;
  receiptImageDataUrl?: string;
  receiptNote?: string;
  approvedAt?: number | null;
  approvedBy?: string;
  createdAt: number;
  updatedAt: number;
}

export interface OlympiadState {
  isOpen: boolean;
  title: string;
  nextScheduleLabel: string;
  lastPublishedAt: number | null;
  topParticipants: Array<{ name: string; scorePercent: number; correct: number; total: number }>;
}

export interface BotDisplayConfig {
  botUsername: string;
  subBotUsername: string;
  channelUsername: string;
  channelId: string;
  cardNumber: string;
  cardHolder: string;
  adminTelegramIds: string;
  systemClosed: boolean;
  autoCloseDate: string;
  discountCode: string;
  discountPercent: number;
  dailyQuizTime: string;
}

export interface PendingTelegramLoginRecord {
  status: 'pending' | 'approved';
  createdAt: number;
  expiresAt: number;
  user?: {
    telegramId: string;
    displayName: string;
    username: string;
    photoUrl?: string;
  };
}

export interface HomeworkAssignmentRecord {
  id: string;
  title: string;
  groupName: string;
  subject: 'matematika' | 'mantiq' | 'ingliz_tili' | 'aralash';
  questionCount: number;
  dueDate: string;
  note: string;
  completedCount: number;
  totalStudents: number;
  completedBy?: string[];
  createdAt: number;
}

export interface QuestionReportRecord {
  id: string;
  questionId: string;
  questionPrompt: string;
  subject: 'matematika' | 'mantiq' | 'ingliz_tili';
  reason: 'wrong_answer' | 'typo' | 'unclear' | 'duplicate' | 'other';
  note: string;
  reporterUid: string;
  reporterName: string;
  reporterTelegramId?: string;
  visitorId?: string;
  status: 'open' | 'resolved' | 'dismissed';
  adminNote?: string;
  resolvedAt?: number | null;
  createdAt: number;
  updatedAt: number;
}

export interface AdminOperationalState {
  trafficEvents: TrafficEvent[];
  visitors: Record<string, VisitorRecord>;
  examAttempts: ExamAttemptRecord[];
  drafts: TelegramDraftRecord[];
  subscribers: Record<string, TelegramSubscriberRecord>;
  pendingApprovals: Record<string, PendingApprovalRecord>;
  telegramLinks: Record<string, TelegramLinkRecord>;
  pendingTelegramLogins: Record<string, PendingTelegramLoginRecord>;
  assignments: HomeworkAssignmentRecord[];
  questionReports: QuestionReportRecord[];
  olympiad: OlympiadState;
  marketingStats: {
    dailyQuizzesSent: number;
    discountOffersSent: number;
    lastMarketingSentAt: number | null;
    todayQuestionId: string;
    lastInactiveReminderAt?: number | null;
    lastInactiveReminderCount?: number;
  };
  botConfig: BotDisplayConfig;
}

export const PLAN_PRICES: Record<SubPlan, number> = {
  '1d': 5000,
  '30d': 49000,
  '90d': 119000,
  '180d': 199000,
  '365d': 299000,
  unlimited: 0,
};

export const PLAN_DAYS: Record<SubPlan, number | null> = {
  '1d': 1,
  '30d': 30,
  '90d': 90,
  '180d': 180,
  '365d': 365,
  unlimited: null,
};

export function isSystemCurrentlyClosed(
  botConfig: Pick<BotDisplayConfig, 'systemClosed' | 'autoCloseDate'>,
  nowMs = Date.now(),
): boolean {
  if (botConfig.systemClosed) return true;
  const rawDate = (botConfig.autoCloseDate || '').trim();
  if (!/^\d{4}-\d{2}-\d{2}$/.test(rawDate)) return false;
  const closeAtMs = Date.parse(`${rawDate}T00:00:00+05:00`);
  return Number.isFinite(closeAtMs) && nowMs >= closeAtMs;
}

export function computePromoDiscount(
  basePriceUzs: number,
  rawCode: unknown,
  botConfig: Pick<BotDisplayConfig, 'discountCode' | 'discountPercent'>,
): {
  valid: boolean;
  code: string;
  percent: number;
  originalAmountUzs: number;
  discountUzs: number;
  finalAmountUzs: number;
} {
  const originalAmountUzs = Math.max(0, Math.round(basePriceUzs));
  const configuredCode = (botConfig.discountCode || '')
    .trim()
    .toUpperCase()
    .replace(/[^A-Z0-9_-]/g, '');
  const configuredPercent = Math.max(0, Math.min(70, Math.floor(Number(botConfig.discountPercent) || 0)));
  const candidate =
    typeof rawCode === 'string' ? rawCode.trim().toUpperCase().replace(/[^A-Z0-9_-]/g, '') : '';

  if (!configuredCode || configuredPercent <= 0 || !candidate || candidate !== configuredCode) {
    return {
      valid: false,
      code: '',
      percent: 0,
      originalAmountUzs,
      discountUzs: 0,
      finalAmountUzs: originalAmountUzs,
    };
  }

  const discountUzs = Math.round((originalAmountUzs * configuredPercent) / 100);
  const finalAmountUzs = Math.max(0, originalAmountUzs - discountUzs);
  return {
    valid: true,
    code: configuredCode,
    percent: configuredPercent,
    originalAmountUzs,
    discountUzs,
    finalAmountUzs,
  };
}

const SAFE_RECEIPT_IMAGE_RE = /^data:image\/(webp|jpeg|png);base64,[A-Za-z0-9+/=]+$/;
const MAX_RECEIPT_DATA_URL_LEN = 210_000;
const MAX_STORED_RECEIPT_IMAGES = 40;

export function sanitizeString(value: unknown, maxLen: number): string {
  if (typeof value !== 'string') return '';
  return value.trim().slice(0, maxLen);
}

export function getClientIp(req: Request): string {
  const realIp = typeof req.headers['x-real-ip'] === 'string' ? req.headers['x-real-ip'].trim() : '';
  const vercelFwd =
    typeof req.headers['x-vercel-forwarded-for'] === 'string'
      ? req.headers['x-vercel-forwarded-for'].split(',')[0].trim()
      : '';
  const fwd =
    typeof req.headers['x-forwarded-for'] === 'string'
      ? req.headers['x-forwarded-for'].split(',')[0].trim()
      : '';
  return (vercelFwd || realIp || fwd || req.socket.remoteAddress || 'unknown').slice(0, 64);
}

export function createRateLimiter(maxRequests: number, windowMs: number, message: string) {
  const buckets = new Map<string, { count: number; resetAt: number }>();
  return (req: Request, res: Response, next: () => void) => {
    const ip = getClientIp(req);
    const now = Date.now();
    const bucket = buckets.get(ip);
    if (!bucket || now >= bucket.resetAt) {
      if (buckets.size > 5000) {
        for (const [k, v] of buckets) {
          if (now >= v.resetAt) buckets.delete(k);
        }
      }
      buckets.set(ip, { count: 1, resetAt: now + windowMs });
      return next();
    }
    if (bucket.count >= maxRequests) {
      const retryAfterSec = Math.max(1, Math.ceil((bucket.resetAt - now) / 1000));
      res.setHeader('Retry-After', String(retryAfterSec));
      return res.status(429).json({ error: message, retryAfterSeconds: retryAfterSec });
    }
    bucket.count += 1;
    return next();
  };
}

function createDefaultAdminState(): AdminOperationalState {
  return {
    trafficEvents: [],
    visitors: {},
    examAttempts: [],
    drafts: [],
    subscribers: {},
    pendingApprovals: {},
    telegramLinks: {},
    pendingTelegramLogins: {},
    assignments: [],
    questionReports: [],
    olympiad: {
      isOpen: false,
      title: 'Respublika PM Olimpiadasi',
      nextScheduleLabel: 'Yakshanba 20:00–21:00',
      lastPublishedAt: null,
      topParticipants: [],
    },
    marketingStats: {
      dailyQuizzesSent: 0,
      discountOffersSent: 0,
      lastMarketingSentAt: null,
      todayQuestionId: '',
    },
    botConfig: {
      botUsername: getDefaultBotUsername(),
      subBotUsername: getDefaultSubBotUsername(),
      channelUsername: getDefaultChannelUsername(),
      channelId: sanitizeString(process.env.TELEGRAM_CHANNEL_ID || '', 64),
      cardNumber: '',
      cardHolder: 'Nishanov Azamat',
      adminTelegramIds: sanitizeString(process.env.TELEGRAM_ADMIN_IDS || '', 200),
      systemClosed: false,
      autoCloseDate: '',
      discountCode: 'PMUSTOZ20',
      discountPercent: 20,
      dailyQuizTime: '19:00',
    },
  };
}

function normalizeParsedAdminState(parsed: Partial<AdminOperationalState>): AdminOperationalState {
  const def = createDefaultAdminState();
  return {
    trafficEvents: Array.isArray(parsed.trafficEvents) ? parsed.trafficEvents.slice(-5000) : [],
    visitors: parsed.visitors && typeof parsed.visitors === 'object' ? parsed.visitors : {},
    examAttempts: Array.isArray(parsed.examAttempts) ? parsed.examAttempts.slice(-1000) : [],
    drafts: Array.isArray(parsed.drafts) ? parsed.drafts.slice(-200) : [],
    subscribers: parsed.subscribers && typeof parsed.subscribers === 'object' ? parsed.subscribers : {},
    pendingApprovals:
      parsed.pendingApprovals && typeof parsed.pendingApprovals === 'object'
        ? parsed.pendingApprovals
        : {},
    telegramLinks:
      parsed.telegramLinks && typeof parsed.telegramLinks === 'object'
        ? parsed.telegramLinks
        : {},
    pendingTelegramLogins:
      parsed.pendingTelegramLogins && typeof parsed.pendingTelegramLogins === 'object'
        ? parsed.pendingTelegramLogins
        : {},
    assignments: Array.isArray(parsed.assignments) ? parsed.assignments.slice(0, 100) : [],
    questionReports: Array.isArray(parsed.questionReports)
      ? parsed.questionReports.slice(0, 300)
      : [],
    olympiad: { ...def.olympiad, ...(parsed.olympiad || {}) },
    marketingStats: { ...def.marketingStats, ...(parsed.marketingStats || {}) },
    botConfig: {
      ...def.botConfig,
      ...(parsed.botConfig || {}),
      subBotUsername: `@${normalizeSubBotHandle(parsed.botConfig?.subBotUsername || def.botConfig.subBotUsername)}`,
    },
  };
}

let cachedAdminState: AdminOperationalState | null = null;
let cachedStateMtimeMs = 0;
let persistTimer: ReturnType<typeof setTimeout> | null = null;
let shutdownHooksRegistered = false;

function ensureShutdownHooks(): void {
  if (shutdownHooksRegistered) return;
  shutdownHooksRegistered = true;
  const flushOnExit = () => {
    flushPersistAdminState();
  };
  process.once('beforeExit', flushOnExit);
  process.once('SIGINT', () => {
    flushOnExit();
    process.exit(0);
  });
  process.once('SIGTERM', () => {
    flushOnExit();
    process.exit(0);
  });
}

export async function hydrateAdminStateFromRemote(force = false): Promise<void> {
  const { fetched, raw } = await fetchRemoteStateRaw(force);
  if (!fetched || !raw) return;
  try {
    const parsed = JSON.parse(raw) as Partial<AdminOperationalState>;
    if (!parsed || typeof parsed !== 'object') return;
    cachedAdminState = normalizeParsedAdminState(parsed);
    try {
      cachedStateMtimeMs = writeStateFileAtomically(JSON.stringify(cachedAdminState));
    } catch {
      cachedStateMtimeMs = Date.now() + 60_000;
    }
  } catch (err) {
    console.warn('Could not parse remote admin operational state:', err);
  }
}

export function createAdminStateMiddleware() {
  return createStateMiddleware(() => hydrateAdminStateFromRemote(false));
}

export function loadAdminState(): AdminOperationalState {
  ensureShutdownHooks();
  migrateLegacyTmpStateIfNeeded();
  try {
    if (fs.existsSync(ADMIN_STATE_FILE)) {
      const stat = fs.statSync(ADMIN_STATE_FILE);
      if (cachedAdminState && stat.mtimeMs <= cachedStateMtimeMs) {
        return cachedAdminState;
      }
      const raw = fs.readFileSync(ADMIN_STATE_FILE, 'utf8');
      const parsed = JSON.parse(raw) as Partial<AdminOperationalState>;
      cachedAdminState = normalizeParsedAdminState(parsed);
      cachedStateMtimeMs = stat.mtimeMs;
      return cachedAdminState;
    }
  } catch (err) {
    console.warn('Could not load admin operational state:', err);
  }
  if (cachedAdminState) return cachedAdminState;
  cachedAdminState = createDefaultAdminState();
  return cachedAdminState;
}

export function flushPersistAdminState(): void {
  if (persistTimer) {
    clearTimeout(persistTimer);
    persistTimer = null;
  }
  if (!cachedAdminState) return;
  const serialized = JSON.stringify(cachedAdminState);
  try {
    cachedStateMtimeMs = writeStateFileAtomically(serialized);
  } catch (err) {
    console.warn('Could not persist admin operational state:', err);
  }
  queueRemoteStatePersist(serialized);
}

export function schedulePersistAdminState(): void {
  if (process.env.VERCEL || hasRemoteStateBackend()) {
    flushPersistAdminState();
    return;
  }
  if (persistTimer) return;
  persistTimer = setTimeout(() => {
    flushPersistAdminState();
  }, 400);
}

export function isValidReceiptDataUrl(val: unknown): val is string {
  return (
    typeof val === 'string' &&
    val.length > 32 &&
    val.length <= MAX_RECEIPT_DATA_URL_LEN &&
    SAFE_RECEIPT_IMAGE_RE.test(val)
  );
}

export function pruneOldReceiptImages(state: AdminOperationalState): void {
  const withImages = Object.values(state.subscribers)
    .filter((s) => Boolean(s.receiptImageDataUrl || s.receiptImage))
    .sort((a, b) => b.updatedAt - a.updatedAt);
  if (withImages.length <= MAX_STORED_RECEIPT_IMAGES) return;
  for (const stale of withImages.slice(MAX_STORED_RECEIPT_IMAGES)) {
    delete stale.receiptImageDataUrl;
    delete stale.receiptImage;
  }
}

export function generateWebReferenceId(): string {
  const tail = String(Date.now()).slice(-9);
  const rand = String(crypto.randomInt(1000, 9999));
  return `9${tail}${rand}`;
}

export function isGeneratedWebReferenceId(id: string): boolean {
  return /^9\d{13}$/.test(id.trim());
}

export function generateAccessCode(): string {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  const bytes = crypto.randomBytes(6);
  let out = '';
  for (let i = 0; i < 6; i += 1) {
    out += chars[bytes[i] % chars.length];
  }
  return `PM-${out}`;
}

export function getStartOfTodayMs(): number {
  const d = new Date();
  d.setHours(0, 0, 0, 0);
  return d.getTime();
}

export function getAdminIdList(state: AdminOperationalState): string[] {
  const combined = [
    process.env.ADMIN_TELEGRAM_ID || '',
    process.env.TELEGRAM_ADMIN_IDS || '',
    state.botConfig.adminTelegramIds || '',
  ].join(',');
  const ids = combined
    .split(/[,\s]+/)
    .map((s) => s.trim())
    .filter((s) => /^\d{5,20}$/.test(s));
  return Array.from(new Set(ids));
}

export function getPaymentCardNumber(state: AdminOperationalState): string {
  const fromEnv = sanitizeString((process.env.PAYMENT_CARD_NUMBER || '').replace(/[^\d\s]/g, ''), 24);
  if (fromEnv) return fromEnv;
  return sanitizeString(state.botConfig.cardNumber || '', 24);
}

export function getPaymentCardHolder(state: AdminOperationalState): string {
  const fromEnv = sanitizeString(process.env.PAYMENT_CARD_HOLDER || '', 80);
  if (fromEnv) return fromEnv;
  const fromState = sanitizeString(state.botConfig.cardHolder || '', 80);
  return fromState || 'Nishanov Azamat';
}

export function normalizeTelegramTarget(raw: string): string {
  const cleaned = raw.trim().slice(0, 64);
  if (!cleaned) return '';
  if (/^-?\d{5,20}$/.test(cleaned)) return cleaned;
  const withAt = cleaned.startsWith('@') ? cleaned : `@${cleaned}`;
  return /^@[A-Za-z0-9_]{4,35}$/.test(withAt) ? withAt : '';
}

export function isValidSafeId(raw: string): boolean {
  return /^[A-Za-z0-9_-]{1,64}$/.test(raw);
}

export async function callTelegramApi(
  token: string,
  method: string,
  payload: Record<string, unknown>,
): Promise<{ ok: boolean; status: number; description?: string; result?: unknown }> {
  const res = await fetch(`https://api.telegram.org/bot${token}/${method}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
    signal: AbortSignal.timeout(9000),
  });
  const body = (await res.json().catch(() => ({}))) as {
    ok?: boolean;
    description?: string;
    result?: unknown;
  };
  return {
    ok: res.ok && body.ok === true,
    status: res.status,
    description: typeof body.description === 'string' ? body.description.slice(0, 180) : undefined,
    result: body.result,
  };
}

export function resolveOriginFromHeaders(
  headers: Record<string, string | string[] | undefined>,
): string {
  const envUrl = (process.env.APP_URL || '').trim().replace(/\/+$/, '');
  if (envUrl.startsWith('https://')) return envUrl;
  const vercelUrl = (process.env.VERCEL_PROJECT_PRODUCTION_URL || process.env.VERCEL_URL || '')
    .trim()
    .replace(/^https?:\/\//i, '')
    .replace(/\/+$/, '');
  const fwdHostRaw = headers['x-forwarded-host'];
  const hostRaw = headers.host;
  const fwdHost = Array.isArray(fwdHostRaw) ? fwdHostRaw[0] : fwdHostRaw;
  const hostHeader = Array.isArray(hostRaw) ? hostRaw[0] : hostRaw;
  const host = (typeof fwdHost === 'string' ? fwdHost.split(',')[0].trim() : '') ||
    (typeof hostHeader === 'string' ? hostHeader.trim() : '') ||
    vercelUrl;
  if (host && !host.includes('localhost') && !host.includes('127.0.0.1')) {
    return `https://${host}`;
  }
  return '';
}

export function resolvePublicOrigin(req: Request): string {
  return resolveOriginFromHeaders(req.headers);
}

export function syncExpiredSubscribers(state: AdminOperationalState): void {
  const now = Date.now();
  let changed = false;
  for (const sub of Object.values(state.subscribers)) {
    if (sub.status === 'active' && sub.expiresAt !== null && sub.expiresAt <= now) {
      sub.status = 'expired';
      sub.updatedAt = now;
      changed = true;
    }
  }
  for (const appr of Object.values(state.pendingApprovals)) {
    if (
      appr.status === 'approved' &&
      appr.isPremium &&
      appr.subscriptionEndDate !== null &&
      appr.subscriptionEndDate <= now
    ) {
      appr.isPremium = false;
      appr.updatedAt = now;
      changed = true;
    }
  }
  if (changed) schedulePersistAdminState();
}

export function computeOverview(state: AdminOperationalState, range: 'today' | '7d' | 'all') {
  syncExpiredSubscribers(state);
  const now = Date.now();
  const todayStart = getStartOfTodayMs();
  const sevenDaysAgo = now - 7 * 24 * 60 * 60 * 1000;
  const cutoff = range === 'today' ? todayStart : range === '7d' ? sevenDaysAgo : 0;

  const filteredEvents = state.trafficEvents.filter((e) => e.ts >= cutoff);
  const allTodayEvents = state.trafficEvents.filter((e) => e.ts >= todayStart);

  const todayUniqueSet = new Set(allTodayEvents.map((e) => e.visitorId));
  const rangeUniqueSet = new Set(filteredEvents.map((e) => e.visitorId));

  const sectionMap = new Map<
    string,
    { path: string; label: string; todayVisitors: Set<string>; totalVisitors: Set<string>; totalHits: number }
  >();

  for (const e of filteredEvents) {
    const key = e.path || '/';
    let entry = sectionMap.get(key);
    if (!entry) {
      entry = {
        path: key,
        label: e.label || key,
        todayVisitors: new Set(),
        totalVisitors: new Set(),
        totalHits: 0,
      };
      sectionMap.set(key, entry);
    }
    entry.totalHits += 1;
    entry.totalVisitors.add(e.visitorId);
    if (e.ts >= todayStart) entry.todayVisitors.add(e.visitorId);
  }

  const totalHits = filteredEvents.length;
  const sections = Array.from(sectionMap.values())
    .map((s) => ({
      path: s.path,
      label: s.label,
      todayUnique: s.todayVisitors.size,
      totalUnique: s.totalVisitors.size,
      totalViews: s.totalHits,
      sharePercent: totalHits > 0 ? Math.round((s.totalHits / totalHits) * 100) : 0,
    }))
    .sort((a, b) => b.totalViews - a.totalViews);

  const topSection = sections[0] ? { label: sections[0].label, views: sections[0].totalViews } : null;

  const visitors = Object.values(state.visitors)
    .sort((a, b) => b.lastSeen - a.lastSeen)
    .slice(0, 300)
    .map((v) => ({
      ...v,
      totalPages: Object.values(v.pagesVisited).reduce((acc, n) => acc + n, 0),
      history: v.history.slice(-60).reverse(),
    }));

  const resolveReceiptUrl = (existingUrl?: string, fileId?: string): string | undefined => {
    const trimmedUrl = typeof existingUrl === 'string' ? existingUrl.trim() : '';
    if (trimmedUrl) return trimmedUrl;
    const trimmedId = typeof fileId === 'string' ? fileId.trim() : '';
    if (/^[A-Za-z0-9_-]{10,200}$/.test(trimmedId)) {
      return `/api/telegram/file?file_id=${encodeURIComponent(trimmedId)}`;
    }
    return undefined;
  };

  const subscribers = Object.values(state.subscribers)
    .sort((a, b) => b.updatedAt - a.updatedAt)
    .map((sub) => {
      const receiptUrl = resolveReceiptUrl(sub.receiptUrl, sub.receiptFileId);
      return receiptUrl ? { ...sub, receiptUrl } : sub;
    });
  const pendingApprovals = Object.values(state.pendingApprovals)
    .sort((a, b) => {
      const aPend = a.status === 'pending' ? 1 : 0;
      const bPend = b.status === 'pending' ? 1 : 0;
      if (aPend !== bPend) return bPend - aPend;
      return b.updatedAt - a.updatedAt;
    })
    .map((appr) => {
      const receiptUrl = resolveReceiptUrl(appr.receiptUrl, appr.receiptFileId);
      return receiptUrl ? { ...appr, receiptUrl } : appr;
    });

  return {
    range,
    storageMode: getAdminStateStorageMode(),
    remoteStateDiag: getRemoteStateDiagnostic(),
    traffic: {
      totalViews: state.trafficEvents.length,
      rangeViews: filteredEvents.length,
      todayViews: allTodayEvents.length,
      todayUnique: todayUniqueSet.size,
      rangeUnique: rangeUniqueSet.size,
      allUnique: new Set(state.trafficEvents.map((e) => e.visitorId)).size,
      topSection,
      sections,
    },
    visitors,
    examAttempts: state.examAttempts
      .slice()
      .sort((a, b) => b.createdAt - a.createdAt)
      .slice(0, 300),
    drafts: state.drafts.slice().sort((a, b) => b.createdAt - a.createdAt),
    subscribers,
    pendingApprovals,
    olympiad: state.olympiad,
    marketingStats: state.marketingStats,
    botStatus: {
      botConfigured: Boolean((process.env.TELEGRAM_BOT_TOKEN || '').trim()),
      subBotConfigured: Boolean((process.env.TELEGRAM_SUB_BOT_TOKEN || '').trim()),
      paymentConfigured: Boolean((process.env.TELEGRAM_PAYMENT_PROVIDER_TOKEN || '').trim()),
      config: state.botConfig,
    },
  };
}
