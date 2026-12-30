import { useEffect, useState } from 'react';
import { CheckCircle2, FileText, Loader2, X } from 'lucide-react';
import type { SubPlan, TelegramSubscriberItem } from '../types';
import { adminFetch } from '../../../lib/adminApi.ts';
import { isValidSafeDataUrl } from '../../../lib/visualSanitizer.ts';
import { formatDateTime, PLAN_LABELS, planActivateLabel } from './subscriptionHelpers.ts';

interface SubscriptionReceiptModalProps {
  subscriber: TelegramSubscriberItem;
  busy: boolean;
  onClose: () => void;
  onReject: (sub: TelegramSubscriberItem) => Promise<void>;
  onActivate: (sub: TelegramSubscriberItem, plan: SubPlan) => Promise<void>;
}

export function SubscriptionReceiptModal({
  subscriber,
  busy,
  onClose,
  onReject,
  onActivate,
}: SubscriptionReceiptModalProps) {
  const [modalPlan, setModalPlan] = useState<SubPlan>(subscriber.plan);
  const [tgFileUrl, setTgFileUrl] = useState('');
  const [tgFileMime, setTgFileMime] = useState('');
  const [tgFileLoading, setTgFileLoading] = useState(false);
  const [tgFileError, setTgFileError] = useState('');

  const hasInlineImg = isValidSafeDataUrl(subscriber.receiptImageDataUrl, 220_000);

  const resolvedProxyUrl = (() => {
    if (subscriber.receiptFileId && /^[A-Za-z0-9_-]{10,200}$/.test(subscriber.receiptFileId)) {
      return `/api/telegram/file?file_id=${encodeURIComponent(subscriber.receiptFileId)}`;
    }
    const rawUrl = (subscriber.receiptUrl || '').trim();
    if (
      rawUrl.startsWith('/api/telegram/file?') ||
      rawUrl.startsWith('/api/admin/telegram/receipt-file/')
    ) {
      return rawUrl;
    }
    return '';
  })();

  useEffect(() => {
    setModalPlan(subscriber.plan);
  }, [subscriber]);

  useEffect(() => {
    if (hasInlineImg || !resolvedProxyUrl) {
      setTgFileUrl('');
      setTgFileMime('');
      setTgFileError('');
      setTgFileLoading(false);
      return;
    }

    let cancelled = false;
    let objectUrl = '';
    setTgFileLoading(true);
    setTgFileError('');
    setTgFileUrl('');
    setTgFileMime('');

    adminFetch(resolvedProxyUrl)
      .then(async (res) => {
        if (!res.ok) {
          const data = (await res.json().catch(() => ({}))) as { error?: string };
          throw new Error(data.error || `Telegramdan chek rasmini yuklab bo‘lmadi (HTTP ${res.status}).`);
        }
        const blob = await res.blob();
        if (cancelled) return;
        objectUrl = URL.createObjectURL(blob);
        setTgFileMime(blob.type || res.headers.get('content-type') || '');
        setTgFileUrl(objectUrl);
      })
      .catch((err: unknown) => {
        if (cancelled) return;
        setTgFileError(
          err instanceof Error ? err.message : 'Telegramdan chek rasmini yuklab bo‘lmadi.',
        );
      })
      .finally(() => {
        if (!cancelled) setTgFileLoading(false);
      });

    return () => {
      cancelled = true;
      if (objectUrl) URL.revokeObjectURL(objectUrl);
    };
  }, [hasInlineImg, resolvedProxyUrl]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [onClose]);

  return (
    <div
      className="fixed inset-0 z-50 bg-[#0F1E3A]/55 backdrop-blur-xs flex items-center justify-center p-4"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
    >
      <div
        className="w-full max-w-lg max-h-[90vh] overflow-y-auto rounded-2xl bg-white border border-[#DCE6F5] p-5 sm:p-6 shadow-xl space-y-4"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between gap-3">
          <div>
            <h4 className="text-[16px] font-bold text-[#0F1E3A]">Obuna cheki va tasdiqlash</h4>
            <p className="text-[12px] text-[#64748B]">
              {subscriber.source === 'web' ? 'Sayt orqali yuklangan' : 'Telegram bot orqali kelgan'} · {formatDateTime(subscriber.updatedAt)}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Yopish"
            className="h-8 w-8 rounded-lg border border-[#D4E0F0] flex items-center justify-center cursor-pointer"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {hasInlineImg ? (
          <div className="rounded-xl border border-[#DCE6F5] bg-[#F8FAFD] p-2 flex items-center justify-center">
            <img
              src={subscriber.receiptImageDataUrl}
              alt="Yuklangan to‘lov cheki skrinshoti"
              className="max-h-[340px] w-auto max-w-full rounded-lg object-contain bg-white"
            />
          </div>
        ) : tgFileLoading ? (
          <div className="rounded-xl border border-[#DCE6F5] bg-[#F8FAFD] p-6 flex items-center justify-center gap-2 text-[12.5px] text-[#475569]">
            <Loader2 className="h-4 w-4 animate-spin text-[#2563EB]" />
            <span>Chek Telegramdan yuklanmoqda...</span>
          </div>
        ) : tgFileUrl ? (
          tgFileMime.includes('pdf') ? (
            <div className="rounded-xl border border-[#DCE6F5] bg-[#F8FAFD] p-4 flex items-center justify-between gap-3">
              <div className="flex items-center gap-2.5 text-[13px] font-semibold text-[#0F1E3A]">
                <FileText className="h-5 w-5 text-[#2563EB] shrink-0" />
                <span>PDF to‘lov cheki</span>
              </div>
              <a
                href={tgFileUrl}
                download={`chek-${subscriber.telegramId}.pdf`}
                className="px-3 py-1.5 rounded-lg bg-[#2563EB] text-white text-[12px] font-semibold hover:bg-[#1D4ED8]"
              >
                Yuklab olish
              </a>
            </div>
          ) : (
            <div className="rounded-xl border border-[#DCE6F5] bg-[#F8FAFD] p-2 flex items-center justify-center">
              <img
                src={tgFileUrl}
                alt="Telegram orqali yuborilgan to‘lov cheki"
                className="max-h-[340px] w-auto max-w-full rounded-lg object-contain bg-white"
              />
            </div>
          )
        ) : (
          <div className="rounded-xl border border-dashed border-[#CBD5E1] bg-[#F8FAFD] p-4 text-center text-[12.5px] text-[#64748B]">
            {tgFileError || 'Skrinshot rasmi saytga yuklanmagan.'}
            {subscriber.receiptFileId && (
              <div className="mt-1.5 text-[11px] font-mono break-all text-[#475569]">
                Telegram File ID: {subscriber.receiptFileId}
              </div>
            )}
          </div>
        )}

        <div className="rounded-xl bg-[#F6F9FD] border border-[#E2EAF5] p-3.5 space-y-1.5 text-[13px] text-[#334155]">
          <div><strong>Foydalanuvchi:</strong> {subscriber.fullName}</div>
          <div><strong>ID:</strong> {subscriber.telegramId} {subscriber.username ? `· @${subscriber.username}` : ''}</div>
          {subscriber.siteUserId && (
            <div className="break-all">
              <strong>Sayt akkaunti (UID):</strong>{' '}
              <span className="font-mono text-[12px] text-[#1D4ED8]">{subscriber.siteUserId}</span>
            </div>
          )}
          {subscriber.contact && <div><strong>Aloqa:</strong> {subscriber.contact}</div>}
          <div><strong>So‘ralgan tarif:</strong> {PLAN_LABELS[subscriber.plan]}</div>
          {subscriber.receiptNote && <div><strong>Izoh:</strong> {subscriber.receiptNote}</div>}
        </div>

        <label className="block text-[12px] font-semibold text-[#475569]">
          Faollashtiriladigan muddat (avtomatik belgilanadi):
          <select
            value={modalPlan}
            onChange={(e) => setModalPlan(e.target.value as SubPlan)}
            className="mt-1 w-full h-10 px-3 rounded-xl border border-[#CBD5E1] bg-white text-[13px] font-semibold text-[#0F1E3A]"
          >
            {(['30d', '90d', '180d', '365d', '1d', 'unlimited'] as SubPlan[]).map((k) => (
              <option key={k} value={k}>
                {PLAN_LABELS[k]}
              </option>
            ))}
          </select>
        </label>

        <div className="flex flex-wrap justify-end gap-2 pt-1">
          <button
            type="button"
            disabled={busy}
            onClick={() => void onReject(subscriber)}
            className="px-4 py-2 rounded-xl border border-[#FECACA] bg-[#FEF2F2] text-[#DC2626] text-[12.5px] font-semibold cursor-pointer disabled:opacity-60"
          >
            Rad etish
          </button>
          <button
            type="button"
            disabled={busy}
            onClick={() => void onActivate(subscriber, modalPlan)}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#16A34A] hover:bg-[#15803D] text-white text-[12.5px] font-bold cursor-pointer disabled:opacity-60"
          >
            <CheckCircle2 className="h-4 w-4" />
            {planActivateLabel(modalPlan)}
          </button>
        </div>
      </div>
    </div>
  );
}
