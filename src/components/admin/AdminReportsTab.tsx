import { useMemo, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Clock,
  Edit3,
  Loader2,
  RotateCcw,
  Save,
  Search,
  Trash2,
  X,
  XCircle,
} from 'lucide-react';
import type {
  Question,
  QuestionReport,
  ReportReason,
  ReportStatus,
} from '../../types.ts';
import { SUBJECT_LABELS } from '../../lib/gamification.ts';

interface AdminReportsTabProps {
  reports: QuestionReport[];
  questions: Question[];
  onUpdateQuestion: (
    id: string,
    data: Partial<Omit<Question, 'id' | 'createdBy' | 'createdAt' | 'updatedAt'>>,
  ) => Promise<void>;
  onDeleteQuestion: (id: string) => Promise<void>;
  onUpdateReportStatus: (reportId: string, status: ReportStatus, adminNote?: string) => Promise<void>;
  onDeleteReport: (reportId: string) => Promise<void>;
  onStatusMessage?: (msg: string) => void;
}

const OPTION_LETTERS = ['A', 'B', 'C', 'D'] as const;

const REASON_LABELS: Record<ReportReason, { label: string; cls: string }> = {
  wrong_answer: {
    label: 'To‘g‘ri javob noto‘g‘ri belgilangan',
    cls: 'bg-rose-50 text-rose-700 border-rose-200',
  },
  typo: {
    label: 'Imloviy xato yoki raqam xato',
    cls: 'bg-amber-50 text-amber-800 border-amber-200',
  },
  unclear: {
    label: 'Savol sharti tushunarsiz',
    cls: 'bg-indigo-50 text-indigo-700 border-indigo-200',
  },
  duplicate: {
    label: 'Savol takrorlangan',
    cls: 'bg-sky-50 text-sky-700 border-sky-200',
  },
  other: {
    label: 'Boshqa sabab',
    cls: 'bg-slate-100 text-slate-700 border-slate-200',
  },
};

const STATUS_META: Record<ReportStatus, { label: string; cls: string }> = {
  open: {
    label: 'Ochiq',
    cls: 'bg-[#FEF3C7] text-[#B45309] border-[#FDE68A]',
  },
  resolved: {
    label: 'Hal qilindi',
    cls: 'bg-[#E6F7EE] text-[#15803D] border-[#BBF7D0]',
  },
  dismissed: {
    label: 'Rad etildi',
    cls: 'bg-[#F1F5F9] text-[#475569] border-[#CBD5E1]',
  },
};

interface InlineEditDraft {
  reportId: string;
  questionId: string;
  prompt: string;
  options: [string, string, string, string];
  correctIndex: number;
  explanation: string;
  adminNote: string;
  resolveAfterSave: boolean;
}

function formatReportDate(raw: unknown): string {
  if (!raw) return 'Sana noma’lum';
  let date: Date | null = null;
  if (raw instanceof Date) {
    date = raw;
  } else if (typeof raw === 'number' && Number.isFinite(raw)) {
    date = new Date(raw);
  } else if (typeof raw === 'string') {
    const parsed = new Date(raw);
    if (!Number.isNaN(parsed.getTime())) date = parsed;
  } else if (typeof raw === 'object') {
    const obj = raw as { toDate?: () => Date; seconds?: number };
    if (typeof obj.toDate === 'function') {
      try {
        date = obj.toDate();
      } catch {
        date = null;
      }
    } else if (typeof obj.seconds === 'number' && Number.isFinite(obj.seconds)) {
      date = new Date(obj.seconds * 1000);
    }
  }
  if (!date || Number.isNaN(date.getTime())) return 'Sana noma’lum';
  const dd = String(date.getDate()).padStart(2, '0');
  const mm = String(date.getMonth() + 1).padStart(2, '0');
  const yyyy = date.getFullYear();
  const hh = String(date.getHours()).padStart(2, '0');
  const min = String(date.getMinutes()).padStart(2, '0');
  return `${dd}.${mm}.${yyyy} ${hh}:${min}`;
}

export function AdminReportsTab({
  reports,
  questions,
  onUpdateQuestion,
  onDeleteQuestion,
  onUpdateReportStatus,
  onDeleteReport,
  onStatusMessage,
}: AdminReportsTabProps) {
  const [statusFilter, setStatusFilter] = useState<'all' | ReportStatus>('all');
  const [reasonFilter, setReasonFilter] = useState<'all' | ReportReason>('all');
  const [search, setSearch] = useState('');

  const [editDraft, setEditDraft] = useState<InlineEditDraft | null>(null);
  const [editError, setEditError] = useState('');
  const [savingEdit, setSavingEdit] = useState(false);

  const [busyReportId, setBusyReportId] = useState<string | null>(null);
  const [replyDrafts, setReplyDrafts] = useState<Record<string, string>>({});
  const [rowError, setRowError] = useState<{ reportId: string; message: string } | null>(null);
  const [confirmDeleteQReportId, setConfirmDeleteQReportId] = useState<string | null>(null);
  const [confirmDeleteReportId, setConfirmDeleteReportId] = useState<string | null>(null);

  const questionMap = useMemo(() => {
    const map = new Map<string, Question>();
    for (const q of questions) {
      map.set(q.id, q);
    }
    return map;
  }, [questions]);

  const counts = useMemo(() => {
    let open = 0;
    let resolved = 0;
    let dismissed = 0;
    for (const r of reports) {
      if (r.status === 'open') open += 1;
      else if (r.status === 'resolved') resolved += 1;
      else dismissed += 1;
    }
    return { total: reports.length, open, resolved, dismissed };
  }, [reports]);

  const filteredReports = useMemo(() => {
    const term = search.trim().toLowerCase();
    return reports.filter((rep) => {
      if (statusFilter !== 'all' && rep.status !== statusFilter) return false;
      if (reasonFilter !== 'all' && rep.reason !== reasonFilter) return false;
      if (term) {
        const linked = questionMap.get(rep.questionId);
        const haystack = [
          rep.questionPrompt,
          linked?.prompt || '',
          rep.note || '',
          rep.reporterName || '',
          rep.questionId,
          SUBJECT_LABELS[rep.subject] || '',
        ]
          .join(' ')
          .toLowerCase();
        if (!haystack.includes(term)) return false;
      }
      return true;
    });
  }, [reports, statusFilter, reasonFilter, search, questionMap]);

  const startInlineEdit = (rep: QuestionReport, q: Question) => {
    setRowError(null);
    setEditError('');
    setConfirmDeleteQReportId(null);
    setConfirmDeleteReportId(null);
    setEditDraft({
      reportId: rep.id,
      questionId: q.id,
      prompt: q.prompt,
      options: [q.options[0], q.options[1], q.options[2], q.options[3]],
      correctIndex: Math.max(0, Math.min(3, q.correctIndex)),
      explanation: q.explanation,
      adminNote: rep.adminNote || replyDrafts[rep.id] || '',
      resolveAfterSave: rep.status === 'open',
    });
  };

  const cancelInlineEdit = () => {
    setEditDraft(null);
    setEditError('');
  };

  const handleSaveInlineEdit = async () => {
    if (!editDraft) return;
    setEditError('');

    const cleanPrompt = editDraft.prompt.trim();
    const cleanOptions: [string, string, string, string] = [
      editDraft.options[0].trim(),
      editDraft.options[1].trim(),
      editDraft.options[2].trim(),
      editDraft.options[3].trim(),
    ];
    const cleanExplanation = editDraft.explanation.trim();

    if (cleanPrompt.length < 8) {
      setEditError('Savol matni kamida 8 ta belgidan iborat bo‘lishi kerak.');
      return;
    }
    if (cleanOptions.some((o) => !o)) {
      setEditError('Barcha 4 ta javob variantini to‘ldiring.');
      return;
    }
    if (cleanExplanation.length < 5) {
      setEditError('Yechim tushuntirishi kamida 5 ta belgidan iborat bo‘lsin.');
      return;
    }

    setSavingEdit(true);
    try {
      await onUpdateQuestion(editDraft.questionId, {
        prompt: cleanPrompt.slice(0, 600),
        options: [
          cleanOptions[0].slice(0, 200),
          cleanOptions[1].slice(0, 200),
          cleanOptions[2].slice(0, 200),
          cleanOptions[3].slice(0, 200),
        ],
        correctIndex: Math.max(0, Math.min(3, Math.floor(editDraft.correctIndex))),
        explanation: cleanExplanation.slice(0, 800),
      });

      if (editDraft.resolveAfterSave) {
        await onUpdateReportStatus(
          editDraft.reportId,
          'resolved',
          editDraft.adminNote.trim() || undefined,
        );
      }

      setEditDraft(null);
      onStatusMessage?.(
        editDraft.resolveAfterSave
          ? 'Savol yangilandi va shikoyat "Hal qilindi" deb belgilandi.'
          : 'Savol muvaffaqiyatli yangilandi.',
      );
    } catch (err) {
      setEditError(err instanceof Error ? err.message : 'Saqlashda xatolik yuz berdi.');
    } finally {
      setSavingEdit(false);
    }
  };

  const handleStatusChange = async (rep: QuestionReport, nextStatus: ReportStatus) => {
    setBusyReportId(rep.id);
    setRowError(null);
    const noteToSend = (replyDrafts[rep.id] ?? '').trim();
    try {
      await onUpdateReportStatus(
        rep.id,
        nextStatus,
        noteToSend ? noteToSend : undefined,
      );
      if (noteToSend) {
        setReplyDrafts((prev) => {
          const next = { ...prev };
          delete next[rep.id];
          return next;
        });
      }
      onStatusMessage?.(
        nextStatus === 'resolved'
          ? 'Shikoyat "Hal qilindi" deb belgilandi va o‘quvchiga holat yuborildi.'
          : nextStatus === 'open'
            ? 'Shikoyat qayta ochildi.'
            : 'Shikoyat rad etildi va o‘quvchiga holat yuborildi.',
      );
    } catch (err) {
      setRowError({
        reportId: rep.id,
        message: err instanceof Error ? err.message : 'Holatni yangilab bo‘lmadi.',
      });
    } finally {
      setBusyReportId(null);
    }
  };

  const handleConfirmDeleteQuestion = async (rep: QuestionReport) => {
    setBusyReportId(rep.id);
    setRowError(null);
    try {
      await onDeleteQuestion(rep.questionId);
      if (rep.status === 'open') {
        await onUpdateReportStatus(rep.id, 'resolved');
      }
      setConfirmDeleteQReportId(null);
      if (editDraft?.questionId === rep.questionId) {
        cancelInlineEdit();
      }
      onStatusMessage?.('Savol bazadan o‘chirildi va shikoyat hal qilindi.');
    } catch (err) {
      setRowError({
        reportId: rep.id,
        message: err instanceof Error ? err.message : 'Savolni o‘chirishda xatolik yuz berdi.',
      });
    } finally {
      setBusyReportId(null);
    }
  };

  const handleConfirmDeleteReport = async (rep: QuestionReport) => {
    setBusyReportId(rep.id);
    setRowError(null);
    try {
      await onDeleteReport(rep.id);
      setConfirmDeleteReportId(null);
      if (editDraft?.reportId === rep.id) {
        cancelInlineEdit();
      }
      onStatusMessage?.('Xato savol xabari o‘chirildi.');
    } catch (err) {
      setRowError({
        reportId: rep.id,
        message: err instanceof Error ? err.message : 'Xabarni o‘chirishda xatolik yuz berdi.',
      });
    } finally {
      setBusyReportId(null);
    }
  };

  return (
    <div className="rounded-2xl border border-[#DCE6F5] bg-white p-5 sm:p-6 shadow-[0_2px_10px_rgba(20,40,80,0.03)] space-y-5">
      {/* Header */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div className="flex items-start gap-3">
          <div className="h-10 w-10 shrink-0 rounded-xl bg-amber-500 text-white flex items-center justify-center">
            <AlertTriangle className="h-5 w-5" />
          </div>
          <div>
            <h2 className="text-[17px] font-bold text-[#0F1E3A] leading-tight">
              Xato savollar haqida xabarlar
            </h2>
            <p className="text-[13px] text-[#5B6B82] mt-0.5">
              O‘quvchilar yuborgan shikoyatlarni ko‘rib chiqing, savolni shu joyning o‘zida tahrirlang, o‘chiring yoki hal qilingan deb belgilang.
            </p>
          </div>
        </div>
      </div>

      {/* KPI Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        {[
          { label: 'Jami xabarlar', value: counts.total, tone: 'text-[#0F1E3A]' },
          { label: 'Ochiq (tekshirish kerak)', value: counts.open, tone: 'text-[#B45309]' },
          { label: 'Hal qilindi', value: counts.resolved, tone: 'text-[#15803D]' },
          { label: 'Rad etildi', value: counts.dismissed, tone: 'text-[#475569]' },
        ].map((item) => (
          <div key={item.label} className="rounded-xl border border-[#E2EAF5] bg-[#F8FBFF] p-3.5">
            <div className="text-[11.5px] font-medium text-[#5B6B82]">{item.label}</div>
            <div className={`text-[24px] font-extrabold tabular-nums leading-tight mt-0.5 ${item.tone}`}>
              {item.value}
            </div>
          </div>
        ))}
      </div>

      {/* Filters */}
      <div className="flex flex-col lg:flex-row lg:items-center gap-2.5">
        <div className="relative flex-1 min-w-0">
          <Search className="h-4 w-4 text-[#8595AD] absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Savol matni, izoh, yuboruvchi yoki ID bo‘yicha qidirish..."
            className="w-full h-10 pl-9 pr-3 rounded-xl border border-[#D4E0F0] bg-[#F8FBFF] text-[13px] text-[#0F1E3A] focus:outline-none focus:ring-2 focus:ring-[#0F62FE]/25 focus:border-[#0F62FE]"
          />
        </div>

        <select
          value={reasonFilter}
          onChange={(e) => setReasonFilter(e.target.value as 'all' | ReportReason)}
          aria-label="Xato turi bo‘yicha filtrlash"
          className="h-10 px-3 rounded-xl border border-[#D4E0F0] bg-white text-[12.5px] font-medium text-[#1A2B4B] focus:outline-none focus:ring-2 focus:ring-[#0F62FE]/25"
        >
          <option value="all">Barcha xato turlari</option>
          {(Object.keys(REASON_LABELS) as ReportReason[]).map((reason) => (
            <option key={reason} value={reason}>
              {REASON_LABELS[reason].label}
            </option>
          ))}
        </select>

        <div className="inline-flex flex-wrap rounded-xl border border-[#D4E0F0] bg-[#F4F8FD] p-1 gap-0.5">
          {(
            [
              { id: 'all', label: `Barchasi (${counts.total})` },
              { id: 'open', label: `Ochiq (${counts.open})` },
              { id: 'resolved', label: `Hal qilindi (${counts.resolved})` },
              { id: 'dismissed', label: `Rad (${counts.dismissed})` },
            ] as const
          ).map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setStatusFilter(tab.id)}
              className={`px-2.5 py-1.5 rounded-lg text-[12px] font-semibold transition-colors whitespace-nowrap cursor-pointer ${
                statusFilter === tab.id
                  ? 'bg-[#0F62FE] text-white shadow-xs'
                  : 'text-[#3B4C66] hover:text-[#0F1E3A]'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>
      </div>

      {/* Reports List */}
      {filteredReports.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-[#CBD5E1] bg-[#F8FAFD] py-12 px-4 text-center space-y-1.5">
          <CheckCircle2 className="h-8 w-8 text-emerald-500 mx-auto" />
          <p className="text-sm font-semibold text-[#0F1E3A]">
            {reports.length === 0
              ? 'Hozircha xato savollar bo‘yicha xabarlar yo‘q'
              : 'Tanlangan filtrlar bo‘yicha xabar topilmadi'}
          </p>
          <p className="text-xs text-[#5B6B82]">
            {reports.length === 0
              ? 'O‘quvchilar test jarayonida "Savolda xatolik bor" tugmasi orqali yuborgan xabarlar shu yerda ko‘rinadi.'
              : 'Qidiruv so‘zini yoki filtrni o‘zgartirib ko‘ring.'}
          </p>
        </div>
      ) : (
        <div className="space-y-3">
          {filteredReports.map((rep) => {
            const linkedQuestion = questionMap.get(rep.questionId);
            const reasonMeta = REASON_LABELS[rep.reason] || REASON_LABELS.other;
            const statusMeta = STATUS_META[rep.status] || STATUS_META.open;
            const isEditingThis = editDraft?.reportId === rep.id;
            const isBusy = busyReportId === rep.id;
            const isConfirmingDelQ = confirmDeleteQReportId === rep.id;
            const isConfirmingDelRep = confirmDeleteReportId === rep.id;

            return (
              <div
                key={rep.id}
                className={`rounded-2xl border p-4 sm:p-5 transition-colors space-y-3 ${
                  rep.status === 'open'
                    ? 'border-amber-200 bg-amber-50/20'
                    : 'border-[#DCE6F5] bg-white'
                }`}
              >
                {/* Top metadata row */}
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-2 text-[11.5px]">
                    <span
                      className={`inline-flex items-center gap-1 px-2.5 py-0.5 rounded-lg border font-bold ${statusMeta.cls}`}
                    >
                      {rep.status === 'open' ? (
                        <AlertTriangle className="h-3 w-3" />
                      ) : rep.status === 'resolved' ? (
                        <CheckCircle2 className="h-3 w-3" />
                      ) : (
                        <XCircle className="h-3 w-3" />
                      )}
                      {statusMeta.label}
                    </span>

                    <span
                      className={`inline-flex items-center px-2.5 py-0.5 rounded-lg border font-semibold ${reasonMeta.cls}`}
                    >
                      {reasonMeta.label}
                    </span>

                    <span className="px-2 py-0.5 rounded-lg bg-[#EEF3FA] text-[#3B4C66] font-semibold">
                      {SUBJECT_LABELS[rep.subject] || rep.subject}
                    </span>
                  </div>

                  <div className="flex flex-wrap items-center gap-2 text-[11.5px] text-[#5B6B82]">
                    <span className="font-semibold text-[#0F1E3A]">
                      {rep.reporterName || 'O‘quvchi'}
                    </span>
                    {rep.reporterTelegramId && (
                      <span className="text-[#0284C7] font-medium">Telegram</span>
                    )}
                    <span aria-hidden="true">·</span>
                    <span className="inline-flex items-center gap-1 tabular-nums">
                      <Clock className="h-3 w-3" />
                      {formatReportDate(rep.createdAt)}
                    </span>
                  </div>
                </div>

                {/* Question prompt & student note */}
                <div className="space-y-2">
                  <p className="text-[14px] font-semibold text-[#0F1E3A] leading-snug">
                    {linkedQuestion?.prompt || rep.questionPrompt}
                  </p>

                  {rep.note && (
                    <div className="rounded-xl bg-[#F4F8FD] border border-[#DCE6F5] px-3 py-2 text-[12.5px] text-[#334155]">
                      <span className="font-semibold text-[#0F1E3A]">O‘quvchi izohi: </span>
                      {rep.note}
                    </div>
                  )}

                  {rep.adminNote && (
                    <div className="rounded-xl bg-[#F0FDF4] border border-[#BBF7D0] px-3 py-2 text-[12.5px] text-[#14532D]">
                      <span className="font-semibold">Ustoz javobi: </span>
                      {rep.adminNote}
                    </div>
                  )}

                  {!linkedQuestion && (
                    <div className="text-[12px] font-medium text-amber-800 bg-amber-50 border border-amber-200 rounded-lg px-3 py-1.5 inline-block">
                      Ushbu savol bazada topilmadi (ehtimol avvalroq o‘chirilgan). ID: {rep.questionId}
                    </div>
                  )}

                  {/* Quick options preview when not editing inline */}
                  {linkedQuestion && !isEditingThis && (
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5 pt-0.5">
                      {linkedQuestion.options.map((opt, idx) => {
                        const isCorrect = idx === linkedQuestion.correctIndex;
                        return (
                          <div
                            key={`${rep.id}-opt-${idx}`}
                            className={`flex items-center gap-2 rounded-lg border px-2.5 py-1.5 text-[12px] ${
                              isCorrect
                                ? 'bg-emerald-50 border-emerald-300 text-emerald-900 font-semibold'
                                : 'bg-[#F8FAFD] border-[#E2EAF5] text-[#475569]'
                            }`}
                          >
                            <span
                              className={`w-5 h-5 rounded-md text-[10.5px] font-bold flex items-center justify-center shrink-0 ${
                                isCorrect
                                  ? 'bg-emerald-600 text-white'
                                  : 'bg-white border border-[#CBD5E1] text-[#475569]'
                              }`}
                            >
                              {OPTION_LETTERS[idx]}
                            </span>
                            <span className="min-w-0 break-words">{opt}</span>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>

                {/* Inline Editor */}
                {isEditingThis && editDraft && (
                  <div className="rounded-xl border border-[#BFDBFE] bg-[#F4F8FF] p-4 space-y-3">
                    <div className="flex items-center justify-between gap-2">
                      <p className="text-[13px] font-bold text-[#0F1E3A]">
                        Savolni tezkor tahrirlash ({editDraft.questionId})
                      </p>
                      <button
                        type="button"
                        onClick={cancelInlineEdit}
                        aria-label="Tahrirlashni yopish"
                        className="w-7 h-7 rounded-lg hover:bg-white text-[#475569] flex items-center justify-center cursor-pointer"
                      >
                        <X className="h-4 w-4" />
                      </button>
                    </div>

                    <div className="space-y-1">
                      <label className="text-[11.5px] font-semibold text-[#334155] block">
                        Savol matni
                      </label>
                      <textarea
                        value={editDraft.prompt}
                        onChange={(e) =>
                          setEditDraft({ ...editDraft, prompt: e.target.value.slice(0, 600) })
                        }
                        rows={3}
                        className="w-full rounded-xl border border-[#CBD5E1] bg-white px-3 py-2 text-[13px] text-[#0F1E3A] focus:outline-none focus:ring-2 focus:ring-[#0F62FE]/30 focus:border-[#0F62FE]"
                      />
                    </div>

                    <div className="space-y-1.5">
                      <p className="text-[11.5px] font-semibold text-[#334155]">
                        Variantlar (to‘g‘ri javobni harf tugmasini bosib belgilang)
                      </p>
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                        {editDraft.options.map((opt, idx) => {
                          const isCorrect = editDraft.correctIndex === idx;
                          return (
                            <div key={idx} className="flex items-center gap-1.5">
                              <button
                                type="button"
                                onClick={() => setEditDraft({ ...editDraft, correctIndex: idx })}
                                aria-label={`${OPTION_LETTERS[idx]} variantini to‘g‘ri javob deb belgilash`}
                                title="To‘g‘ri javob sifatida tanlash"
                                className={`h-9 w-9 rounded-lg font-mono text-xs font-bold shrink-0 border transition-colors cursor-pointer ${
                                  isCorrect
                                    ? 'bg-emerald-600 border-emerald-600 text-white'
                                    : 'bg-white border-[#CBD5E1] text-[#334155] hover:border-emerald-400'
                                }`}
                              >
                                {OPTION_LETTERS[idx]}
                              </button>
                              <input
                                type="text"
                                value={opt}
                                onChange={(e) => {
                                  const nextOpts = [...editDraft.options] as [
                                    string,
                                    string,
                                    string,
                                    string,
                                  ];
                                  nextOpts[idx] = e.target.value.slice(0, 200);
                                  setEditDraft({ ...editDraft, options: nextOpts });
                                }}
                                className={`flex-1 min-w-0 h-9 rounded-lg border bg-white px-2.5 text-[12.5px] text-[#0F1E3A] focus:outline-none focus:ring-2 focus:ring-[#0F62FE]/30 ${
                                  isCorrect ? 'border-emerald-400' : 'border-[#CBD5E1]'
                                }`}
                              />
                            </div>
                          );
                        })}
                      </div>
                    </div>

                    <div className="space-y-1">
                      <label className="text-[11.5px] font-semibold text-[#334155] block">
                        Qisqa tushuntirish
                      </label>
                      <textarea
                        value={editDraft.explanation}
                        onChange={(e) =>
                          setEditDraft({
                            ...editDraft,
                            explanation: e.target.value.slice(0, 800),
                          })
                        }
                        rows={2}
                        className="w-full rounded-xl border border-[#CBD5E1] bg-white px-3 py-2 text-[12.5px] text-[#0F1E3A] focus:outline-none focus:ring-2 focus:ring-[#0F62FE]/30 focus:border-[#0F62FE]"
                      />
                    </div>

                    <div className="space-y-1">
                      <label className="text-[11.5px] font-semibold text-[#334155] block">
                        O‘quvchiga qisqa javob (ixtiyoriy)
                      </label>
                      <input
                        type="text"
                        value={editDraft.adminNote}
                        onChange={(e) =>
                          setEditDraft({
                            ...editDraft,
                            adminNote: e.target.value.slice(0, 300),
                          })
                        }
                        placeholder="Masalan: Rahmat, to‘g‘ri javob B ga tuzatildi!"
                        className="w-full h-9 rounded-xl border border-[#CBD5E1] bg-white px-3 text-[12.5px] text-[#0F1E3A] focus:outline-none focus:ring-2 focus:ring-[#0F62FE]/30 focus:border-[#0F62FE]"
                      />
                    </div>

                    <label className="inline-flex items-center gap-2 text-[12px] font-medium text-[#1E293B] cursor-pointer select-none">
                      <input
                        type="checkbox"
                        checked={editDraft.resolveAfterSave}
                        onChange={(e) =>
                          setEditDraft({ ...editDraft, resolveAfterSave: e.target.checked })
                        }
                        className="rounded border-[#CBD5E1] text-[#0F62FE]"
                      />
                      Saqlagandan so‘ng shikoyatni &ldquo;Hal qilindi&rdquo; deb belgilash
                    </label>

                    {editError && (
                      <div className="p-2.5 rounded-lg bg-rose-50 border border-rose-200 text-[12px] text-rose-800">
                        {editError}
                      </div>
                    )}

                    <div className="flex flex-wrap items-center gap-2 pt-1">
                      <button
                        type="button"
                        onClick={handleSaveInlineEdit}
                        disabled={savingEdit}
                        className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#0F62FE] hover:bg-[#0B53D6] text-white text-[12.5px] font-semibold disabled:opacity-60 cursor-pointer"
                      >
                        {savingEdit ? (
                          <Loader2 className="h-3.5 w-3.5 animate-spin" />
                        ) : (
                          <Save className="h-3.5 w-3.5" />
                        )}
                        Saqlash
                      </button>
                      <button
                        type="button"
                        onClick={cancelInlineEdit}
                        disabled={savingEdit}
                        className="px-3.5 py-2 rounded-xl border border-[#CBD5E1] bg-white hover:bg-slate-50 text-[12.5px] font-semibold text-[#334155] cursor-pointer"
                      >
                        Bekor qilish
                      </button>
                    </div>
                  </div>
                )}

                {rowError?.reportId === rep.id && (
                  <div className="p-2.5 rounded-lg bg-rose-50 border border-rose-200 text-[12px] text-rose-800">
                    {rowError.message}
                  </div>
                )}

                {rep.status === 'open' && !isEditingThis && (
                  <div className="flex items-center gap-2 pt-0.5">
                    <input
                      type="text"
                      value={replyDrafts[rep.id] ?? ''}
                      onChange={(e) =>
                        setReplyDrafts((prev) => ({
                          ...prev,
                          [rep.id]: e.target.value.slice(0, 300),
                        }))
                      }
                      placeholder="O‘quvchiga qisqa javob izohi (ixtiyoriy)..."
                      className="flex-1 min-w-0 h-8 rounded-lg border border-[#D4E0F0] bg-[#F8FAFD] px-2.5 text-[12px] text-[#0F1E3A] focus:outline-none focus:ring-2 focus:ring-[#0F62FE]/25 focus:border-[#0F62FE]"
                    />
                  </div>
                )}

                {/* Action buttons */}
                <div className="flex flex-wrap items-center justify-between gap-2 pt-1 border-t border-[#EEF3FA]">
                  <div className="flex flex-wrap items-center gap-2">
                    {linkedQuestion && !isEditingThis && (
                      <button
                        type="button"
                        onClick={() => startInlineEdit(rep, linkedQuestion)}
                        disabled={isBusy}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-[#BFDBFE] bg-[#EFF6FF] hover:bg-[#DBEAFE] text-[12px] font-semibold text-[#1D4ED8] cursor-pointer disabled:opacity-60"
                      >
                        <Edit3 className="h-3.5 w-3.5" />
                        Tahrirlash
                      </button>
                    )}

                    {rep.status !== 'resolved' ? (
                      <button
                        type="button"
                        onClick={() => void handleStatusChange(rep, 'resolved')}
                        disabled={isBusy}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#16A34A] hover:bg-[#15803D] text-white text-[12px] font-semibold cursor-pointer disabled:opacity-60"
                      >
                        {isBusy ? (
                          <Loader2 className="h-3.5 w-3.5 animate-spin" />
                        ) : (
                          <CheckCircle2 className="h-3.5 w-3.5" />
                        )}
                        Hal qilindi
                      </button>
                    ) : (
                      <button
                        type="button"
                        onClick={() => void handleStatusChange(rep, 'open')}
                        disabled={isBusy}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-[#D4E0F0] bg-white hover:bg-[#F4F8FD] text-[12px] font-semibold text-[#334155] cursor-pointer disabled:opacity-60"
                      >
                        <RotateCcw className="h-3.5 w-3.5" />
                        Qayta ochish
                      </button>
                    )}

                    {rep.status === 'open' && (
                      <button
                        type="button"
                        onClick={() => void handleStatusChange(rep, 'dismissed')}
                        disabled={isBusy}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-[#CBD5E1] bg-white hover:bg-[#F1F5F9] text-[12px] font-semibold text-[#475569] cursor-pointer disabled:opacity-60"
                      >
                        <XCircle className="h-3.5 w-3.5" />
                        Rad etish
                      </button>
                    )}

                    {linkedQuestion && !isConfirmingDelQ && (
                      <button
                        type="button"
                        onClick={() => {
                          setConfirmDeleteReportId(null);
                          setConfirmDeleteQReportId(rep.id);
                        }}
                        disabled={isBusy}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-rose-200 bg-rose-50 hover:bg-rose-100 text-[12px] font-semibold text-rose-700 cursor-pointer disabled:opacity-60"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                        Savolni o‘chirish
                      </button>
                    )}

                    {linkedQuestion && isConfirmingDelQ && (
                      <div className="inline-flex flex-wrap items-center gap-1.5 rounded-lg border border-rose-300 bg-rose-50 px-2.5 py-1">
                        <span className="text-[11.5px] font-semibold text-rose-800">
                          Savolni bazadan o‘chirish?
                        </span>
                        <button
                          type="button"
                          onClick={() => void handleConfirmDeleteQuestion(rep)}
                          disabled={isBusy}
                          className="px-2 py-0.5 rounded-md bg-rose-600 hover:bg-rose-700 text-white text-[11.5px] font-semibold cursor-pointer disabled:opacity-60"
                        >
                          Ha, o‘chirish
                        </button>
                        <button
                          type="button"
                          onClick={() => setConfirmDeleteQReportId(null)}
                          disabled={isBusy}
                          className="px-2 py-0.5 rounded-md bg-white border border-rose-200 text-[#334155] text-[11.5px] font-semibold cursor-pointer"
                        >
                          Bekor
                        </button>
                      </div>
                    )}
                  </div>

                  <div className="flex items-center gap-1.5">
                    {!isConfirmingDelRep ? (
                      <button
                        type="button"
                        onClick={() => {
                          setConfirmDeleteQReportId(null);
                          setConfirmDeleteReportId(rep.id);
                        }}
                        disabled={isBusy}
                        aria-label="Shikoyat xabarini o‘chirish"
                        title="Shikoyat xabarini o‘chirish"
                        className="h-8 px-2.5 inline-flex items-center gap-1 rounded-lg border border-[#E2EAF5] bg-white hover:bg-slate-50 text-[11.5px] font-medium text-[#64748B] hover:text-rose-600 cursor-pointer disabled:opacity-60"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                        <span className="hidden sm:inline">Xabarni o‘chirish</span>
                      </button>
                    ) : (
                      <div className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-slate-50 px-2 py-1">
                        <span className="text-[11px] font-medium text-slate-700">O‘chirish?</span>
                        <button
                          type="button"
                          onClick={() => void handleConfirmDeleteReport(rep)}
                          disabled={isBusy}
                          className="px-2 py-0.5 rounded-md bg-slate-800 hover:bg-slate-900 text-white text-[11px] font-semibold cursor-pointer disabled:opacity-60"
                        >
                          Ha
                        </button>
                        <button
                          type="button"
                          onClick={() => setConfirmDeleteReportId(null)}
                          disabled={isBusy}
                          className="px-2 py-0.5 rounded-md bg-white border border-slate-200 text-slate-700 text-[11px] font-semibold cursor-pointer"
                        >
                          Yo‘q
                        </button>
                      </div>
                    )}
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
