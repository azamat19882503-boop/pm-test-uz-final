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
  getTelegramInitDataFallback,
  getTelegramLaunchTokenFromUrl,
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

  // Automatically detect Telegram Mini App (WebApp) and verify the Telegram user seamlessly
  // (even when a Firebase Google account is already signed in, so linked PRO status unlocks).
  const telegramSessionRef = useRef<TelegramSession | null>(telegramSession);
  useEffect(() => {
    telegramSessionRef.current = telegramSession;
  }, [telegramSession]);

  const verifiedInitDataRef = useRef<string>('');
  const verifiedLaunchTokenRef = useRef<string>('');
  useEffect(() => {
    let cancelled = false;
    let attempts = 0;

    const trySignedLaunchToken = async (): Promise<boolean> => {
      const launchToken = getTelegramLaunchTokenFromUrl();
      if (!launchToken || verifiedLaunchTokenRef.current === launchToken) return false;
      for (let retry = 0; retry < 2; retry += 1) {
        try {
          const res = await fetch('/api/auth/telegram-launch', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ token: launchToken }),
          });
          if (res.status >= 500 && retry === 0 && !cancelled) {
            await new Promise((resolve) => window.setTimeout(resolve, 350));
            continue;
          }
          const data = await res.json().catch(() => null);
          if (cancelled) return true;
          verifiedLaunchTokenRef.current = launchToken;
          if (res.ok && data?.ok && data?.user) {
            const tgUser = data.user as TelegramSession;
            handleTelegramSession(tgUser);
            if (tgUser.isPro) {
              setServerSubStatus({
                isPremium: true,
                subscriptionEndDate: tgUser.proExpiresAt ?? null,
                telegramChatId: tgUser.telegramId,
                status: 'active',
              });
            }
            try {
              const url = new URL(window.location.href);
              url.searchParams.delete('tgLaunch');
              window.history.replaceState({}, '', url.pathname + url.search + url.hash);
            } catch {
              // ignore history errors
            }
            return true;
          }
          return false;
        } catch {
          if (retry === 0 && !cancelled) {
            await new Promise((resolve) => window.setTimeout(resolve, 350));
            continue;
          }
          // fall through to standard initData login
        }
      }
      return false;
    };

    const setGuestFallback = (unsafeUser: { id: number; first_name?: string; last_name?: string; username?: string; language_code?: string; photo_url?: string }) => {
      const unsafeId = String(unsafeUser.id);
      setTelegramSession((prev) => {
        if (prev && prev.telegramId === unsafeId && prev.verified) return prev;
        if (prev && prev.telegramId === unsafeId && prev.isPro) return prev;
        const guest = buildGuestTelegramSession(unsafeUser);
        saveStoredTelegramSession(guest);
        return guest;
      });
    };

    const tryWebAppLogin = async () => {
      const launchOk = await trySignedLaunchToken();
      if (cancelled) return;

      const wa = initTelegramWebAppUi() || getTelegramWebApp();
      if (launchOk) return;
      const initData = getTelegramInitDataFallback(wa);
      const unsafeUser = wa?.initDataUnsafe?.user;

      if (!initData && !unsafeUser?.id) {
        if (!cancelled && attempts < 10) {
          attempts += 1;
          window.setTimeout(() => void tryWebAppLogin(), 250);
        }
        return;
      }

      if (initData) {
        if (verifiedInitDataRef.current === initData) return;
        try {
          const res = await fetch('/api/auth/telegram-webapp', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ initData }),
          });
          const data = await res.json().catch(() => null);
          if (cancelled) return;
          if (res.ok && data?.ok && data?.user) {
            verifiedInitDataRef.current = initData;
            handleTelegramSession(data.user as TelegramSession);
            return;
          }
          // Fall back to live status check by Telegram ID if initData verification fails
          if (!launchOk && unsafeUser?.id) {
            setGuestFallback(unsafeUser);
          }
        } catch {
          if (!cancelled && !launchOk && unsafeUser?.id) {
            setGuestFallback(unsafeUser);
          }
        }
        return;
      }

      if (!cancelled && !launchOk && unsafeUser?.id) {
        setGuestFallback(unsafeUser);
      }
    };

    void tryWebAppLogin();
    return () => {
      cancelled = true;
    };
  }, [handleTelegramSession]);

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
      let resolvedPayload: {
        found?: boolean;
        isPremium: boolean;
        subscriptionEndDate: number | null;
        telegramChatId: string;
        status: string;
      } | null = null;
      let explicitDeny = false;

      if (authUser) {
        const idToken = await authUser.getIdToken();
        const res = await fetch(`/api/subscriptions/status/${encodeURIComponent(authUser.uid)}`, {
          headers: { Authorization: `Bearer ${idToken}` },
        });
        if (res.ok) {
          const data = await res.json().catch(() => null);
          if (data && typeof data === 'object') {
            const nextStatus = typeof data.status === 'string' ? data.status : 'none';
            explicitDeny = nextStatus === 'blocked' || nextStatus === 'rejected';
            resolvedPayload = {
              found: Boolean(data.found),
              isPremium: Boolean(data.isPremium),
              subscriptionEndDate:
                typeof data.subscriptionEndDate === 'number' ? data.subscriptionEndDate : null,
              telegramChatId: typeof data.telegramChatId === 'string' ? data.telegramChatId : '',
              status: nextStatus,
            };
          }
        }
      }

      // Check Telegram subscription status when Telegram-only OR when Firebase has no active sub yet
      if (activeTelegramId && (!resolvedPayload?.isPremium && !explicitDeny)) {
        const tgRes = await fetch(
          `/api/subscriptions/status/tg_${encodeURIComponent(activeTelegramId)}`,
        );
        if (tgRes.ok) {
          const tgData = await tgRes.json().catch(() => null);
          if (tgData && typeof tgData === 'object') {
            const tgStatus = typeof tgData.status === 'string' ? tgData.status : 'none';
            const tgIsPremium = Boolean(tgData.isPremium);
            const tgEndDate =
              typeof tgData.subscriptionEndDate === 'number' ? tgData.subscriptionEndDate : null;
            const tgFound = tgData.found === true;

            const isExplicitTgRevoke =
              tgStatus === 'expired' || tgStatus === 'blocked' || tgStatus === 'rejected';
            const currentTg = telegramSessionRef.current;
            const hasLocalVerifiedPro = Boolean(
              currentTg &&
                currentTg.telegramId === activeTelegramId &&
                currentTg.verified &&
                currentTg.isPro &&
                (currentTg.proExpiresAt === null || currentTg.proExpiresAt > Date.now()),
            );

            if (tgIsPremium || isExplicitTgRevoke) {
              resolvedPayload = {
                found: tgFound,
                isPremium: tgIsPremium,
                subscriptionEndDate: tgEndDate,
                telegramChatId: activeTelegramId,
                status: tgStatus,
              };
            } else if (!resolvedPayload) {
              resolvedPayload = {
                found: tgFound,
                isPremium: hasLocalVerifiedPro,
                subscriptionEndDate: hasLocalVerifiedPro ? (currentTg?.proExpiresAt ?? null) : tgEndDate,
                telegramChatId: activeTelegramId,
                status: hasLocalVerifiedPro ? 'active' : tgStatus,
              };
            }

            if (tgIsPremium || isExplicitTgRevoke) {
              setTelegramSession((prev) => {
                if (!prev || prev.telegramId !== activeTelegramId) return prev;
                const nextPlan: 'pro' | 'start' = tgIsPremium ? 'pro' : 'start';
                if (
                  prev.isPro === tgIsPremium &&
                  prev.plan === nextPlan &&
                  prev.proExpiresAt === tgEndDate
                ) {
                  return prev;
                }
                const updated: TelegramSession = {
                  ...prev,
                  isPro: tgIsPremium,
                  plan: nextPlan,
                  proExpiresAt: tgEndDate,
                };
                saveStoredTelegramSession(updated);
                return updated;
              });
            }
          }
        }
      }

      if (resolvedPayload) {
        setServerSubStatus({
          isPremium: resolvedPayload.isPremium,
          subscriptionEndDate: resolvedPayload.subscriptionEndDate,
          telegramChatId: resolvedPayload.telegramChatId,
          status: resolvedPayload.status,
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
    const onVisibility = () => {
      if (document.visibilityState === 'visible') {
        void refreshSubscriptionStatus();
      }
    };
    window.addEventListener('focus', onFocus);
    document.addEventListener('visibilitychange', onVisibility);
    return () => {
      window.removeEventListener('focus', onFocus);
      document.removeEventListener('visibilitychange', onVisibility);
    };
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
