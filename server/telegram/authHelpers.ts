import crypto from 'crypto';
import type { Express, Request, Response } from 'express';
import {
  createRateLimiter,
  flushPersistAdminState,
  loadAdminState,
  sanitizeString,
  syncExpiredSubscribers,
  type AdminOperationalState,
} from '../shared.js';

export interface VerifiedTelegramUser {
  telegramId: string;
  displayName: string;
  username: string;
  photoUrl?: string;
}

export const TELEGRAM_LOGIN_TTL_MS = 10 * 60 * 1000;
const MAX_PENDING_TG_LOGINS = 200;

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

export function buildTelegramSessionPayload(user: VerifiedTelegramUser, state: AdminOperationalState) {
  syncExpiredSubscribers(state);
  const sub = state.subscribers[user.telegramId];
  const now = Date.now();
  const isPro = Boolean(sub && sub.status === 'active' && (sub.expiresAt === null || sub.expiresAt > now));
  return {
    telegramId: user.telegramId,
    displayName: user.displayName,
    username: user.username || sub?.username || '',
    photoUrl: user.photoUrl,
    isPro,
    proExpiresAt: isPro && sub ? sub.expiresAt : null,
    plan: isPro ? ('pro' as const) : ('start' as const),
    accessCode: sub?.accessCode || undefined,
    verified: true,
    signedInAt: now,
  };
}

export function sanitizeBotHandle(raw: string, fallback = 'PM_Test_uz_bot'): string {
  const cleaned = raw.trim().replace(/^@+/, '').replace(/[^A-Za-z0-9_]/g, '');
  if (!cleaned || cleaned === 'PM_Mentis_obuna_bot') return fallback;
  return cleaned.length >= 4 ? cleaned : fallback;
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
    createRateLimiter(10, 60_000, 'Juda ko‘p kod urinishi. 1 daqiqadan keyin qayta urinib ko‘ring.'),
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

  // Quick login via PM-XXXXXX subscription access code (no password/phone needed)
  app.post('/api/auth/telegram-code', (req: Request, res: Response) => {
    const rawCode = sanitizeString(req.body?.code, 20).toUpperCase().replace(/\s+/g, '');
    if (!/^PM-[A-Z0-9]{4,8}$/.test(rawCode)) {
      return res.status(400).json({ error: 'Kirish kodi PM-XXXXXX formatida bo‘lishi kerak.' });
    }
    const state = loadAdminState();
    syncExpiredSubscribers(state);
    const matched = Object.values(state.subscribers).find(
      (s) => s.accessCode && s.accessCode.toUpperCase() === rawCode,
    );
    if (!matched) {
      return res.status(404).json({ error: 'Bunday kirish kodi topilmadi. Kodni tekshirib qayta kiriting.' });
    }
    if (matched.status === 'blocked') {
      return res.status(403).json({ error: 'Bu akkaunt vaqtincha bloklangan. Administrator bilan bog‘laning.' });
    }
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
