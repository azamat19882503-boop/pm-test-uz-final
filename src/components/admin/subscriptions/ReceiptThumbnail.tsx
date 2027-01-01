import { useEffect, useState } from 'react';
import { FileText, Image as ImageIcon, Loader2 } from 'lucide-react';
import { adminFetch } from '../../../lib/adminApi.ts';
import { isValidSafeDataUrl } from '../../../lib/visualSanitizer.ts';

interface ReceiptThumbnailProps {
  inlineDataUrl?: string;
  receiptFileId?: string;
  receiptUrl?: string;
  alt?: string;
  sizeClass?: string;
}

export function resolveSafeReceiptProxyUrl(receiptFileId?: string, receiptUrl?: string): string {
  if (receiptFileId && /^[A-Za-z0-9_-]{10,200}$/.test(receiptFileId.trim())) {
    return `/api/telegram/file?file_id=${encodeURIComponent(receiptFileId.trim())}`;
  }
  const rawUrl = (receiptUrl || '').trim();
  if (
    rawUrl.startsWith('/api/telegram/file?') ||
    rawUrl.startsWith('/api/admin/telegram/receipt-file/')
  ) {
    return rawUrl;
  }
  return '';
}

export function ReceiptThumbnail({
  inlineDataUrl,
  receiptFileId,
  receiptUrl,
  alt = 'To‘lov cheki',
  sizeClass = 'w-11 h-11',
}: ReceiptThumbnailProps) {
  const hasInlineImg = isValidSafeDataUrl(inlineDataUrl, 220_000);
  const proxyUrl = hasInlineImg ? '' : resolveSafeReceiptProxyUrl(receiptFileId, receiptUrl);

  const [blobUrl, setBlobUrl] = useState('');
  const [mime, setMime] = useState('');
  const [loading, setLoading] = useState(false);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    if (hasInlineImg || !proxyUrl) {
      setBlobUrl('');
      setMime('');
      setLoading(false);
      setFailed(false);
      return;
    }

    let cancelled = false;
    let objectUrl = '';
    setLoading(true);
    setFailed(false);

    adminFetch(proxyUrl)
      .then(async (res) => {
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        const blob = await res.blob();
        if (cancelled) return;
        objectUrl = URL.createObjectURL(blob);
        setMime(blob.type || res.headers.get('content-type') || '');
        setBlobUrl(objectUrl);
      })
      .catch(() => {
        if (!cancelled) setFailed(true);
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });

    return () => {
      cancelled = true;
      if (objectUrl) URL.revokeObjectURL(objectUrl);
    };
  }, [hasInlineImg, proxyUrl]);

  if (hasInlineImg) {
    return (
      <img
        src={inlineDataUrl}
        alt={alt}
        className={`${sizeClass} rounded-lg object-cover border border-[#DCE6F5] bg-white shrink-0`}
      />
    );
  }

  if (loading) {
    return (
      <span
        className={`${sizeClass} rounded-lg border border-[#DCE6F5] bg-[#F8FAFD] flex items-center justify-center shrink-0`}
      >
        <Loader2 className="w-3.5 h-3.5 text-[#2563EB] animate-spin" />
      </span>
    );
  }

  if (blobUrl) {
    if (mime.includes('pdf')) {
      return (
        <span
          className={`${sizeClass} rounded-lg border border-[#BFDBFE] bg-[#EFF6FF] text-[#1D4ED8] flex items-center justify-center shrink-0`}
        >
          <FileText className="w-4 h-4" />
        </span>
      );
    }
    return (
      <img
        src={blobUrl}
        alt={alt}
        className={`${sizeClass} rounded-lg object-cover border border-[#DCE6F5] bg-white shrink-0`}
      />
    );
  }

  if (proxyUrl && !failed) {
    return (
      <span
        className={`${sizeClass} rounded-lg border border-[#DCE6F5] bg-[#F8FAFD] text-[#64748B] flex items-center justify-center shrink-0`}
      >
        <ImageIcon className="w-4 h-4" />
      </span>
    );
  }

  return (
    <span
      className={`${sizeClass} rounded-lg border border-[#E2EAF5] bg-[#F8FAFD] text-[#94A3B8] flex items-center justify-center shrink-0`}
    >
      <ImageIcon className="w-4 h-4" />
    </span>
  );
}
