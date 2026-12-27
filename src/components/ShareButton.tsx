import { useState } from 'react';
import { Check, Send, Share2 } from 'lucide-react';

interface ShareButtonProps {
  title?: string;
  text: string;
  label?: string;
  copiedLabel?: string;
  variant?: 'gold' | 'primary' | 'secondary' | 'ghost' | 'telegram';
  mode?: 'auto' | 'telegram' | 'copy';
  shareUrl?: string;
  includeUrl?: boolean;
  compact?: boolean;
  className?: string;
}

function getSafeShareUrl(override?: string): string {
  if (override && /^https?:\/\//i.test(override.trim())) {
    return override.trim();
  }
  if (typeof window !== 'undefined' && /^https?:\/\//i.test(window.location.origin)) {
    return window.location.origin;
  }
  return '';
}

export function ShareButton({
  title = 'PM-Ustoz',
  text,
  label = 'Do‘stlarga ulashish',
  copiedLabel = 'Havola nusxalandi!',
  variant = 'secondary',
  mode = 'auto',
  shareUrl: shareUrlProp,
  includeUrl = true,
  compact = false,
  className = '',
}: ShareButtonProps) {
  const [shared, setShared] = useState(false);

  const resolvedUrl = includeUrl ? getSafeShareUrl(shareUrlProp) : '';
  const sizeCls = compact ? 'h-9 px-3.5 text-xs rounded-xl' : 'h-11 px-5 text-sm rounded-2xl';
  const variantCls =
    variant === 'gold'
      ? 'btn-gold-soft'
      : variant === 'primary'
        ? 'btn-primary-soft'
        : variant === 'telegram'
          ? 'bg-[#0088CC] hover:bg-[#0077B3] text-white shadow-[0_8px_18px_-10px_rgba(0,136,204,0.75)]'
          : variant === 'ghost'
            ? 'text-[#0F2140] hover:text-[#2563EB] hover:bg-[#EFF6FF] rounded-xl'
            : 'btn-secondary-soft';

  const baseCls = `inline-flex items-center justify-center gap-2 font-semibold whitespace-nowrap shrink-0 cursor-pointer transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#2563EB] ${sizeCls} ${variantCls} ${className}`;

  if (mode === 'telegram') {
    const encodedText = encodeURIComponent(text);
    const telegramHref = resolvedUrl
      ? `https://t.me/share/url?url=${encodeURIComponent(resolvedUrl)}&text=${encodedText}`
      : `https://t.me/share/url?text=${encodedText}`;

    return (
      <a
        href={telegramHref}
        target="_blank"
        rel="noopener noreferrer"
        className={baseCls}
      >
        <Send className="w-4 h-4 shrink-0" />
        <span>{label}</span>
      </a>
    );
  }

  const handleShare = async () => {
    const fullText = resolvedUrl ? `${text}\n${resolvedUrl}` : text;

    if (mode !== 'copy') {
      try {
        if (typeof navigator !== 'undefined' && typeof navigator.share === 'function') {
          await navigator.share({
            title,
            text,
            url: resolvedUrl || undefined,
          });
          setShared(true);
          window.setTimeout(() => setShared(false), 2200);
          return;
        }
      } catch (err) {
        if (err instanceof Error && err.name === 'AbortError') return;
      }
    }

    try {
      await navigator.clipboard.writeText(fullText);
      setShared(true);
      window.setTimeout(() => setShared(false), 2200);
    } catch {
      // Ignore clipboard permission errors silently
    }
  };

  return (
    <button
      type="button"
      onClick={() => void handleShare()}
      className={baseCls}
    >
      {shared ? (
        <Check className="w-4 h-4 shrink-0 text-[#059669]" />
      ) : (
        <Share2 className="w-4 h-4 shrink-0" />
      )}
      <span>{shared ? copiedLabel : label}</span>
    </button>
  );
}
