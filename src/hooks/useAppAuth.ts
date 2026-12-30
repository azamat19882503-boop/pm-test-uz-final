import { useCallback, useEffect, useRef, useState } from 'react';
import { onAuthStateChanged, type User } from 'firebase/auth';
import type { UserGrade, UserProfile } from '../types.ts';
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
}

export function useAppAuth({
  refreshPublicData,
  onAdminStudentsLoad,
  onAdminStudentsClear,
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

  // Admin UI is restricted strictly to verified Firebase admin accounts.
  // All privileged backend endpoints independently verify the Firebase ID token.
  const isAdminUnlocked = isAdmin;
  const showAdminUi = isAdmin;

  const onAdminStudentsLoadRef = useRef(onAdminStudentsLoad);
  const onAdminStudentsClearRef = useRef(onAdminStudentsClear);
  useEffect(() => {
    onAdminStudentsLoadRef.current = onAdminStudentsLoad;
    onAdminStudentsClearRef.current = onAdminStudentsClear;
  }, [onAdminStudentsLoad, onAdminStudentsClear]);

  useEffect(() => {
    setInTelegramWebApp(isTelegramWebApp());
    try {
      window.sessionStorage.removeItem('pm_admin_pin_unlocked_v1');
    } catch {
      // ignore storage errors
    }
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
        const [profileRes, adminRes] = await Promise.allSettled([
          ensureUserProfile(user),
          checkIsAdmin(user),
        ]);
        const adminFlag = adminRes.status === 'fulfilled' ? adminRes.value : false;
        setIsAdmin(adminFlag);
        if (profileRes.status === 'fulfilled') {
          setUserProfile(profileRes.value);
        } else {
          console.error('Auth profile hydration error:', profileRes.reason);
          setAuthBannerError(
            'Foydalanuvchi profilini yuklashda xatolik yuz berdi. Internet yoki Firestore ruxsatlarini tekshirib qayta urinib ko‘ring.',
          );
        }
        if (adminRes.status === 'rejected') {
          console.error('Admin check error:', adminRes.reason);
        }
        try {
          await refreshPublicData(adminFlag);
        } catch (err) {
          console.error('Public data refresh error:', err);
        }
        if (adminFlag) {
          try {
            await onAdminStudentsLoadRef.current();
          } catch (err) {
            console.error('Admin students load error:', err);
          }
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

  const handleSignIn = async () => {
    setAuthBannerError('');
    try {
      const signedInUser = await signInWithGoogle();
      const adminOk = await checkIsAdmin(signedInUser);
      setIsAdmin(adminOk);
      if (!adminOk) {
        const emailLabel = signedInUser.email || 'tanlangan Google akkaunti';
        if (!signedInUser.emailVerified) {
          setAuthBannerError(
            `«${emailLabel}» email manzili tasdiqlanmagan. Ustoz paneli uchun tasdiqlangan admin Google akkaunti kerak.`,
          );
        } else {
          setAuthBannerError(
            `Siz «${emailLabel}» akkaunti bilan kirdingiz, lekin bu email adminlar ro‘yxatida yo‘q — shu sababli «Ustoz paneli» tugmasi ko‘rinmaydi.`,
          );
        }
      }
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
    setServerSubStatus(null);
    setIsAdmin(false);
    onAdminStudentsClearRef.current();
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

  const activeTelegramId =
    telegramSession?.telegramId && /^\d{5,20}$/.test(telegramSession.telegramId)
      ? telegramSession.telegramId
      : '';

  const refreshSubscriptionStatus = useCallback(async () => {
    if (!authUser && !activeTelegramId) {
      setServerSubStatus(null);
      return;
    }
    setRefreshingSubscription(true);
    try {
      let res: Response;
      if (authUser) {
        const idToken = await authUser.getIdToken();
        res = await fetch(`/api/subscriptions/status/${encodeURIComponent(authUser.uid)}`, {
          headers: { Authorization: `Bearer ${idToken}` },
        });
      } else {
        res = await fetch(`/api/subscriptions/status/tg_${encodeURIComponent(activeTelegramId)}`);
      }
      if (!res.ok) return;
      const data = await res.json().catch(() => null);
      if (!data || typeof data !== 'object') return;

      const nextIsPremium = Boolean(data.isPremium);
      const nextEndDate =
        typeof data.subscriptionEndDate === 'number' ? data.subscriptionEndDate : null;
      const nextChatId = typeof data.telegramChatId === 'string' ? data.telegramChatId : '';
      const nextStatus = typeof data.status === 'string' ? data.status : 'none';

      setServerSubStatus({
        isPremium: nextIsPremium,
        subscriptionEndDate: nextEndDate,
        telegramChatId: nextChatId,
        status: nextStatus,
      });

      if (!authUser && activeTelegramId && data.found === true) {
        setTelegramSession((prev) => {
          if (!prev || prev.telegramId !== activeTelegramId) return prev;
          const nextPlan: 'pro' | 'start' = nextIsPremium ? 'pro' : 'start';
          if (
            prev.isPro === nextIsPremium &&
            prev.plan === nextPlan &&
            prev.proExpiresAt === nextEndDate
          ) {
            return prev;
          }
          const updated: TelegramSession = {
            ...prev,
            isPro: nextIsPremium,
            plan: nextPlan,
            proExpiresAt: nextEndDate,
          };
          saveStoredTelegramSession(updated);
          return updated;
        });
      }
    } catch {
      // ignore transient network errors
    } finally {
      setRefreshingSubscription(false);
    }
  }, [authUser, activeTelegramId]);

  useEffect(() => {
    if (!authUser && !activeTelegramId) {
      setServerSubStatus(null);
      return;
    }
    void refreshSubscriptionStatus();
    const onFocus = () => {
      void refreshSubscriptionStatus();
    };
    window.addEventListener('focus', onFocus);
    return () => window.removeEventListener('focus', onFocus);
  }, [authUser, activeTelegramId, refreshSubscriptionStatus]);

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
    handleTelegramSession,
    handleSignIn,
    handleSignOut,
    handleAiUsed,
    handleUpdateProfile,
  };
}
