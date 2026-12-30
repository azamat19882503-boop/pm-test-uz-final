import { useEffect, useMemo, useRef, useState } from 'react';
import { adminFetch } from '../../lib/adminApi.ts';
import { Clock, Lock, RefreshCw, Search, ShieldCheck, Unlock } from 'lucide-react';
import type { BotDisplayConfig, PendingApprovalItem, SubPlan, SubStatus, TelegramSubscriberItem } from './types';
import { ADMIN_PAGE_SIZE, AdminPagination } from './AdminPagination.tsx';
import { isLikelyFirestoreUid, PLAN_DAYS_MAP } from './subscriptions/subscriptionHelpers.ts';
import { PendingApprovalsSection } from './subscriptions/PendingApprovalsSection.tsx';
import { SubscriptionActivateForm } from './subscriptions/SubscriptionActivateForm.tsx';
import { SubscriptionConfigForm } from './subscriptions/SubscriptionConfigForm.tsx';
import { SubscriptionReceiptModal } from './subscriptions/SubscriptionReceiptModal.tsx';
import { SubscriberRow } from './subscriptions/SubscriberRow.tsx';

interface AdminSubscriptionsTabProps {
  subscribers: TelegramSubscriberItem[];
  pendingApprovals?: PendingApprovalItem[];
  botStatus: {
    botConfigured: boolean;
    subBotConfigured: boolean;
    paymentConfigured: boolean;
    config: BotDisplayConfig;
  };
  loading: boolean;
  onRefresh: () => void;
  onSyncSubscriptionToFirestore?: (
    uid: string,
    opts: {
      isPro: boolean;
      durationDays: 30 | 90 | 180 | 365 | 'unlimited' | 0;
      expiresAtOverride?: number | null;
      telegramChatId?: string;
    },
  ) => Promise<void>;
}

export function AdminSubscriptionsTab({
  subscribers,
  pendingApprovals = [],
  botStatus,
  loading,
  onRefresh,
  onSyncSubscriptionToFirestore,
}: AdminSubscriptionsTabProps) {
  const [statusFilter, setStatusFilter] = useState<'all' | SubStatus>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [page, setPage] = useState(1);

  const [cfg, setCfg] = useState<BotDisplayConfig>(botStatus.config);
  const cfgDirtyRef = useRef(false);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState('');
  const [copiedCode, setCopiedCode] = useState('');
  const [receiptModal, setReceiptModal] = useState<TelegramSubscriberItem | null>(null);
  const [webhookInfo, setWebhookInfo] = useState<{
    storageMode: string;
    adminIdsCount: number;
    webhookSecretConfigured: boolean;
    sharedBotToken: boolean;
    subBot: {
      ok: boolean;
      url?: string;
      pendingUpdateCount?: number;
      lastErrorMessage?: string;
      error?: string;
    } | null;
  } | null>(null);

  useEffect(() => {
    if (!cfgDirtyRef.current) {
      setCfg(botStatus.config);
    }
  }, [botStatus.config]);

  const stats = useMemo(() => {
    const active = subscribers.filter((s) => s.status === 'active').length;
    const pending = subscribers.filter((s) => s.status === 'pending').length;
    const expired = subscribers.filter((s) => s.status === 'expired').length;
    const blocked = subscribers.filter((s) => s.status === 'blocked').length;
    return { active, pending, expired, blocked };
  }, [subscribers]);

  const filteredSubscribers = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return subscribers
      .filter((s) => (statusFilter === 'all' ? true : s.status === statusFilter))
      .filter((s) => {
        if (!q) return true;
        return (
          s.fullName.toLowerCase().includes(q) ||
          s.telegramId.toLowerCase().includes(q) ||
          (s.siteUserId || '').toLowerCase().includes(q) ||
          (s.username || '').toLowerCase().includes(q) ||
          (s.contact || '').toLowerCase().includes(q) ||
          (s.accessCode || '').toLowerCase().includes(q)
        );
      })
      .sort((a, b) => {
        const aPending = a.status === 'pending' ? 1 : 0;
        const bPending = b.status === 'pending' ? 1 : 0;
        if (aPending !== bPending) return bPending - aPending;
        return b.updatedAt - a.updatedAt;
      });
  }, [searchQuery, statusFilter, subscribers]);

  useEffect(() => {
    setPage(1);
  }, [searchQuery, statusFilter]);

  const safePage = Math.min(
    page,
    Math.max(1, Math.ceil(filteredSubscribers.length / ADMIN_PAGE_SIZE)),
  );
  const pageSubscribers = useMemo(() => {
    const start = (safePage - 1) * ADMIN_PAGE_SIZE;
    return filteredSubscribers.slice(start, start + ADMIN_PAGE_SIZE);
  }, [filteredSubscribers, safePage]);

  const callAction = async (
    url: string,
    body: Record<string, unknown>,
    successMsg: string,
  ): Promise<Record<string, unknown> | null> => {
    setBusy(true);
    setNotice('');
    try {
      const res = await adminFetch(url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
      });
      const data = (await res.json().catch(() => ({}))) as Record<string, unknown>;
      if (!res.ok) {
        setNotice(typeof data?.error === 'string' ? data.error : 'Xatolik yuz berdi.');
        return null;
      }
      setNotice(successMsg);
      onRefresh();
      return data;
    } catch {
      setNotice('Server bilan bog‘lanishda xatolik.');
      return null;
    } finally {
      setBusy(false);
    }
  };

  const handleManualActivate = async (payload: {
    telegramId: string;
    fullName: string;
    username: string;
    plan: SubPlan;
  }) => {
    await callAction(
      '/api/admin/subscribers/activate',
      payload,
      'Obuna muvaffaqiyatli faollashtirildi va kirish kodi tayyorlandi!',
    );
  };

  const handleSaveConfig = async () => {
    const res = await callAction(
      '/api/admin/telegram/config',
      { ...cfg },
      'Telegram obuna bot sozlamalari saqlandi.',
    );
    if (res) {
      cfgDirtyRef.current = false;
      window.dispatchEvent(new Event('pm-system-config-updated'));
    }
  };

  const updateCfg = (patch: Partial<BotDisplayConfig>) => {
    cfgDirtyRef.current = true;
    setCfg((prev) => ({ ...prev, ...patch }));
  };

  const toFirestoreDurationDays = (plan: SubPlan): 30 | 90 | 180 | 365 | 'unlimited' => {
    if (plan === 'unlimited') return 'unlimited';
    if (plan === '365d') return 365;
    if (plan === '180d') return 180;
    if (plan === '90d') return 90;
    return 30;
  };

  const extractRealTelegramChatId = (telegramId: string): string | undefined =>
    /^\d{5,20}$/.test(telegramId) && !/^9\d{13}$/.test(telegramId) ? telegramId : undefined;

  const syncSubscriberMutationToFirestore = async (
    updatedSub: TelegramSubscriberItem,
    linkedUserId: string,
    opts: {
      isPro: boolean;
      durationDays: 30 | 90 | 180 | 365 | 'unlimited' | 0;
      expiresAtOverride?: number | null;
    },
    baseMsg: string,
  ) => {
    const targetUid = linkedUserId || updatedSub.siteUserId || '';
    if (!onSyncSubscriptionToFirestore || !isLikelyFirestoreUid(targetUid)) return;
    try {
      await onSyncSubscriptionToFirestore(targetUid, {
        ...opts,
        telegramChatId: extractRealTelegramChatId(updatedSub.telegramId),
      });
      setNotice(`${baseMsg} Firestore bazasiga ham sinxronlandi!`);
    } catch {
      setNotice(
        `${baseMsg} Firestore ga yozish uchun yuqoridagi so‘rovlar bo‘limidan "Firestore ga yozish" tugmasini bosing.`,
      );
    }
  };

  const activateOneClick = async (sub: TelegramSubscriberItem, targetPlan: SubPlan = sub.plan) => {
    const days = PLAN_DAYS_MAP[targetPlan];
    const msg =
      days === null
        ? `${sub.fullName} uchun cheksiz obuna faollashtirildi!`
        : `${sub.fullName} obunasi ${days} kunga faollashtirildi!`;
    const data = await callAction(
      '/api/admin/subscribers/activate',
      {
        telegramId: sub.telegramId,
        fullName: sub.fullName,
        username: sub.username,
        plan: targetPlan,
      },
      msg,
    );
    const updatedSub = data?.subscriber as TelegramSubscriberItem | undefined;
    const linkedUserId = typeof data?.linkedUserId === 'string' ? data.linkedUserId : '';
    if (updatedSub) {
      await syncSubscriberMutationToFirestore(
        updatedSub,
        linkedUserId,
        {
          isPro: true,
          durationDays: toFirestoreDurationDays(targetPlan),
          expiresAtOverride: updatedSub.expiresAt ?? undefined,
        },
        msg,
      );
    }
  };

  const handleSubscriberAction = async (
    url: string,
    body: Record<string, unknown>,
    successMsg: string,
  ) => {
    const data = await callAction(url, body, successMsg);
    const updatedSub = data?.subscriber as TelegramSubscriberItem | undefined;
    if (!updatedSub) return;
    const linkedUserId = typeof data?.linkedUserId === 'string' ? data.linkedUserId : '';
    let finalMsg = successMsg;

    if (url.endsWith('/reject') && data?.notifiedTelegram === true) {
      finalMsg = `${successMsg} Foydalanuvchiga Telegram orqali xabar yuborildi.`;
      setNotice(finalMsg);
    }

    if (url.endsWith('/extend')) {
      await syncSubscriberMutationToFirestore(
        updatedSub,
        linkedUserId,
        {
          isPro: true,
          durationDays: toFirestoreDurationDays(updatedSub.plan),
          expiresAtOverride: updatedSub.expiresAt ?? undefined,
        },
        finalMsg,
      );
    } else if (url.endsWith('/toggle-block')) {
      const activeNotExpired = Boolean(
        updatedSub.status === 'active' &&
          (updatedSub.expiresAt === null || updatedSub.expiresAt > Date.now()),
      );
      await syncSubscriberMutationToFirestore(
        updatedSub,
        linkedUserId,
        {
          isPro: activeNotExpired,
          durationDays: activeNotExpired ? toFirestoreDurationDays(updatedSub.plan) : 0,
          expiresAtOverride: activeNotExpired ? (updatedSub.expiresAt ?? undefined) : null,
        },
        finalMsg,
      );
    } else if (url.endsWith('/reject')) {
      await syncSubscriberMutationToFirestore(
        updatedSub,
        linkedUserId,
        {
          isPro: false,
          durationDays: 0,
          expiresAtOverride: null,
        },
        finalMsg,
      );
    }
  };

  const copyCode = (code: string) => {
    navigator.clipboard?.writeText(code).catch(() => undefined);
    setCopiedCode(code);
    setTimeout(() => setCopiedCode(''), 1800);
  };

  const syncApprovalToFirestore = async (item: PendingApprovalItem) => {
    if (!onSyncSubscriptionToFirestore || !isLikelyFirestoreUid(item.userId)) return;
    const isRejected = item.status === 'rejected';
    await onSyncSubscriptionToFirestore(item.userId, {
      isPro: !isRejected,
      durationDays: isRejected ? 0 : item.days,
      expiresAtOverride: isRejected
        ? null
        : (item.subscriptionEndDate ?? Date.now() + item.days * 86_400_000),
      telegramChatId: item.telegramChatId,
    });
  };

  const handleApproveRequest = async (item: PendingApprovalItem) => {
    setBusy(true);
    setNotice('');
    try {
      const res = await adminFetch(`/api/admin/approvals/${encodeURIComponent(item.userId)}/approve`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ days: item.days }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setNotice(data?.error || 'Obunani tasdiqlashda xatolik yuz berdi.');
        return;
      }
      const approval = data?.approval as PendingApprovalItem | undefined;
      if (approval && onSyncSubscriptionToFirestore && isLikelyFirestoreUid(approval.userId)) {
        try {
          await syncApprovalToFirestore(approval);
          setNotice(`${item.fullName} obunasi (${item.days} kun) tasdiqlandi va Firestore bazasiga yozildi!`);
        } catch {
          setNotice(`${item.fullName} obunasi serverda tasdiqlandi. Firestore ga yozish uchun "Firestore ga yozish" tugmasini bosing.`);
        }
      } else {
        setNotice(`${item.fullName} obunasi (${item.days} kun) tasdiqlandi!`);
      }
      onRefresh();
    } catch {
      setNotice('Server bilan bog‘lanishda xatolik.');
    } finally {
      setBusy(false);
    }
  };

  const handleRejectRequest = async (item: PendingApprovalItem) => {
    setBusy(true);
    setNotice('');
    try {
      const res = await adminFetch(`/api/admin/approvals/${encodeURIComponent(item.userId)}/reject`, {
        method: 'POST',
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setNotice(data?.error || 'So‘rovni rad etishda xatolik yuz berdi.');
        return;
      }
      const approval = data?.approval as PendingApprovalItem | undefined;
      if (onSyncSubscriptionToFirestore && isLikelyFirestoreUid(item.userId)) {
        try {
          await syncApprovalToFirestore({
            ...(approval || item),
            status: 'rejected',
            isPremium: false,
            subscriptionEndDate: null,
          });
          setNotice(`${item.fullName} so‘rovi rad etildi va Firestore bazasiga ham sinxronlandi.`);
        } catch {
          setNotice(`${item.fullName} so‘rovi serverda rad etildi. Firestore ga yozish uchun "Firestore ga yozish" tugmasini bosing.`);
        }
      } else {
        setNotice(`${item.fullName} so‘rovi rad etildi.`);
      }
      onRefresh();
    } catch {
      setNotice('Server bilan bog‘lanishda xatolik.');
    } finally {
      setBusy(false);
    }
  };

  const handleManualSyncFirestore = async (item: PendingApprovalItem) => {
    if (!onSyncSubscriptionToFirestore) return;
    setBusy(true);
    setNotice('');
    try {
      await syncApprovalToFirestore(item);
      setNotice(`${item.fullName} obunasi Firestore bazasiga muvaffaqiyatli yozildi!`);
    } catch {
      setNotice('Firestore ga yozishda xatolik. Admin sifatida Google orqali kirganingizni tekshiring.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-5">
      {notice && (
        <div className="rounded-xl border border-[#BFDBFE] bg-[#EFF6FF] px-4 py-3 text-[13px] font-semibold text-[#1E3A8A] flex items-center justify-between gap-3">
          <span>{notice}</span>
          <button type="button" onClick={() => setNotice('')} className="text-[12px] underline cursor-pointer">
            Yopish
          </button>
        </div>
      )}

      {/* Separate Subscription Bot Status Bar */}
      <div className="rounded-2xl border border-[#DCE6F5] bg-white px-5 py-4 space-y-3">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2 text-[14px] font-semibold text-[#0F1E3A]">
              <span>Alohida obuna boti ({cfg.subBotUsername})</span>
              <span aria-hidden="true" className="text-[#CBD5E1]">·</span>
              <span className={botStatus.subBotConfigured ? 'text-[#15803D]' : 'text-[#B45309]'}>
                {botStatus.subBotConfigured ? 'Token ulangan' : 'Token kutilmoqda'}
              </span>
            </div>
            <p className="text-[12px] text-[#5B6B82] mt-0.5">
              Foydalanuvchilar sayt yoki Telegram orqali yuborgan chek skrinshotlari (rasm va PDF) shu botga inline tasdiqlash tugmalari bilan keladi.
            </p>
            <p className="text-[11.5px] font-mono text-[#64748B] mt-1">
              Webhook: /api/telegram-webhook
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <button
              type="button"
              disabled={busy}
              onClick={async () => {
                setBusy(true);
                setNotice('');
                try {
                  const res = await adminFetch('/api/admin/telegram/webhook-info');
                  const data = (await res.json().catch(() => null)) as {
                    error?: string;
                    storageMode?: string;
                    adminIdsCount?: number;
                    webhookSecretConfigured?: boolean;
                    sharedBotToken?: boolean;
                    subBot?: {
                      ok: boolean;
                      url?: string;
                      pendingUpdateCount?: number;
                      lastErrorMessage?: string;
                      error?: string;
                    } | null;
                  } | null;
                  if (!res.ok || !data) {
                    setNotice(data?.error || 'Webhook holatini tekshirib bo‘lmadi.');
                  } else {
                    setWebhookInfo({
                      storageMode: data.storageMode || 'unknown',
                      adminIdsCount: Number(data.adminIdsCount) || 0,
                      webhookSecretConfigured: Boolean(data.webhookSecretConfigured),
                      sharedBotToken: Boolean(data.sharedBotToken),
                      subBot: data.subBot || null,
                    });
                  }
                } catch {
                  setNotice('Server bilan bog‘lanishda xatolik.');
                } finally {
                  setBusy(false);
                }
              }}
              className="px-3.5 py-2 rounded-xl border border-[#D4E0F0] bg-[#F8FAFD] hover:bg-[#EFF6FF] text-[12.5px] font-semibold text-[#1E293B] whitespace-nowrap cursor-pointer disabled:opacity-60"
            >
              Holatni tekshirish
            </button>
            <button
              type="button"
              disabled={busy}
              onClick={async () => {
                setBusy(true);
                setNotice('');
                try {
                  const res = await adminFetch('/api/admin/telegram/connect-webhooks', {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify({}),
                  });
                  const data = (await res.json().catch(() => null)) as {
                    error?: string;
                    results?: { subBot?: { ok: boolean; message: string }; adminBot?: { ok: boolean; message: string } };
                  } | null;
                  if (!res.ok) {
                    setNotice(data?.error || 'Webhookni ulashda xatolik yuz berdi.');
                  } else {
                    const subRes = data?.results?.subBot;
                    const adminRes = data?.results?.adminBot;
                    setNotice(
                      subRes
                        ? `Obuna boti: ${subRes.message}`
                        : adminRes
                          ? `Asosiy bot: ${adminRes.message}`
                          : 'Webhook holati yangilandi.',
                    );
                  }
                  onRefresh();
                } catch {
                  setNotice('Server bilan bog‘lanishda xatolik.');
                } finally {
                  setBusy(false);
                }
              }}
              className="px-4 py-2 rounded-xl border border-[#D4E0F0] bg-white hover:bg-[#F4F8FD] text-[12.5px] font-semibold text-[#1E293B] whitespace-nowrap cursor-pointer disabled:opacity-60"
            >
              Webhookni ulash
            </button>
          </div>
        </div>

        {webhookInfo && (
          <div className="rounded-xl border border-[#DCE6F5] bg-[#F8FAFD] p-3 text-[12px] text-[#334155] space-y-1">
            <div>
              <strong>Saqlash rejimi:</strong>{' '}
              <span className={webhookInfo.storageMode === 'tmp-ephemeral' ? 'text-[#B91C1C] font-bold' : 'text-[#15803D] font-semibold'}>
                {webhookInfo.storageMode}
              </span>
              {webhookInfo.storageMode === 'tmp-ephemeral' && ' (diqqat: serverless /tmp ma’lumotlarni saqlamaydi — Cloud SQL yoki Upstash Redis ulang)'}
            </div>
            <div>
              <strong>Admin Telegram ID lar soni:</strong>{' '}
              <span className={webhookInfo.adminIdsCount > 0 ? 'font-semibold text-[#15803D]' : 'font-bold text-[#B91C1C]'}>
                {webhookInfo.adminIdsCount}
              </span>
              {webhookInfo.adminIdsCount === 0 && ' (TELEGRAM_ADMIN_IDS sozlanmagan — cheklar Telegramga bormaydi)'}
            </div>
            <div>
              <strong>Obuna boti webhook:</strong>{' '}
              {webhookInfo.subBot
                ? webhookInfo.subBot.ok
                  ? webhookInfo.subBot.url || 'Ulanmagan'
                  : `Xato: ${webhookInfo.subBot.error || 'noma’lum'}`
                : 'Token sozlanmagan'}
            </div>
            {webhookInfo.subBot?.ok && (
              <div>
                <strong>Navbatdagi xabarlar:</strong> {webhookInfo.subBot.pendingUpdateCount ?? 0}
                {webhookInfo.subBot.lastErrorMessage && (
                  <span className="ml-2 text-[#B91C1C] font-semibold">
                    · Oxirgi xato: {webhookInfo.subBot.lastErrorMessage}
                  </span>
                )}
              </div>
            )}
          </div>
        )}
      </div>

      {/* Top 3 KPI Cards */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        <div className="rounded-2xl border border-[#DCE6F5] bg-white p-5 flex items-center justify-between gap-3">
          {(() => {
            const autoCloseReached = Boolean(
              cfg.autoCloseDate &&
                /^\d{4}-\d{2}-\d{2}$/.test(cfg.autoCloseDate) &&
                Date.now() >= Date.parse(`${cfg.autoCloseDate}T00:00:00+05:00`),
            );
            const effectiveClosed = cfg.systemClosed || autoCloseReached;
            return (
              <>
                <div>
                  <div className="text-[11px] font-bold uppercase tracking-wider text-[#6C7E98]">
                    Tizim rejimi
                  </div>
                  <div className="text-[18px] font-extrabold text-[#0F1E3A] mt-1">
                    {effectiveClosed ? 'Yopiq (Obuna majburiy)' : 'Ochiq (Erkin kirish)'}
                  </div>
                  <p className="text-[12px] text-[#5B6B82] mt-1">
                    {autoCloseReached && !cfg.systemClosed
                      ? `Avtomatik yopildi (${cfg.autoCloseDate} sanasidan)`
                      : cfg.autoCloseDate && !cfg.systemClosed
                        ? `Avtomatik yopilish: ${cfg.autoCloseDate}`
                        : `Obuna boti: ${cfg.subBotUsername}`}
                  </p>
                </div>
                <div className={`h-11 w-11 rounded-xl flex items-center justify-center shrink-0 ${effectiveClosed ? 'bg-[#FEF3C7] text-[#D97706]' : 'bg-[#E6F7EE] text-[#15803D]'}`}>
                  {effectiveClosed ? <Lock className="h-5 w-5" /> : <Unlock className="h-5 w-5" />}
                </div>
              </>
            );
          })()}
        </div>

        <div className="rounded-2xl border border-[#DCE6F5] bg-white p-5 flex items-center justify-between gap-3">
          <div>
            <div className="text-[11px] font-bold uppercase tracking-wider text-[#6C7E98]">
              Faol obunachilar
            </div>
            <div className="text-[30px] font-extrabold text-[#15803D] tabular-nums mt-1 leading-none">
              {stats.active}
            </div>
            <p className="text-[12px] text-[#5B6B82] mt-1">Telegram bot orqali tasdiqlangan</p>
          </div>
          <div className="h-11 w-11 rounded-xl bg-[#E6F7EE] text-[#15803D] flex items-center justify-center shrink-0">
            <ShieldCheck className="h-5 w-5" />
          </div>
        </div>

        <div className="rounded-2xl border border-[#DCE6F5] bg-white p-5 flex items-center justify-between gap-3">
          <div>
            <div className="text-[11px] font-bold uppercase tracking-wider text-[#6C7E98]">
              Kutilayotgan cheklar
            </div>
            <div className="text-[30px] font-extrabold text-[#D97706] tabular-nums mt-1 leading-none">
              {stats.pending}
            </div>
            <p className="text-[12px] text-[#5B6B82] mt-1">Administrator tasdig‘ini kutmoqda</p>
          </div>
          <div className="h-11 w-11 rounded-xl bg-[#FEF3C7] text-[#D97706] flex items-center justify-center shrink-0">
            <Clock className="h-5 w-5" />
          </div>
        </div>
      </div>

      {/* Activate subscriber by Telegram ID */}
      <SubscriptionActivateForm busy={busy} onActivate={handleManualActivate} />

      {/* Telegram-bot linked site subscription requests */}
      <PendingApprovalsSection
        approvals={pendingApprovals}
        busy={busy}
        onApprove={handleApproveRequest}
        onReject={handleRejectRequest}
        onSyncFirestore={onSyncSubscriptionToFirestore ? handleManualSyncFirestore : undefined}
      />

      {/* Subscribers & Receipts Table */}
      <div className="rounded-2xl border border-[#DCE6F5] bg-white p-5 sm:p-6 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <h3 className="text-[16px] font-bold text-[#0F1E3A]">
              Obunachilar va kelgan cheklar ({filteredSubscribers.length})
            </h3>
            <p className="text-[12px] text-[#5B6B82]">
              Yangi cheklar ro‘yxatning boshida chiqadi. 1 tugma bilan 30 / 90 / 180 kunlik muddat avtomatik belgilanadi.
            </p>
          </div>
          <button
            type="button"
            onClick={onRefresh}
            disabled={loading}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-[#D4E0F0] bg-white text-[12px] font-semibold text-[#1A2B4B] cursor-pointer w-fit shrink-0"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
            Yangilash
          </button>
        </div>

        {/* Filters + Search */}
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
          <div className="flex flex-wrap gap-1.5">
            {(
              [
                { id: 'all', label: 'Barchasi', count: subscribers.length },
                { id: 'pending', label: 'Yangi cheklar', count: stats.pending },
                { id: 'active', label: 'Faol', count: stats.active },
                { id: 'expired', label: 'Tugagan', count: stats.expired },
                { id: 'blocked', label: 'Bloklangan', count: stats.blocked },
              ] as const
            ).map((tab) => {
              const active = statusFilter === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setStatusFilter(tab.id)}
                  className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-[12px] font-semibold border transition-colors cursor-pointer ${
                    active
                      ? tab.id === 'pending'
                        ? 'bg-[#D97706] border-[#D97706] text-white'
                        : 'bg-[#0F62FE] border-[#0F62FE] text-white'
                      : 'bg-[#F8FAFD] border-[#DCE6F5] text-[#334155] hover:bg-[#EFF6FF]'
                  }`}
                >
                  <span>{tab.label}</span>
                  <span
                    className={`px-1.5 py-0.5 rounded-md text-[10.5px] font-bold tabular-nums ${
                      active ? 'bg-white/20 text-white' : 'bg-white text-[#475569]'
                    }`}
                  >
                    {tab.count}
                  </span>
                </button>
              );
            })}
          </div>

          <label className="relative block w-full lg:w-64">
            <Search className="w-3.5 h-3.5 text-[#64748B] absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Ism, ID, @username, kod..."
              className="w-full h-9 pl-8 pr-3 rounded-xl border border-[#D4E0F0] bg-[#F8FAFD] text-[12.5px] text-[#0F1E3A]"
            />
          </label>
        </div>

        {filteredSubscribers.length === 0 ? (
          <div className="py-10 text-center text-[13px] text-[#6C7E98] rounded-xl border border-dashed border-[#D4E0F0]">
            {subscribers.length === 0
              ? 'Hozircha sayt yoki Telegram bot orqali obuna cheklari yo‘q.'
              : 'Tanlangan filtr bo‘yicha obunachi topilmadi.'}
          </div>
        ) : (
          <div className="space-y-2">
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse min-w-[920px]">
                <thead className="bg-[#F6F9FD] border-b border-[#E2EAF5] text-[11px] font-bold text-[#5B6B82]">
                  <tr>
                    <th className="py-3 px-4">Foydalanuvchi / Manba</th>
                    <th className="py-3 px-4">Tarif va Holat</th>
                    <th className="py-3 px-4">Chek</th>
                    <th className="py-3 px-4">Kirish kodi / Muddat</th>
                    <th className="py-3 px-4 text-right">Amallar</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#EEF3FA] text-[13px]">
                  {pageSubscribers.map((sub) => (
                    <SubscriberRow
                      key={sub.telegramId}
                      sub={sub}
                      busy={busy}
                      copiedCode={copiedCode}
                      onCopyCode={copyCode}
                      onOpenReceipt={setReceiptModal}
                      onActivate={(item, targetPlan) => void activateOneClick(item, targetPlan)}
                      onAction={(url, body, msg) => void handleSubscriberAction(url, body, msg)}
                    />
                  ))}
                </tbody>
              </table>
            </div>

            <AdminPagination
              page={safePage}
              totalItems={filteredSubscribers.length}
              onPageChange={setPage}
              itemLabel="ta obunachi"
            />
          </div>
        )}
      </div>

      {/* Non-Secret Telegram Subscription Bot Settings */}
      <SubscriptionConfigForm
        cfg={cfg}
        busy={busy}
        onUpdate={updateCfg}
        onSave={handleSaveConfig}
      />

      {/* Receipt preview modal */}
      {receiptModal && (
        <SubscriptionReceiptModal
          subscriber={receiptModal}
          busy={busy}
          onClose={() => setReceiptModal(null)}
          onReject={async (sub) => {
            await handleSubscriberAction(
              `/api/admin/subscribers/${sub.telegramId}/reject`,
              {},
              'Chek rad etildi.',
            );
            setReceiptModal(null);
          }}
          onActivate={async (sub, targetPlan) => {
            await activateOneClick(sub, targetPlan);
            setReceiptModal(null);
          }}
        />
      )}
    </div>
  );
}
