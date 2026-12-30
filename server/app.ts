import type { Express, NextFunction, Request, Response } from 'express';
import { hasConfiguredGeminiKey, registerAiRoutes } from './aiRoutes.js';
import { registerAdminRoutes } from './adminRoutes.js';
import { registerTelegramBotRoutes } from './telegramBot.js';
import { createBaseServerlessApp } from './serverlessHelper.js';
import { getFirebaseProjectId } from './firebaseToken.js';
import { createAdminStateMiddleware, getAdminStateStorageMode } from './shared.js';

/**
 * Shared Express application mounting all `/api/*` routes for local/preview server (`server.ts`).
 */
export function createApiApp(): Express {
  const app = createBaseServerlessApp();

  app.get('/api/health', (_req: Request, res: Response) => {
    res.json({
      status: 'ok',
      uptimeSeconds: Math.round(process.uptime()),
      runtime: process.env.VERCEL ? 'vercel-serverless' : 'node-server',
      stateStorage: getAdminStateStorageMode(),
      aiConfigured: hasConfiguredGeminiKey(),
      firebaseConfigured: Boolean(getFirebaseProjectId()),
      telegramConfigured: Boolean((process.env.TELEGRAM_BOT_TOKEN || '').trim()),
      subBotConfigured: Boolean((process.env.TELEGRAM_SUB_BOT_TOKEN || '').trim()),
    });
  });

  app.use(
    [
      '/api/admin',
      '/api/subscriptions',
      '/api/analytics',
      '/api/lms',
      '/api/olympiad',
      '/api/reports',
      '/api/telegram',
      '/api/telegram-webhook',
      '/api/auth',
    ],
    createAdminStateMiddleware(),
  );

  registerAiRoutes(app);
  registerAdminRoutes(app);
  registerTelegramBotRoutes(app);

  // Always return structured JSON errors for API routes
  app.use('/api', (err: unknown, _req: Request, res: Response, _next: NextFunction) => {
    const e = err as { type?: string; status?: number; statusCode?: number; message?: string };
    if (e?.type === 'entity.too.large' || e?.status === 413 || e?.statusCode === 413) {
      return res.status(413).json({
        error: 'Yuklangan rasm hajmi juda katta (50MB chegaradan oshdi). Iltimos, kichikroq rasm yuklang.',
      });
    }
    if (e instanceof SyntaxError || e?.type === 'entity.parse.failed') {
      return res.status(400).json({
        error: 'Serverga yuborilgan ma’lumot (JSON) formati noto‘g‘ri.',
      });
    }
    const status = typeof e?.status === 'number' && e.status >= 400 && e.status < 600 ? e.status : 500;
    console.error('Unhandled API error:', err);
    return res.status(status).json({
      error: e?.message ? `Server xatosi: ${e.message.slice(0, 220)}` : 'Kutilmagan server xatosi yuz berdi.',
    });
  });

  return app;
}
