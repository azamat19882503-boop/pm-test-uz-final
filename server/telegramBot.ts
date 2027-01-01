import type { Express, Request, Response } from 'express';
import {
  awaitPendingStateWrites,
  flushPersistAdminState,
  hasRemoteStateBackend,
  hydrateAdminStateFromRemote,
  resolvePublicOrigin,
} from './shared.js';
import {
  registerTelegramAuthRoutes,
  verifyTelegramWebhookSecret,
} from './telegram/authHelpers.js';
import { registerTelegramAdminRoutes } from './telegram/adminRoutes.js';
import {
  handleAdminWebhookPost,
  handleTelegramSubWebhookUpdate,
  type TelegramUpdateLike,
} from './telegram/commands.js';
import {
  activateApprovedSubscription,
  handleSubStartDeepLink,
  registerSubscriptionStatusRoute,
  rejectPendingSubscription,
} from './telegram/subscriptions.js';
import { requireAdminAuth } from './adminAuth.js';
import { handleTelegramFileProxy } from './telegram/fileProxy.js';

export {
  activateApprovedSubscription,
  handleSubStartDeepLink,
  handleTelegramSubWebhookUpdate,
  rejectPendingSubscription,
  verifyTelegramWebhookSecret,
  type TelegramUpdateLike,
};

/**
 * Registers only Telegram webhook endpoints (`/api/telegram/admin-webhook`,
 * `/api/telegram-webhook`, `/api/telegram/sub-webhook`). Used by `api/telegram-webhook.ts`.
 */
export function registerTelegramWebhookRoutes(app: Express): void {
  // Telegram Admin Bot Webhook (forwarded quizzes / text -> drafts inbox + sub approvals)
  app.post('/api/telegram/admin-webhook', (req: Request, res: Response) => {
    void handleAdminWebhookPost(req, res);
  });

  const handleExpressSubWebhook = async (req: Request, res: Response) => {
    if (!verifyTelegramWebhookSecret(req.headers['x-telegram-bot-api-secret-token'])) {
      return res.status(401).json({ ok: false, error: 'Invalid webhook secret.' });
    }
    try {
      if (hasRemoteStateBackend()) {
        await hydrateAdminStateFromRemote(true);
      }
      await handleTelegramSubWebhookUpdate(req.body, {
        webAppUrl: resolvePublicOrigin(req),
      });
      flushPersistAdminState();
      await awaitPendingStateWrites();
      return res.json({ ok: true });
    } catch (err) {
      console.error('Telegram webhook processing error:', err);
      flushPersistAdminState();
      await awaitPendingStateWrites().catch(() => undefined);
      return res.status(500).json({ ok: false, error: 'Webhook processing error.' });
    }
  };

  app.get('/api/telegram-webhook', (_req: Request, res: Response) => {
    return res.status(200).json({ ok: true, status: 'Telegram webhook is working!' });
  });
  app.post('/api/telegram-webhook', handleExpressSubWebhook);

  // Backwards-compatible alias for earlier webhook URL
  app.post('/api/telegram/sub-webhook', handleExpressSubWebhook);

  // Authenticated Telegram receipt image/PDF proxy (matched by Vercel /api/telegram/(.*) rewrite)
  app.get('/api/telegram/file', requireAdminAuth, (req: Request, res: Response) => {
    void handleTelegramFileProxy(req, res);
  });
}

/**
 * Registers all Telegram routes (admin, subscription status, auth, and webhooks).
 */
export function registerTelegramBotRoutes(app: Express): void {
  registerTelegramAdminRoutes(app);
  registerSubscriptionStatusRoute(app);
  registerTelegramAuthRoutes(app);
  registerTelegramWebhookRoutes(app);
}
