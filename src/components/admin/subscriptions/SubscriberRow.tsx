import { Ban, Check, CheckCircle2, Copy, Image as ImageIcon, KeyRound, Smartphone } from 'lucide-react';
import type { SubPlan, TelegramSubscriberItem } from '../types';
import { isValidSafeDataUrl } from '../../../lib/visualSanitizer.ts';
import {
  formatDateTime,
  PLAN_DAYS_MAP,
  PLAN_LABELS,
  planActivateLabel,
  remainingLabel,
} from './subscriptionHelpers.ts';

interface SubscriberRowProps {
  sub: TelegramSubscriberItem;
  busy: boolean;
  copiedCode: string;
  onCopyCode: (code: string) => void;
  onOpenReceipt: (sub: TelegramSubscriberItem) => void;
  onActivate: (sub: TelegramSubscriberItem, plan: SubPlan) => void;
  onAction: (url: string, body: Record<string, unknown>, successMsg: string) => void;
}

export function SubscriberRow({
  sub,
  busy,
  copiedCode,
  onCopyCode,
  onOpenReceipt,
  onActivate,
  onAction,
}: SubscriberRowProps) {
  const hasValidReceiptImg = isValidSafeDataUrl(sub.receiptImageDataUrl, 220_000);
  const canShowReceipt = Boolean(hasValidReceiptImg || sub.receiptNote || sub.receiptFileId);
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
        ? 'Yangi chek'
        : sub.status === 'blocked'
          ? 'Bloklangan'
          : 'Tugagan';

  return (
    <tr
      className={sub.status === 'pending' ? 'bg-[#FFFBEB]/60 hover:bg-[#FEF3C7]/45' : 'hover:bg-[#F9FBFE]'}
    >
      <td className="py-3 px-4 align-top">
        <div className="font-bold text-[#0F1E3A]">{sub.fullName}</div>
        <div className="text-[11.5px] text-[#6C7E98] mt-0.5">
          ID: {sub.telegramId} {sub.username ? `· @${sub.username}` : ''}
        </div>
        {sub.siteUserId && (
          <div className="text-[10.5px] font-mono text-[#1D4ED8] mt-0.5 break-all">
            Sayt UID: {sub.siteUserId}
          </div>
        )}
        {sub.contact && (
          <div className="text-[11px] text-[#334155] mt-0.5">Aloqa: {sub.contact}</div>
        )}
        <div className="flex items-center gap-1.5 mt-1">
          <span className="inline-flex px-2 py-0.5 rounded-md bg-[#EFF6FF] text-[#1D4ED8] text-[10.5px] font-semibold">
            {sub.source === 'web' ? 'Saytdan yuborilgan' : 'Telegram bot'}
          </span>
          <span className="text-[10.5px] text-[#94A3B8]">{formatDateTime(sub.updatedAt)}</span>
        </div>
      </td>
      <td className="py-3 px-4 align-top">
        <span className={`inline-flex px-2.5 py-0.5 rounded-lg border text-[11px] font-semibold ${statusCls}`}>
          {statusLabel}
        </span>
        <div className="text-[12px] font-bold text-[#0F1E3A] mt-1.5">
          {PLAN_LABELS[sub.plan] || sub.plan}
        </div>
      </td>
      <td className="py-3 px-4 align-top">
        {canShowReceipt ? (
          <button
            type="button"
            onClick={() => onOpenReceipt(sub)}
            className="inline-flex items-center gap-2 p-1.5 pr-2.5 rounded-xl border border-[#D4E0F0] bg-white hover:border-[#2563EB] cursor-pointer text-left"
          >
            {hasValidReceiptImg ? (
              <img
                src={sub.receiptImageDataUrl}
                alt="To‘lov cheki"
                className="w-10 h-10 rounded-lg object-cover border border-[#E2EAF5] bg-[#F8FAFD] shrink-0"
              />
            ) : (
              <span className="w-10 h-10 rounded-lg bg-[#EFF6FF] text-[#2563EB] flex items-center justify-center shrink-0">
                <ImageIcon className="w-4 h-4" />
              </span>
            )}
            <div>
              <div className="text-[11.5px] font-bold text-[#0F1E3A]">Chekni ko‘rish</div>
              <div className="text-[10.5px] text-[#64748B] max-w-[120px] truncate">
                {hasValidReceiptImg ? 'Skrinshot mavjud' : sub.receiptNote || 'Izoh bor'}
              </div>
            </div>
          </button>
        ) : (
          <span className="text-[11.5px] text-[#94A3B8]">Chek yuklanmagan</span>
        )}
      </td>
      <td className="py-3 px-4 align-top">
        <div className="text-[12px] font-semibold text-[#334155] mb-1">
          {remainingLabel(sub)}
        </div>
        <div className="flex items-center gap-1.5">
          <code className="px-2 py-0.5 rounded bg-[#F1F5F9] text-[#0F1E3A] font-mono text-[12px] font-bold">
            {sub.accessCode || '—'}
          </code>
          {sub.accessCode && (
            <button
              type="button"
              onClick={() => onCopyCode(sub.accessCode)}
              className="p-1 rounded text-[#5B6B82] hover:text-[#0F62FE] cursor-pointer"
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
            className="p-1 rounded text-[#5B6B82] hover:text-[#0F62FE] cursor-pointer"
            title="Yangi kod yaratish"
          >
            <KeyRound className="h-3.5 w-3.5" />
          </button>
        </div>
        {sub.deviceLabel && (
          <div className="text-[11px] text-[#6C7E98] inline-flex items-center gap-1 mt-1">
            <Smartphone className="h-3 w-3" /> {sub.deviceLabel}
          </div>
        )}
      </td>
      <td className="py-3 px-4 text-right align-top">
        <div className="inline-flex flex-wrap justify-end gap-1.5">
          {(sub.status === 'pending' || sub.status === 'expired') && (
            <button
              type="button"
              disabled={busy}
              onClick={() => onActivate(sub, sub.plan)}
              className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-[#16A34A] hover:bg-[#15803D] text-white text-[11.5px] font-bold cursor-pointer disabled:opacity-60"
            >
              <CheckCircle2 className="h-3.5 w-3.5" />
              {planActivateLabel(sub.plan)}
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
              className="px-2.5 py-1 rounded-lg bg-[#E6F7EE] text-[#15803D] text-[11.5px] font-semibold cursor-pointer"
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
              className="px-2.5 py-1 rounded-lg border border-[#FECACA] bg-[#FEF2F2] text-[#DC2626] text-[11.5px] font-semibold cursor-pointer"
            >
              Rad etish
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
              className="px-2.5 py-1 rounded-lg border border-[#E2EAF5] text-[#475569] text-[11.5px] font-semibold cursor-pointer"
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
            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-[#FEF2F2] text-[#DC2626] text-[11.5px] font-semibold cursor-pointer"
          >
            <Ban className="h-3 w-3" />
            {sub.status === 'blocked' ? 'Ochish' : 'Bloklash'}
          </button>
        </div>
      </td>
    </tr>
  );
}
