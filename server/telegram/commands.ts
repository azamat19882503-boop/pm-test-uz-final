import crypto from 'crypto';
import type { Request, Response } from 'express';
import {
  awaitPendingStateWrites,
  callTelegramApi,
  flushPersistAdminState,
  getAdminIdList,
  hasRemoteStateBackend,
  hydrateAdminStateFromRemote,
  loadAdminState,
  PLAN_PRICES,
  resolvePublicOrigin,
  sanitizeString,
  schedulePersistAdminState,
} from '../shared.js';
import {
  approvePendingTelegramLogin,
  buildTelegramWebAppLaunchUrl,
  verifyTelegramWebhookSecret,
} from './authHelpers.js';
import { handleApprovalCallbackQuery, handleUserTariffCallbackQuery } from './callbacks.js';
import {
  handleReceiptPhotoMessage,
  handleSubStartDeepLink,
  isSubscriberActive,
  resetChatMenuButtonToDefault,
  sendSubTariffMenu,
} from './subscriptions.js';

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
    document?: { file_id?: string; mime_type?: string; file_name?: string };
  };
}

/**
 * Processes a single Telegram Update payload for the PM-Ustoz subscription bot.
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
        webAppUrl,
      );
      if (approvalHandled) return;

      await handleUserTariffCallbackQuery(
        {
          id: String(cb.id),
          from: cb.from,
          data: cb.data,
          message: cb.message,
        },
        subToken,
        state,
      );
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
        const currentSub = state.subscribers[tgId];
        const hasActiveSub = isSubscriberActive(currentSub, now);
        if (!hasActiveSub) {
          await resetChatMenuButtonToDefault(subToken, tgId);
        }

        if (!currentSub?.contact) {
          await callTelegramApi(subToken, 'sendMessage', {
            chat_id: tgId,
            text: loginApproved
              ? `Assalomu alaykum, ${fullName}!\nSaytga kirishingiz tasdiqlandi. Davom etish va obuna tariflarini ko‘rish uchun avval kontaktingizni ulashing:`
              : `Assalomu alaykum, ${fullName}!\nPM-Ustoz obuna tariflarini ko‘rish uchun avval kontaktingizni ulashing:`,
            reply_markup: {
              keyboard: [[{ text: '📞 Kontakt ulashish', request_contact: true }]],
              resize_keyboard: true,
              one_time_keyboard: true,
            },
          }).catch(() => undefined);
          return;
        }

        if (loginApproved) {
          const canOpenWebApp = hasActiveSub && Boolean(webAppUrl);
          const launchUrl = canOpenWebApp
            ? buildTelegramWebAppLaunchUrl(webAppUrl, tgId, currentSub?.expiresAt ?? null, {
                proGrant: true,
                displayName: fullName,
                botToken: subToken,
              })
            : webAppUrl;
          await callTelegramApi(subToken, 'sendMessage', {
            chat_id: tgId,
            text: canOpenWebApp
              ? `Assalomu alaykum, ${fullName}!\nSaytga kirishingiz tasdiqlandi — endi brauzerga qaytishingiz yoki quyidagi tugma orqali testlarni shu yerning o‘zida ochishingiz mumkin!`
              : `Assalomu alaykum, ${fullName}!\nSaytga kirishingiz tasdiqlandi — endi brauzerga qaytishingiz mumkin.`,
            ...(canOpenWebApp
              ? {
                  reply_markup: {
                    inline_keyboard: [[{ text: '🚀 Testlarni boshlash', web_app: { url: launchUrl } }]],
                  },
                }
              : {}),
          }).catch(() => undefined);
        }

        await sendSubTariffMenu(
          subToken,
          tgId,
          loginApproved
            ? 'Obuna tariflaridan birini tanlang:'
            : `Assalomu alaykum, ${fullName}!\nQuyidagi obuna tariflaridan birini tanlang:`,
        );
      }
      return;
    }

    const docMime = String(msg.document?.mime_type || '').toLowerCase();
    const isReceiptDocument = Boolean(
      msg.document?.file_id && (docMime.startsWith('image/') || docMime === 'application/pdf'),
    );
    if ((Array.isArray(msg.photo) && msg.photo.length > 0) || isReceiptDocument) {
      await handleReceiptPhotoMessage(msg, subToken, state);
    }
  } finally {
    // Flush and await so serverless functions (Vercel) persist changes to remote-kv before freezing
    flushPersistAdminState();
    await awaitPendingStateWrites().catch(() => undefined);
  }
}

export async function handleAdminWebhookPost(req: Request, res: Response): Promise<Response> {
  if (!verifyTelegramWebhookSecret(req.headers['x-telegram-bot-api-secret-token'])) {
    return res.status(401).json({ ok: false, error: 'Invalid webhook secret.' });
  }
  const adminToken = (process.env.TELEGRAM_BOT_TOKEN || '').trim();
  if (hasRemoteStateBackend()) {
    await hydrateAdminStateFromRemote(true);
  }
  const state = loadAdminState();
  const finishOk = async () => {
    flushPersistAdminState();
    await awaitPendingStateWrites().catch(() => undefined);
    return res.json({ ok: true });
  };
  try {
    const cb = req.body?.callback_query;
    if (cb && cb.from?.id && cb.data) {
      const approvalHandled = await handleApprovalCallbackQuery(
        cb,
        adminToken,
        state,
        resolvePublicOrigin(req),
      );
      if (!approvalHandled) {
        await handleUserTariffCallbackQuery(cb, adminToken, state);
      }
      return await finishOk();
    }
    const msg = req.body?.message;
    if (!msg) return await finishOk();
    const fromName =
      sanitizeString([msg.from?.first_name, msg.from?.last_name].filter(Boolean).join(' '), 60) || 'Telegram';
    const chatId = msg.chat?.id ? String(msg.chat.id) : '';
    const senderId = String(msg.from?.id ?? '').replace(/[^\d]/g, '');
    const isAdminCaller = Boolean(senderId && getAdminIdList(state).includes(senderId));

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
      return await finishOk();
    }

    if (msg.contact && msg.contact.phone_number && !isAdminCaller && senderId && /^\d{5,20}$/.test(senderId)) {
      if (!msg.contact.user_id || String(msg.contact.user_id) === senderId) {
        const phone = sanitizeString(String(msg.contact.phone_number).replace(/[^\d+\s-]/g, ''), 24);
        const username = sanitizeString(msg.from?.username || '', 40)
          .replace(/^@+/, '')
          .replace(/[^A-Za-z0-9_]/g, '');
        const existing = state.subscribers[senderId];
        const now = Date.now();
        state.subscribers[senderId] = {
          telegramId: senderId,
          fullName: fromName,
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
        if (adminToken) {
          await callTelegramApi(adminToken, 'sendMessage', {
            chat_id: senderId,
            text: `Rahmat, ${fromName}! Kontaktingiz qabul qilindi.`,
            reply_markup: { remove_keyboard: true },
          }).catch(() => undefined);
          await sendSubTariffMenu(adminToken, senderId, 'Quyidagi obuna tariflaridan birini tanlang:');
        }
      }
      return await finishOk();
    }

    const docMime = String(msg.document?.mime_type || '').toLowerCase();
    const isReceiptDocument = Boolean(
      msg.document?.file_id && (docMime.startsWith('image/') || docMime === 'application/pdf'),
    );
    const hasPhoto = Array.isArray(msg.photo) && msg.photo.length > 0;

    // Route photos/PDFs from non-admin users to receipt processing so single-bot setups never drop receipts
    if (!isAdminCaller && (hasPhoto || isReceiptDocument)) {
      await handleReceiptPhotoMessage(msg, adminToken, state);
      return await finishOk();
    }

    const text = sanitizeString(msg.text || msg.caption, 600);
    if (text.startsWith('/start') && adminToken && chatId) {
      const subHandled = await handleSubStartDeepLink(text, msg.from || {}, adminToken, state);
      if (subHandled) return await finishOk();
      const webAppUrl = resolvePublicOrigin(req);
      const loginApproved = approvePendingTelegramLogin(text, msg.from);
      const hasActiveSub = isSubscriberActive(state.subscribers[chatId]);
      const canShowWebApp = Boolean(webAppUrl && (isAdminCaller || hasActiveSub));
      if (!canShowWebApp) {
        await resetChatMenuButtonToDefault(adminToken, chatId);
      }
      const launchUrl = canShowWebApp
        ? buildTelegramWebAppLaunchUrl(
            webAppUrl,
            chatId,
            state.subscribers[chatId]?.expiresAt ?? null,
            {
              proGrant: hasActiveSub,
              displayName: fromName,
              botToken: adminToken,
            },
          )
        : webAppUrl;
      const replyMarkup = canShowWebApp
        ? {
            inline_keyboard: [[{ text: '🚀 Testlarni boshlash', web_app: { url: launchUrl } }]],
          }
        : undefined;
      const welcomeText = loginApproved
        ? canShowWebApp
          ? `Salom, ${fromName}! Brauzerdagi PM-Ustoz kirishingiz tasdiqlandi. Quyidagi tugma orqali saytni Telegram ichida ham ochishingiz mumkin:`
          : `Salom, ${fromName}! Brauzerdagi PM-Ustoz kirishingiz tasdiqlandi.`
        : canShowWebApp
          ? `Salom, ${fromName}! PM-Ustoz platformasini ochish uchun quyidagi tugmani bosing.\n\nShuningdek, menga istalgan Quiz yoki matnli savolni forward qilsangiz, u avtomatik Admin paneldagi "Telegramdan kelganlar" qoralamalariga tushadi.`
          : `Salom, ${fromName}! To‘lov cheki skrinshotini shu yerga yuboring yoki savol matnini forward qiling.`;
      callTelegramApi(adminToken, 'sendMessage', {
        chat_id: chatId,
        text: welcomeText,
        ...(replyMarkup ? { reply_markup: replyMarkup } : {}),
      }).catch(() => undefined);
      return await finishOk();
    }

    if (text.length >= 10 && !text.startsWith('/')) {
      state.drafts.push({
        id: `drf_${Date.now()}_${crypto.randomBytes(2).toString('hex')}`,
        source: hasPhoto ? 'photo' : 'text',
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
    return await finishOk();
  } finally {
    flushPersistAdminState();
    await awaitPendingStateWrites().catch(() => undefined);
  }
}
