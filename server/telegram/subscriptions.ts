import crypto from 'crypto';
import type { Express, Request, Response } from 'express';
import {
  callTelegramApi,
  createRateLimiter,
  generateAccessCode,
  getAdminIdList,
  getPaymentCardHolder,
  getPaymentCardNumber,
  loadAdminState,
  PLAN_PRICES,
  sanitizeString,
  schedulePersistAdminState,
  syncExpiredSubscribers,
  type AdminOperationalState,
  type PendingApprovalRecord,
  type SubPlan,
} from '../shared.js';
import { extractBearerToken, verifyFirebaseIdToken } from '../firebaseToken.js';

const SHORT_CALLBACK_KEYS = new Map<string, string>();
export const DEFAULT_WEB_APP_URL = 'https://pm-test.uz';

export function resolveWebAppUrl(): string {
  const envUrl = (process.env.APP_URL || '').trim().replace(/\/+$/, '');
  return envUrl.startsWith('https://') ? envUrl : DEFAULT_WEB_APP_URL;
}

export function isSubscriberActive(
  sub: { status?: string; expiresAt?: number | null } | undefined,
  now = Date.now(),
): boolean {
  return Boolean(sub && sub.status === 'active' && (sub.expiresAt === null || (sub.expiresAt ?? 0) > now));
}

export async function resetChatMenuButtonToDefault(botToken: string, chatId: string): Promise<void> {
  if (!botToken || !/^\d{5,20}$/.test(chatId)) return;
  await callTelegramApi(botToken, 'setChatMenuButton', {
    chat_id: chatId,
    menu_button: { type: 'default' },
  }).catch(() => undefined);
}

export async function enableChatWebAppMenuButton(
  botToken: string,
  chatId: string,
  webAppUrl?: string,
): Promise<void> {
  if (!botToken || !/^\d{5,20}$/.test(chatId)) return;
  const targetUrl = (webAppUrl || '').trim() || resolveWebAppUrl();
  await callTelegramApi(botToken, 'setChatMenuButton', {
    chat_id: chatId,
    menu_button: {
      type: 'web_app',
      text: 'Testlarni ochish',
      web_app: { url: targetUrl },
    },
  }).catch(() => undefined);
}

export type PaidPlanId = '30d' | '90d' | '180d' | '365d';
export type PaidPlanDays = 30 | 90 | 180 | 365;

export const PLAN_DAYS_PAID: Record<PaidPlanId, PaidPlanDays> = {
  '30d': 30,
  '90d': 90,
  '180d': 180,
  '365d': 365,
};

export const PLAN_LABELS_UZ: Record<PaidPlanId, string> = {
  '30d': '1 oylik obuna (30 kun)',
  '90d': '3 oylik obuna (90 kun, 20% chegirma)',
  '180d': 'Imtihongacha to‘liq paket (6 oy / 180 kun)',
  '365d': 'Yillik — eng foydali (365 kun)',
};

export const SUB_TARIFF_BUTTONS: Array<Array<{ text: string; callback_data: string }>> = [
  [{ text: '1 oylik obuna — 49 000 so‘m', callback_data: 'plan:30d' }],
  [{ text: '3 oylik obuna (20% chegirma) — 119 000 so‘m', callback_data: 'plan:90d' }],
  [{ text: 'Imtihongacha to‘liq paket (6 oy) — 199 000 so‘m', callback_data: 'plan:180d' }],
];

export function formatAmountUzs(amount: number): string {
  return `${Math.round(amount).toString().replace(/\B(?=(\d{3})+(?!\d))/g, ' ')} so‘m`;
}

export function formatDateUz(ts: number): string {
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

export function getSubPlanLabel(plan: SubPlan): string {
  if (plan === '30d' || plan === '90d' || plan === '180d' || plan === '365d') {
    return PLAN_LABELS_UZ[plan];
  }
  if (plan === '1d') return '1 kunlik obuna (1 kun)';
  return 'Obuna';
}

export function normalizePaidPlan(raw: string): PaidPlanId | null {
  const lower = raw.trim().toLowerCase();
  if (lower === '30d' || lower === '1m' || lower === 'monthly') return '30d';
  if (lower === '90d' || lower === '3m' || lower === 'quarterly') return '90d';
  if (lower === '180d' || lower === '6m' || lower === 'halfyear') return '180d';
  if (lower === '365d' || lower === '1y' || lower === 'yearly') return '365d';
  return null;
}

function escapeTelegramHtml(text: string): string {
  return text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}

function formatCardNumber(raw: string): string {
  const digits = raw.replace(/\D/g, '');
  if (!digits) return raw.trim();
  return digits.replace(/(\d{4})(?=\d)/g, '$1 ');
}

export function buildPaymentDetailsText(plan: SubPlan, state: AdminOperationalState): string {
  const planLabel = escapeTelegramHtml(getSubPlanLabel(plan));
  const cardNumber = getPaymentCardNumber(state);
  const cardHolder = getPaymentCardHolder(state);
  const formattedCard = escapeTelegramHtml(formatCardNumber(cardNumber));
  const holderLabel = escapeTelegramHtml(cardHolder || 'Nishanov Azamat');
  const cardLines = cardNumber
    ? [
        `💳 Karta raqami: <code>${formattedCard}</code>`,
        `👤 Karta egasi: ${holderLabel}`,
      ]
    : [
        '💳 Karta raqami: hozircha sozlanmagan.',
        ...(cardHolder ? [`👤 Karta egasi: ${holderLabel}`] : []),
        'Iltimos, administrator bilan bog‘laning.',
      ];

  return [
    '💳 <b>To‘lov ma’lumotlari</b>',
    '',
    `📦 Tanlangan tarif: ${planLabel}`,
    `💰 To‘lov summasi: <b>${escapeTelegramHtml(formatAmountUzs(PLAN_PRICES[plan]))}</b>`,
    ...cardLines,
    '',
    'To‘lovni amalga oshirgach, chek rasmini (skrinshotini) shu yerga rasm sifatida yuboring.',
  ].join('\n');
}

export async function sendSubTariffMenu(botToken: string, chatId: string, text: string): Promise<void> {
  if (!botToken || !chatId) return;
  await callTelegramApi(botToken, 'sendMessage', {
    chat_id: chatId,
    text,
    reply_markup: { inline_keyboard: SUB_TARIFF_BUTTONS },
  }).catch(() => undefined);
}

export function encodeCallbackUserKey(userId: string): string {
  if (userId.length <= 44 && /^[A-Za-z0-9_-]+$/.test(userId)) {
    return userId;
  }
  const shortKey = `k${crypto.createHash('sha256').update(userId).digest('hex').slice(0, 12)}`;
  SHORT_CALLBACK_KEYS.set(shortKey, userId);
  return shortKey;
}

export function resolveCallbackUserKey(rawKey: string, state: AdminOperationalState): string {
  if (SHORT_CALLBACK_KEYS.has(rawKey)) {
    return SHORT_CALLBACK_KEYS.get(rawKey)!;
  }
  if (state.pendingApprovals[rawKey] || state.telegramLinks[rawKey]) {
    return rawKey;
  }
  if (/^k[a-f0-9]{12}$/.test(rawKey)) {
    for (const uid of Object.keys(state.pendingApprovals)) {
      const candidate = `k${crypto.createHash('sha256').update(uid).digest('hex').slice(0, 12)}`;
      if (candidate === rawKey) return uid;
    }
  }
  return rawKey;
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
    if (!isSubscriberActive(state.subscribers[tgId], now)) {
      await resetChatMenuButtonToDefault(botToken, tgId);
    }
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
    const targetUrl = resolveWebAppUrl();
    await enableChatWebAppMenuButton(botToken, tgId, targetUrl);
    await callTelegramApi(botToken, 'sendMessage', {
      chat_id: tgId,
      text: `Tabriklaymiz! Obunangiz muvaffaqiyatli faollashtirildi. Saytga kirib barcha testlardan foydalanishingiz mumkin!\n\nAmal qilish muddati: ${formatDateUz(subscriptionEndDate)} gacha.`,
      reply_markup: {
        inline_keyboard: [[{ text: '🚀 Testlarni boshlash', web_app: { url: targetUrl } }]],
      },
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

export async function handleReceiptPhotoMessage(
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

export function registerSubscriptionStatusRoute(app: Express): void {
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
}
