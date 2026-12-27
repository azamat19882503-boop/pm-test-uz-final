import { Lock } from 'lucide-react';

interface PremiumBadgeProps {
  tone?: 'gold' | 'blue';
  className?: string;
}

export function PremiumBadge({ tone = 'gold', className = '' }: PremiumBadgeProps) {
  const toneClass =
    tone === 'blue'
      ? 'bg-[#EFF6FF] border-[#93C5FD] text-[#1D4ED8]'
      : 'bg-[#FFFBEB] border-[#FCD34D] text-[#92400E]';

  return (
    <span
      className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full border text-[10px] font-bold whitespace-nowrap shrink-0 ${toneClass} ${className}`}
    >
      <Lock className="w-2.5 h-2.5 shrink-0" aria-hidden="true" />
      <span>Premium</span>
    </span>
  );
}
