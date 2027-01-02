import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { adminFetch } from '../../lib/adminApi.ts';
import {
  activeFirestoreDatabaseId,
  fetchPaymentReceiptsForAdmin,
  updatePaymentReceiptStatusInClientDb,
  type FirestorePaymentReceipt,
} from '../../lib/firebase.ts';
import {
  AlertTriangle,
  CheckCircle2,
  Clock,
  CloudUpload,
  Lock,
  RefreshCw,
  Search,
  Settings2,
  ShieldCheck,
  Unlock,
  UserPlus,
  XCircle,
} from 'lucide-react';
import { PLATFORM_CONFIG } from '../../lib/platformConfig.ts';
import type {
  BotDisplayConfig,
  PendingApprovalItem,
  RemoteStateDiagnosticItem,
  SubPlan,
  SubStatus,
  TelegramSubscriberItem,
} from './types';
import { ADMIN_PAGE_SIZE, AdminPagination } from './AdminPagination.tsx';
import {
  formatDateTime,
  isLikelyFirestoreUid,
  PLAN_DAYS_MAP,
  shortPlanLabel,
} from './subscriptions/subscriptionHelpers.ts';
import { SubscriptionActivateForm } from './subscriptions/SubscriptionActivateForm.tsx';
import { SubscriptionConfigForm } from './subscriptions/SubscriptionConfigForm.tsx';
import { SubscriptionReceiptModal } from './subscriptions/SubscriptionReceiptModal.tsx';
import { SubscriberRow } from './subscriptions/SubscriberRow.tsx';
import { ReceiptThumbnail } from './subscriptions/ReceiptThumbnail.tsx';

interface AdminSubscriptionsTabProps {
  subscribers: TelegramSubscriberItem[];
  pendingApprovals?: PendingApprovalItem[];
  storageMode?: string;
  remoteStateDiag?: RemoteStateDiagnosticItem;
  botStatus: {
    botConfigured: boolean;
    subBotConfigured: boolean;
    paymentConfigured: boolean;
    config: BotDisplayConfig;
  };
  loading: boolean;
  overviewError?: string;
  isSignedIn?: boolean;
  isAdmin?: boolean;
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
  onReceiptsPendingChange?: (count: number) => void;
}

type UnifiedRow =
  | {
      kind: 'subscriber';
      key: string;
      statusGroup: SubStatus;
      updatedAt: number;
      searchBlob: string;
      sub: TelegramSubscriberItem;
      linkedApproval?: PendingApprovalItem;
    }
  | {
      kind: 'approval';
      key: string;
      statusGroup: SubStatus;
      updatedAt: number;
      searchBlob: string;
      approval: PendingApprovalItem;
    };

function mapApprovalToStatusGroup(item: PendingApprovalItem): SubStatus {
  if (item.status === 'pending') return 'pending';
  if (item.status === 'rejected') return 'expired';
  if (item.subscriptionEndDate && item.subscriptionEndDate <= Date.now()) {
    return 'expired';
  }
  return 'active';
}

function approvalMatchesSubscriber(
  approval: PendingApprovalItem,
  sub: TelegramSubscriberItem,
): boolean {
  if (sub.siteUserId && sub.siteUserId === approval.userId) return true;
  if (approval.telegramChatId && sub.telegramId === approval.telegramChatId) return true;
  if (sub.telegramId === approval.userId) return true;
  if (sub.siteUserId && approval.telegramChatId && sub.siteUserId === approval.telegramChatId) {
    return true;
  }
  return false;
}

export function AdminSubscriptionsTab({
  subscribers,
  pendingApprovals = [],
  storageMode: overviewStorageMode,
  remoteStateDiag: overviewRemoteDiag,
  botStatus,
  loading,
  overviewError = '',
  isSignedIn = true,
  isAdmin = true,
  onRefresh,
  onSyncSubscriptionToFirestore,
  onReceiptsPendingChange,
}: AdminSubscriptionsTabProps) {
  const [statusFilter, setStatusFilter] = useState<'all' | SubStatus>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [page, setPage] = useState(1);

  const [showManualAdd, setShowManualAdd] = useState(false);
  const [showSettings, setShowSettings] = useState(() => !botStatus.subBotConfigured);

  const [cfg, setCfg] = useState<BotDisplayConfig>(botStatus.config);
  const cfgDirtyRef = useRef(false);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState('');
  const [copiedCode, setCopiedCode] = useState('');
  const [receiptModal, setReceiptModal] = useState<TelegramSubscriberItem | null>(null);
  const [receiptModalApproval, setReceiptModalApproval] = useState<PendingApprovalItem | null>(null);
  const [firestoreReceipts, setFirestoreReceipts] = useState<FirestorePaymentReceipt[]>([]);
  const [receiptsLoading, setReceiptsLoading] = useState(false);
  const [receiptsDebug, setReceiptsDebug] = useState<{
    databaseId: string;
    error?: string;
    errorCode?: string;
  }>({ databaseId: activeFirestoreDatabaseId });
  const [webhookInfo, setWebhookInfo] = useState<{
    storageMode: string;
    remoteStateDiag?: RemoteStateDiagnosticItem;
    subscribersCount?: number;
    pendingApprovalsCount?: number;
    firebaseProjectId?: string;
    firebaseDatabaseId?: string;
    adminCredentialsConfigured?: boolean;
    lastReceiptWrite?: {
      ok: boolean;
      skipped?: boolean;
      at: number;
      docId: string;
      databaseId: string;
      status: string;
      code?: string;
      error?: string;
    } | null;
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

  const loadFirestoreReceipts = useCallback(async () => {
    if (!isSignedIn || !isAdmin) {
      setFirestoreReceipts([]);
      setReceiptsDebug({ databaseId: activeFirestoreDatabaseId });
      return;
    }
    setReceiptsLoading(true);
    try {
      const result = await fetchPaymentReceiptsForAdmin();
      setFirestoreReceipts(result.receipts);
      setReceiptsDebug({
        databaseId: result.databaseId,
        error: result.error,
        errorCode: result.errorCode,
      });
    } finally {
      setReceiptsLoading(false);
    }
  }, [isAdmin, isSignedIn]);

  useEffect(() => {
    void loadFirestoreReceipts();
  }, [loadFirestoreReceipts]);

  const handleRefreshAll = useCallback(() => {
    onRefresh();
    void loadFirestoreReceipts();
  }, [loadFirestoreReceipts, onRefresh]);

  const fetchWebhookDiagnostics = useCallback(async (interactive: boolean) => {
    if (interactive) {
      setBusy(true);
      setNotice('');
    }
    try {
      const res = await adminFetch('/api/admin/telegram/webhook-info');
      const data = (await res.json().catch(() => null)) as {
        error?: string;
        storageMode?: string;
        remoteStateDiag?: RemoteStateDiagnosticItem;
        subscribersCount?: number;
        pendingApprovalsCount?: number;
        firebaseProjectId?: string;
        firebaseDatabaseId?: string;
        adminCredentialsConfigured?: boolean;
        lastReceiptWrite?: {
          ok: boolean;
          skipped?: boolean;
          at: number;
          docId: string;
          databaseId: string;
          status: string;
          code?: string;
          error?: string;
        } | null;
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
        if (interactive) {
          setNotice(
            data?.error ||
              `Webhook holatini tekshirib bo‘lmadi (HTTP ${res.status}).`,
          );
        }
      } else {
        setWebhookInfo({
          storageMode: data.storageMode || 'unknown',
          remoteStateDiag: data.remoteStateDiag,
          subscribersCount: data.subscribersCount,
          pendingApprovalsCount: data.pendingApprovalsCount,
          firebaseProjectId: data.firebaseProjectId || '',
          firebaseDatabaseId: data.firebaseDatabaseId || '',
          adminCredentialsConfigured: Boolean(data.adminCredentialsConfigured),
          lastReceiptWrite: data.lastReceiptWrite || null,
          adminIdsCount: Number(data.adminIdsCount) || 0,
          webhookSecretConfigured: Boolean(data.webhookSecretConfigured),
          sharedBotToken: Boolean(data.sharedBotToken),
          subBot: data.subBot || null,
        });
      }
    } catch {
      if (interactive) setNotice('Server bilan bog‘lanishda xatolik.');
    } finally {
      if (interactive) setBusy(false);
    }
  }, []);

  useEffect(() => {
    if (!isSignedIn || !isAdmin) return;
    void fetchWebhookDiagnostics(false);
  }, [fetchWebhookDiagnostics, isAdmin, isSignedIn]);

  useEffect(() => {
    if (!cfgDirtyRef.current) {
      setCfg(botStatus.config);
    }
  }, [botStatus.config]);

  // Merge server subscribers, pendingApprovals, and Firestore paymentReceipts so each user appears ONCE
  const unifiedRows = useMemo<UnifiedRow[]>(() => {
    const matchedApprovalIds = new Set<string>();
    const matchedReceiptIds = new Set<string>();
    const rows: UnifiedRow[] = [];

    const receiptMatchesSub = (r: FirestorePaymentReceipt, sub: TelegramSubscriberItem): boolean => {
      if (sub.siteUserId && (r.siteUserId === sub.siteUserId || r.userId === sub.siteUserId)) return true;
      if (r.telegramId && sub.telegramId === r.telegramId) return true;
      if (r.userId && sub.telegramId === r.userId) return true;
      return false;
    };

    const receiptToApproval = (r: FirestorePaymentReceipt): PendingApprovalItem => {
      const paidPlan: '30d' | '90d' | '180d' | '365d' =
        r.plan === '90d' || r.plan === '180d' || r.plan === '365d' ? r.plan : '30d';
      const paidDays: 30 | 90 | 180 | 365 =
        r.days === 365 ? 365 : r.days === 180 ? 180 : r.days === 90 ? 90 : 30;
      return {
        userId: r.userId || r.id,
        telegramChatId: r.telegramId,
        fullName: r.fullName,
        username: r.username,
        plan: paidPlan,
        days: paidDays,
        amountUzs: r.amountUzs || r.amount,
        status: r.status,
        isPremium: r.status === 'approved' && (!r.expiresAt || r.expiresAt > Date.now()),
        subscriptionEndDate: r.expiresAt,
        receiptFileId: r.fileId || undefined,
        receiptUrl: r.receiptUrl || undefined,
        receiptImage: r.receiptImage || undefined,
        receiptImageDataUrl: r.receiptImage || undefined,
        receiptNote: r.receiptNote || undefined,
        createdAt: r.createdAtMs,
        updatedAt: r.updatedAtMs,
      };
    };

    for (const sub of subscribers) {
      const matched = pendingApprovals.find(
        (ap) => !matchedApprovalIds.has(ap.userId) && approvalMatchesSubscriber(ap, sub),
      );
      if (matched) matchedApprovalIds.add(matched.userId);

      const matchedReceipt = firestoreReceipts.find(
        (r) => !matchedReceiptIds.has(r.id) && receiptMatchesSub(r, sub),
      );
      if (matchedReceipt) matchedReceiptIds.add(matchedReceipt.id);

      const mergedSub: TelegramSubscriberItem = matchedReceipt
        ? {
            ...sub,
            receiptFileId: sub.receiptFileId || matchedReceipt.fileId || undefined,
            receiptUrl: sub.receiptUrl || matchedReceipt.receiptUrl || undefined,
            receiptImage: sub.receiptImage || sub.receiptImageDataUrl || matchedReceipt.receiptImage || undefined,
            receiptImageDataUrl: sub.receiptImageDataUrl || sub.receiptImage || matchedReceipt.receiptImage || undefined,
            receiptNote: sub.receiptNote || matchedReceipt.receiptNote || '',
            status:
              matchedReceipt.status === 'pending' &&
              matchedReceipt.updatedAtMs > (sub.updatedAt || 0) &&
              sub.status !== 'active' &&
              sub.status !== 'blocked'
                ? 'pending'
                : sub.status,
            updatedAt: Math.max(sub.updatedAt || 0, matchedReceipt.updatedAtMs || 0),
          }
        : sub;

      const searchBlob = [
        mergedSub.fullName,
        mergedSub.telegramId,
        mergedSub.siteUserId || '',
        mergedSub.username || '',
        mergedSub.contact || '',
        mergedSub.accessCode || '',
        matched?.userId || '',
        matched?.username || '',
        matchedReceipt?.id || '',
      ]
        .join(' ')
        .toLowerCase();

      rows.push({
        kind: 'subscriber',
        key: `sub:${mergedSub.telegramId}`,
        statusGroup: mergedSub.status,
        updatedAt: Math.max(
          mergedSub.updatedAt || 0,
          matched?.updatedAt || 0,
          matchedReceipt?.updatedAtMs || 0,
        ),
        searchBlob,
        sub: mergedSub,
        linkedApproval: matched || (matchedReceipt ? receiptToApproval(matchedReceipt) : undefined),
      });
    }

    for (const ap of pendingApprovals) {
      if (matchedApprovalIds.has(ap.userId)) continue;
      const matchedReceipt = firestoreReceipts.find(
        (r) =>
          !matchedReceiptIds.has(r.id) &&
          (r.userId === ap.userId ||
            (ap.telegramChatId && r.telegramId === ap.telegramChatId) ||
            r.telegramId === ap.userId),
      );
      if (matchedReceipt) matchedReceiptIds.add(matchedReceipt.id);

      const mergedApproval: PendingApprovalItem = matchedReceipt
        ? {
            ...ap,
            receiptFileId: ap.receiptFileId || matchedReceipt.fileId || undefined,
            receiptUrl: ap.receiptUrl || matchedReceipt.receiptUrl || undefined,
            receiptImage: ap.receiptImage || ap.receiptImageDataUrl || matchedReceipt.receiptImage || undefined,
            receiptImageDataUrl: ap.receiptImageDataUrl || ap.receiptImage || matchedReceipt.receiptImage || undefined,
            receiptNote: ap.receiptNote || matchedReceipt.receiptNote || undefined,
            updatedAt: Math.max(ap.updatedAt || 0, matchedReceipt.updatedAtMs || 0),
          }
        : ap;

      const searchBlob = [
        mergedApproval.fullName,
        mergedApproval.userId,
        mergedApproval.telegramChatId || '',
        mergedApproval.username || '',
      ]
        .join(' ')
        .toLowerCase();

      rows.push({
        kind: 'approval',
        key: `ap:${mergedApproval.userId}`,
        statusGroup: mapApprovalToStatusGroup(mergedApproval),
        updatedAt: mergedApproval.updatedAt || mergedApproval.createdAt || 0,
        searchBlob,
        approval: mergedApproval,
      });
    }

    // Firestore-only receipts (e.g. saved by webhook when server stateStore was ephemeral /tmp)
    for (const r of firestoreReceipts) {
      if (matchedReceiptIds.has(r.id)) continue;
      const approval = receiptToApproval(r);
      const searchBlob = [
        r.fullName,
        r.id,
        r.userId,
        r.telegramId,
        r.username,
        r.contact || '',
        r.receiptNote,
      ]
        .join(' ')
        .toLowerCase();

      rows.push({
        kind: 'approval',
        key: `fs:${r.id}`,
        statusGroup: mapApprovalToStatusGroup(approval),
        updatedAt: r.updatedAtMs || r.createdAtMs || 0,
        searchBlob,
        approval,
      });
    }

    return rows.sort((a, b) => {
      const aPending = a.statusGroup === 'pending' ? 1 : 0;
      const bPending = b.statusGroup === 'pending' ? 1 : 0;
      if (aPending !== bPending) return bPending - aPending;
      return b.updatedAt - a.updatedAt;
    });
  }, [firestoreReceipts, pendingApprovals, subscribers]);

  const stats = useMemo(() => {
    let active = 0;
    let pending = 0;
    let expired = 0;
    let blocked = 0;
    for (const row of unifiedRows) {
      if (row.statusGroup === 'active') active += 1;
      else if (row.statusGroup === 'pending') pending += 1;
      else if (row.statusGroup === 'expired') expired += 1;
      else if (row.statusGroup === 'blocked') blocked += 1;
    }
    return { total: unifiedRows.length, active, pending, expired, blocked };
  }, [unifiedRows]);

  useEffect(() => {
    onReceiptsPendingChange?.(stats.pending);
  }, [onReceiptsPendingChange, stats.pending]);

  const filteredRows = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return unifiedRows
      .filter((row) => (statusFilter === 'all' ? true : row.statusGroup === statusFilter))
      .filter((row) => (q ? row.searchBlob.includes(q) : true));
  }, [searchQuery, statusFilter, unifiedRows]);

  useEffect(() => {
    setPage(1);
  }, [searchQuery, statusFilter]);

  const safePage = Math.min(page, Math.max(1, Math.ceil(filteredRows.length / ADMIN_PAGE_SIZE)));
  const pageRows = useMemo(() => {
    const start = (safePage - 1) * ADMIN_PAGE_SIZE;
    return filteredRows.slice(start, start + ADMIN_PAGE_SIZE);
  }, [filteredRows, safePage]);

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
      handleRefreshAll();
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
    const ok = await callAction(
      '/api/admin/subscribers/activate',
      payload,
      'Obuna muvaffaqiyatli faollashtirildi va kirish kodi tayyorlandi!',
    );
    if (ok) setShowManualAdd(false);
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
      setNotice(`${baseMsg} Firestore ga yozish uchun "Sinxron" tugmasini bosing.`);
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
      const matchingFs = firestoreReceipts.filter(
        (r) =>
          r.id === sub.telegramId ||
          r.telegramId === sub.telegramId ||
          (linkedUserId && (r.id === linkedUserId || r.userId === linkedUserId)),
      );
      await Promise.all(
        matchingFs.map((r) =>
          updatePaymentReceiptStatusInClientDb(r.id, 'approved', {
            tariff: targetPlan,
            days: days ?? 3650,
            amount: updatedSub.amountUzs,
            expiresAt: updatedSub.expiresAt ?? null,
          }).catch(() => undefined),
        ),
      );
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
      const matchingFs = firestoreReceipts.filter(
        (r) =>
          r.id === updatedSub.telegramId ||
          r.telegramId === updatedSub.telegramId ||
          (linkedUserId && (r.id === linkedUserId || r.userId === linkedUserId)),
      );
      await Promise.all(
        matchingFs.map((r) =>
          updatePaymentReceiptStatusInClientDb(r.id, 'rejected', { expiresAt: null }).catch(
            () => undefined,
          ),
        ),
      );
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
      let approval = data?.approval as PendingApprovalItem | undefined;
      if (!res.ok) {
        // Fallback when receipt exists only in Firestore (e.g. after ephemeral server restart)
        const targetTgId = /^\d{5,20}$/.test(item.telegramChatId || '') ? item.telegramChatId : '';
        if (targetTgId) {
          const fallbackRes = await adminFetch('/api/admin/subscribers/activate', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              telegramId: targetTgId,
              fullName: item.fullName,
              username: item.username,
              plan: item.plan,
            }),
          });
          if (!fallbackRes.ok) {
            setNotice(data?.error || 'Obunani tasdiqlashda xatolik yuz berdi.');
            return;
          }
          const fbData = (await fallbackRes.json().catch(() => ({}))) as { subscriber?: TelegramSubscriberItem };
          approval = {
            ...item,
            status: 'approved',
            isPremium: true,
            subscriptionEndDate: fbData?.subscriber?.expiresAt ?? Date.now() + item.days * 86_400_000,
          };
        } else {
          setNotice(data?.error || 'Obunani tasdiqlashda xatolik yuz berdi.');
          return;
        }
      }
      await updatePaymentReceiptStatusInClientDb(item.userId, 'approved', {
        tariff: item.plan,
        days: item.days,
        amount: item.amountUzs,
        expiresAt: approval?.subscriptionEndDate ?? Date.now() + item.days * 86_400_000,
      }).catch(() => undefined);
      if (approval && onSyncSubscriptionToFirestore && isLikelyFirestoreUid(approval.userId)) {
        try {
          await syncApprovalToFirestore(approval);
          setNotice(`${item.fullName} obunasi (${item.days} kun) tasdiqlandi va Firestore bazasiga yozildi!`);
        } catch {
          setNotice(`${item.fullName} obunasi serverda tasdiqlandi. Firestore ga yozish uchun "Sinxron" tugmasini bosing.`);
        }
      } else {
        setNotice(`${item.fullName} obunasi (${item.days} kun) tasdiqlandi!`);
      }
      handleRefreshAll();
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
      const receiptOnly = !res.ok && res.status === 404 && firestoreReceipts.some((r) => r.id === item.userId);
      if (!res.ok && !receiptOnly) {
        setNotice(data?.error || 'So‘rovni rad etishda xatolik yuz berdi.');
        return;
      }
      await updatePaymentReceiptStatusInClientDb(item.userId, 'rejected', {
        expiresAt: null,
      }).catch(() => undefined);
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
          setNotice(`${item.fullName} so‘rovi serverda rad etildi. Firestore ga yozish uchun "Sinxron" tugmasini bosing.`);
        }
      } else {
        setNotice(`${item.fullName} so‘rovi rad etildi.`);
      }
      handleRefreshAll();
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

  const autoCloseReached = Boolean(
    cfg.autoCloseDate &&
      /^\d{4}-\d{2}-\d{2}$/.test(cfg.autoCloseDate) &&
      Date.now() >= Date.parse(`${cfg.autoCloseDate}T00:00:00+05:00`),
  );
  const effectiveClosed = cfg.systemClosed || autoCloseReached;

  const checkWebhookStatus = async () => {
    await fetchWebhookDiagnostics(true);
  };

  const connectWebhook = async () => {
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
  };

  const activeStorageMode = webhookInfo?.storageMode || overviewStorageMode || '';
  const usesServerStore = activeStorageMode === 'remote-kv' || activeStorageMode === 'cloud-sql';
  const effectiveRemoteDiag = webhookInfo?.remoteStateDiag || overviewRemoteDiag;
  const hasRemoteReadError = Boolean(usesServerStore && effectiveRemoteDiag?.lastReadOk === false);
  const hasRemoteWriteError = Boolean(usesServerStore && effectiveRemoteDiag?.lastWriteOk === false);
  const showMissingAdminCredsWarning = Boolean(
    !usesServerStore && webhookInfo?.adminCredentialsConfigured === false,
  );
  const showFirestoreErrorBanner = Boolean(
    !usesServerStore && receiptsDebug.error && receiptsDebug.errorCode !== 'auth/unauthenticated',
  );
  const showLastFirestoreWriteError = Boolean(
    !usesServerStore &&
      webhookInfo?.lastReceiptWrite &&
      !webhookInfo.lastReceiptWrite.ok &&
      !webhookInfo.lastReceiptWrite.skipped,
  );
  const hasCriticalBannerError = Boolean(
    overviewError || hasRemoteReadError || hasRemoteWriteError || showLastFirestoreWriteError,
  );

  return (
    <div className="space-y-4">
      {notice && (
        <div className="rounded-xl border border-[#BFDBFE] bg-[#EFF6FF] px-4 py-3 text-[13px] font-semibold text-[#1E3A8A] flex items-center justify-between gap-3">
          <span>{notice}</span>
          <button
            type="button"
            onClick={() => setNotice('')}
            className="text-[12px] underline shrink-0 cursor-pointer"
          >
            Yopish
          </button>
        </div>
      )}

      {(hasCriticalBannerError || showFirestoreErrorBanner || showMissingAdminCredsWarning) && (
        <div
          className={`rounded-xl border px-4 py-3 text-[12.5px] flex items-start gap-2.5 ${
            hasCriticalBannerError
              ? 'border-[#FECACA] bg-[#FEF2F2] text-[#991B1B]'
              : 'border-[#FDE68A] bg-[#FFFBEB] text-[#92400E]'
          }`}
        >
          <AlertTriangle
            className={`h-4 w-4 shrink-0 mt-0.5 ${
              hasCriticalBannerError ? 'text-[#DC2626]' : 'text-[#D97706]'
            }`}
          />
          <div className="space-y-1 min-w-0">
            <div className="font-bold">
              {hasCriticalBannerError
                ? 'Cheklarni yuklash yoki saqlashda diagnostika xatosi'
                : 'To‘lov cheklari (paymentReceipts) sozlamasi diqqat talab qiladi'}
            </div>
            {overviewError && (
              <div className="break-words">
                <strong>Server (/api/admin/overview):</strong> {overviewError}
              </div>
            )}
            {hasRemoteReadError && effectiveRemoteDiag && (
              <div className="break-words">
                <strong>Server baza o‘qish xatosi ({activeStorageMode}):</strong>{' '}
                {effectiveRemoteDiag.lastReadStatus ? `[HTTP ${effectiveRemoteDiag.lastReadStatus}] ` : ''}
                {effectiveRemoteDiag.lastReadError || 'Noma’lum xato'}
              </div>
            )}
            {hasRemoteWriteError && effectiveRemoteDiag && (
              <div className="break-words">
                <strong>Server baza yozish xatosi ({activeStorageMode}):</strong>{' '}
                {effectiveRemoteDiag.lastWriteStatus ? `[HTTP ${effectiveRemoteDiag.lastWriteStatus}] ` : ''}
                {effectiveRemoteDiag.lastWriteError || 'Noma’lum xato'}
              </div>
            )}
            {showFirestoreErrorBanner && (
              <div className="break-words">
                <strong>Firestore (paymentReceipts · DB: {receiptsDebug.databaseId}):</strong>{' '}
                {receiptsDebug.errorCode === 'permission-denied'
                  ? 'Firebase Console → Firestore Database → Rules bo‘limiga yangilangan firestore.rules (paymentReceipts qoidasi) ni joylang.'
                  : `${receiptsDebug.errorCode ? `[${receiptsDebug.errorCode}] ` : ''}${receiptsDebug.error}`}
              </div>
            )}
            {showMissingAdminCredsWarning && (
              <div className="break-words">
                <strong>Bot webhook → Firestore:</strong> Vercel Environment Variables bo‘limida{' '}
                <code className="font-mono text-[11.5px]">FIREBASE_SERVICE_ACCOUNT_JSON</code>{' '}
                sozlanmagan. Shuning uchun @PM_Test_obuna_bot orqali yuborilgan cheklar Firestore bazasiga yozilmaydi.
              </div>
            )}
            {showLastFirestoreWriteError && webhookInfo?.lastReceiptWrite && (
              <div className="break-words">
                <strong>Oxirgi webhook yozish xatosi ({webhookInfo.lastReceiptWrite.docId}):</strong>{' '}
                {webhookInfo.lastReceiptWrite.code ? `[${webhookInfo.lastReceiptWrite.code}] ` : ''}
                {webhookInfo.lastReceiptWrite.error || 'Noma’lum xato'}
              </div>
            )}
          </div>
        </div>
      )}

      {/* Top 3 KPI Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3.5">
        <div
          className={`rounded-2xl border bg-white px-5 py-4 flex items-center justify-between gap-3 ${
            stats.pending > 0 ? 'border-[#FCD34D] bg-[#FFFBEB]/40' : 'border-[#DCE6F5]'
          }`}
        >
          <div>
            <div className="text-[11px] font-bold uppercase tracking-wider text-[#64748B]">
              Kutilayotgan cheklar
            </div>
            <div className="text-[28px] font-extrabold text-[#D97706] tabular-nums mt-0.5 leading-none">
              {stats.pending}
            </div>
          </div>
          <div className="h-10 w-10 rounded-xl bg-[#FEF3C7] text-[#D97706] flex items-center justify-center shrink-0">
            <Clock className="h-5 w-5" />
          </div>
        </div>

        <div className="rounded-2xl border border-[#DCE6F5] bg-white px-5 py-4 flex items-center justify-between gap-3">
          <div>
            <div className="text-[11px] font-bold uppercase tracking-wider text-[#64748B]">
              Faol obunachilar
            </div>
            <div className="text-[28px] font-extrabold text-[#15803D] tabular-nums mt-0.5 leading-none">
              {stats.active}
            </div>
          </div>
          <div className="h-10 w-10 rounded-xl bg-[#E6F7EE] text-[#15803D] flex items-center justify-center shrink-0">
            <ShieldCheck className="h-5 w-5" />
          </div>
        </div>

        <div className="rounded-2xl border border-[#DCE6F5] bg-white px-5 py-4 flex items-center justify-between gap-3">
          <div>
            <div className="text-[11px] font-bold uppercase tracking-wider text-[#64748B]">
              Sayt rejimi
            </div>
            <div className="text-[17px] font-extrabold text-[#0F1E3A] mt-0.5 leading-tight">
              {effectiveClosed ? 'Yopiq (Obuna majburiy)' : 'Ochiq (Erkin)'}
            </div>
          </div>
          <div
            className={`h-10 w-10 rounded-xl flex items-center justify-center shrink-0 ${
              effectiveClosed ? 'bg-[#FEF3C7] text-[#D97706]' : 'bg-[#E6F7EE] text-[#15803D]'
            }`}
          >
            {effectiveClosed ? <Lock className="h-5 w-5" /> : <Unlock className="h-5 w-5" />}
          </div>
        </div>
      </div>

      {/* Compact Action / Bot Bar */}
      <div className="rounded-2xl border border-[#DCE6F5] bg-white px-4 py-3 flex flex-col md:flex-row md:items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2 text-[13px] text-[#0F1E3A] min-w-0">
          <span
            className={`w-2.5 h-2.5 rounded-full shrink-0 ${
              botStatus.subBotConfigured ? 'bg-[#16A34A]' : 'bg-[#D97706]'
            }`}
          />
          <span className="font-bold truncate">{cfg.subBotUsername || PLATFORM_CONFIG.subBotUsername}</span>
          <span
            className={`text-[12px] font-semibold whitespace-nowrap ${
              botStatus.subBotConfigured ? 'text-[#15803D]' : 'text-[#B45309]'
            }`}
          >
            {botStatus.subBotConfigured ? '· Bot ulangan' : '· Token sozlanmagan'}
          </span>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={handleRefreshAll}
            disabled={loading || receiptsLoading}
            className="inline-flex items-center gap-1.5 h-9 px-3 rounded-xl border border-[#D4E0F0] bg-white hover:bg-[#F8FAFD] text-[12px] font-semibold text-[#1A2B4B] whitespace-nowrap cursor-pointer disabled:opacity-60"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${loading || receiptsLoading ? 'animate-spin' : ''}`} />
            <span>Yangilash</span>
          </button>
          <button
            type="button"
            onClick={() => setShowManualAdd((prev) => !prev)}
            className={`inline-flex items-center gap-1.5 h-9 px-3 rounded-xl border text-[12px] font-semibold whitespace-nowrap cursor-pointer transition-colors ${
              showManualAdd
                ? 'bg-[#0F62FE] border-[#0F62FE] text-white'
                : 'bg-white border-[#D4E0F0] hover:bg-[#EFF6FF] text-[#1A2B4B]'
            }`}
          >
            <UserPlus className="h-3.5 w-3.5" />
            <span>Qo‘lda qo‘shish</span>
          </button>
          <button
            type="button"
            onClick={() => setShowSettings((prev) => !prev)}
            className={`inline-flex items-center gap-1.5 h-9 px-3 rounded-xl border text-[12px] font-semibold whitespace-nowrap cursor-pointer transition-colors ${
              showSettings
                ? 'bg-[#0F1E3A] border-[#0F1E3A] text-white'
                : 'bg-white border-[#D4E0F0] hover:bg-[#F8FAFD] text-[#1A2B4B]'
            }`}
          >
            <Settings2 className="h-3.5 w-3.5" />
            <span>Bot sozlamalari</span>
          </button>
        </div>
      </div>

      {/* Collapsible Manual Activate Form */}
      {showManualAdd && (
        <SubscriptionActivateForm busy={busy} onActivate={handleManualActivate} />
      )}

      {/* Single Unified Subscribers & Requests Table */}
      <div className="rounded-2xl border border-[#DCE6F5] bg-white p-4 sm:p-5 space-y-4">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
          <div className="space-y-0.5">
            <h3 className="text-[16px] font-bold text-[#0F1E3A]">
              To‘lov cheklari va obunachilar ({stats.total})
            </h3>
            <p className="text-[12px] text-[#64748B]">
              {usesServerStore
                ? `Server bazasi (${activeStorageMode === 'remote-kv' ? 'Upstash Redis' : 'Cloud SQL'}) va Telegram botidan kelgan barcha cheklar shu yerda — tasdiqlash yoki rad etish 1 tugma bilan bajariladi.`
                : 'Firestore (paymentReceipts) va Telegram botidan kelgan barcha cheklar shu yerda — tasdiqlash yoki rad etish 1 tugma bilan bajariladi.'}
            </p>
          </div>

          <label className="relative block w-full lg:w-64 shrink-0">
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

        {/* Clean status filter tabs */}
        <div className="flex flex-wrap gap-1.5">
          {(
            [
              { id: 'all', label: 'Barchasi', count: stats.total },
              { id: 'pending', label: 'Kutilmoqda', count: stats.pending },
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
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-[12px] font-semibold border whitespace-nowrap transition-colors cursor-pointer ${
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

        {filteredRows.length === 0 ? (
          <div className="py-10 text-center text-[13px] text-[#6C7E98] rounded-xl border border-dashed border-[#D4E0F0]">
            {unifiedRows.length === 0
              ? 'Hozircha obuna cheklari yoki faol obunachilar yo‘q.'
              : 'Tanlangan filtr bo‘yicha natija topilmadi.'}
          </div>
        ) : (
          <div className="space-y-3">
            <div className="overflow-x-auto rounded-xl border border-[#EEF3FA]">
              <table className="w-full text-left border-collapse min-w-[780px]">
                <thead className="bg-[#F6F9FD] border-b border-[#E2EAF5] text-[11px] font-bold text-[#5B6B82]">
                  <tr>
                    <th className="py-2.5 px-4">Foydalanuvchi</th>
                    <th className="py-2.5 px-4">Tarif / Holat</th>
                    <th className="py-2.5 px-4">Chek / Muddat</th>
                    <th className="py-2.5 px-4 text-right">Amallar</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#EEF3FA] text-[13px]">
                  {pageRows.map((row) => {
                    if (row.kind === 'subscriber') {
                      return (
                        <SubscriberRow
                          key={row.key}
                          sub={row.sub}
                          linkedApproval={row.linkedApproval}
                          busy={busy}
                          copiedCode={copiedCode}
                          onCopyCode={copyCode}
                          onOpenReceipt={(item) => {
                            setReceiptModalApproval(null);
                            setReceiptModal(item);
                          }}
                          onActivate={(item, targetPlan) => void activateOneClick(item, targetPlan)}
                          onAction={(url, body, msg) => void handleSubscriberAction(url, body, msg)}
                          onSyncFirestore={
                            onSyncSubscriptionToFirestore
                              ? (item) => void handleManualSyncFirestore(item)
                              : undefined
                          }
                        />
                      );
                    }

                    const ap = row.approval;
                    const badgeCls =
                      ap.status === 'approved'
                        ? 'bg-[#E6F7EE] text-[#15803D] border-[#B7E4C7]'
                        : ap.status === 'rejected'
                          ? 'bg-[#FEE2E2] text-[#B91C1C] border-[#FECACA]'
                          : 'bg-[#FEF3C7] text-[#B45309] border-[#FDE68A]';
                    const badgeLabel =
                      ap.status === 'approved'
                        ? 'Faol'
                        : ap.status === 'rejected'
                          ? 'Rad etilgan'
                          : 'Kutilmoqda';
                    const canSyncFirestore = Boolean(
                      onSyncSubscriptionToFirestore && isLikelyFirestoreUid(ap.userId),
                    );
                    const endDateStr = ap.subscriptionEndDate
                      ? new Date(ap.subscriptionEndDate).toLocaleDateString('uz-UZ', {
                          day: '2-digit',
                          month: '2-digit',
                          year: 'numeric',
                        })
                      : '';

                    return (
                      <tr
                        key={row.key}
                        className={
                          ap.status === 'pending'
                            ? 'bg-[#FFFBEB]/65 hover:bg-[#FEF3C7]/45 transition-colors'
                            : 'hover:bg-[#F9FBFE] transition-colors'
                        }
                      >
                        <td className="py-3.5 px-4 align-top">
                          <div className="font-bold text-[#0F1E3A] leading-snug">{ap.fullName}</div>
                          <div className="text-[11.5px] text-[#64748B] mt-0.5 tabular-nums">
                            ID: {ap.telegramChatId || ap.userId}
                            {ap.username ? ` · @${ap.username}` : ''}
                          </div>
                          <div className="flex flex-wrap items-center gap-1.5 mt-1.5">
                            <span className="inline-flex items-center px-2 py-0.5 rounded-md bg-[#EFF6FF] text-[#1D4ED8] text-[10.5px] font-semibold whitespace-nowrap">
                              {ap.telegramChatId ? 'Telegram' : 'Sayt'}
                            </span>
                            <span className="text-[10.5px] text-[#94A3B8] whitespace-nowrap">
                              {formatDateTime(ap.updatedAt || ap.createdAt)}
                            </span>
                          </div>
                        </td>

                        <td className="py-3.5 px-4 align-top">
                          <span
                            className={`inline-flex items-center px-2.5 py-0.5 rounded-lg border text-[11px] font-bold whitespace-nowrap ${badgeCls}`}
                          >
                            {badgeLabel}
                          </span>
                          <div className="text-[12.5px] font-semibold text-[#0F1E3A] mt-1.5 whitespace-nowrap">
                            {shortPlanLabel(ap.plan as SubPlan)}
                          </div>
                        </td>

                        <td className="py-3.5 px-4 align-top">
                          <div className="text-[12px] font-semibold text-[#334155] whitespace-nowrap">
                            {endDateStr ? `${endDateStr} gacha` : 'Tasdiq kutilmoqda'}
                          </div>
                          {(() => {
                            const apInlineImg = ap.receiptImage || ap.receiptImageDataUrl;
                            const hasApImage = Boolean(apInlineImg || ap.receiptFileId || ap.receiptUrl);
                            if (!hasApImage) {
                              return (
                                <div className="mt-1.5 text-[11.5px] font-medium text-[#94A3B8]">
                                  Chek yuklanmagan
                                </div>
                              );
                            }
                            return (
                              <button
                                type="button"
                                onClick={() => {
                                  setReceiptModalApproval(ap);
                                  setReceiptModal({
                                    telegramId: ap.telegramChatId || ap.userId,
                                    siteUserId: isLikelyFirestoreUid(ap.userId) ? ap.userId : undefined,
                                    fullName: ap.fullName,
                                    username: ap.username,
                                    plan: ap.plan as SubPlan,
                                    status: mapApprovalToStatusGroup(ap),
                                    amountUzs: ap.amountUzs,
                                    createdAt: ap.createdAt,
                                    updatedAt: ap.updatedAt,
                                    expiresAt: ap.subscriptionEndDate,
                                    accessCode: '',
                                    deviceLabel: '',
                                    receiptNote: ap.receiptNote || '',
                                    receiptFileId: ap.receiptFileId,
                                    receiptUrl: ap.receiptUrl,
                                    receiptImage: apInlineImg,
                                    receiptImageDataUrl: apInlineImg,
                                    source: ap.telegramChatId ? 'telegram' : 'web',
                                  });
                                }}
                                className="mt-1.5 inline-flex items-center gap-2 pr-2.5 pl-1 py-1 rounded-lg border border-[#D4E0F0] bg-white hover:border-[#2563EB] hover:bg-[#EFF6FF] text-[11.5px] font-semibold text-[#1D4ED8] whitespace-nowrap cursor-pointer transition-colors"
                              >
                                <ReceiptThumbnail
                                  inlineDataUrl={apInlineImg}
                                  receiptFileId={ap.receiptFileId}
                                  receiptUrl={ap.receiptUrl}
                                  sizeClass="w-8 h-8"
                                />
                                <span>Chekni ko‘rish</span>
                              </button>
                            );
                          })()}
                          {ap.receiptNote && (
                            <div className="text-[11px] text-[#64748B] mt-1 max-w-[240px] truncate">
                              {ap.receiptNote}
                            </div>
                          )}
                        </td>

                        <td className="py-3.5 px-4 text-right align-top">
                          <div className="inline-flex flex-wrap justify-end gap-1.5">
                            {ap.status === 'pending' && (
                              <>
                                <button
                                  type="button"
                                  disabled={busy}
                                  onClick={() => void handleApproveRequest(ap)}
                                  className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-[#16A34A] hover:bg-[#15803D] text-white text-[11.5px] font-bold whitespace-nowrap cursor-pointer disabled:opacity-60"
                                >
                                  <CheckCircle2 className="h-3.5 w-3.5 shrink-0" />
                                  <span>Tasdiqlash ({ap.days} kun)</span>
                                </button>
                                <button
                                  type="button"
                                  disabled={busy}
                                  onClick={() => void handleRejectRequest(ap)}
                                  className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-[#FECACA] bg-[#FEF2F2] hover:bg-[#FEE2E2] text-[#DC2626] text-[11.5px] font-semibold whitespace-nowrap cursor-pointer disabled:opacity-60"
                                >
                                  <XCircle className="h-3.5 w-3.5 shrink-0" />
                                  <span>Rad etish</span>
                                </button>
                              </>
                            )}
                            {canSyncFirestore && (
                              <button
                                type="button"
                                disabled={busy}
                                onClick={() => void handleManualSyncFirestore(ap)}
                                className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-[#BFDBFE] bg-[#EFF6FF] hover:bg-[#DBEAFE] text-[#1D4ED8] text-[11.5px] font-semibold whitespace-nowrap cursor-pointer disabled:opacity-60"
                              >
                                <CloudUpload className="h-3.5 w-3.5 shrink-0" />
                                <span>Sinxron</span>
                              </button>
                            )}
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>

            <AdminPagination
              page={safePage}
              totalItems={filteredRows.length}
              onPageChange={setPage}
              itemLabel="ta obunachi"
            />
          </div>
        )}
      </div>

      {/* Collapsible Bot Settings + Webhook Diagnostics */}
      {showSettings && (
        <div className="space-y-4">
          <div className="rounded-2xl border border-[#DCE6F5] bg-white px-5 py-4 space-y-3">
            <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-2 text-[14px] font-bold text-[#0F1E3A]">
                  <span>Webhook ulanishi ({cfg.subBotUsername})</span>
                  <span className={botStatus.subBotConfigured ? 'text-[#15803D] text-[12px]' : 'text-[#B45309] text-[12px]'}>
                    {botStatus.subBotConfigured ? '· Token ulangan' : '· Token kutilmoqda'}
                  </span>
                </div>
                <p className="text-[12px] text-[#64748B] font-mono mt-0.5">
                  /api/telegram-webhook
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2 shrink-0">
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => void checkWebhookStatus()}
                  className="px-3.5 py-2 rounded-xl border border-[#D4E0F0] bg-[#F8FAFD] hover:bg-[#EFF6FF] text-[12.5px] font-semibold text-[#1E293B] whitespace-nowrap cursor-pointer disabled:opacity-60"
                >
                  Holatni tekshirish
                </button>
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => void connectWebhook()}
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
                  {typeof webhookInfo.subscribersCount === 'number' && (
                    <span className="ml-2 text-[#475569]">
                      · Obunachilar / So‘rovlar: {webhookInfo.subscribersCount} / {webhookInfo.pendingApprovalsCount ?? 0}
                    </span>
                  )}
                </div>
                {usesServerStore && effectiveRemoteDiag && (
                  <div>
                    <strong>Remote baza holati:</strong>{' '}
                    <span className={effectiveRemoteDiag.lastReadOk === false || effectiveRemoteDiag.lastWriteOk === false ? 'text-[#B91C1C] font-bold' : 'text-[#15803D] font-semibold'}>
                      {effectiveRemoteDiag.lastReadOk === false
                        ? `O‘qish xatosi (${effectiveRemoteDiag.lastReadError || effectiveRemoteDiag.lastReadStatus})`
                        : effectiveRemoteDiag.lastWriteOk === false
                          ? `Yozish xatosi (${effectiveRemoteDiag.lastWriteError || effectiveRemoteDiag.lastWriteStatus})`
                          : effectiveRemoteDiag.lastReadFound === false
                            ? 'Ulangan (hali chek yuborilmagan)'
                            : 'Ulangan va faol'}
                    </span>
                  </div>
                )}
                <div>
                  <strong>Firestore DB (server / mijoz):</strong>{' '}
                  <span className="font-mono text-[11.5px]">
                    {webhookInfo.firebaseDatabaseId || '(noma’lum)'} / {receiptsDebug.databaseId}
                  </span>
                  {usesServerStore ? (
                    <span className="ml-2 text-[#15803D] font-semibold">
                      · {webhookInfo.storageMode === 'remote-kv' ? 'Upstash Redis (remote-kv)' : 'Cloud SQL'} faol
                    </span>
                  ) : (
                    webhookInfo.adminCredentialsConfigured === false && (
                      <span className="ml-2 text-[#B45309] font-semibold">
                        · FIREBASE_SERVICE_ACCOUNT_JSON sozlanmagan
                      </span>
                    )
                  )}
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
                {webhookInfo.lastReceiptWrite && (!usesServerStore || !webhookInfo.lastReceiptWrite.skipped) && (
                  <div>
                    <strong>Oxirgi chek yozish holati:</strong>{' '}
                    <span
                      className={
                        webhookInfo.lastReceiptWrite.ok
                          ? 'text-[#15803D] font-semibold'
                          : webhookInfo.lastReceiptWrite.skipped
                            ? 'text-[#B45309] font-semibold'
                            : 'text-[#B91C1C] font-bold'
                      }
                    >
                      {webhookInfo.lastReceiptWrite.ok
                        ? `OK (${webhookInfo.lastReceiptWrite.status})`
                        : webhookInfo.lastReceiptWrite.code || 'xato'}
                    </span>
                    {webhookInfo.lastReceiptWrite.error && !webhookInfo.lastReceiptWrite.ok && (
                      <span className="ml-2 text-[#64748B]">{webhookInfo.lastReceiptWrite.error}</span>
                    )}
                  </div>
                )}
              </div>
            )}
          </div>

          <SubscriptionConfigForm
            cfg={cfg}
            busy={busy}
            onUpdate={updateCfg}
            onSave={handleSaveConfig}
          />
        </div>
      )}

      {/* Receipt preview modal */}
      {receiptModal && (
        <SubscriptionReceiptModal
          subscriber={receiptModal}
          busy={busy}
          onClose={() => {
            setReceiptModal(null);
            setReceiptModalApproval(null);
          }}
          onReject={async (sub) => {
            if (receiptModalApproval) {
              await handleRejectRequest(receiptModalApproval);
            } else {
              await handleSubscriberAction(
                `/api/admin/subscribers/${sub.telegramId}/reject`,
                {},
                'Chek rad etildi.',
              );
            }
            setReceiptModal(null);
            setReceiptModalApproval(null);
          }}
          onActivate={async (sub, targetPlan) => {
            if (receiptModalApproval) {
              const targetDays =
                targetPlan === '365d' ? 365 : targetPlan === '180d' ? 180 : targetPlan === '90d' ? 90 : 30;
              await handleApproveRequest({
                ...receiptModalApproval,
                plan:
                  targetPlan === '90d' || targetPlan === '180d' || targetPlan === '365d'
                    ? targetPlan
                    : '30d',
                days: targetDays,
              });
            } else {
              await activateOneClick(sub, targetPlan);
            }
            setReceiptModal(null);
            setReceiptModalApproval(null);
          }}
        />
      )}
    </div>
  );
}
