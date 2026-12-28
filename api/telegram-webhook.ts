import crypto from 'crypto';
import fs from 'fs';

const ADMIN_STATE_FILE = '/tmp/pm_mentis_admin_state.json';
const MAX_BODY_BYTES = 1_048_576; // 1 MB cap for Telegram Update payloads

type SubPlan = '1d' | '30d' | '90d' | '180d' | '365d' | 'unlimited';
type PaidPlanId = '30d' | '90d' | '180d' | '365d';
type PaidPlanDays = 30 | 90 | 180 | 365;

const PLAN_PRICES: Record<SubPlan, number> = {
  '1d': 5000,
  '30d': 49000,
  '90d': 119000,
  '180d': 199000,
  '365d': 299000,
  unlimited: 0,
};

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

function sanitizeString(value: unknown, maxLen: number): string {
  if (typeof value !== 'string') return '';
  return value.trim().slice(0, maxLen);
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

function generateAccessCode(): string {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  const bytes = crypto.randomBytes(6);
  let out = '';
  for (let i = 0; i < 6; i += 1) {
    out += chars[bytes[i] % chars.length];
  }
  return `PM-${out}`;
}

function normalizePaidPlan(raw: string): PaidPlanId | null {
  const lower = raw.trim().toLowerCase();
  if (lower === '30d' || lower === '1m' || lower === 'monthly') return '30d';
  if (lower === '90d' || lower === '3m' || lower === 'quarterly') return '90d';
  if (lower === '180d' || lower === '6m' || lower === 'halfyear') return '180d';
  if (lower === '365d' || lower === '1y' || lower === 'yearly') return '365d';
  return null;
}

function loadState(): Record<string, any> {
  try {
    if (fs.existsSync(ADMIN_STATE_FILE)) {
      const parsed = JSON.parse(fs.readFileSync(ADMIN_STATE_FILE, 'utf8'));
      if (parsed && typeof parsed === 'object') {
        parsed.subscribers = parsed.subscribers && typeof parsed.subscribers === 'object' ? parsed.subscribers : {};
        parsed.pendingApprovals =
          parsed.pendingApprovals && typeof parsed.pendingApprovals === 'object' ? parsed.pendingApprovals : {};
        parsed.telegramLinks =
          parsed.telegramLinks && typeof parsed.telegramLinks === 'object' ? parsed.telegramLinks : {};
        parsed.botConfig = parsed.botConfig && typeof parsed.botConfig === 'object' ? parsed.botConfig : {};
        return parsed;
      }
    }
  } catch (err) {
    console.warn('Could not load webhook state:', err);
  }
  return {
    trafficEvents: [],
    visitors: {},
    examAttempts: [],
    drafts: [],
    subscribers: {},
    pendingApprovals: {},
    telegramLinks: {},
    botConfig: {},
  };
}

function saveState(state: Record<string, any>): void {
  try {
    const tmpPath = `${ADMIN_STATE_FILE}.tmp`;
    fs.writeFileSync(tmpPath, JSON.stringify(state), 'utf8');
    fs.renameSync(tmpPath, ADMIN_STATE_FILE);
  } catch (err) {
    console.warn('Could not persist webhook state:', err);
  }
}

function getAdminIdList(state: Record<string, any>): string[] {
  const combined = [
    process.env.ADMIN_TELEGRAM_ID || '',
    process.env.TELEGRAM_ADMIN_IDS || '',
    typeof state.botConfig?.adminTelegramIds === 'string' ? state.botConfig.adminTelegramIds : '',
  ].join(',');
  const ids = combined
    .split(/[,\s]+/)
    .map((s) => s.trim())
    .filter((s) => /^\d{5,20}$/.test(s));
  return Array.from(new Set(ids));
}

function getPaymentCardNumber(state: Record<string, any>): string {
  const fromEnv = sanitizeString((process.env.PAYMENT_CARD_NUMBER || '').replace(/[^\d\s]/g, ''), 24);
  if (fromEnv) return fromEnv;
  return sanitizeString(state.botConfig?.cardNumber || '', 24);
}

function getPaymentCardHolder(state: Record<string, any>): string {
  const fromEnv = sanitizeString(process.env.PAYMENT_CARD_HOLDER || '', 80);
  if (fromEnv) return fromEnv;
  return sanitizeString(state.botConfig?.cardHolder || '', 80);
}

function getSubPlanLabel(plan: SubPlan): string {
  if (plan === '30d' || plan === '90d' || plan === '180d' || plan === '365d') {
    return PLAN_LABELS_UZ[plan];
  }
  if (plan === '1d') return '1 kunlik obuna (1 kun)';
  return 'Obuna';
}

function buildPaymentDetailsText(plan: SubPlan, state: Record<string, any>): string {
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
    '💳 To‘lov ma’lumotlari',
    '',
    `📦 Tanlangan tarif: ${planLabel}`,
    `💰 To‘lov summasi: ${formatAmountUzs(PLAN_PRICES[plan])}`,
    ...cardLines,
    '',
    'To‘lovni amalga oshirgach, chek rasmini (skrinshotini) shu yerga rasm sifatida yuboring.',
  ].join('\n');
}

function verifyWebhookSecret(headerValue: unknown): boolean {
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

async function callTelegramApi(
  token: string,
  method: string,
  payload: Record<string, unknown>,
): Promise<{ ok: boolean; status: number; description?: string }> {
  if (!token) return { ok: false, status: 503, description: 'TELEGRAM_BOT_TOKEN sozlanmagan' };
  const res = await fetch(`https://api.telegram.org/bot${token}/${method}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
    signal: AbortSignal.timeout(9000),
  });
  const body = (await res.json().catch(() => ({}))) as { ok?: boolean; description?: string };
  return {
    ok: res.ok && body.ok === true,
    status: res.status,
    description: typeof body.description === 'string' ? body.description.slice(0, 180) : undefined,
  };
}

function encodeCallbackKey(key: string): string {
  if (key.length <= 44 && /^[A-Za-z0-9_-]+$/.test(key)) return key;
  return `k${crypto.createHash('sha256').update(key).digest('hex').slice(0, 12)}`;
}

function resolveCallbackKey(rawKey: string, state: Record<string, any>): string {
  if (state.pendingApprovals[rawKey] || state.telegramLinks[rawKey]) return rawKey;
  if (/^k[a-f0-9]{12}$/.test(rawKey)) {
    for (const uid of Object.keys(state.pendingApprovals)) {
      if (encodeCallbackKey(uid) === rawKey) return uid;
    }
  }
  return rawKey;
}

async function sendTariffMenu(token: string, chatId: string, text: string): Promise<void> {
  await callTelegramApi(token, 'sendMessage', {
    chat_id: chatId,
    text,
    reply_markup: { inline_keyboard: SUB_TARIFF_BUTTONS },
  }).catch(() => undefined);
}

async function sendJson(res: any, statusCode: number, payload: unknown): Promise<void> {
  if (typeof res.status === 'function' && typeof res.json === 'function') {
    const next = res.status(statusCode);
    if (next && typeof next.json === 'function') {
      next.json(payload);
      return;
    }
  }
  res.statusCode = statusCode;
  if (typeof res.setHeader === 'function') {
    res.setHeader('Content-Type', 'application/json; charset=utf-8');
  }
  res.end(JSON.stringify(payload));
}

async function readRawBody(req: any): Promise<string> {
  if (typeof req.on !== 'function') return '';
  return new Promise<string>((resolve, reject) => {
    const chunks: Buffer[] = [];
    let totalBytes = 0;
    let settled = false;

    req.on('data', (chunk: unknown) => {
      if (settled) return;
      const buf = Buffer.isBuffer(chunk) ? chunk : Buffer.from(String(chunk), 'utf8');
      totalBytes += buf.length;
      if (totalBytes > MAX_BODY_BYTES) {
        settled = true;
        reject(new Error('PAYLOAD_TOO_LARGE'));
        return;
      }
      chunks.push(buf);
    });
    req.on('end', () => {
      if (settled) return;
      settled = true;
      resolve(Buffer.concat(chunks).toString('utf8'));
    });
    req.on('error', (err: unknown) => {
      if (settled) return;
      settled = true;
      reject(err instanceof Error ? err : new Error('READ_ERROR'));
    });
  });
}

async function parseBody(req: any): Promise<Record<string, any> | null> {
  let candidate: unknown = req.body;
  if (candidate === undefined || candidate === null) {
    const raw = await readRawBody(req);
    if (!raw.trim()) return null;
    candidate = JSON.parse(raw);
  } else if (typeof candidate === 'string') {
    if (!candidate.trim()) return null;
    candidate = JSON.parse(candidate);
  } else if (Buffer.isBuffer(candidate)) {
    const str = candidate.toString('utf8');
    if (!str.trim()) return null;
    candidate = JSON.parse(str);
  }
  if (!candidate || typeof candidate !== 'object' || Array.isArray(candidate)) {
    return null;
  }
  return candidate as Record<string, any>;
}

/**
 * Self-contained Vercel Serverless Function for `/api/telegram-webhook`.
 * Handles:
 * - GET health check -> `{ ok: true, status: 'Telegram webhook is working!' }`
 * - POST Telegram updates:
 *   - `/start` (regular start & `sub_<uid>_<plan>` deep links)
 *   - Contact sharing (`message.contact`, verified as caller's own contact)
 *   - 3 subscription tariff buttons (`plan:30d`, `plan:90d`, `plan:180d`) + `show_plans`
 *   - Payment receipt photo (`message.photo`) forwarded to admins with inline buttons
 *   - Admin approval / rejection callbacks (`approve_<key>_<days>`, `reject_<key>`, `noop`)
 */
export default async function handler(req: any, res: any): Promise<any> {
  if (typeof res.setHeader === 'function') {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Cache-Control', 'no-store');
  }

  const method = String(req?.method || 'GET').toUpperCase();

  if (method === 'GET') {
    return sendJson(res, 200, { ok: true, status: 'Telegram webhook is working!' });
  }

  if (method !== 'POST') {
    if (typeof res.setHeader === 'function') res.setHeader('Allow', 'GET, POST');
    return sendJson(res, 405, { ok: false, error: 'Method not allowed. Use GET or POST.' });
  }

  if (!verifyWebhookSecret(req?.headers?.['x-telegram-bot-api-secret-token'])) {
    return sendJson(res, 401, { ok: false, error: 'Invalid webhook secret.' });
  }

  let update: Record<string, any> | null = null;
  try {
    update = await parseBody(req);
  } catch (err) {
    if (err instanceof Error && err.message === 'PAYLOAD_TOO_LARGE') {
      return sendJson(res, 413, { ok: false, error: 'Payload too large.' });
    }
    return sendJson(res, 400, { ok: false, error: 'Invalid JSON body.' });
  }

  if (!update) {
    return sendJson(res, 400, { ok: false, error: 'Telegram update object is required.' });
  }

  const botToken = (process.env.TELEGRAM_BOT_TOKEN || process.env.TELEGRAM_SUB_BOT_TOKEN || '').trim();
  const state = loadState();

  try {
    // 1. Callback queries (tariff selection & admin approval buttons)
    const cb = update.callback_query;
    if (cb && cb.id && cb.from?.id && cb.data) {
      const cbData = String(cb.data);
      const cbId = String(cb.id);

      if (cbData === 'noop') {
        await callTelegramApi(botToken, 'answerCallbackQuery', { callback_query_id: cbId }).catch(() => undefined);
        return sendJson(res, 200, { ok: true });
      }

      // Admin approve / reject callback
      const approveMatch = cbData.match(/^approve_([A-Za-z0-9_-]{1,50})_(30|90|180|365)$/);
      const rejectMatch = cbData.match(/^reject_([A-Za-z0-9_-]{1,50})$/);
      if (approveMatch || rejectMatch) {
        const callerId = String(cb.from.id).replace(/[^\d]/g, '');
        const adminIds = getAdminIdList(state);
        if (!callerId || !adminIds.includes(callerId)) {
          await callTelegramApi(botToken, 'answerCallbackQuery', {
            callback_query_id: cbId,
            text: 'Ruxsat berilmadi: bu amal faqat administrator uchun.',
            show_alert: true,
          }).catch(() => undefined);
          return sendJson(res, 200, { ok: true });
        }

        const rawKey = approveMatch ? approveMatch[1] : rejectMatch![1];
        const isDirectTgKey = rawKey.startsWith('tg_');
        const directTgId = isDirectTgKey ? rawKey.slice(3).replace(/[^\d]/g, '') : '';
        const userId = isDirectTgKey ? '' : resolveCallbackKey(rawKey, state);
        const now = Date.now();

        if (approveMatch) {
          const days = Number(approveMatch[2]) as PaidPlanDays;
          const plan: PaidPlanId = days === 365 ? '365d' : days === 180 ? '180d' : days === 90 ? '90d' : '30d';
          const appr = userId ? state.pendingApprovals[userId] : undefined;
          const link = userId ? state.telegramLinks[userId] : undefined;
          const targetTgId = directTgId || appr?.telegramChatId || link?.telegramChatId || '';

          if (!targetTgId && !appr && !link) {
            await callTelegramApi(botToken, 'answerCallbackQuery', {
              callback_query_id: cbId,
              text: 'Foydalanuvchi topilmadi.',
            }).catch(() => undefined);
            return sendJson(res, 200, { ok: true });
          }

          const existingSub = targetTgId ? state.subscribers[targetTgId] : undefined;
          const existingEnd =
            appr?.subscriptionEndDate && appr.subscriptionEndDate > now
              ? appr.subscriptionEndDate
              : existingSub?.expiresAt && existingSub.expiresAt > now
                ? existingSub.expiresAt
                : now;
          const subscriptionEndDate = existingEnd + days * 24 * 60 * 60 * 1000;
          const fullName =
            appr?.fullName || link?.fullName || existingSub?.fullName || `Foydalanuvchi ${targetTgId.slice(-4)}`;
          const username = appr?.username || link?.username || existingSub?.username || '';
          const accessCode = existingSub?.accessCode || generateAccessCode();

          if (userId) {
            state.pendingApprovals[userId] = {
              userId,
              telegramChatId: targetTgId,
              fullName,
              username,
              plan,
              days,
              amountUzs: PLAN_PRICES[plan],
              status: 'approved',
              isPremium: true,
              subscriptionEndDate,
              receiptFileId: appr?.receiptFileId || existingSub?.receiptFileId,
              receiptNote: appr?.receiptNote || existingSub?.receiptNote || `${days} kunlik obuna tasdiqlandi`,
              approvedAt: now,
              approvedBy: callerId,
              createdAt: appr?.createdAt || now,
              updatedAt: now,
            };
          }

          if (targetTgId) {
            state.subscribers[targetTgId] = {
              telegramId: targetTgId,
              fullName,
              username,
              plan,
              status: 'active',
              amountUzs: PLAN_PRICES[plan],
              createdAt: existingSub?.createdAt || now,
              updatedAt: now,
              expiresAt: subscriptionEndDate,
              accessCode,
              deviceLabel: existingSub?.deviceLabel || '',
              receiptNote: existingSub?.receiptNote || 'Tasdiqlandi',
              receiptFileId: appr?.receiptFileId || existingSub?.receiptFileId,
              source: 'telegram',
              contact: existingSub?.contact,
              siteUserId: userId || existingSub?.siteUserId,
              discountEligible: false,
            };
          }
          saveState(state);

          if (targetTgId && /^\d{5,20}$/.test(targetTgId)) {
            await callTelegramApi(botToken, 'sendMessage', {
              chat_id: targetTgId,
              text: [
                'Tabriklaymiz! Obunangiz muvaffaqiyatli faollashtirildi.',
                `Tarif: ${PLAN_LABELS_UZ[plan]}`,
                `Kirish kodingiz: ${accessCode}`,
                `Amal qilish muddati: ${formatDateUz(subscriptionEndDate)} gacha.`,
                '',
                'Endi pm-test.uz saytiga kirib barcha testlardan foydalanishingiz mumkin!',
              ].join('\n'),
            }).catch(() => undefined);
          }

          await callTelegramApi(botToken, 'answerCallbackQuery', {
            callback_query_id: cbId,
            text: `✅ Obuna ${days} kunga faollashtirildi!`,
          }).catch(() => undefined);

          if (cb.message?.chat?.id && cb.message?.message_id) {
            await callTelegramApi(botToken, 'editMessageReplyMarkup', {
              chat_id: cb.message.chat.id,
              message_id: cb.message.message_id,
              reply_markup: { inline_keyboard: [[{ text: '✅ Tasdiqlandi', callback_data: 'noop' }]] },
            }).catch(() => undefined);
          }
          return sendJson(res, 200, { ok: true });
        }

        // Reject branch
        const appr = userId ? state.pendingApprovals[userId] : undefined;
        const link = userId ? state.telegramLinks[userId] : undefined;
        const targetTgId = directTgId || appr?.telegramChatId || link?.telegramChatId || '';

        if (userId && (appr || link)) {
          state.pendingApprovals[userId] = {
            ...(appr || {}),
            userId,
            telegramChatId: targetTgId,
            status: 'rejected',
            isPremium: false,
            approvedAt: now,
            approvedBy: callerId,
            updatedAt: now,
          };
        }
        if (targetTgId && state.subscribers[targetTgId]) {
          state.subscribers[targetTgId].status = 'expired';
          state.subscribers[targetTgId].updatedAt = now;
        }
        saveState(state);

        if (targetTgId && /^\d{5,20}$/.test(targetTgId)) {
          await callTelegramApi(botToken, 'sendMessage', {
            chat_id: targetTgId,
            text: 'Kechirasiz, yuborilgan to‘lov chekini tasdiqlab bo‘lmadi. Iltimos, aniqroq skrinshot yuboring yoki administrator bilan bog‘laning.',
          }).catch(() => undefined);
        }

        await callTelegramApi(botToken, 'answerCallbackQuery', {
          callback_query_id: cbId,
          text: '❌ To‘lov cheki rad etildi.',
        }).catch(() => undefined);

        if (cb.message?.chat?.id && cb.message?.message_id) {
          await callTelegramApi(botToken, 'editMessageReplyMarkup', {
            chat_id: cb.message.chat.id,
            message_id: cb.message.message_id,
            reply_markup: { inline_keyboard: [[{ text: '❌ Rad etildi', callback_data: 'noop' }]] },
          }).catch(() => undefined);
        }
        return sendJson(res, 200, { ok: true });
      }

      // User tariff callbacks
      const tgId = String(cb.from.id).replace(/[^\d]/g, '');
      if (!/^\d{5,20}$/.test(tgId)) return sendJson(res, 200, { ok: true });
      const fullName =
        sanitizeString([cb.from.first_name, cb.from.last_name].filter(Boolean).join(' '), 80) ||
        `Foydalanuvchi ${tgId.slice(-4)}`;
      const username = sanitizeString(cb.from.username || '', 40)
        .replace(/^@+/, '')
        .replace(/[^A-Za-z0-9_]/g, '');

      if (cbData === 'show_plans') {
        await sendTariffMenu(botToken, tgId, 'Obuna tarifini tanlang:');
        await callTelegramApi(botToken, 'answerCallbackQuery', { callback_query_id: cbId }).catch(() => undefined);
        return sendJson(res, 200, { ok: true });
      }

      const planMatch = cbData.match(/^plan:(1d|30d|90d|180d|365d)$/);
      if (planMatch) {
        const plan = planMatch[1] as SubPlan;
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
          receiptNote: `${planLabel} tanlandi, to‘lovga o‘tish kutilmoqda`,
          contact: existing?.contact,
          siteUserId: existing?.siteUserId,
          discountEligible: true,
        };
        saveState(state);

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
        await callTelegramApi(botToken, 'answerCallbackQuery', { callback_query_id: cbId }).catch(() => undefined);
        return sendJson(res, 200, { ok: true });
      }

      const payMatch = cbData.match(/^pay:(1d|30d|90d|180d|365d)$/);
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
        saveState(state);

        await callTelegramApi(botToken, 'sendMessage', {
          chat_id: tgId,
          text: buildPaymentDetailsText(plan, state),
          reply_markup: {
            inline_keyboard: [
              [{ text: '🧾 Chek yuborish', callback_data: `receipt_info:${plan}` }],
              [{ text: '⬅️ Boshqa tarif tanlash', callback_data: 'show_plans' }],
            ],
          },
        }).catch(() => undefined);
        await callTelegramApi(botToken, 'answerCallbackQuery', { callback_query_id: cbId }).catch(() => undefined);
        return sendJson(res, 200, { ok: true });
      }

      const receiptInfoMatch = cbData.match(/^receipt_info:(1d|30d|90d|180d|365d)$/);
      if (receiptInfoMatch) {
        await callTelegramApi(botToken, 'sendMessage', {
          chat_id: tgId,
          text: 'To‘lov cheki skrinshotini (rasmini) shu chatga oddiy rasm sifatida yuboring. Administrator tekshirgach, obunangiz faollashtiriladi va sizga kirish kodi yuboriladi.',
        }).catch(() => undefined);
        await callTelegramApi(botToken, 'answerCallbackQuery', { callback_query_id: cbId }).catch(() => undefined);
        return sendJson(res, 200, { ok: true });
      }
      return sendJson(res, 200, { ok: true });
    }

    // 2. Messages (`/start`, contact sharing, receipt photo)
    const msg = update.message;
    if (!msg || !msg.from?.id) return sendJson(res, 200, { ok: true });

    const tgId = String(msg.from.id).replace(/[^\d]/g, '');
    if (!/^\d{5,20}$/.test(tgId)) return sendJson(res, 200, { ok: true });
    const fullName =
      sanitizeString([msg.from.first_name, msg.from.last_name].filter(Boolean).join(' '), 80) ||
      `Foydalanuvchi ${tgId.slice(-4)}`;
    const username = sanitizeString(msg.from.username || '', 40)
      .replace(/^@+/, '')
      .replace(/[^A-Za-z0-9_]/g, '');
    const now = Date.now();

    // 2a. Contact sharing
    if (msg.contact && msg.contact.phone_number) {
      if (msg.contact.user_id && String(msg.contact.user_id) !== tgId) {
        await callTelegramApi(botToken, 'sendMessage', {
          chat_id: tgId,
          text: 'Iltimos, quyidagi tugma orqali o‘zingizning kontaktingizni ulashing.',
          reply_markup: {
            keyboard: [[{ text: '📞 Kontakt ulashish', request_contact: true }]],
            resize_keyboard: true,
            one_time_keyboard: true,
          },
        }).catch(() => undefined);
        return sendJson(res, 200, { ok: true });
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
        source: existing?.source || 'telegram',
        contact: phone,
        siteUserId: existing?.siteUserId,
        discountEligible: existing?.discountEligible ?? true,
      };
      saveState(state);

      await callTelegramApi(botToken, 'sendMessage', {
        chat_id: tgId,
        text: `Rahmat, ${fullName}! Kontaktingiz qabul qilindi.`,
        reply_markup: { remove_keyboard: true },
      }).catch(() => undefined);
      await sendTariffMenu(botToken, tgId, 'Quyidagi obuna tariflaridan birini tanlang:');
      return sendJson(res, 200, { ok: true });
    }

    // 2b. `/start` command (including `sub_<uid>_<plan>` deep link)
    const rawText = typeof msg.text === 'string' ? msg.text.trim() : '';
    if (rawText.startsWith('/start')) {
      const subMatch = rawText.match(
        /^\/start(?:@[A-Za-z0-9_]+)?\s+sub_([A-Za-z0-9_-]{1,128})_(30d|90d|180d|365d|1m|3m|6m|1y|monthly|quarterly|halfyear|yearly)\b/i,
      );
      if (subMatch) {
        const userId = subMatch[1];
        const plan = normalizePaidPlan(subMatch[2]);
        if (plan) {
          const days = PLAN_DAYS_PAID[plan];
          const amountUzs = PLAN_PRICES[plan];
          state.telegramLinks[userId] = { userId, telegramChatId: tgId, fullName, username, linkedAt: now };
          const prevAppr = state.pendingApprovals[userId];
          state.pendingApprovals[userId] = {
            userId,
            telegramChatId: tgId,
            fullName,
            username,
            plan,
            days,
            amountUzs,
            status: 'pending',
            isPremium: Boolean(prevAppr?.isPremium && prevAppr.subscriptionEndDate && prevAppr.subscriptionEndDate > now),
            subscriptionEndDate: prevAppr?.subscriptionEndDate ?? null,
            receiptFileId: prevAppr?.receiptFileId,
            receiptNote: `${PLAN_LABELS_UZ[plan]} tanlandi, chek kutilmoqda`,
            createdAt: prevAppr?.createdAt || now,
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
            contact: existingSub?.contact,
            siteUserId: userId,
            discountEligible: false,
          };
          saveState(state);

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
          return sendJson(res, 200, { ok: true });
        }
      }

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
        saveState(state);
      }

      if (state.subscribers[tgId]?.contact) {
        await sendTariffMenu(botToken, tgId, `Assalomu alaykum, ${fullName}!\nQuyidagi obuna tariflaridan birini tanlang:`);
      } else {
        await callTelegramApi(botToken, 'sendMessage', {
          chat_id: tgId,
          text: `Assalomu alaykum, ${fullName}!\nPM-Ustoz obuna tariflarini ko‘rish uchun avval kontaktingizni ulashing:`,
          reply_markup: {
            keyboard: [[{ text: '📞 Kontakt ulashish', request_contact: true }]],
            resize_keyboard: true,
            one_time_keyboard: true,
          },
        }).catch(() => undefined);
      }
      return sendJson(res, 200, { ok: true });
    }

    // 2c. Payment receipt photo
    if (Array.isArray(msg.photo) && msg.photo.length > 0) {
      const biggest = msg.photo[msg.photo.length - 1];
      const fileId = sanitizeString(biggest?.file_id, 180);
      const existing = state.subscribers[tgId];

      let linkedUserId = existing?.siteUserId || '';
      if (!linkedUserId) {
        const matched = Object.values(state.telegramLinks).find((l: any) => l?.telegramChatId === tgId) as
          | { userId?: string }
          | undefined;
        if (matched?.userId) linkedUserId = matched.userId;
      }

      const paidPlan: PaidPlanId =
        existing?.plan === '90d' || existing?.plan === '180d' || existing?.plan === '365d'
          ? existing.plan
          : '30d';
      const days = PLAN_DAYS_PAID[paidPlan];
      const note = sanitizeString(msg.caption, 200) || 'To‘lov cheki yuborildi (tekshiruv kutilmoqda)';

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
        receiptNote: note,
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
          receiptNote: note,
          createdAt: prevAppr?.createdAt || now,
          updatedAt: now,
        };
      }
      saveState(state);

      await callTelegramApi(botToken, 'sendMessage', {
        chat_id: tgId,
        text: 'Chekingiz qabul qilindi! Administrator tekshirgandan so‘ng obunangiz faollashtiriladi va sizga xabar yuboriladi.',
      }).catch(() => undefined);

      const adminIds = getAdminIdList(state);
      const activeAppr = linkedUserId ? state.pendingApprovals[linkedUserId] : undefined;
      const targetPlan: PaidPlanId = activeAppr?.plan || paidPlan;
      const targetDays: PaidPlanDays = activeAppr?.days || days;
      const callbackKey = linkedUserId ? encodeCallbackKey(linkedUserId) : `tg_${tgId}`;

      const captionLines = [
        '🧾 Yangi to‘lov cheki!',
        `👤 Foydalanuvchi: ${fullName}${username ? ` (@${username})` : ''}`,
        `🆔 Telegram ID: ${tgId}`,
        ...(existing?.contact ? [`📞 Tel: ${existing.contact}`] : []),
        ...(linkedUserId ? [`🔗 Sayt User ID: ${linkedUserId}`] : []),
        `📦 Tarif: ${PLAN_LABELS_UZ[targetPlan]} — ${formatAmountUzs(activeAppr?.amountUzs || PLAN_PRICES[targetPlan])}`,
        ...(msg.caption ? [`💬 Izoh: ${sanitizeString(msg.caption, 180)}`] : []),
      ];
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
          const sentPhoto = await callTelegramApi(botToken, 'sendPhoto', {
            chat_id: aid,
            photo: fileId,
            caption: captionLines.join('\n').slice(0, 1000),
            reply_markup: replyMarkup,
          }).catch(() => ({ ok: false }));
          if (sentPhoto.ok) continue;
        }
        await callTelegramApi(botToken, 'sendMessage', {
          chat_id: aid,
          text: captionLines.join('\n'),
          reply_markup: replyMarkup,
        }).catch(() => undefined);
      }
      return sendJson(res, 200, { ok: true });
    }

    return sendJson(res, 200, { ok: true });
  } catch (err) {
    console.error('/api/telegram-webhook error:', err);
    return sendJson(res, 500, { ok: false, error: 'Internal webhook error.' });
  }
}
