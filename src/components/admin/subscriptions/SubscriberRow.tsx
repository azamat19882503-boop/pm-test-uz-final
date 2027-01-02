import {
  Ban,
  Check,
  CheckCircle2,
  CloudUpload,
  Copy,
  KeyRound,
  Smartphone,
} from 'lucide-react';
import type { PendingApprovalItem, SubPlan, TelegramSubscriberItem } from '../types';
import { isValidSafeDataUrl } from '../../../lib/visualSanitizer.ts';
import { ReceiptThumbnail } from './ReceiptThumbnail.tsx';
import {
  formatDateTime,
  isLikelyFirestoreUid,
  PLAN_DAYS_MAP,
  planActivateLabel,
  remainingLabel,
  shortPlanLabel,
} from './subscriptionHelpers.ts';

interface SubscriberRowProps {
  sub: TelegramSubscriberItem;
  linkedApproval?: PendingApprovalItem;
  busy: boolean;
  copiedCode: string;
  onCopyCode: (code: string) => void;
  onOpenReceipt: (sub: TelegramSubscriberItem) => void;
  onActivate: (sub: TelegramSubscriberItem, plan: SubPlan) => void;
  onAction: (url: string, body: Record<string, unknown>, successMsg: string) => void;
  onSyncFirestore?: (item: PendingApprovalItem) => void;
}

export function SubscriberRow({
  sub,
  linkedApproval,
  busy,
  copiedCode,
  onCopyCode,
  onOpenReceipt,
  onActivate,
  onAction,
  onSyncFirestore,
}: SubscriberRowProps) {
  const inlineReceiptImg = sub.receiptImage || sub.receiptImageDataUrl;
  const hasValidReceiptImg = isValidSafeDataUrl(inlineReceiptImg, 220_000);
  const canShowReceipt = Boolean(hasValidReceiptImg || sub.receiptFileId || sub.receiptUrl);
  const canSyncFirestore = Boolean(
    onSyncFirestore && linkedApproval && isLikelyFirestoreUid(linkedApproval.userId),
  );

  const statusCls =
    sub.status === 'active'
      ? 'bg-[#E6F7EE] text-[#15803D] border-[#B7E4C7]'
      : sub.status === 'pending'
        ? 'bg-[#FEF3C7] text-[#B45309] border-[#FDE68A]'
        : sub.status === 'blocked'
          ? 'bg-[#FEE2E2] text-[#B91C1C] border-[#FECACA]'
          : 'bg-[#F1F5F9] text-[#475569] border-[#E2E8F0]';

  const statusLabel =
    sub.status === 'active'
      ? 'Faol'
      : sub.status === 'pending'
        ? 'Kutilmoqda'
        : sub.status === 'blocked'
          ? 'Bloklangan'
          : 'Tugagan';

  const endDateLabel =
    sub.status === 'active' && sub.expiresAt
      ? new Date(sub.expiresAt).toLocaleDateString('uz-UZ', {
          day: '2-digit',
          month: '2-digit',
          year: 'numeric',
        })
      : '';

  return (
    <tr
      className={
        sub.status === 'pending'
          ? 'bg-[#FFFBEB]/65 hover:bg-[#FEF3C7]/45 transition-colors'
          : 'hover:bg-[#F9FBFE] transition-colors'
      }
    >
      {/* Foydalanuvchi */}
      <td className="py-3.5 px-4 align-top">
        <div className="font-bold text-[#0F1E3A] leading-snug">{sub.fullName}</div>
        <div className="text-[11.5px] text-[#64748B] mt-0.5 tabular-nums">
          ID: {sub.telegramId}
          {sub.username ? ` · @${sub.username}` : ''}
        </div>
        {sub.contact && (
          <div className="text-[11px] text-[#475569] mt-0.5">{sub.contact}</div>
        )}
        <div className="flex flex-wrap items-center gap-1.5 mt-1.5">
          <span className="inline-flex items-center px-2 py-0.5 rounded-md bg-[#EFF6FF] text-[#1D4ED8] text-[10.5px] font-semibold whitespace-nowrap">
            {sub.source === 'web' ? 'Sayt' : 'Telegram'}
          </span>
          <span className="text-[10.5px] text-[#94A3B8] whitespace-nowrap">
            {formatDateTime(sub.updatedAt)}
          </span>
        </div>
      </td>

      {/* Tarif / Holat */}
      <td className="py-3.5 px-4 align-top">
        <span
          className={`inline-flex items-center px-2.5 py-0.5 rounded-lg border text-[11px] font-bold whitespace-nowrap ${statusCls}`}
        >
          {statusLabel}
        </span>
        <div className="text-[12.5px] font-semibold text-[#0F1E3A] mt-1.5 whitespace-nowrap">
          {shortPlanLabel(sub.plan)}
        </div>
      </td>

      {/* Chek / Muddat */}
      <td className="py-3.5 px-4 align-top">
        <div className="space-y-1.5">
          <div className="text-[12px] font-semibold text-[#334155] whitespace-nowrap">
            {remainingLabel(sub)}
            {endDateLabel && (
              <span className="text-[11px] font-normal text-[#64748B] ml-1.5">
                ({endDateLabel} gacha)
              </span>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {canShowReceipt ? (
              <button
                type="button"
                onClick={() => onOpenReceipt(sub)}
                className="inline-flex items-center gap-2 pr-2.5 pl-1 py-1 rounded-lg border border-[#D4E0F0] bg-white hover:border-[#2563EB] hover:bg-[#EFF6FF] text-[11.5px] font-semibold text-[#1D4ED8] whitespace-nowrap cursor-pointer transition-colors"
              >
                <ReceiptThumbnail
                  inlineDataUrl={inlineReceiptImg}
                  receiptFileId={sub.receiptFileId}
                  receiptUrl={sub.receiptUrl}
                  sizeClass="w-8 h-8"
                />
                <span>Chekni ko‘rish</span>
              </button>
            ) : (
              <span className="text-[11.5px] font-medium text-[#94A3B8]">
                Chek yuklanmagan
              </span>
            )}

            <div className="inline-flex items-center gap-1">
              <code className="px-2 py-0.5 rounded-md bg-[#F1F5F9] text-[#0F1E3A] font-mono text-[11.5px] font-bold whitespace-nowrap shrink-0">
                {sub.accessCode || '—'}
              </code>
              {sub.accessCode && (
                <button
                  type="button"
                  onClick={() => onCopyCode(sub.accessCode)}
                  className="p-1 rounded text-[#64748B] hover:text-[#0F62FE] cursor-pointer"
                  title="Kodni nusxalash"
                >
                  {copiedCode === sub.accessCode ? (
                    <Check className="h-3.5 w-3.5 text-[#16A34A]" />
                  ) : (
                    <Copy className="h-3.5 w-3.5" />
                  )}
                </button>
              )}
              <button
                type="button"
                onClick={() =>
                  onAction(
                    `/api/admin/subscribers/${sub.telegramId}/code`,
                    {},
                    'Yangi kirish kodi yaratildi.',
                  )
                }
                className="p-1 rounded text-[#64748B] hover:text-[#0F62FE] cursor-pointer"
                title="Yangi kod yaratish"
              >
                <KeyRound className="h-3.5 w-3.5" />
              </button>
            </div>
          </div>

          {sub.deviceLabel && (
            <div className="text-[11px] text-[#64748B] inline-flex items-center gap-1">
              <Smartphone className="h-3 w-3 shrink-0" />
              <span>{sub.deviceLabel}</span>
            </div>
          )}
        </div>
      </td>

      {/* Amallar */}
      <td className="py-3.5 px-4 text-right align-top">
        <div className="inline-flex flex-wrap justify-end gap-1.5">
          {(sub.status === 'pending' || sub.status === 'expired') && (
            <button
              type="button"
              disabled={busy}
              onClick={() => onActivate(sub, sub.plan)}
              className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-[#16A34A] hover:bg-[#15803D] text-white text-[11.5px] font-bold whitespace-nowrap cursor-pointer disabled:opacity-60"
            >
              <CheckCircle2 className="h-3.5 w-3.5 shrink-0" />
              <span>{planActivateLabel(sub.plan)}</span>
            </button>
          )}
          {sub.status === 'active' && (
            <button
              type="button"
              disabled={busy}
              onClick={() =>
                onAction(
                  `/api/admin/subscribers/${sub.telegramId}/extend`,
                  { days: PLAN_DAYS_MAP[sub.plan] ?? 30 },
                  `${sub.fullName} obunasi +${PLAN_DAYS_MAP[sub.plan] ?? 30} kunga uzaytirildi.`,
                )
              }
              className="px-2.5 py-1.5 rounded-lg bg-[#E6F7EE] hover:bg-[#D1FAE5] text-[#15803D] text-[11.5px] font-bold whitespace-nowrap cursor-pointer disabled:opacity-60"
            >
              +{PLAN_DAYS_MAP[sub.plan] ?? 30} kun
            </button>
          )}
          {sub.status === 'pending' && (
            <button
              type="button"
              disabled={busy}
              onClick={() =>
                onAction(
                  `/api/admin/subscribers/${sub.telegramId}/reject`,
                  {},
                  'Chek rad etildi.',
                )
              }
              className="px-2.5 py-1.5 rounded-lg border border-[#FECACA] bg-[#FEF2F2] hover:bg-[#FEE2E2] text-[#DC2626] text-[11.5px] font-semibold whitespace-nowrap cursor-pointer disabled:opacity-60"
            >
              Rad etish
            </button>
          )}
          {canSyncFirestore && linkedApproval && onSyncFirestore && (
            <button
              type="button"
              disabled={busy}
              onClick={() => onSyncFirestore(linkedApproval)}
              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-[#BFDBFE] bg-[#EFF6FF] hover:bg-[#DBEAFE] text-[#1D4ED8] text-[11.5px] font-semibold whitespace-nowrap cursor-pointer disabled:opacity-60"
              title="Firestore profiliga qayta yozish"
            >
              <CloudUpload className="h-3.5 w-3.5 shrink-0" />
              <span>Sinxron</span>
            </button>
          )}
          {sub.deviceLabel && (
            <button
              type="button"
              onClick={() =>
                onAction(
                  `/api/admin/subscribers/${sub.telegramId}/disconnect`,
                  {},
                  'Qurilma sessiyasi uzildi.',
                )
              }
              className="px-2.5 py-1.5 rounded-lg border border-[#E2EAF5] hover:bg-[#F1F5F9] text-[#475569] text-[11.5px] font-semibold whitespace-nowrap cursor-pointer"
            >
              Uzish
            </button>
          )}
          <button
            type="button"
            onClick={() =>
              onAction(
                `/api/admin/subscribers/${sub.telegramId}/toggle-block`,
                {},
                'Obunachi holati yangilandi.',
              )
            }
            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-[#FEF2F2] hover:bg-[#FEE2E2] text-[#DC2626] text-[11.5px] font-semibold whitespace-nowrap cursor-pointer"
          >
            <Ban className="h-3 w-3 shrink-0" />
            <span>{sub.status === 'blocked' ? 'Ochish' : 'Bloklash'}</span>
          </button>
        </div>
      </td>
    </tr>
  );
}
