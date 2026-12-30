import type { Request, Response } from 'express';
import { callTelegramApi, sanitizeString } from '../shared.js';

const FILE_ID_RE = /^[A-Za-z0-9_-]{10,200}$/;
const FILE_PATH_RE = /^[A-Za-z0-9_./-]{1,200}$/;
const MAX_RECEIPT_BYTES = 5 * 1024 * 1024;

const ALLOWED_EXT_MIME: Record<string, string> = {
  jpg: 'image/jpeg',
  jpeg: 'image/jpeg',
  png: 'image/png',
  webp: 'image/webp',
  pdf: 'application/pdf',
};

/**
 * Authenticated proxy streaming a Telegram receipt photo or PDF to the Admin Panel
 * without exposing bot tokens. Tries TELEGRAM_SUB_BOT_TOKEN first, then TELEGRAM_BOT_TOKEN.
 */
export async function handleTelegramFileProxy(req: Request, res: Response): Promise<Response> {
  const rawFileId =
    typeof req.params.fileId === 'string' && req.params.fileId.trim()
      ? req.params.fileId
      : typeof req.query.file_id === 'string'
        ? req.query.file_id
        : '';
  const fileId = sanitizeString(rawFileId, 200);
  if (!FILE_ID_RE.test(fileId)) {
    return res.status(400).json({ error: 'Noto‘g‘ri fayl ID.' });
  }

  const tokens = [
    (process.env.TELEGRAM_SUB_BOT_TOKEN || '').trim(),
    (process.env.TELEGRAM_BOT_TOKEN || '').trim(),
  ].filter((t, i, arr) => t.length > 0 && arr.indexOf(t) === i);

  if (tokens.length === 0) {
    console.error('[telegram/file] Neither TELEGRAM_SUB_BOT_TOKEN nor TELEGRAM_BOT_TOKEN is configured.');
    return res.status(503).json({ error: 'Telegram bot token sozlanmagan.' });
  }

  let lastReason = '';
  for (let i = 0; i < tokens.length; i += 1) {
    const token = tokens[i];
    const info = await callTelegramApi(token, 'getFile', { file_id: fileId }).catch((err: unknown) => ({
      ok: false,
      status: 500,
      description: err instanceof Error ? err.message : 'Network error',
      result: undefined,
    }));

    const rawPath =
      info.ok && info.result && typeof info.result === 'object'
        ? String((info.result as { file_path?: unknown }).file_path || '')
        : '';
    if (!rawPath || rawPath.includes('..') || rawPath.startsWith('/') || !FILE_PATH_RE.test(rawPath)) {
      lastReason = info.description || `getFile HTTP ${info.status}`;
      continue;
    }

    const ext = rawPath.split('.').pop()?.toLowerCase() || '';
    const safeMime = ALLOWED_EXT_MIME[ext];
    if (!safeMime) {
      return res.status(415).json({ error: 'Qo‘llab-quvvatlanmaydigan fayl formati.' });
    }

    try {
      const fileUrl = `https://api.telegram.org/file/bot${token}/${rawPath}`;
      const fileRes = await fetch(fileUrl, {
        signal: AbortSignal.timeout(10_000),
      });
      if (!fileRes.ok) {
        lastReason = `download HTTP ${fileRes.status}`;
        continue;
      }
      const arrBuf = await fileRes.arrayBuffer();
      if (arrBuf.byteLength === 0 || arrBuf.byteLength > MAX_RECEIPT_BYTES) {
        return res.status(413).json({ error: 'Chek fayli hajmi juda katta.' });
      }
      res.setHeader('Content-Type', safeMime);
      res.setHeader('X-Content-Type-Options', 'nosniff');
      res.setHeader('Cache-Control', 'private, max-age=300');
      return res.send(Buffer.from(arrBuf));
    } catch (err) {
      lastReason = err instanceof Error ? err.message : 'Download error';
      continue;
    }
  }

  console.error('[telegram/file] Could not fetch receipt file from Telegram:', {
    fileIdPrefix: fileId.slice(0, 12),
    tokensTried: tokens.length,
    lastReason,
  });
  return res.status(404).json({
    error: 'Telegramdan chek rasmini yuklab bo‘lmadi (fayl eskirgan yoki bot tokeni mos emas).',
  });
}
