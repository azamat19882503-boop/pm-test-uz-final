import crypto from 'crypto';
import type { Express, Request, Response } from 'express';
import {
  callTelegramApi,
  createRateLimiter,
  getAdminIdList,
  getAdminStateStorageMode,
  isValidSafeId,
  loadAdminState,
  normalizeTelegramTarget,
  resolvePublicOrigin,
  sanitizeString,
  schedulePersistAdminState,
  syncExpiredSubscribers,
  type TelegramDraftRecord,
} from '../shared.js';
import { requireAdminAuth } from '../adminAuth.js';
import { getDefaultBotUsername, getDefaultSiteUrl } from '../platformConfig.js';

const INACTIVE_THRESHOLD_MS = 48 * 60 * 60 * 1000;
const REMINDER_COOLDOWN_MS = 24 * 60 * 60 * 1000;
const lastInactiveReminderSentMap = new Map<string, number>();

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

export function registerTelegramAdminRoutes(app: Express): void {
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
  // Require verified administrator Firebase token for all Telegram admin routes
  app.use('/api/admin/telegram-remind', requireAdminAuth);
  app.use('/api/admin/telegram', requireAdminAuth);

  // Admin Telegram reminder broadcast via @PM_Mentis_bot
  app.post('/api/admin/telegram-remind', async (req: Request, res: Response) => {
    try {
      const botToken = (process.env.TELEGRAM_BOT_TOKEN || '').trim();
      if (!botToken) {
        return res.status(503).json({
          error: `TELEGRAM_BOT_TOKEN server muhitida sozlanmagan. ${getDefaultBotUsername()} orqali avtomatik xabar yuborish uchun tokenni Environment/Secrets bo‘limiga qo‘shing.`,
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
      state.botConfig.discountCode = sanitizeString(
        b.discountCode.toUpperCase().replace(/[^A-Z0-9_-]/g, ''),
        24,
      );
    }
    if (typeof b.discountPercent === 'number' && Number.isFinite(b.discountPercent)) {
      const pct = Math.floor(b.discountPercent);
      state.botConfig.discountPercent = pct <= 0 ? 0 : Math.max(5, Math.min(70, pct));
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
      const siteUrl = resolvedOrigin || getDefaultSiteUrl();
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

  // Authenticated proxy to preview Telegram receipt photos/PDFs inside Admin Panel without exposing bot token
  app.get('/api/admin/telegram/receipt-file/:fileId', async (req: Request, res: Response) => {
    const fileId = sanitizeString(req.params.fileId, 200);
    if (!/^[A-Za-z0-9_-]{10,200}$/.test(fileId)) {
      return res.status(400).json({ error: 'Noto‘g‘ri fayl ID.' });
    }
    const tokens = [
      (process.env.TELEGRAM_SUB_BOT_TOKEN || '').trim(),
      (process.env.TELEGRAM_BOT_TOKEN || '').trim(),
    ].filter((t, i, arr) => t.length > 0 && arr.indexOf(t) === i);
    if (tokens.length === 0) {
      return res.status(503).json({ error: 'Telegram bot token sozlanmagan.' });
    }

    const ALLOWED_EXT_MIME: Record<string, string> = {
      jpg: 'image/jpeg',
      jpeg: 'image/jpeg',
      png: 'image/png',
      webp: 'image/webp',
      pdf: 'application/pdf',
    };

    for (const token of tokens) {
      const info = await callTelegramApi(token, 'getFile', { file_id: fileId }).catch(() => ({
        ok: false,
        status: 500,
        result: undefined,
      }));
      const rawPath =
        info.ok && info.result && typeof info.result === 'object'
          ? String((info.result as { file_path?: unknown }).file_path || '')
          : '';
      if (!rawPath || rawPath.includes('..') || rawPath.startsWith('/') || !/^[A-Za-z0-9_./-]{1,200}$/.test(rawPath)) {
        continue;
      }

      const ext = rawPath.split('.').pop()?.toLowerCase() || '';
      const safeMime = ALLOWED_EXT_MIME[ext];
      if (!safeMime) {
        return res.status(415).json({ error: 'Qo‘llab-quvvatlanmaydigan fayl formati.' });
      }

      try {
        const fileRes = await fetch(`https://api.telegram.org/file/bot${token}/${rawPath}`, {
          signal: AbortSignal.timeout(10_000),
        });
        if (!fileRes.ok) continue;
        const arrBuf = await fileRes.arrayBuffer();
        if (arrBuf.byteLength === 0 || arrBuf.byteLength > 5 * 1024 * 1024) {
          return res.status(413).json({ error: 'Chek fayli hajmi juda katta.' });
        }
        res.setHeader('Content-Type', safeMime);
        res.setHeader('X-Content-Type-Options', 'nosniff');
        res.setHeader('Cache-Control', 'private, max-age=300');
        return res.send(Buffer.from(arrBuf));
      } catch {
        continue;
      }
    }

    return res.status(404).json({
      error: 'Telegramdan chek rasmini yuklab bo‘lmadi (fayl eskirgan yoki bot tokeni mos emas).',
    });
  });

  // Safe non-secret webhook diagnostics for Admin Panel
  app.get('/api/admin/telegram/webhook-info', async (_req: Request, res: Response) => {
    const state = loadAdminState();
    const adminIds = getAdminIdList(state);
    const adminToken = (process.env.TELEGRAM_BOT_TOKEN || '').trim();
    const subToken = (process.env.TELEGRAM_SUB_BOT_TOKEN || '').trim();

    const inspectBot = async (token: string) => {
      if (!token) return null;
      const r = await callTelegramApi(token, 'getWebhookInfo', {}).catch(() => ({
        ok: false,
        status: 500,
        description: 'Tarmoq xatosi',
        result: undefined,
      }));
      if (!r.ok || !r.result || typeof r.result !== 'object') {
        return { ok: false, error: r.description || `HTTP ${r.status}` };
      }
      const info = r.result as {
        url?: string;
        pending_update_count?: number;
        last_error_date?: number;
        last_error_message?: string;
      };
      return {
        ok: true,
        url: typeof info.url === 'string' ? info.url : '',
        pendingUpdateCount: Number(info.pending_update_count) || 0,
        lastErrorDate: typeof info.last_error_date === 'number' ? info.last_error_date : null,
        lastErrorMessage:
          typeof info.last_error_message === 'string' ? info.last_error_message.slice(0, 200) : '',
      };
    };

    const sameToken = Boolean(adminToken && subToken && adminToken === subToken);
    const [adminBot, subBot] = await Promise.all([
      inspectBot(adminToken),
      sameToken ? Promise.resolve(null) : inspectBot(subToken),
    ]);

    return res.json({
      ok: true,
      storageMode: getAdminStateStorageMode(),
      adminIdsCount: adminIds.length,
      webhookSecretConfigured: Boolean((process.env.TELEGRAM_WEBHOOK_SECRET || '').trim()),
      sharedBotToken: sameToken,
      adminBot,
      subBot: sameToken ? adminBot : subBot,
    });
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
    const sameToken = Boolean(adminToken && subToken && adminToken === subToken);
    const results: Record<string, { ok: boolean; message: string }> = {};

    const webhookSecret = (process.env.TELEGRAM_WEBHOOK_SECRET || '').trim();
    const commonPayload = {
      allowed_updates: ['message', 'callback_query', 'poll'],
      ...(webhookSecret ? { secret_token: webhookSecret } : {}),
    };

    if (sameToken) {
      const targetUrl = `${origin}/api/telegram-webhook`;
      const r = await callTelegramApi(subToken, 'setWebhook', {
        url: targetUrl,
        ...commonPayload,
      }).catch(() => ({ ok: false, status: 500, description: 'Tarmoq xatosi' }));
      if (r.ok) {
        await callTelegramApi(subToken, 'setChatMenuButton', {
          menu_button: { type: 'default' },
        }).catch(() => undefined);
      }
      const status = {
        ok: r.ok,
        message: r.ok ? `Ulandi (${targetUrl})` : r.description || `Xato (${r.status})`,
      };
      results.adminBot = status;
      results.subBot = status;
      return res.json({ ok: true, results });
    }

    if (adminToken) {
      const targetUrl = `${origin}/api/telegram/admin-webhook`;
      const r = await callTelegramApi(adminToken, 'setWebhook', {
        url: targetUrl,
        ...commonPayload,
      }).catch(() => ({ ok: false, status: 500, description: 'Tarmoq xatosi' }));
      if (r.ok) {
        await callTelegramApi(adminToken, 'setChatMenuButton', {
          menu_button: { type: 'default' },
        }).catch(() => undefined);
      }
      results.adminBot = {
        ok: r.ok,
        message: r.ok ? `Ulandi (${targetUrl})` : r.description || `Xato (${r.status})`,
      };
    } else {
      results.adminBot = { ok: false, message: 'TELEGRAM_BOT_TOKEN sozlanmagan' };
    }

    if (subToken) {
      const targetUrl = `${origin}/api/telegram-webhook`;
      const r = await callTelegramApi(subToken, 'setWebhook', {
        url: targetUrl,
        ...commonPayload,
      }).catch(() => ({ ok: false, status: 500, description: 'Tarmoq xatosi' }));
      if (r.ok) {
        await callTelegramApi(subToken, 'setChatMenuButton', {
          menu_button: { type: 'default' },
        }).catch(() => undefined);
      }
      results.subBot = {
        ok: r.ok,
        message: r.ok ? `Ulandi (${targetUrl})` : r.description || `Xato (${r.status})`,
      };
    } else {
      results.subBot = { ok: false, message: 'TELEGRAM_SUB_BOT_TOKEN sozlanmagan' };
    }

    return res.json({ ok: true, results });
  });
}
