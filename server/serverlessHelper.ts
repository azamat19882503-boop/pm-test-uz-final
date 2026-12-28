import express, { type Express, type NextFunction, type Request, type Response } from 'express';

/**
 * Creates an Express instance configured for Vercel Serverless Functions and local dev:
 * iframe-safe security headers, pre-parsed body guard, JSON/urlencoded body parsers.
 */
export function createBaseServerlessApp(): Express {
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

  // Guard for runtimes (like Vercel) that may pre-parse req.body before Express executes
  app.use((req: Request, _res: Response, next: NextFunction) => {
    const rawReq = req as unknown as { body?: unknown; _body?: boolean };
    if (
      rawReq.body !== undefined &&
      rawReq.body !== null &&
      !Buffer.isBuffer(rawReq.body) &&
      typeof rawReq.body === 'object'
    ) {
      rawReq._body = true;
    }
    next();
  });

  app.use(express.json({ limit: '50mb' }));
  app.use(express.urlencoded({ limit: '50mb', extended: true }));

  return app;
}

/**
 * Attaches structured JSON error handling and clean JSON 404 for unknown /api/* paths.
 */
export function attachServerlessErrorAndNotFound(app: Express): void {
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

  app.use('/api', (req: Request, res: Response) => {
    res.status(404).json({
      error: 'API manzil topilmadi.',
      path: req.path,
    });
  });
}

/**
 * Safely normalizes Vercel rewrite URLs (e.g. `/api/admin?__path=admin/overview&range=7d`
 * -> `/api/admin/overview?range=7d`) while preventing path traversal outside `/api/`.
 */
export function normalizeVercelRequestUrl(req: Request): void {
  const rawUrl = typeof req.url === 'string' ? req.url : '/';
  let parsed: URL;
  try {
    parsed = new URL(rawUrl, 'http://localhost');
  } catch {
    return;
  }

  const rewrittenSubPath = parsed.searchParams.get('__path');
  if (rewrittenSubPath === null) return;

  parsed.searchParams.delete('__path');
  const cleaned = rewrittenSubPath
    .replace(/^\/+/, '')
    .split('/')
    .filter((segment) => segment.length > 0 && segment !== '.' && segment !== '..')
    .join('/');

  const qs = parsed.searchParams.toString();
  req.url = `/api/${cleaned}${qs ? `?${qs}` : ''}`;
}

export function wrapServerlessHandler(app: Express): (req: Request, res: Response) => void {
  return (req: Request, res: Response): void => {
    normalizeVercelRequestUrl(req);
    app(req, res);
  };
}
