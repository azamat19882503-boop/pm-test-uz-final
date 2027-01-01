export const DEFAULT_BOT_HANDLE = 'PM_Mentis_bot';
export const DEFAULT_SUB_BOT_HANDLE = 'PM_Test_obuna_bot';
export const DEFAULT_CHANNEL_HANDLE = 'PM_Mentis_uz';
export const LEGACY_SUB_BOT_HANDLE = 'PM_Mentis_obuna_bot';

export const DEFAULT_BOT_USERNAME = `@${DEFAULT_BOT_HANDLE}`;
export const DEFAULT_SUB_BOT_USERNAME = `@${DEFAULT_SUB_BOT_HANDLE}`;
export const DEFAULT_CHANNEL_USERNAME = `@${DEFAULT_CHANNEL_HANDLE}`;
export const LEGACY_SUB_BOT_USERNAME = `@${LEGACY_SUB_BOT_HANDLE}`;

const NON_SUB_BOT_HANDLES = new Set([
  LEGACY_SUB_BOT_HANDLE.toLowerCase(),
  'pm_test_uz_bot',
  DEFAULT_BOT_HANDLE.toLowerCase(),
]);

export const DEFAULT_SITE_URL = 'https://pm-test.uz';
export const DEFAULT_SITE_DOMAIN = 'pm-test.uz';

export function sanitizeTelegramHandle(raw: string, fallback = DEFAULT_SUB_BOT_HANDLE): string {
  const cleaned = raw.trim().replace(/^@+/, '').replace(/[^A-Za-z0-9_]/g, '');
  if (!cleaned || cleaned === LEGACY_SUB_BOT_HANDLE) return fallback;
  return cleaned.length >= 4 ? cleaned : fallback;
}

/**
 * Ensures subscription/payment links always target the dedicated subscription bot
 * (`@PM_Test_obuna_bot`) rather than legacy or general/main bot handles.
 */
export function normalizeSubBotHandle(raw?: string): string {
  const cleaned = sanitizeTelegramHandle(raw || '', DEFAULT_SUB_BOT_HANDLE);
  if (NON_SUB_BOT_HANDLES.has(cleaned.toLowerCase())) {
    return DEFAULT_SUB_BOT_HANDLE;
  }
  return cleaned;
}

export function ensureAtHandle(raw: string, fallback = DEFAULT_SUB_BOT_USERNAME): string {
  const fallbackHandle = fallback.trim().replace(/^@+/, '');
  return `@${sanitizeTelegramHandle(raw, fallbackHandle)}`;
}

export function telegramUrlFromHandle(raw: string, fallback = DEFAULT_SUB_BOT_HANDLE): string {
  return `https://t.me/${sanitizeTelegramHandle(raw, fallback)}`;
}

export function extractDomainFromUrl(rawUrl: string, fallback = DEFAULT_SITE_DOMAIN): string {
  try {
    const parsed = new URL(rawUrl);
    return parsed.hostname || fallback;
  } catch {
    return fallback;
  }
}

export function resolveSiteOrigin(rawUrl?: string): string {
  const candidate = (rawUrl || '').trim();
  if (!candidate) return '';
  try {
    const parsed = new URL(candidate);
    if (parsed.protocol === 'https:' || parsed.protocol === 'http:') {
      return parsed.origin;
    }
  } catch {
    // Ignore invalid URL strings
  }
  return '';
}

export function rewriteSeoSiteOrigin(html: string, rawOrigin: string): string {
  const origin = resolveSiteOrigin(rawOrigin);
  if (!origin) return html;
  let updated = html;
  updated = updated.replace(
    /(<link\b[^>]*rel="canonical"[^>]*href=")https?:\/\/[^"/]+/i,
    `$1${origin}`,
  );
  updated = updated.replace(
    /(<meta\b[^>]*property="og:url"[^>]*content=")https?:\/\/[^"/]+/i,
    `$1${origin}`,
  );
  updated = updated.replace(
    /(<meta\b[^>]*property="og:image"[^>]*content=")https?:\/\/[^"/]+/i,
    `$1${origin}`,
  );
  updated = updated.replace(
    /(<meta\b[^>]*name="twitter:image"[^>]*content=")https?:\/\/[^"/]+/i,
    `$1${origin}`,
  );
  updated = updated.replace(
    /(<script\b[^>]*type="application\/ld\+json"[^>]*>)([\s\S]*?)(<\/script>)/i,
    (_match, open: string, body: string, close: string) => {
      const nextBody = body
        .replace(/("url"\s*:\s*")https?:\/\/[^"/]+/i, `$1${origin}`)
        .replace(/("image"\s*:\s*")https?:\/\/[^"/]+/i, `$1${origin}`);
      return `${open}${nextBody}${close}`;
    },
  );
  return updated;
}
