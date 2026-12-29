const DEFAULT_FETCH_TIMEOUT_MS = 15_000;

export class FetchTimeoutError extends Error {
  readonly code = 'FETCH_TIMEOUT';
  readonly timeoutMs: number;

  constructor(timeoutMs: number, message?: string) {
    super(
      message ||
        'Serverdan javob kutish vaqti tugadi. Internet aloqasini tekshirib qayta urinib ko‘ring.',
    );
    this.name = 'FetchTimeoutError';
    this.timeoutMs = timeoutMs;
  }
}

export function isFetchTimeoutError(err: unknown): err is FetchTimeoutError {
  return err instanceof FetchTimeoutError;
}

/**
 * Runs fetch() with an AbortController timeout (optionally chained with a caller signal).
 */
export async function fetchWithTimeout(
  input: string,
  init: RequestInit = {},
  timeoutMs = DEFAULT_FETCH_TIMEOUT_MS,
  timeoutMessage?: string,
): Promise<Response> {
  const controller = new AbortController();
  let timedOut = false;

  const externalSignal = init.signal;
  const onExternalAbort = () => controller.abort(externalSignal?.reason);
  if (externalSignal) {
    if (externalSignal.aborted) {
      controller.abort(externalSignal.reason);
    } else {
      externalSignal.addEventListener('abort', onExternalAbort, { once: true });
    }
  }

  const timer = window.setTimeout(() => {
    timedOut = true;
    controller.abort();
  }, Math.max(1000, timeoutMs));

  try {
    return await fetch(input, {
      ...init,
      signal: controller.signal,
    });
  } catch (err) {
    if (timedOut) {
      throw new FetchTimeoutError(timeoutMs, timeoutMessage);
    }
    throw err;
  } finally {
    window.clearTimeout(timer);
    if (externalSignal) {
      externalSignal.removeEventListener('abort', onExternalAbort);
    }
  }
}

/**
 * Safely parses a Response body as JSON without throwing on HTML/502/empty payloads.
 */
export async function readJsonSafe<T = Record<string, unknown>>(res: Response): Promise<T | null> {
  const rawText = await res.text().catch(() => '');
  if (!rawText) return null;
  try {
    return JSON.parse(rawText) as T;
  } catch {
    return null;
  }
}
