import { resolveOriginFromHeaders } from '../server/shared.ts';
import {
  handleTelegramSubWebhookUpdate,
  verifyTelegramWebhookSecret,
} from '../server/telegramBot.ts';

const MAX_BODY_BYTES = 1_048_576; // 1 MB safety cap for Telegram Update payloads

interface ServerlessRequest {
  method?: string;
  headers: Record<string, string | string[] | undefined>;
  body?: unknown;
  on?: (event: string, listener: (...args: unknown[]) => void) => unknown;
}

interface ServerlessResponse {
  statusCode: number;
  setHeader: (name: string, value: string) => unknown;
  end: (chunk?: string) => unknown;
  status?: (code: number) => ServerlessResponse;
  json?: (body: unknown) => unknown;
}

function sendJson(res: ServerlessResponse, statusCode: number, payload: unknown): void {
  if (typeof res.status === 'function' && typeof res.json === 'function') {
    const next = res.status(statusCode);
    if (typeof next.json === 'function') {
      next.json(payload);
      return;
    }
  }
  res.statusCode = statusCode;
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.end(JSON.stringify(payload));
}

async function readRawBody(req: ServerlessRequest): Promise<string> {
  if (typeof req.on !== 'function') return '';
  return new Promise<string>((resolve, reject) => {
    const chunks: Buffer[] = [];
    let totalBytes = 0;
    let settled = false;

    req.on!('data', (chunk: unknown) => {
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
    req.on!('end', () => {
      if (settled) return;
      settled = true;
      resolve(Buffer.concat(chunks).toString('utf8'));
    });
    req.on!('error', (err: unknown) => {
      if (settled) return;
      settled = true;
      reject(err instanceof Error ? err : new Error('READ_ERROR'));
    });
  });
}

async function parseUpdateBody(req: ServerlessRequest): Promise<Record<string, unknown> | null> {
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
  return candidate as Record<string, unknown>;
}

/**
 * Vercel Serverless Function for the PM-Ustoz Telegram Webhook (`/api/telegram-webhook`).
 * Handles:
 *  - `/start` (regular start, `login_<token>`, and `sub_<uid>_<plan>` deep links)
 *  - Contact sharing (`message.contact`) with self-contact verification
 *  - 3 subscription tariff buttons (`plan:30d`, `plan:90d`, `plan:180d`) + `show_plans`
 *  - Payment receipt photos (`message.photo`) forwarded to admins with inline buttons
 *  - Admin approval/rejection callbacks (`approve_<key>_<days>`, `reject_<key>`, `noop`)
 */
export default async function handler(
  req: ServerlessRequest,
  res: ServerlessResponse,
): Promise<void> {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Cache-Control', 'no-store');

  const method = (req.method || 'GET').toUpperCase();

  if (method === 'GET') {
    const configured = Boolean(
      (process.env.TELEGRAM_SUB_BOT_TOKEN || process.env.TELEGRAM_BOT_TOKEN || '').trim(),
    );
    sendJson(res, 200, {
      ok: true,
      endpoint: '/api/telegram-webhook',
      configured,
    });
    return;
  }

  if (method !== 'POST') {
    res.setHeader('Allow', 'GET, POST');
    sendJson(res, 405, { ok: false, error: 'Method not allowed. Use POST.' });
    return;
  }

  if (!verifyTelegramWebhookSecret(req.headers['x-telegram-bot-api-secret-token'])) {
    sendJson(res, 401, { ok: false, error: 'Invalid webhook secret.' });
    return;
  }

  let update: Record<string, unknown> | null = null;
  try {
    update = await parseUpdateBody(req);
  } catch (err) {
    if (err instanceof Error && err.message === 'PAYLOAD_TOO_LARGE') {
      sendJson(res, 413, { ok: false, error: 'Payload too large.' });
      return;
    }
    sendJson(res, 400, { ok: false, error: 'Invalid JSON body.' });
    return;
  }

  if (!update) {
    sendJson(res, 400, { ok: false, error: 'Telegram update object is required.' });
    return;
  }

  try {
    const webAppUrl = resolveOriginFromHeaders(req.headers);
    await handleTelegramSubWebhookUpdate(update, { webAppUrl });
    sendJson(res, 200, { ok: true });
  } catch (err) {
    console.error('/api/telegram-webhook error:', err);
    sendJson(res, 500, { ok: false, error: 'Internal webhook error.' });
  }
}
