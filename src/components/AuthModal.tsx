import { useEffect, useRef, useState } from 'react';
import {
  CheckCircle2,
  ExternalLink,
  KeyRound,
  Loader2,
  LogIn,
  Send,
  ShieldCheck,
  X,
} from 'lucide-react';
import type { TelegramSession } from '../lib/telegramWebApp.ts';
import { PLATFORM_CONFIG } from '../lib/platformConfig.ts';
import { fetchWithTimeout, isFetchTimeoutError } from '../lib/http.ts';

interface AuthModalProps {
  open: boolean;
  onClose: () => void;
  onGoogleSignIn: () => Promise<void> | void;
  onTelegramSession: (session: TelegramSession) => void;
  authError?: string;
}

export function AuthModal({
  open,
  onClose,
  onGoogleSignIn,
  onTelegramSession,
  authError = '',
}: AuthModalProps) {
  const [step, setStep] = useState<'main' | 'waiting_bot' | 'code'>('main');
  const [startingBot, setStartingBot] = useState(false);
  const [botUsername, setBotUsername] = useState<string>(PLATFORM_CONFIG.subBotUsername);
  const [botUrl, setBotUrl] = useState<string>(PLATFORM_CONFIG.subBotUrl);
  const [botConfigured, setBotConfigured] = useState(true);
  const [loginToken, setLoginToken] = useState('');
  const [accessCode, setAccessCode] = useState('');
  const [submittingCode, setSubmittingCode] = useState(false);
  const [googleLoading, setGoogleLoading] = useState(false);
  const [localError, setLocalError] = useState('');
  const [successMsg, setSuccessMsg] = useState('');
  const [showAdminGoogle, setShowAdminGoogle] = useState<boolean>(() => {
    try {
      return new URLSearchParams(window.location.search).get('admin') === 'true';
    } catch {
      return false;
    }
  });
  const titleTapCountRef = useRef(0);
  const titleTapTimerRef = useRef<number | null>(null);
  const pollTimerRef = useRef<number | null>(null);

  const stopPolling = () => {
    if (pollTimerRef.current !== null) {
      window.clearInterval(pollTimerRef.current);
      pollTimerRef.current = null;
    }
  };

  useEffect(() => {
    if (!open) {
      stopPolling();
      return;
    }
    setStep('main');
    setLocalError('');
    setSuccessMsg('');
    setStartingBot(false);
    setSubmittingCode(false);
    setGoogleLoading(false);
    setLoginToken('');
    setBotUrl(PLATFORM_CONFIG.subBotUrl);
    titleTapCountRef.current = 0;
    try {
      setShowAdminGoogle(new URLSearchParams(window.location.search).get('admin') === 'true');
    } catch {
      setShowAdminGoogle(false);
    }
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => {
      stopPolling();
      if (titleTapTimerRef.current !== null) {
        window.clearTimeout(titleTapTimerRef.current);
        titleTapTimerRef.current = null;
      }
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [open, onClose]);

  useEffect(() => {
    if (!open || step !== 'waiting_bot' || !loginToken) return;
    let stopped = false;

    const checkStatus = async () => {
      try {
        const res = await fetchWithTimeout(
          `/api/auth/telegram-login/status/${encodeURIComponent(loginToken)}`,
          {},
          10_000,
        );
        const rawText = await res.text();
        let data: any = null;
        try {
          data = rawText ? JSON.parse(rawText) : null;
        } catch {
          data = null;
        }
        if (stopped) return;
        if (!res.ok || !data) {
          console.error('[AuthModal] Telegram login status error:', {
            status: res.status,
            statusText: res.statusText,
            body: data ?? rawText,
          });
          return;
        }
        if (data.status === 'approved' && data.user) {
          stopPolling();
          setSuccessMsg(`Xush kelibsiz, ${data.user.displayName}!`);
          onTelegramSession(data.user as TelegramSession);
          window.setTimeout(() => onClose(), 550);
        } else if (data.status === 'expired') {
          stopPolling();
          setLocalError('Tasdiqlash muddati tugadi. Qayta urinib ko‘ring.');
          setStep('main');
        }
      } catch (err) {
        console.error('[AuthModal] Telegram login status network error:', err);
      }
    };

    pollTimerRef.current = window.setInterval(() => {
      void checkStatus();
    }, 2200);
    void checkStatus();

    return () => {
      stopped = true;
      stopPolling();
    };
  }, [open, step, loginToken, onClose, onTelegramSession]);

  if (!open) return null;

  const handleStartTelegramQuickLogin = async () => {
    setLocalError('');
    setStartingBot(true);
    try {
      const res = await fetchWithTimeout(
        '/api/auth/telegram-login/start',
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
        },
        15_000,
      );
      const rawText = await res.text();
      let data: any = null;
      try {
        data = rawText ? JSON.parse(rawText) : null;
      } catch {
        data = null;
      }
      if (!res.ok || !data?.token || !data?.botUrl) {
        console.error('[AuthModal] /api/auth/telegram-login/start failed:', {
          status: res.status,
          statusText: res.statusText,
          body: data ?? rawText,
        });
        setLocalError(data?.error || 'Telegram kirishini boshlashda xatolik yuz berdi.');
        return;
      }
      setLoginToken(String(data.token));
      const rawBotName = String(data.botUsername || '').trim();
      setBotUsername(
        rawBotName && rawBotName !== PLATFORM_CONFIG.legacySubBotUsername
          ? rawBotName
          : PLATFORM_CONFIG.subBotUsername,
      );
      const safeUrl =
        typeof data.botUrl === 'string' && /^https:\/\/t\.me\/[A-Za-z0-9_]+(\?start=[A-Za-z0-9_-]+)?$/.test(data.botUrl)
          ? data.botUrl
          : PLATFORM_CONFIG.subBotUrl;
      setBotUrl(safeUrl);
      setBotConfigured(Boolean(data.configured));
      setStep('waiting_bot');
    } catch (err) {
      console.error('[AuthModal] /api/auth/telegram-login/start network error:', err);
      setLocalError(
        isFetchTimeoutError(err)
          ? err.message
          : 'Server bilan bog‘lanishda xatolik. Birozdan keyin qayta urinib ko‘ring.',
      );
    } finally {
      setStartingBot(false);
    }
  };

  const handleCodeLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setLocalError('');
    const normalized = accessCode.trim().toUpperCase().replace(/\s+/g, '');
    if (!/^PM-[A-Z0-9]{4,8}$/.test(normalized)) {
      setLocalError('Kirish kodi PM-XXXXXX ko‘rinishida bo‘lishi kerak.');
      return;
    }
    setSubmittingCode(true);
    try {
      const res = await fetchWithTimeout(
        '/api/auth/telegram-code',
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ code: normalized }),
        },
        15_000,
      );
      const rawText = await res.text();
      let data: any = null;
      try {
        data = rawText ? JSON.parse(rawText) : null;
      } catch {
        data = null;
      }
      if (!res.ok || !data?.user) {
        console.error('[AuthModal] /api/auth/telegram-code failed:', {
          status: res.status,
          statusText: res.statusText,
          body: data ?? rawText,
        });
        setLocalError(data?.error || 'Kod tasdiqlanmadi.');
        return;
      }
      setSuccessMsg(`Xush kelibsiz, ${data.user.displayName}!`);
      onTelegramSession(data.user as TelegramSession);
      window.setTimeout(() => onClose(), 500);
    } catch (err) {
      console.error('[AuthModal] /api/auth/telegram-code network error:', err);
      setLocalError(isFetchTimeoutError(err) ? err.message : 'Server bilan bog‘lanishda xatolik.');
    } finally {
      setSubmittingCode(false);
    }
  };

  const handleGoogleClick = async () => {
    setLocalError('');
    setGoogleLoading(true);
    try {
      await onGoogleSignIn();
      onClose();
    } catch {
      // App.tsx surfaces specific Google auth errors via authBannerError
    } finally {
      setGoogleLoading(false);
    }
  };

  const handleTitleClick = () => {
    if (showAdminGoogle) return;
    titleTapCountRef.current += 1;
    if (titleTapTimerRef.current !== null) {
      window.clearTimeout(titleTapTimerRef.current);
    }
    if (titleTapCountRef.current >= 5) {
      setShowAdminGoogle(true);
      titleTapCountRef.current = 0;
      return;
    }
    titleTapTimerRef.current = window.setTimeout(() => {
      titleTapCountRef.current = 0;
      titleTapTimerRef.current = null;
    }, 2000);
  };

  const combinedError = localError || authError;

  return (
    <div
      className="fixed inset-0 z-50 bg-[#0F2140]/60 backdrop-blur-sm flex items-center justify-center p-4"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-labelledby="auth-modal-title"
    >
      <div
        className="bg-white rounded-3xl max-w-md w-full overflow-hidden shadow-[0_32px_64px_-20px_rgba(15,33,64,0.48)] border border-[#D6E4F7]"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="surface-championship text-white p-6 flex items-start justify-between gap-4">
          <div className="space-y-1">
            <p className="text-xs font-bold text-[#FCD34D] flex items-center gap-1.5">
              <LogIn className="w-3.5 h-3.5" />
              <span>PM-Ustoz hisobiga kirish</span>
            </p>
            <h2
              id="auth-modal-title"
              onClick={handleTitleClick}
              className="font-display text-xl font-extrabold leading-tight select-none"
            >
              Parol va telefon kiritmasdan tez kiring
            </h2>
            <p className="text-xs text-slate-200 leading-relaxed">
              O‘quvchi va ota-onalar uchun eng oson usul — Telegram orqali 1 tugma bilan kirish.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Oynani yopish"
            className="w-9 h-9 rounded-xl bg-white/10 hover:bg-white/20 flex items-center justify-center text-white shrink-0 cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="p-6 space-y-4">
          {successMsg ? (
            <div className="py-6 text-center space-y-3">
              <div className="w-12 h-12 rounded-2xl bg-emerald-50 border border-emerald-200 text-emerald-600 flex items-center justify-center mx-auto">
                <CheckCircle2 className="w-7 h-7" />
              </div>
              <p className="font-display text-lg font-extrabold text-[#0F2140]">{successMsg}</p>
            </div>
          ) : step === 'waiting_bot' ? (
            <div className="space-y-4">
              <div className="rounded-2xl bg-[#EFF6FF] border border-[#BFDBFE] p-4 text-center space-y-2">
                <div className="w-10 h-10 rounded-xl bg-[#0088CC] text-white flex items-center justify-center mx-auto">
                  <Send className="w-5 h-5" />
                </div>
                <p className="text-sm font-bold text-[#0F2140]">
                  Telegram botda «Start» tugmasini bosing
                </p>
                <p className="text-xs text-slate-600 leading-relaxed">
                  Pastdagi tugma <strong>{botUsername}</strong> botini ochadi. Tasdiqlashingiz bilan bu oyna avtomatik tizimga kiritadi.
                </p>
              </div>

              {!botConfigured && (
                <div className="rounded-xl bg-amber-50 border border-amber-200 p-3 text-xs text-amber-900">
                  Eslatma: Serverda Telegram bot tokeni hali ulanmagan. Avtomatik tasdiqlash ishlashi uchun admin botni sozlashi kerak. Hozircha <strong>PM-XXXXXX kodi</strong> orqali kirishingiz mumkin.
                </div>
              )}

              <a
                href={botUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="w-full h-12 rounded-2xl bg-[#0088CC] hover:bg-[#0077B3] text-white font-bold text-sm inline-flex items-center justify-center gap-2 transition-colors shadow-[0_10px_22px_-12px_rgba(0,136,204,0.8)]"
              >
                <Send className="w-4 h-4 shrink-0" />
                <span>Telegram botni ochish</span>
                <ExternalLink className="w-3.5 h-3.5 opacity-85" />
              </a>

              <div className="flex items-center justify-center gap-2 text-xs text-slate-500">
                <Loader2 className="w-3.5 h-3.5 animate-spin text-[#0088CC]" />
                <span>Tasdiqlash kutilmoqda...</span>
              </div>

              <button
                type="button"
                onClick={() => {
                  stopPolling();
                  setStep('main');
                }}
                className="w-full h-10 rounded-xl bg-[#F1F5F9] hover:bg-[#E2E8F0] text-xs font-bold text-slate-700 cursor-pointer"
              >
                Ortga qaytish
              </button>
            </div>
          ) : step === 'code' ? (
            <form onSubmit={handleCodeLogin} className="space-y-4">
              <div className="space-y-1.5">
                <label htmlFor="tg-access-code" className="block text-xs font-bold text-[#0F2140]">
                  Telegramdan olingan kirish kodi
                </label>
                <input
                  id="tg-access-code"
                  type="text"
                  autoFocus
                  value={accessCode}
                  onChange={(e) => {
                    setAccessCode(e.target.value.toUpperCase());
                    setLocalError('');
                  }}
                  placeholder="PM-XXXXXX"
                  maxLength={12}
                  className="w-full h-12 px-4 rounded-2xl border-[1.5px] border-[#CBD5E1] text-center font-mono text-lg font-bold tracking-widest text-[#0F2140] focus:outline-none focus:border-[#2563EB]"
                />
                <p className="text-[11px] text-slate-500">
                  Obuna faollashtirilganda Telegram bot yuborgan maxsus kodni kiriting.
                </p>
              </div>

              {combinedError && (
                <div className="p-3 rounded-xl bg-red-50 border border-red-200 text-xs font-semibold text-red-800">
                  {combinedError}
                </div>
              )}

              <button
                type="submit"
                disabled={submittingCode}
                className="w-full h-11 rounded-2xl bg-[#0F62FE] hover:bg-[#0B53D6] text-white text-sm font-bold inline-flex items-center justify-center gap-2 disabled:opacity-60 cursor-pointer"
              >
                {submittingCode ? <Loader2 className="w-4 h-4 animate-spin" /> : <KeyRound className="w-4 h-4" />}
                <span>{submittingCode ? 'Tekshirilmoqda...' : 'Kod bilan kirish'}</span>
              </button>

              <button
                type="button"
                onClick={() => {
                  setLocalError('');
                  setStep('main');
                }}
                className="w-full h-10 rounded-xl bg-[#F1F5F9] hover:bg-[#E2E8F0] text-xs font-bold text-slate-700 cursor-pointer"
              >
                Ortga qaytish
              </button>
            </form>
          ) : (
            <div className="space-y-3">
              {combinedError && (
                <div className="p-3 rounded-xl bg-red-50 border border-red-200 text-xs font-semibold text-red-800">
                  {combinedError}
                </div>
              )}

              {/* Primary: Telegram quick login */}
              <button
                type="button"
                disabled={startingBot}
                onClick={() => void handleStartTelegramQuickLogin()}
                className="w-full h-12 px-4 rounded-2xl bg-[#0088CC] hover:bg-[#0077B3] text-white font-bold text-sm inline-flex items-center justify-center gap-2.5 transition-colors shadow-[0_12px_24px_-12px_rgba(0,136,204,0.75)] disabled:opacity-60 cursor-pointer"
              >
                {startingBot ? <Loader2 className="w-4 h-4 animate-spin" /> : <Send className="w-4 h-4 shrink-0" />}
                <span>Telegram bot orqali kirish</span>
              </button>

              {/* Access code option */}
              <button
                type="button"
                onClick={() => {
                  setLocalError('');
                  setStep('code');
                }}
                className="w-full h-11 px-4 rounded-2xl bg-[#EFF6FF] hover:bg-[#DBEAFE] border border-[#BFDBFE] text-[#1D4ED8] font-bold text-xs sm:text-sm inline-flex items-center justify-center gap-2 transition-colors cursor-pointer"
              >
                <KeyRound className="w-4 h-4 shrink-0" />
                <span>PM-Ustoz sayt orqali kirish</span>
              </button>

              {/* Hidden admin-only Google sign-in (?admin=true or 5 clicks on title) */}
              {showAdminGoogle && (
                <button
                  type="button"
                  disabled={googleLoading}
                  onClick={() => void handleGoogleClick()}
                  className="w-full h-11 px-4 rounded-2xl bg-white hover:bg-[#F8FAFD] border border-[#CBD5E1] text-[#0F2140] font-semibold text-sm inline-flex items-center justify-center gap-2 transition-colors disabled:opacity-60 cursor-pointer"
                >
                  {googleLoading ? <Loader2 className="w-4 h-4 animate-spin" /> : <LogIn className="w-4 h-4 text-[#2563EB]" />}
                  <span>Google orqali kirish (Admin)</span>
                </button>
              )}

              <p className="text-[11px] text-slate-500 text-center pt-1 flex items-center justify-center gap-1.5">
                <ShieldCheck className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
                <span>Telegram Mini App ichida ochsangiz, tizim sizni avtomatik taniydi.</span>
              </p>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
