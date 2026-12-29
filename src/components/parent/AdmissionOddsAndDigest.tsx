import { useMemo, useState } from 'react';
import { Bell, Calculator, Check, Copy } from 'lucide-react';
import { DIGEST_TIME_KEY, PM_CUTOFFS } from './parentData.ts';

interface AdmissionOddsAndDigestProps {
  prognosticPercent: number;
  studentDisplay: string;
  dueErrorsCount: number;
  totalSolved: number;
  totalCorrect: number;
  accuracyPercent: number;
  strongestSubjectLabel: string;
  practiceTopicLabel: string;
}

export function AdmissionOddsAndDigest({
  prognosticPercent,
  studentDisplay,
  dueErrorsCount,
  totalSolved,
  totalCorrect,
  accuracyPercent,
  strongestSubjectLabel,
  practiceTopicLabel,
}: AdmissionOddsAndDigestProps) {
  const [selectedCity, setSelectedCity] = useState(PM_CUTOFFS[0].city);
  const seedScore = prognosticPercent > 0 ? prognosticPercent : 72;
  const [mockScores, setMockScores] = useState<number[]>([
    Math.max(40, seedScore - 4),
    Math.max(40, seedScore - 1),
    seedScore,
    Math.min(100, seedScore + 2),
    Math.min(100, seedScore + 3),
  ]);
  const [digestTime, setDigestTime] = useState(() => {
    try {
      return window.localStorage.getItem(DIGEST_TIME_KEY) || '20:00';
    } catch {
      return '20:00';
    }
  });
  const [copiedDigest, setCopiedDigest] = useState(false);

  const selectedCutoff = useMemo(
    () => PM_CUTOFFS.find((c) => c.city === selectedCity) || PM_CUTOFFS[0],
    [selectedCity],
  );
  const mockAverage = useMemo(
    () => Math.round(mockScores.reduce((acc, s) => acc + s, 0) / mockScores.length),
    [mockScores],
  );
  const gap = mockAverage - selectedCutoff.cutoff;
  const oddsStatus =
    gap >= 3
      ? { label: 'Yuqori ehtimol (85%+)', cls: 'text-emerald-800 bg-emerald-50 border-emerald-200' }
      : gap >= -4
        ? { label: 'Chegara zonasida (50–75%)', cls: 'text-amber-900 bg-amber-50 border-amber-200' }
        : { label: 'Yana tayyorlanish kerak (<45%)', cls: 'text-red-900 bg-red-50 border-red-200' };

  const eveningDigestText =
    totalSolved > 0
      ? `PM-Ustoz haftalik hisoboti (${digestTime})\nOxirgi 7 kunda ${studentDisplay} ${totalSolved} ta savol yechdi, shundan ${totalCorrect} tasi to‘g‘ri (${accuracyPercent}%).\nKuchli fani: ${strongestSubjectLabel}.\nKo‘proq mashq kerak: ${practiceTopicLabel}.\nXatolar navbati: ${dueErrorsCount} ta savol.`
      : `PM-Ustoz eslatmasi (${digestTime})\n${studentDisplay} bilan bugun 15 daqiqa mashq qilishni unutmang!\nTavsiya etilgan mavzu: ${practiceTopicLabel}.\nTakrorlash navbati: ${dueErrorsCount} ta savol.`;

  return (
    <section className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-stretch">
      {/* Admission Odds Calculator */}
      <div className="lg:col-span-7 card-soft rounded-3xl p-7 sm:p-8 space-y-5">
        <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3">
          <div>
            <p className="text-xs font-semibold text-[#2563EB] flex items-center gap-1.5">
              <Calculator className="w-3.5 h-3.5" />
              <span>Qabul shanslari kalkulyatori</span>
            </p>
            <h2 className="font-display text-xl sm:text-2xl font-bold text-[#10203A] mt-1">
              Hududlar kesimida o‘tish bali bilan solishtirish
            </h2>
          </div>
          <select
            value={selectedCity}
            onChange={(e) => setSelectedCity(e.target.value)}
            className="h-10 px-3 rounded-xl border border-[#DDE6F2] bg-[#F8FAFD] text-xs font-semibold text-[#10203A]"
          >
            {PM_CUTOFFS.map((item) => (
              <option key={item.city} value={item.city}>
                {item.city} ({item.cutoff}%)
              </option>
            ))}
          </select>
        </div>

        <div className="grid grid-cols-5 gap-2.5">
          {mockScores.map((val, idx) => (
            <label key={idx} className="space-y-1 text-center">
              <span className="block text-[11px] font-medium text-slate-500">Sinov {idx + 1}</span>
              <input
                type="number"
                min={0}
                max={100}
                value={val}
                onChange={(e) => {
                  const n = Math.max(0, Math.min(100, Number(e.target.value) || 0));
                  setMockScores((prev) => prev.map((x, i) => (i === idx ? n : x)));
                }}
                className="w-full h-11 px-2 rounded-xl border border-[#DDE6F2] bg-white text-center font-mono text-sm font-bold text-[#10203A] tabular-nums"
              />
            </label>
          ))}
        </div>

        <div className={`rounded-2xl border p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4 ${oddsStatus.cls}`}>
          <div>
            <div className="text-xs font-semibold opacity-80">Oxirgi 5 ta sinov o‘rtachasi</div>
            <div className="font-mono text-3xl font-bold tabular-nums mt-0.5">
              {mockAverage}%{' '}
              <span className="text-sm font-medium opacity-75">
                / {selectedCutoff.city} chegarasi: {selectedCutoff.cutoff}%
              </span>
            </div>
          </div>
          <div className="text-sm font-bold shrink-0">{oddsStatus.label}</div>
        </div>
        <p className="text-[11px] text-slate-500">
          Eslatma: hududiy o‘tish ballari o‘tgan yilgi taxminiy ko‘rsatkichlarga asoslangan orientirdir.
        </p>
      </div>

      {/* Daily Evening Telegram Digest */}
      <div className="lg:col-span-5 card-soft rounded-3xl p-7 sm:p-8 flex flex-col justify-between gap-5">
        <div className="space-y-3">
          <div className="flex items-center justify-between gap-2">
            <p className="text-xs font-semibold text-[#0D9488] flex items-center gap-1.5">
              <Bell className="w-3.5 h-3.5" />
              <span>Telegram kechki hisobot</span>
            </p>
            <select
              value={digestTime}
              onChange={(e) => {
                setDigestTime(e.target.value);
                try {
                  window.localStorage.setItem(DIGEST_TIME_KEY, e.target.value);
                } catch {
                  // ignore storage error
                }
              }}
              className="h-8 px-2.5 rounded-lg border border-[#DDE6F2] bg-[#F8FAFD] font-mono text-xs font-semibold text-[#10203A]"
            >
              <option value="19:00">19:00</option>
              <option value="20:00">20:00</option>
              <option value="21:00">21:00</option>
            </select>
          </div>
          <h2 className="font-display text-xl font-bold text-[#10203A]">
            Har kuni kechqurun qisqa xulosa
          </h2>
          <div className="p-4 rounded-2xl bg-[#F4F7FC] border border-[#DDE6F2] text-xs sm:text-sm leading-relaxed text-[#10203A] whitespace-pre-line font-medium">
            {eveningDigestText}
          </div>
        </div>

        <div className="space-y-2.5">
          <button
            type="button"
            onClick={async () => {
              try {
                await navigator.clipboard.writeText(eveningDigestText);
                setCopiedDigest(true);
                window.setTimeout(() => setCopiedDigest(false), 2000);
              } catch {
                // ignore clipboard error
              }
            }}
            className="w-full h-10 px-4 rounded-xl bg-[#10203A] hover:bg-[#1E3354] text-white text-xs font-semibold inline-flex items-center justify-center gap-2 cursor-pointer"
          >
            {copiedDigest ? <Check className="w-4 h-4 text-[#6EE7B7]" /> : <Copy className="w-4 h-4" />}
            <span>{copiedDigest ? 'Hisobot nusxalandi' : 'Bugungi hisobotni nusxalash'}</span>
          </button>
          <p className="text-[11px] text-slate-500 text-center">
            Kechqurun ota-onalarga qisqa hisobot yuborish uchun tayyor matn ({digestTime}).
          </p>
        </div>
      </div>
    </section>
  );
}
