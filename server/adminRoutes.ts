import crypto from 'crypto';
import type { Express, Request, Response } from 'express';
import {
  awaitPendingStateWrites,
  callTelegramApi,
  computeOverview,
  computePromoDiscount,
  createRateLimiter,
  flushPersistAdminState,
  generateAccessCode,
  generateWebReferenceId,
  getAdminIdList,
  getPaymentCardHolder,
  getPaymentCardNumber,
  hasRemoteStateBackend,
  hydrateAdminStateFromRemote,
  isGeneratedWebReferenceId,
  isSystemCurrentlyClosed,
  isValidReceiptDataUrl,
  isValidSafeId,
  loadAdminState,
  PLAN_DAYS,
  PLAN_PRICES,
  pruneOldReceiptImages,
  resolvePublicOrigin,
  sanitizeString,
  schedulePersistAdminState,
  type ActivityEvent,
  type AdminOperationalState,
  type ExamAttemptRecord,
  type HomeworkAssignmentRecord,
  type QuestionReportRecord,
  type SubPlan,
  type TelegramSubscriberRecord,
  type VisitorRecord,
} from './shared.js';
import { extractBearerToken, verifyFirebaseIdToken } from './firebaseToken.js';
import {
  activateApprovedSubscription,
  rejectPendingSubscription,
} from './telegramBot.js';
import {
  forwardWebReceiptToSubBot,
  resetChatMenuButtonToDefault,
  resolveWebAppUrl,
} from './telegram/subscriptions.js';
import { buildTelegramWebAppLaunchUrl } from './telegram/authHelpers.js';
import { updatePaymentReceiptStatusInFirestore } from './telegram/receiptStore.js';
import {
  getDefaultBotUsername,
  getDefaultChannelUsername,
  getDefaultSubBotUsername,
  normalizeSubBotHandle,
} from './platformConfig.js';
import {
  getEnvAdminEmails,
  requireAdminAuth,
  type AuthenticatedAdminRequest,
} from './adminAuth.js';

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
    '/api/subscriptions/validate-promo',
    createRateLimiter(
      15,
      60_000,
      'Juda ko‘p promo kod tekshirildi. Iltimos, 1 daqiqadan keyin qayta urinib ko‘ring.',
    ),
  );
  app.use(
    '/api/admin/exam-attempt',
    createRateLimiter(20, 60_000, 'Juda ko‘p natija yuborildi. Iltimos, birozdan keyin qayta urinib ko‘ring.'),
  );
  app.use(
    '/api/reports',
    createRateLimiter(30, 60_000, 'Juda ko‘p xabar so‘rovi yuborildi. Birozdan keyin qayta urinib ko‘ring.'),
  );
  app.use(
    '/api/lms/assignments',
    createRateLimiter(60, 60_000, 'Juda ko‘p so‘rov yuborildi. Birozdan keyin qayta urinib ko‘ring.'),
  );
  app.use(
    '/api/olympiad',
    createRateLimiter(60, 60_000, 'Juda ko‘p so‘rov yuborildi. Birozdan keyin qayta urinib ko‘ring.'),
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
    const source = req.adminRoleSource || 'primary';
    return res.json({
      ok: true,
      isAdmin: true,
      uid: adminUser.uid,
      email: adminUser.email,
      source,
      firestoreAdminReady: source !== 'env',
      envAdminEmails: getEnvAdminEmails(),
    });
  });

  // Admin overview snapshot (traffic, activity, exam attempts, drafts, subscribers, bot status)
  app.get('/api/admin/overview', requireAdminAuth, async (req: Request, res: Response) => {
    try {
      const rawRange = String(req.query.range || 'all');
      const range: 'today' | '7d' | 'all' =
        rawRange === 'today' || rawRange === '7d' ? rawRange : 'all';
      if (hasRemoteStateBackend()) {
        await hydrateAdminStateFromRemote(true);
      }
      const state = loadAdminState();
      return res.json(computeOverview(state, range));
    } catch (err) {
      console.error('/api/admin/overview error:', err);
      return res.status(500).json({
        error: err instanceof Error
          ? `Server xatosi (/api/admin/overview): ${err.message.slice(0, 180)}`
          : 'Server xatosi (/api/admin/overview).',
      });
    }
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
    const effectiveClosed = isSystemCurrentlyClosed(state.botConfig);
    const hasPromo = Boolean(
      (state.botConfig.discountCode || '').trim() && (state.botConfig.discountPercent || 0) > 0,
    );
    return res.json({
      subBotUsername: `@${normalizeSubBotHandle(state.botConfig.subBotUsername || getDefaultSubBotUsername())}`,
      botUsername: state.botConfig.botUsername || getDefaultBotUsername(),
      channelUsername: state.botConfig.channelUsername || getDefaultChannelUsername(),
      cardNumber: getPaymentCardNumber(state),
      cardHolder: getPaymentCardHolder(state),
      systemClosed: effectiveClosed,
      manualSystemClosed: Boolean(state.botConfig.systemClosed),
      autoCloseDate: state.botConfig.autoCloseDate || '',
      discountAvailable: hasPromo,
      plans: (['30d', '90d', '180d'] as SubPlan[]).map((id) => ({
        id,
        days: PLAN_DAYS[id],
        priceUzs: PLAN_PRICES[id],
      })),
    });
  });

  app.post('/api/subscriptions/validate-promo', (req: Request, res: Response) => {
    const rawPlan = String(req.body?.plan || '90d');
    if (!['1d', '30d', '90d', '180d', '365d'].includes(rawPlan)) {
      return res.status(400).json({ valid: false, error: 'Noto‘g‘ri tarif tanlandi.' });
    }
    const plan = rawPlan as SubPlan;
    const rawCode = sanitizeString(req.body?.code, 32);
    if (!rawCode) {
      return res.status(400).json({ valid: false, error: 'Promo kodni kiriting.' });
    }
    const state = loadAdminState();
    const result = computePromoDiscount(PLAN_PRICES[plan], rawCode, state.botConfig);
    if (!result.valid) {
      return res.status(400).json({
        valid: false,
        error: 'Promo kod noto‘g‘ri yoki faol emas.',
      });
    }
    return res.json({
      ok: true,
      ...result,
    });
  });

  app.post('/api/subscriptions/submit-receipt', async (req: Request, res: Response) => {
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

    // Authenticate optional Firebase Bearer token so siteUserId cannot be spoofed
    let verifiedSiteUserId = '';
    const bearer = extractBearerToken(req.headers.authorization);
    if (bearer) {
      const verified = await verifyFirebaseIdToken(bearer);
      if (!verified) {
        return res.status(401).json({
          error: 'Sessiya muddati tugagan yoki noto‘g‘ri. Akkauntingizga qaytadan kiring va qayta urinib ko‘ring.',
        });
      }
      verifiedSiteUserId = verified.uid;
    }

    const state = loadAdminState();
    const rawPromoCode = sanitizeString(req.body?.promoCode, 32);
    const promo = rawPromoCode
      ? computePromoDiscount(PLAN_PRICES[plan], rawPromoCode, state.botConfig)
      : null;
    if (rawPromoCode && (!promo || !promo.valid)) {
      return res.status(400).json({
        error: 'Kiritilgan promo kod noto‘g‘ri. Tekshirib qayta urinib ko‘ring yoki bo‘sh qoldiring.',
      });
    }
    const finalAmountUzs = promo && promo.valid ? promo.finalAmountUzs : PLAN_PRICES[plan];
    const promoSuffix =
      promo && promo.valid ? ` · Promo: ${promo.code} (-${promo.percent}%)` : '';

    const matchedExisting = /^\d{5,20}$/.test(rawTgId) ? state.subscribers[rawTgId] : undefined;
    const canReuseId =
      /^\d{5,20}$/.test(rawTgId) &&
      !isGeneratedWebReferenceId(rawTgId) &&
      (!matchedExisting ||
        (matchedExisting.status !== 'active' &&
          matchedExisting.status !== 'blocked' &&
          (!matchedExisting.siteUserId || matchedExisting.siteUserId === verifiedSiteUserId)));
    const referenceId = canReuseId ? rawTgId : generateWebReferenceId();
    const now = Date.now();
    const existing = state.subscribers[referenceId];
    const effectiveSiteUserId = verifiedSiteUserId || existing?.siteUserId || undefined;
    const effectiveContact =
      contact ||
      (!canReuseId && /^\d{5,20}$/.test(rawTgId) ? `TG ID: ${rawTgId}` : existing?.contact || '');
    const effectiveNote = `${
      note ||
      `Sayt orqali chek yuborildi (${PLAN_DAYS[plan] || ''} kunlik)${effectiveContact ? ` · Aloqa: ${effectiveContact}` : ''}`
    }${promoSuffix}`.slice(0, 320);

    const record: TelegramSubscriberRecord = {
      telegramId: referenceId,
      fullName,
      username: username || existing?.username || '',
      plan,
      status: 'pending',
      amountUzs: finalAmountUzs,
      createdAt: existing?.createdAt || now,
      updatedAt: now,
      expiresAt: existing?.expiresAt ?? null,
      accessCode: existing?.accessCode || '',
      deviceLabel: existing?.deviceLabel || '',
      receiptNote: effectiveNote,
      receiptFileId: existing?.receiptFileId,
      receiptImageDataUrl: receiptImageDataUrl || existing?.receiptImageDataUrl,
      source: 'web',
      contact: effectiveContact,
      siteUserId: effectiveSiteUserId,
      discountEligible: false,
    };

    state.subscribers[referenceId] = record;
    pruneOldReceiptImages(state);
    schedulePersistAdminState();

    const delivery = await forwardWebReceiptToSubBot({
      state,
      referenceId,
      siteUserId: effectiveSiteUserId,
      fullName,
      username,
      contact: effectiveContact,
      plan,
      amountUzs: finalAmountUzs,
      note: effectiveNote,
      receiptImageDataUrl,
    });

    flushPersistAdminState();
    await awaitPendingStateWrites();

    return res.json({
      ok: true,
      referenceId,
      linkedAccount: Boolean(effectiveSiteUserId),
      status: record.status,
      plan: record.plan,
      amountUzs: record.amountUzs,
      promoApplied: promo && promo.valid ? promo : null,
      days: PLAN_DAYS[plan],
      createdAt: now,
      deliveredAdmins: delivery.deliveredAdmins,
      usedSeparateSubBot: delivery.usedSeparateSubBot,
    });
  });

  const findLinkedApprovalKeys = (
    state: AdminOperationalState,
    sub: TelegramSubscriberRecord,
    tgId: string,
  ): string[] => {
    const keys = new Set<string>();
    if (sub.siteUserId) keys.add(sub.siteUserId);
    for (const link of Object.values(state.telegramLinks)) {
      if (link.telegramChatId === tgId && link.userId) {
        keys.add(link.userId);
      }
    }
    if (state.pendingApprovals[tgId]) keys.add(tgId);
    return Array.from(keys);
  };

  const getRealTelegramChatId = (
    state: AdminOperationalState,
    sub: TelegramSubscriberRecord,
    tgId: string,
    fallbackChatId?: string,
  ): string => {
    const candidates = [
      sub.source !== 'web' ? tgId : '',
      fallbackChatId || '',
      sub.siteUserId ? state.telegramLinks[sub.siteUserId]?.telegramChatId || '' : '',
      sub.siteUserId ? state.pendingApprovals[sub.siteUserId]?.telegramChatId || '' : '',
    ];
    for (const raw of candidates) {
      const clean = String(raw || '').replace(/[^\d]/g, '');
      if (/^\d{5,20}$/.test(clean) && !isGeneratedWebReferenceId(clean)) {
        return clean;
      }
    }
    return '';
  };

  const syncApprovalStateForSubscriber = (
    state: AdminOperationalState,
    sub: TelegramSubscriberRecord,
    tgId: string,
    mode: 'approved' | 'blocked' | 'rejected',
    now: number,
  ): string => {
    const keys = findLinkedApprovalKeys(state, sub, tgId);
    if (keys.length === 0) return '';

    const paidPlan: '30d' | '90d' | '180d' | '365d' =
      sub.plan === '90d' || sub.plan === '180d' || sub.plan === '365d' ? sub.plan : '30d';
    const paidDays: 30 | 90 | 180 | 365 =
      sub.plan === '365d' ? 365 : sub.plan === '180d' ? 180 : sub.plan === '90d' ? 90 : 30;
    const activeNotExpired = Boolean(
      sub.status === 'active' && (sub.expiresAt === null || sub.expiresAt > now),
    );

    for (const userId of keys) {
      const prevAppr = state.pendingApprovals[userId];
      const realTgId = getRealTelegramChatId(state, sub, tgId, prevAppr?.telegramChatId);
      const isDenied = mode === 'blocked' || mode === 'rejected';
      state.pendingApprovals[userId] = {
        userId,
        telegramChatId: realTgId,
        fullName: prevAppr?.fullName || sub.fullName,
        username: prevAppr?.username || sub.username,
        plan: prevAppr?.plan || paidPlan,
        days: prevAppr?.days || paidDays,
        amountUzs: prevAppr?.amountUzs || sub.amountUzs || PLAN_PRICES[paidPlan],
        status: isDenied ? 'rejected' : 'approved',
        isPremium: isDenied ? false : activeNotExpired,
        subscriptionEndDate: isDenied ? null : activeNotExpired ? sub.expiresAt : null,
        receiptFileId: prevAppr?.receiptFileId || sub.receiptFileId,
        receiptNote: prevAppr?.receiptNote || sub.receiptNote,
        approvedAt: now,
        approvedBy: mode === 'blocked' ? 'admin_panel_block' : 'admin_panel',
        createdAt: prevAppr?.createdAt || sub.createdAt || now,
        updatedAt: now,
      };
    }
    return keys[0];
  };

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
    const linkedUserIdForSync = syncApprovalStateForSubscriber(state, record, telegramId, 'approved', now);
    schedulePersistAdminState();

    await updatePaymentReceiptStatusInFirestore({
      docIds: [telegramId, linkedUserIdForSync, record.siteUserId || ''].filter(Boolean),
      telegramId: !isGeneratedWebReferenceId(telegramId) ? telegramId : undefined,
      status: 'approved',
      tariff: plan,
      days: days ?? 3650,
      amount: PLAN_PRICES[plan],
      expiresAt,
      reviewedBy: 'admin_panel',
    });

    // Notify user via Telegram sub bot if configured (only for real Telegram IDs, not web-generated IDs)
    const subToken = (process.env.TELEGRAM_SUB_BOT_TOKEN || process.env.TELEGRAM_BOT_TOKEN || '').trim();
    if (subToken && existing?.source !== 'web' && !isGeneratedWebReferenceId(telegramId)) {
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
      const envAppUrl = (process.env.APP_URL || '').trim();
      const originFallback = resolvePublicOrigin(req);
      const baseTargetUrl = envAppUrl.startsWith('https://')
        ? envAppUrl.replace(/\/+$/, '')
        : originFallback.startsWith('https://')
          ? originFallback.replace(/\/+$/, '')
          : resolveWebAppUrl();
      const targetUrl = buildTelegramWebAppLaunchUrl(
        baseTargetUrl,
        telegramId,
        record.expiresAt,
        { proGrant: true, displayName: record.fullName, botToken: subToken },
      );
      await resetChatMenuButtonToDefault(subToken, telegramId);
      callTelegramApi(subToken, 'sendMessage', {
        chat_id: telegramId,
        text: `PM-Ustoz obunangiz faollashtirildi!\nTarif: ${planLabel}\nKirish kodingiz: ${record.accessCode}\nSaytga kirish uchun ushbu kodni saqlang.`,
        reply_markup: {
          inline_keyboard: [[{ text: '🚀 Testlarni boshlash', web_app: { url: targetUrl } }]],
        },
      }).catch(() => undefined);
    }

    const linkedUserId = findLinkedApprovalKeys(state, record, telegramId)[0] || '';
    return res.json({ ok: true, subscriber: record, linkedUserId });
  });

  app.post('/api/admin/subscribers/:tgId/extend', requireAdminAuth, async (req: Request, res: Response) => {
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
    const linkedUserId = syncApprovalStateForSubscriber(state, sub, tgId, 'approved', now);
    schedulePersistAdminState();
    await updatePaymentReceiptStatusInFirestore({
      docIds: [tgId, linkedUserId, sub.siteUserId || ''].filter(Boolean),
      telegramId: !isGeneratedWebReferenceId(tgId) ? tgId : undefined,
      status: 'approved',
      expiresAt: sub.expiresAt,
      reviewedBy: 'admin_panel_extend',
    });
    return res.json({ ok: true, subscriber: sub, linkedUserId });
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

  app.post('/api/admin/subscribers/:tgId/toggle-block', requireAdminAuth, async (req: Request, res: Response) => {
    const tgId = sanitizeString(req.params.tgId, 24).replace(/[^\d]/g, '');
    const state = loadAdminState();
    const sub = state.subscribers[tgId];
    if (!sub) return res.status(404).json({ error: 'Obunachi topilmadi.' });
    const now = Date.now();
    sub.status = sub.status === 'blocked' ? 'active' : 'blocked';
    sub.updatedAt = now;
    const linkedUserId = syncApprovalStateForSubscriber(
      state,
      sub,
      tgId,
      sub.status === 'blocked' ? 'blocked' : 'approved',
      now,
    );
    schedulePersistAdminState();
    await updatePaymentReceiptStatusInFirestore({
      docIds: [tgId, linkedUserId, sub.siteUserId || ''].filter(Boolean),
      telegramId: !isGeneratedWebReferenceId(tgId) ? tgId : undefined,
      status: sub.status === 'blocked' ? 'rejected' : 'approved',
      expiresAt: sub.status === 'blocked' ? null : sub.expiresAt,
      reviewedBy: sub.status === 'blocked' ? 'admin_panel_block' : 'admin_panel_unblock',
    });
    return res.json({ ok: true, subscriber: sub, linkedUserId });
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

  app.post('/api/admin/subscribers/:tgId/reject', requireAdminAuth, async (req: Request, res: Response) => {
    const tgId = sanitizeString(req.params.tgId, 24).replace(/[^\d]/g, '');
    const state = loadAdminState();
    const sub = state.subscribers[tgId];
    if (!sub) return res.status(404).json({ error: 'Obunachi topilmadi.' });
    const now = Date.now();
    sub.status = 'expired';
    sub.updatedAt = now;
    const linkedUserId = syncApprovalStateForSubscriber(state, sub, tgId, 'rejected', now);
    schedulePersistAdminState();
    await updatePaymentReceiptStatusInFirestore({
      docIds: [tgId, linkedUserId, sub.siteUserId || ''].filter(Boolean),
      telegramId: !isGeneratedWebReferenceId(tgId) ? tgId : undefined,
      status: 'rejected',
      expiresAt: null,
      reviewedBy: 'admin_panel_reject',
    });

    const subToken = (process.env.TELEGRAM_SUB_BOT_TOKEN || process.env.TELEGRAM_BOT_TOKEN || '').trim();
    const notifyTgId = getRealTelegramChatId(state, sub, tgId);
    let notifiedTelegram = false;
    if (subToken && notifyTgId) {
      const sendRes = await callTelegramApi(subToken, 'sendMessage', {
        chat_id: notifyTgId,
        text: 'Kechirasiz, yuborilgan to‘lov chekini tasdiqlab bo‘lmadi. Iltimos, aniqroq skrinshot yuboring yoki administrator bilan bog‘laning.',
      }).catch(() => ({ ok: false }));
      notifiedTelegram = Boolean(sendRes.ok);
    }

    return res.json({ ok: true, subscriber: sub, linkedUserId, notifiedTelegram });
  });

  // LMS Homework Assignments (Public read + student completion, Admin CRUD)
  const toPublicAssignment = (item: HomeworkAssignmentRecord) => ({
    id: item.id,
    title: item.title,
    groupName: item.groupName,
    subject: item.subject,
    questionCount: item.questionCount,
    dueDate: item.dueDate,
    note: item.note,
    completedCount: item.completedCount,
    totalStudents: item.totalStudents,
    createdAt: item.createdAt,
  });

  app.get('/api/lms/assignments', (_req: Request, res: Response) => {
    const state = loadAdminState();
    const list = (state.assignments || [])
      .slice()
      .sort((a, b) => b.createdAt - a.createdAt)
      .map(toPublicAssignment);
    return res.json({ ok: true, assignments: list });
  });

  app.post('/api/lms/assignments/:id/complete', async (req: Request, res: Response) => {
    const id = sanitizeString(req.params.id, 64);
    if (!isValidSafeId(id)) {
      return res.status(400).json({ error: 'Vazifa ID noto‘g‘ri.' });
    }
    const state = loadAdminState();
    const item = (state.assignments || []).find((a) => a.id === id);
    if (!item) {
      return res.status(404).json({ error: 'Uyga vazifa topilmadi.' });
    }

    let actorKey = '';
    const bearer = extractBearerToken(req.headers.authorization);
    if (bearer) {
      const verified = await verifyFirebaseIdToken(bearer);
      if (verified) actorKey = `u_${verified.uid}`;
    }
    if (!actorKey) {
      const rawVisitor = sanitizeString(req.body?.visitorId, 48).replace(/[^A-Za-z0-9_-]/g, '');
      if (rawVisitor.length >= 4) actorKey = `v_${rawVisitor}`;
    }

    const completedBy = Array.isArray(item.completedBy) ? item.completedBy : [];
    const alreadyDone = Boolean(actorKey && completedBy.includes(actorKey));
    if (!alreadyDone) {
      if (actorKey && completedBy.length < 500) {
        completedBy.push(actorKey);
        item.completedBy = completedBy;
      }
      item.completedCount = Math.min(item.totalStudents, item.completedCount + 1);
      schedulePersistAdminState();
    }
    return res.json({ ok: true, alreadyCompleted: alreadyDone, assignment: toPublicAssignment(item) });
  });

  app.post('/api/admin/lms/assignments', requireAdminAuth, (req: Request, res: Response) => {
    const title = sanitizeString(req.body?.title, 140);
    if (title.length < 2) {
      return res.status(400).json({ error: 'Vazifa nomini kiriting (kamida 2 ta belgi).' });
    }
    const groupName = sanitizeString(req.body?.groupName, 80) || 'Umumiy guruh';
    const rawSubject = String(req.body?.subject || 'aralash');
    const subject: HomeworkAssignmentRecord['subject'] =
      rawSubject === 'matematika' || rawSubject === 'mantiq' || rawSubject === 'ingliz_tili'
        ? rawSubject
        : 'aralash';
    const questionCount = Math.max(5, Math.min(60, Math.floor(Number(req.body?.questionCount) || 15)));
    const totalStudents = Math.max(1, Math.min(100, Math.floor(Number(req.body?.totalStudents) || 12)));
    const rawDue = sanitizeString(req.body?.dueDate, 16);
    const dueDate = /^\d{4}-\d{2}-\d{2}$/.test(rawDue) ? rawDue : '';
    const note = sanitizeString(req.body?.note, 400);

    const state = loadAdminState();
    const record: HomeworkAssignmentRecord = {
      id: `hw_${Date.now()}_${crypto.randomBytes(2).toString('hex')}`,
      title,
      groupName,
      subject,
      questionCount,
      dueDate,
      note,
      completedCount: 0,
      totalStudents,
      completedBy: [],
      createdAt: Date.now(),
    };
    state.assignments = [record, ...(state.assignments || [])].slice(0, 100);
    schedulePersistAdminState();
    return res.json({ ok: true, assignment: toPublicAssignment(record) });
  });

  app.patch('/api/admin/lms/assignments/:id', requireAdminAuth, (req: Request, res: Response) => {
    const id = sanitizeString(req.params.id, 64);
    if (!isValidSafeId(id)) {
      return res.status(400).json({ error: 'Vazifa ID noto‘g‘ri.' });
    }
    const state = loadAdminState();
    const item = (state.assignments || []).find((a) => a.id === id);
    if (!item) {
      return res.status(404).json({ error: 'Uyga vazifa topilmadi.' });
    }
    if (typeof req.body?.completedCount === 'number' && Number.isFinite(req.body.completedCount)) {
      item.completedCount = Math.max(0, Math.min(item.totalStudents, Math.floor(req.body.completedCount)));
    }
    schedulePersistAdminState();
    return res.json({ ok: true, assignment: toPublicAssignment(item) });
  });

  app.delete('/api/admin/lms/assignments/:id', requireAdminAuth, (req: Request, res: Response) => {
    const id = sanitizeString(req.params.id, 64);
    if (!isValidSafeId(id)) {
      return res.status(400).json({ error: 'Vazifa ID noto‘g‘ri.' });
    }
    const state = loadAdminState();
    const prevLen = (state.assignments || []).length;
    state.assignments = (state.assignments || []).filter((a) => a.id !== id);
    if (state.assignments.length !== prevLen) {
      schedulePersistAdminState();
    }
    return res.json({ ok: true, deleted: prevLen - state.assignments.length });
  });

  // Public weekly olympiad state (status, title, schedule, published Top-10)
  app.get('/api/olympiad', (_req: Request, res: Response) => {
    const state = loadAdminState();
    const oly = state.olympiad;
    return res.json({
      ok: true,
      olympiad: {
        isOpen: Boolean(oly?.isOpen),
        title: oly?.title || 'Respublika PM Olimpiadasi',
        nextScheduleLabel: oly?.nextScheduleLabel || 'Yakshanba 20:00–21:00',
        lastPublishedAt: oly?.lastPublishedAt || null,
        topParticipants: Array.isArray(oly?.topParticipants)
          ? oly.topParticipants.slice(0, 10).map((p) => ({
              name: String(p?.name || '').slice(0, 80),
              scorePercent: Math.max(0, Math.min(100, Number(p?.scorePercent) || 0)),
              correct: Math.max(0, Math.floor(Number(p?.correct) || 0)),
              total: Math.max(0, Math.floor(Number(p?.total) || 0)),
            }))
          : [],
      },
    });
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

  // Question Error Reports (accessible to guests, Telegram-only, and Firebase users)
  const isValidRealTelegramId = (raw: unknown): string => {
    const clean = String(raw || '').replace(/[^\d]/g, '');
    return /^\d{5,20}$/.test(clean) && !isGeneratedWebReferenceId(clean) ? clean : '';
  };

  const toPublicReport = (r: QuestionReportRecord) => ({
    id: r.id,
    questionId: r.questionId,
    questionPrompt: r.questionPrompt,
    subject: r.subject,
    reason: r.reason,
    note: r.note,
    reporterUid: r.reporterUid,
    reporterName: r.reporterName,
    reporterTelegramId: r.reporterTelegramId || '',
    status: r.status,
    adminNote: r.adminNote || '',
    resolvedAt: r.resolvedAt ?? null,
    createdAt: r.createdAt,
    updatedAt: r.updatedAt,
    source: 'server' as const,
  });

  app.post('/api/reports', async (req: Request, res: Response) => {
    const questionId = sanitizeString(req.body?.questionId, 80);
    const questionPrompt = sanitizeString(req.body?.questionPrompt, 600);
    if (!questionId || questionPrompt.length < 3) {
      return res.status(400).json({ error: 'Savol ma’lumotlari to‘liq emas.' });
    }

    const rawSubject = String(req.body?.subject || '');
    const subject: QuestionReportRecord['subject'] =
      rawSubject === 'matematika' || rawSubject === 'mantiq' || rawSubject === 'ingliz_tili'
        ? rawSubject
        : 'matematika';
    const rawReason = String(req.body?.reason || 'other');
    const reason: QuestionReportRecord['reason'] =
      rawReason === 'wrong_answer' ||
      rawReason === 'typo' ||
      rawReason === 'unclear' ||
      rawReason === 'duplicate'
        ? rawReason
        : 'other';
    const note = sanitizeString(req.body?.note, 400);

    const rawId = sanitizeString(req.body?.id, 64);
    const reportId =
      rawId && isValidSafeId(rawId)
        ? rawId
        : `rep_${Date.now()}_${crypto.randomBytes(2).toString('hex')}`;

    const rawVisitor = sanitizeString(req.body?.visitorId, 48).replace(/[^A-Za-z0-9_-]/g, '');
    const visitorId = rawVisitor.length >= 6 ? rawVisitor : '';

    const state = loadAdminState();
    let reporterUid = 'guest_local';
    let reporterName = sanitizeString(req.body?.reporterName, 80) || 'Mehmon o‘quvchi';
    let reporterTelegramId = isValidRealTelegramId(req.body?.telegramId);

    const bearer = extractBearerToken(req.headers.authorization);
    if (bearer) {
      const verified = await verifyFirebaseIdToken(bearer);
      if (verified) {
        reporterUid = verified.uid;
        if (!req.body?.reporterName && verified.email) {
          reporterName = verified.email.split('@')[0].slice(0, 60);
        }
        const linkedTg = state.telegramLinks[verified.uid]?.telegramChatId;
        if (!reporterTelegramId && linkedTg) {
          reporterTelegramId = isValidRealTelegramId(linkedTg);
        }
      }
    }

    if (reporterUid === 'guest_local') {
      if (reporterTelegramId) {
        reporterUid = `tg_${reporterTelegramId}`;
        if (reporterName === 'Mehmon o‘quvchi') {
          const subName = state.subscribers[reporterTelegramId]?.fullName;
          reporterName = subName || `Telegram foydalanuvchi ${reporterTelegramId.slice(-4)}`;
        }
      } else if (visitorId) {
        reporterUid = `visitor_${visitorId}`;
      }
    }

    const now = Date.now();
    const list = Array.isArray(state.questionReports) ? state.questionReports : [];
    const existing = list.find((item) => item.id === reportId);
    if (existing) {
      if (reporterTelegramId && !existing.reporterTelegramId) {
        existing.reporterTelegramId = reporterTelegramId;
        existing.updatedAt = now;
        schedulePersistAdminState();
      }
      return res.json({ ok: true, duplicate: true, report: toPublicReport(existing) });
    }

    const record: QuestionReportRecord = {
      id: reportId,
      questionId,
      questionPrompt,
      subject,
      reason,
      note,
      reporterUid,
      reporterName,
      reporterTelegramId: reporterTelegramId || undefined,
      visitorId: visitorId || undefined,
      status: 'open',
      adminNote: '',
      resolvedAt: null,
      createdAt: now,
      updatedAt: now,
    };

    state.questionReports = [record, ...list].slice(0, 300);
    schedulePersistAdminState();
    return res.json({ ok: true, report: toPublicReport(record) });
  });

  app.get('/api/reports/mine', async (req: Request, res: Response) => {
    let verifiedUid = '';
    const bearer = extractBearerToken(req.headers.authorization);
    if (bearer) {
      const verified = await verifyFirebaseIdToken(bearer);
      if (verified) verifiedUid = verified.uid;
    }

    const tgId = isValidRealTelegramId(req.query?.telegramId);
    const rawVisitor = sanitizeString(req.query?.visitorId, 48).replace(/[^A-Za-z0-9_-]/g, '');
    const visitorId = rawVisitor.length >= 6 ? rawVisitor : '';

    if (!verifiedUid && !tgId && !visitorId) {
      return res.json({ ok: true, reports: [] });
    }

    const state = loadAdminState();
    const list = Array.isArray(state.questionReports) ? state.questionReports : [];
    const matched = list
      .filter((r) => {
        if (verifiedUid && r.reporterUid === verifiedUid) return true;
        if (tgId && (r.reporterTelegramId === tgId || r.reporterUid === `tg_${tgId}`)) return true;
        if (visitorId && (r.visitorId === visitorId || r.reporterUid === `visitor_${visitorId}`)) return true;
        return false;
      })
      .sort((a, b) => b.updatedAt - a.updatedAt)
      .slice(0, 30)
      .map(toPublicReport);

    return res.json({ ok: true, reports: matched });
  });

  app.get('/api/admin/reports', requireAdminAuth, (_req: Request, res: Response) => {
    const state = loadAdminState();
    const list = (Array.isArray(state.questionReports) ? state.questionReports : [])
      .slice()
      .sort((a, b) => b.createdAt - a.createdAt)
      .map(toPublicReport);
    return res.json({ ok: true, reports: list });
  });

  app.patch('/api/admin/reports/:id', requireAdminAuth, async (req: Request, res: Response) => {
    const id = sanitizeString(req.params.id, 64);
    if (!isValidSafeId(id)) {
      return res.status(400).json({ error: 'Xabar ID noto‘g‘ri.' });
    }
    const rawStatus = String(req.body?.status || '');
    if (rawStatus !== 'open' && rawStatus !== 'resolved' && rawStatus !== 'dismissed') {
      return res.status(400).json({ error: 'Noto‘g‘ri holat qiymati.' });
    }
    const nextStatus = rawStatus as QuestionReportRecord['status'];
    const adminNote =
      typeof req.body?.adminNote === 'string' ? sanitizeString(req.body.adminNote, 300) : undefined;

    const state = loadAdminState();
    const list = Array.isArray(state.questionReports) ? state.questionReports : [];
    let item = list.find((r) => r.id === id);
    const now = Date.now();

    if (!item) {
      // Allow resolving/notifying Firestore-originated reports that were not yet mirrored to server
      const fallbackQuestionId = sanitizeString(req.body?.questionId, 80);
      const fallbackPrompt = sanitizeString(req.body?.questionPrompt, 600);
      const fallbackUid = sanitizeString(req.body?.reporterUid, 128);
      if (!fallbackQuestionId && !fallbackPrompt && !fallbackUid) {
        return res.status(404).json({ error: 'Xato savol xabari topilmadi.' });
      }
      const rawSubject = String(req.body?.subject || '');
      const subject: QuestionReportRecord['subject'] =
        rawSubject === 'matematika' || rawSubject === 'mantiq' || rawSubject === 'ingliz_tili'
          ? rawSubject
          : 'matematika';
      const rawReason = String(req.body?.reason || 'other');
      const reason: QuestionReportRecord['reason'] =
        rawReason === 'wrong_answer' ||
        rawReason === 'typo' ||
        rawReason === 'unclear' ||
        rawReason === 'duplicate'
          ? rawReason
          : 'other';
      const linkedTgFromUid =
        fallbackUid && state.telegramLinks[fallbackUid]?.telegramChatId
          ? isValidRealTelegramId(state.telegramLinks[fallbackUid].telegramChatId)
          : '';
      item = {
        id,
        questionId: fallbackQuestionId || 'unknown',
        questionPrompt: fallbackPrompt || 'Savol',
        subject,
        reason,
        note: sanitizeString(req.body?.note, 400),
        reporterUid: fallbackUid || 'guest_local',
        reporterName: sanitizeString(req.body?.reporterName, 80) || 'O‘quvchi',
        reporterTelegramId: isValidRealTelegramId(req.body?.reporterTelegramId) || linkedTgFromUid || undefined,
        status: 'open',
        adminNote: '',
        resolvedAt: null,
        createdAt: now,
        updatedAt: now,
      };
      state.questionReports = [item, ...list].slice(0, 300);
    }

    const prevStatus = item.status;
    item.status = nextStatus;
    if (adminNote !== undefined) item.adminNote = adminNote;
    item.resolvedAt = nextStatus === 'open' ? null : now;
    item.updatedAt = now;
    schedulePersistAdminState();

    // Notify reporter via Telegram if linked and status moved to resolved/dismissed
    let notifiedTelegram = false;
    const realTgId =
      isValidRealTelegramId(item.reporterTelegramId) ||
      (item.reporterUid.startsWith('tg_') ? isValidRealTelegramId(item.reporterUid.slice(3)) : '') ||
      (state.telegramLinks[item.reporterUid]?.telegramChatId
        ? isValidRealTelegramId(state.telegramLinks[item.reporterUid].telegramChatId)
        : '');
    const botToken = (process.env.TELEGRAM_BOT_TOKEN || process.env.TELEGRAM_SUB_BOT_TOKEN || '').trim();
    if (
      botToken &&
      realTgId &&
      prevStatus !== nextStatus &&
      (nextStatus === 'resolved' || nextStatus === 'dismissed')
    ) {
      const shortPrompt = item.questionPrompt.slice(0, 120);
      const header =
        nextStatus === 'resolved'
          ? '✅ Xato haqidagi xabaringiz ko‘rib chiqildi va hal qilindi!'
          : 'ℹ️ Xato haqidagi xabaringiz ko‘rib chiqildi.';
      const lines = [header, `Savol: ${shortPrompt}${item.questionPrompt.length > 120 ? '...' : ''}`];
      if (item.adminNote) {
        lines.push(`Ustoz izohi: ${item.adminNote}`);
      } else if (nextStatus === 'resolved') {
        lines.push('Rahmat! Savol tekshirildi va kerakli tuzatish kiritildi.');
      }
      const sendRes = await callTelegramApi(botToken, 'sendMessage', {
        chat_id: realTgId,
        text: lines.join('\n'),
      }).catch(() => ({ ok: false }));
      notifiedTelegram = Boolean(sendRes.ok);
    }

    return res.json({ ok: true, report: toPublicReport(item), notifiedTelegram });
  });

  app.delete('/api/admin/reports/:id', requireAdminAuth, (req: Request, res: Response) => {
    const id = sanitizeString(req.params.id, 64);
    if (!isValidSafeId(id)) {
      return res.status(400).json({ error: 'Xabar ID noto‘g‘ri.' });
    }
    const state = loadAdminState();
    const list = Array.isArray(state.questionReports) ? state.questionReports : [];
    const next = list.filter((r) => r.id !== id);
    if (next.length !== list.length) {
      state.questionReports = next;
      schedulePersistAdminState();
    }
    return res.json({ ok: true, deleted: list.length - next.length });
  });
}
