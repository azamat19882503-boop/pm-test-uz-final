import 'dotenv/config';
import express, { type NextFunction, type Request, type Response } from 'express';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { hasConfiguredGeminiKey, registerAiRoutes } from './server/aiRoutes.ts';
import { registerAdminRoutes } from './server/adminRoutes.ts';
import { registerTelegramBotRoutes } from './server/telegramBot.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT) || 3000;
const isProduction = process.env.NODE_ENV === 'production';

async function createApp() {
  const app = express();
  app.disable('x-powered-by');
  app.set('trust proxy', 1);

  // Security headers (iframe-safe: no X-Frame-Options)
  app.use((_req, res, next) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
    res.setHeader('Permissions-Policy', 'camera=(), microphone=(self), geolocation=()');
    res.setHeader('X-DNS-Prefetch-Control', 'off');
    next();
  });

  app.use(express.json({ limit: '50mb' }));
  app.use(express.urlencoded({ limit: '50mb', extended: true }));

  app.get('/api/health', (_req: Request, res: Response) => {
    res.json({
      status: 'ok',
      uptimeSeconds: Math.round(process.uptime()),
      aiConfigured: hasConfiguredGeminiKey(),
      telegramConfigured: Boolean((process.env.TELEGRAM_BOT_TOKEN || '').trim()),
      subBotConfigured: Boolean((process.env.TELEGRAM_SUB_BOT_TOKEN || '').trim()),
    });
  });

  registerAiRoutes(app);
  registerAdminRoutes(app);
  registerTelegramBotRoutes(app);

  // Always return structured JSON errors for API routes (e.g. 413 payload too large, invalid JSON)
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

  // Mount Vite middleware in dev or serve static dist in prod
  if (!isProduction) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true, hmr: false },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(__dirname, 'dist');
    if (fs.existsSync(distPath)) {
      app.use(
        express.static(distPath, {
          maxAge: '7d',
          setHeaders: (res, filePath) => {
            if (filePath.endsWith('.html') || filePath.endsWith('sw.js')) {
              res.setHeader('Cache-Control', 'no-cache');
            }
          },
        }),
      );
      app.get('*', (_req, res) => {
        res.setHeader('Cache-Control', 'no-cache');
        res.sendFile(path.resolve(distPath, 'index.html'));
      });
    }
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`PM-Ustoz server running on http://localhost:${PORT}`);
  });
}

createApp().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
