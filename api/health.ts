import type { Request, Response } from 'express';
import { hasConfiguredGeminiKey } from '../server/aiRoutes.js';
import { getAdminStateStorageMode } from '../server/shared.js';
import {
  attachServerlessErrorAndNotFound,
  createBaseServerlessApp,
  wrapServerlessHandler,
} from '../server/serverlessHelper.js';

const app = createBaseServerlessApp();

app.get('/api/health', (_req: Request, res: Response) => {
  res.json({
    status: 'ok',
    uptimeSeconds: Math.round(process.uptime()),
    runtime: process.env.VERCEL ? 'vercel-serverless' : 'node-server',
    stateStorage: getAdminStateStorageMode(),
    aiConfigured: hasConfiguredGeminiKey(),
    telegramConfigured: Boolean((process.env.TELEGRAM_BOT_TOKEN || '').trim()),
    subBotConfigured: Boolean((process.env.TELEGRAM_SUB_BOT_TOKEN || '').trim()),
  });
});

attachServerlessErrorAndNotFound(app);

export default wrapServerlessHandler(app);
