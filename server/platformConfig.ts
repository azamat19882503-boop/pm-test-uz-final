import {
  DEFAULT_BOT_HANDLE,
  DEFAULT_BOT_USERNAME,
  DEFAULT_CHANNEL_HANDLE,
  DEFAULT_CHANNEL_USERNAME,
  DEFAULT_SITE_URL,
  DEFAULT_SUB_BOT_HANDLE,
  DEFAULT_SUB_BOT_USERNAME,
  LEGACY_SUB_BOT_HANDLE,
  ensureAtHandle,
  normalizeSubBotHandle,
  sanitizeTelegramHandle,
} from '../shared/platformDefaults.js';

export {
  DEFAULT_BOT_HANDLE,
  DEFAULT_BOT_USERNAME,
  DEFAULT_CHANNEL_HANDLE,
  DEFAULT_CHANNEL_USERNAME,
  DEFAULT_SITE_URL,
  DEFAULT_SUB_BOT_HANDLE,
  DEFAULT_SUB_BOT_USERNAME,
  LEGACY_SUB_BOT_HANDLE,
  ensureAtHandle,
  normalizeSubBotHandle,
  sanitizeTelegramHandle,
};

export function getDefaultBotUsername(): string {
  return ensureAtHandle(process.env.TELEGRAM_BOT_USERNAME || '', DEFAULT_BOT_USERNAME);
}

export function getDefaultSubBotUsername(): string {
  return `@${normalizeSubBotHandle(process.env.TELEGRAM_SUB_BOT_USERNAME || '')}`;
}

export function getDefaultChannelUsername(): string {
  return ensureAtHandle(process.env.TELEGRAM_CHANNEL_USERNAME || '', DEFAULT_CHANNEL_USERNAME);
}

export function getDefaultSiteUrl(): string {
  const envUrl = (process.env.APP_URL || '').trim().replace(/\/+$/, '');
  if (envUrl.startsWith('https://')) return envUrl;
  return DEFAULT_SITE_URL;
}
