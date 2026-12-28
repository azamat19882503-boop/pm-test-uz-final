import {
  callTelegramApi,
  getAdminIdList,
  PLAN_PRICES,
  sanitizeString,
  schedulePersistAdminState,
  type AdminOperationalState,
  type SubPlan,
} from '../shared.js';
import {
  activateApprovedSubscription,
  buildPaymentDetailsText,
  formatAmountUzs,
  getSubPlanLabel,
  rejectPendingSubscription,
  resolveCallbackUserKey,
  sendSubTariffMenu,
  type PaidPlanDays,
} from './subscriptions.js';

export interface TelegramCallbackQueryLike {
  id: string;
  from?: { id?: number | string; first_name?: string; last_name?: string; username?: string };
  data?: string;
  message?: { chat?: { id?: number | string }; message_id?: number };
}

export async function handleApprovalCallbackQuery(
  cb: TelegramCallbackQueryLike,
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

export async function handleUserTariffCallbackQuery(
  cb: TelegramCallbackQueryLike,
  botToken: string,
  state: AdminOperationalState,
): Promise<boolean> {
  if (!cb.from?.id || !cb.data) return false;
  const tgId = String(cb.from.id).replace(/[^\d]/g, '');
  if (!/^\d{5,20}$/.test(tgId)) return false;

  const fullName =
    sanitizeString([cb.from.first_name, cb.from.last_name].filter(Boolean).join(' '), 80) ||
    `Foydalanuvchi ${tgId.slice(-4)}`;
  const username = sanitizeString(cb.from.username || '', 40)
    .replace(/^@+/, '')
    .replace(/[^A-Za-z0-9_]/g, '');

  if (cb.data === 'show_plans') {
    if (botToken) {
      await sendSubTariffMenu(botToken, tgId, 'Obuna tarifini tanlang:');
      await callTelegramApi(botToken, 'answerCallbackQuery', {
        callback_query_id: String(cb.id),
      }).catch(() => undefined);
    }
    return true;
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
    if (botToken) {
      await callTelegramApi(botToken, 'sendMessage', {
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
      await callTelegramApi(botToken, 'answerCallbackQuery', {
        callback_query_id: String(cb.id),
      }).catch(() => undefined);
    }
    return true;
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
    if (botToken) {
      await callTelegramApi(botToken, 'sendMessage', {
        chat_id: tgId,
        text: buildPaymentDetailsText(plan, state),
        parse_mode: 'HTML',
        reply_markup: {
          inline_keyboard: [
            [{ text: '🧾 Chek yuborish', callback_data: `receipt_info:${plan}` }],
            [{ text: '⬅️ Boshqa tarif tanlash', callback_data: 'show_plans' }],
          ],
        },
      }).catch(() => undefined);
      await callTelegramApi(botToken, 'answerCallbackQuery', {
        callback_query_id: String(cb.id),
      }).catch(() => undefined);
    }
    return true;
  }

  const receiptInfoMatch = String(cb.data).match(/^receipt_info:(1d|30d|90d|180d|365d)$/);
  if (receiptInfoMatch) {
    if (botToken) {
      await callTelegramApi(botToken, 'sendMessage', {
        chat_id: tgId,
        text: 'To‘lov cheki skrinshotini (rasmini) shu chatga oddiy rasm sifatida yuboring. Administrator tekshirgach, obunangiz faollashtiriladi va sizga kirish kodi yuboriladi.',
      }).catch(() => undefined);
      await callTelegramApi(botToken, 'answerCallbackQuery', {
        callback_query_id: String(cb.id),
      }).catch(() => undefined);
    }
    return true;
  }

  return false;
}
