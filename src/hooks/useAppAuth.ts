import { useCallback, useEffect, useRef, useState } from 'react';
import { onAuthStateChanged, type User } from 'firebase/auth';
import type { AppView, UserGrade, UserProfile } from '../types.ts';
import {
  auth,
  checkIsAdmin,
  ensureUserProfile,
  isFirebaseConfigured,
  recordAiExplanationUsage,
  signInWithGoogle,
  signOutUser,
  updateUserProfileInfo,
} from '../lib/firebase.ts';
import { trackVisit } from '../lib/adminTracker.ts';
import {
  buildGuestTelegramSession,
  getTelegramWebApp,
  initTelegramWebAppUi,
  isTelegramWebApp,
  loadStoredTelegramSession,
  saveStoredTelegramSession,
  type TelegramSession,
} from '../lib/telegramWebApp.ts';

export interface ServerSubStatus {
  isPremium: boolean;
  subscriptionEndDate: number | null;
  telegramChatId: string;
  status: string;
}

interface UseAppAuthOptions {
  refreshPublicData: (adminFlag: boolean, forceRefresh?: boolean) => Promise<void>;
  onAdminStudentsLoad: () => Promise<void>;
  onAdminStudentsClear: () => void;
  onUnlockAdminNavigate: (view: AppView) => void;
}

export function useAppAuth({
  refreshPublicData,
  onAdminStudentsLoad,
  onAdminStudentsClear,
  onUnlockAdminNavigate,
}: UseAppAuthOptions) {
  const [authReady, setAuthReady] = useState(false);
  const [authUser, setAuthUser] = useState<User | null>(null);
  const [userProfile, setUserProfile] = useState<UserProfile | null>(null);
  const [telegramSession, setTelegramSession] = useState<TelegramSession | null>(() =>
    loadStoredTelegramSession(),
  );
  const [serverSubStatus, setServerSubStatus] = useState<ServerSubStatus | null>(null);
  const [refreshingSubscription, setRefreshingSubscription] = useState(false);
  const [authBannerError, setAuthBannerError] = useState('');
  const [inTelegramWebApp, setInTelegramWebApp] = useState<boolean>(() => isTelegramWebApp());
  const [isAdmin, setIsAdmin] = useState(false);
  const [adminPinUnlocked, setAdminPinUnlocked] = useState<boolean>(() => {
    try {
      return window.sessionStorage.getItem('pm_admin_pin_unlocked_v1') === '1';
    } catch {
      return false;
    }
  });
  const [urlAdminMode] = useState<boolean>(() => {
    try {
      const param = new URLSearchParams(window.location.search).get('admin');
      return param === 'true' || param === '1';
    } catch {
      return false;
    }
  });
  const [pinModalOpen, setPinModalOpen] = useState(false);
  const [pinInput, setPinInput] = useState('');
  const [pinError, setPinError] = useState('');

  // Show the admin panel to verified admin emails, ?admin=true/?admin=1, or 2503 PIN unlock.
  const PREVIEW_AS_USER = false;
  const isAdminUnlocked = isAdmin || adminPinUnlocked || urlAdminMode;
  const showAdminUi = isAdminUnlocked && !PREVIEW_AS_USER;

  const onAdminStudentsLoadRef = useRef(onAdminStudentsLoad);
  const onAdminStudentsClearRef = useRef(onAdminStudentsClear);
  useEffect(() => {
    onAdminStudentsLoadRef.current = onAdminStudentsLoad;
    onAdminStudentsClearRef.current = onAdminStudentsClear;
  }, [onAdminStudentsLoad, onAdminStudentsClear]);

  useEffect(() => {
    setInTelegramWebApp(isTelegramWebApp());
  }, []);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.ctrlKey && e.shiftKey && e.key.toLowerCase() === 'u') {
        e.preventDefault();
        setPinError('');
        setPinInput('');
        setPinModalOpen(true);
      } else if (e.key === 'Escape') {
        setPinModalOpen(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  const handleTelegramSession = useCallback((session: TelegramSession) => {
    setTelegramSession(session);
    saveStoredTelegramSession(session);
    setAuthBannerError('');
    trackVisit({
      path: '/',
      label: 'Telegram kirish',
      eventType: 'bot',
      displayName: session.displayName,
      telegramId: session.telegramId,
      subscriberStatus: session.isPro ? 'active' : 'guest',
    });
  }, []);

  // Automatically detect Telegram Mini App (WebApp) and sign the user in seamlessly
  useEffect(() => {
    if (userProfile) return;
    let cancelled = false;
    let attempts = 0;

    const tryWebAppLogin = async () => {
      const wa = initTelegramWebAppUi() || getTelegramWebApp();
      if (!wa) {
        if (!cancelled && attempts < 4) {
          attempts += 1;
          window.setTimeout(() => void tryWebAppLogin(), 300);
        }
        return;
      }

      const initData = typeof wa.initData === 'string' ? wa.initData.trim() : '';
      const unsafeUser = wa.initDataUnsafe?.user;
      if (!initData && !unsafeUser?.id) return;

      if (initData) {
        try {
          const res = await fetch('/api/auth/telegram-webapp', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ initData }),
          });
          const data = await res.json().catch(() => null);
          if (cancelled) return;
          if (res.ok && data?.ok && data?.user) {
            handleTelegramSession(data.user as TelegramSession);
            return;
          }
          // Graceful non-privileged fallback when bot token is not configured yet
          if (res.status === 503 && unsafeUser?.id) {
            handleTelegramSession(buildGuestTelegramSession(unsafeUser));
            return;
          }
        } catch {
          if (!cancelled && unsafeUser?.id) {
            handleTelegramSession(buildGuestTelegramSession(unsafeUser));
          }
        }
        return;
      }

      if (!cancelled && unsafeUser?.id) {
        handleTelegramSession(buildGuestTelegramSession(unsafeUser));
      }
    };

    void tryWebAppLogin();
    return () => {
      cancelled = true;
    };
  }, [userProfile, handleTelegramSession]);

  useEffect(() => {
    if (!isFirebaseConfigured || !auth) {
      setAuthUser(null);
      setUserProfile(null);
      setIsAdmin(false);
      onAdminStudentsClearRef.current();
      void refreshPublicData(false);
      setAuthReady(true);
      return;
    }
    const unsub = onAuthStateChanged(auth, async (user) => {
      setAuthUser(user);
      setAuthBannerError('');
      if (user) {
        try {
          const [profile, adminFlag] = await Promise.all([
            ensureUserProfile(user),
            checkIsAdmin(user),
          ]);
          setUserProfile(profile);
          setIsAdmin(adminFlag);
          await refreshPublicData(adminFlag);
          if (adminFlag) {
            await onAdminStudentsLoadRef.current();
          }
        } catch (err) {
          console.error('Auth hydration error:', err);
        }
      } else {
        setUserProfile(null);
        setIsAdmin(false);
        onAdminStudentsClearRef.current();
        await refreshPublicData(false);
      }
      setAuthReady(true);
    });
    return unsub;
  }, [refreshPublicData]);

  const handlePinSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (pinInput.trim() === '2503') {
      setAdminPinUnlocked(true);
      try {
        window.sessionStorage.setItem('pm_admin_pin_unlocked_v1', '1');
      } catch {
        // ignore storage errors
      }
      setPinModalOpen(false);
      setPinInput('');
      setPinError('');
      onUnlockAdminNavigate('admin');
    } else {
      setPinError('PIN-kod noto‘g‘ri. Qayta urinib ko‘ring.');
    }
  };

  const openPinModal = useCallback(() => {
    setPinError('');
    setPinInput('');
    setPinModalOpen(true);
  }, []);

  const handleSignIn = async () => {
    setAuthBannerError('');
    try {
      await signInWithGoogle();
    } catch (err) {
      const code =
        typeof err === 'object' && err !== null && 'code' in err
          ? String((err as { code?: unknown }).code || '')
          : '';
      const rawMessage = err instanceof Error ? err.message : String(err);
      console.error('Google Sign-In error:', code || rawMessage, err);

      if (code === 'auth/popup-closed-by-user' || rawMessage.includes('popup-closed')) {
        setAuthBannerError('Kirish oynasi yopildi. Qayta urinib ko‘ring.');
      } else if (code === 'auth/cancelled-popup-request') {
        setAuthBannerError('Kirish oynasi bekor qilindi. «Kirish» tugmasini yana bir marta bosing.');
      } else if (code === 'auth/popup-blocked') {
        setAuthBannerError(
          'Brauzer Google kirish oynasini blokladi. Manzil satridan pop-up oynalarga ruxsat bering yoki saytni alohida tabda ochib kiring.',
        );
      } else if (code === 'auth/unauthorized-domain') {
        const host = typeof window !== 'undefined' ? window.location.hostname : '';
        setAuthBannerError(
          `Bu domen (${host}) Firebase ruxsat berilgan domenlar ro‘yxatida yo‘q (${code}). Firebase Console → Authentication → Settings → Authorized domains bo‘limiga shu domenni qo‘shing.`,
        );
      } else if (code === 'auth/operation-not-allowed') {
        setAuthBannerError(
          'Firebase Console’da Google kirish usuli yoqilmagan (auth/operation-not-allowed). Authentication → Sign-in method → Google bo‘limidan yoqing.',
        );
      } else if (code === 'auth/network-request-failed') {
        setAuthBannerError('Internet bilan bog‘lanishda xatolik. Tarmoqni tekshirib qayta urinib ko‘ring.');
      } else if (code === 'auth/web-storage-unsupported') {
        setAuthBannerError(
          'Brauzerda cookie/xotira bloklangan (auth/web-storage-unsupported). Saytni alohida oynada oching yoki cookie’larga ruxsat bering.',
        );
      } else if (code === 'auth/invalid-api-key') {
        setAuthBannerError(
          'Firebase hali sozlanmagan (VITE_FIREBASE_*). Google kirishni yoqish uchun Firebase sozlamalarini qo‘shing yoki mehmon rejimida davom eting.',
        );
      } else {
        setAuthBannerError(
          `Google orqali kirishda xatolik yuz berdi${code ? ` (${code})` : ''}. Saytni yangilab yoki alohida oynada ochib qayta urinib ko‘ring.`,
        );
      }
    }
  };

  const handleSignOut = async () => {
    try {
      if (authUser) await signOutUser();
    } catch {
      // ignore sign-out error if only Telegram session was active
    }
    setUserProfile(null);
    setTelegramSession(null);
    saveStoredTelegramSession(null);
    setIsAdmin(false);
  };

  const handleAiUsed = async () => {
    if (!userProfile) return;
    try {
      const updated = await recordAiExplanationUsage(
        userProfile.uid,
        userProfile.aiExplanationsUsedToday,
        userProfile.aiUsageDate,
      );
      setUserProfile((prev) =>
        prev
          ? {
              ...prev,
              aiExplanationsUsedToday: updated.count,
              aiUsageDate: updated.date,
            }
          : null,
      );
    } catch {
      // ignore usage counter write failure silently
    }
  };

  const handleUpdateProfile = async (updates: {
    displayName: string;
    district: string;
    school: string;
    grade: UserGrade;
  }) => {
    if (!userProfile) return;
    await updateUserProfileInfo(userProfile.uid, updates);
    setUserProfile((prev) => (prev ? { ...prev, ...updates } : null));
    await refreshPublicData(isAdmin);
  };

  const refreshSubscriptionStatus = useCallback(async () => {
    if (!authUser) {
      setServerSubStatus(null);
      return;
    }
    setRefreshingSubscription(true);
    try {
      const idToken = await authUser.getIdToken();
      const res = await fetch(`/api/subscriptions/status/${encodeURIComponent(authUser.uid)}`, {
        headers: { Authorization: `Bearer ${idToken}` },
      });
      if (!res.ok) return;
      const data = await res.json().catch(() => null);
      if (!data || typeof data !== 'object') return;
      setServerSubStatus({
        isPremium: Boolean(data.isPremium),
        subscriptionEndDate:
          typeof data.subscriptionEndDate === 'number' ? data.subscriptionEndDate : null,
        telegramChatId: typeof data.telegramChatId === 'string' ? data.telegramChatId : '',
        status: typeof data.status === 'string' ? data.status : 'none',
      });
    } catch {
      // ignore transient network errors
    } finally {
      setRefreshingSubscription(false);
    }
  }, [authUser]);

  useEffect(() => {
    if (!authUser) {
      setServerSubStatus(null);
      return;
    }
    void refreshSubscriptionStatus();
    const onFocus = () => {
      void refreshSubscriptionStatus();
    };
    window.addEventListener('focus', onFocus);
    return () => window.removeEventListener('focus', onFocus);
  }, [authUser, refreshSubscriptionStatus]);

  return {
    authReady,
    authUser,
    userProfile,
    setUserProfile,
    telegramSession,
    serverSubStatus,
    refreshingSubscription,
    refreshSubscriptionStatus,
    authBannerError,
    setAuthBannerError,
    inTelegramWebApp,
    isAdmin,
    isAdminUnlocked,
    showAdminUi,
    pinModalOpen,
    setPinModalOpen,
    pinInput,
    setPinInput,
    pinError,
    setPinError,
    handlePinSubmit,
    openPinModal,
    handleTelegramSession,
    handleSignIn,
    handleSignOut,
    handleAiUsed,
    handleUpdateProfile,
  };
}
