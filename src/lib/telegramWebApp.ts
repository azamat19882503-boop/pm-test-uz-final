export interface TelegramWebAppUser {
  id: number;
  first_name?: string;
  last_name?: string;
  username?: string;
  language_code?: string;
  photo_url?: string;
}

export interface TelegramWebAppInstance {
  initData?: string;
  initDataUnsafe?: {
    user?: TelegramWebAppUser;
    start_param?: string;
    auth_date?: number;
  };
  platform?: string;
  colorScheme?: 'light' | 'dark';
  ready?: () => void;
  expand?: () => void;
  close?: () => void;
}

declare global {
  interface Window {
    Telegram?: {
      WebApp?: TelegramWebAppInstance;
    };
  }
}

export interface TelegramSession {
  telegramId: string;
  displayName: string;
  username: string;
  photoUrl?: string;
  isPro: boolean;
  proExpiresAt: number | null;
  plan: 'start' | 'pro';
  accessCode?: string;
  verified: boolean;
  signedInAt: number;
}

const TG_SESSION_STORAGE_KEY = 'pm_ustoz_tg_session_v1';

export function getTelegramWebApp(): TelegramWebAppInstance | null {
  if (typeof window === 'undefined') return null;
  return window.Telegram?.WebApp || null;
}

export function isInsideTelegramWebApp(): boolean {
  if (typeof window === 'undefined') return false;
  const wa = getTelegramWebApp();
  if (wa && ((wa.initData && wa.initData.length > 0) || wa.initDataUnsafe?.user?.id)) {
    return true;
  }
  try {
    const search = window.location.search || '';
    const hash = window.location.hash || '';
    if (
      /[?&#](tgWebAppData|tgWebAppVersion|tgWebAppPlatform)=/i.test(search) ||
      /[?&#](tgWebAppData|tgWebAppVersion|tgWebAppPlatform)=/i.test(hash)
    ) {
      return true;
    }
    const params = new URLSearchParams(search);
    if (params.get('tgWebApp') === '1' || params.get('telegram') === '1') {
      return true;
    }
  } catch {
    // Ignore URL parsing issues
  }
  return false;
}

export const isTelegramWebApp = isInsideTelegramWebApp;

export function initTelegramWebAppUi(): TelegramWebAppInstance | null {
  const wa = getTelegramWebApp();
  if (!wa) return null;
  try {
    wa.ready?.();
    wa.expand?.();
  } catch {
    // Ignore SDK lifecycle errors outside native Telegram containers
  }
  return wa;
}

export function getTelegramInitDataFallback(wa: TelegramWebAppInstance | null): string {
  const direct = typeof wa?.initData === 'string' ? wa.initData.trim() : '';
  if (direct) return direct;
  if (typeof window === 'undefined') return '';
  try {
    const hash = window.location.hash.startsWith('#') ? window.location.hash.slice(1) : window.location.hash;
    const hashParams = new URLSearchParams(hash);
    const fromHash = (hashParams.get('tgWebAppData') || '').trim();
    if (fromHash) return fromHash;
    const searchParams = new URLSearchParams(window.location.search);
    return (searchParams.get('tgWebAppData') || '').trim();
  } catch {
    return '';
  }
}

export function getTelegramLaunchTokenFromUrl(): string {
  if (typeof window === 'undefined') return '';
  try {
    const searchParams = new URLSearchParams(window.location.search);
    const fromSearch = (searchParams.get('tgLaunch') || '').trim();
    if (fromSearch && fromSearch.length <= 512) return fromSearch;
    const hash = window.location.hash.startsWith('#') ? window.location.hash.slice(1) : window.location.hash;
    const hashParams = new URLSearchParams(hash);
    const fromHash = (hashParams.get('tgLaunch') || '').trim();
    return fromHash && fromHash.length <= 512 ? fromHash : '';
  } catch {
    return '';
  }
}

export function extractTelegramDisplayName(user: TelegramWebAppUser): string {
  const parts = [user.first_name, user.last_name]
    .map((p) => (typeof p === 'string' ? p.trim() : ''))
    .filter(Boolean);
  if (parts.length > 0) return parts.join(' ').slice(0, 80);
  if (user.username) return user.username.replace(/^@+/, '').slice(0, 40);
  return `O‘quvchi ${String(user.id).slice(-4)}`;
}

export function loadStoredTelegramSession(): TelegramSession | null {
  if (typeof window === 'undefined') return null;
  try {
    const raw = window.localStorage.getItem(TG_SESSION_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<TelegramSession>;
    if (
      !parsed ||
      typeof parsed.telegramId !== 'string' ||
      !/^\d{5,20}$/.test(parsed.telegramId) ||
      typeof parsed.displayName !== 'string' ||
      !parsed.displayName.trim()
    ) {
      return null;
    }
    return {
      telegramId: parsed.telegramId,
      displayName: parsed.displayName.trim().slice(0, 80),
      username: typeof parsed.username === 'string' ? parsed.username.replace(/^@+/, '').slice(0, 40) : '',
      photoUrl: typeof parsed.photoUrl === 'string' && /^https:\/\//i.test(parsed.photoUrl) ? parsed.photoUrl : undefined,
      isPro: Boolean(parsed.isPro),
      proExpiresAt: typeof parsed.proExpiresAt === 'number' ? parsed.proExpiresAt : null,
      plan: parsed.plan === 'pro' ? 'pro' : 'start',
      accessCode: typeof parsed.accessCode === 'string' ? parsed.accessCode.slice(0, 20) : undefined,
      verified: Boolean(parsed.verified),
      signedInAt: typeof parsed.signedInAt === 'number' ? parsed.signedInAt : Date.now(),
    };
  } catch {
    return null;
  }
}

export function saveStoredTelegramSession(session: TelegramSession | null): void {
  if (typeof window === 'undefined') return;
  try {
    if (!session) {
      window.localStorage.removeItem(TG_SESSION_STORAGE_KEY);
      return;
    }
    window.localStorage.setItem(TG_SESSION_STORAGE_KEY, JSON.stringify(session));
  } catch {
    // Ignore storage quota / private mode errors
  }
}

export function buildGuestTelegramSession(user: TelegramWebAppUser): TelegramSession {
  return {
    telegramId: String(user.id),
    displayName: extractTelegramDisplayName(user),
    username: typeof user.username === 'string' ? user.username.replace(/^@+/, '').slice(0, 40) : '',
    photoUrl: typeof user.photo_url === 'string' && /^https:\/\//i.test(user.photo_url) ? user.photo_url : undefined,
    isPro: false,
    proExpiresAt: null,
    plan: 'start',
    verified: false,
    signedInAt: Date.now(),
  };
}
