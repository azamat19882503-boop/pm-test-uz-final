import { useState } from 'react';
import { Check, Copy, FileText, Loader2, Lock, Send } from 'lucide-react';
import { PREMIUM_FEATURES, type PremiumFeatureInfo } from '../../lib/accessControl.ts';
import { fetchWithTimeout, readJsonSafe } from '../../lib/http.ts';
import type { UserProfile } from '../../types.ts';
import { ShareButton } from '../ShareButton.tsx';

interface ParentReportSectionProps {
  userProfile: UserProfile | null;
  studentDisplay: string;
  totalXp: number;
  currentStreak: number;
  totalSolved: number;
  totalCorrect: number;
  weakSubjectForAi: string;
  telegramShareText: string;
  telegramCode: string;
  isProActive: boolean;
  onUnlockFeature: (info?: PremiumFeatureInfo) => void;
}

export function ParentReportSection({
  userProfile,
  studentDisplay,
  totalXp,
  currentStreak,
  totalSolved,
  totalCorrect,
  weakSubjectForAi,
  telegramShareText,
  telegramCode,
  isProActive,
  onUnlockFeature,
}: ParentReportSectionProps) {
  const [copiedCode, setCopiedCode] = useState(false);
  const [reportText, setReportText] = useState('');
  const [reportLoading, setReportLoading] = useState(false);
  const [reportError, setReportError] = useState('');
  const [copiedReport, setCopiedReport] = useState(false);

  const handleGenerateReport = async () => {
    setReportLoading(true);
    setReportError('');
    try {
      const answered = totalSolved > 0 ? totalSolved : userProfile?.totalAnswered || 0;
      const correct = totalSolved > 0 ? totalCorrect : userProfile?.totalCorrect || 0;
      const accuracy = answered > 0 ? Math.round((correct / answered) * 100) : 0;
      const res = await fetchWithTimeout(
        '/api/ai/weekly-report',
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            studentName: userProfile?.displayName || studentDisplay,
            xp: totalXp,
            streak: currentStreak,
            totalAnswered: answered,
            accuracy,
            weakSubject: weakSubjectForAi,
          }),
        },
        26_000,
      );
      const data = await readJsonSafe<{ report?: string; error?: string }>(res);
      if (!res.ok || !data?.report) {
        throw new Error(data?.error || 'Hisobot yaratishda xatolik yuz berdi. Qayta urinib ko‘ring.');
      }
      setReportText(data.report);
    } catch (err) {
      setReportError(err instanceof Error ? err.message : 'Bog‘lanishda xatolik.');
    } finally {
      setReportLoading(false);
    }
  };

  const copyText = async (text: string, type: 'code' | 'report') => {
    try {
      await navigator.clipboard.writeText(text);
      if (type === 'code') {
        setCopiedCode(true);
        window.setTimeout(() => setCopiedCode(false), 2000);
      } else {
        setCopiedReport(true);
        window.setTimeout(() => setCopiedReport(false), 2000);
      }
    } catch {
      // Clipboard API fallback ignored gracefully
    }
  };

  return (
    <section className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-stretch">
      <div className="lg:col-span-7 card-soft rounded-3xl p-7 sm:p-8 flex flex-col justify-between gap-6">
        <div className="space-y-2">
          <h2 className="font-display text-xl font-bold text-[#10203A]">
            Samimiy haftalik xulosa (matn ko‘rinishida)
          </h2>
          <p className="text-sm text-slate-600">
            Oxirgi 7 kunlik ko‘rsatkichlar asosida ota-onaga tayyor matnli hisobot yarating va Telegramda ulashing.
          </p>
        </div>

        {reportError && (
          <div className="p-3.5 bg-red-50 border border-red-200 rounded-xl text-xs font-medium text-red-900">
            {reportError}
          </div>
        )}

        {reportText ? (
          <div className="p-5 bg-[#F4F7FC] border border-[#DDE6F2] rounded-2xl text-sm leading-relaxed text-[#10203A] whitespace-pre-line flex-1">
            {reportText}
          </div>
        ) : (
          <div className="p-6 bg-[#F4F7FC] border border-dashed border-[#C7D4E6] rounded-2xl text-sm text-slate-600 flex-1 whitespace-pre-line leading-relaxed">
            {telegramShareText}
          </div>
        )}

        <div className="flex flex-wrap items-center gap-2.5">
          <ShareButton
            mode="telegram"
            variant="telegram"
            label="Natijani Telegram'da ulashish"
            text={reportText || telegramShareText}
          />
          <button
            type="button"
            onClick={() => {
              if (!isProActive) {
                onUnlockFeature(PREMIUM_FEATURES.parent_analytics);
                return;
              }
              void handleGenerateReport();
            }}
            disabled={reportLoading}
            className={`${
              isProActive ? 'btn-primary-soft' : 'btn-gold-soft'
            } inline-flex items-center gap-2 h-11 px-5 text-sm font-semibold disabled:opacity-60 rounded-2xl cursor-pointer`}
          >
            {reportLoading ? (
              <Loader2 className="w-4 h-4 animate-spin" />
            ) : isProActive ? (
              <FileText className="w-4 h-4" />
            ) : (
              <Lock className="w-4 h-4" />
            )}
            <span>
              {reportLoading
                ? 'Yaratilmoqda...'
                : isProActive
                  ? 'Batafsil matn yaratish'
                  : 'AI hisobotni ochish'}
            </span>
          </button>
          <button
            type="button"
            onClick={() => copyText(reportText || telegramShareText, 'report')}
            className="inline-flex items-center gap-1.5 h-11 px-4 text-sm font-semibold text-[#10203A] bg-[#EFF4FB] hover:bg-[#E2ECFA] rounded-2xl cursor-pointer"
          >
            {copiedReport ? <Check className="w-4 h-4 text-[#059669]" /> : <Copy className="w-4 h-4" />}
            <span>{copiedReport ? 'Nusxalandi' : 'Nusxalash'}</span>
          </button>
        </div>
      </div>

      {/* Telegram Link Code Card */}
      <div className="lg:col-span-5 card-soft rounded-3xl p-7 sm:p-8 flex flex-col justify-between gap-6">
        <div className="space-y-3">
          <p className="text-xs font-bold text-[#0284C7] flex items-center gap-1.5">
            <Send className="w-3.5 h-3.5" />
            <span>Telegram ulash kodi</span>
          </p>
          <h2 className="font-display text-xl font-bold text-[#10203A]">
            Farzandingiz profilini ulash kodi
          </h2>
          <p className="text-sm text-slate-600 leading-relaxed">
            Ushbu shaxsiy kod orqali ota-ona Telegramida haftalik va kunlik natijalarni tezda bog‘lash mumkin.
          </p>
        </div>

        <div className="rounded-2xl bg-gradient-to-br from-[#EFF6FF] to-[#E0F2FE] border-[1.5px] border-[#93C5FD] p-5 text-center space-y-3">
          <div className="text-[11px] font-semibold text-[#1D4ED8] uppercase tracking-wider">
            Sizning maxsus kodingiz
          </div>
          <div className="font-mono text-3xl sm:text-4xl font-extrabold text-[#0F2140] tracking-widest tabular-nums">
            {telegramCode}
          </div>
          <button
            type="button"
            onClick={() => copyText(telegramCode, 'code')}
            className="btn-primary-soft h-10 px-5 rounded-xl text-xs font-bold inline-flex items-center justify-center gap-2 cursor-pointer"
          >
            {copiedCode ? <Check className="w-4 h-4 text-emerald-200" /> : <Copy className="w-4 h-4" />}
            <span>{copiedCode ? 'Kod nusxalandi!' : 'Kodni nusxalash'}</span>
          </button>
        </div>

        <ol className="text-xs text-slate-600 space-y-1.5 list-decimal list-inside">
          <li>Yuqoridagi <strong className="text-[#0F2140]">{telegramCode}</strong> kodini nusxalab oling.</li>
          <li>Ota-ona uchun hisobotni saqlang yoki oilaviy Telegram guruhingizga yuboring.</li>
        </ol>
      </div>
    </section>
  );
}
