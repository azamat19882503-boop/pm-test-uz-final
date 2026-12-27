import { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  ArrowLeft,
  ArrowRight,
  Award,
  CheckCircle2,
  Clock,
  Eye,
  EyeOff,
  Flag,
  Grid2X2,
  PenTool,
  RotateCcw,
  Send,
  Trophy,
  XCircle,
} from 'lucide-react';
import type { Question, QuestionAttempt, ReportReason, Subject } from '../types.ts';
import { getQuestionIrtLevel, IRT_META } from '../lib/skillTree.ts';
import { SUBJECT_LABELS } from '../lib/gamification.ts';
import { ScratchpadCanvas } from './ScratchpadCanvas.tsx';
import { QuestionReportModal } from './QuestionReportModal.tsx';
import { CertificateModal } from './CertificateModal.tsx';
import { QuestionVisual } from './QuestionVisual.tsx';
import { ContentProtectionGuard } from './ContentProtectionGuard.tsx';
import { OPTION_LETTERS, formatTimer } from '../lib/examUtils.ts';
import type { PremiumFeatureInfo } from '../lib/accessControl.ts';
type ExamPreset = 'custom' | 'stage1' | 'stage2';

interface OmrSimulatorViewProps {
  questions: Question[];
  onFinish: (result: {
    subject: Subject | 'aralash';
    correctCount: number;
    totalCount: number;
    xpEarned: number;
    durationSeconds: number;
    attempts: Omit<QuestionAttempt, 'createdAt'>[];
    wrongIds: string[];
    completedIds: string[];
    detailedEntries: { question: Question; isCorrect: boolean; durationSeconds: number }[];
  }) => Promise<void>;
  onReportQuestion: (params: {
    question: Question;
    reason: ReportReason;
    note: string;
  }) => Promise<'sent' | 'queued'>;
  onExit: () => void;
  studentName?: string;
  isPremium?: boolean;
  onOpenSubscription?: (info?: PremiumFeatureInfo) => void;
}

export function OmrSimulatorView({
  questions,
  onFinish,
  onReportQuestion,
  onExit,
  studentName = '',
  isPremium = true,
  onOpenSubscription,
}: OmrSimulatorViewProps) {
  const [stage, setStage] = useState<'setup' | 'exam' | 'result'>('setup');
  const [activePreset, setActivePreset] = useState<ExamPreset>('custom');
  const [examSize, setExamSize] = useState<10 | 20 | 40>(20);
  const [examSubject, setExamSubject] = useState<Subject | 'aralash'>('aralash');
  const [examQuestions, setExamQuestions] = useState<Question[]>([]);
  const [currentIdx, setCurrentIdx] = useState(0);
  const [answers, setAnswers] = useState<Record<number, number>>({});
  const [flagged, setFlagged] = useState<Record<number, boolean>>({});
  const [timingsMap, setTimingsMap] = useState<Record<number, number>>({});
  const [secondsLeft, setSecondsLeft] = useState(20 * 60);
  const [hideTimer, setHideTimer] = useState(false);
  const [showScratchpad, setShowScratchpad] = useState(false);
  const [showMobileSheet, setShowMobileSheet] = useState(false);
  const [reportTarget, setReportTarget] = useState<Question | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [examStartedAt, setExamStartedAt] = useState(0);
  const [showCertificate, setShowCertificate] = useState(false);

  const qEnterTimeRef = useRef<number>(Date.now());

  const recordCurrentTime = (idx: number) => {
    const spent = Math.max(1, Math.round((Date.now() - qEnterTimeRef.current) / 1000));
    setTimingsMap((prev) => ({ ...prev, [idx]: (prev[idx] || 0) + spent }));
    qEnterTimeRef.current = Date.now();
  };

  const shuffleList = <T,>(arr: T[]): T[] => [...arr].sort(() => Math.random() - 0.5);

  const startExam = (preset: ExamPreset = 'custom') => {
    const published = questions.filter((q) => q.status === 'published');
    let picked: Question[] = [];
    let durationSec = 20 * 60;

    if (preset === 'stage1') {
      const math = shuffleList(published.filter((q) => q.subject === 'matematika')).slice(0, 18);
      const logic = shuffleList(published.filter((q) => q.subject === 'mantiq')).slice(0, 12);
      picked = [...math, ...logic];
      if (picked.length < 30) {
        const used = new Set(picked.map((q) => q.id));
        picked.push(...shuffleList(published.filter((q) => !used.has(q.id))).slice(0, 30 - picked.length));
      }
      picked = shuffleList(picked).slice(0, 30);
      durationSec = 45 * 60;
      setExamSubject('aralash');
    } else if (preset === 'stage2') {
      const logic = shuffleList(published.filter((q) => q.subject === 'mantiq')).slice(0, 16);
      const math = shuffleList(published.filter((q) => q.subject === 'matematika')).slice(0, 10);
      const eng = shuffleList(published.filter((q) => q.subject === 'ingliz_tili')).slice(0, 14);
      picked = [...logic, ...math, ...eng];
      if (picked.length < 40) {
        const used = new Set(picked.map((q) => q.id));
        picked.push(...shuffleList(published.filter((q) => !used.has(q.id))).slice(0, 40 - picked.length));
      }
      picked = shuffleList(picked).slice(0, 40);
      durationSec = 60 * 60;
      setExamSubject('aralash');
    } else {
      const pool = published.filter((q) => {
        if (examSubject !== 'aralash' && q.subject !== examSubject) return false;
        return true;
      });
      picked = shuffleList(pool).slice(0, examSize);
      durationSec = picked.length * 75;
    }

    setActivePreset(preset);
    setExamQuestions(picked);
    setCurrentIdx(0);
    setAnswers({});
    setFlagged({});
    setTimingsMap({});
    setSecondsLeft(durationSec);
    setExamStartedAt(Date.now());
    setShowCertificate(false);
    qEnterTimeRef.current = Date.now();
    setStage('exam');
  };

  // Timer tick during exam
  useEffect(() => {
    if (stage !== 'exam') return;
    const id = window.setInterval(() => {
      setSecondsLeft((s) => {
        if (s <= 1) {
          window.clearInterval(id);
          return 0;
        }
        return s - 1;
      });
    }, 1000);
    return () => window.clearInterval(id);
  }, [stage]);

  // Auto-submit when timer hits zero
  useEffect(() => {
    if (stage === 'exam' && secondsLeft === 0 && !submitting) {
      void handleSubmitExam();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [secondsLeft, stage]);

  // Keyboard shortcuts during exam: 1-4 / A-D to bubble, arrows to navigate
  useEffect(() => {
    if (stage !== 'exam' || reportTarget) return;
    const onKey = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement)?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA') return;
      const key = e.key.toLowerCase();
      if (['1', '2', '3', '4'].includes(key)) {
        const optIdx = Number(key) - 1;
        setAnswers((prev) => ({ ...prev, [currentIdx]: optIdx }));
      } else if (['a', 'b', 'c', 'd'].includes(key)) {
        const optIdx = OPTION_LETTERS.indexOf(key.toUpperCase() as (typeof OPTION_LETTERS)[number]);
        if (optIdx >= 0) {
          setAnswers((prev) => ({ ...prev, [currentIdx]: optIdx }));
        }
      } else if (e.key === 'ArrowRight' && currentIdx < examQuestions.length - 1) {
        recordCurrentTime(currentIdx);
        setCurrentIdx((i) => i + 1);
      } else if (e.key === 'ArrowLeft' && currentIdx > 0) {
        recordCurrentTime(currentIdx);
        setCurrentIdx((i) => i - 1);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [stage, currentIdx, examQuestions.length, reportTarget]);

  const goToIndex = (targetIdx: number) => {
    if (targetIdx === currentIdx) return;
    recordCurrentTime(currentIdx);
    setCurrentIdx(targetIdx);
    setShowMobileSheet(false);
  };

  const toggleBubble = (qIdx: number, optIdx: number) => {
    setAnswers((prev) => {
      if (prev[qIdx] === optIdx) {
        const copy = { ...prev };
        delete copy[qIdx];
        return copy;
      }
      return { ...prev, [qIdx]: optIdx };
    });
  };

  const handleSubmitExam = async () => {
    if (submitting || examQuestions.length === 0) return;
    setSubmitting(true);
    recordCurrentTime(currentIdx);

    const totalDuration = Math.max(1, Math.round((Date.now() - examStartedAt) / 1000));
    const finalTimings = { ...timingsMap };

    let correctCount = 0;
    const wrongIds: string[] = [];
    const completedIds: string[] = [];
    const attempts: Omit<QuestionAttempt, 'createdAt'>[] = [];
    const detailedEntries: { question: Question; isCorrect: boolean; durationSeconds: number }[] = [];

    examQuestions.forEach((q, idx) => {
      const selected = answers[idx];
      const isCorrect = selected === q.correctIndex;
      const dur = Math.max(1, Math.round(finalTimings[idx] || totalDuration / examQuestions.length));
      if (isCorrect) {
        correctCount += 1;
        completedIds.push(q.id);
      } else {
        wrongIds.push(q.id);
      }
      attempts.push({
        id: `att_omr_${Date.now()}_${idx}`,
        userId: '',
        questionId: q.id,
        subject: q.subject,
        isCorrect,
        selectedIndex: selected !== undefined ? selected : 0,
        durationSeconds: dur,
        irtLevel: getQuestionIrtLevel(q.difficulty),
      });
      detailedEntries.push({ question: q, isCorrect, durationSeconds: dur });
    });

    const xpEarned = correctCount * 15 + 25;
    await onFinish({
      subject: examSubject,
      correctCount,
      totalCount: examQuestions.length,
      xpEarned,
      durationSeconds: totalDuration,
      attempts,
      wrongIds,
      completedIds,
      detailedEntries,
    });
    setSubmitting(false);
    setStage('result');
  };

  const answeredCount = Object.keys(answers).length;
  const currentQ = examQuestions[currentIdx];

  const resultStats = useMemo(() => {
    if (stage !== 'result') return null;
    let correct = 0;
    const bySubj: Record<Subject, { ok: number; total: number }> = {
      matematika: { ok: 0, total: 0 },
      mantiq: { ok: 0, total: 0 },
      ingliz_tili: { ok: 0, total: 0 },
    };
    examQuestions.forEach((q, idx) => {
      const ok = answers[idx] === q.correctIndex;
      if (ok) correct += 1;
      bySubj[q.subject].total += 1;
      if (ok) bySubj[q.subject].ok += 1;
    });
    const pct = examQuestions.length ? Math.round((correct / examQuestions.length) * 100) : 0;
    const outOf40 = Math.round((pct / 100) * 40);
    return { correct, total: examQuestions.length, pct, outOf40, bySubj };
  }, [stage, examQuestions, answers]);

  if (stage === 'setup') {
    return (
      <div className="max-w-4xl mx-auto space-y-6">
        {/* Official Real Exam Simulators: Stage 1 & Stage 2 */}
        <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
          <div className="card-soft card-vibrant-hover rounded-3xl overflow-hidden flex flex-col justify-between bg-gradient-to-br from-white to-[#EFF6FF]">
            <div className="h-1.5 w-full bg-gradient-to-r from-[#2563EB] to-[#0EA5E9]" aria-hidden="true" />
            <div className="p-6 space-y-4 flex flex-col justify-between flex-1">
              <div className="space-y-2.5">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-bold text-[#1D4ED8] bg-[#DBEAFE] px-2.5 py-1 rounded-lg">
                    1-bosqich · Rasmiy format
                  </span>
                  <span className="font-mono text-xs font-bold text-[#425470]">30 savol · 45 daq</span>
                </div>
                <h2 className="font-display text-2xl font-extrabold text-[#0F2140]">
                  1-bosqich sinov imtihoni
                </h2>
                <p className="text-sm text-[#425470] leading-relaxed">
                  Matematika (18 ta) va mantiqiy asoslar (12 ta) bo‘yicha saralangan 30 ta savol.
                  70%+ natija bilan Shaxsiy Faxriy Sertifikat ochiladi!
                </p>
              </div>
              <button
                type="button"
                onClick={() => startExam('stage1')}
                className="btn-primary-soft h-12 px-6 rounded-2xl text-sm font-bold inline-flex items-center justify-center gap-2 cursor-pointer"
              >
                <Trophy className="w-4 h-4" />
                <span>1-bosqichni boshlash</span>
                <ArrowRight className="w-4 h-4" />
              </button>
            </div>
          </div>

          <div className="card-soft card-vibrant-hover rounded-3xl overflow-hidden flex flex-col justify-between bg-gradient-to-br from-white to-[#FFFBEB]">
            <div className="h-1.5 w-full bg-gradient-to-r from-[#F59E0B] to-[#EA580C]" aria-hidden="true" />
            <div className="p-6 space-y-4 flex flex-col justify-between flex-1">
              <div className="space-y-2.5">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-bold text-[#B45309] bg-[#FEF3C7] px-2.5 py-1 rounded-lg">
                    2-bosqich · Final format
                  </span>
                  <span className="font-mono text-xs font-bold text-[#425470]">40 savol · 60 daq</span>
                </div>
                <h2 className="font-display text-2xl font-extrabold text-[#0F2140]">
                  2-bosqich sinov imtihoni
                </h2>
                <p className="text-sm text-[#425470] leading-relaxed">
                  Tanqidiy fikrlash (16 ta), muammoli masalalar (10 ta) va Ingliz tili (14 ta).
                  70%+ natija uchun Faxriy Sertifikat beriladi!
                </p>
              </div>
              <button
                type="button"
                onClick={() => startExam('stage2')}
                className="btn-gold-soft h-12 px-6 rounded-2xl text-sm font-bold inline-flex items-center justify-center gap-2 cursor-pointer"
              >
                <Award className="w-4 h-4" />
                <span>2-bosqichni boshlash</span>
                <ArrowRight className="w-4 h-4" />
              </button>
            </div>
          </div>
        </div>

        {/* Custom Bubble Sheet Practice */}
        <div className="card-soft rounded-3xl overflow-hidden">
          <div className="h-1.5 w-full bg-gradient-to-r from-[#0F2140] via-[#2563EB] to-[#0D9488]" aria-hidden="true" />
          <div className="p-6 sm:p-8 space-y-6">
          <div className="space-y-1.5">
            <div className="text-xs font-bold text-[#0F766E]">
              Erkin mashq · Imtihon javoblar varaqasi
            </div>
            <h3 className="font-display text-xl sm:text-2xl font-extrabold text-[#0F2140]">
              Shaxsiy sinov mashqini sozlash
            </h3>
            <p className="text-sm text-slate-600 leading-relaxed">
              Doirachani qayta bossangiz — o‘chirg‘ich kabi tozalanadi. Klaviatura (<span className="font-mono">1–4</span> / <span className="font-mono">A–D</span>) ham ishlaydi.
            </p>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-5">
            <div className="space-y-2">
              <div className="text-xs font-semibold text-[#10203A]">Savollar soni</div>
              <div className="grid grid-cols-3 gap-2">
                {([10, 20, 40] as const).map((n) => (
                  <button
                    key={n}
                    type="button"
                    onClick={() => setExamSize(n)}
                    className={`h-11 rounded-xl border font-mono text-sm font-bold cursor-pointer transition-colors ${
                      examSize === n
                        ? 'bg-[#10203A] text-white border-[#10203A]'
                        : 'bg-white text-[#10203A] border-[#DDE6F2] hover:bg-slate-50'
                    }`}
                  >
                    {n} ta
                  </button>
                ))}
              </div>
              <div className="text-[11px] text-slate-500">
                Vaqt: <span className="font-mono tabular-nums">{Math.round((examSize * 75) / 60)}</span> daqiqa · xotirjam temp
              </div>
            </div>

            <div className="space-y-2">
              <div className="text-xs font-semibold text-[#10203A]">Yo‘nalish</div>
              <div className="grid grid-cols-2 gap-2">
                {[
                  { id: 'aralash' as const, label: 'Aralash' },
                  { id: 'matematika' as const, label: 'Matematika' },
                  { id: 'mantiq' as const, label: 'Mantiq' },
                  { id: 'ingliz_tili' as const, label: 'Ingliz tili' },
                ].map((s) => (
                  <button
                    key={s.id}
                    type="button"
                    onClick={() => setExamSubject(s.id)}
                    className={`h-11 rounded-xl border text-xs font-semibold cursor-pointer transition-colors ${
                      examSubject === s.id
                        ? 'bg-[#2563EB] text-white border-[#2563EB]'
                        : 'bg-white text-[#10203A] border-[#DDE6F2] hover:bg-slate-50'
                    }`}
                  >
                    {s.label}
                  </button>
                ))}
              </div>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-3 pt-2">
            <button
              type="button"
              onClick={() => startExam('custom')}
              className="btn-teal-soft h-11 px-6 rounded-xl text-sm font-bold inline-flex items-center gap-2 cursor-pointer"
            >
              <Grid2X2 className="w-4 h-4" />
              <span>Erkin sinovni boshlash</span>
              <ArrowRight className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={onExit}
              className="btn-secondary-soft h-11 px-5 rounded-xl text-sm font-bold cursor-pointer"
            >
              Orqaga
            </button>
          </div>
          </div>
        </div>
      </div>
    );
  }

  if (stage === 'result' && resultStats) {
    const examTitle =
      activePreset === 'stage1'
        ? '1-bosqich sinov imtihoni (30 savol)'
        : activePreset === 'stage2'
          ? '2-bosqich sinov imtihoni (40 savol)'
          : `Imtihon javoblar varaqasi (${resultStats.total} savol)`;
    const earnedCertificate = resultStats.pct >= 70;

    return (
      <div className="max-w-4xl mx-auto space-y-6">
        <div className="card-soft animate-pm-pop rounded-3xl overflow-hidden">
          <div className="h-1.5 w-full bg-[linear-gradient(90deg,#2563EB_0%,#0D9488_38%,#F59E0B_72%,#EA580C_100%)]" aria-hidden="true" />
          <div className="p-6 sm:p-8 space-y-6">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-6">
              <div className="space-y-2">
                <div className="text-sm font-bold text-[#059669]">
                  {examTitle} yakunlandi
                </div>
                <h2 className="font-display text-3xl font-extrabold text-[#0F2140]">
                  <span className="font-mono tabular-nums">{resultStats.correct}/{resultStats.total}</span> to‘g‘ri ({resultStats.pct}%)
                </h2>
                <p className="text-sm text-slate-600">
                  Taxminiy natija: <strong className="font-mono tabular-nums text-[#10203A]">{resultStats.outOf40}/40 ball</strong>.
                  Xato qilingan savollar avtomatik ravishda 3–7–14 kunlik Xatolar savatchasiga qo‘shildi.
                </p>
              </div>
              <div className="flex flex-wrap gap-2 shrink-0">
                <button
                  type="button"
                  onClick={() => startExam(activePreset)}
                  className="btn-primary-soft h-11 px-5 rounded-xl text-sm font-bold inline-flex items-center gap-2 cursor-pointer"
                >
                  <RotateCcw className="w-4 h-4" />
                  <span>Qayta topshirish</span>
                </button>
                <button
                  type="button"
                  onClick={onExit}
                  className="btn-secondary-soft h-11 px-5 rounded-xl text-sm font-bold cursor-pointer"
                >
                  Mashqqa qaytish
                </button>
              </div>
            </div>

            {/* Per-Subject Breakdown */}
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              {(['matematika', 'mantiq', 'ingliz_tili'] as Subject[]).map((subj) => {
                const st = resultStats.bySubj[subj];
                if (st.total === 0) return null;
                const sPct = Math.round((st.ok / st.total) * 100);
                return (
                  <div
                    key={subj}
                    className="rounded-2xl bg-[#F5F9FF] border border-[#DCE7F7] p-4 flex items-center justify-between"
                  >
                    <div>
                      <div className="text-xs font-semibold text-[#425470]">
                        {SUBJECT_LABELS[subj]}
                      </div>
                      <div className="font-mono text-lg font-bold text-[#0F2140] tabular-nums">
                        {st.ok} / {st.total}
                      </div>
                    </div>
                    <span
                      className={`font-mono text-sm font-bold px-2.5 py-1 rounded-lg ${
                        sPct >= 70
                          ? 'bg-[#ECFDF5] text-[#059669]'
                          : 'bg-[#FFF7ED] text-[#C2410C]'
                      }`}
                    >
                      {sPct}%
                    </span>
                  </div>
                );
              })}
            </div>

            {/* Automatic Certificate Unlock Banner (>= 70%) */}
            {earnedCertificate ? (
              <div className="surface-championship rounded-2xl p-5 sm:p-6 text-white flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                <div className="flex items-center gap-4">
                  <div className="w-12 h-12 rounded-2xl bg-gradient-to-br from-[#FBBF24] to-[#D97706] flex items-center justify-center shrink-0 shadow-md">
                    <Award className="w-6 h-6 text-[#0F2140]" />
                  </div>
                  <div>
                    <div className="text-xs font-bold text-[#FDE047]">
                      Tabriklaymiz! 70% chegaradan o‘tdingiz
                    </div>
                    <div className="font-display text-lg font-extrabold">
                      Shaxsiy Faxriy Sertifikatingiz tayyor!
                    </div>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setShowCertificate(true)}
                  className="btn-gold-soft h-11 px-6 rounded-xl text-sm font-bold inline-flex items-center justify-center gap-2 cursor-pointer whitespace-nowrap shrink-0"
                >
                  <Award className="w-4 h-4" />
                  <span>🎓 Shaxsiy Sertifikatni yuklab olish</span>
                </button>
              </div>
            ) : (
              <div className="rounded-2xl bg-[#FFFBEB] border border-[#FDE68A] p-4 text-xs sm:text-sm text-[#92400E] flex items-center gap-3">
                <Award className="w-5 h-5 text-[#D97706] shrink-0" />
                <span>
                  Shaxsiy Faxriy Sertifikat olish uchun kamida <strong>70%</strong> natija ko‘rsating
                  (sizga yana <strong>{Math.max(1, Math.ceil(resultStats.total * 0.7) - resultStats.correct)} ta</strong> to‘g‘ri javob kerak).
                </span>
              </div>
            )}
          </div>
        </div>

        <CertificateModal
          open={showCertificate}
          data={{
            studentName,
            achievementTitle: examTitle,
            scoreLabel: `${resultStats.correct}/${resultStats.total} to‘g‘ri`,
            percent: resultStats.pct,
          }}
          isPremium={isPremium}
          onOpenSubscription={onOpenSubscription}
          onClose={() => setShowCertificate(false)}
        />

        {/* Review list */}
        <div className="card-soft rounded-2xl p-5 sm:p-6 space-y-4">
          <h3 className="font-display text-lg font-bold text-[#10203A]">
            Batafsil titul varaqasi tekshiruvi
          </h3>
          <div className="divide-y divide-[#DDE6F2]">
            {examQuestions.map((q, idx) => {
              const sel = answers[idx];
              const ok = sel === q.correctIndex;
              return (
                <div key={q.id} className="py-4 space-y-2">
                  <div className="flex items-start justify-between gap-3">
                    <div className="flex items-start gap-2.5">
                      {ok ? (
                        <CheckCircle2 className="w-5 h-5 text-emerald-600 shrink-0 mt-0.5" />
                      ) : (
                        <XCircle className="w-5 h-5 text-red-600 shrink-0 mt-0.5" />
                      )}
                      <div>
                        <div className="text-xs font-semibold text-slate-500 font-mono tabular-nums">
                          Savol #{String(idx + 1).padStart(2, '0')} · {IRT_META[getQuestionIrtLevel(q.difficulty)].shortLabel}
                        </div>
                        <p className="text-sm font-medium text-[#10203A] mt-0.5">{q.prompt}</p>
                      </div>
                    </div>
                  </div>
                  <div className="pl-7 text-xs space-y-1">
                    <div className="text-slate-600">
                      Siz belgiladingiz:{' '}
                      <strong className={ok ? 'text-emerald-700' : 'text-red-700'}>
                        {sel !== undefined ? `${OPTION_LETTERS[sel]}) ${q.options[sel]}` : 'Bo‘yalmagan'}
                      </strong>
                      {!ok && (
                        <>
                          {' '}· To‘g‘ri javob:{' '}
                          <strong className="text-emerald-700">
                            {OPTION_LETTERS[q.correctIndex]}) {q.options[q.correctIndex]}
                          </strong>
                        </>
                      )}
                    </div>
                    <p className="text-slate-600 leading-relaxed">{q.explanation}</p>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      </div>
    );
  }

  // Active Exam Split View
  const omrSheetContent = (
    <div className="space-y-4">
      <div className="flex items-center justify-between border-b border-[#DDE6F2] pb-3">
        <div>
          <h3 className="font-display font-bold text-sm text-[#0F2140]">
            Imtihon javoblar varaqasi
          </h3>
          <div className="text-[11px] text-slate-500 tabular-nums mt-0.5">
            Belgilangan: {answeredCount} / {examQuestions.length}
          </div>
        </div>
        <div className="font-mono text-xs font-semibold text-slate-500">A · B · C · D</div>
      </div>

      <div className="max-h-[440px] overflow-y-auto pr-1 space-y-1">
        {examQuestions.map((q, idx) => {
          const isCurrent = idx === currentIdx;
          const selected = answers[idx];
          const isFlagged = Boolean(flagged[idx]);

          return (
            <div
              key={q.id}
              onClick={() => goToIndex(idx)}
              className={`flex items-center justify-between px-2 py-1.5 rounded-lg cursor-pointer transition-colors ${
                isCurrent ? 'bg-[#EFF6FF] ring-1 ring-[#BFDBFE]' : 'hover:bg-slate-50'
              }`}
            >
              <div className="flex items-center gap-1.5 w-11 shrink-0">
                <span className="font-mono text-xs font-bold tabular-nums text-[#10203A]">
                  {String(idx + 1).padStart(2, '0')}
                </span>
                {isFlagged && <Flag className="w-3 h-3 text-amber-500 fill-amber-500" />}
              </div>
              <div className="flex items-center gap-2">
                {OPTION_LETTERS.map((letter, optIdx) => {
                  const filled = selected === optIdx;
                  return (
                    <button
                      key={letter}
                      type="button"
                      aria-label={`Savol ${idx + 1} variant ${letter}`}
                      onClick={(e) => {
                        e.stopPropagation();
                        goToIndex(idx);
                        toggleBubble(idx, optIdx);
                      }}
                      className={`w-7 h-7 rounded-full border-2 font-mono text-[11px] font-bold transition-all cursor-pointer flex items-center justify-center ${
                        filled
                          ? 'bg-[#10203A] border-[#10203A] text-white shadow-inner scale-95'
                          : 'bg-white border-slate-300 text-slate-500 hover:border-[#2563EB]'
                      }`}
                    >
                      {letter}
                    </button>
                  );
                })}
              </div>
            </div>
          );
        })}
      </div>

      <button
        type="button"
        disabled={submitting}
        onClick={() => void handleSubmitExam()}
        className="w-full h-11 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-sm font-semibold inline-flex items-center justify-center gap-2 cursor-pointer disabled:opacity-60"
      >
        <Send className="w-4 h-4" />
        <span>{submitting ? 'Tekshirilmoqda...' : 'Titul varaqasini topshirish'}</span>
      </button>
    </div>
  );

  return (
    <ContentProtectionGuard>
    <div className="space-y-4">
      {/* Top Calm Exam Bar */}
      <div className="card-soft rounded-2xl px-4 py-3 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <span className="font-mono text-sm font-bold text-[#10203A] tabular-nums">
            {currentIdx + 1} / {examQuestions.length}
          </span>
          <span className="text-slate-300">·</span>
          <span className="text-xs font-medium text-slate-600 tabular-nums">
            Belgilangan: {answeredCount}
          </span>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => setHideTimer((v) => !v)}
            className="h-9 px-3 rounded-lg border border-[#DDE6F2] bg-[#F8FAFD] text-xs font-semibold text-[#10203A] inline-flex items-center gap-1.5 cursor-pointer"
            title="Anti-stress: vaqtni yashirish/ko‘rsatish"
          >
            <Clock className="w-3.5 h-3.5 text-[#2563EB]" />
            <span className="font-mono tabular-nums">
              {hideTimer ? 'Yashirin' : formatTimer(secondsLeft)}
            </span>
            {hideTimer ? <Eye className="w-3.5 h-3.5 text-slate-400" /> : <EyeOff className="w-3.5 h-3.5 text-slate-400" />}
          </button>

          <button
            type="button"
            onClick={() => setShowMobileSheet((v) => !v)}
            className="lg:hidden h-9 px-3 rounded-lg bg-[#10203A] text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
          >
            <Grid2X2 className="w-3.5 h-3.5" />
            Varaqa ({answeredCount}/{examQuestions.length})
          </button>
        </div>
      </div>

      {/* Main Split Workspace */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
        <div className="lg:col-span-8 space-y-4">
          {currentQ && (
            <div className="card-soft rounded-2xl p-5 sm:p-7 space-y-5">
              <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-500">
                <span className="font-semibold text-[#10203A]">
                  {currentQ.topic} · {IRT_META[getQuestionIrtLevel(currentQ.difficulty)].label}
                </span>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setFlagged((prev) => ({ ...prev, [currentIdx]: !prev[currentIdx] }))}
                    className={`h-8 px-2.5 rounded-lg border text-xs font-semibold inline-flex items-center gap-1 cursor-pointer ${
                      flagged[currentIdx]
                        ? 'bg-amber-50 border-amber-300 text-amber-800'
                        : 'bg-white border-[#DDE6F2] text-slate-600 hover:bg-slate-50'
                    }`}
                  >
                    <Flag className="w-3.5 h-3.5" />
                    Belgilash
                  </button>
                  <button
                    type="button"
                    onClick={() => setShowScratchpad((v) => !v)}
                    className={`h-8 px-2.5 rounded-lg border text-xs font-semibold inline-flex items-center gap-1 cursor-pointer ${
                      showScratchpad
                        ? 'bg-[#EFF6FF] border-[#2563EB] text-[#1D4ED8]'
                        : 'bg-white border-[#DDE6F2] text-slate-600 hover:bg-slate-50'
                    }`}
                  >
                    <PenTool className="w-3.5 h-3.5" />
                    Qoralama
                  </button>
                  <button
                    type="button"
                    onClick={() => setReportTarget(currentQ)}
                    className="h-8 px-2.5 rounded-lg border border-[#DDE6F2] bg-white text-slate-600 hover:bg-amber-50 hover:text-amber-800 text-xs font-semibold inline-flex items-center gap-1 cursor-pointer"
                    title="Savolda xatolik bor"
                  >
                    <AlertTriangle className="w-3.5 h-3.5" />
                    <span className="hidden sm:inline">Xatolik</span>
                  </button>
                </div>
              </div>

              <h3 className="font-display text-lg sm:text-xl font-bold text-[#10203A] leading-relaxed whitespace-pre-line">
                {currentQ.prompt}
              </h3>

              <QuestionVisual
                svg={currentQ.imageSvg}
                dataUrl={currentQ.imageDataUrl}
                alt={`Savol ${currentIdx + 1} rasmi`}
              />

              {(() => {
                const hasOptVisuals = Boolean(
                  currentQ.optionSvgs?.some((s) => Boolean(s && s.trim())) ||
                    currentQ.optionImages?.some((s) => Boolean(s && s.trim())),
                );
                return (
                  <div className={hasOptVisuals ? 'grid grid-cols-1 sm:grid-cols-2 gap-2.5' : 'space-y-2.5'}>
                    {currentQ.options.map((opt, optIdx) => {
                      const selected = answers[currentIdx] === optIdx;
                      const optSvg = currentQ.optionSvgs?.[optIdx];
                      const optImg = currentQ.optionImages?.[optIdx];
                      return (
                        <button
                          key={optIdx}
                          type="button"
                          onClick={() => toggleBubble(currentIdx, optIdx)}
                          className={`w-full text-left rounded-xl border p-3.5 sm:p-4 flex items-start gap-3.5 transition-all cursor-pointer ${
                            selected
                              ? 'bg-[#10203A] border-[#10203A] text-white'
                              : 'bg-white border-[#DDE6F2] text-[#10203A] hover:border-[#2563EB]'
                          }`}
                        >
                          <span
                            className={`w-8 h-8 rounded-full border-2 font-mono text-xs font-bold shrink-0 flex items-center justify-center ${
                              selected
                                ? 'bg-white border-white text-[#10203A]'
                                : 'border-slate-300 text-slate-600'
                            }`}
                          >
                            {OPTION_LETTERS[optIdx]}
                          </span>
                          <div className="flex-1 min-w-0 space-y-2">
                            {opt && (
                              <span className="block text-sm sm:text-base font-medium leading-snug">
                                {opt}
                              </span>
                            )}
                            {(optSvg || optImg) && (
                              <QuestionVisual
                                svg={optSvg}
                                dataUrl={optImg}
                                compact
                                alt={`Variant ${OPTION_LETTERS[optIdx]} rasmi`}
                              />
                            )}
                          </div>
                        </button>
                      );
                    })}
                  </div>
                );
              })()}

              <div className="flex items-center justify-between pt-3 border-t border-[#DDE6F2]">
                <button
                  type="button"
                  disabled={currentIdx === 0}
                  onClick={() => goToIndex(currentIdx - 1)}
                  className="h-10 px-4 rounded-xl border border-[#DDE6F2] text-xs font-semibold text-[#10203A] inline-flex items-center gap-1.5 disabled:opacity-40 cursor-pointer"
                >
                  <ArrowLeft className="w-4 h-4" />
                  Oldingi
                </button>
                <div className="text-[11px] text-slate-500 hidden sm:block">
                  Klaviatura: <span className="font-mono">1–4</span> / <span className="font-mono">A–D</span> · <span className="font-mono">← →</span>
                </div>
                {currentIdx < examQuestions.length - 1 ? (
                  <button
                    type="button"
                    onClick={() => goToIndex(currentIdx + 1)}
                    className="h-10 px-4 rounded-xl bg-[#2563EB] hover:bg-[#1D4ED8] text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
                  >
                    Keyingi
                    <ArrowRight className="w-4 h-4" />
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={() => void handleSubmitExam()}
                    disabled={submitting}
                    className="h-10 px-4 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
                  >
                    Yakunlash
                    <Send className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>
            </div>
          )}

          {showScratchpad && currentQ && (
            <ScratchpadCanvas questionKey={currentQ.id} />
          )}
        </div>

        {/* Desktop Sticky OMR Answer Sheet */}
        <aside className="hidden lg:block lg:col-span-4 card-soft rounded-2xl p-5 sticky top-24">
          {omrSheetContent}
        </aside>
      </div>

      {/* Mobile OMR Sheet Drawer */}
      {showMobileSheet && (
        <div className="fixed inset-0 z-50 lg:hidden bg-[#10203A]/50 flex items-end">
          <div className="bg-white w-full rounded-t-3xl p-5 border-t border-[#DDE6F2] max-h-[82vh] overflow-y-auto">
            <div className="flex justify-end mb-2">
              <button
                type="button"
                onClick={() => setShowMobileSheet(false)}
                className="text-xs font-semibold text-slate-600 px-3 py-1 rounded-lg bg-slate-100"
              >
                Yopish
              </button>
            </div>
            {omrSheetContent}
          </div>
        </div>
      )}

      {reportTarget && (
        <QuestionReportModal
          question={reportTarget}
          onClose={() => setReportTarget(null)}
          onSubmit={onReportQuestion}
        />
      )}
    </div>
    </ContentProtectionGuard>
  );
}
