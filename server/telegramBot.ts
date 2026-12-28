import crypto from 'crypto';
import type { Express, Request, Response } from 'express';
import {
  callTelegramApi,
  createRateLimiter,
  flushPersistAdminState,
  generateAccessCode,
  getAdminIdList,
  getPaymentCardHolder,
  getPaymentCardNumber,
  isValidSafeId,
  loadAdminState,
  normalizeTelegramTarget,
  PLAN_PRICES,
  resolvePublicOrigin,
  sanitizeString,
  schedulePersistAdminState,
  syncExpiredSubscribers,
  type AdminOperationalState,
  type PendingApprovalRecord,
  type SubPlan,
  type TelegramDraftRecord,
} from './shared.ts';
import { extractBearerToken, verifyFirebaseIdToken } from './firebaseToken.ts';

interface VerifiedTelegramUser {
  telegramId: string;
  displayName: string;
  username: string;
  photoUrl?: string;
}

interface PendingTelegramLogin {
  status: 'pending' | 'approved';
  createdAt: number;
  expiresAt: number;
  user?: VerifiedTelegramUser;
}

const TELEGRAM_LOGIN_TTL_MS = 10 * 60 * 1000;
const MAX_PENDING_TG_LOGINS = 200;

const INACTIVE_THRESHOLD_MS = 48 * 60 * 60 * 1000;
const REMINDER_COOLDOWN_MS = 24 * 60 * 60 * 1000;
const lastInactiveReminderSentMap = new Map<string, number>();

function prunePendingTelegramLogins(state: AdminOperationalState): boolean {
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

function getConfiguredTelegramTokens(): string[] {
  return [
    (process.env.TELEGRAM_SUB_BOT_TOKEN || '').trim(),
    (process.env.TELEGRAM_BOT_TOKEN || '').trim(),
  ].filter((t, i, arr) => t.length > 0 && arr.indexOf(t) === i);
}

function verifyTelegramWebAppInitData(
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

function buildTelegramSessionPayload(user: VerifiedTelegramUser, state: AdminOperationalState) {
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

function sanitizeBotHandle(raw: string, fallback = 'PM_Test_uz_bot'): string {
  const cleaned = raw.trim().replace(/^@+/, '').replace(/[^A-Za-z0-9_]/g, '');
  if (!cleaned || cleaned === 'PM_Mentis_obuna_bot') return fallback;
  return cleaned.length >= 4 ? cleaned : fallback;
}

function approvePendingTelegramLogin(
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

const SHORT_CALLBACK_KEYS = new Map<string, string>();
type PaidPlanId = '30d' | '90d' | '180d' | '365d';
type PaidPlanDays = 30 | 90 | 180 | 365;

const PLAN_DAYS_PAID: Record<PaidPlanId, PaidPlanDays> = {
  '30d': 30,
  '90d': 90,
  '180d': 180,
  '365d': 365,
};
const PLAN_LABELS_UZ: Record<PaidPlanId, string> = {
  '30d': '1 oylik obuna (30 kun)',
  '90d': '3 oylik obuna (20% chegirma) (90 kun)',
  '180d': 'Imtihongacha to‘liq paket (6 oy) (180 kun)',
  '365d': 'Yillik — eng foydali (365 kun)',
};

const SUB_TARIFF_BUTTONS: Array<Array<{ text: string; callback_data: string }>> = [
  [{ text: '1 oylik obuna — 49 000 so‘m', callback_data: 'plan:30d' }],
  [{ text: '3 oylik obuna (20% chegirma) — 119 000 so‘m', callback_data: 'plan:90d' }],
  [{ text: 'Imtihongacha to‘liq paket (6 oy) — 199 000 so‘m', callback_data: 'plan:180d' }],
];

function getSubPlanLabel(plan: SubPlan): string {
  if (plan === '30d' || plan === '90d' || plan === '180d' || plan === '365d') {
    return PLAN_LABELS_UZ[plan];
  }
  if (plan === '1d') return '1 kunlik obuna (1 kun)';
  return 'Obuna';
}

function buildPaymentDetailsText(
  plan: SubPlan,
  state: AdminOperationalState,
): string {
  const planLabel = getSubPlanLabel(plan);
  const cardNumber = getPaymentCardNumber(state);
  const cardHolder = getPaymentCardHolder(state);
  const cardLines = cardNumber
    ? [
        `💳 Karta raqami: ${cardNumber}`,
        ...(cardHolder
          ? [`👤 Karta egasi: ${cardHolder}`]
          : ['👤 Karta egasi: administrator orqali aniqlashtiring']),
      ]
    : [
        '💳 Karta raqami: hozircha sozlanmagan.',
        ...(cardHolder ? [`👤 Karta egasi: ${cardHolder}`] : []),
        'Iltimos, administrator bilan bog‘laning.',
      ];

  return [
    `💳 To‘lov ma’lumotlari`,
    '',
    `📦 Tanlangan tarif: ${planLabel}`,
    `💰 To‘lov summasi: ${formatAmountUzs(PLAN_PRICES[plan])}`,
    ...cardLines,
    '',
    'To‘lovni amalga oshirgach, chek rasmini (skrinshotini) shu yerga rasm sifatida yuboring.',
  ].join('\n');
}

function normalizePaidPlan(raw: string): PaidPlanId | null {
  const lower = raw.trim().toLowerCase();
  if (lower === '30d' || lower === '1m' || lower === 'monthly') return '30d';
  if (lower === '90d' || lower === '3m' || lower === 'quarterly') return '90d';
  if (lower === '180d' || lower === '6m' || lower === 'halfyear') return '180d';
  if (lower === '365d' || lower === '1y' || lower === 'yearly') return '365d';
  return null;
}

async function sendSubTariffMenu(botToken: string, chatId: string, text: string): Promise<void> {
  if (!botToken || !chatId) return;
  await callTelegramApi(botToken, 'sendMessage', {
    chat_id: chatId,
    text,
    reply_markup: { inline_keyboard: SUB_TARIFF_BUTTONS },
  }).catch(() => undefined);
}

function encodeCallbackUserKey(userId: string): string {
  if (userId.length <= 44 && /^[A-Za-z0-9_-]+$/.test(userId)) {
    return userId;
  }
  const shortKey = `k${crypto.createHash('sha256').update(userId).digest('hex').slice(0, 12)}`;
  SHORT_CALLBACK_KEYS.set(shortKey, userId);
  return shortKey;
}

function resolveCallbackUserKey(rawKey: string, state: AdminOperationalState): string {
  if (SHORT_CALLBACK_KEYS.has(rawKey)) {
    return SHORT_CALLBACK_KEYS.get(rawKey)!;
  }
  if (state.pendingApprovals[rawKey] || state.telegramLinks[rawKey]) {
    return rawKey;
  }
  // Fallback hash match after restart
  if (/^k[a-f0-9]{12}$/.test(rawKey)) {
    for (const uid of Object.keys(state.pendingApprovals)) {
      const candidate = `k${crypto.createHash('sha256').update(uid).digest('hex').slice(0, 12)}`;
      if (candidate === rawKey) return uid;
    }
  }
  return rawKey;
}

function formatAmountUzs(amount: number): string {
  return `${Math.round(amount).toString().replace(/\B(?=(\d{3})+(?!\d))/g, ' ')} so‘m`;
}

function formatDateUz(ts: number): string {
  try {
    return new Date(ts).toLocaleDateString('uz-UZ', {
      day: '2-digit',
      month: '2-digit',
      year: 'numeric',
    });
  } catch {
    return new Date(ts).toISOString().slice(0, 10);
  }
}

export async function handleSubStartDeepLink(
  rawStartText: string,
  from: { id?: number | string; first_name?: string; last_name?: string; username?: string },
  botToken: string,
  state: AdminOperationalState,
): Promise<boolean> {
  const match = rawStartText.match(
    /^\/start(?:@[A-Za-z0-9_]+)?\s+sub_([A-Za-z0-9_-]{1,128})_(30d|90d|180d|365d|1m|3m|6m|1y|monthly|quarterly|halfyear|yearly)\b/i,
  );
  if (!match || !from?.id) return false;
  const userId = match[1];
  const plan = normalizePaidPlan(match[2]);
  if (!plan) return false;

  const tgId = String(from.id).replace(/[^\d]/g, '');
  if (!/^\d{5,20}$/.test(tgId)) return false;

  const fullName =
    sanitizeString([from.first_name, from.last_name].filter(Boolean).join(' '), 80) ||
    `Foydalanuvchi ${tgId.slice(-4)}`;
  const username = sanitizeString(from.username || '', 40)
    .replace(/^@+/, '')
    .replace(/[^A-Za-z0-9_]/g, '');
  const now = Date.now();
  const days = PLAN_DAYS_PAID[plan];
  const amountUzs = PLAN_PRICES[plan];

  state.telegramLinks[userId] = {
    userId,
    telegramChatId: tgId,
    fullName,
    username,
    linkedAt: now,
  };

  const prevApproval = state.pendingApprovals[userId];
  state.pendingApprovals[userId] = {
    userId,
    telegramChatId: tgId,
    fullName,
    username,
    plan,
    days,
    amountUzs,
    status: 'pending',
    isPremium: Boolean(prevApproval?.isPremium && prevApproval.subscriptionEndDate && prevApproval.subscriptionEndDate > now),
    subscriptionEndDate: prevApproval?.subscriptionEndDate ?? null,
    receiptFileId: prevApproval?.receiptFileId,
    receiptNote: `${PLAN_LABELS_UZ[plan]} tanlandi, chek kutilmoqda`,
    approvedAt: prevApproval?.approvedAt ?? null,
    approvedBy: prevApproval?.approvedBy,
    createdAt: prevApproval?.createdAt || now,
    updatedAt: now,
  };

  const existingSub = state.subscribers[tgId];
  state.subscribers[tgId] = {
    telegramId: tgId,
    fullName,
    username,
    plan,
    status: existingSub?.status === 'active' ? 'active' : 'pending',
    amountUzs,
    createdAt: existingSub?.createdAt || now,
    updatedAt: now,
    expiresAt: existingSub?.expiresAt ?? null,
    accessCode: existingSub?.accessCode || '',
    deviceLabel: existingSub?.deviceLabel || '',
    receiptNote: `${PLAN_LABELS_UZ[plan]} tanlandi (Sayt ID: ${userId})`,
    receiptFileId: existingSub?.receiptFileId,
    source: 'telegram',
    siteUserId: userId,
    discountEligible: false,
  };
  schedulePersistAdminState();

  if (botToken) {
    await callTelegramApi(botToken, 'sendMessage', {
      chat_id: tgId,
      text: [
        `Assalomu alaykum, ${fullName}!`,
        '',
        'Sizning akkauntingiz botga muvaffaqiyatli bog‘landi.',
        `Tanlangan tarif: ${PLAN_LABELS_UZ[plan]}`,
        `To‘lov summasi: ${formatAmountUzs(amountUzs)}`,
        '',
        'Karta raqami va karta egasini ko‘rish uchun quyidagi «To‘lovga o‘tish» tugmasini bosing:',
      ].join('\n'),
      reply_markup: {
        inline_keyboard: [
          [{ text: '💳 To‘lovga o‘tish', callback_data: `pay:${plan}` }],
          [{ text: '⬅️ Boshqa tarif tanlash', callback_data: 'show_plans' }],
        ],
      },
    }).catch(() => undefined);
  }
  return true;
}

export async function activateApprovedSubscription(
  state: AdminOperationalState,
  userId: string,
  days: PaidPlanDays,
  approvedBy: string,
  botToken: string,
): Promise<PendingApprovalRecord | null> {
  const appr = state.pendingApprovals[userId];
  const link = state.telegramLinks[userId];
  const tgId = appr?.telegramChatId || link?.telegramChatId || '';
  if (!appr && !link) return null;

  const now = Date.now();
  const plan: PaidPlanId =
    days === 365 ? '365d' : days === 180 ? '180d' : days === 90 ? '90d' : '30d';
  const existingEnd =
    appr?.subscriptionEndDate && appr.subscriptionEndDate > now
      ? appr.subscriptionEndDate
      : now;
  const subscriptionEndDate = existingEnd + days * 24 * 60 * 60 * 1000;

  const updated: PendingApprovalRecord = {
    userId,
    telegramChatId: tgId,
    fullName: appr?.fullName || link?.fullName || `Foydalanuvchi ${userId.slice(-4)}`,
    username: appr?.username || link?.username || '',
    plan,
    days,
    amountUzs: PLAN_PRICES[plan],
    status: 'approved',
    isPremium: true,
    subscriptionEndDate,
    receiptFileId: appr?.receiptFileId,
    receiptNote: appr?.receiptNote || `${days} kunlik obuna tasdiqlandi`,
    approvedAt: now,
    approvedBy,
    createdAt: appr?.createdAt || now,
    updatedAt: now,
  };
  state.pendingApprovals[userId] = updated;

  if (tgId) {
    const existingSub = state.subscribers[tgId];
    state.subscribers[tgId] = {
      telegramId: tgId,
      fullName: updated.fullName,
      username: updated.username,
      plan,
      status: 'active',
      amountUzs: PLAN_PRICES[plan],
      createdAt: existingSub?.createdAt || now,
      updatedAt: now,
      expiresAt: subscriptionEndDate,
      accessCode: existingSub?.accessCode || generateAccessCode(),
      deviceLabel: existingSub?.deviceLabel || '',
      receiptNote: updated.receiptNote || 'Tasdiqlandi',
      receiptFileId: updated.receiptFileId || existingSub?.receiptFileId,
      source: 'telegram',
      contact: existingSub?.contact,
      siteUserId: userId,
      discountEligible: false,
    };
  }
  schedulePersistAdminState();

  if (botToken && /^\d{5,20}$/.test(tgId)) {
    await callTelegramApi(botToken, 'sendMessage', {
      chat_id: tgId,
      text: `Tabriklaymiz! Obunangiz muvaffaqiyatli faollashtirildi. Saytga kirib barcha testlardan foydalanishingiz mumkin!\n\nAmal qilish muddati: ${formatDateUz(subscriptionEndDate)} gacha.`,
    }).catch(() => undefined);
  }
  return updated;
}

export async function rejectPendingSubscription(
  state: AdminOperationalState,
  userId: string,
  rejectedBy: string,
  botToken: string,
): Promise<PendingApprovalRecord | null> {
  const appr = state.pendingApprovals[userId];
  const link = state.telegramLinks[userId];
  const tgId = appr?.telegramChatId || link?.telegramChatId || '';
  if (!appr && !link) return null;

  const now = Date.now();
  const updated: PendingApprovalRecord = {
    userId,
    telegramChatId: tgId,
    fullName: appr?.fullName || link?.fullName || `Foydalanuvchi ${userId.slice(-4)}`,
    username: appr?.username || link?.username || '',
    plan: appr?.plan || '30d',
    days: appr?.days || 30,
    amountUzs: appr?.amountUzs || PLAN_PRICES['30d'],
    status: 'rejected',
    isPremium: false,
    subscriptionEndDate: appr?.subscriptionEndDate ?? null,
    receiptFileId: appr?.receiptFileId,
    receiptNote: appr?.receiptNote,
    approvedAt: now,
    approvedBy: rejectedBy,
    createdAt: appr?.createdAt || now,
    updatedAt: now,
  };
  state.pendingApprovals[userId] = updated;
  if (tgId && state.subscribers[tgId]) {
    state.subscribers[tgId].status = 'expired';
    state.subscribers[tgId].updatedAt = now;
  }
  schedulePersistAdminState();

  if (botToken && /^\d{5,20}$/.test(tgId)) {
    await callTelegramApi(botToken, 'sendMessage', {
      chat_id: tgId,
      text: 'Kechirasiz, yuborilgan to‘lov chekini tasdiqlab bo‘lmadi. Iltimos, aniqroq skrinshot yuboring yoki administrator bilan bog‘laning.',
    }).catch(() => undefined);
  }
  return updated;
}

async function handleApprovalCallbackQuery(
  cb: {
    id: string;
    from?: { id?: number | string };
    data?: string;
    message?: { chat?: { id?: number | string }; message_id?: number };
  },
  botToken: string,
  state: AdminOperationalState,
): Promise<boolean> {
  const data = String(cb.data || '');
  if (data === 'noop') {
    if (botToken) {
      await callTelegramApi(botToken, 'answerCallbackQuery', {
        callback_query_id: cb.id,
      }).catch(() => undefined);
    }
    return true;
  }

  const approveMatch = data.match(/^approve_([A-Za-z0-9_-]{1,50})_(30|90|180|365)$/);
  const rejectMatch = data.match(/^reject_([A-Za-z0-9_-]{1,50})$/);
  if (!approveMatch && !rejectMatch) return false;

  const callerId = String(cb.from?.id ?? '').replace(/[^\d]/g, '');
  const adminIds = getAdminIdList(state);
  if (!callerId || !adminIds.includes(callerId)) {
    if (botToken) {
      await callTelegramApi(botToken, 'answerCallbackQuery', {
        callback_query_id: cb.id,
        text: 'Ruxsat berilmadi: bu amal faqat administrator uchun.',
        show_alert: true,
      }).catch(() => undefined);
    }
    return true;
  }

  const rawKey = approveMatch ? approveMatch[1] : rejectMatch![1];
  const userId = resolveCallbackUserKey(rawKey, state);

  if (approveMatch) {
    const days = Number(approveMatch[2]) as PaidPlanDays;
    const result = await activateApprovedSubscription(state, userId, days, callerId, botToken);
    if (botToken) {
      await callTelegramApi(botToken, 'answerCallbackQuery', {
        callback_query_id: cb.id,
        text: result
          ? `✅ Obuna ${days} kunga faollashtirildi!`
          : 'Foydalanuvchi topilmadi.',
      }).catch(() => undefined);

      if (result && cb.message?.chat?.id && cb.message?.message_id) {
        await callTelegramApi(botToken, 'editMessageReplyMarkup', {
          chat_id: cb.message.chat.id,
          message_id: cb.message.message_id,
          reply_markup: {
            inline_keyboard: [[{ text: '✅ Tasdiqlandi', callback_data: 'noop' }]],
          },
        }).catch(() => undefined);
      }
    }
    return true;
  }

  const result = await rejectPendingSubscription(state, userId, callerId, botToken);
  if (botToken) {
    await callTelegramApi(botToken, 'answerCallbackQuery', {
      callback_query_id: cb.id,
      text: result ? '❌ To‘lov cheki rad etildi.' : 'Foydalanuvchi topilmadi.',
    }).catch(() => undefined);

    if (result && cb.message?.chat?.id && cb.message?.message_id) {
      await callTelegramApi(botToken, 'editMessageReplyMarkup', {
        chat_id: cb.message.chat.id,
        message_id: cb.message.message_id,
        reply_markup: {
          inline_keyboard: [[{ text: '❌ Rad etildi', callback_data: 'noop' }]],
        },
      }).catch(() => undefined);
    }
  }
  return true;
}

async function handleReceiptPhotoMessage(
  msg: {
    from?: { id?: number | string; first_name?: string; last_name?: string; username?: string };
    photo?: Array<{ file_id?: string }>;
    caption?: string;
  },
  botToken: string,
  state: AdminOperationalState,
): Promise<boolean> {
  if (!msg.from?.id || !Array.isArray(msg.photo) || msg.photo.length === 0) return false;
  const tgId = String(msg.from.id).replace(/[^\d]/g, '');
  if (!/^\d{5,20}$/.test(tgId)) return false;

  const fullName =
    sanitizeString([msg.from.first_name, msg.from.last_name].filter(Boolean).join(' '), 80) ||
    `Foydalanuvchi ${tgId.slice(-4)}`;
  const username = sanitizeString(msg.from.username || '', 40)
    .replace(/^@+/, '')
    .replace(/[^A-Za-z0-9_]/g, '');
  const now = Date.now();
  const biggest = msg.photo[msg.photo.length - 1];
  const fileId = sanitizeString(biggest?.file_id, 180);
  const existing = state.subscribers[tgId];

  let linkedUserId = existing?.siteUserId || '';
  if (!linkedUserId) {
    const matchedLink = Object.values(state.telegramLinks).find((l) => l.telegramChatId === tgId);
    if (matchedLink) linkedUserId = matchedLink.userId;
  }

  const paidPlan: PaidPlanId =
    existing?.plan === '90d' || existing?.plan === '180d' || existing?.plan === '365d'
      ? existing.plan
      : '30d';
  const days = PLAN_DAYS_PAID[paidPlan];

  state.subscribers[tgId] = {
    telegramId: tgId,
    fullName,
    username,
    plan: existing?.plan || paidPlan,
    status: 'pending',
    amountUzs: existing?.amountUzs || PLAN_PRICES[paidPlan],
    createdAt: existing?.createdAt || now,
    updatedAt: now,
    expiresAt: existing?.expiresAt ?? null,
    accessCode: existing?.accessCode || '',
    deviceLabel: existing?.deviceLabel || '',
    receiptNote: sanitizeString(msg.caption, 200) || 'To‘lov cheki yuborildi (tekshiruv kutilmoqda)',
    receiptFileId: fileId,
    source: 'telegram',
    contact: existing?.contact,
    siteUserId: linkedUserId || undefined,
    discountEligible: false,
  };

  if (linkedUserId) {
    const prevAppr = state.pendingApprovals[linkedUserId];
    state.pendingApprovals[linkedUserId] = {
      userId: linkedUserId,
      telegramChatId: tgId,
      fullName,
      username,
      plan: prevAppr?.plan || paidPlan,
      days: prevAppr?.days || days,
      amountUzs: prevAppr?.amountUzs || PLAN_PRICES[paidPlan],
      status: 'pending',
      isPremium: Boolean(prevAppr?.isPremium && prevAppr.subscriptionEndDate && prevAppr.subscriptionEndDate > now),
      subscriptionEndDate: prevAppr?.subscriptionEndDate ?? null,
      receiptFileId: fileId,
      receiptNote: sanitizeString(msg.caption, 200) || 'Telegram orqali chek rasmi yuborildi',
      createdAt: prevAppr?.createdAt || now,
      updatedAt: now,
    };
  }
  schedulePersistAdminState();

  if (botToken) {
    await callTelegramApi(botToken, 'sendMessage', {
      chat_id: tgId,
      text: 'Chekingiz qabul qilindi! Administrator tekshirgandan so‘ng obunangiz avtomatik faollashtiriladi va sizga xabar yuboriladi.',
    }).catch(() => undefined);

    const adminIds = getAdminIdList(state);
    const activeApproval = linkedUserId ? state.pendingApprovals[linkedUserId] : undefined;
    const planLabel = PLAN_LABELS_UZ[activeApproval?.plan || paidPlan];
    const targetDays = activeApproval?.days || days;
    const captionLines = [
      '🧾 Yangi to‘lov cheki!',
      `👤 Foydalanuvchi: ${fullName}${username ? ` (@${username})` : ''}`,
      `🆔 Telegram ID: ${tgId}`,
      ...(linkedUserId ? [`🔗 Sayt User ID: ${linkedUserId}`] : []),
      `📦 Tarif: ${planLabel} — ${formatAmountUzs(activeApproval?.amountUzs || PLAN_PRICES[paidPlan])}`,
      ...(msg.caption ? [`💬 Izoh: ${sanitizeString(msg.caption, 180)}`] : []),
    ];

    const callbackKey = linkedUserId ? encodeCallbackUserKey(linkedUserId) : '';
    const replyMarkup = linkedUserId
      ? {
          inline_keyboard: [
            [
              { text: '✅ Tasdiqlash', callback_data: `approve_${callbackKey}_${targetDays}` },
              { text: '❌ Rad etish', callback_data: `reject_${callbackKey}` },
            ],
          ],
        }
      : undefined;

    for (const aid of adminIds) {
      if (fileId) {
        const photoRes = await callTelegramApi(botToken, 'sendPhoto', {
          chat_id: aid,
          photo: fileId,
          caption: captionLines.join('\n').slice(0, 1000),
          ...(replyMarkup ? { reply_markup: replyMarkup } : {}),
        }).catch(() => ({ ok: false }));
        if (photoRes.ok) continue;
      }
      await callTelegramApi(botToken, 'sendMessage', {
        chat_id: aid,
        text: captionLines.join('\n'),
        ...(replyMarkup ? { reply_markup: replyMarkup } : {}),
      }).catch(() => undefined);
    }
  }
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

export interface TelegramUpdateLike {
  callback_query?: {
    id?: string;
    from?: { id?: number | string; first_name?: string; last_name?: string; username?: string };
    data?: string;
    message?: { chat?: { id?: number | string }; message_id?: number };
  };
  message?: {
    from?: { id?: number | string; first_name?: string; last_name?: string; username?: string };
    chat?: { id?: number | string };
    text?: string;
    caption?: string;
    contact?: { phone_number?: string; user_id?: number | string };
    photo?: Array<{ file_id?: string }>;
  };
}

/**
 * Processes a single Telegram Update payload for the PM-Ustoz subscription bot.
 * Shared between the Express server (`/api/telegram-webhook` & `/api/telegram/sub-webhook`)
 * and the Vercel serverless function (`api/telegram-webhook.ts`).
 */
export async function handleTelegramSubWebhookUpdate(
  rawUpdate: unknown,
  opts?: { webAppUrl?: string; botToken?: string },
): Promise<void> {
  if (!rawUpdate || typeof rawUpdate !== 'object' || Array.isArray(rawUpdate)) return;
  const update = rawUpdate as TelegramUpdateLike;
  const subToken = (
    opts?.botToken ||
    process.env.TELEGRAM_SUB_BOT_TOKEN ||
    process.env.TELEGRAM_BOT_TOKEN ||
    ''
  ).trim();
  const webAppUrl = (opts?.webAppUrl || '').trim();
  const state = loadAdminState();

  try {
    const cb = update.callback_query;
    if (cb && cb.id && cb.from?.id && cb.data) {
      const approvalHandled = await handleApprovalCallbackQuery(
        {
          id: String(cb.id),
          from: cb.from,
          data: cb.data,
          message: cb.message,
        },
        subToken,
        state,
      );
      if (approvalHandled) return;

      const tgId = String(cb.from.id).replace(/[^\d]/g, '');
      if (!/^\d{5,20}$/.test(tgId)) return;
      const fullName =
        sanitizeString([cb.from.first_name, cb.from.last_name].filter(Boolean).join(' '), 80) ||
        `Foydalanuvchi ${tgId.slice(-4)}`;
      const username = sanitizeString(cb.from.username || '', 40)
        .replace(/^@+/, '')
        .replace(/[^A-Za-z0-9_]/g, '');

      if (cb.data === 'show_plans') {
        if (subToken) {
          await sendSubTariffMenu(subToken, tgId, 'Obuna tarifini tanlang:');
          await callTelegramApi(subToken, 'answerCallbackQuery', {
            callback_query_id: String(cb.id),
          }).catch(() => undefined);
        }
        return;
      }

      const planMatch = String(cb.data).match(/^plan:(1d|30d|90d|180d|365d)$/);
      if (planMatch) {
        const plan = planMatch[1] as SubPlan;
        const planLabel = getSubPlanLabel(plan);
        const now = Date.now();
        state.subscribers[tgId] = {
          telegramId: tgId,
          fullName,
          username,
          plan,
          status: state.subscribers[tgId]?.status === 'active' ? 'active' : 'pending',
          amountUzs: PLAN_PRICES[plan],
          createdAt: state.subscribers[tgId]?.createdAt || now,
          updatedAt: now,
          expiresAt: state.subscribers[tgId]?.expiresAt ?? null,
          accessCode: state.subscribers[tgId]?.accessCode || '',
          deviceLabel: state.subscribers[tgId]?.deviceLabel || '',
          receiptNote: `${planLabel} tanlandi, to‘lovga o‘tish kutilmoqda`,
          contact: state.subscribers[tgId]?.contact,
          siteUserId: state.subscribers[tgId]?.siteUserId,
          discountEligible: true,
        };
        schedulePersistAdminState();
        if (subToken) {
          await callTelegramApi(subToken, 'sendMessage', {
            chat_id: tgId,
            text: [
              `📦 Tanlangan tarif: ${planLabel}`,
              `💰 Narxi: ${formatAmountUzs(PLAN_PRICES[plan])}`,
              '',
              'To‘lov karta raqami va karta egasini ko‘rish uchun quyidagi tugmani bosing:',
            ].join('\n'),
            reply_markup: {
              inline_keyboard: [
                [{ text: '💳 To‘lovga o‘tish', callback_data: `pay:${plan}` }],
                [{ text: '⬅️ Boshqa tarif tanlash', callback_data: 'show_plans' }],
              ],
            },
          }).catch(() => undefined);
          await callTelegramApi(subToken, 'answerCallbackQuery', {
            callback_query_id: String(cb.id),
          }).catch(() => undefined);
        }
        return;
      }

      const payMatch = String(cb.data).match(/^pay:(1d|30d|90d|180d|365d)$/);
      if (payMatch) {
        const plan = payMatch[1] as SubPlan;
        const planLabel = getSubPlanLabel(plan);
        const now = Date.now();
        const existing = state.subscribers[tgId];
        state.subscribers[tgId] = {
          telegramId: tgId,
          fullName,
          username,
          plan,
          status: existing?.status === 'active' ? 'active' : 'pending',
          amountUzs: PLAN_PRICES[plan],
          createdAt: existing?.createdAt || now,
          updatedAt: now,
          expiresAt: existing?.expiresAt ?? null,
          accessCode: existing?.accessCode || '',
          deviceLabel: existing?.deviceLabel || '',
          receiptNote: `${planLabel} — karta ma’lumotlari yuborildi, chek kutilmoqda`,
          contact: existing?.contact,
          siteUserId: existing?.siteUserId,
          discountEligible: existing?.discountEligible ?? true,
        };
        schedulePersistAdminState();
        if (subToken) {
          await callTelegramApi(subToken, 'sendMessage', {
            chat_id: tgId,
            text: buildPaymentDetailsText(plan, state),
            reply_markup: {
              inline_keyboard: [
                [{ text: '🧾 Chek yuborish', callback_data: `receipt_info:${plan}` }],
                [{ text: '⬅️ Boshqa tarif tanlash', callback_data: 'show_plans' }],
              ],
            },
          }).catch(() => undefined);
          await callTelegramApi(subToken, 'answerCallbackQuery', {
            callback_query_id: String(cb.id),
          }).catch(() => undefined);
        }
        return;
      }

      const receiptInfoMatch = String(cb.data).match(/^receipt_info:(1d|30d|90d|180d|365d)$/);
      if (receiptInfoMatch) {
        if (subToken) {
          await callTelegramApi(subToken, 'sendMessage', {
            chat_id: tgId,
            text: 'To‘lov cheki skrinshotini (rasmini) shu chatga oddiy rasm sifatida yuboring. Administrator tekshirgach, obunangiz faollashtiriladi va sizga kirish kodi yuboriladi.',
          }).catch(() => undefined);
          await callTelegramApi(subToken, 'answerCallbackQuery', {
            callback_query_id: String(cb.id),
          }).catch(() => undefined);
        }
        return;
      }
      return;
    }

    const msg = update.message;
    if (!msg || !msg.from?.id) return;
    const tgId = String(msg.from.id).replace(/[^\d]/g, '');
    if (!/^\d{5,20}$/.test(tgId)) return;
    const fullName =
      sanitizeString([msg.from.first_name, msg.from.last_name].filter(Boolean).join(' '), 80) ||
      `Foydalanuvchi ${tgId.slice(-4)}`;
    const username = sanitizeString(msg.from.username || '', 40)
      .replace(/^@+/, '')
      .replace(/[^A-Za-z0-9_]/g, '');
    const now = Date.now();

    if (msg.contact && msg.contact.phone_number) {
      if (msg.contact.user_id && String(msg.contact.user_id) !== tgId) {
        if (subToken) {
          await callTelegramApi(subToken, 'sendMessage', {
            chat_id: tgId,
            text: 'Iltimos, quyidagi tugma orqali o‘zingizning kontaktingizni ulashing.',
            reply_markup: {
              keyboard: [[{ text: '📞 Kontakt ulashish', request_contact: true }]],
              resize_keyboard: true,
              one_time_keyboard: true,
            },
          }).catch(() => undefined);
        }
        return;
      }
      const phone = sanitizeString(String(msg.contact.phone_number).replace(/[^\d+\s-]/g, ''), 24);
      const existing = state.subscribers[tgId];
      state.subscribers[tgId] = {
        telegramId: tgId,
        fullName,
        username,
        plan: existing?.plan || '30d',
        status: existing?.status === 'active' ? 'active' : existing?.status || 'pending',
        amountUzs: existing?.amountUzs || PLAN_PRICES['30d'],
        createdAt: existing?.createdAt || now,
        updatedAt: now,
        expiresAt: existing?.expiresAt ?? null,
        accessCode: existing?.accessCode || '',
        deviceLabel: existing?.deviceLabel || '',
        receiptNote: existing?.receiptNote || 'Kontakt ulashildi',
        receiptFileId: existing?.receiptFileId,
        receiptImageDataUrl: existing?.receiptImageDataUrl,
        source: existing?.source || 'telegram',
        contact: phone,
        siteUserId: existing?.siteUserId,
        discountEligible: existing?.discountEligible ?? true,
      };
      schedulePersistAdminState();

      if (subToken) {
        await callTelegramApi(subToken, 'sendMessage', {
          chat_id: tgId,
          text: `Rahmat, ${fullName}! Kontaktingiz qabul qilindi.`,
          reply_markup: { remove_keyboard: true },
        }).catch(() => undefined);
        await sendSubTariffMenu(subToken, tgId, 'Quyidagi obuna tariflaridan birini tanlang:');
      }
      return;
    }

    const rawStartText = typeof msg.text === 'string' ? msg.text.trim() : '';
    if (rawStartText.startsWith('/start')) {
      const subHandled = await handleSubStartDeepLink(rawStartText, msg.from, subToken, state);
      if (subHandled) return;
      const loginApproved = approvePendingTelegramLogin(rawStartText, msg.from);

      if (!state.subscribers[tgId]) {
        state.subscribers[tgId] = {
          telegramId: tgId,
          fullName,
          username,
          plan: '30d',
          status: 'pending',
          amountUzs: PLAN_PRICES['30d'],
          createdAt: now,
          updatedAt: now,
          expiresAt: null,
          accessCode: '',
          deviceLabel: '',
          receiptNote: 'Botga start bosildi',
          discountEligible: true,
        };
        schedulePersistAdminState();
      }
      if (subToken) {
        if (loginApproved && webAppUrl) {
          await callTelegramApi(subToken, 'sendMessage', {
            chat_id: tgId,
            text: `Assalomu alaykum, ${fullName}!\nSaytga kirishingiz tasdiqlandi — endi brauzerga qaytishingiz yoki quyidagi tugma orqali PM-Ustoz ilovasini shu yerning o‘zida ochishingiz mumkin!`,
            reply_markup: {
              inline_keyboard: [[{ text: 'PM-Ustoz saytini ochish', web_app: { url: webAppUrl } }]],
            },
          }).catch(() => undefined);
        }

        if (state.subscribers[tgId]?.contact) {
          await sendSubTariffMenu(
            subToken,
            tgId,
            loginApproved
              ? 'Obuna tariflaridan birini tanlang:'
              : `Assalomu alaykum, ${fullName}!\nQuyidagi obuna tariflaridan birini tanlang:`,
          );
        } else {
          await callTelegramApi(subToken, 'sendMessage', {
            chat_id: tgId,
            text: `Assalomu alaykum, ${fullName}!\nPM-Ustoz obuna tariflarini ko‘rish uchun avval kontaktingizni ulashing:`,
            reply_markup: {
              keyboard: [[{ text: '📞 Kontakt ulashish', request_contact: true }]],
              resize_keyboard: true,
              one_time_keyboard: true,
            },
          }).catch(() => undefined);
        }
      }
      return;
    }

    if (Array.isArray(msg.photo) && msg.photo.length > 0) {
      await handleReceiptPhotoMessage(msg, subToken, state);
    }
  } finally {
    // Flush synchronously so serverless functions (Vercel) persist changes before freezing
    flushPersistAdminState();
  }
}

function parseActivityTimestampMs(lastActiveDate: unknown, lastSessionDate: unknown): number {
  const parseOne = (val: unknown): number => {
    if (typeof val !== 'string') return 0;
    const trimmed = val.trim();
    if (!trimmed) return 0;
    if (/^\d{4}-\d{2}-\d{2}$/.test(trimmed)) {
      const parsed = Date.parse(`${trimmed}T23:59:59Z`);
      return Number.isFinite(parsed) ? parsed : 0;
    }
    const parsed = Date.parse(trimmed);
    return Number.isFinite(parsed) ? parsed : 0;
  };
  const activeMs = parseOne(lastActiveDate);
  if (activeMs > 0) return activeMs;
  return parseOne(lastSessionDate);
}

export function registerTelegramBotRoutes(app: Express): void {
  // Rate limiters (specific paths first)
  app.use(
    '/api/admin/telegram-remind',
    createRateLimiter(
      10,
      60_000,
      'Telegram xabarlari limiti tugadi. 1 daqiqadan keyin qayta urinib ko‘ring.',
    ),
  );
  app.use(
    '/api/admin/telegram/remind-inactive',
    createRateLimiter(
      6,
      60_000,
      'Faol bo‘lmagan o‘quvchilarga eslatma limiti tugadi. 1 daqiqadan keyin qayta urinib ko‘ring.',
    ),
  );
  app.use(
    '/api/admin/telegram',
    createRateLimiter(30, 60_000, 'Telegram so‘rovlari limiti tugadi. 1 daqiqadan keyin qayta urinib ko‘ring.'),
  );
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
  app.use(
    '/api/subscriptions/status',
    createRateLimiter(45, 60_000, 'Juda ko‘p holat tekshiruvi. Birozdan keyin qayta urinib ko‘ring.'),
  );

  // Verified subscription status check for signed-in users (no IAM needed)
  app.get('/api/subscriptions/status/:userId', async (req: Request, res: Response) => {
    const userId = sanitizeString(req.params.userId, 128);
    if (!/^[A-Za-z0-9_-]{1,128}$/.test(userId)) {
      return res.status(400).json({ ok: false, error: 'userId noto‘g‘ri.' });
    }

    if (userId.startsWith('tg_')) {
      const tgId = userId.slice(3);
      if (!/^\d{5,20}$/.test(tgId)) {
        return res.status(400).json({ ok: false, error: 'Telegram ID noto‘g‘ri.' });
      }
      const state = loadAdminState();
      syncExpiredSubscribers(state);
      const sub = state.subscribers[tgId];
      const now = Date.now();
      const isPremium = Boolean(sub && sub.status === 'active' && (sub.expiresAt === null || sub.expiresAt > now));
      return res.json({
        ok: true,
        found: Boolean(sub),
        status: sub?.status || 'none',
        isPremium,
        plan: isPremium ? 'pro' : 'start',
        subscriptionEndDate: isPremium && sub ? sub.expiresAt : null,
        telegramChatId: tgId,
      });
    }

    const bearer = extractBearerToken(req.headers.authorization);
    const verified = await verifyFirebaseIdToken(bearer);
    if (!verified || verified.uid !== userId) {
      return res.status(401).json({ ok: false, error: 'Ruxsat berilmadi. Qaytadan tizimga kiring.' });
    }

    const state = loadAdminState();
    syncExpiredSubscribers(state);
    const appr = state.pendingApprovals[userId];
    const link = state.telegramLinks[userId];
    const now = Date.now();

    if (appr) {
      const isPremium = Boolean(
        appr.status === 'approved' &&
          appr.isPremium &&
          (appr.subscriptionEndDate === null || appr.subscriptionEndDate > now),
      );
      return res.json({
        ok: true,
        found: true,
        status: appr.status,
        isPremium,
        plan: isPremium ? 'pro' : 'start',
        days: appr.days,
        subscriptionEndDate: isPremium ? appr.subscriptionEndDate : null,
        telegramChatId: appr.telegramChatId || link?.telegramChatId || '',
        approvedAt: appr.approvedAt ?? null,
      });
    }

    if (link && state.subscribers[link.telegramChatId]) {
      const sub = state.subscribers[link.telegramChatId];
      const isPremium = Boolean(sub.status === 'active' && (sub.expiresAt === null || sub.expiresAt > now));
      return res.json({
        ok: true,
        found: true,
        status: sub.status === 'active' ? 'approved' : sub.status,
        isPremium,
        plan: isPremium ? 'pro' : 'start',
        subscriptionEndDate: isPremium ? sub.expiresAt : null,
        telegramChatId: link.telegramChatId,
      });
    }

    return res.json({
      ok: true,
      found: false,
      status: 'none',
      isPremium: false,
      plan: 'start',
      subscriptionEndDate: null,
      telegramChatId: link?.telegramChatId || '',
    });
  });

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

  // Admin Telegram reminder broadcast via @PM_Mentis_bot
  app.post('/api/admin/telegram-remind', async (req: Request, res: Response) => {
    try {
      const botToken = (process.env.TELEGRAM_BOT_TOKEN || '').trim();
      if (!botToken) {
        return res.status(503).json({
          error:
            'TELEGRAM_BOT_TOKEN server muhitida sozlanmagan. @PM_Mentis_bot orqali avtomatik xabar yuborish uchun tokenni Environment/Secrets bo‘limiga qo‘shing.',
        });
      }

      const rawMessage = sanitizeString(req.body?.message, 1000);
      if (rawMessage.length < 10) {
        return res.status(400).json({ error: 'Xabar matni kamida 10 ta belgidan iborat bo‘lishi kerak.' });
      }

      const rawRecipients = Array.isArray(req.body?.recipients) ? req.body.recipients.slice(0, 200) : [];
      const recipients = rawRecipients
        .map((r: { chatId?: unknown; name?: unknown }) => ({
          chatId: typeof r?.chatId === 'string' || typeof r?.chatId === 'number' ? String(r.chatId).trim() : '',
          name: sanitizeString(typeof r?.name === 'string' ? r.name : '', 80),
        }))
        .filter((r: { chatId: string }) => /^-?\d{5,20}$/.test(r.chatId));

      if (recipients.length === 0) {
        return res.status(400).json({
          error: 'Telegram ulangan (telegramChatId mavjud) bepul foydalanuvchilar topilmadi.',
        });
      }

      let sent = 0;
      let failed = 0;
      const errors: string[] = [];
      const endpoint = `https://api.telegram.org/bot${botToken}/sendMessage`;

      for (const r of recipients) {
        try {
          const personalized = r.name
            ? rawMessage.replace(/\{ism\}/gi, r.name)
            : rawMessage.replace(/\{ism\}/gi, 'Hurmatli ota-ona');
          const tgRes = await fetch(endpoint, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              chat_id: r.chatId,
              text: personalized,
              disable_web_page_preview: true,
            }),
            signal: AbortSignal.timeout(8000),
          });
          if (tgRes.ok) {
            sent += 1;
          } else {
            failed += 1;
            const errBody = await tgRes.text().catch(() => '');
            if (errors.length < 5) {
              errors.push(`${r.name || r.chatId}: HTTP ${tgRes.status}${errBody ? ` (${errBody.slice(0, 80)})` : ''}`);
            }
          }
        } catch (sendErr) {
          failed += 1;
          if (errors.length < 5) {
            errors.push(`${r.name || r.chatId}: ${sendErr instanceof Error ? sendErr.message : 'tarmoq xatosi'}`);
          }
        }
      }

      return res.json({
        sent,
        failed,
        total: recipients.length,
        errors,
      });
    } catch (err) {
      console.error('/api/admin/telegram-remind error:', err);
      return res.status(500).json({ error: 'Eslatma yuborishda server xatoligi yuz berdi.' });
    }
  });

  // Telegram non-secret configuration
  app.post('/api/admin/telegram/config', (req: Request, res: Response) => {
    const state = loadAdminState();
    const b = req.body || {};
    if (typeof b.botUsername === 'string') {
      state.botConfig.botUsername = sanitizeString(b.botUsername, 50);
    }
    if (typeof b.subBotUsername === 'string') {
      state.botConfig.subBotUsername = sanitizeString(b.subBotUsername, 50);
    }
    if (typeof b.channelUsername === 'string') {
      state.botConfig.channelUsername = sanitizeString(b.channelUsername, 64);
    }
    if (typeof b.channelId === 'string') {
      state.botConfig.channelId = sanitizeString(b.channelId, 64);
    }
    if (typeof b.cardNumber === 'string') {
      state.botConfig.cardNumber = sanitizeString(b.cardNumber.replace(/[^\d\s]/g, ''), 24);
    }
    if (typeof b.cardHolder === 'string') {
      state.botConfig.cardHolder = sanitizeString(b.cardHolder, 80);
    }
    if (typeof b.adminTelegramIds === 'string') {
      state.botConfig.adminTelegramIds = sanitizeString(b.adminTelegramIds.replace(/[^\d,\s]/g, ''), 200);
    }
    if (typeof b.systemClosed === 'boolean') {
      state.botConfig.systemClosed = b.systemClosed;
    }
    if (typeof b.autoCloseDate === 'string') {
      state.botConfig.autoCloseDate = sanitizeString(b.autoCloseDate, 20);
    }
    if (typeof b.discountCode === 'string') {
      state.botConfig.discountCode =
        sanitizeString(b.discountCode.toUpperCase().replace(/[^A-Z0-9_-]/g, ''), 24) || 'PMUSTOZ20';
    }
    if (typeof b.discountPercent === 'number') {
      state.botConfig.discountPercent = Math.max(5, Math.min(70, Math.floor(b.discountPercent)));
    }
    if (typeof b.dailyQuizTime === 'string' && /^\d{2}:\d{2}$/.test(b.dailyQuizTime.trim())) {
      state.botConfig.dailyQuizTime = b.dailyQuizTime.trim();
    }
    schedulePersistAdminState();
    return res.json({ ok: true, config: state.botConfig });
  });

  // Send Telegram Quiz poll to channel / chat
  app.post('/api/admin/telegram/send-quiz', async (req: Request, res: Response) => {
    try {
      const botToken = (process.env.TELEGRAM_BOT_TOKEN || '').trim();
      if (!botToken) {
        return res.status(503).json({
          error: 'TELEGRAM_BOT_TOKEN server muhitida sozlanmagan. Tokenni Environment/Secrets bo‘limiga qo‘shing.',
        });
      }
      const state = loadAdminState();
      const target = normalizeTelegramTarget(
        sanitizeString(req.body?.chatId, 64) || state.botConfig.channelId || state.botConfig.channelUsername,
      );
      if (!target) {
        return res.status(400).json({ error: 'Kanal @username yoki chat ID noto‘g‘ri.' });
      }
      const question = sanitizeString(req.body?.question, 290);
      const options = Array.isArray(req.body?.options)
        ? req.body.options.slice(0, 4).map((o: unknown) => sanitizeString(String(o || ''), 95) || '—')
        : [];
      const correctOptionId = Math.max(0, Math.min(3, Math.floor(Number(req.body?.correctIndex) || 0)));
      const explanation = sanitizeString(req.body?.explanation, 195);

      if (!question || options.length < 2) {
        return res.status(400).json({ error: 'Savol matni va kamida 2 ta variant kerak.' });
      }

      const result = await callTelegramApi(botToken, 'sendPoll', {
        chat_id: target,
        question,
        options,
        type: 'quiz',
        correct_option_id: correctOptionId,
        explanation: explanation || undefined,
        is_anonymous: true,
      });

      if (!result.ok) {
        return res.status(502).json({
          error: `Telegram xatolik qaytardi: ${result.description || `HTTP ${result.status}`}`,
        });
      }

      state.marketingStats.todayQuestionId = sanitizeString(req.body?.questionId, 64);
      state.marketingStats.lastMarketingSentAt = Date.now();
      schedulePersistAdminState();

      return res.json({ ok: true, target });
    } catch (err) {
      console.error('/api/admin/telegram/send-quiz error:', err);
      return res.status(500).json({ error: 'Telegram quiz yuborishda xatolik yuz berdi.' });
    }
  });

  // Send Telegram announcement / PNG solution card post
  app.post('/api/admin/telegram/send-post', async (req: Request, res: Response) => {
    try {
      const botToken = (process.env.TELEGRAM_BOT_TOKEN || '').trim();
      if (!botToken) {
        return res.status(503).json({
          error: 'TELEGRAM_BOT_TOKEN server muhitida sozlanmagan. Tokenni Environment/Secrets bo‘limiga qo‘shing.',
        });
      }
      const state = loadAdminState();
      const target = normalizeTelegramTarget(
        sanitizeString(req.body?.chatId, 64) || state.botConfig.channelId || state.botConfig.channelUsername,
      );
      if (!target) {
        return res.status(400).json({ error: 'Kanal @username yoki chat ID noto‘g‘ri.' });
      }
      const text = sanitizeString(req.body?.text, 3500);
      const imageDataUrl = typeof req.body?.imageDataUrl === 'string' ? req.body.imageDataUrl.trim() : '';

      if (!text && !imageDataUrl) {
        return res.status(400).json({ error: 'Xabar matni yoki rasm yuborilmadi.' });
      }

      if (imageDataUrl && /^data:image\/(png|jpeg|webp);base64,[A-Za-z0-9+/=]+$/.test(imageDataUrl)) {
        const commaIdx = imageDataUrl.indexOf(',');
        const header = imageDataUrl.slice(0, commaIdx);
        const mime = header.includes('jpeg') ? 'image/jpeg' : header.includes('webp') ? 'image/webp' : 'image/png';
        const ext = mime === 'image/jpeg' ? 'jpg' : mime === 'image/webp' ? 'webp' : 'png';
        const buffer = Buffer.from(imageDataUrl.slice(commaIdx + 1), 'base64');
        const form = new FormData();
        form.append('chat_id', target);
        form.append('caption', text.slice(0, 1000));
        form.append('photo', new Blob([buffer], { type: mime }), `pm-ustoz-yechim.${ext}`);

        const tgRes = await fetch(`https://api.telegram.org/bot${botToken}/sendPhoto`, {
          method: 'POST',
          body: form,
          signal: AbortSignal.timeout(12000),
        });
        const body = (await tgRes.json().catch(() => ({}))) as { ok?: boolean; description?: string };
        if (!tgRes.ok || !body.ok) {
          return res.status(502).json({
            error: `Telegram rasm yubormadi: ${body.description || `HTTP ${tgRes.status}`}`,
          });
        }
        return res.json({ ok: true, target });
      }

      const result = await callTelegramApi(botToken, 'sendMessage', {
        chat_id: target,
        text,
        disable_web_page_preview: true,
      });
      if (!result.ok) {
        return res.status(502).json({
          error: `Telegram xatolik qaytardi: ${result.description || `HTTP ${result.status}`}`,
        });
      }
      return res.json({ ok: true, target });
    } catch (err) {
      console.error('/api/admin/telegram/send-post error:', err);
      return res.status(500).json({ error: 'Telegram post yuborishda xatolik yuz berdi.' });
    }
  });

  // Telegram marketing broadcast (daily quiz / discount promo)
  app.post('/api/admin/telegram/marketing-send', async (req: Request, res: Response) => {
    try {
      const botToken = (process.env.TELEGRAM_SUB_BOT_TOKEN || process.env.TELEGRAM_BOT_TOKEN || '').trim();
      if (!botToken) {
        return res.status(503).json({
          error: 'Telegram bot token server muhitida sozlanmagan.',
        });
      }
      const mode = req.body?.mode === 'discount' ? 'discount' : 'daily_quiz';
      const customText = sanitizeString(req.body?.message, 1200);
      const state = loadAdminState();
      syncExpiredSubscribers(state);
      const now = Date.now();
      const threeDaysMs = 3 * 24 * 60 * 60 * 1000;

      const recipients = Object.values(state.subscribers).filter((sub) => {
        if (sub.status === 'blocked') return false;
        if (mode === 'discount') {
          return sub.status !== 'active' && now - sub.createdAt >= threeDaysMs;
        }
        return sub.status !== 'active';
      });

      const defaultMsg =
        mode === 'discount'
          ? `Siz uchun maxsus ${state.botConfig.discountPercent}% chegirma! Promo kod: ${state.botConfig.discountCode}\nObunani ${state.botConfig.subBotUsername} orqali rasmiylashtiring.`
          : `PM-Ustoz: Bugungi bepul mashq savoli tayyor! Tayyorgarlikni hozir boshlang: ${state.botConfig.channelUsername}`;
      const text = customText || defaultMsg;

      let sent = 0;
      let failed = 0;
      for (const sub of recipients.slice(0, 150)) {
        const result = await callTelegramApi(botToken, 'sendMessage', {
          chat_id: sub.telegramId,
          text,
          disable_web_page_preview: true,
        }).catch(() => ({ ok: false }));
        if (result.ok) sent += 1;
        else failed += 1;
      }

      if (mode === 'discount') state.marketingStats.discountOffersSent += sent;
      else state.marketingStats.dailyQuizzesSent += sent;
      state.marketingStats.lastMarketingSentAt = Date.now();
      schedulePersistAdminState();

      return res.json({ ok: true, sent, failed, totalTargets: recipients.length });
    } catch (err) {
      console.error('/api/admin/telegram/marketing-send error:', err);
      return res.status(500).json({ error: 'Marketing xabarini yuborishda xatolik.' });
    }
  });

  // Automated 48-hour inactive student Telegram reminder
  app.post('/api/admin/telegram/remind-inactive', async (req: Request, res: Response) => {
    try {
      const now = Date.now();
      const dryRun = Boolean(req.body?.dryRun);
      const includeSubscribers = req.body?.includeSubscribers !== false;
      const state = loadAdminState();
      syncExpiredSubscribers(state);

      const seenChatIds = new Set<string>();
      const eligible: Array<{ chatId: string; name: string; lastActiveMs: number }> = [];
      let skippedActive = 0;
      let skippedCooldown = 0;

      const tryAddCandidate = (rawChatId: unknown, rawName: unknown, lastActiveMs: number, createdMs = 0) => {
        const chatId =
          typeof rawChatId === 'string' || typeof rawChatId === 'number'
            ? String(rawChatId).trim()
            : '';
        if (!/^-?\d{5,20}$/.test(chatId) || seenChatIds.has(chatId)) return;
        seenChatIds.add(chatId);

        const refMs = lastActiveMs > 0 ? lastActiveMs : createdMs;
        if (refMs > 0 && now - refMs < INACTIVE_THRESHOLD_MS) {
          skippedActive += 1;
          return;
        }

        const lastRemindedAt = lastInactiveReminderSentMap.get(chatId) || 0;
        if (lastRemindedAt > 0 && now - lastRemindedAt < REMINDER_COOLDOWN_MS) {
          skippedCooldown += 1;
          return;
        }

        const cleanName = sanitizeString(typeof rawName === 'string' ? rawName : '', 60);
        eligible.push({
          chatId,
          name: cleanName || "o'quvchi",
          lastActiveMs: refMs,
        });
      };

      const rawRecipients = Array.isArray(req.body?.recipients) ? req.body.recipients.slice(0, 200) : [];
      for (const r of rawRecipients) {
        if (!r || typeof r !== 'object') continue;
        const rec = r as {
          chatId?: unknown;
          name?: unknown;
          lastActiveDate?: unknown;
          lastSessionDate?: unknown;
          createdAtMs?: unknown;
        };
        const lastActiveMs = parseActivityTimestampMs(rec.lastActiveDate, rec.lastSessionDate);
        const createdMs =
          typeof rec.createdAtMs === 'number' && Number.isFinite(rec.createdAtMs) && rec.createdAtMs > 0
            ? rec.createdAtMs
            : 0;
        tryAddCandidate(rec.chatId, rec.name, lastActiveMs, createdMs);
      }

      if (includeSubscribers) {
        for (const sub of Object.values(state.subscribers)) {
          if (sub.status === 'blocked') continue;
          const refMs = Math.max(sub.updatedAt || 0, sub.createdAt || 0);
          tryAddCandidate(sub.telegramId, sub.fullName, refMs, sub.createdAt || 0);
        }
      }

      if (dryRun) {
        return res.json({
          ok: true,
          dryRun: true,
          totalEligible: eligible.length,
          skippedActive,
          skippedCooldown,
          preview: eligible.slice(0, 8).map((e) => ({
            name: e.name,
            lastActiveMs: e.lastActiveMs,
          })),
          checkedAt: now,
        });
      }

      const botToken = (process.env.TELEGRAM_BOT_TOKEN || '').trim();
      if (!botToken) {
        return res.status(503).json({
          error:
            'TELEGRAM_BOT_TOKEN server muhitida sozlanmagan. Eslatma yuborish uchun tokenni Environment/Secrets bo‘limiga qo‘shing.',
          totalEligible: eligible.length,
        });
      }

      if (eligible.length === 0) {
        return res.json({
          ok: true,
          sent: 0,
          failed: 0,
          totalEligible: 0,
          skippedActive,
          skippedCooldown,
          errors: [],
          checkedAt: now,
        });
      }

      const resolvedOrigin = resolvePublicOrigin(req);
      const siteUrl = resolvedOrigin || 'https://pm-test.uz';
      let sent = 0;
      let failed = 0;
      const errors: string[] = [];

      for (const recipient of eligible.slice(0, 150)) {
        const text = `Salom, ${recipient.name}! Bugungi 5 ta qiziqarli mantiq va matematika masalasi seni kutmoqda. Bilimingni mustahkamlash uchun hoziroq boshla!`;
        const isPrivateChat = !recipient.chatId.startsWith('-');
        const button = isPrivateChat
          ? { text: '🚀 Mashqni boshlash', web_app: { url: siteUrl } }
          : { text: '🚀 Mashqni boshlash', url: siteUrl };

        const result = await callTelegramApi(botToken, 'sendMessage', {
          chat_id: recipient.chatId,
          text,
          disable_web_page_preview: true,
          reply_markup: {
            inline_keyboard: [[button]],
          },
        }).catch(() => ({ ok: false, status: 0, description: 'Tarmoq xatosi' }));

        if (result.ok) {
          sent += 1;
          lastInactiveReminderSentMap.set(recipient.chatId, Date.now());
        } else {
          failed += 1;
          if (errors.length < 5) {
            errors.push(`${recipient.name}: ${result.description || `HTTP ${result.status}`}`);
          }
        }
      }

      state.marketingStats.lastInactiveReminderAt = Date.now();
      state.marketingStats.lastInactiveReminderCount = sent;
      schedulePersistAdminState();

      return res.json({
        ok: true,
        sent,
        failed,
        totalEligible: eligible.length,
        skippedActive,
        skippedCooldown,
        errors,
        checkedAt: Date.now(),
      });
    } catch (err) {
      console.error('/api/admin/telegram/remind-inactive error:', err);
      return res.status(500).json({ error: 'Faol bo‘lmagan o‘quvchilarga eslatma yuborishda server xatoligi.' });
    }
  });

  // Weekly Republican Olympiad controls
  app.post('/api/admin/telegram/olympiad', async (req: Request, res: Response) => {
    const action = req.body?.action;
    const state = loadAdminState();
    if (action === 'toggle') {
      state.olympiad.isOpen = !state.olympiad.isOpen;
      schedulePersistAdminState();
      return res.json({ ok: true, olympiad: state.olympiad });
    }
    if (action === 'update_schedule') {
      const label = sanitizeString(req.body?.nextScheduleLabel, 80);
      if (label) state.olympiad.nextScheduleLabel = label;
      const title = sanitizeString(req.body?.title, 100);
      if (title) state.olympiad.title = title;
      schedulePersistAdminState();
      return res.json({ ok: true, olympiad: state.olympiad });
    }
    if (action === 'publish_top10') {
      const botToken = (process.env.TELEGRAM_BOT_TOKEN || '').trim();
      const target = normalizeTelegramTarget(state.botConfig.channelId || state.botConfig.channelUsername);
      if (!botToken || !target) {
        return res.status(400).json({ error: 'Bot token yoki kanal manzili sozlanmagan.' });
      }
      const top = state.examAttempts
        .slice()
        .sort((a, b) => b.scorePercent - a.scorePercent || a.durationSeconds - b.durationSeconds)
        .slice(0, 10);
      if (top.length === 0) {
        return res.status(400).json({ error: 'Hozircha reyting uchun topshirilgan testlar yo‘q.' });
      }
      const lines = [
        `${state.olympiad.title} — Top-10 natijalari`,
        '',
        ...top.map(
          (item, i) =>
            `${i + 1}. ${item.studentName} — ${item.scorePercent}% (${item.correctCount}/${item.totalQuestions})`,
        ),
        '',
        `Keyingi olimpiada: ${state.olympiad.nextScheduleLabel}`,
      ];
      const result = await callTelegramApi(botToken, 'sendMessage', {
        chat_id: target,
        text: lines.join('\n'),
        disable_web_page_preview: true,
      });
      if (!result.ok) {
        return res.status(502).json({ error: `Kanalga chiqarilmadi: ${result.description || 'xatolik'}` });
      }
      state.olympiad.lastPublishedAt = Date.now();
      state.olympiad.topParticipants = top.map((t) => ({
        name: t.studentName,
        scorePercent: t.scorePercent,
        correct: t.correctCount,
        total: t.totalQuestions,
      }));
      schedulePersistAdminState();
      return res.json({ ok: true, olympiad: state.olympiad });
    }
    return res.status(400).json({ error: 'Noto‘g‘ri amal.' });
  });

  // Telegram drafts inbox management
  app.post('/api/admin/telegram/drafts/add', (req: Request, res: Response) => {
    const prompt = sanitizeString(req.body?.prompt, 600);
    if (!prompt) return res.status(400).json({ error: 'Savol matni bo‘sh.' });
    const subject: TelegramDraftRecord['subject'] = ['matematika', 'mantiq', 'ingliz_tili'].includes(
      req.body?.subject,
    )
      ? req.body.subject
      : 'matematika';
    const options =
      Array.isArray(req.body?.options) && req.body.options.length === 4
        ? req.body.options.map((o: unknown) => sanitizeString(String(o || ''), 200) || '—')
        : ['A', 'B', 'C', 'D'];
    const correctIndex = Math.max(0, Math.min(3, Math.floor(Number(req.body?.correctIndex) || 0)));
    const explanation = sanitizeString(req.body?.explanation, 700);
    const state = loadAdminState();
    const draft: TelegramDraftRecord = {
      id: `drf_${Date.now()}_${crypto.randomBytes(2).toString('hex')}`,
      source: req.body?.source === 'quiz' ? 'quiz' : req.body?.source === 'photo' ? 'photo' : 'text',
      prompt,
      options,
      correctIndex,
      explanation,
      subject,
      fromName: sanitizeString(req.body?.fromName, 60) || 'Admin',
      createdAt: Date.now(),
    };
    state.drafts.push(draft);
    if (state.drafts.length > 200) state.drafts.splice(0, state.drafts.length - 200);
    schedulePersistAdminState();
    return res.json({ ok: true, draft });
  });

  app.delete('/api/admin/telegram/drafts/:id', (req: Request, res: Response) => {
    const id = sanitizeString(req.params.id, 64);
    if (!isValidSafeId(id)) return res.status(400).json({ error: 'ID noto‘g‘ri.' });
    const state = loadAdminState();
    state.drafts = state.drafts.filter((d) => d.id !== id);
    schedulePersistAdminState();
    return res.json({ ok: true });
  });

  // Connect Telegram Webhooks using server environment tokens ONLY
  app.post('/api/admin/telegram/connect-webhooks', async (req: Request, res: Response) => {
    const origin = resolvePublicOrigin(req);
    if (!origin) {
      return res.status(400).json({
        error: 'Ommaviy HTTPS manzil aniqlanmadi. Webhookni ulash uchun saytni deploy qiling yoki APP_URL o‘rnating.',
      });
    }
    const adminToken = (process.env.TELEGRAM_BOT_TOKEN || '').trim();
    const subToken = (process.env.TELEGRAM_SUB_BOT_TOKEN || '').trim();
    const results: Record<string, { ok: boolean; message: string }> = {};

    const webhookSecret = (process.env.TELEGRAM_WEBHOOK_SECRET || '').trim();
    const secretPayload = webhookSecret ? { secret_token: webhookSecret } : {};

    if (adminToken) {
      const r = await callTelegramApi(adminToken, 'setWebhook', {
        url: `${origin}/api/telegram/admin-webhook`,
        ...secretPayload,
      }).catch(() => ({ ok: false, status: 500, description: 'Tarmoq xatosi' }));
      if (r.ok) {
        await callTelegramApi(adminToken, 'setChatMenuButton', {
          menu_button: {
            type: 'web_app',
            text: 'PM-Ustoz',
            web_app: { url: origin },
          },
        }).catch(() => undefined);
      }
      results.adminBot = {
        ok: r.ok,
        message: r.ok ? 'Ulandi' : r.description || `Xato (${r.status})`,
      };
    } else {
      results.adminBot = { ok: false, message: 'TELEGRAM_BOT_TOKEN sozlanmagan' };
    }

    if (subToken) {
      const r = await callTelegramApi(subToken, 'setWebhook', {
        url: `${origin}/api/telegram-webhook`,
        ...secretPayload,
      }).catch(() => ({ ok: false, status: 500, description: 'Tarmoq xatosi' }));
      if (r.ok) {
        await callTelegramApi(subToken, 'setChatMenuButton', {
          menu_button: {
            type: 'web_app',
            text: 'PM-Ustoz',
            web_app: { url: origin },
          },
        }).catch(() => undefined);
      }
      results.subBot = {
        ok: r.ok,
        message: r.ok ? 'Ulandi' : r.description || `Xato (${r.status})`,
      };
    } else {
      results.subBot = { ok: false, message: 'TELEGRAM_SUB_BOT_TOKEN sozlanmagan' };
    }

    return res.json({ ok: true, results });
  });

  // Telegram Admin Bot Webhook (forwarded quizzes / text -> drafts inbox + sub approvals)
  app.post('/api/telegram/admin-webhook', async (req: Request, res: Response) => {
    if (!verifyTelegramWebhookSecret(req.headers['x-telegram-bot-api-secret-token'])) {
      return res.status(401).json({ ok: false, error: 'Invalid webhook secret.' });
    }
    const adminToken = (process.env.TELEGRAM_BOT_TOKEN || '').trim();
    const state = loadAdminState();
    const cb = req.body?.callback_query;
    if (cb && cb.from?.id && cb.data) {
      await handleApprovalCallbackQuery(cb, adminToken, state);
      flushPersistAdminState();
      return res.json({ ok: true });
    }
    const msg = req.body?.message;
    if (!msg) return res.json({ ok: true });
    const fromName =
      sanitizeString([msg.from?.first_name, msg.from?.last_name].filter(Boolean).join(' '), 60) || 'Telegram';
    const chatId = msg.chat?.id ? String(msg.chat.id) : '';

    if (msg.poll && msg.poll.question) {
      const options = Array.isArray(msg.poll.options)
        ? msg.poll.options.slice(0, 4).map((o: { text?: string }) => sanitizeString(o?.text, 200) || '—')
        : ['A', 'B', 'C', 'D'];
      while (options.length < 4) options.push('—');
      state.drafts.push({
        id: `drf_${Date.now()}_${crypto.randomBytes(2).toString('hex')}`,
        source: 'quiz',
        prompt: sanitizeString(msg.poll.question, 600),
        options,
        correctIndex: Math.max(0, Math.min(3, Number(msg.poll.correct_option_id) || 0)),
        explanation: sanitizeString(msg.poll.explanation, 700),
        subject: 'matematika',
        fromName,
        createdAt: Date.now(),
      });
      schedulePersistAdminState();
      if (adminToken && chatId) {
        callTelegramApi(adminToken, 'sendMessage', {
          chat_id: chatId,
          text: 'Viktorina savoli Telegram qoralamalari ro‘yxatiga qo‘shildi.',
        }).catch(() => undefined);
      }
      return res.json({ ok: true });
    }

    const text = sanitizeString(msg.text || msg.caption, 600);
    if (text.startsWith('/start') && adminToken && chatId) {
      const subHandled = await handleSubStartDeepLink(text, msg.from || {}, adminToken, state);
      if (subHandled) return res.json({ ok: true });
      const webAppUrl = resolvePublicOrigin(req);
      const loginApproved = approvePendingTelegramLogin(text, msg.from);
      const replyMarkup = webAppUrl
        ? {
            inline_keyboard: [[{ text: 'PM-Ustoz saytini ochish', web_app: { url: webAppUrl } }]],
          }
        : undefined;
      const welcomeText = loginApproved
        ? `Salom, ${fromName}! Brauzerdagi PM-Ustoz kirishingiz tasdiqlandi. Quyidagi tugma orqali saytni Telegram ichida ham ochishingiz mumkin:`
        : `Salom, ${fromName}! PM-Ustoz platformasini ochish uchun quyidagi tugmani bosing.\n\nShuningdek, menga istalgan Quiz yoki matnli savolni forward qilsangiz, u avtomatik Admin paneldagi "Telegramdan kelganlar" qoralamalariga tushadi.`;
      callTelegramApi(adminToken, 'sendMessage', {
        chat_id: chatId,
        text: welcomeText,
        ...(replyMarkup ? { reply_markup: replyMarkup } : {}),
      }).catch(() => undefined);
      return res.json({ ok: true });
    }

    if (text.length >= 10 && !text.startsWith('/')) {
      state.drafts.push({
        id: `drf_${Date.now()}_${crypto.randomBytes(2).toString('hex')}`,
        source: msg.photo ? 'photo' : 'text',
        prompt: text,
        options: ['A', 'B', 'C', 'D'],
        correctIndex: 0,
        explanation: '',
        subject: 'matematika',
        fromName,
        createdAt: Date.now(),
      });
      schedulePersistAdminState();
      if (adminToken && chatId) {
        callTelegramApi(adminToken, 'sendMessage', {
          chat_id: chatId,
          text: 'Savol qoralamasi saqlandi. Admin panel → Telegram markazi orqali tasdiqlashingiz mumkin.',
        }).catch(() => undefined);
      }
    }
    return res.json({ ok: true });
  });

  const handleExpressSubWebhook = async (req: Request, res: Response) => {
    if (!verifyTelegramWebhookSecret(req.headers['x-telegram-bot-api-secret-token'])) {
      return res.status(401).json({ ok: false, error: 'Invalid webhook secret.' });
    }
    try {
      await handleTelegramSubWebhookUpdate(req.body, {
        webAppUrl: resolvePublicOrigin(req),
      });
      return res.json({ ok: true });
    } catch (err) {
      console.error('Telegram webhook processing error:', err);
      return res.status(500).json({ ok: false, error: 'Webhook processing error.' });
    }
  };

  // Primary Telegram Webhook endpoint (mirrors Vercel serverless api/telegram-webhook.ts)
  app.get('/api/telegram-webhook', (_req: Request, res: Response) => {
    return res.status(200).json({ ok: true, status: 'Telegram webhook is working!' });
  });
  app.post('/api/telegram-webhook', handleExpressSubWebhook);

  // Backwards-compatible alias for earlier webhook URL
  app.post('/api/telegram/sub-webhook', handleExpressSubWebhook);
}
