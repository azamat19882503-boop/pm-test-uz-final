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

export const PRIMARY_TEXT_MODEL = 'gemini-2.5-flash';
export const FALLBACK_TEXT_MODELS = ['gemini-2.5-flash-lite', 'gemini-2.5-pro'] as const;
export const TEXT_MODEL_CHAIN: readonly string[] = [
  PRIMARY_TEXT_MODEL,
  ...FALLBACK_TEXT_MODELS,
];

export const MODEL_NAME = PRIMARY_TEXT_MODEL;
export const FAST_TUTOR_MODEL_NAME = PRIMARY_TEXT_MODEL;
export const STUDY_PLAN_MODEL_NAME = PRIMARY_TEXT_MODEL;
export const BOOK_EXTRACT_MODEL_NAME = PRIMARY_TEXT_MODEL;
export const TTS_MODEL_NAME = 'gemini-3.8-flash-lite-tts';

export const TTS_TIMEOUT_MS = 28_000;
export const AI_HINT_TIMEOUT_MS = 45_000;
export const AI_EXPLAIN_TIMEOUT_MS = 45_000;
export const AI_CLONE_TIMEOUT_MS = 25_000;
export const AI_CHAT_TIMEOUT_MS = 25_000;
export const AI_WEEKLY_REPORT_TIMEOUT_MS = 25_000;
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

export interface AiModelAttemptError {
  model: string;
  status: number;
  message: string;
}

export class AiAllModelsFailedError extends Error {
  readonly attempts: AiModelAttemptError[];
  readonly lastModel: string;
  readonly lastStatus: number;
  readonly causeError: unknown;

  constructor(attempts: AiModelAttemptError[], causeError: unknown) {
    const last = attempts[attempts.length - 1];
    const summary = attempts.map((a) => `${a.model}:${a.status}`).join(', ');
    super(`All AI models failed [${summary}]: ${last?.message || 'Unknown error'}`);
    this.name = 'AiAllModelsFailedError';
    this.attempts = attempts;
    this.lastModel = last?.model || PRIMARY_TEXT_MODEL;
    this.lastStatus = last?.status || 500;
    this.causeError = causeError;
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

export function redactSecrets(text: string): string {
  return text
    .replace(/AIza[0-9A-Za-z_-]{10,}/g, '[redacted]')
    .replace(/([?&]key=)[^&\s]+/gi, '$1[redacted]')
    .replace(/Bearer\s+[A-Za-z0-9._-]+/gi, 'Bearer [redacted]')
    .slice(0, 260);
}

export function extractAiErrorStatus(err: unknown): number {
  if (err instanceof AiTimeoutError || (err instanceof Error && err.name === 'AbortError')) {
    return 504;
  }
  const obj = err && typeof err === 'object' ? (err as { status?: unknown; code?: unknown }) : null;
  if (typeof obj?.status === 'number' && obj.status >= 400 && obj.status <= 599) {
    return obj.status;
  }
  const raw = err instanceof Error ? err.message : String(err);
  if (raw.includes('AI_TIMEOUT') || raw.includes('DEADLINE_EXCEEDED') || raw.includes('ETIMEDOUT') || raw.includes('504') || raw.toLowerCase().includes('timed out')) {
    return 504;
  }
  if (raw.includes('UNAUTHENTICATED') || /\b401\b/.test(raw)) return 401;
  if (raw.includes('API_KEY_INVALID') || raw.includes('PERMISSION_DENIED') || /\b403\b/.test(raw)) return 403;
  if (raw.includes('RESOURCE_EXHAUSTED') || /\b429\b/.test(raw)) return 429;
  if (raw.includes('NOT_FOUND') || /\b404\b/.test(raw)) return 404;
  if (raw.includes('INVALID_ARGUMENT') || /\b400\b/.test(raw)) return 400;
  if (raw.includes('UNAVAILABLE') || /\b503\b/.test(raw)) return 503;
  return 500;
}

export type TextInteractionParams = Omit<
  Parameters<typeof ai.interactions.create>[0],
  'model' | 'stream'
>;

export async function createTextInteractionWithFallback(opts: {
  route: string;
  params: TextInteractionParams;
  timeoutMs: number;
  timeoutMessage?: string;
  models?: readonly string[];
  requireNonEmptyText?: boolean;
}) {
  const models = opts.models && opts.models.length > 0 ? opts.models : TEXT_MODEL_CHAIN;
  const deadline = Date.now() + Math.max(1_000, opts.timeoutMs);
  const attempts: AiModelAttemptError[] = [];
  let lastError: unknown = null;

  for (let i = 0; i < models.length; i += 1) {
    const model = models[i];
    const remainingMs = deadline - Date.now();
    if (remainingMs < 2_500 && i > 0) {
      break;
    }
    const hasMoreFallbacks = i < models.length - 1;
    const attemptTimeoutMs = hasMoreFallbacks
      ? Math.max(8_000, Math.min(remainingMs, Math.floor(opts.timeoutMs * 0.6)))
      : Math.max(3_000, remainingMs);

    try {
      const interaction = await runWithTimeout(
        () =>
          ai.interactions.create({
            ...opts.params,
            model,
            stream: false,
          }),
        attemptTimeoutMs,
        opts.timeoutMessage || AI_TIMEOUT_MSG_UZ,
      );
      if (opts.requireNonEmptyText && !interaction.output_text?.trim()) {
        const emptyErr = new Error(`Model ${model} returned empty output_text`);
        attempts.push({ model, status: 502, message: emptyErr.message });
        lastError = emptyErr;
        console.error('[AI fallback] Empty response from model:', {
          route: opts.route,
          model,
          status: 502,
          attempt: i + 1,
          totalModels: models.length,
        });
        continue;
      }
      if (i > 0) {
        console.info('[AI fallback] Succeeded with fallback model:', {
          route: opts.route,
          model,
          failedModels: attempts.map((a) => `${a.model}:${a.status}`),
        });
      }
      return { interaction, modelUsed: model, attempts };
    } catch (err) {
      const status = extractAiErrorStatus(err);
      const safeMsg = redactSecrets(err instanceof Error ? err.message : String(err));
      attempts.push({ model, status, message: safeMsg });
      lastError = err;
      console.error('[AI fallback] Model request failed:', {
        route: opts.route,
        model,
        status,
        attempt: i + 1,
        totalModels: models.length,
        reason: safeMsg,
      });

      // Invalid/unauthorized API key will fail for every model — stop immediately.
      if (status === 401 || status === 403) {
        throw new AiAllModelsFailedError(attempts, err);
      }
    }
  }

  throw new AiAllModelsFailedError(attempts, lastError);
}

export function getApiErrorMessage(
  err: unknown,
  includeDetail = false,
): { status: number; message: string; debug?: { model: string; status: number } } {
  const isAllFailed = err instanceof AiAllModelsFailedError;
  const effectiveErr = isAllFailed ? err.causeError : err;
  const raw = effectiveErr instanceof Error ? effectiveErr.message : String(effectiveErr);
  const safeDetail = includeDetail ? redactSecrets(raw) : '';
  const debug = isAllFailed
    ? { model: err.lastModel, status: err.lastStatus }
    : undefined;

  if (
    effectiveErr instanceof AiTimeoutError ||
    (effectiveErr instanceof Error && effectiveErr.name === 'AbortError') ||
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
      debug,
    };
  }
  if (
    raw.includes('API_KEY_INVALID') ||
    raw.includes('PERMISSION_DENIED') ||
    raw.includes('UNAUTHENTICATED') ||
    /\b401\b/.test(raw) ||
    /\b403\b/.test(raw)
  ) {
    return {
      status: raw.includes('401') || raw.includes('UNAUTHENTICATED') ? 401 : 403,
      message: includeDetail
        ? `API kaliti tasdiqlanmagan yoki ruxsat yo‘q (${safeDetail}). Settings → Secrets bo‘limidan GEMINI_API_KEY ni tekshiring.`
        : 'Ustoz yordamchisi vaqtincha faol emas (API kaliti tasdiqlanmagan). Iltimos, birozdan keyin qayta urinib ko‘ring.',
      debug,
    };
  }
  if (raw.includes('RESOURCE_EXHAUSTED') || /\b429\b/.test(raw)) {
    return {
      status: 429,
      message: includeDetail
        ? `So‘rovlar chegarasiga yetdi (429): ${safeDetail}`
        : "So‘rovlar chegarasiga yetdi. Birozdan so‘ng qayta urinib ko‘ring.",
      debug,
    };
  }
  if (raw.includes('NOT_FOUND') || /\b404\b/.test(raw)) {
    return {
      status: 404,
      message: includeDetail
        ? `AI modeli topilmadi (404): ${safeDetail}`
        : 'Ustoz xizmati modeli topilmadi. Keyinroq qayta urinib ko‘ring.',
      debug,
    };
  }
  if (raw.includes('INVALID_ARGUMENT') || /\b400\b/.test(raw)) {
    return {
      status: 400,
      message: includeDetail
        ? `So‘rov yoki rasm formati noto‘g‘ri (400): ${safeDetail}`
        : 'So‘rov ma’lumotlari noto‘g‘ri yuborildi. Qayta urinib ko‘ring.',
      debug,
    };
  }
  return {
    status: isAllFailed ? err.lastStatus : 500,
    message: includeDetail
      ? `AI bilan bog‘lanishda xatolik: ${safeDetail}`
      : "Ustoz bilan bog‘lanishda xatolik yuz berdi. Qayta urinib ko‘ring.",
    debug,
  };
}

export function stripJsonCodeFences(raw: string): string {
  return raw
    .replace(/^```(?:json)?\s*/i, '')
    .replace(/\s*```$/i, '')
    .trim();
}
