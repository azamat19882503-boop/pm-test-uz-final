import { useEffect, useMemo, useRef, useState, type ChangeEvent } from 'react';
import {
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Copy,
  CreditCard,
  Crown,
  ExternalLink,
  ImagePlus,
  Loader2,
  Send,
  ShieldCheck,
  Tag,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import type { UserProfile } from '../types.ts';
import type { PremiumFeatureInfo } from '../lib/accessControl.ts';
import { isValidSafeDataUrl } from '../lib/visualSanitizer.ts';
import { PLATFORM_CONFIG, normalizeSubBotHandle } from '../lib/platformConfig.ts';
import { fetchWithTimeout, isFetchTimeoutError, readJsonSafe } from '../lib/http.ts';
import { auth } from '../lib/firebase/core.ts';

export type PaidSubscriptionPlan = '30d' | '90d' | '180d';

export interface SubscriptionPlanSpec {
  id: PaidSubscriptionPlan;
  label: string;
  shortLabel: string;
  days: number;
  priceUzs: number;
  monthlyEquivalent: string;
  badge?: string;
  subtitle: string;
  benefits: string[];
  highlighted?: boolean;
}

export const SUBSCRIPTION_PLANS: SubscriptionPlanSpec[] = [
  {
    id: '30d',
    label: '1 oylik obuna',
    shortLabel: '30 kun',
    days: 30,
    priceUzs: 49000,
    monthlyEquivalent: 'Oyiga 49 000 so‘m',
    subtitle: 'Platformani to‘liq sinab ko‘rish uchun qulay',
    benefits: [
      'Barcha fanlardan to‘liq savollar bazasi',
      'Shaxsiy Repetitor va batafsil tushuntirishlar',
      'Kunlik va haftalik natija tahlili',
      'Xatolar ustida aqlli takrorlash navbati',
    ],
  },
  {
    id: '90d',
    label: '3 oylik obuna (20% chegirma)',
    shortLabel: '90 kun',
    days: 90,
    priceUzs: 119000,
    monthlyEquivalent: 'Oyiga ~39 700 so‘m · 20% chegirma',
    badge: '20% chegirma',
    subtitle: 'Imtihon oldi barqaror tayyorgarlik rejasi',
    highlighted: true,
    benefits: [
      '1 oylik obunadagi barcha imkoniyatlar',
      '1- va 2-bosqich to‘liq sinov imtihonlari',
      'Yakshanba kungi respublika olimpiadalari',
      'Ota-onalar uchun PDF chop etish kutubxonasi',
    ],
  },
  {
    id: '180d',
    label: 'Imtihongacha to‘liq paket (6 oy)',
    shortLabel: '180 kun',
    days: 180,
    priceUzs: 199000,
    monthlyEquivalent: 'Oyiga ~33 200 so‘m · 32% tejamkor',
    badge: 'Eng foydali',
    subtitle: 'Prezident maktabi imtihonigacha xotirjam to‘liq reja',
    benefits: [
      '3 oylik obunadagi barcha imkoniyatlar',
      '6 oy davomida yangilanib boruvchi savollar',
      '3- va 4-sinf uchun moslashuvchan qiyinlik',
      'Ustoz tomonidan ustuvor ko‘mak va sertifikatlar',
    ],
  },
];

export function formatUzs(amount: number): string {
  return `${Math.round(amount).toString().replace(/\B(?=(\d{3})+(?!\d))/g, ' ')} so‘m`;
}

interface PublicSubConfig {
  subBotUsername: string;
  botUsername: string;
  channelUsername: string;
  cardNumber: string;
  cardHolder: string;
  systemClosed: boolean;
  autoCloseDate: string;
  discountAvailable: boolean;
  plans: Array<{ id: string; days: number | null; priceUzs: number }>;
}

const DEFAULT_SUB_CONFIG: PublicSubConfig = {
  subBotUsername: PLATFORM_CONFIG.subBotUsername,
  botUsername: PLATFORM_CONFIG.botUsername,
  channelUsername: PLATFORM_CONFIG.channelUsername,
  cardNumber: '',
  cardHolder: '',
  systemClosed: false,
  autoCloseDate: '',
  discountAvailable: false,
  plans: [],
};

interface AppliedPromo {
  code: string;
  percent: number;
  originalAmountUzs: number;
  discountUzs: number;
  finalAmountUzs: number;
}

const MAX_RAW_FILE_BYTES = 8 * 1024 * 1024;
const MAX_RECEIPT_BYTES = 150 * 1024;
const MAX_RECEIPT_DATA_URL_LEN = 206_000;
const ALLOWED_MIME_TYPES = new Set(['image/jpeg', 'image/png', 'image/webp']);

function getDataUrlByteSize(dataUrl: string): number {
  const commaIdx = dataUrl.indexOf(',');
  if (commaIdx === -1) return dataUrl.length;
  const base64 = dataUrl.slice(commaIdx + 1);
  const padding = base64.endsWith('==') ? 2 : base64.endsWith('=') ? 1 : 0;
  return Math.max(0, Math.floor((base64.length * 3) / 4) - padding);
}

async function compressReceiptScreenshot(file: File): Promise<{ dataUrl: string; sizeKb: number }> {
  if (!ALLOWED_MIME_TYPES.has(file.type)) {
    throw new Error('Faqat JPG, PNG yoki WebP formatidagi rasm yuklash mumkin.');
  }
  if (file.size > MAX_RAW_FILE_BYTES) {
    throw new Error('Rasm hajmi 8 MB dan oshmasligi kerak.');
  }

  const objectUrl = URL.createObjectURL(file);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error('Rasmni o‘qib bo‘lmadi. Boshqa fayl tanlang.'));
      el.src = objectUrl;
    });

    const maxWidth = 800;
    const naturalW = img.naturalWidth || 640;
    const naturalH = img.naturalHeight || 640;
    const baseScale = naturalW > maxWidth ? maxWidth / naturalW : 1;
    let width = Math.max(120, Math.round(naturalW * baseScale));
    let height = Math.max(120, Math.round(naturalH * baseScale));

    const qualities = [0.7, 0.62, 0.54, 0.46, 0.38];
    for (let attempt = 0; attempt < 6; attempt++) {
      const canvas = document.createElement('canvas');
      canvas.width = width;
      canvas.height = height;
      const ctx = canvas.getContext('2d');
      if (!ctx) throw new Error('Rasmni siqishda xatolik yuz berdi.');

      ctx.fillStyle = '#FFFFFF';
      ctx.fillRect(0, 0, width, height);
      ctx.drawImage(img, 0, 0, width, height);

      for (const quality of attempt === 0 ? [0.7, 0.6, 0.5] : qualities) {
        const candidate = canvas.toDataURL('image/jpeg', quality);
        const bytes = getDataUrlByteSize(candidate);
        if (
          candidate.startsWith('data:image/jpeg;base64,') &&
          bytes <= MAX_RECEIPT_BYTES &&
          candidate.length <= MAX_RECEIPT_DATA_URL_LEN &&
          isValidSafeDataUrl(candidate, MAX_RECEIPT_DATA_URL_LEN)
        ) {
          return { dataUrl: candidate, sizeKb: Math.max(1, Math.round(bytes / 1024)) };
        }
      }

      width = Math.max(240, Math.round(width * 0.8));
      height = Math.max(240, Math.round(height * 0.8));
    }

    throw new Error('Rasm hajmini 150 KB gacha kichraytirib bo‘lmadi. Aniqroq kesilgan skrinshot yuklang.');
  } finally {
    URL.revokeObjectURL(objectUrl);
  }
}

interface SubscriptionModalProps {
  open: boolean;
  initialPlan?: PaidSubscriptionPlan;
  userProfile: UserProfile | null;
  telegramCode: string;
  totalQuestions: number;
  featureInfo?: PremiumFeatureInfo | null;
  onClose: () => void;
}

export function SubscriptionModal({
  open,
  initialPlan = '90d',
  userProfile,
  telegramCode,
  totalQuestions,
  featureInfo = null,
  onClose,
}: SubscriptionModalProps) {
  const [selectedPlan, setSelectedPlan] = useState<PaidSubscriptionPlan>(initialPlan);
  const [config, setConfig] = useState<PublicSubConfig>(DEFAULT_SUB_CONFIG);
  const [fullName, setFullName] = useState(userProfile?.displayName || '');
  const [contact, setContact] = useState('');
  const [note, setNote] = useState('');
  const [receiptDataUrl, setReceiptDataUrl] = useState('');
  const [receiptFileName, setReceiptFileName] = useState('');
  const [receiptSizeKb, setReceiptSizeKb] = useState<number>(0);
  const [compressing, setCompressing] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  const [submittedRef, setSubmittedRef] = useState<{
    referenceId: string;
    planLabel: string;
    days: number;
    amountUzs: number;
    linkedAccount: boolean;
  } | null>(null);
  const [copiedKey, setCopiedKey] = useState<'card' | 'code' | 'msg' | ''>('');
  const [promoInput, setPromoInput] = useState('');
  const [promoBusy, setPromoBusy] = useState(false);
  const [promoError, setPromoError] = useState('');
  const [appliedPromo, setAppliedPromo] = useState<AppliedPromo | null>(null);
  const [manualOpen, setManualOpen] = useState(false);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (!open) return;
    setSelectedPlan(initialPlan);
    setErrorMsg('');
    setSubmittedRef(null);
    setPromoError('');
    setManualOpen(false);
    setFullName((prev) => prev || userProfile?.displayName || '');

    let cancelled = false;
    fetchWithTimeout('/api/subscriptions/config', {}, 12_000)
      .then((res) => (res.ok ? readJsonSafe<Record<string, unknown>>(res) : null))
      .then((data) => {
        if (cancelled || !data || typeof data !== 'object') return;
        setConfig({
          subBotUsername: typeof data.subBotUsername === 'string' ? data.subBotUsername : DEFAULT_SUB_CONFIG.subBotUsername,
          botUsername: typeof data.botUsername === 'string' ? data.botUsername : DEFAULT_SUB_CONFIG.botUsername,
          channelUsername: typeof data.channelUsername === 'string' ? data.channelUsername : DEFAULT_SUB_CONFIG.channelUsername,
          cardNumber: typeof data.cardNumber === 'string' ? data.cardNumber : '',
          cardHolder: typeof data.cardHolder === 'string' ? data.cardHolder : '',
          systemClosed: Boolean(data.systemClosed),
          autoCloseDate: typeof data.autoCloseDate === 'string' ? data.autoCloseDate : '',
          discountAvailable: Boolean(data.discountAvailable),
          plans: Array.isArray(data.plans) ? data.plans : [],
        });
      })
      .catch(() => undefined);

    return () => {
      cancelled = true;
    };
  }, [open, initialPlan, userProfile?.displayName]);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, onClose]);

  const plans = useMemo(() => {
    return SUBSCRIPTION_PLANS.map((spec) => {
      const remote = config.plans.find((p) => p.id === spec.id);
      if (remote && typeof remote.priceUzs === 'number' && remote.priceUzs > 0) {
        return { ...spec, priceUzs: remote.priceUzs };
      }
      return spec;
    });
  }, [config.plans]);

  const activePlan = useMemo(
    () => plans.find((p) => p.id === selectedPlan) || plans[1],
    [plans, selectedPlan],
  );

  const effectiveDiscountUzs = useMemo(() => {
    if (!appliedPromo) return 0;
    return Math.round((activePlan.priceUzs * appliedPromo.percent) / 100);
  }, [activePlan.priceUzs, appliedPromo]);

  const finalPriceUzs = Math.max(0, activePlan.priceUzs - effectiveDiscountUzs);

  const botHandle = normalizeSubBotHandle(config.subBotUsername);
  const telegramDisplay = `@${botHandle}`;
  const effectiveUserId = (userProfile?.uid || telegramCode || 'guest').replace(/[^A-Za-z0-9_-]/g, '');
  const buildTelegramSubUrl = (planId: PaidSubscriptionPlan) =>
    `https://t.me/${botHandle}?start=sub_${encodeURIComponent(effectiveUserId)}_${planId}`;
  const telegramPayUrl = buildTelegramSubUrl(activePlan.id);

  const paymentMessage = useMemo(() => {
    const lines = [
      'Assalomu alaykum! PM-Ustoz PRO obunasini faollashtirmoqchiman.',
      `O‘quvchi: ${fullName.trim() || userProfile?.displayName || 'Farzandim'}`,
      `Profil ID: ${telegramCode}`,
      `Tanlangan tarif: ${activePlan.label} (${activePlan.shortLabel}) — ${formatUzs(finalPriceUzs)}`,
    ];
    if (appliedPromo) {
      lines.push(`Promo kod: ${appliedPromo.code} (-${appliedPromo.percent}%, asosiy narx: ${formatUzs(activePlan.priceUzs)})`);
    }
    if (contact.trim()) lines.push(`Aloqa: ${contact.trim()}`);
    if (note.trim()) lines.push(`Izoh: ${note.trim()}`);
    return lines.join('\n');
  }, [activePlan, appliedPromo, contact, finalPriceUzs, fullName, note, telegramCode, userProfile?.displayName]);

  const handleApplyPromo = async () => {
    const code = promoInput.trim().toUpperCase();
    setPromoError('');
    if (!code) {
      setPromoError('Iltimos, promo kodni kiriting.');
      return;
    }
    setPromoBusy(true);
    try {
      const res = await fetchWithTimeout(
        '/api/subscriptions/validate-promo',
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ code, plan: activePlan.id }),
        },
        10_000,
      );
      const data = await readJsonSafe<Partial<AppliedPromo> & { valid?: boolean; error?: string }>(res);
      if (!res.ok || !data?.valid || !data.code || !data.percent) {
        setAppliedPromo(null);
        setPromoError(data?.error || 'Promo kod noto‘g‘ri yoki faol emas.');
        return;
      }
      setAppliedPromo({
        code: String(data.code),
        percent: Number(data.percent),
        originalAmountUzs: Number(data.originalAmountUzs || activePlan.priceUzs),
        discountUzs: Number(data.discountUzs || 0),
        finalAmountUzs: Number(data.finalAmountUzs || activePlan.priceUzs),
      });
      setPromoInput(String(data.code));
    } catch {
      setPromoError('Promo kodni tekshirishda xatolik yuz berdi.');
    } finally {
      setPromoBusy(false);
    }
  };

  if (!open) return null;

  const copyValue = async (text: string, key: 'card' | 'code' | 'msg') => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedKey(key);
      window.setTimeout(() => setCopiedKey(''), 2000);
    } catch {
      // ignore clipboard errors
    }
  };

  const handleFileChange = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setErrorMsg('');
    setCompressing(true);
    try {
      const { dataUrl, sizeKb } = await compressReceiptScreenshot(file);
      setReceiptDataUrl(dataUrl);
      setReceiptFileName(file.name);
      setReceiptSizeKb(sizeKb);
    } catch (err) {
      setReceiptDataUrl('');
      setReceiptFileName('');
      setReceiptSizeKb(0);
      setErrorMsg(err instanceof Error ? err.message : 'Chek rasmini yuklashda xatolik yuz berdi.');
    } finally {
      setCompressing(false);
      if (fileInputRef.current) fileInputRef.current.value = '';
    }
  };

  const handleSubmitReceipt = async () => {
    setErrorMsg('');
    const trimmedName = fullName.trim();
    if (trimmedName.length < 2) {
      setErrorMsg('Iltimos, o‘quvchi yoki ota-ona ism-familiyasini kiriting.');
      return;
    }
    if (!receiptDataUrl) {
      setErrorMsg('Iltimos, avval to‘lov cheki rasmini (skrinshotni) yuklang.');
      return;
    }

    const numericId = contact.replace(/[^\d]/g, '');
    const tgUsername = contact.trim().startsWith('@') ? contact.trim().slice(1) : '';
    const sessionTgId =
      userProfile?.uid?.startsWith('tg_') && /^\d{5,20}$/.test(userProfile.uid.slice(3))
        ? userProfile.uid.slice(3)
        : '';
    const resolvedTelegramId =
      /^\d{5,20}$/.test(numericId) && !contact.trim().startsWith('+')
        ? numericId
        : sessionTgId;

    setSubmitting(true);
    try {
      const headers: Record<string, string> = { 'Content-Type': 'application/json' };
      if (
        auth?.currentUser &&
        userProfile?.uid &&
        !userProfile.uid.startsWith('tg_') &&
        auth.currentUser.uid === userProfile.uid
      ) {
        try {
          const idToken = await auth.currentUser.getIdToken();
          if (idToken) headers.Authorization = `Bearer ${idToken}`;
        } catch {
          // continue without token if token fetch fails; server handles unauthenticated submissions
        }
      }

      const res = await fetchWithTimeout(
        '/api/subscriptions/submit-receipt',
        {
          method: 'POST',
          headers,
          body: JSON.stringify({
            plan: activePlan.id,
            fullName: trimmedName,
            telegramId: resolvedTelegramId,
            username: tgUsername,
            contact: contact.trim(),
            note: note.trim() || `Profil ID: ${telegramCode}`,
            promoCode: appliedPromo?.code || undefined,
            receiptImage: receiptDataUrl,
            receiptImageDataUrl: receiptDataUrl,
          }),
        },
        20_000,
      );
      const data = await readJsonSafe<{
        error?: string;
        referenceId?: string;
        days?: number;
        amountUzs?: number;
        linkedAccount?: boolean;
      }>(res);
      if (!res.ok) {
        setErrorMsg(data?.error || 'Chekni yuborishda xatolik yuz berdi.');
        return;
      }
      setSubmittedRef({
        referenceId: String(data?.referenceId || telegramCode),
        planLabel: `${activePlan.label} (${activePlan.shortLabel})`,
        days: Number(data?.days || activePlan.days),
        amountUzs: Number(data?.amountUzs || finalPriceUzs),
        linkedAccount: Boolean(data?.linkedAccount),
      });
    } catch (err) {
      setErrorMsg(
        isFetchTimeoutError(err)
          ? err.message
          : 'Server bilan bog‘lanishda xatolik. Iltimos, birozdan keyin qayta urinib ko‘ring.',
      );
    } finally {
      setSubmitting(false);
    }
  };

  const resetForm = () => {
    setReceiptDataUrl('');
    setReceiptFileName('');
    setNote('');
    setErrorMsg('');
    setSubmittedRef(null);
  };

  const featureTitle = featureInfo?.title?.trim() || '';
  const featureBenefit = featureInfo?.benefit?.trim() || '';

  return (
    <div
      className="fixed inset-0 z-50 bg-[#0F2140]/65 backdrop-blur-sm flex items-center justify-center p-3 sm:p-4"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-labelledby="subscription-modal-title"
    >
      <div
        className="bg-white rounded-3xl max-w-xl w-full max-h-[92vh] overflow-y-auto shadow-[0_32px_64px_-20px_rgba(15,33,64,0.48)] border border-[#D6E4F7]"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="surface-championship text-white p-5 sm:p-6 flex items-start justify-between gap-4 rounded-t-3xl">
          <div className="space-y-1">
            <p className="text-xs font-bold text-[#FCD34D] flex items-center gap-1.5">
              <Crown className="w-4 h-4" />
              <span>PRO obuna</span>
            </p>
            <h3 id="subscription-modal-title" className="font-display text-xl sm:text-2xl font-extrabold leading-tight">
              Obunani faollashtirish
            </h3>
            <p className="text-xs sm:text-sm text-slate-200">
              Barcha {totalQuestions} ta savol, sinov imtihonlari va tushuntirishlar ochiladi.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Oynani yopish"
            className="w-9 h-9 rounded-xl bg-white/10 hover:bg-white/20 flex items-center justify-center text-white shrink-0 cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {submittedRef ? (
          <div className="p-6 sm:p-8 space-y-5 text-center">
            <div className="w-14 h-14 rounded-2xl bg-emerald-50 border border-emerald-200 text-emerald-600 flex items-center justify-center mx-auto">
              <CheckCircle2 className="w-8 h-8" />
            </div>
            <div className="space-y-1.5">
              <h4 className="font-display text-xl font-extrabold text-[#0F2140]">
                Chekingiz qabul qilindi!
              </h4>
              <p className="text-sm text-slate-600 max-w-md mx-auto leading-relaxed">
                Admin to‘lovni tekshirgach, <strong>{submittedRef.planLabel}</strong> obunangizni faollashtiradi ({submittedRef.days} kun muddat bilan).
              </p>
            </div>
            <div className="rounded-2xl bg-[#F4F7FC] border border-[#DDE6F2] p-4 max-w-md mx-auto text-left text-xs sm:text-sm space-y-1.5">
              <div className="flex justify-between gap-2">
                <span className="text-slate-500">Ariza raqami:</span>
                <span className="font-mono font-bold text-[#0F2140]">{submittedRef.referenceId}</span>
              </div>
              <div className="flex justify-between gap-2">
                <span className="text-slate-500">Tarif:</span>
                <span className="font-semibold text-[#0F2140]">{submittedRef.planLabel}</span>
              </div>
              <div className="flex justify-between gap-2">
                <span className="text-slate-500">Summa:</span>
                <span className="font-mono font-bold text-[#1D4ED8]">{formatUzs(submittedRef.amountUzs)}</span>
              </div>
              {submittedRef.linkedAccount && (
                <div className="flex justify-between gap-2 pt-1 border-t border-[#DDE6F2]">
                  <span className="text-slate-500">Akkaunt holati:</span>
                  <span className="font-semibold text-emerald-700">Profilingizga bog‘langan</span>
                </div>
              )}
            </div>
            <div className="flex flex-col sm:flex-row gap-2.5 justify-center pt-1">
              <a
                href={telegramPayUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="btn-primary-soft h-11 px-5 rounded-xl text-sm font-bold inline-flex items-center justify-center gap-2 cursor-pointer"
              >
                <Send className="w-4 h-4" />
                <span>{telegramDisplay} orqali xabar berish</span>
                <ExternalLink className="w-3.5 h-3.5 opacity-80" />
              </a>
              <button
                type="button"
                onClick={resetForm}
                className="h-11 px-4 rounded-xl border border-[#CBD5E1] bg-white hover:bg-slate-50 text-sm font-semibold text-slate-700 cursor-pointer"
              >
                Yana chek yuborish
              </button>
              <button
                type="button"
                onClick={onClose}
                className="h-11 px-4 rounded-xl bg-[#F1F5F9] hover:bg-[#E2E8F0] text-sm font-bold text-slate-700 cursor-pointer"
              >
                Yopish
              </button>
            </div>
          </div>
        ) : (
          <div className="p-5 sm:p-6 space-y-5">
            {(featureTitle || featureBenefit) && (
              <div className="rounded-2xl bg-[#FFFBEB] border border-[#FDE68A] px-4 py-3 flex items-start gap-2.5">
                <Crown className="w-4 h-4 text-[#D97706] shrink-0 mt-0.5" />
                <div className="text-xs sm:text-sm text-[#0F2140] leading-snug">
                  {featureTitle && (
                    <span className="font-extrabold text-[#92400E] mr-1">{featureTitle}:</span>
                  )}
                  <span className="text-[#451A03]">
                    {featureBenefit || 'Bu bo‘lim PRO obunachilar uchun ochiladi.'}
                  </span>
                </div>
              </div>
            )}

            {/* Step 1: Select plan */}
            <div className="space-y-2.5">
              <div className="text-xs font-bold text-[#0F2140] uppercase tracking-wider">
                1. Tarifni tanlang
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                {plans.map((plan) => {
                  const active = selectedPlan === plan.id;
                  const shortPlanTitle =
                    plan.id === '30d' ? '1 oylik' : plan.id === '90d' ? '3 oylik' : '6 oylik';
                  const shortMonthly =
                    plan.id === '30d'
                      ? 'Oyiga 49 000 so‘m'
                      : plan.id === '90d'
                        ? 'Oyiga ~39 700 so‘m'
                        : 'Oyiga ~33 200 so‘m';

                  return (
                    <button
                      key={plan.id}
                      type="button"
                      onClick={() => setSelectedPlan(plan.id)}
                      className={`relative p-3.5 rounded-2xl border-2 text-left transition-all cursor-pointer flex flex-col gap-1.5 ${
                        active
                          ? 'bg-[#EFF6FF] border-[#2563EB] shadow-[0_8px_18px_-12px_rgba(37,99,235,0.55)]'
                          : 'bg-[#F8FAFD] border-[#E2EAF5] hover:border-[#93C5FD]'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-sm font-extrabold text-[#0F2140]">
                          {shortPlanTitle}
                        </span>
                        <span
                          className={`w-5 h-5 rounded-full flex items-center justify-center shrink-0 transition-colors ${
                            active
                              ? 'bg-[#2563EB] text-white'
                              : 'border-2 border-[#CBD5E1] bg-white'
                          }`}
                        >
                          {active && <Check className="w-3 h-3 stroke-[3]" />}
                        </span>
                      </div>

                      <div className="font-mono text-lg font-extrabold text-[#1D4ED8] tabular-nums leading-tight">
                        {formatUzs(plan.priceUzs)}
                      </div>

                      <div className="text-[11px] font-medium text-slate-500">
                        {plan.shortLabel} · {shortMonthly}
                      </div>

                      {plan.badge && (
                        <span
                          className={`mt-1 inline-flex w-fit px-2 py-0.5 rounded-md text-[10px] font-bold whitespace-nowrap ${
                            plan.highlighted
                              ? 'bg-[#2563EB] text-white'
                              : 'bg-emerald-100 text-emerald-800'
                          }`}
                        >
                          {plan.badge}
                        </span>
                      )}
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Step 2: ONE clear primary Telegram CTA */}
            <div className="space-y-3">
              <a
                href={telegramPayUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="btn-primary-soft w-full h-13 px-5 rounded-2xl text-sm sm:text-base font-extrabold inline-flex items-center justify-center gap-2.5 shadow-[0_14px_28px_-14px_rgba(37,99,235,0.7)] cursor-pointer"
              >
                <Send className="w-5 h-5 shrink-0" />
                <span>
                  Telegram botda obuna bo‘lish — {formatUzs(finalPriceUzs)}
                </span>
                <ExternalLink className="w-4 h-4 opacity-80 shrink-0" />
              </a>

              <div className="grid grid-cols-3 gap-2 rounded-2xl bg-[#F4F7FC] border border-[#E2EAF5] p-3 text-center">
                <div>
                  <div className="w-6 h-6 rounded-full bg-[#2563EB] text-white text-[11px] font-extrabold inline-flex items-center justify-center">
                    1
                  </div>
                  <div className="text-[11px] font-semibold text-[#0F2140] mt-1 leading-tight">
                    Tarifni tanlang
                  </div>
                </div>
                <div>
                  <div className="w-6 h-6 rounded-full bg-[#2563EB] text-white text-[11px] font-extrabold inline-flex items-center justify-center">
                    2
                  </div>
                  <div className="text-[11px] font-semibold text-[#0F2140] mt-1 leading-tight">
                    Botda to‘lov qiling
                  </div>
                </div>
                <div>
                  <div className="w-6 h-6 rounded-full bg-[#059669] text-white text-[11px] font-extrabold inline-flex items-center justify-center">
                    3
                  </div>
                  <div className="text-[11px] font-semibold text-[#0F2140] mt-1 leading-tight">
                    Chek yuboring, ochiladi
                  </div>
                </div>
              </div>

              <div className="flex flex-wrap items-center justify-center gap-x-4 gap-y-1 text-[11.5px] font-medium text-slate-600">
                <span className="inline-flex items-center gap-1">
                  <Check className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
                  Barcha savollar
                </span>
                <span className="inline-flex items-center gap-1">
                  <Check className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
                  Sinov imtihonlari
                </span>
                <span className="inline-flex items-center gap-1">
                  <Check className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
                  Shaxsiy Repetitor
                </span>
              </div>
            </div>

            {/* Optional collapsible fallback: Pay on site & upload receipt */}
            <div className="rounded-2xl border border-[#E2EAF5] bg-[#F8FAFD] overflow-hidden">
              <button
                type="button"
                onClick={() => setManualOpen((prev) => !prev)}
                className="w-full px-4 py-3 flex items-center justify-between gap-3 text-left hover:bg-[#EFF6FF]/60 transition-colors cursor-pointer"
                aria-expanded={manualOpen}
              >
                <span className="text-xs font-bold text-[#334155] flex items-center gap-2">
                  <CreditCard className="w-4 h-4 text-[#2563EB] shrink-0" />
                  <span>Telegram bo‘lmasa: karta raqami va saytda chek yuklash</span>
                </span>
                {manualOpen ? (
                  <ChevronUp className="w-4 h-4 text-slate-500 shrink-0" />
                ) : (
                  <ChevronDown className="w-4 h-4 text-slate-500 shrink-0" />
                )}
              </button>

              {manualOpen && (
                <div className="border-t border-[#E2EAF5] bg-white p-4 space-y-4">
                  {/* Card details */}
                  <div className="rounded-xl bg-[#F8FAFD] border border-[#DCE6F5] p-3.5 space-y-2">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-[11px] font-bold text-[#0F2140] uppercase tracking-wider">
                        To‘lov kartasi
                      </span>
                      <span className="text-[11px] font-semibold text-slate-600">
                        {appliedPromo && (
                          <span className="line-through text-slate-400 mr-1">
                            {formatUzs(activePlan.priceUzs)}
                          </span>
                        )}
                        <strong className={appliedPromo ? 'text-emerald-700' : 'text-[#1D4ED8]'}>
                          {formatUzs(finalPriceUzs)}
                        </strong>
                      </span>
                    </div>
                    {config.cardNumber ? (
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div>
                          <div className="font-mono text-base font-extrabold text-[#0F2140] tracking-wider tabular-nums">
                            {config.cardNumber}
                          </div>
                          {config.cardHolder && (
                            <div className="text-xs text-slate-600">{config.cardHolder}</div>
                          )}
                        </div>
                        <button
                          type="button"
                          onClick={() => copyValue(config.cardNumber.replace(/\s+/g, ''), 'card')}
                          className="h-8 px-3 rounded-lg bg-white border border-[#CBD5E1] text-xs font-bold text-[#1D4ED8] inline-flex items-center gap-1.5 shrink-0 cursor-pointer hover:bg-[#EFF6FF]"
                        >
                          {copiedKey === 'card' ? (
                            <Check className="w-3.5 h-3.5 text-emerald-600" />
                          ) : (
                            <Copy className="w-3.5 h-3.5" />
                          )}
                          <span>{copiedKey === 'card' ? 'Nusxalandi' : 'Nusxalash'}</span>
                        </button>
                      </div>
                    ) : (
                      <p className="text-xs text-slate-600">
                        Karta raqamini olish uchun yuqoridagi <strong>{telegramDisplay}</strong> tugmasidan foydalaning.
                      </p>
                    )}

                    {/* Compact student ID row */}
                    <div className="pt-2 border-t border-[#E2EAF5] flex flex-wrap items-center justify-between gap-2 text-[11.5px]">
                      <span className="text-slate-500">
                        Profil ID: <strong className="font-mono text-[#0F2140]">{telegramCode}</strong>
                      </span>
                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          onClick={() => copyValue(telegramCode, 'code')}
                          className="text-[#1D4ED8] hover:underline font-semibold cursor-pointer"
                        >
                          {copiedKey === 'code' ? 'Nusxalandi' : 'ID nusxalash'}
                        </button>
                        <button
                          type="button"
                          onClick={() => copyValue(paymentMessage, 'msg')}
                          className="text-slate-600 hover:underline font-semibold cursor-pointer"
                        >
                          {copiedKey === 'msg' ? 'Nusxalandi' : 'Xabar matni'}
                        </button>
                      </div>
                    </div>
                  </div>

                  {/* Form inputs */}
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <label className="block text-[11.5px] font-semibold text-slate-700">
                      O‘quvchi yoki ota-ona ismi *
                      <input
                        type="text"
                        value={fullName}
                        onChange={(e) => setFullName(e.target.value)}
                        placeholder="Masalan: Azizbek Karimov"
                        maxLength={80}
                        className="mt-1 w-full h-10 px-3 rounded-xl border border-[#CBD5E1] text-sm text-[#0F2140] focus:outline-none focus:border-[#2563EB]"
                      />
                    </label>
                    <label className="block text-[11.5px] font-semibold text-slate-700">
                      Telefon yoki @username
                      <input
                        type="text"
                        value={contact}
                        onChange={(e) => setContact(e.target.value)}
                        placeholder="+998 90 ... yoki @ism"
                        maxLength={64}
                        className="mt-1 w-full h-10 px-3 rounded-xl border border-[#CBD5E1] text-sm text-[#0F2140] focus:outline-none focus:border-[#2563EB]"
                      />
                    </label>
                  </div>

                  {/* Screenshot uploader */}
                  <div>
                    <input
                      ref={fileInputRef}
                      type="file"
                      accept="image/jpeg,image/png,image/webp"
                      onChange={handleFileChange}
                      className="hidden"
                    />
                    {receiptDataUrl ? (
                      <div className="rounded-xl border border-emerald-200 bg-emerald-50/60 p-3 flex items-center gap-3">
                        <img
                          src={receiptDataUrl}
                          alt="Yuklangan to‘lov cheki"
                          className="w-14 h-14 rounded-lg object-cover border border-emerald-200 bg-white shrink-0"
                        />
                        <div className="min-w-0 flex-1">
                          <p className="text-xs font-bold text-emerald-900 truncate">
                            {receiptFileName || 'Chek rasmi yuklandi'}
                          </p>
                          <p className="text-[11px] text-emerald-700 mt-0.5">
                            Yuborishga tayyor{receiptSizeKb > 0 ? ` (${receiptSizeKb} KB, JPEG)` : ''}.
                          </p>
                        </div>
                        <button
                          type="button"
                          onClick={() => {
                            setReceiptDataUrl('');
                            setReceiptFileName('');
                            setReceiptSizeKb(0);
                          }}
                          className="h-8 w-8 rounded-lg bg-white border border-emerald-200 text-red-600 hover:bg-red-50 flex items-center justify-center shrink-0 cursor-pointer"
                          aria-label="Chek rasmini olib tashlash"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </div>
                    ) : (
                      <div className="space-y-1.5">
                        <button
                          type="button"
                          disabled={compressing}
                          onClick={() => fileInputRef.current?.click()}
                          className="w-full rounded-xl border-2 border-dashed border-[#BFDBFE] bg-[#F8FAFD] hover:bg-[#EFF6FF] hover:border-[#60A5FA] transition-colors p-3.5 flex items-center justify-center gap-2.5 cursor-pointer disabled:opacity-60"
                        >
                          {compressing ? (
                            <Loader2 className="w-5 h-5 text-[#2563EB] animate-spin shrink-0" />
                          ) : (
                            <ImagePlus className="w-5 h-5 text-[#2563EB] shrink-0" />
                          )}
                          <span className="text-xs sm:text-sm font-bold text-[#0F2140]">
                            {compressing ? 'Rasm siqilmoqda...' : 'Chek skrinshotini tanlash * (majburiy)'}
                          </span>
                        </button>
                        <p className="text-[11px] font-medium text-amber-700 px-1">
                          Chekni yuborish uchun to‘lov skrinshotini yuklash majburiy (avtomatik 150 KB gacha siqiladi).
                        </p>
                      </div>
                    )}
                  </div>

                  <label className="block text-[11.5px] font-semibold text-slate-700">
                    Izoh (ixtiyoriy)
                    <input
                      type="text"
                      value={note}
                      onChange={(e) => setNote(e.target.value)}
                      placeholder="Masalan: Click orqali to‘ladim"
                      maxLength={240}
                      className="mt-1 w-full h-10 px-3 rounded-xl border border-[#CBD5E1] text-sm text-[#0F2140] focus:outline-none focus:border-[#2563EB]"
                    />
                  </label>

                  {config.discountAvailable && (
                    <div className="rounded-xl border border-[#DCE6F5] bg-[#F8FAFD] p-3 space-y-2">
                      <div className="text-[11.5px] font-semibold text-[#0F2140] flex items-center gap-1.5">
                        <Tag className="w-3.5 h-3.5 text-[#2563EB]" />
                        <span>Promo kod (ixtiyoriy)</span>
                      </div>
                      {appliedPromo ? (
                        <div className="flex items-center justify-between gap-2 rounded-lg bg-emerald-50 border border-emerald-200 px-3 py-2 text-xs">
                          <div className="text-emerald-900">
                            <strong className="font-mono">{appliedPromo.code}</strong>:{' '}
                            <strong>-{appliedPromo.percent}%</strong> ({formatUzs(effectiveDiscountUzs)} tejaldi)
                          </div>
                          <button
                            type="button"
                            onClick={() => {
                              setAppliedPromo(null);
                              setPromoInput('');
                              setPromoError('');
                            }}
                            className="text-emerald-700 hover:text-emerald-900 font-bold cursor-pointer px-1"
                            aria-label="Promo kodni olib tashlash"
                          >
                            ×
                          </button>
                        </div>
                      ) : (
                        <div className="flex gap-2">
                          <input
                            type="text"
                            value={promoInput}
                            onChange={(e) => {
                              setPromoInput(e.target.value.toUpperCase());
                              if (promoError) setPromoError('');
                            }}
                            placeholder="Promo kod"
                            maxLength={24}
                            className="flex-1 h-9 px-3 rounded-lg border border-[#CBD5E1] bg-white font-mono text-xs text-[#0F1E3A] uppercase focus:outline-none focus:border-[#2563EB]"
                          />
                          <button
                            type="button"
                            disabled={promoBusy || !promoInput.trim()}
                            onClick={() => void handleApplyPromo()}
                            className="h-9 px-3.5 rounded-lg bg-[#2563EB] hover:bg-[#1D4ED8] text-white text-xs font-bold shrink-0 cursor-pointer disabled:opacity-50"
                          >
                            {promoBusy ? '...' : 'Qo‘llash'}
                          </button>
                        </div>
                      )}
                      {promoError && (
                        <p className="text-[11px] font-semibold text-red-700">{promoError}</p>
                      )}
                    </div>
                  )}

                  {errorMsg && (
                    <div className="p-3 rounded-xl bg-red-50 border border-red-200 text-xs font-semibold text-red-800">
                      {errorMsg}
                    </div>
                  )}

                  <button
                    type="button"
                    onClick={handleSubmitReceipt}
                    disabled={submitting || compressing || !receiptDataUrl}
                    className="w-full h-11 rounded-xl bg-[#059669] hover:bg-[#047857] text-white text-sm font-bold inline-flex items-center justify-center gap-2 transition-colors disabled:opacity-55 disabled:cursor-not-allowed cursor-pointer"
                  >
                    {submitting ? <Loader2 className="w-4 h-4 animate-spin" /> : <Upload className="w-4 h-4" />}
                    <span>
                      {submitting
                        ? 'Yuborilmoqda...'
                        : `Chekni yuborish — ${formatUzs(finalPriceUzs)}`}
                    </span>
                  </button>
                </div>
              )}
            </div>

            {/* Footer */}
            <div className="flex items-center justify-between gap-3 pt-1">
              <p className="text-[11px] text-slate-500 flex items-center gap-1.5">
                <ShieldCheck className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
                <span>Tasdiqlangach barcha bo‘limlar darhol ochiladi.</span>
              </p>
              <button
                type="button"
                onClick={onClose}
                className="h-9 px-4 rounded-xl bg-[#F1F5F9] hover:bg-[#E2E8F0] text-xs font-bold text-slate-700 shrink-0 cursor-pointer"
              >
                Yopish
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
