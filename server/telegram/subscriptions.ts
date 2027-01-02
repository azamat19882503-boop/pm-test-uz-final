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
  isGeneratedWebReferenceId,
  loadAdminState,
  PLAN_DAYS,
  PLAN_PRICES,
  sanitizeString,
  schedulePersistAdminState,
  syncExpiredSubscribers,
  type AdminOperationalState,
  type PendingApprovalRecord,
  type SubPlan,
} from '../shared.js';
import { extractBearerToken, verifyFirebaseIdToken } from '../firebaseToken.js';
import { getDefaultSiteUrl } from '../platformConfig.js';
import { buildTelegramWebAppLaunchUrl } from './authHelpers.js';
import {
  savePaymentReceiptToFirestore,
  updatePaymentReceiptStatusInFirestore,
} from './receiptStore.js';

const SHORT_CALLBACK_KEYS = new Map<string, string>();
export const DEFAULT_WEB_APP_URL = getDefaultSiteUrl();

export function resolveWebAppUrl(): string {
  return getDefaultSiteUrl();
}

export function isSubscriberActive(
  sub: { status?: string; expiresAt?: number | null } | undefined,
  now = Date.now(),
): boolean {
  return Boolean(sub && sub.status === 'active' && (sub.expiresAt === null || (sub.expiresAt ?? 0) > now));
}

export interface ResolvedSubscriptionStatus {
  found: boolean;
  status: string;
  isPremium: boolean;
  subscriptionEndDate: number | null;
  telegramChatId: string;
  days?: number;
  approvedAt?: number | null;
  accessCode?: string;
  username?: string;
}

function isFutureOrUnlimited(endMs: number | null | undefined, now: number): boolean {
  return endMs === null || (typeof endMs === 'number' && Number.isFinite(endMs) && endMs > now);
}

function pickBestEndDate(a: number | null, b: number | null): number | null {
  if (a === null || b === null) return null;
  return Math.max(a, b);
}

/**
 * Resolves authoritative subscription state for a Telegram user across
 * `subscribers[tgId]`, `pendingApprovals` (by `userId` or `telegramChatId`),
 * and any linked `siteUserId` entries. Blocked users are never granted access.
 */
export function resolveActiveSubscriptionForTelegramId(
  state: AdminOperationalState,
  tgId: string,
  now = Date.now(),
): ResolvedSubscriptionStatus {
  const directSub = state.subscribers[tgId];
  if (directSub?.status === 'blocked') {
    return {
      found: true,
      status: 'blocked',
      isPremium: false,
      subscriptionEndDate: null,
      telegramChatId: tgId,
      accessCode: directSub.accessCode || undefined,
      username: directSub.username || undefined,
    };
  }

  let found = Boolean(directSub);
  let fallbackStatus: string = directSub?.status || 'none';
  let activeEnd: number | null | undefined;
  let accessCode = directSub?.accessCode || undefined;
  let username = directSub?.username || undefined;
  let approvedAt: number | null | undefined;
  let days: number | undefined;

  if (directSub && isSubscriberActive(directSub, now)) {
    activeEnd = directSub.expiresAt ?? null;
  }

  const linkedUserIds = new Set<string>();
  if (directSub?.siteUserId) linkedUserIds.add(directSub.siteUserId);
  for (const [uid, link] of Object.entries(state.telegramLinks)) {
    if (link.telegramChatId === tgId) {
      linkedUserIds.add(uid);
    }
  }

  for (const appr of Object.values(state.pendingApprovals)) {
    const matches =
      appr.userId === tgId ||
      appr.telegramChatId === tgId ||
      (appr.userId && linkedUserIds.has(appr.userId));
    if (!matches) continue;
    found = true;
    if (fallbackStatus === 'none') fallbackStatus = appr.status;
    if (!username && appr.username) username = appr.username;
    const isApprActive = Boolean(
      appr.isPremium &&
        appr.status !== 'rejected' &&
        isFutureOrUnlimited(appr.subscriptionEndDate, now),
    );
    if (isApprActive) {
      const endVal = appr.subscriptionEndDate ?? null;
      activeEnd = activeEnd === undefined ? endVal : pickBestEndDate(activeEnd, endVal);
      if (appr.approvedAt && !approvedAt) approvedAt = appr.approvedAt;
      if (appr.days && !days) days = appr.days;
    }
  }

  for (const uid of linkedUserIds) {
    const linkedSubs = Object.values(state.subscribers).filter((s) => s.siteUserId === uid);
    for (const ls of linkedSubs) {
      if (ls.status === 'blocked') {
        return {
          found: true,
          status: 'blocked',
          isPremium: false,
          subscriptionEndDate: null,
          telegramChatId: tgId,
          accessCode: ls.accessCode || accessCode,
          username: ls.username || username,
        };
      }
      found = true;
      if (fallbackStatus === 'none') fallbackStatus = ls.status;
      if (!accessCode && ls.accessCode) accessCode = ls.accessCode;
      if (!username && ls.username) username = ls.username;
      if (isSubscriberActive(ls, now)) {
        const endVal = ls.expiresAt ?? null;
        activeEnd = activeEnd === undefined ? endVal : pickBestEndDate(activeEnd, endVal);
      }
    }
  }

  const isPremium = activeEnd !== undefined;
  return {
    found,
    status: isPremium ? 'active' : fallbackStatus,
    isPremium,
    subscriptionEndDate: isPremium ? (activeEnd ?? null) : null,
    telegramChatId: tgId,
    ...(days !== undefined ? { days } : {}),
    ...(approvedAt !== undefined ? { approvedAt } : {}),
    ...(accessCode ? { accessCode } : {}),
    ...(username ? { username } : {}),
  };
}

/**
 * Resolves authoritative subscription state for a signed-in Firebase user across
 * `pendingApprovals[userId]`, `telegramLinks[userId]`, and any `subscribers` with
 * `siteUserId === userId`. Preserves active PRO status during renewal submissions.
 */
export function resolveActiveSubscriptionForSiteUser(
  state: AdminOperationalState,
  userId: string,
  now = Date.now(),
): ResolvedSubscriptionStatus {
  const appr = state.pendingApprovals[userId];
  const link = state.telegramLinks[userId];
  const linkedTgId = appr?.telegramChatId || link?.telegramChatId || '';
  const linkedSubs = Object.values(state.subscribers).filter((s) => s.siteUserId === userId);
  const directTgSub = linkedTgId ? state.subscribers[linkedTgId] : undefined;
  const candidateSubs = directTgSub
    ? [directTgSub, ...linkedSubs.filter((s) => s.telegramId !== directTgSub.telegramId)]
    : linkedSubs;

  const blockedSub = candidateSubs.find((s) => s.status === 'blocked');
  if (blockedSub) {
    return {
      found: true,
      status: 'blocked',
      isPremium: false,
      subscriptionEndDate: null,
      telegramChatId: linkedTgId || blockedSub.telegramId || '',
    };
  }

  let found = Boolean(appr || candidateSubs.length > 0);
  let fallbackStatus: string =
    appr?.status ||
    (candidateSubs[0]?.status === 'active' ? 'approved' : candidateSubs[0]?.status) ||
    'none';
  let resolvedTgId = linkedTgId || candidateSubs[0]?.telegramId || '';
  let activeEnd: number | null | undefined;
  let days: number | undefined = appr?.days;
  let approvedAt: number | null | undefined = appr?.approvedAt ?? null;

  if (
    appr &&
    appr.isPremium &&
    appr.status !== 'rejected' &&
    isFutureOrUnlimited(appr.subscriptionEndDate, now)
  ) {
    activeEnd = appr.subscriptionEndDate ?? null;
  }

  for (const sub of candidateSubs) {
    if (!resolvedTgId && sub.telegramId && !isGeneratedWebReferenceId(sub.telegramId)) {
      resolvedTgId = sub.telegramId;
    }
    if (isSubscriberActive(sub, now)) {
      const endVal = sub.expiresAt ?? null;
      activeEnd = activeEnd === undefined ? endVal : pickBestEndDate(activeEnd, endVal);
    }
  }

  // If linked to a real Telegram ID, also honor any direct Telegram approval
  if (resolvedTgId && /^\d{5,20}$/.test(resolvedTgId) && !isGeneratedWebReferenceId(resolvedTgId)) {
    const tgResolved = resolveActiveSubscriptionForTelegramId(state, resolvedTgId, now);
    if (tgResolved.status === 'blocked') {
      return {
        found: true,
        status: 'blocked',
        isPremium: false,
        subscriptionEndDate: null,
        telegramChatId: resolvedTgId,
      };
    }
    if (tgResolved.found) found = true;
    if (tgResolved.isPremium) {
      activeEnd =
        activeEnd === undefined
          ? tgResolved.subscriptionEndDate
          : pickBestEndDate(activeEnd, tgResolved.subscriptionEndDate);
    } else if (fallbackStatus === 'none' && tgResolved.status !== 'none') {
      fallbackStatus = tgResolved.status;
    }
  }

  const isPremium = activeEnd !== undefined;
  return {
    found,
    status: isPremium ? 'approved' : fallbackStatus,
    isPremium,
    subscriptionEndDate: isPremium ? (activeEnd ?? null) : null,
    telegramChatId: resolvedTgId,
    ...(days !== undefined ? { days } : {}),
    approvedAt,
  };
}

export async function resetChatMenuButtonToDefault(botToken: string, chatId: string): Promise<void> {
  if (!botToken || !/^\d{5,20}$/.test(chatId)) return;
  await callTelegramApi(botToken, 'setChatMenuButton', {
    chat_id: chatId,
    menu_button: { type: 'default' },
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
        `💳 To‘lov kartasi: <code>${formattedCard}</code>`,
        `👤 Karta egasi: ${holderLabel}`,
      ]
    : [
        '💳 To‘lov kartasi: hozircha sozlanmagan.',
        ...(cardHolder ? [`👤 Karta egasi: ${holderLabel}`] : []),
        'Iltimos, administrator bilan bog‘laning.',
      ];

  return [
    `📦 Tanlangan tarif: ${planLabel}`,
    `💰 Narxi: ${escapeTelegramHtml(formatAmountUzs(PLAN_PRICES[plan]))}`,
    '',
    ...cardLines,
    '',
    '📸 To‘lovni amalga oshirgach, chek rasmini shu yerga yuboring:',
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
        `Assalomu alaykum, ${escapeTelegramHtml(fullName)}!`,
        'Sizning akkauntingiz botga muvaffaqiyatli bog‘landi.',
        '',
        buildPaymentDetailsText(plan, state),
      ].join('\n'),
      parse_mode: 'HTML',
      reply_markup: {
        inline_keyboard: [[{ text: '⬅️ Boshqa tarif tanlash', callback_data: 'show_plans' }]],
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
  webAppUrlOverride?: string,
): Promise<PendingApprovalRecord | null> {
  const appr = state.pendingApprovals[userId];
  const link = state.telegramLinks[userId];
  const directSub = state.subscribers[userId];
  const linkedSubs = Object.values(state.subscribers).filter((s) => s.siteUserId === userId);
  const latestLinkedSub = linkedSubs.sort((a, b) => b.updatedAt - a.updatedAt)[0];
  const rawTgId =
    appr?.telegramChatId ||
    link?.telegramChatId ||
    (directSub && !isGeneratedWebReferenceId(directSub.telegramId) ? directSub.telegramId : '') ||
    (latestLinkedSub && !isGeneratedWebReferenceId(latestLinkedSub.telegramId)
      ? latestLinkedSub.telegramId
      : '');
  const tgId = /^\d{5,20}$/.test(rawTgId) && !isGeneratedWebReferenceId(rawTgId) ? rawTgId : '';
  if (!appr && !link && !directSub && linkedSubs.length === 0) return null;

  const now = Date.now();
  const plan: PaidPlanId =
    days === 365 ? '365d' : days === 180 ? '180d' : days === 90 ? '90d' : '30d';
  const refSub = directSub || latestLinkedSub;
  const existingEnd =
    appr?.subscriptionEndDate && appr.subscriptionEndDate > now
      ? appr.subscriptionEndDate
      : refSub?.expiresAt && refSub.expiresAt > now
        ? refSub.expiresAt
        : now;
  const subscriptionEndDate = existingEnd + days * 24 * 60 * 60 * 1000;

  const updated: PendingApprovalRecord = {
    userId,
    telegramChatId: tgId,
    fullName:
      appr?.fullName ||
      link?.fullName ||
      refSub?.fullName ||
      `Foydalanuvchi ${userId.slice(-4)}`,
    username: appr?.username || link?.username || refSub?.username || '',
    plan,
    days,
    amountUzs: PLAN_PRICES[plan],
    status: 'approved',
    isPremium: true,
    subscriptionEndDate,
    receiptFileId: appr?.receiptFileId || refSub?.receiptFileId,
    receiptNote: appr?.receiptNote || refSub?.receiptNote || `${days} kunlik obuna tasdiqlandi`,
    approvedAt: now,
    approvedBy,
    createdAt: appr?.createdAt || refSub?.createdAt || now,
    updatedAt: now,
  };
  state.pendingApprovals[userId] = updated;

  const sharedAccessCode =
    (tgId ? state.subscribers[tgId]?.accessCode : '') ||
    refSub?.accessCode ||
    generateAccessCode();

  for (const linked of linkedSubs) {
    linked.plan = plan;
    linked.status = 'active';
    linked.amountUzs = PLAN_PRICES[plan];
    linked.expiresAt = subscriptionEndDate;
    linked.accessCode = linked.accessCode || sharedAccessCode;
    linked.updatedAt = now;
  }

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
      accessCode: existingSub?.accessCode || sharedAccessCode,
      deviceLabel: existingSub?.deviceLabel || '',
      receiptNote: updated.receiptNote || 'Tasdiqlandi',
      receiptFileId: updated.receiptFileId || existingSub?.receiptFileId,
      receiptImageDataUrl: existingSub?.receiptImageDataUrl || refSub?.receiptImageDataUrl,
      source: existingSub?.source || refSub?.source || 'telegram',
      contact: existingSub?.contact || refSub?.contact,
      siteUserId: userId,
      discountEligible: false,
    };
  }
  flushPersistAdminState();

  const updateRes = await updatePaymentReceiptStatusInFirestore({
    docIds: [userId, tgId].filter(Boolean),
    telegramId: tgId || undefined,
    status: 'approved',
    tariff: plan,
    days,
    amount: PLAN_PRICES[plan],
    expiresAt: subscriptionEndDate,
    reviewedBy: approvedBy,
  });
  if (!updateRes.skipped && updateRes.updatedCount === 0) {
    const upsertRes = await savePaymentReceiptToFirestore({
      id: userId,
      userId,
      telegramId: tgId || userId,
      siteUserId: refSub?.siteUserId || (userId !== tgId ? userId : undefined),
      fullName: updated.fullName,
      username: updated.username,
      contact: refSub?.contact,
      tariff: plan,
      days,
      amount: PLAN_PRICES[plan],
      status: 'approved',
      fileId: updated.receiptFileId || '',
      receiptNote: updated.receiptNote || `${days} kunlik obuna tasdiqlandi`,
      source: refSub?.source === 'web' ? 'web' : 'telegram',
      hasInlineImage: Boolean(refSub?.receiptImageDataUrl),
      expiresAt: subscriptionEndDate,
      reviewedBy: approvedBy,
      createdAtMs: updated.createdAt,
      updatedAtMs: now,
    });
    if (!upsertRes.ok && !upsertRes.skipped) {
      console.error('[paymentReceipts] Failed to upsert approved receipt:', upsertRes);
    }
  }

  if (botToken && tgId) {
    const envAppUrl = (process.env.APP_URL || '').trim();
    const baseTargetUrl =
      envAppUrl.startsWith('https://')
        ? envAppUrl.replace(/\/+$/, '')
        : webAppUrlOverride && webAppUrlOverride.startsWith('https://')
          ? webAppUrlOverride.replace(/\/+$/, '')
          : resolveWebAppUrl();
    const targetUrl = buildTelegramWebAppLaunchUrl(baseTargetUrl, tgId, subscriptionEndDate, {
      proGrant: true,
      displayName: updated.fullName,
      botToken,
    });
    await resetChatMenuButtonToDefault(botToken, tgId);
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

export function resolveSubBotToken(): string {
  return (process.env.TELEGRAM_SUB_BOT_TOKEN || process.env.TELEGRAM_BOT_TOKEN || '').trim();
}

export async function sendTelegramPhotoFromDataUrl(
  botToken: string,
  chatId: string,
  dataUrl: string,
  caption: string,
  replyMarkup?: Record<string, unknown>,
): Promise<{ ok: boolean; description?: string }> {
  if (!botToken || !chatId || !dataUrl) return { ok: false, description: 'Missing arguments' };
  const match = dataUrl.match(/^data:(image\/(?:jpeg|jpg|png|webp));base64,([A-Za-z0-9+/=]+)$/i);
  if (!match) return { ok: false, description: 'Unsupported image format' };

  const mimeType = match[1].toLowerCase() === 'image/jpg' ? 'image/jpeg' : match[1].toLowerCase();
  const ext = mimeType === 'image/png' ? 'png' : mimeType === 'image/webp' ? 'webp' : 'jpg';
  const buffer = Buffer.from(match[2], 'base64');
  if (buffer.length === 0 || buffer.length > 5 * 1024 * 1024) {
    return { ok: false, description: 'Image size out of range' };
  }

  const form = new FormData();
  form.append('chat_id', chatId);
  form.append('photo', new Blob([buffer], { type: mimeType }), `receipt.${ext}`);
  form.append('caption', caption.slice(0, 1000));
  if (replyMarkup) {
    form.append('reply_markup', JSON.stringify(replyMarkup));
  }

  try {
    const res = await fetch(`https://api.telegram.org/bot${botToken}/sendPhoto`, {
      method: 'POST',
      body: form,
      signal: AbortSignal.timeout(12_000),
    });
    const json = (await res.json().catch(() => null)) as { ok?: boolean; description?: string } | null;
    return { ok: Boolean(res.ok && json?.ok), description: json?.description };
  } catch (err) {
    return { ok: false, description: err instanceof Error ? err.message : 'Network error' };
  }
}

export async function forwardWebReceiptToSubBot(opts: {
  state: AdminOperationalState;
  referenceId: string;
  siteUserId?: string;
  fullName: string;
  username?: string;
  contact?: string;
  plan: SubPlan;
  amountUzs: number;
  note?: string;
  receiptImageDataUrl?: string;
}): Promise<{ deliveredAdmins: number; usedSeparateSubBot: boolean }> {
  const separateToken = (process.env.TELEGRAM_SUB_BOT_TOKEN || '').trim();
  const botToken = separateToken || (process.env.TELEGRAM_BOT_TOKEN || '').trim();
  const usedSeparateSubBot = Boolean(separateToken);

  const now = Date.now();
  const paidPlan: PaidPlanId =
    opts.plan === '90d' || opts.plan === '180d' || opts.plan === '365d' ? opts.plan : '30d';
  const days = PLAN_DAYS_PAID[paidPlan];
  const approvalKey = opts.siteUserId || opts.referenceId;
  const prevAppr = opts.state.pendingApprovals[approvalKey];
  const existingSub = opts.state.subscribers[opts.referenceId];
  const linkedTgId = opts.siteUserId ? opts.state.telegramLinks[opts.siteUserId]?.telegramChatId || '' : '';
  const hasRealTelegramId =
    /^\d{5,20}$/.test(opts.referenceId) && !isGeneratedWebReferenceId(opts.referenceId);

  opts.state.pendingApprovals[approvalKey] = {
    userId: approvalKey,
    telegramChatId: hasRealTelegramId
      ? opts.referenceId
      : prevAppr?.telegramChatId || linkedTgId || '',
    fullName: opts.fullName,
    username: opts.username || prevAppr?.username || '',
    plan: paidPlan,
    days,
    amountUzs: opts.amountUzs,
    status: 'pending',
    isPremium: Boolean(
      prevAppr?.isPremium && prevAppr.subscriptionEndDate && prevAppr.subscriptionEndDate > now,
    ),
    subscriptionEndDate: prevAppr?.subscriptionEndDate ?? existingSub?.expiresAt ?? null,
    receiptFileId: prevAppr?.receiptFileId || existingSub?.receiptFileId,
    receiptImage: opts.receiptImageDataUrl || prevAppr?.receiptImage || existingSub?.receiptImage,
    receiptImageDataUrl:
      opts.receiptImageDataUrl || prevAppr?.receiptImageDataUrl || existingSub?.receiptImageDataUrl,
    receiptNote:
      opts.note ||
      `Sayt orqali chek yuborildi (${PLAN_DAYS[opts.plan] || days} kunlik)${
        opts.contact ? ` · Aloqa: ${opts.contact}` : ''
      }`,
    createdAt: prevAppr?.createdAt || now,
    updatedAt: now,
  };
  schedulePersistAdminState();

  const effectiveInlineImage =
    opts.receiptImageDataUrl ||
    prevAppr?.receiptImage ||
    prevAppr?.receiptImageDataUrl ||
    existingSub?.receiptImage ||
    existingSub?.receiptImageDataUrl ||
    '';

  const webSaveRes = await savePaymentReceiptToFirestore({
    id: approvalKey,
    userId: approvalKey,
    telegramId: hasRealTelegramId ? opts.referenceId : prevAppr?.telegramChatId || linkedTgId || opts.referenceId,
    siteUserId: opts.siteUserId,
    fullName: opts.fullName,
    username: opts.username || prevAppr?.username || '',
    contact: opts.contact,
    tariff: opts.plan,
    days,
    amount: opts.amountUzs,
    status: 'pending',
    fileId: prevAppr?.receiptFileId || existingSub?.receiptFileId || '',
    receiptNote: opts.state.pendingApprovals[approvalKey].receiptNote || '',
    source: 'web',
    hasInlineImage: Boolean(effectiveInlineImage),
    receiptImage: effectiveInlineImage || undefined,
    expiresAt: opts.state.pendingApprovals[approvalKey].subscriptionEndDate ?? null,
    createdAtMs: prevAppr?.createdAt || now,
    updatedAtMs: now,
  });
  if (!webSaveRes.ok && !webSaveRes.skipped) {
    console.error('[paymentReceipts] Web receipt failed to persist to Firestore:', webSaveRes);
  }

  if (!botToken) {
    console.warn('Web receipt saved, but neither TELEGRAM_SUB_BOT_TOKEN nor TELEGRAM_BOT_TOKEN is configured.');
    flushPersistAdminState();
    return { deliveredAdmins: 0, usedSeparateSubBot };
  }

  const adminIds = getAdminIdList(opts.state);
  if (adminIds.length === 0) {
    console.warn('Web receipt saved, but no admin Telegram IDs are configured (TELEGRAM_ADMIN_IDS / botConfig.adminTelegramIds).');
    flushPersistAdminState();
    return { deliveredAdmins: 0, usedSeparateSubBot };
  }
  const contactLine = opts.contact || (opts.username ? `@${opts.username}` : 'kiritilmagan');
  const captionLines = [
    '🧾 Yangi to‘lov cheki (sayt orqali)!',
    `👤 Foydalanuvchi: ${opts.fullName}${opts.username ? ` (@${opts.username})` : ''}`,
    `📞 Aloqa: ${contactLine}`,
    ...(opts.siteUserId ? [`🔗 Sayt User ID: ${opts.siteUserId}`] : []),
    `🆔 Chek ID: ${opts.referenceId}`,
    `📦 Tarif: ${getSubPlanLabel(opts.plan)} — ${formatAmountUzs(opts.amountUzs)}`,
    ...(opts.note ? [`💬 Izoh: ${opts.note}`] : []),
  ];
  const caption = captionLines.join('\n').slice(0, 1000);

  const callbackKey = encodeCallbackUserKey(approvalKey);
  const replyMarkup = {
    inline_keyboard: [
      [
        { text: '✅ Tasdiqlash', callback_data: `approve_${callbackKey}_${days}` },
        { text: '❌ Rad etish', callback_data: `reject_${callbackKey}` },
      ],
    ],
  };

  let deliveredAdmins = 0;
  for (const aid of adminIds) {
    let sent = false;
    if (opts.receiptImageDataUrl) {
      const photoRes = await sendTelegramPhotoFromDataUrl(
        botToken,
        aid,
        opts.receiptImageDataUrl,
        caption,
        replyMarkup,
      );
      sent = photoRes.ok;
      if (!sent) {
        console.warn(`Failed to send web receipt photo to admin ${aid}:`, photoRes.description || 'unknown error');
      }
    }
    if (!sent) {
      const msgRes = await callTelegramApi(botToken, 'sendMessage', {
        chat_id: aid,
        text: caption,
        reply_markup: replyMarkup,
      }).catch((err: unknown) => ({
        ok: false,
        status: 0,
        description: err instanceof Error ? err.message : 'network error',
      }));
      sent = Boolean(msgRes.ok);
      if (!sent) {
        console.warn(`Failed to send web receipt message to admin ${aid}:`, msgRes.description || `HTTP ${msgRes.status}`);
      }
    }
    if (sent) deliveredAdmins += 1;
  }

  flushPersistAdminState();
  return { deliveredAdmins, usedSeparateSubBot };
}

export async function rejectPendingSubscription(
  state: AdminOperationalState,
  userId: string,
  rejectedBy: string,
  botToken: string,
): Promise<PendingApprovalRecord | null> {
  const appr = state.pendingApprovals[userId];
  const link = state.telegramLinks[userId];
  const directSub = state.subscribers[userId];
  const linkedSubs = Object.values(state.subscribers).filter((s) => s.siteUserId === userId);
  const latestLinkedSub = linkedSubs.sort((a, b) => b.updatedAt - a.updatedAt)[0];
  const rawTgId =
    appr?.telegramChatId ||
    link?.telegramChatId ||
    (directSub && !isGeneratedWebReferenceId(directSub.telegramId) ? directSub.telegramId : '') ||
    (latestLinkedSub && !isGeneratedWebReferenceId(latestLinkedSub.telegramId)
      ? latestLinkedSub.telegramId
      : '');
  const tgId = /^\d{5,20}$/.test(rawTgId) && !isGeneratedWebReferenceId(rawTgId) ? rawTgId : '';
  if (!appr && !link && !directSub && linkedSubs.length === 0) return null;

  const refSub = directSub || latestLinkedSub;
  const now = Date.now();
  const updated: PendingApprovalRecord = {
    userId,
    telegramChatId: tgId,
    fullName:
      appr?.fullName ||
      link?.fullName ||
      refSub?.fullName ||
      `Foydalanuvchi ${userId.slice(-4)}`,
    username: appr?.username || link?.username || refSub?.username || '',
    plan: appr?.plan || '30d',
    days: appr?.days || 30,
    amountUzs: appr?.amountUzs || PLAN_PRICES['30d'],
    status: 'rejected',
    isPremium: false,
    subscriptionEndDate: null,
    receiptFileId: appr?.receiptFileId || refSub?.receiptFileId,
    receiptNote: appr?.receiptNote || refSub?.receiptNote,
    approvedAt: now,
    approvedBy: rejectedBy,
    createdAt: appr?.createdAt || refSub?.createdAt || now,
    updatedAt: now,
  };
  state.pendingApprovals[userId] = updated;
  for (const linked of linkedSubs) {
    linked.status = 'expired';
    linked.updatedAt = now;
  }
  if (tgId && state.subscribers[tgId]) {
    state.subscribers[tgId].status = 'expired';
    state.subscribers[tgId].updatedAt = now;
  }
  schedulePersistAdminState();

  const rejectUpdateRes = await updatePaymentReceiptStatusInFirestore({
    docIds: [userId, tgId].filter(Boolean),
    telegramId: tgId || undefined,
    status: 'rejected',
    expiresAt: null,
    reviewedBy: rejectedBy,
  });
  if (!rejectUpdateRes.skipped && rejectUpdateRes.updatedCount === 0) {
    const upsertRes = await savePaymentReceiptToFirestore({
      id: userId,
      userId,
      telegramId: tgId || userId,
      siteUserId: refSub?.siteUserId || (userId !== tgId ? userId : undefined),
      fullName: updated.fullName,
      username: updated.username,
      contact: refSub?.contact,
      tariff: updated.plan,
      days: updated.days,
      amount: updated.amountUzs,
      status: 'rejected',
      fileId: updated.receiptFileId || '',
      receiptNote: updated.receiptNote || 'To‘lov cheki rad etildi',
      source: refSub?.source === 'web' ? 'web' : 'telegram',
      hasInlineImage: Boolean(refSub?.receiptImageDataUrl),
      expiresAt: null,
      reviewedBy: rejectedBy,
      createdAtMs: updated.createdAt,
      updatedAtMs: now,
    });
    if (!upsertRes.ok && !upsertRes.skipped) {
      console.error('[paymentReceipts] Failed to upsert rejected receipt:', upsertRes);
    }
  }

  if (botToken && tgId) {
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
    document?: { file_id?: string; mime_type?: string; file_name?: string };
    caption?: string;
  },
  botToken: string,
  state: AdminOperationalState,
): Promise<boolean> {
  const hasPhoto = Array.isArray(msg.photo) && msg.photo.length > 0;
  const docMime = String(msg.document?.mime_type || '').toLowerCase();
  const hasSupportedDoc = Boolean(
    msg.document?.file_id &&
      (docMime.startsWith('image/') || docMime === 'application/pdf'),
  );
  if (!msg.from?.id || (!hasPhoto && !hasSupportedDoc)) return false;
  const tgId = String(msg.from.id).replace(/[^\d]/g, '');
  if (!/^\d{5,20}$/.test(tgId)) return false;

  const fullName =
    sanitizeString([msg.from.first_name, msg.from.last_name].filter(Boolean).join(' '), 80) ||
    `Foydalanuvchi ${tgId.slice(-4)}`;
  const username = sanitizeString(msg.from.username || '', 40)
    .replace(/^@+/, '')
    .replace(/[^A-Za-z0-9_]/g, '');
  const now = Date.now();
  const biggest = hasPhoto ? msg.photo![msg.photo!.length - 1] : undefined;
  const fileId = sanitizeString(
    hasPhoto ? biggest?.file_id : msg.document?.file_id,
    180,
  );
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

  const alreadyActive = isSubscriberActive(existing, now);
  state.subscribers[tgId] = {
    telegramId: tgId,
    fullName,
    username,
    plan: existing?.plan || paidPlan,
    status: alreadyActive ? 'active' : 'pending',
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

  const approvalKey = linkedUserId || tgId;
  const prevAppr = state.pendingApprovals[approvalKey];
  const prevApprActive = Boolean(
    prevAppr?.isPremium &&
      (prevAppr.subscriptionEndDate === null ||
        (typeof prevAppr.subscriptionEndDate === 'number' && prevAppr.subscriptionEndDate > now)),
  );
  state.pendingApprovals[approvalKey] = {
    userId: approvalKey,
    telegramChatId: tgId,
    fullName,
    username,
    plan: prevAppr?.plan || paidPlan,
    days: prevAppr?.days || days,
    amountUzs: prevAppr?.amountUzs || PLAN_PRICES[paidPlan],
    status: 'pending',
    isPremium: alreadyActive || prevApprActive,
    subscriptionEndDate: alreadyActive
      ? (existing?.expiresAt ?? null)
      : (prevAppr?.subscriptionEndDate ?? null),
    receiptFileId: fileId,
    receiptNote: sanitizeString(msg.caption, 200) || 'Telegram orqali chek rasmi yuborildi',
    createdAt: prevAppr?.createdAt || now,
    updatedAt: now,
  };
  flushPersistAdminState();

  const saveRes = await savePaymentReceiptToFirestore({
    id: approvalKey,
    userId: approvalKey,
    telegramId: tgId,
    siteUserId: linkedUserId || undefined,
    fullName,
    username,
    contact: existing?.contact,
    tariff: prevAppr?.plan || paidPlan,
    days: prevAppr?.days || days,
    amount: prevAppr?.amountUzs || PLAN_PRICES[paidPlan],
    status: 'pending',
    fileId,
    receiptNote: state.pendingApprovals[approvalKey].receiptNote || '',
    source: 'telegram',
    hasInlineImage: false,
    expiresAt: state.pendingApprovals[approvalKey].subscriptionEndDate ?? null,
    createdAtMs: prevAppr?.createdAt || now,
    updatedAtMs: now,
  });
  if (!saveRes.ok && !saveRes.skipped) {
    console.error('[paymentReceipts] Webhook failed to persist receipt:', saveRes);
  }

  if (botToken) {
    await callTelegramApi(botToken, 'sendMessage', {
      chat_id: tgId,
      text: 'Chekingiz qabul qilindi! Administrator tekshirgandan so‘ng obunangiz avtomatik faollashtiriladi va sizga xabar yuboriladi.',
    }).catch((err: unknown) => {
      console.warn(`Failed to acknowledge receipt to user ${tgId}:`, err instanceof Error ? err.message : 'network error');
    });

    const adminIds = getAdminIdList(state);
    if (adminIds.length === 0) {
      console.warn('Telegram receipt saved, but no admin Telegram IDs are configured (TELEGRAM_ADMIN_IDS / botConfig.adminTelegramIds).');
      return true;
    }
    const activeApproval = state.pendingApprovals[approvalKey];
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

    const callbackKey = encodeCallbackUserKey(approvalKey);
    const replyMarkup = {
      inline_keyboard: [
        [
          { text: '✅ Tasdiqlash', callback_data: `approve_${callbackKey}_${targetDays}` },
          { text: '❌ Rad etish', callback_data: `reject_${callbackKey}` },
        ],
      ],
    };

    for (const aid of adminIds) {
      if (fileId) {
        if (hasPhoto) {
          const photoRes = await callTelegramApi(botToken, 'sendPhoto', {
            chat_id: aid,
            photo: fileId,
            caption: captionLines.join('\n').slice(0, 1000),
            reply_markup: replyMarkup,
          }).catch((err: unknown) => ({
            ok: false,
            status: 0,
            description: err instanceof Error ? err.message : 'network error',
          }));
          if (photoRes.ok) continue;
          console.warn(`Failed to forward receipt photo to admin ${aid}:`, photoRes.description || `HTTP ${photoRes.status}`);
        } else {
          const docRes = await callTelegramApi(botToken, 'sendDocument', {
            chat_id: aid,
            document: fileId,
            caption: captionLines.join('\n').slice(0, 1000),
            reply_markup: replyMarkup,
          }).catch((err: unknown) => ({
            ok: false,
            status: 0,
            description: err instanceof Error ? err.message : 'network error',
          }));
          if (docRes.ok) continue;
          console.warn(`Failed to forward receipt document to admin ${aid}:`, docRes.description || `HTTP ${docRes.status}`);
        }
      }
      const msgRes = await callTelegramApi(botToken, 'sendMessage', {
        chat_id: aid,
        text: captionLines.join('\n'),
        reply_markup: replyMarkup,
      }).catch((err: unknown) => ({
        ok: false,
        status: 0,
        description: err instanceof Error ? err.message : 'network error',
      }));
      if (!msgRes.ok) {
        console.warn(`Failed to forward receipt notification to admin ${aid}:`, msgRes.description || `HTTP ${msgRes.status}`);
      }
    }
  } else {
    console.warn('Telegram receipt saved, but botToken is empty.');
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
      const resolved = resolveActiveSubscriptionForTelegramId(state, tgId, Date.now());
      return res.json({
        ok: true,
        found: resolved.found,
        status: resolved.status,
        isPremium: resolved.isPremium,
        plan: resolved.isPremium ? 'pro' : 'start',
        subscriptionEndDate: resolved.subscriptionEndDate,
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
    const resolved = resolveActiveSubscriptionForSiteUser(state, userId, Date.now());
    return res.json({
      ok: true,
      found: resolved.found,
      status: resolved.status,
      isPremium: resolved.isPremium,
      plan: resolved.isPremium ? 'pro' : 'start',
      ...(resolved.days !== undefined ? { days: resolved.days } : {}),
      subscriptionEndDate: resolved.subscriptionEndDate,
      telegramChatId: resolved.telegramChatId,
      ...(resolved.approvedAt !== undefined ? { approvedAt: resolved.approvedAt } : {}),
    });
  });
}
