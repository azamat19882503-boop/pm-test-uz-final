import { useEffect, useMemo, useState } from 'react';
import {
  Download,
  Eye,
  FileText,
  Lock,
  Printer,
  SlidersHorizontal,
  X,
} from 'lucide-react';
import type { Question, Subject } from '../types.ts';
import { SUBJECT_LABELS } from '../lib/gamification.ts';
import { PREMIUM_FEATURES, type PremiumFeatureInfo } from '../lib/accessControl.ts';
import { QuestionVisual } from './QuestionVisual.tsx';
import { PremiumBadge } from './PremiumBadge.tsx';

export type PrintDocId =
  | 'handbook_36'
  | 'workbook_v1'
  | 'workbook_v2'
  | 'workbook_v3'
  | 'omr_40'
  | 'custom';

const LETTERS = ['A', 'B', 'C', 'D'] as const;

interface PrintCardMeta {
  id: Exclude<PrintDocId, 'custom' | 'omr_40'>;
  eyebrow: string;
  title: string;
  description: string;
  meta: string;
}

const PDF_CARDS: PrintCardMeta[] = [
  {
    id: 'handbook_36',
    eyebrow: 'Asosiy qo‘llanma · 9 sahifa',
    title: '36 Haftalik Yakuniy Bilimlar va Formulalar Qo‘llanmasi',
    description:
      '16 ta C-toifa matematika formulasi, tanqidiy fikrlash, muammoli masalalar, B1 ingliz tili va javoblar varaqasi tartibi.',
    meta: '9 sahifa · A4 · Oflayn o‘qish va chop etish',
  },
  {
    id: 'workbook_v1',
    eyebrow: 'Nazorat daftarchasi · 8 sahifa',
    title: 'Tezkor Test–Nazorat Daftarchasi (1-Variant)',
    description:
      '30 ta nazorat savoli, imtihon javoblar varaqasi va batafsil yechim algoritmlari.',
    meta: '8 sahifa · A4 · 30 savol + javob varaqasi + yechim',
  },
  {
    id: 'workbook_v2',
    eyebrow: 'Nazorat daftarchasi · 7 sahifa',
    title: 'Tezkor Test–Nazorat Daftarchasi (2-Variant)',
    description:
      '30 ta savol (16 matematika, 5 tanqidiy fikrlash, 4 muammoli masalalar, 5 B1 ingliz tili) + javob kaliti.',
    meta: '7 sahifa · A4 · 30 savol + kalit',
  },
  {
    id: 'workbook_v3',
    eyebrow: 'Nazorat daftarchasi · 7 sahifa',
    title: 'Tezkor Test–Nazorat Daftarchasi (3-Variant)',
    description:
      '30 ta yakuniy nazorat savoli, qog‘oz javoblar varaqasi va qisqa yechim jadvali.',
    meta: '7 sahifa · A4 · 30 savol + qisqa yechim jadvali',
  },
];

const HANDBOOK_FORMULA_SUMMARY = [
  { group: 'C-Toifa Matematika', formula: 'Poyezd va ko‘prik: S = L_poyezd + L_ko‘prik,  t = S / V  (1 m/s = 3.6 km/soat)' },
  { group: 'C-Toifa Matematika', formula: 'Teng masofada o‘rtacha tezlik: V_o‘rt = (2 × V1 × V2) / (V1 + V2)' },
  { group: 'C-Toifa Matematika', formula: 'Daryo oqimi: V_bo‘ylab = V_k + V_o  |  V_qarshi = V_k - V_o  |  V_o = (V_b - V_q) / 2' },
  { group: 'C-Toifa Matematika', formula: 'Birgalikda ish: t_umumiy = (t1 × t2) / (t1 + t2)' },
  { group: 'C-Toifa Matematika', formula: 'Aralashma: Modda = Massa × (Foiz / 100),  Yangi % = (Modda / Jami) × 100%' },
  { group: 'C-Toifa Matematika', formula: 'Ketma-ket x% oshib x% tushsa: har doim (x² / 100)% ga kamayadi' },
  { group: 'C-Toifa Matematika', formula: 'Bo‘yalgan kub (N³): 3-tomon = 8 | 2-tomon = 12(N-2) | 1-tomon = 6(N-2)² | 0-tomon = (N-2)³' },
  { group: 'C-Toifa Matematika', formula: 'Qo‘l siqishish = N(N-1)/2   |   Diagonal = N(N-3)/2' },
  { group: 'C-Toifa Matematika', formula: 'Gauss yig‘indisi: S = (Birinchi + Oxirgi) × N / 2' },
  { group: 'C-Toifa Matematika', formula: 'EKUB(a, b) × EKUK(a, b) = a × b' },
  { group: 'C-Toifa Matematika', formula: 'Soat strelkalari burchagi: |30H - 5.5M| (180° dan katta bo‘lsa 360° dan ayiring)' },
  { group: 'C-Toifa Matematika', formula: 'Yosh farqi o‘zgarmas: k yil o‘tsa yig‘indi (odamlar soni × k) ga oshadi' },
  { group: 'C-Toifa Matematika', formula: 'Qarama-qarshi: t = S/(V1+V2)   |   Quvib yetish: t = S/(V1-V2)' },
  { group: 'C-Toifa Matematika', formula: 'Masshtab: Perimetr × k  |  Yuza × k²  |  Hajm × k³' },
  { group: 'C-Toifa Matematika', formula: 'Kesish va oraliq: Oraliqlar = Nuqtalar - 1  (zina, ustun, daraxt)' },
  { group: 'C-Toifa Matematika', formula: 'Eyler-Venn: Jami = A + B - (A ∩ B)' },
];

const LOGIC_RULES_SUMMARY = [
  'Dirixle tamoyili: Eng omadsiz holatni hisoblab, oxirida +1 qo‘shing.',
  'Oxiridan boshiga yechish: Oxirgi sondan teskari amallar (+↔-, ×↔:) bilan qayting.',
  'Pallali tarozi: Soxta tangani topishda tangalarni 3 teng guruhga bo‘ling (3^k).',
  'Rostgo‘y va yolg‘onchi: Bir-biriga zid 2 gapdan biri rost, ikkinchisi yolg‘on.',
  'Jadval usuli: Bog‘lash masalalarida har qator va ustunda faqat bitta (✓) bo‘ladi.',
  'Invariant: Har qadamda yig‘indi juftligi yoki qoldiq o‘zgarmay qolishini tekshiring.',
];

const GRAMMAR_RULES_SUMMARY = [
  'Present Perfect (have/has + V3) vs Past Simple (V2 / yesterday, ago, last week).',
  'Passive Voice: be (am/is/are/was/were/will be) + V3.',
  'First Conditional: If + Present Simple, will + V1 (If dan keyin will kelmaydi!).',
  'Second Conditional: If + Past Simple (were), would + V1.',
  'Tag Questions: Tasdiq gap → inkor dum; Inkor gap → tasdiq dum.',
  'Relative Clauses: who (odam), which (narsa), where (joy), whose (egalik).',
  'Inversion: Never / Rarely / Not only + yordamchi fe’l + ega + fe’l.',
];

function selectWorkbookQuestions(questions: Question[], variant: 1 | 2 | 3): Question[] {
  const pub = questions.filter((q) => q.status === 'published' || !q.status);
  if (pub.length === 0) return [];
  const shift = (variant - 1) * 11;
  const rotate = (arr: Question[], s: number) => {
    if (arr.length <= 1) return arr;
    const n = ((s % arr.length) + arr.length) % arr.length;
    return [...arr.slice(n), ...arr.slice(0, n)];
  };

  const math = rotate(
    pub.filter((q) => q.subject === 'matematika'),
    shift,
  );
  const logic = rotate(
    pub.filter((q) => q.subject === 'mantiq'),
    shift,
  );
  const eng = rotate(
    pub.filter((q) => q.subject === 'ingliz_tili'),
    shift,
  );

  const chosen: Question[] = [];
  const used = new Set<string>();
  const take = (src: Question[], target: number) => {
    for (const q of src) {
      if (chosen.length >= target) break;
      if (!used.has(q.id)) {
        used.add(q.id);
        chosen.push(q);
      }
    }
  };

  // Match the exact distribution: 16 Math + 9 Logic (5 Critical Thinking + 4 Problem Solving) + 5 B1 English
  take(math, 16);
  take(logic, 25);
  take(eng, 30);
  take(rotate(pub, shift), 30);

  let i = 0;
  while (chosen.length < 30 && pub.length > 0) {
    chosen.push(pub[(i + shift) % pub.length]);
    i += 1;
  }

  return chosen.slice(0, 30);
}

function BubbleGrid({ totalRows }: { totalRows: number }) {
  const half = Math.ceil(totalRows / 2);
  const left = Array.from({ length: half }, (_, i) => i + 1);
  const right = Array.from({ length: totalRows - half }, (_, i) => half + i + 1);

  const renderCol = (rows: number[]) => (
    <div className="space-y-1.5">
      <div className="grid grid-cols-[36px_repeat(4,1fr)] items-center text-[10px] font-bold text-slate-600 pb-1 border-b border-slate-300 text-center">
        <span>№</span>
        <span>A</span>
        <span>B</span>
        <span>C</span>
        <span>D</span>
      </div>
      {rows.map((num) => (
        <div
          key={num}
          className={`break-inside-avoid grid grid-cols-[36px_repeat(4,1fr)] items-center py-0.5 rounded print:bg-white ${
            num % 2 === 0 ? 'bg-slate-50/90' : ''
          }`}
        >
          <span className="font-mono text-xs font-bold text-[#0F2140] print:text-black text-center">
            {String(num).padStart(2, '0')}
          </span>
          {LETTERS.map((letter) => (
            <div key={letter} className="flex justify-center">
              <span className="w-6 h-6 rounded-full border-[1.75px] border-[#0F2140] print:border-black text-[9px] font-mono font-bold text-slate-500 print:text-black flex items-center justify-center">
                {letter}
              </span>
            </div>
          ))}
        </div>
      ))}
    </div>
  );

  return (
    <div className="grid grid-cols-1 sm:grid-cols-2 gap-6 sm:gap-8">
      {renderCol(left)}
      {right.length > 0 && renderCol(right)}
    </div>
  );
}

interface PrintPreviewModalProps {
  docId: PrintDocId | null;
  questions: Question[];
  autoPrint?: boolean;
  onClose: () => void;
}

export function PrintPreviewModal({
  docId,
  questions,
  autoPrint = false,
  onClose,
}: PrintPreviewModalProps) {
  const [customTitle, setCustomTitle] = useState('Prezident maktabi — Shaxsiy sinov testi');
  const [groupName, setGroupName] = useState('4-sinf tayyorlov guruhi');
  const [subject, setSubject] = useState<Subject | 'aralash'>('aralash');
  const [count, setCount] = useState<number>(20);
  const [includeSheet, setIncludeSheet] = useState(true);
  const [includeAnswerKey, setIncludeAnswerKey] = useState(true);

  useEffect(() => {
    if (!docId || !autoPrint) return;
    const t = window.setTimeout(() => {
      window.print();
    }, 320);
    return () => window.clearTimeout(t);
  }, [docId, autoPrint]);

  const v1 = useMemo(() => selectWorkbookQuestions(questions, 1), [questions]);
  const v2 = useMemo(() => selectWorkbookQuestions(questions, 2), [questions]);
  const v3 = useMemo(() => selectWorkbookQuestions(questions, 3), [questions]);

  const customQuestions = useMemo(() => {
    const published = questions.filter((q) => q.status === 'published' || !q.status);
    const filtered =
      subject === 'aralash' ? published : published.filter((q) => q.subject === subject);
    return filtered.slice(0, count);
  }, [questions, subject, count]);

  if (!docId) return null;

  const isCustom = docId === 'custom';
  const isHandbook = docId === 'handbook_36';
  const isOmrBlank = docId === 'omr_40';
  const cardMeta =
    isCustom || isOmrBlank ? null : PDF_CARDS.find((d) => d.id === docId) || PDF_CARDS[0];

  const headerTitle = isCustom
    ? customTitle
    : isOmrBlank
      ? '40 talik rasmiy Imtihon javoblar varaqasi'
      : cardMeta!.title;
  const headerMeta = isCustom
    ? `${customQuestions.length} ta savol · Fan: ${subject === 'aralash' ? 'Aralash' : SUBJECT_LABELS[subject]} · ${groupName}`
    : isOmrBlank
      ? '1 sahifa · A4 · 40 ta savol uchun'
      : cardMeta!.meta;

  const activeQuestions =
    docId === 'workbook_v1'
      ? v1
      : docId === 'workbook_v2'
        ? v2
        : docId === 'workbook_v3'
          ? v3
          : customQuestions;

  const showAnswerSheet =
    isOmrBlank ||
    docId === 'workbook_v1' ||
    docId === 'workbook_v3' ||
    (isCustom && includeSheet && activeQuestions.length > 0);
  const showAnswerKey =
    !isOmrBlank && !isHandbook && activeQuestions.length > 0 && (!isCustom || includeAnswerKey);
  const showSolutionsTable = docId === 'workbook_v1' || docId === 'workbook_v3';

  return (
    <div className="print-modal-root fixed inset-0 z-50 bg-[#0F2140]/70 backdrop-blur-xs overflow-y-auto p-3 sm:p-6">
      <div className="max-w-4xl mx-auto bg-white rounded-3xl border border-[#D6E4F7] shadow-2xl overflow-hidden">
        {/* Sticky modal toolbar */}
        <div className="no-print sticky top-0 z-10 px-5 sm:px-7 py-4 border-b border-[#E2ECF8] bg-white/95 backdrop-blur-md flex flex-wrap items-center justify-between gap-3">
          <div className="min-w-0">
            <h2 className="font-display text-base sm:text-lg font-extrabold text-[#0F2140] truncate">
              {isCustom ? 'Shaxsiy PDF daftarcha tuzish' : headerTitle}
            </h2>
            <p className="text-xs text-[#425470]">
              Chop etish oynasida «PDF sifatida saqlash» yoki printeringizni tanlang.
            </p>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => window.print()}
              className="btn-primary-soft h-10 px-5 rounded-xl text-xs sm:text-sm font-bold inline-flex items-center gap-2 cursor-pointer"
            >
              <Printer className="w-4 h-4" />
              <span>Chop etish / PDF saqlash</span>
            </button>
            <button
              type="button"
              onClick={onClose}
              aria-label="Yopish"
              className="h-10 w-10 rounded-xl border border-[#D6E4F7] bg-white hover:bg-slate-100 flex items-center justify-center cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Customizer strip */}
        {isCustom && (
          <div className="no-print px-5 sm:px-7 py-4 border-b border-[#E2ECF8] grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 bg-[#F8FAFD]">
            <label className="space-y-1 text-xs font-semibold text-slate-600">
              <span>Sarlavha</span>
              <input
                type="text"
                value={customTitle}
                onChange={(e) => setCustomTitle(e.target.value)}
                className="w-full h-9 px-3 rounded-lg border border-[#DDE6F2] bg-white text-xs text-[#0F2140]"
              />
            </label>
            <label className="space-y-1 text-xs font-semibold text-slate-600">
              <span>Guruh / Sinf</span>
              <input
                type="text"
                value={groupName}
                onChange={(e) => setGroupName(e.target.value)}
                className="w-full h-9 px-3 rounded-lg border border-[#DDE6F2] bg-white text-xs text-[#0F2140]"
              />
            </label>
            <label className="space-y-1 text-xs font-semibold text-slate-600">
              <span>Fan</span>
              <select
                value={subject}
                onChange={(e) => setSubject(e.target.value as Subject | 'aralash')}
                className="w-full h-9 px-2.5 rounded-lg border border-[#DDE6F2] bg-white text-xs text-[#0F2140]"
              >
                <option value="aralash">Aralash (barcha fanlar)</option>
                <option value="matematika">Matematika</option>
                <option value="mantiq">Tanqidiy fikrlash</option>
                <option value="ingliz_tili">Ingliz tili</option>
              </select>
            </label>
            <label className="space-y-1 text-xs font-semibold text-slate-600">
              <span>Savollar soni</span>
              <select
                value={count}
                onChange={(e) => setCount(Number(e.target.value))}
                className="w-full h-9 px-2.5 rounded-lg border border-[#DDE6F2] bg-white text-xs text-[#0F2140]"
              >
                <option value={10}>10 ta savol</option>
                <option value={20}>20 ta savol</option>
                <option value={30}>30 ta savol</option>
                <option value={40}>40 ta savol</option>
              </select>
            </label>
            <div className="sm:col-span-2 lg:col-span-4 flex flex-wrap items-center gap-6 pt-1 text-xs font-semibold text-slate-700">
              <label className="inline-flex items-center gap-2 cursor-pointer">
                <input
                  type="checkbox"
                  checked={includeSheet}
                  onChange={(e) => setIncludeSheet(e.target.checked)}
                  className="accent-[#2563EB]"
                />
                <span>Imtihon javoblar varaqasini qo‘shish</span>
              </label>
              <label className="inline-flex items-center gap-2 cursor-pointer">
                <input
                  type="checkbox"
                  checked={includeAnswerKey}
                  onChange={(e) => setIncludeAnswerKey(e.target.checked)}
                  className="accent-[#2563EB]"
                />
                <span>Ustoz va ota-ona uchun javob kalitini qo‘shish</span>
              </label>
            </div>
          </div>
        )}

        {/* Printable A4 Sheet */}
        <div className="printable-exam-area p-6 sm:p-10 text-[#0F2140] print:text-black bg-white space-y-6 sm:space-y-8">
          <div className="break-inside-avoid border-2 border-[#0F2140] print:border-black rounded-2xl p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4 print:bg-white">
            <div>
              <div className="text-[11px] font-bold uppercase tracking-wider text-[#2563EB] print:text-black">
                PM-Ustoz · Prezident Maktabiga Tayyorlov Platformasi
              </div>
              <h1 className="font-display text-xl sm:text-2xl font-extrabold mt-0.5 print:text-black">
                {headerTitle}
              </h1>
              <p className="text-xs text-slate-600 print:text-black mt-1">{headerMeta}</p>
            </div>
            <div className="text-xs space-y-1.5 min-w-[210px] print:text-black">
              <div className="border-b border-slate-400 print:border-black pb-0.5">F.I.Sh.: ________________________</div>
              <div className="border-b border-slate-400 print:border-black pb-0.5">Maktab / Sinf: _________________</div>
              <div className="border-b border-slate-400 print:border-black pb-0.5">Sana: _____ / _____ / 202__</div>
            </div>
          </div>

          {/* 36-Week Handbook Printable Content */}
          {isHandbook && (
            <div className="space-y-6">
              <div className="space-y-2.5">
                <h2 className="font-display text-base font-extrabold text-[#1E3A8A] border-b-2 border-[#1E3A8A] pb-1">
                  I. C-TOIFA MATEMATIKA FORMULALARI (16 TA)
                </h2>
                <div className="grid grid-cols-1 gap-1.5">
                  {HANDBOOK_FORMULA_SUMMARY.map((item, idx) => (
                    <div
                      key={idx}
                      className="break-inside-avoid rounded-lg bg-[#F8FAFC] border border-slate-200 px-3 py-2 text-xs font-mono text-[#0F2140]"
                    >
                      <strong className="mr-1.5">{idx + 1}.</strong>
                      {item.formula}
                    </div>
                  ))}
                </div>
              </div>

              <div className="space-y-2.5 break-inside-avoid">
                <h2 className="font-display text-base font-extrabold text-[#1E3A8A] border-b-2 border-[#1E3A8A] pb-1">
                  II. TANQIDIY FIKRLASH VA MUAMMOLI MASALALAR
                </h2>
                <ul className="space-y-1.5 text-xs text-slate-800 list-disc pl-5">
                  {LOGIC_RULES_SUMMARY.map((rule, idx) => (
                    <li key={idx}>{rule}</li>
                  ))}
                </ul>
              </div>

              <div className="space-y-2.5 break-inside-avoid">
                <h2 className="font-display text-base font-extrabold text-[#1E3A8A] border-b-2 border-[#1E3A8A] pb-1">
                  III. B1 INGLIZ TILI GRAMMATIKASI
                </h2>
                <ul className="space-y-1.5 text-xs text-slate-800 list-disc pl-5">
                  {GRAMMAR_RULES_SUMMARY.map((rule, idx) => (
                    <li key={idx}>{rule}</li>
                  ))}
                </ul>
              </div>

              <div className="break-inside-avoid rounded-xl bg-slate-50 border border-slate-300 p-4 text-xs">
                <div className="font-bold text-[#0F2140] mb-1">
                  IV. Imtihon javoblar varaqasini to‘ldirish tartibi:
                </div>
                <p className="text-slate-700 leading-relaxed">
                  Har bir savol uchun faqat BITTA doirachani qora yoki to‘q ko‘k ruchka bilan to‘liq
                  bo‘yang. Xato bo‘lsa ustidan chizib, keyingi savol tartib raqamini tekshiring.
                </p>
              </div>
            </div>
          )}

          {/* Official 40-row Blank Sheet */}
          {isOmrBlank && (
            <div className="space-y-6">
              <div className="bg-slate-50 border border-slate-300 rounded-xl p-4 text-xs leading-relaxed">
                <div className="font-bold text-[#0F2140] mb-1">To‘ldirish qoidasi:</div>
                <p className="text-slate-700">
                  Har bir savol uchun faqat BITTA javob doirachasini qora yoki to‘q ko‘k ruchka
                  yoki qalam bilan to‘liq bo‘yang.
                </p>
              </div>
              <div className="border-2 border-[#0F2140] rounded-2xl p-6">
                <BubbleGrid totalRows={40} />
              </div>
            </div>
          )}

          {/* Question Stack (Workbooks 1-3 or Custom PDF) */}
          {!isHandbook && !isOmrBlank && (
            <div className="space-y-4">
              <div className="grid grid-cols-1 gap-4">
                {activeQuestions.map((q, idx) => (
                  <div
                    key={`${docId}_${idx}_${q.id}`}
                    className="print-question-card break-inside-avoid border-b border-slate-300 print:border-black pb-3.5 space-y-2 print:bg-white"
                  >
                    <div className="flex items-start justify-between gap-3">
                      <p className="text-sm font-semibold text-[#0F2140] print:text-black leading-snug">
                        <span className="font-mono font-bold mr-1.5">{idx + 1}.</span>
                        {q.prompt}
                      </p>
                      <span className="text-[10px] font-semibold px-2 py-0.5 rounded border border-slate-200 print:border-black bg-slate-100 print:bg-white text-slate-600 print:text-black whitespace-nowrap shrink-0">
                        {SUBJECT_LABELS[q.subject]}
                      </span>
                    </div>

                    {(q.imageSvg || q.imageDataUrl) && (
                      <div className="break-inside-avoid pl-5 max-w-md">
                        <QuestionVisual
                          svg={q.imageSvg}
                          dataUrl={q.imageDataUrl}
                          alt={`${idx + 1}-savol chizmasi`}
                          compact
                          allowZoom={false}
                          className="print:border-black print:bg-white"
                        />
                      </div>
                    )}

                    <div className="grid grid-cols-2 gap-x-6 gap-y-1 pl-5 text-xs text-slate-800 print:text-black">
                      {q.options.map((opt, oi) => (
                        <div key={oi} className="break-inside-avoid">
                          <span className="font-mono font-bold mr-1">{LETTERS[oi]})</span>
                          {opt}
                        </div>
                      ))}
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* Embedded Bubble Answer Sheet */}
          {!isOmrBlank && showAnswerSheet && (
            <div className="break-before-page space-y-4">
              <div className="border-b-2 border-[#0F2140] pb-2 flex items-center justify-between">
                <h2 className="font-display text-lg font-extrabold">
                  IMTIHON JAVOBLAR VARAQASI ({activeQuestions.length} savol)
                </h2>
                <span className="text-xs text-slate-600">F.I.Sh.: ____________________</span>
              </div>
              <div className="border-2 border-[#0F2140] rounded-2xl p-6">
                <BubbleGrid totalRows={activeQuestions.length} />
              </div>
            </div>
          )}

          {/* Answer Key + Optional Concise Explanations */}
          {showAnswerKey && (
            <div className="break-before-page space-y-4">
              <div className="border-b-2 border-[#0F2140] pb-2">
                <h2 className="font-display text-lg font-extrabold">
                  JAVOBLAR KALITI ({activeQuestions.length} ta savol)
                </h2>
                <p className="text-xs text-slate-600">
                  Ota-onalar va ustozlar tekshirishi uchun to‘g‘ri javoblar jadvali
                </p>
              </div>
              <div className="grid grid-cols-3 sm:grid-cols-5 gap-2">
                {activeQuestions.map((q, idx) => (
                  <div
                    key={`${docId}_key_${idx}_${q.id}`}
                    className="break-inside-avoid border border-slate-300 print:border-black print:bg-white rounded-lg px-3 py-2 flex items-center justify-between text-xs"
                  >
                    <span className="font-mono font-bold text-slate-600 print:text-black">{idx + 1}.</span>
                    <span className="font-mono font-extrabold text-[#1D4ED8] print:text-black">
                      {LETTERS[q.correctIndex] || 'A'}
                    </span>
                  </div>
                ))}
              </div>

              {showSolutionsTable && (
                <div className="pt-4 space-y-2">
                  <h3 className="font-display text-sm font-extrabold text-[#0F2140]">
                    Qisqa yechimlar jadvali
                  </h3>
                  <div className="space-y-1.5">
                    {activeQuestions.map((q, idx) => (
                      <div
                        key={`${docId}_sol_${idx}_${q.id}`}
                        className="break-inside-avoid text-[11.5px] leading-snug border-b border-slate-100 pb-1.5"
                      >
                        <strong className="text-[#1E3A8A] mr-1">
                          {idx + 1}. ({LETTERS[q.correctIndex]})
                        </strong>
                        <span className="text-slate-700">
                          {q.explanation || q.options[q.correctIndex]}
                        </span>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

interface PrintLibrarySectionProps {
  questions: Question[];
  isPremium?: boolean;
  onOpenSubscription?: (info?: PremiumFeatureInfo) => void;
}

export function PrintLibrarySection({
  questions,
  isPremium = true,
  onOpenSubscription,
}: PrintLibrarySectionProps) {
  const [activeDoc, setActiveDoc] = useState<PrintDocId | null>(null);
  const [autoPrint, setAutoPrint] = useState(false);

  const openDoc = (docId: PrintDocId, shouldPrint: boolean) => {
    if (!isPremium) {
      onOpenSubscription?.(PREMIUM_FEATURES.print_library);
      return;
    }
    setAutoPrint(shouldPrint);
    setActiveDoc(docId);
  };

  return (
    <section id="pdf-library" className="space-y-5 scroll-mt-24">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <h2 className="font-display text-2xl sm:text-[26px] font-extrabold text-[#0F2140] tracking-tight">
              PDF Qo‘llanmalar va Daftarchalar
            </h2>
            {!isPremium && <PremiumBadge tone="gold" />}
          </div>
          <p className="text-xs sm:text-sm text-[#64748B] mt-1">
            Chop etish yoki oflayn o‘qish uchun barcha nazorat daftarchalari va yakuniy formulalar
            to‘plami.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={() => openDoc('omr_40', false)}
            className="h-9 px-3.5 rounded-lg border border-[#CBD5E1] bg-white hover:bg-[#F8FAFC] text-[#334155] text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
          >
            {isPremium ? <Printer className="w-3.5 h-3.5" /> : <Lock className="w-3.5 h-3.5 text-[#D97706]" />}
            <span>Bo‘sh javob varaqasi</span>
          </button>
          <button
            type="button"
            onClick={() => openDoc('custom', false)}
            className="h-9 px-4 rounded-lg bg-[#EFF6FF] border border-[#BFDBFE] hover:bg-[#DBEAFE] text-[#1D4ED8] text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
          >
            {isPremium ? <SlidersHorizontal className="w-3.5 h-3.5" /> : <Lock className="w-3.5 h-3.5 text-[#D97706]" />}
            <span>Shaxsiy PDF tuzish</span>
          </button>
        </div>
      </div>

      {/* 2x2 Card Grid matching screenshot */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4 sm:gap-5">
        {PDF_CARDS.map((doc) => (
          <div
            key={doc.id}
            className="bg-white rounded-2xl border border-[#E2E8F0] shadow-[0_6px_18px_-14px_rgba(15,33,64,0.16)] p-5 sm:p-6 flex flex-col justify-between gap-5"
          >
            <div className="flex items-start gap-4">
              <div className="w-11 h-11 rounded-xl bg-[#FEF3C7]/80 border border-[#FDE68A] text-[#D97706] flex items-center justify-center shrink-0">
                <FileText className="w-5 h-5" />
              </div>
              <div className="min-w-0 flex-1 space-y-1">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="text-[11.5px] font-medium text-[#64748B]">{doc.eyebrow}</div>
                  {!isPremium && <PremiumBadge tone="gold" />}
                </div>
                <h3 className="text-[15.5px] sm:text-base font-extrabold text-[#0F2140] leading-snug">
                  {doc.title}
                </h3>
                <p className="text-[12.5px] sm:text-[13px] text-[#64748B] leading-relaxed">
                  {doc.description}
                </p>
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <button
                type="button"
                onClick={() => openDoc(doc.id, false)}
                className="h-10 px-4 rounded-xl bg-[#1E3A8A] hover:bg-[#1D4ED8] text-white text-xs sm:text-[13px] font-bold inline-flex items-center justify-center gap-2 transition-colors cursor-pointer"
              >
                {isPremium ? <Eye className="w-4 h-4 shrink-0" /> : <Lock className="w-3.5 h-3.5 shrink-0" />}
                <span>Ko‘rish</span>
              </button>
              <button
                type="button"
                onClick={() => openDoc(doc.id, true)}
                className="h-10 px-4 rounded-xl bg-white border border-[#CBD5E1] hover:bg-[#F8FAFC] text-[#0F2140] text-xs sm:text-[13px] font-bold inline-flex items-center justify-center gap-2 transition-colors cursor-pointer"
              >
                {isPremium ? <Download className="w-4 h-4 shrink-0" /> : <Lock className="w-3.5 h-3.5 text-[#D97706] shrink-0" />}
                <span>Yuklab olish</span>
              </button>
            </div>
          </div>
        ))}
      </div>

      <PrintPreviewModal
        docId={activeDoc}
        questions={questions}
        autoPrint={autoPrint}
        onClose={() => {
          setActiveDoc(null);
          setAutoPrint(false);
        }}
      />
    </section>
  );
}
