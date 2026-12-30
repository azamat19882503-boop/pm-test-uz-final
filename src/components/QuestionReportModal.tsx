import { useState } from 'react';
import { AlertTriangle, CheckCircle2, X } from 'lucide-react';
import type { Question, ReportReason } from '../types.ts';

const REASONS: { id: ReportReason; label: string }[] = [
  { id: 'wrong_answer', label: 'To‘g‘ri javob noto‘g‘ri belgilangan' },
  { id: 'typo', label: 'Imloviy xato yoki raqam xato yozilgan' },
  { id: 'unclear', label: 'Savol sharti tushunarsiz' },
  { id: 'duplicate', label: 'Bu savol takrorlangan' },
  { id: 'other', label: 'Boshqa sabab' },
];

interface QuestionReportModalProps {
  question: Question;
  onClose: () => void;
  onSubmit: (params: {
    question: Question;
    reason: ReportReason;
    note: string;
  }) => Promise<'sent' | 'queued'>;
}

export function QuestionReportModal({
  question,
  onClose,
  onSubmit,
}: QuestionReportModalProps) {
  const [reason, setReason] = useState<ReportReason>('wrong_answer');
  const [note, setNote] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [doneMode, setDoneMode] = useState<'sent' | 'queued' | null>(null);
  const [error, setError] = useState('');

  const handleSend = async () => {
    setSubmitting(true);
    setError('');
    try {
      const mode = await onSubmit({ question, reason, note });
      setDoneMode(mode);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Xabar yuborishda xatolik yuz berdi. Qayta urinib ko‘ring.',
      );
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-[#10203A]/50 backdrop-blur-xs flex items-center justify-center p-4">
      <div className="bg-white rounded-2xl max-w-md w-full border border-[#DDE6F2] shadow-2xl p-6 space-y-4">
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-xl bg-amber-50 border border-amber-200 flex items-center justify-center text-amber-700">
              <AlertTriangle className="w-4.5 h-4.5" />
            </div>
            <div>
              <h3 className="font-display font-bold text-base text-[#10203A]">
                Savolda xatolik bor
              </h3>
              <p className="text-xs text-slate-500">Xatolik haqida xabar berish</p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="w-8 h-8 rounded-lg hover:bg-slate-100 flex items-center justify-center text-slate-500 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {doneMode ? (
          <div className="py-4 text-center space-y-3">
            <CheckCircle2 className="w-10 h-10 text-emerald-600 mx-auto" />
            <div className="font-display font-bold text-lg text-[#10203A]">
              {doneMode === 'sent' ? 'Xabaringiz yuborildi!' : 'Xabar navbatga saqlandi'}
            </div>
            <p className="text-xs text-slate-600 leading-relaxed">
              {doneMode === 'sent'
                ? 'Rahmat! Ustozlarimiz savolni tekshirgach, holat va javob shaxsiy kabinetingizda (Telegram ulangan bo‘lsa botda ham) ko‘rsatiladi.'
                : 'Internet aloqasi tiklanganda xabar avtomatik yuboriladi.'}
            </p>
            <button
              type="button"
              onClick={onClose}
              className="w-full h-10 rounded-xl bg-[#10203A] text-white text-sm font-semibold cursor-pointer"
            >
              Davom etish
            </button>
          </div>
        ) : (
          <>
            <div className="p-3 rounded-xl bg-[#F8FAFD] border border-[#DDE6F2] text-xs text-slate-700 line-clamp-2">
              {question.prompt}
            </div>

            <div className="space-y-2">
              <div className="text-xs font-semibold text-[#10203A]">Xatolik turini tanlang</div>
              <div className="space-y-1.5">
                {REASONS.map((r) => (
                  <button
                    key={r.id}
                    type="button"
                    onClick={() => setReason(r.id)}
                    className={`w-full text-left px-3 py-2.5 rounded-xl border text-xs font-medium transition-colors cursor-pointer ${
                      reason === r.id
                        ? 'bg-[#EFF6FF] border-[#2563EB] text-[#1D4ED8]'
                        : 'bg-white border-[#DDE6F2] text-slate-700 hover:bg-slate-50'
                    }`}
                  >
                    {r.label}
                  </button>
                ))}
              </div>
            </div>

            <div className="space-y-1.5">
              <label htmlFor="qa-note" className="text-xs font-semibold text-[#10203A] block">
                Qisqa izoh (ixtiyoriy)
              </label>
              <textarea
                id="qa-note"
                value={note}
                onChange={(e) => setNote(e.target.value.slice(0, 400))}
                rows={3}
                placeholder="Masalan: 2-variantda 24 o‘rniga 42 yozilishi kerak edi..."
                className="w-full rounded-xl border border-[#DDE6F2] p-3 text-xs text-[#10203A] focus:outline-none focus:ring-2 focus:ring-[#2563EB]/30 focus:border-[#2563EB]"
              />
            </div>

            {error && (
              <div className="p-2.5 rounded-lg bg-red-50 border border-red-200 text-xs text-red-800">
                {error}
              </div>
            )}

            <div className="flex items-center gap-2 pt-1">
              <button
                type="button"
                onClick={onClose}
                className="flex-1 h-10 rounded-xl border border-[#DDE6F2] text-xs font-semibold text-slate-700 hover:bg-slate-50 cursor-pointer"
              >
                Bekor qilish
              </button>
              <button
                type="button"
                onClick={handleSend}
                disabled={submitting}
                className="flex-1 h-10 rounded-xl bg-amber-600 hover:bg-amber-700 text-white text-xs font-semibold disabled:opacity-60 cursor-pointer"
              >
                {submitting ? 'Yuborilmoqda...' : 'Xabar yuborish'}
              </button>
            </div>
          </>
        )}
      </div>
    </div>
  );
}
