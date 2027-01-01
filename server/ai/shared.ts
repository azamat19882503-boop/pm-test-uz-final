import { GoogleGenAI } from '@google/genai';

export const ai = new GoogleGenAI({
  apiKey: process.env.GEMINI_API_KEY,
  httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
});

// Audio transcription and TTS require v1beta (SDK 3.0+ defaults to v1).
export const audioAi = new GoogleGenAI({
  apiKey: process.env.GEMINI_API_KEY,
  apiVersion: 'v1beta',
  httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
});

export const MODEL_NAME = 'gemini-helium';
export const FAST_TUTOR_MODEL_NAME = 'gemini-2.5-flash';
export const STUDY_PLAN_MODEL_NAME = 'gemini-2.5-flash';
export const BOOK_EXTRACT_MODEL_NAME = 'gemini-2.5-flash';
export const TTS_MODEL_NAME = 'gemini-3.8-flash-lite-tts';

export const TTS_TIMEOUT_MS = 28_000;
export const AI_HINT_TIMEOUT_MS = 45_000;
export const AI_EXPLAIN_TIMEOUT_MS = 45_000;
export const AI_CLONE_TIMEOUT_MS = 25_000;
export const AI_CHAT_TIMEOUT_MS = 20_000;
export const AI_WEEKLY_REPORT_TIMEOUT_MS = 22_000;
export const AI_STUDY_PLAN_TIMEOUT_MS = 50_000;
export const AI_CLONE_BATCH_TIMEOUT_MS = 35_000;

export const AI_TIMEOUT_MSG_UZ =
  'Ustoz javob berishi kutilganidan uzoq davom etdi. Iltimos, qayta urinib ko‘ring.';

export class AiTimeoutError extends Error {
  readonly code = 'AI_TIMEOUT';
  constructor(message: string) {
    super(message);
    this.name = 'AbortError';
  }
}

export async function runWithTimeout<T>(
  task: (signal: AbortSignal) => Promise<T>,
  timeoutMs: number,
  timeoutMessage = 'AI javob berishi ko‘p vaqt oldi (vaqt tugadi).',
): Promise<T> {
  const controller = new AbortController();
  let timer: ReturnType<typeof setTimeout> | undefined;
  const timeoutPromise = new Promise<never>((_, reject) => {
    timer = setTimeout(() => {
      const err = new AiTimeoutError(timeoutMessage);
      controller.abort(err);
      reject(err);
    }, Math.max(1000, timeoutMs));
  });
  try {
    return await Promise.race([task(controller.signal), timeoutPromise]);
  } finally {
    if (timer) clearTimeout(timer);
  }
}

export function hasConfiguredGeminiKey(): boolean {
  const key = (process.env.GEMINI_API_KEY || '').trim();
  return key.length > 0 && !key.startsWith('__AIST');
}

function redactSecrets(text: string): string {
  return text
    .replace(/AIza[0-9A-Za-z_-]{10,}/g, '[redacted]')
    .replace(/([?&]key=)[^&\s]+/gi, '$1[redacted]')
    .replace(/Bearer\s+[A-Za-z0-9._-]+/gi, 'Bearer [redacted]')
    .slice(0, 260);
}

export function getApiErrorMessage(
  err: unknown,
  includeDetail = false,
): { status: number; message: string } {
  const raw = err instanceof Error ? err.message : String(err);
  const safeDetail = includeDetail ? redactSecrets(raw) : '';

  if (
    err instanceof AiTimeoutError ||
    (err instanceof Error && err.name === 'AbortError') ||
    raw.includes('AI_TIMEOUT') ||
    raw.includes('DEADLINE_EXCEEDED') ||
    raw.includes('ETIMEDOUT') ||
    raw.includes('504') ||
    raw.toLowerCase().includes('timed out')
  ) {
    return {
      status: 504,
      message: includeDetail
        ? 'AI javob berishi ko‘p vaqt oldi (vaqt tugadi). Rasmni kichikroq/tiniqroq kesib qayta urinib ko‘ring.'
        : AI_TIMEOUT_MSG_UZ,
    };
  }
  if (
    raw.includes('API_KEY_INVALID') ||
    raw.includes('PERMISSION_DENIED') ||
    raw.includes('UNAUTHENTICATED') ||
    raw.includes('401') ||
    raw.includes('403')
  ) {
    return {
      status: raw.includes('401') || raw.includes('UNAUTHENTICATED') ? 401 : 403,
      message: includeDetail
        ? `API kaliti tasdiqlanmagan yoki ruxsat yo‘q (${safeDetail}). Settings → Secrets bo‘limidan GEMINI_API_KEY ni tekshiring.`
        : 'Ustoz yordamchisi vaqtincha faol emas (API kaliti tasdiqlanmagan). Iltimos, birozdan keyin qayta urinib ko‘ring.',
    };
  }
  if (raw.includes('RESOURCE_EXHAUSTED') || raw.includes('429')) {
    return {
      status: 429,
      message: includeDetail
        ? `So‘rovlar chegarasiga yetdi (429): ${safeDetail}`
        : "So‘rovlar chegarasiga yetdi. Birozdan so‘ng qayta urinib ko‘ring.",
    };
  }
  if (raw.includes('NOT_FOUND') || raw.includes('404')) {
    return {
      status: 404,
      message: includeDetail
        ? `AI modeli topilmadi (404): ${safeDetail}`
        : 'Ustoz xizmati modeli topilmadi. Keyinroq qayta urinib ko‘ring.',
    };
  }
  if (raw.includes('INVALID_ARGUMENT') || raw.includes('400')) {
    return {
      status: 400,
      message: includeDetail
        ? `So‘rov yoki rasm formati noto‘g‘ri (400): ${safeDetail}`
        : 'So‘rov ma’lumotlari noto‘g‘ri yuborildi. Qayta urinib ko‘ring.',
    };
  }
  return {
    status: 500,
    message: includeDetail
      ? `AI bilan bog‘lanishda xatolik: ${safeDetail}`
      : "Ustoz bilan bog‘lanishda xatolik yuz berdi. Qayta urinib ko‘ring.",
  };
}

export function stripJsonCodeFences(raw: string): string {
  return raw
    .replace(/^```(?:json)?\s*/i, '')
    .replace(/\s*```$/i, '')
    .trim();
}
