import type { SubPlan, TelegramSubscriberItem } from '../types';

export const PLAN_LABELS: Record<SubPlan, string> = {
  '1d': '1 kunlik — 5 000 so‘m',
  '30d': '1 oylik obuna (30 kun) — 49 000 so‘m',
  '90d': '3 oylik obuna (20% chegirma) (90 kun) — 119 000 so‘m',
  '180d': 'Imtihongacha to‘liq paket (6 oy) (180 kun) — 199 000 so‘m',
  '365d': 'Yillik (365 kun) — 299 000 so‘m',
  unlimited: 'Cheksiz (maxsus)',
};

export const SHORT_PLAN_LABELS: Record<SubPlan, string> = {
  '1d': '1 kun — 5 000 so‘m',
  '30d': '1 oy — 49 000 so‘m',
  '90d': '3 oy — 119 000 so‘m',
  '180d': '6 oy — 199 000 so‘m',
  '365d': '1 yil — 299 000 so‘m',
  unlimited: 'Cheksiz',
};

export function shortPlanLabel(plan: SubPlan): string {
  return SHORT_PLAN_LABELS[plan] || PLAN_LABELS[plan] || plan;
}

export const PLAN_DAYS_MAP: Record<SubPlan, number | null> = {
  '1d': 1,
  '30d': 30,
  '90d': 90,
  '180d': 180,
  '365d': 365,
  unlimited: null,
};

export function planActivateLabel(plan: SubPlan): string {
  const days = PLAN_DAYS_MAP[plan];
  return days === null ? 'Faollashtirish' : `Tasdiqlash (${days} kun)`;
}

export function remainingLabel(sub: TelegramSubscriberItem): string {
  if (sub.status === 'pending') return 'Chek tekshirilmoqda';
  if (sub.status === 'blocked') return 'Bloklangan';
  if (!sub.expiresAt) return 'Cheksiz';
  const diff = sub.expiresAt - Date.now();
  if (diff <= 0) return 'Muddati tugagan';
  const days = Math.floor(diff / (24 * 60 * 60 * 1000));
  const hours = Math.floor((diff % (24 * 60 * 60 * 1000)) / (60 * 60 * 1000));
  return days > 0 ? `${days} kun ${hours} soat qoldi` : `${hours} soat qoldi`;
}

export function formatDateTime(ts: number): string {
  try {
    return new Date(ts).toLocaleString('uz-UZ', {
      day: '2-digit',
      month: '2-digit',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    });
  } catch {
    return '';
  }
}

export function isLikelyFirestoreUid(id: string | undefined | null): boolean {
  const cleaned = (id || '').trim();
  if (!cleaned) return false;
  if (cleaned.startsWith('tg_')) return false;
  if (/^\d{5,20}$/.test(cleaned)) return false;
  return /^[A-Za-z0-9_-]{6,128}$/.test(cleaned);
}
