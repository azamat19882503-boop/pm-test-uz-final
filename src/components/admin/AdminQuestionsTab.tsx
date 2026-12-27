import { useMemo, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Download,
  FileSpreadsheet,
  Loader2,
  Pencil,
  Plus,
  Search,
  Send,
  Trash2,
} from 'lucide-react';
import type { Difficulty, Question, Subject } from '../../types.ts';
import { DIFFICULTY_LABELS, SUBJECT_LABELS } from '../../lib/gamification.ts';
import {
  filterQuestionsByCurriculum,
  getQuestionCategoryLabel,
  getQuestionMonth,
  getQuestionStage,
  MONTH_DEFINITIONS,
  type StageNumber,
} from '../../lib/curriculum.ts';
import { DEFAULT_DEDUPE_THRESHOLD, findDuplicateQuestionGroups } from '../../lib/questionDedupe.ts';
import { exportQuestionsCsv } from '../../lib/adminCsv.ts';

interface AdminQuestionsTabProps {
  questions: Question[];
  imageQuestionsCount: number;
  onOpenCreate: () => void;
  onOpenEdit: (q: Question) => void;
  onDeleteQuestion: (id: string) => Promise<void>;
  onUpdateQuestion: (
    id: string,
    data: Partial<Omit<Question, 'id' | 'createdBy' | 'createdAt' | 'updatedAt'>>,
  ) => Promise<void>;
  onDeduplicateQuestions?: () => Promise<{ scanned: number; kept: number; deleted: number }>;
  onSendTelegram: (questionId: string) => void;
  onStatusMessage: (msg: string) => void;
}

const PAGE_SIZE = 25;

export function AdminQuestionsTab({
  questions,
  imageQuestionsCount,
  onOpenCreate,
  onOpenEdit,
  onDeleteQuestion,
  onUpdateQuestion,
  onDeduplicateQuestions,
  onSendTelegram,
  onStatusMessage,
}: AdminQuestionsTabProps) {
  const [auditFilter, setAuditFilter] = useState<'all' | 'image' | 'no_exp' | 'duplicate'>('all');
  const [selectedQIds, setSelectedQIds] = useState<string[]>([]);
  const [searchQuery, setSearchQuery] = useState('');
  const [subjectFilter, setSubjectFilter] = useState<Subject | 'all'>('all');
  const [stageFilter, setStageFilter] = useState<StageNumber | 'all'>('all');
  const [monthFilter, setMonthFilter] = useState<number | 'all'>('all');
  const [weekFilter, setWeekFilter] = useState<number | 'all'>('all');
  const [difficultyFilter, setDifficultyFilter] = useState<Difficulty | 'all'>('all');
  const [tierFilter, setTierFilter] = useState<'all' | 'free' | 'pro'>('all');
  const [kindFilter, setKindFilter] = useState<'all' | 'core' | 'extra' | 'mock'>('all');
  const [currentPage, setCurrentPage] = useState(1);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [deduplicating, setDeduplicating] = useState(false);

  const duplicateSummary = useMemo(
    () => findDuplicateQuestionGroups(questions, DEFAULT_DEDUPE_THRESHOLD),
    [questions],
  );
  const duplicateIdSet = useMemo(
    () => new Set(duplicateSummary.deleteIds),
    [duplicateSummary],
  );
  const noExplanationCount = useMemo(
    () => questions.filter((q) => !(q.explanation && q.explanation.trim().length >= 10)).length,
    [questions],
  );

  const availableMonths = useMemo(() => {
    if (stageFilter === 'all') return MONTH_DEFINITIONS;
    return MONTH_DEFINITIONS.filter((m) => m.stage === stageFilter);
  }, [stageFilter]);

  const availableWeeks = useMemo(() => {
    if (monthFilter !== 'all') {
      const mo = MONTH_DEFINITIONS.find((m) => m.month === monthFilter);
      if (mo) {
        return Array.from({ length: mo.weekEnd - mo.weekStart + 1 }, (_, i) => mo.weekStart + i);
      }
    }
    if (stageFilter === 1) return Array.from({ length: 12 }, (_, i) => i + 1);
    if (stageFilter === 2) return Array.from({ length: 12 }, (_, i) => i + 13);
    if (stageFilter === 3) return Array.from({ length: 12 }, (_, i) => i + 25);
    return Array.from({ length: 36 }, (_, i) => i + 1);
  }, [stageFilter, monthFilter]);

  const subjectAuditCards = useMemo(() => {
    const subjects: Array<{ key: Subject; label: string }> = [
      { key: 'matematika', label: 'Matematika' },
      { key: 'mantiq', label: 'Mantiq' },
      { key: 'ingliz_tili', label: 'Ingliz tili' },
    ];
    return subjects.map((s) => {
      const list = questions.filter((q) => q.subject === s.key);
      return {
        ...s,
        total: list.length,
        withImage: list.filter((q) => Boolean(q.imageDataUrl || q.imageSvg)).length,
        noExp: list.filter((q) => !(q.explanation && q.explanation.trim().length >= 10)).length,
      };
    });
  }, [questions]);

  const filteredQuestions = useMemo(() => {
    let base = filterQuestionsByCurriculum(questions, {
      subject: subjectFilter,
      stage: stageFilter,
      month: monthFilter,
      week: weekFilter,
      difficulty: difficultyFilter,
      tier: tierFilter,
      kind: kindFilter,
    });
    if (auditFilter === 'image') {
      base = base.filter((item) => Boolean(item.imageDataUrl || item.imageSvg));
    } else if (auditFilter === 'no_exp') {
      base = base.filter((item) => !(item.explanation && item.explanation.trim().length >= 10));
    } else if (auditFilter === 'duplicate') {
      base = base.filter((item) => duplicateIdSet.has(item.id));
    }
    const q = searchQuery.trim().toLowerCase();
    if (!q) return base;
    return base.filter(
      (item) =>
        item.prompt.toLowerCase().includes(q) ||
        item.topic.toLowerCase().includes(q) ||
        item.id.toLowerCase().includes(q),
    );
  }, [
    questions,
    searchQuery,
    subjectFilter,
    stageFilter,
    monthFilter,
    weekFilter,
    difficultyFilter,
    tierFilter,
    kindFilter,
    auditFilter,
    duplicateIdSet,
  ]);

  const totalPages = Math.max(1, Math.ceil(filteredQuestions.length / PAGE_SIZE));
  const safePage = Math.min(currentPage, totalPages);
  const paginatedQuestions = useMemo(
    () => filteredQuestions.slice((safePage - 1) * PAGE_SIZE, safePage * PAGE_SIZE),
    [filteredQuestions, safePage],
  );

  const hasActiveFilters =
    subjectFilter !== 'all' ||
    stageFilter !== 'all' ||
    monthFilter !== 'all' ||
    weekFilter !== 'all' ||
    difficultyFilter !== 'all' ||
    tierFilter !== 'all' ||
    kindFilter !== 'all' ||
    searchQuery.trim().length > 0;

  const resetFilters = () => {
    setSearchQuery('');
    setSubjectFilter('all');
    setStageFilter('all');
    setMonthFilter('all');
    setWeekFilter('all');
    setDifficultyFilter('all');
    setTierFilter('all');
    setKindFilter('all');
    setCurrentPage(1);
  };

  const handleDelete = async (id: string) => {
    try {
      await onDeleteQuestion(id);
      setConfirmDeleteId(null);
      onStatusMessage('Savol o‘chirildi.');
    } catch (err) {
      onStatusMessage(err instanceof Error ? err.message : 'O‘chirishda xatolik.');
    }
  };

  const handleBulkDelete = async () => {
    if (selectedQIds.length === 0) return;
    for (const id of selectedQIds) {
      await onDeleteQuestion(id);
    }
    onStatusMessage(`${selectedQIds.length} ta tanlangan savol o‘chirildi.`);
    setSelectedQIds([]);
  };

  const handleBulkTier = async (isFreeTier: boolean) => {
    if (selectedQIds.length === 0) return;
    for (const id of selectedQIds) {
      await onUpdateQuestion(id, { isFreeTier });
    }
    onStatusMessage(
      `${selectedQIds.length} ta savol ${isFreeTier ? 'Bepul' : 'PRO'} tarifga o‘tkazildi.`,
    );
    setSelectedQIds([]);
  };

  const handleRunDedupe = async () => {
    if (!onDeduplicateQuestions || deduplicating) return;
    setDeduplicating(true);
    try {
      const res = await onDeduplicateQuestions();
      onStatusMessage(
        res.deleted > 0
          ? `${res.deleted} ta takroriy (2-nusxa) savol bazadan o‘chirildi! Endi ${res.kept} ta noyob savol qoldi.`
          : `Tekshiruv yakunlandi: ${res.scanned} ta savol tekshirildi, takroriy (dublikat) savollar topilmadi.`,
      );
    } catch (err) {
      onStatusMessage(err instanceof Error ? err.message : 'Dublikatlarni tekshirishda xatolik.');
    } finally {
      setDeduplicating(false);
    }
  };

  return (
    <div className="space-y-4">
      <div className="rounded-2xl border border-[#DCE6F5] bg-white p-5 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <h2 className="text-[17px] font-bold text-[#0F1E3A]">Savollar bazasi va sifat auditi</h2>
            <p className="text-[12.5px] text-[#5B6B82] mt-0.5 tabular-nums">
              Jami <strong>{questions.length}</strong> ta savol ·{' '}
              <strong>{imageQuestionsCount}</strong> tasi rasmli ·{' '}
              <strong>{noExplanationCount}</strong> tasi izohsiz
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {onDeduplicateQuestions && (
              <button
                type="button"
                disabled={deduplicating}
                onClick={() => void handleRunDedupe()}
                className="inline-flex items-center gap-1.5 px-3 py-2 text-[12.5px] font-semibold text-[#92400E] bg-[#FFFBEB] border border-[#FDE68A] hover:bg-[#FEF3C7] rounded-xl cursor-pointer disabled:opacity-60"
              >
                {deduplicating ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin text-[#B45309]" />
                ) : (
                  <AlertTriangle className="w-3.5 h-3.5 text-[#D97706]" />
                )}
                <span>
                  {deduplicating
                    ? 'Tekshirilmoqda...'
                    : 'Dublikat savollarni tekshirish va tozalash'}
                </span>
                {duplicateSummary.deleteIds.length > 0 && !deduplicating && (
                  <span className="px-1.5 py-0.5 text-[10px] font-bold rounded-full bg-amber-200 text-amber-950 tabular-nums">
                    {duplicateSummary.deleteIds.length}
                  </span>
                )}
              </button>
            )}
            <button
              type="button"
              onClick={() => exportQuestionsCsv(filteredQuestions, 'pm-ustoz-savollar-excel.csv')}
              className="inline-flex items-center gap-1.5 px-3 py-2 text-[12.5px] font-semibold text-[#1A2B4B] bg-white border border-[#D4E0F0] hover:bg-[#F4F8FD] rounded-xl cursor-pointer"
            >
              <FileSpreadsheet className="w-3.5 h-3.5 text-[#15803D]" />
              Excel ({filteredQuestions.length})
            </button>
            <button
              type="button"
              onClick={() => exportQuestionsCsv(filteredQuestions, 'pm-ustoz-savollar.csv')}
              className="inline-flex items-center gap-1.5 px-3 py-2 text-[12.5px] font-semibold text-[#1A2B4B] bg-white border border-[#D4E0F0] hover:bg-[#F4F8FD] rounded-xl cursor-pointer"
            >
              <Download className="w-3.5 h-3.5 text-[#0F62FE]" />
              CSV
            </button>
            <button
              type="button"
              onClick={onOpenCreate}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-[12.5px] font-semibold text-white bg-[#0F62FE] hover:bg-[#0B53D6] rounded-xl cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" />
              Savol qo‘shish
            </button>
          </div>
        </div>

        {/* Subject summary mini-cards */}
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          {subjectAuditCards.map((card) => (
            <button
              key={card.key}
              type="button"
              onClick={() => {
                setSubjectFilter(subjectFilter === card.key ? 'all' : card.key);
                setCurrentPage(1);
              }}
              className={`text-left rounded-xl border p-3.5 transition-colors cursor-pointer ${
                subjectFilter === card.key
                  ? 'border-[#0F62FE] bg-[#EFF6FF]'
                  : 'border-[#E2EAF5] bg-[#F8FBFF] hover:bg-[#F0F6FF]'
              }`}
            >
              <div className="flex items-center justify-between text-[12.5px] font-semibold text-[#334155]">
                <span>{card.label}</span>
                <CheckCircle2 className="w-3.5 h-3.5 text-[#16A34A]" />
              </div>
              <div className="text-[22px] font-extrabold text-[#0F1E3A] tabular-nums mt-0.5 leading-tight">
                {card.total}
              </div>
              <div className="text-[11px] text-[#6C7E98] tabular-nums mt-0.5">
                {card.withImage} rasm · {card.noExp} izohsiz
              </div>
            </button>
          ))}
        </div>

        {/* Audit Quick Filter Pills */}
        <div className="flex flex-wrap items-center gap-1.5">
          {(
            [
              { id: 'all', label: `Hammasi (${questions.length})` },
              { id: 'image', label: `Rasmli (${imageQuestionsCount})` },
              { id: 'no_exp', label: `Izohsiz (${noExplanationCount})` },
              { id: 'duplicate', label: `Takroriy (${duplicateSummary.deleteIds.length})` },
            ] as const
          ).map((pill) => (
            <button
              key={pill.id}
              type="button"
              onClick={() => {
                setAuditFilter(pill.id);
                setCurrentPage(1);
              }}
              className={`px-3 py-1.5 rounded-xl text-[12px] font-semibold border cursor-pointer ${
                auditFilter === pill.id
                  ? 'bg-[#0F62FE] border-[#0F62FE] text-white'
                  : 'bg-white border-[#D4E0F0] text-[#3B4C66] hover:bg-[#F4F8FD]'
              }`}
            >
              {pill.label}
            </button>
          ))}
        </div>
      </div>

      {duplicateSummary.deleteIds.length > 0 && onDeduplicateQuestions && (
        <div className="rounded-2xl border border-amber-200 bg-amber-50/80 px-4 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-start gap-2.5 text-xs text-amber-950">
            <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
            <div>
              <p className="font-bold">
                Bazadan {duplicateSummary.deleteIds.length} ta takroriy (2-nusxa) savol aniqlandi
              </p>
              <p className="text-[11px] text-amber-800">
                Har bir savoldan faqat eng yaxshi 1 nusxa qoldirib, ortiqcha nusxalarni avtomatik o‘chirish mumkin.
              </p>
            </div>
          </div>
          <button
            type="button"
            disabled={deduplicating}
            onClick={() => void handleRunDedupe()}
            className="inline-flex items-center justify-center gap-2 px-4 py-2 text-xs font-bold text-amber-950 bg-amber-200/80 hover:bg-amber-300/80 rounded-xl transition-colors whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-60"
          >
            {deduplicating ? (
              <Loader2 className="w-3.5 h-3.5 animate-spin" />
            ) : (
              <Trash2 className="w-3.5 h-3.5" />
            )}
            <span>{deduplicating ? 'O‘chirilmoqda...' : 'Dublikatlarni tozalash'}</span>
          </button>
        </div>
      )}

      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="relative flex-1 max-w-md">
          <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => {
              setSearchQuery(e.target.value);
              setCurrentPage(1);
            }}
            placeholder="Savol, mavzu yoki ID bo‘yicha qidirish..."
            className="w-full pl-10 pr-4 py-2 text-sm bg-white border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#1D4ED8]"
          />
        </div>

        <div className="flex items-center gap-1 p-1 bg-white border border-[#DDE6F2] rounded-2xl w-fit">
          {(
            [
              { id: 'all', label: 'Barchasi' },
              { id: 'matematika', label: 'Matematika' },
              { id: 'mantiq', label: 'Mantiq' },
              { id: 'ingliz_tili', label: 'Ingliz tili' },
            ] as const
          ).map((f) => (
            <button
              key={f.id}
              type="button"
              onClick={() => {
                setSubjectFilter(f.id);
                setCurrentPage(1);
              }}
              className={`px-3.5 py-2 text-xs font-semibold rounded-xl transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                subjectFilter === f.id
                  ? 'bg-[#2563EB] text-white shadow-sm'
                  : 'text-slate-600 hover:text-[#10203A]'
              }`}
            >
              {f.label}
            </button>
          ))}
        </div>
      </div>

      {/* Structured Filter Row */}
      <div className="card-soft rounded-2xl p-4 grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-7 gap-3 items-end">
        <div>
          <label className="block text-[11px] font-medium text-slate-500 mb-1">Bosqich</label>
          <select
            value={stageFilter}
            onChange={(e) => {
              const val = e.target.value === 'all' ? 'all' : (Number(e.target.value) as StageNumber);
              setStageFilter(val);
              setMonthFilter('all');
              setWeekFilter('all');
              setCurrentPage(1);
            }}
            className="w-full px-2.5 py-1.5 text-xs bg-[#F7F8FA] border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#1D4ED8]"
          >
            <option value="all">Barchasi</option>
            <option value={1}>1-bosqich (1–12-h)</option>
            <option value={2}>2-bosqich (13–24-h)</option>
            <option value={3}>3-bosqich (25–36-h)</option>
          </select>
        </div>

        <div>
          <label className="block text-[11px] font-medium text-slate-500 mb-1">Oy</label>
          <select
            value={monthFilter}
            onChange={(e) => {
              const val = e.target.value === 'all' ? 'all' : Number(e.target.value);
              setMonthFilter(val);
              setWeekFilter('all');
              setCurrentPage(1);
            }}
            className="w-full px-2.5 py-1.5 text-xs bg-[#F7F8FA] border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#1D4ED8]"
          >
            <option value="all">Barchasi</option>
            {availableMonths.map((mo) => (
              <option key={mo.month} value={mo.month}>
                {mo.title}
              </option>
            ))}
          </select>
        </div>

        <div>
          <label className="block text-[11px] font-medium text-slate-500 mb-1">Hafta</label>
          <select
            value={weekFilter}
            onChange={(e) => {
              const val = e.target.value === 'all' ? 'all' : Number(e.target.value);
              setWeekFilter(val);
              setCurrentPage(1);
            }}
            className="w-full px-2.5 py-1.5 text-xs bg-[#F7F8FA] border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#1D4ED8]"
          >
            <option value="all">Barchasi</option>
            {availableWeeks.map((w) => (
              <option key={w} value={w}>
                {w}-hafta
              </option>
            ))}
          </select>
        </div>

        <div>
          <label className="block text-[11px] font-medium text-slate-500 mb-1">Daraja</label>
          <select
            value={difficultyFilter}
            onChange={(e) => {
              setDifficultyFilter(e.target.value as Difficulty | 'all');
              setCurrentPage(1);
            }}
            className="w-full px-2.5 py-1.5 text-xs bg-[#F7F8FA] border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#1D4ED8]"
          >
            <option value="all">Barchasi</option>
            <option value="oson">Oson</option>
            <option value="orta">O‘rta</option>
            <option value="qiyin">Qiyin</option>
          </select>
        </div>

        <div>
          <label className="block text-[11px] font-medium text-slate-500 mb-1">Tarif</label>
          <select
            value={tierFilter}
            onChange={(e) => {
              setTierFilter(e.target.value as 'all' | 'free' | 'pro');
              setCurrentPage(1);
            }}
            className="w-full px-2.5 py-1.5 text-xs bg-[#F7F8FA] border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#1D4ED8]"
          >
            <option value="all">Barchasi</option>
            <option value="free">Bepul (Start)</option>
            <option value="pro">PRO</option>
          </select>
        </div>

        <div>
          <label className="block text-[11px] font-medium text-slate-500 mb-1">Toifa</label>
          <select
            value={kindFilter}
            onChange={(e) => {
              setKindFilter(e.target.value as 'all' | 'core' | 'extra' | 'mock');
              setCurrentPage(1);
            }}
            className="w-full px-2.5 py-1.5 text-xs bg-[#F7F8FA] border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#1D4ED8]"
          >
            <option value="all">Barchasi</option>
            <option value="core">Asosiy haftalik</option>
            <option value="extra">Qo‘shimcha</option>
            <option value="mock">Oylik test / Yakuniy imtihon</option>
          </select>
        </div>

        <div className="flex items-center justify-between lg:justify-end gap-2">
          <span className="text-xs font-mono tabular-nums text-slate-600 whitespace-nowrap">
            {filteredQuestions.length} ta
          </span>
          {hasActiveFilters && (
            <button
              type="button"
              onClick={resetFilters}
              className="px-2.5 py-1.5 text-xs font-medium text-[#1D4ED8] bg-[#1D4ED8]/8 hover:bg-[#1D4ED8]/15 rounded-lg whitespace-nowrap cursor-pointer"
            >
              Tozalash
            </button>
          )}
        </div>
      </div>

      <div className="card-soft rounded-3xl overflow-hidden">
        {filteredQuestions.length === 0 ? (
          <div className="p-12 text-center">
            <p className="text-sm text-slate-600 mb-4">Qidiruvga mos savol topilmadi.</p>
            <button
              type="button"
              onClick={hasActiveFilters ? resetFilters : onOpenCreate}
              className="px-4 py-2 text-sm font-semibold text-white bg-[#1D4ED8] hover:bg-[#1E40AF] rounded-lg cursor-pointer"
            >
              {hasActiveFilters ? 'Filtrlarni tozalash' : 'Birinchi savolni qo‘shish'}
            </button>
          </div>
        ) : (
          <>
            {/* Bulk selection toolbar */}
            <div className="px-4 py-2.5 bg-[#F6F9FD] border-b border-[#E2EAF5] flex flex-wrap items-center justify-between gap-2 text-[12px]">
              <label className="inline-flex items-center gap-2 font-semibold text-[#1A2B4B] cursor-pointer">
                <input
                  type="checkbox"
                  checked={
                    paginatedQuestions.length > 0 &&
                    paginatedQuestions.every((q) => selectedQIds.includes(q.id))
                  }
                  onChange={(e) => {
                    if (e.target.checked) {
                      setSelectedQIds(paginatedQuestions.map((q) => q.id));
                    } else {
                      setSelectedQIds([]);
                    }
                  }}
                  className="rounded border-[#C6D4EA]"
                />
                Ko‘rinayotgan {paginatedQuestions.length} tasini tanlash
              </label>

              <div className="flex flex-wrap items-center gap-2">
                {selectedQIds.length > 0 ? (
                  <>
                    <span className="font-bold text-[#0F62FE]">{selectedQIds.length} ta tanlandi</span>
                    <button
                      type="button"
                      onClick={() => void handleBulkTier(true)}
                      className="px-2.5 py-1 rounded-lg bg-[#E6F7EE] text-[#15803D] font-semibold cursor-pointer"
                    >
                      Bepul
                    </button>
                    <button
                      type="button"
                      onClick={() => void handleBulkTier(false)}
                      className="px-2.5 py-1 rounded-lg bg-[#EFF6FF] text-[#0F62FE] font-semibold cursor-pointer"
                    >
                      PRO
                    </button>
                    <button
                      type="button"
                      onClick={() => void handleBulkDelete()}
                      className="px-2.5 py-1 rounded-lg bg-[#FEF2F2] text-[#DC2626] font-semibold cursor-pointer"
                    >
                      O‘chirish
                    </button>
                  </>
                ) : (
                  <span className="text-[#5B6B82] tabular-nums">
                    Ko‘rsatilmoqda: {paginatedQuestions.length} / {filteredQuestions.length} ta
                  </span>
                )}
              </div>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead className="bg-slate-50 text-xs text-slate-500 border-b border-slate-200">
                  <tr>
                    <th className="w-10 px-4 py-3" />
                    <th className="text-left font-medium px-4 py-3">Savol</th>
                    <th className="text-left font-medium px-4 py-3 whitespace-nowrap">
                      Fan / Bo‘lim
                    </th>
                    <th className="text-left font-medium px-4 py-3 whitespace-nowrap">
                      Daraja / Tarif
                    </th>
                    <th className="text-right font-medium px-6 py-3 whitespace-nowrap">Amallar</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {paginatedQuestions.map((q) => (
                    <tr
                      key={q.id}
                      className={`hover:bg-slate-50/70 ${selectedQIds.includes(q.id) ? 'bg-[#EFF6FF]/60' : ''}`}
                    >
                      <td className="px-4 py-3.5">
                        <input
                          type="checkbox"
                          checked={selectedQIds.includes(q.id)}
                          onChange={(e) => {
                            setSelectedQIds((prev) =>
                              e.target.checked
                                ? [...prev, q.id]
                                : prev.filter((x) => x !== q.id),
                            );
                          }}
                          className="rounded border-[#C6D4EA]"
                        />
                      </td>
                      <td className="px-4 py-3.5 max-w-lg">
                        <p className="font-medium text-[#0F1B2D] line-clamp-2">{q.prompt}</p>
                        <p className="text-xs text-slate-500 mt-1">
                          {q.topic} · To‘g‘ri: {q.options[q.correctIndex]}
                        </p>
                      </td>
                      <td className="px-4 py-3.5 whitespace-nowrap text-slate-600">
                        <div>
                          {SUBJECT_LABELS[q.subject]} ·{' '}
                          <span className="text-xs text-slate-500">
                            {getQuestionCategoryLabel(q)}
                          </span>
                        </div>
                        <div className="text-xs text-slate-500 font-mono">
                          {getQuestionStage(q.week)}-b · {getQuestionMonth(q.week)}-oy · {q.week}
                          -hafta
                        </div>
                      </td>
                      <td className="px-4 py-3.5 whitespace-nowrap text-slate-600">
                        <div>{DIFFICULTY_LABELS[q.difficulty]}</div>
                        <div className="text-xs text-slate-500">
                          {q.isFreeTier ? 'Start (Bepul)' : 'PRO'} ·{' '}
                          {q.status === 'published' ? 'Faol' : 'Qoralama'}
                        </div>
                      </td>
                      <td className="px-6 py-3.5 text-right whitespace-nowrap">
                        {confirmDeleteId === q.id ? (
                          <div className="inline-flex items-center gap-2">
                            <button
                              type="button"
                              onClick={() => void handleDelete(q.id)}
                              className="px-2.5 py-1 text-xs font-semibold text-white bg-red-600 hover:bg-red-700 rounded-md cursor-pointer"
                            >
                              Tasdiqlash
                            </button>
                            <button
                              type="button"
                              onClick={() => setConfirmDeleteId(null)}
                              className="px-2.5 py-1 text-xs font-medium text-slate-600 hover:bg-slate-100 rounded-md cursor-pointer"
                            >
                              Bekor
                            </button>
                          </div>
                        ) : (
                          <div className="inline-flex items-center gap-1">
                            <button
                              type="button"
                              onClick={() => onSendTelegram(q.id)}
                              title="Telegram Quiz yuborish"
                              aria-label="Telegram Quiz yuborish"
                              className="p-2 text-slate-500 hover:text-[#0F62FE] hover:bg-[#EFF6FF] rounded-md transition-colors cursor-pointer"
                            >
                              <Send className="w-4 h-4" />
                            </button>
                            <button
                              type="button"
                              onClick={() => onOpenEdit(q)}
                              aria-label="Tahrirlash"
                              className="p-2 text-slate-500 hover:text-[#1D4ED8] hover:bg-slate-100 rounded-md transition-colors cursor-pointer"
                            >
                              <Pencil className="w-4 h-4" />
                            </button>
                            <button
                              type="button"
                              onClick={() => setConfirmDeleteId(q.id)}
                              aria-label="O‘chirish"
                              className="p-2 text-slate-500 hover:text-red-600 hover:bg-red-50 rounded-md transition-colors cursor-pointer"
                            >
                              <Trash2 className="w-4 h-4" />
                            </button>
                          </div>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            {/* Pagination footer */}
            <div className="px-6 py-3.5 border-t border-slate-200 bg-slate-50/70 flex flex-wrap items-center justify-between gap-3 text-xs text-slate-600">
              <span className="font-mono tabular-nums">
                {(safePage - 1) * PAGE_SIZE + 1}–
                {Math.min(safePage * PAGE_SIZE, filteredQuestions.length)} /{' '}
                {filteredQuestions.length} ta savol
              </span>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  disabled={safePage <= 1}
                  onClick={() => setCurrentPage((p) => Math.max(1, p - 1))}
                  className="px-3 py-1.5 font-medium bg-white border border-slate-200 rounded-md hover:bg-slate-100 disabled:opacity-40 cursor-pointer disabled:cursor-default"
                >
                  Oldingi
                </button>
                <span className="font-mono tabular-nums px-1">
                  {safePage} / {totalPages}
                </span>
                <button
                  type="button"
                  disabled={safePage >= totalPages}
                  onClick={() => setCurrentPage((p) => Math.min(totalPages, p + 1))}
                  className="px-3 py-1.5 font-medium bg-white border border-slate-200 rounded-md hover:bg-slate-100 disabled:opacity-40 cursor-pointer disabled:cursor-default"
                >
                  Keyingi
                </button>
              </div>
            </div>
          </>
        )}
      </div>
    </div>
  );
}
