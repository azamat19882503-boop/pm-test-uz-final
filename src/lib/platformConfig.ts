import {
  DEFAULT_BOT_HANDLE,
  DEFAULT_BOT_USERNAME,
  DEFAULT_CHANNEL_HANDLE,
  DEFAULT_CHANNEL_USERNAME,
  DEFAULT_SITE_DOMAIN,
  DEFAULT_SITE_URL,
  DEFAULT_SUB_BOT_HANDLE,
  DEFAULT_SUB_BOT_USERNAME,
  LEGACY_SUB_BOT_HANDLE,
  LEGACY_SUB_BOT_USERNAME,
  ensureAtHandle,
  extractDomainFromUrl,
  sanitizeTelegramHandle,
  telegramUrlFromHandle,
} from '../../shared/platformDefaults.ts';

function readViteUrl(raw: unknown, fallback: string): string {
  if (typeof raw !== 'string') return fallback;
  const trimmed = raw.trim().replace(/\/+$/, '');
  return trimmed.startsWith('https://') ? trimmed : fallback;
}

const botUsername = ensureAtHandle(
  String(import.meta.env.VITE_TELEGRAM_BOT_USERNAME || ''),
  DEFAULT_BOT_USERNAME,
);
const subBotUsername = ensureAtHandle(
  String(import.meta.env.VITE_TELEGRAM_SUB_BOT_USERNAME || ''),
  DEFAULT_SUB_BOT_USERNAME,
);
const channelUsername = ensureAtHandle(
  String(import.meta.env.VITE_TELEGRAM_CHANNEL_USERNAME || ''),
  DEFAULT_CHANNEL_USERNAME,
);
const siteUrl = readViteUrl(import.meta.env.VITE_SITE_URL, DEFAULT_SITE_URL);
const siteDomain = extractDomainFromUrl(siteUrl, DEFAULT_SITE_DOMAIN);

export const PLATFORM_CONFIG = {
  botHandle: sanitizeTelegramHandle(botUsername, DEFAULT_BOT_HANDLE),
  botUsername,
  subBotHandle: sanitizeTelegramHandle(subBotUsername, DEFAULT_SUB_BOT_HANDLE),
  subBotUsername,
  subBotUrl: telegramUrlFromHandle(subBotUsername, DEFAULT_SUB_BOT_HANDLE),
  channelHandle: sanitizeTelegramHandle(channelUsername, DEFAULT_CHANNEL_HANDLE),
  channelUsername,
  legacySubBotHandle: LEGACY_SUB_BOT_HANDLE,
  legacySubBotUsername: LEGACY_SUB_BOT_USERNAME,
  siteUrl,
  siteDomain,
} as const;

export { ensureAtHandle, sanitizeTelegramHandle, telegramUrlFromHandle };
