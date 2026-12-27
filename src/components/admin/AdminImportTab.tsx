import { useEffect, useState, type ChangeEvent } from 'react';
import {
  AlertCircle,
  Camera,
  CheckCircle2,
  ClipboardPaste,
  DatabaseBackup,
  Download,
  FileSpreadsheet,
  FileText,
  ImagePlus,
  Loader2,
  RotateCcw,
  Sparkles,
  Upload,
} from 'lucide-react';
import type { Difficulty, GradeLevel, Question, Subject } from '../../types';
import {
  downloadQuestionTemplateCsv,
  parseCsvQuestions,
  parseSmartImportText,
  type ParsedDraftQuestion,
} from '../../lib/adminCsv';
import {
  downloadFullQuestionBackup,
  formatBackupFilename,
  MAX_BACKUP_FILE_BYTES,
  parseQuestionBackupJson,
  type RestorableQuestionDraft,
} from '../../lib/questionBackup';

interface AdminImportTabProps {
  questions?: Question[];
  onImportBatch: (
    items: Omit<Question, 'totalAttempts' | 'wrongAttempts' | 'createdBy' | 'createdAt' | 'updatedAt'>[],
  ) => Promise<{ added: number; skippedDuplicates: number; deletedDuplicates: number }>;
  onFetchAllQuestionsForBackup?: () => Promise<Question[]>;
  onRestoreBackup?: (
    items: RestorableQuestionDraft[],
  ) => Promise<{ totalInFile: number; added: number; skippedExisting: number }>;
  onOpenBookAiModal: () => void;
}

const LETTERS = ['A', 'B', 'C', 'D'];

export function AdminImportTab({
  questions = [],
  onImportBatch,
  onFetchAllQuestionsForBackup,
  onRestoreBackup,
  onOpenBookAiModal,
}: AdminImportTabProps) {
  const [subject, setSubject] = useState<Subject>('matematika');
  const [grade, setGrade] = useState<GradeLevel>('4-sinf');
  const [week, setWeek] = useState(1);
  const [difficulty, setDifficulty] = useState<Difficulty>('orta');
  const [topic, setTopic] = useState('Umumiy');
  const [isFreeTier, setIsFreeTier] = useState(false);

  // Backup & Restore state
  const [backupLoading, setBackupLoading] = useState(false);
  const [backupMessage, setBackupMessage] = useState('');
  const [backupError, setBackupError] = useState('');
  const [restoreFileName, setRestoreFileName] = useState('');
  const [restoreDrafts, setRestoreDrafts] = useState<RestorableQuestionDraft[]>([]);
  const [restoreInvalidCount, setRestoreInvalidCount] = useState(0);
  const [restoreExportedAt, setRestoreExportedAt] = useState<string | null>(null);
  const [restoring, setRestoring] = useState(false);

  // Screenshot AI extraction state (server-side Gemini proxy — NO API key input)
  const [imagePreview, setImagePreview] = useState<string>('');
  const [imageMime, setImageMime] = useState<string>('image/png');
  const [aiLoading, setAiLoading] = useState(false);
  const [aiError, setAiError] = useState('');
  const [aiQuestions, setAiQuestions] = useState<ParsedDraftQuestion[]>([]);

  // Smart text import
  const [rawText, setRawText] = useState('');
  const [textPreview, setTextPreview] = useState<ParsedDraftQuestion[]>([]);

  // CSV upload
  const [csvPreview, setCsvPreview] = useState<ParsedDraftQuestion[]>([]);
  const [csvName, setCsvName] = useState('');

  const [saving, setSaving] = useState(false);
  const [feedback, setFeedback] = useState('');

  const handleDownloadBackup = async () => {
    setBackupLoading(true);
    setBackupMessage('');
    setBackupError('');
    try {
      const allQuestions = onFetchAllQuestionsForBackup
        ? await onFetchAllQuestionsForBackup()
        : questions;
      if (allQuestions.length === 0) {
        setBackupError('Yuklab olish uchun bazada savollar topilmadi.');
        return;
      }
      const result = await downloadFullQuestionBackup(allQuestions);
      setBackupMessage(
        `${result.count} ta savol yuklab olindi: ${result.jsonFilename} va ${result.xlsxFilename}`,
      );
    } catch {
      setBackupError('Zaxira nusxani tayyorlashda xatolik yuz berdi. Internet va admin huquqini tekshiring.');
    } finally {
      setBackupLoading(false);
    }
  };

  const handleSelectBackupFile = (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setBackupMessage('');
    setBackupError('');
    setRestoreDrafts([]);
    setRestoreInvalidCount(0);
    setRestoreExportedAt(null);
    setRestoreFileName(file.name);

    if (!file.name.toLowerCase().endsWith('.json') && file.type !== 'application/json') {
      setBackupError('Faqat .json formatidagi zaxira nusxa faylini tanlang.');
      return;
    }
    if (file.size > MAX_BACKUP_FILE_BYTES) {
      setBackupError('Fayl hajmi juda katta (maksimal 25 MB).');
      return;
    }

    const reader = new FileReader();
    reader.onload = () => {
      try {
        const text = typeof reader.result === 'string' ? reader.result : '';
        const parsed = parseQuestionBackupJson(text);
        setRestoreDrafts(parsed.items);
        setRestoreInvalidCount(parsed.invalidCount);
        setRestoreExportedAt(parsed.exportedAt);
        if (parsed.items.length === 0) {
          setBackupError('Faylda tiklash uchun yaroqli savollar topilmadi.');
        }
      } catch (err) {
        setBackupError(
          err instanceof Error ? err.message : 'JSON faylni o‘qib bo‘lmadi. Fayl buzilgan bo‘lishi mumkin.',
        );
      }
    };
    reader.onerror = () => {
      setBackupError('Faylni o‘qishda xatolik yuz berdi.');
    };
    reader.readAsText(file, 'utf-8');
  };

  const handleConfirmRestore = async () => {
    if (restoreDrafts.length === 0) return;
    setRestoring(true);
    setBackupMessage('');
    setBackupError('');
    try {
      if (onRestoreBackup) {
        const report = await onRestoreBackup(restoreDrafts);
        setBackupMessage(
          `Tiklash yakunlandi: ${report.added} ta yo‘q savol bazaga qo‘shildi, ${report.skippedExisting} ta mavjud/dublikat o‘tkazib yuborildi${restoreInvalidCount > 0 ? ` (${restoreInvalidCount} ta noto‘g‘ri yozuv tashlab ketildi)` : ''}.`,
        );
      } else {
        const report = await onImportBatch(restoreDrafts);
        setBackupMessage(
          `Tiklash yakunlandi: ${report.added} ta savol qo‘shildi, ${report.skippedDuplicates} ta dublikat o‘tkazib yuborildi.`,
        );
      }
      setRestoreDrafts([]);
      setRestoreInvalidCount(0);
      setRestoreExportedAt(null);
      setRestoreFileName('');
    } catch {
      setBackupError('Savollarni bazaga tiklashda xatolik yuz berdi. Qayta urinib ko‘ring.');
    } finally {
      setRestoring(false);
    }
  };

  const loadImageFile = (file: File) => {
    if (!file.type.startsWith('image/')) return;
    setImageMime(file.type === 'image/png' ? 'image/png' : file.type === 'image/webp' ? 'image/webp' : 'image/jpeg');
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        setImagePreview(reader.result);
        setAiError('');
      }
    };
    reader.readAsDataURL(file);
  };

  useEffect(() => {
    const onPaste = (e: ClipboardEvent) => {
      const items = e.clipboardData?.items;
      if (!items) return;
      for (const item of Array.from(items)) {
        if (item.type.startsWith('image/')) {
          const file = item.getAsFile();
          if (file) {
            e.preventDefault();
            loadImageFile(file);
            break;
          }
        }
      }
    };
    window.addEventListener('paste', onPaste);
    return () => window.removeEventListener('paste', onPaste);
  }, []);

  const handleAnalyzeScreenshot = async () => {
    if (!imagePreview) return;
    setAiLoading(true);
    setAiError('');
    setAiQuestions([]);
    try {
      const res = await fetch('/api/ai/extract-book-questions', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          images: [{ data: imagePreview, mimeType: imageMime, pageIndex: 0 }],
          defaultSubject: subject,
          defaultGrade: grade,
          defaultWeek: week,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setAiError(data?.error || 'Skrinshotni tahlil qilishda xatolik yuz berdi.');
        return;
      }
      const list = Array.isArray(data?.questions) ? data.questions : [];
      if (list.length === 0) {
        setAiError(data?.errors?.[0] || 'Rasmda aniq test savollari topilmadi.');
        return;
      }
      setAiQuestions(
        list.map((q: Record<string, unknown>) => ({
          subject: (q.subject as Subject) || subject,
          grade: (q.grade as GradeLevel) || grade,
          week: Number(q.week) || week,
          difficulty: (q.difficulty as Difficulty) || difficulty,
          topic: String(q.topic || topic || 'Umumiy'),
          prompt: String(q.prompt || ''),
          options: (Array.isArray(q.options) ? q.options.slice(0, 4).map(String) : ['A', 'B', 'C', 'D']) as [
            string,
            string,
            string,
            string,
          ],
          correctIndex: Math.max(0, Math.min(3, Number(q.correctIndex) || 0)),
          explanation: String(q.explanation || ''),
          isFreeTier,
        })),
      );
    } catch {
      setAiError('Server bilan bog‘lanishda xatolik yuz berdi.');
    } finally {
      setAiLoading(false);
    }
  };

  const handleParseText = () => {
    const parsed = parseSmartImportText(rawText, { subject, grade, week, difficulty, topic, isFreeTier });
    setTextPreview(parsed);
    setFeedback(
      parsed.length > 0
        ? `${parsed.length} ta savol aniqlandi. Quyidagi ro‘yxatni tekshirib saqlang.`
        : 'Savol topilmadi. Formatni tekshiring (1. Savol, A) ..., *B) ..., Izoh: ...).',
    );
  };

  const handleCsvUpload = (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setCsvName(file.name);
    const reader = new FileReader();
    reader.onload = () => {
      const content = typeof reader.result === 'string' ? reader.result : '';
      const parsed = parseCsvQuestions(content, { subject, grade, week, difficulty, isFreeTier });
      setCsvPreview(parsed);
      setFeedback(
        parsed.length > 0
          ? `${file.name}: ${parsed.length} ta savol tayyor.`
          : 'CSV fayldan mos savollar topilmadi.',
      );
    };
    reader.readAsText(file, 'utf-8');
    e.target.value = '';
  };

  const saveDrafts = async (drafts: ParsedDraftQuestion[], clearFn: () => void) => {
    if (drafts.length === 0) return;
    setSaving(true);
    setFeedback('');
    try {
      const payload = drafts.map((d, i) => ({
        id: `imp_${Date.now()}_${i}_${Math.random().toString(36).slice(2, 6)}`,
        subject: d.subject,
        grade: d.grade,
        week: d.week,
        difficulty: d.difficulty,
        topic: d.topic,
        prompt: d.prompt,
        options: d.options,
        correctIndex: d.correctIndex,
        explanation: d.explanation,
        isFreeTier: d.isFreeTier,
        status: 'published' as const,
      }));
      const report = await onImportBatch(payload);
      clearFn();
      setFeedback(
        `${report.added} ta savol bazaga qo‘shildi${report.skippedDuplicates > 0 ? ` (${report.skippedDuplicates} ta takroriy o‘tkazib yuborildi)` : ''}.`,
      );
    } catch {
      setFeedback('Saqlashda xatolik yuz berdi.');
    } finally {
      setSaving(false);
    }
  };

  const sampleJsonName = formatBackupFilename('json');

  return (
    <div className="space-y-5">
      {/* 0. Backup & Restore */}
      <div className="rounded-2xl border border-[#BFDBFE] bg-gradient-to-br from-[#F5FAFF] via-white to-[#EFF6FF] p-5 sm:p-6 space-y-4">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
          <div className="flex items-start gap-3">
            <div className="h-11 w-11 rounded-xl bg-[#0F62FE] text-white flex items-center justify-center shrink-0">
              <DatabaseBackup className="h-5 w-5" />
            </div>
            <div>
              <h3 className="text-[16px] font-bold text-[#0F1E3A]">Zaxira nusxa (Backup)</h3>
              <p className="text-[12.5px] text-[#475569] mt-0.5">
                Barcha test savollari, javob variantlari va tushuntirishlarni bitta{' '}
                <code className="px-1 py-0.5 rounded bg-white border border-[#D4E0F0] text-[11px] font-mono">.json</code>{' '}
                va{' '}
                <code className="px-1 py-0.5 rounded bg-white border border-[#D4E0F0] text-[11px] font-mono">.xlsx</code>{' '}
                fayl qilib saqlang. Hozir bazada:{' '}
                <span className="font-mono font-bold text-[#0F1E3A]">{questions.length} ta</span> savol.
              </p>
              <p className="text-[11.5px] text-[#64748B] mt-1">
                Fayl nomi namunasi:{' '}
                <span className="font-mono text-[#1E3A8A]">{sampleJsonName}</span>
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2.5 shrink-0">
            <button
              type="button"
              onClick={() => void handleDownloadBackup()}
              disabled={backupLoading || restoring}
              className="inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-[#0F62FE] hover:bg-[#0B53D6] disabled:opacity-60 text-white text-[13px] font-semibold cursor-pointer whitespace-nowrap"
            >
              {backupLoading ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <Download className="h-4 w-4" />
              )}
              <span>{backupLoading ? 'Yuklanmoqda...' : 'Barcha testlarni yuklab olish (Backup)'}</span>
            </button>

            <label
              className={`inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl border border-[#CBD8EB] bg-white hover:bg-[#F0F6FF] text-[#0F1E3A] text-[13px] font-semibold cursor-pointer whitespace-nowrap ${
                restoring ? 'opacity-60 pointer-events-none' : ''
              }`}
            >
              <input
                type="file"
                accept=".json,application/json"
                className="hidden"
                onChange={handleSelectBackupFile}
                disabled={restoring}
              />
              <RotateCcw className="h-4 w-4 text-[#0D9488]" />
              <span>Zaxira nusxadan tiklash (Restore)</span>
            </label>
          </div>
        </div>

        {backupMessage && (
          <div className="rounded-xl border border-[#BBF7D0] bg-[#F0FDF4] px-4 py-3 text-[13px] font-semibold text-[#166534] flex items-start gap-2">
            <CheckCircle2 className="h-4 w-4 text-[#16A34A] shrink-0 mt-0.5" />
            <span className="break-words">{backupMessage}</span>
          </div>
        )}

        {backupError && (
          <div className="rounded-xl border border-[#FECACA] bg-[#FEF2F2] px-4 py-3 text-[13px] font-semibold text-[#B91C1C] flex items-start gap-2">
            <AlertCircle className="h-4 w-4 text-[#DC2626] shrink-0 mt-0.5" />
            <span>{backupError}</span>
          </div>
        )}

        {restoreDrafts.length > 0 && (
          <div className="rounded-xl border border-[#99F6E4] bg-[#F0FDFA] p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="space-y-0.5 text-[13px] text-[#115E59]">
              <p className="font-bold">
                Fayl tayyor: <span className="font-mono">{restoreFileName}</span>
              </p>
              <p>
                Topilgan yaroqli savollar:{' '}
                <span className="font-mono font-bold">{restoreDrafts.length} ta</span>
                {restoreInvalidCount > 0 ? ` · Noto‘g‘ri yozuv: ${restoreInvalidCount} ta` : ''}
                {restoreExportedAt ? ` · Sana: ${restoreExportedAt.slice(0, 10)}` : ''}
              </p>
              <p className="text-[12px] text-[#0F766E]">
                Mavjud savollar o‘chirilmaydi va dublikat qilinmaydi — faqat bazada yo‘q savollar qo‘shiladi.
              </p>
            </div>
            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={() => void handleConfirmRestore()}
                disabled={restoring}
                className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-[#0D9488] hover:bg-[#0F766E] disabled:opacity-60 text-white text-[13px] font-semibold cursor-pointer whitespace-nowrap"
              >
                {restoring && <Loader2 className="h-4 w-4 animate-spin" />}
                {restoring ? 'Tiklanmoqda...' : 'Bazaga tiklash'}
              </button>
              <button
                type="button"
                onClick={() => {
                  setRestoreDrafts([]);
                  setRestoreInvalidCount(0);
                  setRestoreExportedAt(null);
                  setRestoreFileName('');
                }}
                disabled={restoring}
                className="px-3 py-2 rounded-xl border border-[#CBD8EB] bg-white text-[12.5px] font-semibold text-[#475569] hover:text-[#0F1E3A] cursor-pointer"
              >
                Bekor
              </button>
            </div>
          </div>
        )}
      </div>

      {/* Shared Defaults + Legacy Quick Buttons */}
      <div className="rounded-2xl border border-[#DCE6F5] bg-white p-5 flex flex-col lg:flex-row lg:items-end justify-between gap-4">
        <div className="grid grid-cols-2 sm:grid-cols-5 gap-3 flex-1">
          <label className="text-[11.5px] font-semibold text-[#5B6B82]">
            Fan
            <select
              value={subject}
              onChange={(e) => setSubject(e.target.value as Subject)}
              className="mt-1 w-full px-3 py-2 rounded-xl border border-[#D4E0F0] text-[13px] text-[#0F1E3A] bg-white"
            >
              <option value="matematika">Matematika</option>
              <option value="mantiq">Mantiq</option>
              <option value="ingliz_tili">Ingliz tili</option>
            </select>
          </label>
          <label className="text-[11.5px] font-semibold text-[#5B6B82]">
            Sinf
            <select
              value={grade}
              onChange={(e) => setGrade(e.target.value as GradeLevel)}
              className="mt-1 w-full px-3 py-2 rounded-xl border border-[#D4E0F0] text-[13px] text-[#0F1E3A] bg-white"
            >
              <option value="3-sinf">3-sinf</option>
              <option value="4-sinf">4-sinf</option>
              <option value="3-4-sinf">3-4-sinf</option>
            </select>
          </label>
          <label className="text-[11.5px] font-semibold text-[#5B6B82]">
            Hafta (1–36)
            <input
              type="number"
              min={1}
              max={36}
              value={week}
              onChange={(e) => setWeek(Math.max(1, Math.min(36, Number(e.target.value) || 1)))}
              className="mt-1 w-full px-3 py-2 rounded-xl border border-[#D4E0F0] text-[13px] text-[#0F1E3A]"
            />
          </label>
          <label className="text-[11.5px] font-semibold text-[#5B6B82]">
            Qiyinlik
            <select
              value={difficulty}
              onChange={(e) => setDifficulty(e.target.value as Difficulty)}
              className="mt-1 w-full px-3 py-2 rounded-xl border border-[#D4E0F0] text-[13px] text-[#0F1E3A] bg-white"
            >
              <option value="oson">Oson</option>
              <option value="orta">O‘rta</option>
              <option value="qiyin">Qiyin</option>
            </select>
          </label>
          <label className="text-[11.5px] font-semibold text-[#5B6B82]">
            Mavzu
            <input
              type="text"
              value={topic}
              onChange={(e) => setTopic(e.target.value)}
              className="mt-1 w-full px-3 py-2 rounded-xl border border-[#D4E0F0] text-[13px] text-[#0F1E3A]"
            />
          </label>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <label className="inline-flex items-center gap-2 text-[12.5px] font-semibold text-[#1A2B4B] mr-1 cursor-pointer">
            <input
              type="checkbox"
              checked={isFreeTier}
              onChange={(e) => setIsFreeTier(e.target.checked)}
              className="rounded border-[#C6D4EA]"
            />
            Bepul tarif
          </label>
          <button
            type="button"
            onClick={onOpenBookAiModal}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-[#D4E0F0] bg-[#F4F8FD] hover:bg-[#E6F0FF] text-[12.5px] font-semibold text-[#0F62FE] cursor-pointer"
          >
            <Camera className="h-3.5 w-3.5" />
            Ko‘p sahifali kitob AI
          </button>
        </div>
      </div>

      {feedback && (
        <div className="rounded-xl border border-[#BFDBFE] bg-[#EFF6FF] px-4 py-3 text-[13px] font-semibold text-[#1E3A8A] flex items-center gap-2">
          <CheckCircle2 className="h-4 w-4 text-[#0F62FE] shrink-0" />
          {feedback}
        </div>
      )}

      {/* 1. Screenshot AI Extractor (Ctrl+V or upload) */}
      <div className="rounded-2xl border border-[#DCE6F5] bg-white p-5 sm:p-6">
        <div className="flex items-start gap-3 mb-4">
          <div className="h-10 w-10 rounded-xl bg-[#0F62FE] text-white flex items-center justify-center shrink-0">
            <Sparkles className="h-5 w-5" />
          </div>
          <div>
            <h3 className="text-[16px] font-bold text-[#0F1E3A]">Skrinshotdan savol yaratish</h3>
            <p className="text-[12.5px] text-[#5B6B82]">
              Telegram yoki PDF kitobdan skrinshot olib, to‘g‘ridan-to‘g‘ri <kbd className="px-1.5 py-0.5 rounded bg-[#F1F5F9] border border-[#CBD5E1] text-[11px] font-mono">Ctrl+V</kbd> bilan tashlang yoki fayl yuklang.
            </p>
          </div>
        </div>

        <label className="flex flex-col items-center justify-center gap-2 rounded-2xl border-2 border-dashed border-[#CBD8EB] bg-[#F8FBFF] hover:bg-[#F0F6FF] p-8 cursor-pointer transition-colors">
          <input
            type="file"
            accept="image/*"
            className="hidden"
            onChange={(e) => {
              const f = e.target.files?.[0];
              if (f) loadImageFile(f);
            }}
          />
          {imagePreview ? (
            <img
              src={imagePreview}
              alt="Yuklangan skrinshot"
              className="max-h-56 rounded-xl border border-[#DCE6F5] object-contain"
            />
          ) : (
            <>
              <div className="h-11 w-11 rounded-xl bg-[#E6F0FF] text-[#0F62FE] flex items-center justify-center">
                <ImagePlus className="h-5 w-5" />
              </div>
              <div className="text-[13.5px] font-bold text-[#0F1E3A]">
                Rasmni shu yerga Ctrl+V qiling yoki tanlang
              </div>
              <p className="text-[12px] text-[#6C7E98] inline-flex items-center gap-1">
                <ClipboardPaste className="h-3.5 w-3.5" /> PNG, JPG, WebP qo‘llab-quvvatlanadi
              </p>
            </>
          )}
        </label>

        {imagePreview && (
          <div className="flex flex-wrap items-center gap-2 mt-4">
            <button
              type="button"
              onClick={handleAnalyzeScreenshot}
              disabled={aiLoading}
              className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-[#0F62FE] text-white text-[13px] font-semibold hover:bg-[#0B53D6] disabled:opacity-60 cursor-pointer"
            >
              {aiLoading ? <Loader2 className="h-4 w-4 animate-spin" /> : <Sparkles className="h-4 w-4" />}
              {aiLoading ? 'Tahlil qilinmoqda...' : 'Savollarni ajratib olish'}
            </button>
            <button
              type="button"
              onClick={() => {
                setImagePreview('');
                setAiQuestions([]);
                setAiError('');
              }}
              className="px-3.5 py-2 rounded-xl border border-[#D4E0F0] text-[12.5px] font-semibold text-[#5B6B82] hover:text-[#0F1E3A] cursor-pointer"
            >
              Tozalash
            </button>
          </div>
        )}

        {aiError && (
          <div className="mt-3 rounded-xl border border-[#FECACA] bg-[#FEF2F2] px-4 py-2.5 text-[12.5px] text-[#B91C1C]">
            {aiError}
          </div>
        )}

        {aiQuestions.length > 0 && (
          <div className="mt-4 space-y-2.5">
            {aiQuestions.map((q, i) => (
              <div key={i} className="rounded-xl border border-[#DCE6F5] bg-[#FAFCFF] p-3.5 text-[13px]">
                <div className="font-bold text-[#0F1E3A]">
                  {i + 1}. {q.prompt}
                </div>
                <div className="mt-1.5 text-[12px] text-[#475569]">
                  {q.options.map((opt, oi) => (
                    <span key={oi} className={`mr-3 ${oi === q.correctIndex ? 'font-bold text-[#15803D]' : ''}`}>
                      {LETTERS[oi]}) {opt}
                    </span>
                  ))}
                </div>
              </div>
            ))}
            <button
              type="button"
              disabled={saving}
              onClick={() => saveDrafts(aiQuestions, () => { setAiQuestions([]); setImagePreview(''); })}
              className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-[#16A34A] text-white text-[13px] font-semibold hover:bg-[#15803D] cursor-pointer"
            >
              {saving && <Loader2 className="h-4 w-4 animate-spin" />}
              {aiQuestions.length} ta savolni bazaga saqlash
            </button>
          </div>
        )}
      </div>

      {/* 2. Smart Text Import */}
      <div className="rounded-2xl border border-[#DCE6F5] bg-white p-5 sm:p-6">
        <div className="flex items-start gap-3 mb-3">
          <div className="h-10 w-10 rounded-xl bg-[#0F62FE] text-white flex items-center justify-center shrink-0">
            <FileText className="h-5 w-5" />
          </div>
          <div>
            <h3 className="text-[16px] font-bold text-[#0F1E3A]">Aqlli import (matndan)</h3>
            <p className="text-[12.5px] text-[#5B6B82]">
              Word yoki Telegramdan savollarni ko‘chirib tashlang (<code className="text-[11.5px]">1. Savol</code>, <code className="text-[11.5px]">A)</code>, <code className="text-[11.5px]">*B)</code> yoki <code className="text-[11.5px]">Javob: B</code>, <code className="text-[11.5px]">Izoh:</code>).
            </p>
          </div>
        </div>
        <textarea
          value={rawText}
          onChange={(e) => setRawText(e.target.value)}
          rows={6}
          placeholder={`1. 24 + 36 nechaga teng?\nA) 50\n*B) 60\nC) 58\nD) 62\nIzoh: 20 + 30 = 50, 4 + 6 = 10, jami 60.`}
          className="w-full rounded-xl border border-[#D4E0F0] p-3.5 text-[13px] font-mono text-[#0F1E3A] focus:outline-none focus:ring-2 focus:ring-[#0F62FE]/25"
        />
        <div className="flex flex-wrap items-center gap-2 mt-3">
          <button
            type="button"
            onClick={handleParseText}
            className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-[#0F62FE] text-white text-[13px] font-semibold hover:bg-[#0B53D6] cursor-pointer"
          >
            Matnni tahlil qilish
          </button>
          {textPreview.length > 0 && (
            <button
              type="button"
              disabled={saving}
              onClick={() => saveDrafts(textPreview, () => { setTextPreview([]); setRawText(''); })}
              className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-[#16A34A] text-white text-[13px] font-semibold hover:bg-[#15803D] cursor-pointer"
            >
              {saving && <Loader2 className="h-4 w-4 animate-spin" />}
              {textPreview.length} ta savolni saqlash
            </button>
          )}
        </div>
      </div>

      {/* 3. Bulk CSV / Excel Upload */}
      <div className="rounded-2xl border border-[#DCE6F5] bg-white p-5 sm:p-6">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 mb-4">
          <div className="flex items-start gap-3">
            <div className="h-10 w-10 rounded-xl bg-[#E6F7EE] text-[#15803D] flex items-center justify-center shrink-0">
              <FileSpreadsheet className="h-5 w-5" />
            </div>
            <div>
              <h3 className="text-[16px] font-bold text-[#0F1E3A]">Savollarni ommaviy yuklash (CSV / Excel)</h3>
              <p className="text-[12.5px] text-[#5B6B82]">
                Bir vaqtda yuzlab savolni shablon bo‘yicha bazaga yuklang.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={downloadQuestionTemplateCsv}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-[#D4E0F0] bg-white hover:bg-[#F4F8FD] text-[12.5px] font-semibold text-[#1A2B4B] cursor-pointer"
          >
            <Download className="h-3.5 w-3.5 text-[#0F62FE]" />
            CSV / Excel shablon
          </button>
        </div>

        <label className="flex items-center justify-center gap-2 rounded-xl border border-dashed border-[#B7CEE8] bg-[#F8FBFF] hover:bg-[#EFF5FF] py-5 px-4 cursor-pointer text-[13px] font-semibold text-[#1A2B4B]">
          <input type="file" accept=".csv,text/csv" className="hidden" onChange={handleCsvUpload} />
          <Upload className="h-4 w-4 text-[#0F62FE]" />
          {csvName ? `${csvName} yuklandi — boshqa fayl tanlash` : '.csv faylni tanlash va yuklash'}
        </label>

        {csvPreview.length > 0 && (
          <div className="mt-4 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[#BFDBFE] bg-[#EFF6FF] px-4 py-3">
            <span className="text-[13px] font-semibold text-[#1E3A8A]">
              {csvPreview.length} ta savol CSV fayldan o‘qildi va saqlashga tayyor.
            </span>
            <button
              type="button"
              disabled={saving}
              onClick={() => saveDrafts(csvPreview, () => { setCsvPreview([]); setCsvName(''); })}
              className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-[#16A34A] text-white text-[13px] font-semibold hover:bg-[#15803D] cursor-pointer"
            >
              {saving && <Loader2 className="h-4 w-4 animate-spin" />}
              Barchasini bazaga qo‘shish
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
