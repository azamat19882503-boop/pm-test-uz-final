import crypto from 'crypto';
import type { Express, Request, Response } from 'express';
import {
  callTelegramApi,
  computeOverview,
  createRateLimiter,
  generateAccessCode,
  generateWebReferenceId,
  getAdminIdList,
  getPaymentCardHolder,
  getPaymentCardNumber,
  isValidReceiptDataUrl,
  isValidSafeId,
  loadAdminState,
  PLAN_DAYS,
  PLAN_PRICES,
  pruneOldReceiptImages,
  sanitizeString,
  schedulePersistAdminState,
  type ActivityEvent,
  type ExamAttemptRecord,
  type SubPlan,
  type TelegramSubscriberRecord,
  type VisitorRecord,
} from './shared.js';
import {
  activateApprovedSubscription,
  rejectPendingSubscription,
} from './telegramBot.js';
import { enableChatWebAppMenuButton, resolveWebAppUrl } from './telegram/subscriptions.js';
import {
  getDefaultBotUsername,
  getDefaultChannelUsername,
  getDefaultSubBotUsername,
} from './platformConfig.js';
import { requireAdminAuth, type AuthenticatedAdminRequest } from './adminAuth.js';

export function registerAdminRoutes(app: Express): void {
  app.use(
    '/api/analytics/track',
    createRateLimiter(120, 60_000, 'Juda ko‘p tashrif hodisasi yuborildi.'),
  );
  app.use(
    '/api/subscriptions/submit-receipt',
    createRateLimiter(
      8,
      60_000,
      'Juda ko‘p chek yuborildi. Iltimos, 1 daqiqadan keyin qayta urinib ko‘ring.',
    ),
  );
  app.use(
    '/api/admin/exam-attempt',
    createRateLimiter(20, 60_000, 'Juda ko‘p natija yuborildi. Iltimos, birozdan keyin qayta urinib ko‘ring.'),
  );

  // Anonymous traffic & visitor action tracker
  app.post('/api/analytics/track', (req: Request, res: Response) => {
    const visitorId = sanitizeString(req.body?.visitorId, 48).replace(/[^A-Za-z0-9_-]/g, '');
    if (visitorId.length < 4) {
      return res.status(400).json({ error: 'visitorId noto‘g‘ri.' });
    }
    const rawPath = sanitizeString(req.body?.path, 80) || '/';
    const safePath = rawPath.startsWith('/') ? rawPath : `/${rawPath}`;
    const label = sanitizeString(req.body?.label, 80) || safePath;
    const device = sanitizeString(req.body?.device, 60) || 'Brauzer';
    const displayName = sanitizeString(req.body?.displayName, 80);
    const telegramId = sanitizeString(req.body?.telegramId, 24).replace(/[^\d]/g, '');
    const eventType: ActivityEvent['eventType'] = ['page', 'demo', 'exam', 'bot', 'code'].includes(
      req.body?.eventType,
    )
      ? req.body.eventType
      : 'page';
    const subStatus: VisitorRecord['subscriberStatus'] = ['guest', 'active', 'pending', 'expired'].includes(
      req.body?.subscriberStatus,
    )
      ? req.body.subscriberStatus
      : 'guest';

    const state = loadAdminState();
    const now = Date.now();
    state.trafficEvents.push({ ts: now, visitorId, path: safePath, label });
    if (state.trafficEvents.length > 5000) {
      state.trafficEvents.splice(0, state.trafficEvents.length - 5000);
    }

    let visitor = state.visitors[visitorId];
    if (!visitor) {
      const shortCode = visitorId.slice(-6).toUpperCase();
      visitor = {
        visitorId,
        displayName: displayName || `Mehmon #${shortCode}`,
        telegramId,
        device,
        subscriberStatus: subStatus,
        firstSeen: now,
        lastSeen: now,
        pagesVisited: {},
        demoCount: 0,
        examCount: 0,
        history: [],
      };
      state.visitors[visitorId] = visitor;
    } else {
      visitor.lastSeen = now;
      if (displayName) visitor.displayName = displayName;
      if (telegramId) visitor.telegramId = telegramId;
      if (device) visitor.device = device;
      if (subStatus !== 'guest') visitor.subscriberStatus = subStatus;
    }

    if (telegramId && state.subscribers[telegramId]) {
      const sub = state.subscribers[telegramId];
      visitor.subscriberStatus =
        sub.status === 'active' ? 'active' : sub.status === 'pending' ? 'pending' : 'expired';
    }

    visitor.pagesVisited[safePath] = (visitor.pagesVisited[safePath] || 0) + 1;
    if (eventType === 'demo') visitor.demoCount += 1;
    if (eventType === 'exam') visitor.examCount += 1;
    visitor.history.push({ ts: now, path: safePath, label, eventType });
    if (visitor.history.length > 80) {
      visitor.history.splice(0, visitor.history.length - 80);
    }

    // Keep visitor store bounded
    const visitorKeys = Object.keys(state.visitors);
    if (visitorKeys.length > 1000) {
      visitorKeys
        .sort((a, b) => state.visitors[a].lastSeen - state.visitors[b].lastSeen)
        .slice(0, visitorKeys.length - 1000)
        .forEach((k) => delete state.visitors[k]);
    }

    schedulePersistAdminState();
    return res.json({ ok: true });
  });

  // Verify caller's admin status (supports server-side ADMIN_EMAILS env var and /admins/{uid})
  app.get('/api/admin/me', requireAdminAuth, (req: AuthenticatedAdminRequest, res: Response) => {
    const adminUser = req.adminUser;
    if (!adminUser) {
      return res.status(401).json({ ok: false, isAdmin: false });
    }
    return res.json({
      ok: true,
      isAdmin: true,
      uid: adminUser.uid,
      email: adminUser.email,
    });
  });

  // Admin overview snapshot (traffic, activity, exam attempts, drafts, subscribers, bot status)
  app.get('/api/admin/overview', requireAdminAuth, (req: Request, res: Response) => {
    const rawRange = String(req.query.range || 'all');
    const range: 'today' | '7d' | 'all' =
      rawRange === 'today' || rawRange === '7d' ? rawRange : 'all';
    const state = loadAdminState();
    return res.json(computeOverview(state, range));
  });

  // Exam attempts audit log
  app.post('/api/admin/exam-attempt', (req: Request, res: Response) => {
    const studentName = sanitizeString(req.body?.studentName, 80) || 'Mehmon';
    const visitorId = sanitizeString(req.body?.visitorId, 48).replace(/[^A-Za-z0-9_-]/g, '') || 'anon';
    const section = sanitizeString(req.body?.section, 80) || 'Sinov imtihoni';
    const grade = sanitizeString(req.body?.grade, 24) || '4-sinf';
    const totalQuestions = Math.max(1, Math.min(200, Math.floor(Number(req.body?.totalQuestions) || 1)));
    const correctCount = Math.max(0, Math.min(totalQuestions, Math.floor(Number(req.body?.correctCount) || 0)));
    const durationSeconds = Math.max(0, Math.min(14400, Math.floor(Number(req.body?.durationSeconds) || 0)));
    const scorePercent = Math.round((correctCount / totalQuestions) * 100);
    const isGuest = Boolean(req.body?.isGuest);

    const state = loadAdminState();
    const record: ExamAttemptRecord = {
      id: `att_${Date.now()}_${crypto.randomBytes(3).toString('hex')}`,
      visitorId,
      studentName,
      isGuest,
      section,
      grade,
      correctCount,
      totalQuestions,
      scorePercent,
      durationSeconds,
      createdAt: Date.now(),
    };
    state.examAttempts.push(record);
    if (state.examAttempts.length > 1000) {
      state.examAttempts.splice(0, state.examAttempts.length - 1000);
    }

    if (state.visitors[visitorId]) {
      state.visitors[visitorId].examCount += 1;
      state.visitors[visitorId].lastSeen = record.createdAt;
      state.visitors[visitorId].history.push({
        ts: record.createdAt,
        path: '/imtihon',
        label: `${section} (${correctCount}/${totalQuestions})`,
        eventType: 'exam',
      });
    }

    schedulePersistAdminState();
    return res.json({ ok: true, attempt: record });
  });

  app.delete('/api/admin/exam-attempt/:id', requireAdminAuth, (req: Request, res: Response) => {
    const id = sanitizeString(req.params.id, 64);
    if (!isValidSafeId(id)) {
      return res.status(400).json({ error: 'ID noto‘g‘ri.' });
    }
    const state = loadAdminState();
    const prevLen = state.examAttempts.length;
    state.examAttempts = state.examAttempts.filter((a) => a.id !== id);
    if (state.examAttempts.length !== prevLen) {
      schedulePersistAdminState();
    }
    return res.json({ ok: true, deleted: prevLen - state.examAttempts.length });
  });

  // Subscriptions: Public config & receipt submission + Admin management
  app.get('/api/subscriptions/config', (_req: Request, res: Response) => {
    const state = loadAdminState();
    return res.json({
      subBotUsername: state.botConfig.subBotUsername || getDefaultSubBotUsername(),
      botUsername: state.botConfig.botUsername || getDefaultBotUsername(),
      channelUsername: state.botConfig.channelUsername || getDefaultChannelUsername(),
      cardNumber: getPaymentCardNumber(state),
      cardHolder: getPaymentCardHolder(state),
      discountCode: state.botConfig.discountCode || '',
      discountPercent: state.botConfig.discountPercent || 0,
      plans: (['30d', '90d', '180d'] as SubPlan[]).map((id) => ({
        id,
        days: PLAN_DAYS[id],
        priceUzs: PLAN_PRICES[id],
      })),
    });
  });

  app.post('/api/subscriptions/submit-receipt', (req: Request, res: Response) => {
    const rawPlan = String(req.body?.plan || '');
    if (!['1d', '30d', '90d', '180d', '365d'].includes(rawPlan)) {
      return res.status(400).json({ error: 'Noto‘g‘ri tarif tanlandi.' });
    }
    const plan = rawPlan as SubPlan;

    const fullName = sanitizeString(req.body?.fullName, 80);
    if (fullName.length < 2) {
      return res.status(400).json({ error: 'Iltimos, o‘quvchi yoki ota-ona ism-familiyasini kiriting.' });
    }

    const rawTgId = sanitizeString(req.body?.telegramId, 24).replace(/[^\d]/g, '');
    const username = sanitizeString(req.body?.username, 40).replace(/^@/, '').replace(/[^A-Za-z0-9_]/g, '');
    const contact = sanitizeString(req.body?.contact, 64);
    const note = sanitizeString(req.body?.note, 240);

    const rawReceipt = req.body?.receiptImageDataUrl;
    let receiptImageDataUrl: string | undefined;
    if (rawReceipt !== undefined && rawReceipt !== null && rawReceipt !== '') {
      if (!isValidReceiptDataUrl(rawReceipt)) {
        return res.status(400).json({
          error: 'Chek rasmi noto‘g‘ri formatda yoki juda katta. JPG, PNG yoki WebP rasm yuklang.',
        });
      }
      receiptImageDataUrl = rawReceipt;
    }

    if (!receiptImageDataUrl && !note) {
      return res.status(400).json({
        error: 'Iltimos, to‘lov cheki skrinshotini yuklang yoki to‘lov haqida qisqa izoh qoldiring.',
      });
    }

    const state = loadAdminState();
    const matchedExisting = /^\d{5,20}$/.test(rawTgId) ? state.subscribers[rawTgId] : undefined;
    const canReuseId =
      /^\d{5,20}$/.test(rawTgId) &&
      (!matchedExisting || (matchedExisting.status !== 'active' && matchedExisting.status !== 'blocked'));
    const referenceId = canReuseId ? rawTgId : generateWebReferenceId();
    const now = Date.now();
    const existing = state.subscribers[referenceId];
    const effectiveContact =
      contact ||
      (!canReuseId && /^\d{5,20}$/.test(rawTgId) ? `TG ID: ${rawTgId}` : existing?.contact || '');

    const record: TelegramSubscriberRecord = {
      telegramId: referenceId,
      fullName,
      username: username || existing?.username || '',
      plan,
      status: 'pending',
      amountUzs: PLAN_PRICES[plan],
      createdAt: existing?.createdAt || now,
      updatedAt: now,
      expiresAt: existing?.expiresAt ?? null,
      accessCode: existing?.accessCode || '',
      deviceLabel: existing?.deviceLabel || '',
      receiptNote:
        note ||
        `Sayt orqali chek yuborildi (${PLAN_DAYS[plan] || ''} kunlik)${effectiveContact ? ` · Aloqa: ${effectiveContact}` : ''}`,
      receiptFileId: existing?.receiptFileId,
      receiptImageDataUrl: receiptImageDataUrl || existing?.receiptImageDataUrl,
      source: 'web',
      contact: effectiveContact,
      discountEligible: false,
    };

    state.subscribers[referenceId] = record;
    pruneOldReceiptImages(state);
    schedulePersistAdminState();

    const subToken = (process.env.TELEGRAM_SUB_BOT_TOKEN || process.env.TELEGRAM_BOT_TOKEN || '').trim();
    if (subToken) {
      const adminIds = getAdminIdList(state);
      const planLabel =
        plan === '1d'
          ? '1 kunlik'
          : plan === '30d'
            ? '1 oylik obuna (30 kun)'
            : plan === '90d'
              ? '3 oylik obuna (20% chegirma) (90 kun)'
              : plan === '180d'
                ? 'Imtihongacha to‘liq paket (6 oy) (180 kun)'
                : 'Yillik (365 kun)';
      const contactLine = contact || (username ? `@${username}` : 'kiritilmagan');
      for (const aid of adminIds) {
        callTelegramApi(subToken, 'sendMessage', {
          chat_id: aid,
          text: `Sayt orqali yangi to‘lov cheki!\nFoydalanuvchi: ${fullName}\nTarif: ${planLabel} (${PLAN_PRICES[plan].toLocaleString('uz-UZ')} so‘m)\nAloqa: ${contactLine}\nID: ${referenceId}\nAdmin panel → Obuna va Bot bo‘limida tekshirib tasdiqlang.`,
        }).catch(() => undefined);
      }
    }

    return res.json({
      ok: true,
      referenceId,
      status: record.status,
      plan: record.plan,
      amountUzs: record.amountUzs,
      days: PLAN_DAYS[plan],
      createdAt: now,
    });
  });

  app.post('/api/admin/subscribers/activate', requireAdminAuth, async (req: Request, res: Response) => {
    const telegramId = sanitizeString(req.body?.telegramId, 24).replace(/[^\d]/g, '');
    if (!/^\d{5,20}$/.test(telegramId)) {
      return res.status(400).json({ error: 'Telegram ID 5–20 xonali raqam bo‘lishi kerak.' });
    }
    const fullName = sanitizeString(req.body?.fullName, 80) || `Foydalanuvchi ${telegramId.slice(-4)}`;
    const username = sanitizeString(req.body?.username, 40).replace(/^@/, '');
    const plan: SubPlan = ['1d', '30d', '90d', '180d', '365d', 'unlimited'].includes(req.body?.plan)
      ? req.body.plan
      : '30d';

    const state = loadAdminState();
    const now = Date.now();
    const days = PLAN_DAYS[plan];
    const existing = state.subscribers[telegramId];
    const baseMs =
      existing && existing.status === 'active' && existing.expiresAt && existing.expiresAt > now
        ? existing.expiresAt
        : now;
    const expiresAt = days === null ? null : baseMs + days * 24 * 60 * 60 * 1000;

    const record: TelegramSubscriberRecord = {
      telegramId,
      fullName,
      username: username || existing?.username || '',
      plan,
      status: 'active',
      amountUzs: PLAN_PRICES[plan],
      createdAt: existing?.createdAt || now,
      updatedAt: now,
      expiresAt,
      accessCode: existing?.accessCode || generateAccessCode(),
      deviceLabel: existing?.deviceLabel || '',
      receiptNote: existing?.receiptNote || 'Admin tomonidan Telegram ID bo‘yicha faollashtirildi',
      receiptFileId: existing?.receiptFileId,
      receiptImageDataUrl: existing?.receiptImageDataUrl,
      source: existing?.source,
      contact: existing?.contact,
      siteUserId: existing?.siteUserId,
      discountEligible: false,
    };
    state.subscribers[telegramId] = record;
    if (existing?.siteUserId && state.pendingApprovals[existing.siteUserId]) {
      const appr = state.pendingApprovals[existing.siteUserId];
      appr.status = 'approved';
      appr.isPremium = true;
      appr.subscriptionEndDate = expiresAt;
      appr.approvedAt = now;
      appr.approvedBy = 'admin_panel';
      appr.updatedAt = now;
    }
    schedulePersistAdminState();

    // Notify user via Telegram sub bot if configured (only for real Telegram IDs, not web-generated 9xxxxxxxxxxxxx IDs)
    const subToken = (process.env.TELEGRAM_SUB_BOT_TOKEN || process.env.TELEGRAM_BOT_TOKEN || '').trim();
    if (subToken && existing?.source !== 'web') {
      const planLabel =
        plan === '1d'
          ? '1 kunlik'
          : plan === '30d'
            ? '1 oylik obuna (30 kun)'
            : plan === '90d'
              ? '3 oylik obuna (20% chegirma) (90 kun)'
              : plan === '180d'
                ? 'Imtihongacha to‘liq paket (6 oy) (180 kun)'
                : plan === '365d'
                  ? '365 kunlik (Yillik)'
                  : 'Cheksiz';
      const targetUrl = resolveWebAppUrl();
      await enableChatWebAppMenuButton(subToken, telegramId, targetUrl);
      callTelegramApi(subToken, 'sendMessage', {
        chat_id: telegramId,
        text: `PM-Ustoz obunangiz faollashtirildi!\nTarif: ${planLabel}\nKirish kodingiz: ${record.accessCode}\nSaytga kirish uchun ushbu kodni saqlang.`,
        reply_markup: {
          inline_keyboard: [[{ text: '🚀 Testlarni boshlash', web_app: { url: targetUrl } }]],
        },
      }).catch(() => undefined);
    }

    return res.json({ ok: true, subscriber: record });
  });

  app.post('/api/admin/subscribers/:tgId/extend', requireAdminAuth, (req: Request, res: Response) => {
    const tgId = sanitizeString(req.params.tgId, 24).replace(/[^\d]/g, '');
    const days = Math.max(1, Math.min(365, Math.floor(Number(req.body?.days) || 30)));
    const state = loadAdminState();
    const sub = state.subscribers[tgId];
    if (!sub) return res.status(404).json({ error: 'Obunachi topilmadi.' });
    const now = Date.now();
    const base = sub.expiresAt && sub.expiresAt > now ? sub.expiresAt : now;
    sub.expiresAt = base + days * 24 * 60 * 60 * 1000;
    sub.status = 'active';
    sub.updatedAt = now;
    schedulePersistAdminState();
    return res.json({ ok: true, subscriber: sub });
  });

  app.post('/api/admin/subscribers/:tgId/code', requireAdminAuth, (req: Request, res: Response) => {
    const tgId = sanitizeString(req.params.tgId, 24).replace(/[^\d]/g, '');
    const state = loadAdminState();
    const sub = state.subscribers[tgId];
    if (!sub) return res.status(404).json({ error: 'Obunachi topilmadi.' });
    sub.accessCode = generateAccessCode();
    sub.updatedAt = Date.now();
    schedulePersistAdminState();
    return res.json({ ok: true, subscriber: sub });
  });

  app.post('/api/admin/subscribers/:tgId/toggle-block', requireAdminAuth, (req: Request, res: Response) => {
    const tgId = sanitizeString(req.params.tgId, 24).replace(/[^\d]/g, '');
    const state = loadAdminState();
    const sub = state.subscribers[tgId];
    if (!sub) return res.status(404).json({ error: 'Obunachi topilmadi.' });
    sub.status = sub.status === 'blocked' ? 'active' : 'blocked';
    sub.updatedAt = Date.now();
    schedulePersistAdminState();
    return res.json({ ok: true, subscriber: sub });
  });

  app.post('/api/admin/subscribers/:tgId/disconnect', requireAdminAuth, (req: Request, res: Response) => {
    const tgId = sanitizeString(req.params.tgId, 24).replace(/[^\d]/g, '');
    const state = loadAdminState();
    const sub = state.subscribers[tgId];
    if (!sub) return res.status(404).json({ error: 'Obunachi topilmadi.' });
    sub.deviceLabel = '';
    sub.updatedAt = Date.now();
    schedulePersistAdminState();
    return res.json({ ok: true, subscriber: sub });
  });

  app.post('/api/admin/subscribers/:tgId/reject', requireAdminAuth, (req: Request, res: Response) => {
    const tgId = sanitizeString(req.params.tgId, 24).replace(/[^\d]/g, '');
    const state = loadAdminState();
    const sub = state.subscribers[tgId];
    if (!sub) return res.status(404).json({ error: 'Obunachi topilmadi.' });
    sub.status = 'expired';
    sub.updatedAt = Date.now();
    if (sub.siteUserId && state.pendingApprovals[sub.siteUserId]) {
      state.pendingApprovals[sub.siteUserId].status = 'rejected';
      state.pendingApprovals[sub.siteUserId].isPremium = false;
      state.pendingApprovals[sub.siteUserId].updatedAt = Date.now();
    }
    schedulePersistAdminState();
    return res.json({ ok: true, subscriber: sub });
  });

  // Telegram-linked site subscription approval requests (1-click in Admin Panel)
  app.post('/api/admin/approvals/:userId/approve', requireAdminAuth, async (req: Request, res: Response) => {
    const userId = sanitizeString(req.params.userId, 128);
    if (!/^[A-Za-z0-9_-]{1,128}$/.test(userId)) {
      return res.status(400).json({ error: 'userId noto‘g‘ri.' });
    }
    const rawDays = Number(req.body?.days);
    const days: 30 | 90 | 180 | 365 =
      rawDays === 365 ? 365 : rawDays === 180 ? 180 : rawDays === 90 ? 90 : 30;
    const state = loadAdminState();
    const botToken = (process.env.TELEGRAM_SUB_BOT_TOKEN || process.env.TELEGRAM_BOT_TOKEN || '').trim();
    const updated = await activateApprovedSubscription(state, userId, days, 'admin_panel', botToken);
    if (!updated) {
      return res.status(404).json({ error: 'Tasdiqlash so‘rovi topilmadi.' });
    }
    return res.json({ ok: true, approval: updated });
  });

  app.post('/api/admin/approvals/:userId/reject', requireAdminAuth, async (req: Request, res: Response) => {
    const userId = sanitizeString(req.params.userId, 128);
    if (!/^[A-Za-z0-9_-]{1,128}$/.test(userId)) {
      return res.status(400).json({ error: 'userId noto‘g‘ri.' });
    }
    const state = loadAdminState();
    const botToken = (process.env.TELEGRAM_SUB_BOT_TOKEN || process.env.TELEGRAM_BOT_TOKEN || '').trim();
    const updated = await rejectPendingSubscription(state, userId, 'admin_panel', botToken);
    if (!updated) {
      return res.status(404).json({ error: 'Tasdiqlash so‘rovi topilmadi.' });
    }
    return res.json({ ok: true, approval: updated });
  });
}
