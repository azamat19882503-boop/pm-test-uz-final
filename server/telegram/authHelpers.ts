import crypto from 'crypto';
import type { Express, Request, Response } from 'express';
import {
  createRateLimiter,
  flushPersistAdminState,
  getClientIp,
  loadAdminState,
  sanitizeString,
  syncExpiredSubscribers,
  type AdminOperationalState,
} from '../shared.js';
import { DEFAULT_SUB_BOT_HANDLE, sanitizeTelegramHandle } from '../platformConfig.js';
import { resolveActiveSubscriptionForTelegramId } from './subscriptions.js';

export interface VerifiedTelegramUser {
  telegramId: string;
  displayName: string;
  username: string;
  photoUrl?: string;
}

export const TELEGRAM_LOGIN_TTL_MS = 10 * 60 * 1000;
const MAX_PENDING_TG_LOGINS = 200;

const CODE_FAIL_WINDOW_MS = 15 * 60 * 1000;
const CODE_MAX_FAILS_PER_IP = 8;
const CODE_MAX_FAILS_GLOBAL = 60;
const CODE_MAX_TRACKED_IPS = 5000;

interface FailureBucket {
  count: number;
  resetAt: number;
}

const codeIpFailures = new Map<string, FailureBucket>();
let codeGlobalFailures: FailureBucket = { count: 0, resetAt: 0 };

function pruneFailureBuckets(now: number): void {
  if (codeIpFailures.size <= CODE_MAX_TRACKED_IPS) return;
  for (const [k, v] of codeIpFailures) {
    if (now >= v.resetAt) codeIpFailures.delete(k);
  }
}

function getCodeLockoutSeconds(ip: string, now: number): number {
  if (codeGlobalFailures.resetAt > now && codeGlobalFailures.count >= CODE_MAX_FAILS_GLOBAL) {
    return Math.max(1, Math.ceil((codeGlobalFailures.resetAt - now) / 1000));
  }
  const bucket = codeIpFailures.get(ip);
  if (bucket && bucket.resetAt > now && bucket.count >= CODE_MAX_FAILS_PER_IP) {
    return Math.max(1, Math.ceil((bucket.resetAt - now) / 1000));
  }
  return 0;
}

function recordCodeFailure(ip: string, now: number): void {
  pruneFailureBuckets(now);
  const existing = codeIpFailures.get(ip);
  if (!existing || now >= existing.resetAt) {
    codeIpFailures.set(ip, { count: 1, resetAt: now + CODE_FAIL_WINDOW_MS });
  } else {
    existing.count += 1;
  }
  if (now >= codeGlobalFailures.resetAt) {
    codeGlobalFailures = { count: 1, resetAt: now + CODE_FAIL_WINDOW_MS };
  } else {
    codeGlobalFailures.count += 1;
  }
}

function clearCodeFailures(ip: string): void {
  codeIpFailures.delete(ip);
}

function matchesAccessCodeConstantTime(storedCode: string, providedCode: string): boolean {
  const a = crypto.createHash('sha256').update(storedCode.toUpperCase()).digest();
  const b = crypto.createHash('sha256').update(providedCode.toUpperCase()).digest();
  return crypto.timingSafeEqual(a, b);
}

export function prunePendingTelegramLogins(state: AdminOperationalState): boolean {
  const now = Date.now();
  let changed = false;
  const store = state.pendingTelegramLogins;
  for (const [key, entry] of Object.entries(store)) {
    if (!entry || entry.expiresAt <= now) {
      delete store[key];
      changed = true;
    }
  }
  const entries = Object.entries(store);
  if (entries.length > MAX_PENDING_TG_LOGINS) {
    const oldest = entries
      .sort((a, b) => a[1].createdAt - b[1].createdAt)
      .slice(0, entries.length - MAX_PENDING_TG_LOGINS);
    for (const [key] of oldest) {
      delete store[key];
      changed = true;
    }
  }
  return changed;
}

export function getConfiguredTelegramTokens(): string[] {
  return [
    (process.env.TELEGRAM_SUB_BOT_TOKEN || '').trim(),
    (process.env.TELEGRAM_BOT_TOKEN || '').trim(),
  ].filter((t, i, arr) => t.length > 0 && arr.indexOf(t) === i);
}

export function verifyTelegramWebAppInitData(
  initData: string,
  botTokens: string[],
): VerifiedTelegramUser | null {
  if (!initData || initData.length > 4096 || botTokens.length === 0) return null;
  let params: URLSearchParams;
  try {
    params = new URLSearchParams(initData);
  } catch {
    return null;
  }
  const hashHex = (params.get('hash') || '').trim().toLowerCase();
  if (!/^[a-f0-9]{64}$/.test(hashHex)) return null;

  const authDateRaw = Number(params.get('auth_date') || '0');
  const nowSec = Math.floor(Date.now() / 1000);
  // Accept Mini App initData signed within the last 7 days, reject future timestamps (> 5 min)
  if (
    !Number.isFinite(authDateRaw) ||
    authDateRaw <= 0 ||
    nowSec - authDateRaw > 7 * 86400 ||
    authDateRaw - nowSec > 300
  ) {
    return null;
  }

  const pairs: string[] = [];
  params.forEach((value, key) => {
    if (key === 'hash') return;
    pairs.push(`${key}=${value}`);
  });
  pairs.sort();
  const dataCheckString = pairs.join('\n');

  const providedHash = Buffer.from(hashHex, 'hex');
  let valid = false;
  for (const token of botTokens) {
    const secretKey = crypto.createHmac('sha256', 'WebAppData').update(token).digest();
    const expectedHash = crypto.createHmac('sha256', secretKey).update(dataCheckString).digest();
    if (providedHash.length === expectedHash.length && crypto.timingSafeEqual(providedHash, expectedHash)) {
      valid = true;
      break;
    }
  }
  if (!valid) return null;

  const userRaw = params.get('user');
  if (!userRaw) return null;
  try {
    const parsed = JSON.parse(userRaw) as {
      id?: number | string;
      first_name?: string;
      last_name?: string;
      username?: string;
      photo_url?: string;
    };
    const tgId = String(parsed.id ?? '').replace(/[^\d]/g, '');
    if (!/^\d{5,20}$/.test(tgId)) return null;
    const displayName =
      sanitizeString([parsed.first_name, parsed.last_name].filter(Boolean).join(' '), 80) ||
      sanitizeString(parsed.username || '', 40) ||
      `O‘quvchi ${tgId.slice(-4)}`;
    const username = sanitizeString(parsed.username || '', 40)
      .replace(/^@+/, '')
      .replace(/[^A-Za-z0-9_]/g, '');
    const photoUrl =
      typeof parsed.photo_url === 'string' && /^https:\/\//i.test(parsed.photo_url)
        ? parsed.photo_url.slice(0, 300)
        : undefined;
    return { telegramId: tgId, displayName, username, photoUrl };
  } catch {
    return null;
  }
}

export function createTelegramLaunchToken(
  telegramId: string,
  expiresAt: number | null,
  botTokens: string[] = getConfiguredTelegramTokens(),
  opts?: { proGrant?: boolean; displayName?: string },
): string {
  const tgId = String(telegramId || '').replace(/[^\d]/g, '');
  if (!/^\d{5,20}$/.test(tgId) || botTokens.length === 0) return '';
  const nowSec = Math.floor(Date.now() / 1000);
  const maxExpSec = nowSec + 366 * 86400;
  const subExpSec =
    typeof expiresAt === 'number' && Number.isFinite(expiresAt) && expiresAt > Date.now()
      ? Math.ceil(expiresAt / 1000)
      : maxExpSec;
  const exp = Math.min(maxExpSec, Math.max(nowSec + 3600, subExpSec));
  const payload: {
    tgId: string;
    iat: number;
    exp: number;
    proGrant?: 1;
    unlimited?: 1;
    name?: string;
  } = { tgId, iat: nowSec, exp };
  if (opts?.proGrant) {
    payload.proGrant = 1;
    if (expiresAt === null) payload.unlimited = 1;
  }
  const cleanName = sanitizeString(opts?.displayName || '', 60);
  if (cleanName) payload.name = cleanName;
  const payloadB64 = Buffer.from(JSON.stringify(payload), 'utf8').toString('base64url');
  const secretKey = crypto.createHmac('sha256', 'TgLaunchToken').update(botTokens[0]).digest();
  const sigHex = crypto.createHmac('sha256', secretKey).update(payloadB64).digest('hex');
  return `${payloadB64}.${sigHex}`;
}

export function buildTelegramWebAppLaunchUrl(
  baseUrl: string,
  telegramId: string,
  expiresAt: number | null,
  opts?: { proGrant?: boolean; displayName?: string; botToken?: string },
): string {
  const preferredTokens = opts?.botToken
    ? [opts.botToken, ...getConfiguredTelegramTokens().filter((t) => t !== opts.botToken)]
    : undefined;
  const token = createTelegramLaunchToken(telegramId, expiresAt, preferredTokens, opts);
  if (!token) return baseUrl;
  try {
    const u = new URL(baseUrl);
    u.searchParams.set('tgLaunch', token);
    return u.toString();
  } catch {
    const sep = baseUrl.includes('?') ? '&' : '?';
    return `${baseUrl}${sep}tgLaunch=${encodeURIComponent(token)}`;
  }
}

export function verifyTelegramLaunchToken(
  rawToken: string,
  botTokens: string[],
): {
  telegramId: string;
  proGrant: boolean;
  unlimited: boolean;
  iatMs: number;
  expMs: number;
  displayName?: string;
} | null {
  if (!rawToken || rawToken.length > 768 || botTokens.length === 0) return null;
  const dotIdx = rawToken.indexOf('.');
  if (dotIdx <= 0) return null;
  const payloadB64 = rawToken.slice(0, dotIdx).trim();
  const sigHex = rawToken.slice(dotIdx + 1).trim().toLowerCase();
  if (!/^[A-Za-z0-9_-]{10,512}$/.test(payloadB64) || !/^[a-f0-9]{64}$/.test(sigHex)) {
    return null;
  }

  const providedSig = Buffer.from(sigHex, 'hex');
  let valid = false;
  for (const token of botTokens) {
    const secretKey = crypto.createHmac('sha256', 'TgLaunchToken').update(token).digest();
    const expectedSig = crypto.createHmac('sha256', secretKey).update(payloadB64).digest();
    if (providedSig.length === expectedSig.length && crypto.timingSafeEqual(providedSig, expectedSig)) {
      valid = true;
      break;
    }
  }
  if (!valid) return null;

  try {
    const parsed = JSON.parse(Buffer.from(payloadB64, 'base64url').toString('utf8')) as {
      tgId?: unknown;
      iat?: unknown;
      exp?: unknown;
      proGrant?: unknown;
      unlimited?: unknown;
      name?: unknown;
    };
    const tgId = String(parsed.tgId ?? '').replace(/[^\d]/g, '');
    const iat = Number(parsed.iat ?? 0);
    const exp = Number(parsed.exp ?? 0);
    const nowSec = Math.floor(Date.now() / 1000);
    if (!/^\d{5,20}$/.test(tgId) || !Number.isFinite(exp) || exp <= nowSec) {
      return null;
    }
    return {
      telegramId: tgId,
      proGrant: parsed.proGrant === 1,
      unlimited: parsed.unlimited === 1,
      iatMs: Number.isFinite(iat) && iat > 0 ? iat * 1000 : 0,
      expMs: exp * 1000,
      displayName: typeof parsed.name === 'string' ? sanitizeString(parsed.name, 60) : undefined,
    };
  } catch {
    return null;
  }
}

export function buildTelegramSessionPayload(user: VerifiedTelegramUser, state: AdminOperationalState) {
  syncExpiredSubscribers(state);
  const now = Date.now();
  const resolved = resolveActiveSubscriptionForTelegramId(state, user.telegramId, now);
  return {
    telegramId: user.telegramId,
    displayName: user.displayName,
    username: user.username || resolved.username || '',
    photoUrl: user.photoUrl,
    isPro: resolved.isPremium,
    proExpiresAt: resolved.isPremium ? resolved.subscriptionEndDate : null,
    plan: resolved.isPremium ? ('pro' as const) : ('start' as const),
    accessCode: resolved.accessCode || undefined,
    verified: true,
    signedInAt: now,
  };
}

export function sanitizeBotHandle(raw: string, fallback = DEFAULT_SUB_BOT_HANDLE): string {
  return sanitizeTelegramHandle(raw, fallback);
}

export function approvePendingTelegramLogin(
  rawStartText: string,
  from: { id?: number | string; first_name?: string; last_name?: string; username?: string } | undefined,
): boolean {
  const match = rawStartText.match(/^\/start(?:@[A-Za-z0-9_]+)?\s+login_([a-f0-9]{16,32})\b/i);
  if (!match || !from?.id) return false;
  const state = loadAdminState();
  prunePendingTelegramLogins(state);
  const token = match[1].toLowerCase();
  const entry = state.pendingTelegramLogins[token];
  if (!entry || entry.expiresAt <= Date.now()) return false;
  const tgId = String(from.id).replace(/[^\d]/g, '');
  if (!/^\d{5,20}$/.test(tgId)) return false;
  const displayName =
    sanitizeString([from.first_name, from.last_name].filter(Boolean).join(' '), 80) ||
    sanitizeString(from.username || '', 40) ||
    `O‘quvchi ${tgId.slice(-4)}`;
  const username = sanitizeString(from.username || '', 40)
    .replace(/^@+/, '')
    .replace(/[^A-Za-z0-9_]/g, '');
  entry.status = 'approved';
  entry.user = { telegramId: tgId, displayName, username };
  flushPersistAdminState();
  return true;
}

export function verifyTelegramWebhookSecret(headerValue: unknown): boolean {
  const expected = (process.env.TELEGRAM_WEBHOOK_SECRET || '').trim();
  if (!expected) return true;
  const received =
    typeof headerValue === 'string'
      ? headerValue.trim()
      : Array.isArray(headerValue) && typeof headerValue[0] === 'string'
        ? headerValue[0].trim()
        : '';
  if (!received) return false;
  const expectedBuf = Buffer.from(expected, 'utf8');
  const receivedBuf = Buffer.from(received, 'utf8');
  if (expectedBuf.length !== receivedBuf.length) return false;
  return crypto.timingSafeEqual(expectedBuf, receivedBuf);
}

export function registerTelegramAuthRoutes(app: Express): void {
  app.use(
    '/api/auth/telegram-code',
    createRateLimiter(5, 60_000, 'Juda ko‘p kod urinishi. 1 daqiqadan keyin qayta urinib ko‘ring.'),
  );
  app.use(
    '/api/auth/telegram-webapp',
    createRateLimiter(25, 60_000, 'Juda ko‘p kirish so‘rovi. Birozdan keyin qayta urinib ko‘ring.'),
  );
  app.use(
    '/api/auth/telegram-login',
    createRateLimiter(60, 60_000, 'Juda ko‘p so‘rov yuborildi. Birozdan keyin qayta urinib ko‘ring.'),
  );

  // Telegram Mini App auto-login (verifies HMAC-SHA256 initData server-side)
  app.post('/api/auth/telegram-webapp', (req: Request, res: Response) => {
    const botTokens = getConfiguredTelegramTokens();
    if (botTokens.length === 0) {
      return res.status(503).json({
        ok: false,
        configured: false,
        error: 'Telegram bot token serverda sozlanmagan.',
      });
    }
    const initData = typeof req.body?.initData === 'string' ? req.body.initData : '';
    const verified = verifyTelegramWebAppInitData(initData, botTokens);
    if (!verified) {
      return res.status(401).json({
        ok: false,
        configured: true,
        error: 'Telegram ma’lumotlarini tasdiqlab bo‘lmadi. Ilovani botdan qaytadan oching.',
      });
    }
    const state = loadAdminState();
    const sessionUser = buildTelegramSessionPayload(verified, state);
    return res.json({ ok: true, user: sessionUser });
  });

  // Signed launch link login for "🚀 Testlarni boshlash" button in Telegram bot
  app.use(
    '/api/auth/telegram-launch',
    createRateLimiter(25, 60_000, 'Juda ko‘p kirish so‘rovi. Birozdan keyin qayta urinib ko‘ring.'),
  );
  app.post('/api/auth/telegram-launch', (req: Request, res: Response) => {
    const botTokens = getConfiguredTelegramTokens();
    if (botTokens.length === 0) {
      return res.status(503).json({
        ok: false,
        configured: false,
        error: 'Telegram bot token serverda sozlanmagan.',
      });
    }
    const rawToken = typeof req.body?.token === 'string' ? req.body.token.trim() : '';
    const verified = verifyTelegramLaunchToken(rawToken, botTokens);
    if (!verified) {
      return res.status(401).json({
        ok: false,
        error: 'Kirish havolasi eskirgan yoki noto‘g‘ri.',
      });
    }
    const state = loadAdminState();
    syncExpiredSubscribers(state);
    const now = Date.now();
    const resolved = resolveActiveSubscriptionForTelegramId(state, verified.telegramId, now);
    const sub = state.subscribers[verified.telegramId];
    const displayName =
      sanitizeString(sub?.fullName || '', 80) ||
      verified.displayName ||
      `O‘quvchi ${verified.telegramId.slice(-4)}`;
    const sessionUser = buildTelegramSessionPayload(
      {
        telegramId: verified.telegramId,
        displayName,
        username: sanitizeString(sub?.username || '', 40),
      },
      state,
    );

    // Honor the server-signed HMAC proGrant carried inside the "Testlarni boshlash" button
    // whenever this instance has no record yet OR only has a stale pending record.
    // Explicit blocked/rejected records (or expiry updated AFTER token issuance) always win.
    const isExplicitlyDenied = resolved.status === 'blocked' || resolved.status === 'rejected';
    const expiredAfterToken =
      resolved.status === 'expired' &&
      typeof sub?.updatedAt === 'number' &&
      verified.iatMs > 0 &&
      sub.updatedAt > verified.iatMs;
    if (
      !resolved.isPremium &&
      !isExplicitlyDenied &&
      !expiredAfterToken &&
      verified.proGrant &&
      verified.expMs > now
    ) {
      const grantedEnd = verified.unlimited ? null : verified.expMs;
      sessionUser.isPro = true;
      sessionUser.plan = 'pro';
      sessionUser.proExpiresAt = grantedEnd;

      // Self-heal stale/missing local record so subsequent status polls also reflect PRO
      const existingSub = state.subscribers[verified.telegramId];
      if (!existingSub || existingSub.status === 'pending' || existingSub.status === 'expired') {
        state.subscribers[verified.telegramId] = {
          telegramId: verified.telegramId,
          fullName: displayName,
          username: existingSub?.username || '',
          plan: existingSub?.plan || '30d',
          status: 'active',
          amountUzs: existingSub?.amountUzs || 49000,
          createdAt: existingSub?.createdAt || now,
          updatedAt: now,
          expiresAt: grantedEnd,
          accessCode: existingSub?.accessCode || '',
          deviceLabel: existingSub?.deviceLabel || '',
          receiptNote: existingSub?.receiptNote || 'Telegram tasdiqlangan havola orqali sinxronlandi',
          receiptFileId: existingSub?.receiptFileId,
          receiptImageDataUrl: existingSub?.receiptImageDataUrl,
          source: existingSub?.source || 'telegram',
          contact: existingSub?.contact,
          siteUserId: existingSub?.siteUserId,
          discountEligible: false,
        };
      }
      const existingAppr = state.pendingApprovals[verified.telegramId];
      if (existingAppr && existingAppr.status === 'pending') {
        existingAppr.status = 'approved';
        existingAppr.isPremium = true;
        existingAppr.subscriptionEndDate = grantedEnd;
        existingAppr.updatedAt = now;
      }
      flushPersistAdminState();
    }

    return res.json({ ok: true, user: sessionUser });
  });

  // Quick Telegram Bot deep-link login (for web browser users without password/phone)
  app.post('/api/auth/telegram-login/start', (_req: Request, res: Response) => {
    const state = loadAdminState();
    prunePendingTelegramLogins(state);
    const botTokens = getConfiguredTelegramTokens();
    const envHandle =
      process.env.TELEGRAM_LOGIN_BOT_USERNAME ||
      ((process.env.TELEGRAM_SUB_BOT_TOKEN || '').trim()
        ? process.env.TELEGRAM_SUB_BOT_USERNAME || process.env.TELEGRAM_BOT_USERNAME
        : process.env.TELEGRAM_BOT_USERNAME || process.env.TELEGRAM_SUB_BOT_USERNAME) ||
      '';
    const preferredHandle = sanitizeBotHandle(
      envHandle.trim() ||
        ((process.env.TELEGRAM_SUB_BOT_TOKEN || '').trim()
          ? state.botConfig.subBotUsername || state.botConfig.botUsername
          : state.botConfig.botUsername || state.botConfig.subBotUsername),
    );
    const token = crypto.randomBytes(12).toString('hex');
    const now = Date.now();
    state.pendingTelegramLogins[token] = {
      status: 'pending',
      createdAt: now,
      expiresAt: now + TELEGRAM_LOGIN_TTL_MS,
    };
    flushPersistAdminState();
    return res.json({
      ok: true,
      token,
      configured: botTokens.length > 0,
      botUsername: `@${preferredHandle}`,
      botUrl: `https://t.me/${preferredHandle}?start=login_${token}`,
      expiresInSeconds: Math.round(TELEGRAM_LOGIN_TTL_MS / 1000),
    });
  });

  app.get('/api/auth/telegram-login/status/:token', (req: Request, res: Response) => {
    const state = loadAdminState();
    const pruned = prunePendingTelegramLogins(state);
    const token = sanitizeString(req.params.token, 40).toLowerCase();
    if (!/^[a-f0-9]{16,32}$/.test(token)) {
      if (pruned) flushPersistAdminState();
      return res.status(400).json({ ok: false, error: 'Token noto‘g‘ri.' });
    }
    const entry = state.pendingTelegramLogins[token];
    if (!entry || entry.expiresAt <= Date.now()) {
      if (pruned) flushPersistAdminState();
      return res.json({ ok: true, status: 'expired' });
    }
    if (entry.status !== 'approved' || !entry.user) {
      if (pruned) flushPersistAdminState();
      return res.json({ ok: true, status: 'pending' });
    }
    // Single-use login token consumed immediately
    delete state.pendingTelegramLogins[token];
    flushPersistAdminState();
    const sessionUser = buildTelegramSessionPayload(entry.user, state);
    return res.json({ ok: true, status: 'approved', user: sessionUser });
  });

  // Quick login via PM-XXXXXX subscription access code (protected with rate limit, lockout & timing-safe match)
  app.post('/api/auth/telegram-code', (req: Request, res: Response) => {
    const now = Date.now();
    const ip = getClientIp(req);
    const lockoutSeconds = getCodeLockoutSeconds(ip, now);
    if (lockoutSeconds > 0) {
      const waitMinutes = Math.max(1, Math.ceil(lockoutSeconds / 60));
      res.setHeader('Retry-After', String(lockoutSeconds));
      return res.status(429).json({
        error: `Juda ko‘p noto‘g‘ri kod kiritildi. Xavfsizlik uchun ${waitMinutes} daqiqadan keyin qayta urinib ko‘ring.`,
        retryAfterSeconds: lockoutSeconds,
      });
    }

    const rawCode = sanitizeString(req.body?.code, 20).toUpperCase().replace(/\s+/g, '');
    if (!/^PM-[A-Z0-9]{4,8}$/.test(rawCode)) {
      recordCodeFailure(ip, now);
      return res.status(400).json({ error: 'Kirish kodi PM-XXXXXX formatida bo‘lishi kerak.' });
    }
    const state = loadAdminState();
    syncExpiredSubscribers(state);
    let matched: AdminOperationalState['subscribers'][string] | undefined;
    for (const sub of Object.values(state.subscribers)) {
      if (sub.accessCode && matchesAccessCodeConstantTime(sub.accessCode, rawCode)) {
        matched = sub;
      }
    }
    if (!matched) {
      recordCodeFailure(ip, now);
      return res.status(404).json({ error: 'Bunday kirish kodi topilmadi. Kodni tekshirib qayta kiriting.' });
    }
    if (matched.status === 'blocked') {
      return res.status(403).json({ error: 'Bu akkaunt vaqtincha bloklangan. Administrator bilan bog‘laning.' });
    }
    clearCodeFailures(ip);
    const sessionUser = buildTelegramSessionPayload(
      {
        telegramId: matched.telegramId,
        displayName: matched.fullName,
        username: matched.username || '',
      },
      state,
    );
    return res.json({ ok: true, user: sessionUser });
  });
}
