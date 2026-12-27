import type { Subject } from '../../../types';

export const INACTIVE_THRESHOLD_MS = 48 * 60 * 60 * 1000;
export const CHAT_ID_RE = /^-?\d{5,20}$/;
export const LETTERS = ['A', 'B', 'C', 'D'];

export const SUBJECT_LABELS: Record<Subject, string> = {
  matematika: 'Matematika',
  mantiq: 'Mantiq',
  ingliz_tili: 'Ingliz tili',
};

export interface InactiveRecipient {
  chatId: string;
  name: string;
  lastActiveMs: number;
  source: 'student' | 'bot';
}

export function toMs(val: unknown): number {
  if (typeof val === 'number' && Number.isFinite(val)) return val;
  if (val && typeof val === 'object') {
    const maybe = val as { toMillis?: () => number; seconds?: number };
    if (typeof maybe.toMillis === 'function') {
      try {
        return maybe.toMillis();
      } catch {
        return 0;
      }
    }
    if (typeof maybe.seconds === 'number') {
      return maybe.seconds * 1000;
    }
  }
  if (typeof val === 'string') {
    const trimmed = val.trim();
    if (!trimmed) return 0;
    if (/^\d{4}-\d{2}-\d{2}$/.test(trimmed)) {
      const parsed = Date.parse(`${trimmed}T23:59:59Z`);
      return Number.isFinite(parsed) ? parsed : 0;
    }
    const parsed = Date.parse(trimmed);
    return Number.isFinite(parsed) ? parsed : 0;
  }
  return 0;
}

export function formatLastActiveUz(ms: number): string {
  if (!ms || ms <= 0) return 'Hali test ishlamagan';
  const hours = Math.floor((Date.now() - ms) / (60 * 60 * 1000));
  if (hours < 24) return `${Math.max(1, hours)} soat oldin`;
  const days = Math.floor(hours / 24);
  return `${days} kun oldin`;
}

export function drawWrappedText(
  ctx: CanvasRenderingContext2D,
  text: string,
  x: number,
  y: number,
  maxWidth: number,
  lineHeight: number,
  maxLines = 6,
): number {
  const words = text.split(/\s+/);
  let line = '';
  let lines = 0;
  let curY = y;
  for (let i = 0; i < words.length; i += 1) {
    const test = line ? `${line} ${words[i]}` : words[i];
    if (ctx.measureText(test).width > maxWidth && line) {
      ctx.fillText(line, x, curY);
      line = words[i];
      curY += lineHeight;
      lines += 1;
      if (lines >= maxLines - 1) {
        const rest = [line, ...words.slice(i + 1)].join(' ');
        ctx.fillText(rest.length > 72 ? `${rest.slice(0, 69)}...` : rest, x, curY);
        return curY + lineHeight;
      }
    } else {
      line = test;
    }
  }
  if (line) {
    ctx.fillText(line, x, curY);
    curY += lineHeight;
  }
  return curY;
}
