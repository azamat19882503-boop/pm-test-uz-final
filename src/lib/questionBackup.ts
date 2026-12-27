import * as XLSX from 'xlsx';
import type { Difficulty, GradeLevel, Question, Subject } from '../types.ts';

export const BACKUP_FILE_PREFIX = 'pm-ustoz-backup';
export const MAX_BACKUP_FILE_BYTES = 25 * 1024 * 1024; // 25 MB

const VALID_SUBJECTS: readonly Subject[] = ['matematika', 'mantiq', 'ingliz_tili'];
const VALID_DIFFICULTIES: readonly Difficulty[] = ['oson', 'orta', 'qiyin'];
const VALID_GRADES: readonly GradeLevel[] = ['3-sinf', '4-sinf', '3-4-sinf'];
const VALID_STATUSES: readonly ('published' | 'draft')[] = ['published', 'draft'];
const LETTERS = ['A', 'B', 'C', 'D'] as const;
const IMAGE_DATA_URL_RE = /^data:image\/(webp|jpeg|png);base64,[A-Za-z0-9+/=]+$/;
const SAFE_ID_RE = /^[a-zA-Z0-9_-]{1,128}$/;

export type RestorableQuestionDraft = Omit<
  Question,
  'totalAttempts' | 'wrongAttempts' | 'createdBy' | 'createdAt' | 'updatedAt'
>;

export interface SerializedQuestionRecord extends RestorableQuestionDraft {
  totalAttempts: number;
  wrongAttempts: number;
  createdBy: string;
  createdAt?: string | number | null;
  updatedAt?: string | number | null;
}

export interface QuestionBackupFile {
  app: 'PM-Ustoz';
  formatVersion: 1;
  exportedAt: string;
  count: number;
  questions: SerializedQuestionRecord[];
}

export interface ParsedBackupResult {
  items: RestorableQuestionDraft[];
  invalidCount: number;
  exportedAt: string | null;
}

export function getBackupDateStamp(date = new Date()): string {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

export function formatBackupFilename(ext: 'json' | 'xlsx', date = new Date()): string {
  return `${BACKUP_FILE_PREFIX}-${getBackupDateStamp(date)}.${ext}`;
}

function normalizeTimestampValue(value: unknown): string | number | null {
  if (value === null || value === undefined) return null;
  if (typeof value === 'string' || typeof value === 'number') return value;
  if (typeof value === 'object' && value !== null) {
    const maybeTs = value as { toDate?: () => Date; seconds?: number };
    if (typeof maybeTs.toDate === 'function') {
      try {
        return maybeTs.toDate().toISOString();
      } catch {
        return null;
      }
    }
    if (typeof maybeTs.seconds === 'number' && Number.isFinite(maybeTs.seconds)) {
      return new Date(maybeTs.seconds * 1000).toISOString();
    }
  }
  return null;
}

/** Neutralize Excel/Sheets formula injection for text cells */
function safeExcelCell(value: unknown): string | number | boolean {
  if (typeof value === 'number' || typeof value === 'boolean') return value;
  const text = String(value ?? '');
  if (/^[=+\-@\t\r]/.test(text)) {
    return `'${text}`;
  }
  return text;
}

export function serializeQuestionsForBackup(questions: Question[]): SerializedQuestionRecord[] {
  return questions.map((q) => {
    const record: SerializedQuestionRecord = {
      id: q.id,
      subject: q.subject,
      difficulty: q.difficulty,
      week: q.week,
      grade: q.grade,
      topic: q.topic,
      prompt: q.prompt,
      options: [
        q.options?.[0] ?? '',
        q.options?.[1] ?? '',
        q.options?.[2] ?? '',
        q.options?.[3] ?? '',
      ],
      correctIndex: q.correctIndex,
      explanation: q.explanation,
      isFreeTier: Boolean(q.isFreeTier),
      status: q.status === 'draft' ? 'draft' : 'published',
      totalAttempts: Number.isFinite(q.totalAttempts) ? Math.max(0, Math.floor(q.totalAttempts)) : 0,
      wrongAttempts: Number.isFinite(q.wrongAttempts) ? Math.max(0, Math.floor(q.wrongAttempts)) : 0,
      createdBy: q.createdBy || '',
      createdAt: normalizeTimestampValue(q.createdAt),
      updatedAt: normalizeTimestampValue(q.updatedAt),
    };

    if (typeof q.imageSvg === 'string' && q.imageSvg.trim()) {
      record.imageSvg = q.imageSvg;
    }
    if (typeof q.imageDataUrl === 'string' && q.imageDataUrl.trim()) {
      record.imageDataUrl = q.imageDataUrl;
    }
    if (Array.isArray(q.optionSvgs) && q.optionSvgs.length === 4) {
      record.optionSvgs = [
        q.optionSvgs[0] || '',
        q.optionSvgs[1] || '',
        q.optionSvgs[2] || '',
        q.optionSvgs[3] || '',
      ];
    }
    if (Array.isArray(q.optionImages) && q.optionImages.length === 4) {
      record.optionImages = [
        q.optionImages[0] || '',
        q.optionImages[1] || '',
        q.optionImages[2] || '',
        q.optionImages[3] || '',
      ];
    }
    return record;
  });
}

function triggerBlobDownload(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  window.setTimeout(() => URL.revokeObjectURL(url), 1500);
}

export function downloadQuestionsJsonBackup(questions: Question[], date = new Date()): string {
  const filename = formatBackupFilename('json', date);
  const payload: QuestionBackupFile = {
    app: 'PM-Ustoz',
    formatVersion: 1,
    exportedAt: date.toISOString(),
    count: questions.length,
    questions: serializeQuestionsForBackup(questions),
  };
  const blob = new Blob([JSON.stringify(payload, null, 2)], {
    type: 'application/json;charset=utf-8',
  });
  triggerBlobDownload(blob, filename);
  return filename;
}

export function downloadQuestionsXlsxBackup(questions: Question[], date = new Date()): string {
  const filename = formatBackupFilename('xlsx', date);
  const subjectLabel: Record<Subject, string> = {
    matematika: 'Matematika',
    mantiq: 'Mantiq',
    ingliz_tili: 'Ingliz tili',
  };
  const difficultyLabel: Record<Difficulty, string> = {
    oson: 'Oson',
    orta: 'O‘rta',
    qiyin: 'Qiyin',
  };

  const rows = questions.map((q) => {
    const hasVisual = Boolean(
      q.imageSvg ||
        q.imageDataUrl ||
        q.optionSvgs?.some(Boolean) ||
        q.optionImages?.some(Boolean),
    );
    const correctIdx = Math.max(0, Math.min(3, Math.floor(Number(q.correctIndex) || 0)));
    return {
      ID: safeExcelCell(q.id),
      Fan: safeExcelCell(subjectLabel[q.subject] || q.subject),
      Sinf: safeExcelCell(q.grade),
      Hafta: Math.max(1, Math.min(36, Math.floor(Number(q.week) || 1))),
      Qiyinlik: safeExcelCell(difficultyLabel[q.difficulty] || q.difficulty),
      Mavzu: safeExcelCell(q.topic),
      'Savol matni': safeExcelCell(q.prompt),
      'Variant A': safeExcelCell(q.options?.[0] ?? ''),
      'Variant B': safeExcelCell(q.options?.[1] ?? ''),
      'Variant C': safeExcelCell(q.options?.[2] ?? ''),
      'Variant D': safeExcelCell(q.options?.[3] ?? ''),
      "To'g'ri javob": LETTERS[correctIdx],
      'To‘g‘ri indeks (0-3)': correctIdx,
      Tushuntirish: safeExcelCell(q.explanation),
      'Bepul tarif': q.isFreeTier ? 'Ha' : 'Yo‘q',
      Holati: q.status === 'draft' ? 'Qoralama' : 'Nashr qilingan',
      Urinishlar: Number.isFinite(q.totalAttempts) ? Math.max(0, Math.floor(q.totalAttempts)) : 0,
      'Xato urinishlar': Number.isFinite(q.wrongAttempts)
        ? Math.max(0, Math.floor(q.wrongAttempts))
        : 0,
      'Rasm/SVG bormi': hasVisual ? 'Ha' : 'Yo‘q',
    };
  });

  const worksheet = XLSX.utils.json_to_sheet(rows);
  worksheet['!cols'] = [
    { wch: 24 },
    { wch: 14 },
    { wch: 10 },
    { wch: 8 },
    { wch: 10 },
    { wch: 22 },
    { wch: 52 },
    { wch: 22 },
    { wch: 22 },
    { wch: 22 },
    { wch: 22 },
    { wch: 12 },
    { wch: 12 },
    { wch: 48 },
    { wch: 12 },
    { wch: 14 },
    { wch: 12 },
    { wch: 14 },
    { wch: 14 },
  ];

  const workbook = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(workbook, worksheet, 'Savollar');
  XLSX.writeFile(workbook, filename);
  return filename;
}

export async function downloadFullQuestionBackup(
  questions: Question[],
): Promise<{ jsonFilename: string; xlsxFilename: string; count: number }> {
  const now = new Date();
  const jsonFilename = downloadQuestionsJsonBackup(questions, now);
  // Small delay so browsers allow both simultaneous file downloads reliably
  await new Promise<void>((resolve) => {
    window.setTimeout(resolve, 250);
  });
  const xlsxFilename = downloadQuestionsXlsxBackup(questions, now);
  return {
    jsonFilename,
    xlsxFilename,
    count: questions.length,
  };
}

function sanitizeDraftFromUnknown(raw: unknown): RestorableQuestionDraft | null {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  const obj = raw as Record<string, unknown>;

  const rawId = typeof obj.id === 'string' ? obj.id.trim().replace(/[^a-zA-Z0-9_-]/g, '_') : '';
  const id = SAFE_ID_RE.test(rawId) ? rawId : '';
  if (!id) return null;

  const subject = VALID_SUBJECTS.includes(obj.subject as Subject)
    ? (obj.subject as Subject)
    : null;
  if (!subject) return null;

  const difficulty: Difficulty = VALID_DIFFICULTIES.includes(obj.difficulty as Difficulty)
    ? (obj.difficulty as Difficulty)
    : 'orta';

  const grade: GradeLevel = VALID_GRADES.includes(obj.grade as GradeLevel)
    ? (obj.grade as GradeLevel)
    : '4-sinf';

  const weekNum = Math.floor(Number(obj.week));
  const week = Number.isFinite(weekNum) ? Math.max(1, Math.min(36, weekNum)) : 1;

  const rawPrompt = typeof obj.prompt === 'string' ? obj.prompt.trim().slice(0, 600) : '';
  if (rawPrompt.length < 8) return null;

  const rawOptions = Array.isArray(obj.options) ? obj.options : null;
  if (!rawOptions || rawOptions.length !== 4) return null;
  const options: [string, string, string, string] = [
    String(rawOptions[0] ?? '').trim().slice(0, 200),
    String(rawOptions[1] ?? '').trim().slice(0, 200),
    String(rawOptions[2] ?? '').trim().slice(0, 200),
    String(rawOptions[3] ?? '').trim().slice(0, 200),
  ];

  const correctRaw = Math.floor(Number(obj.correctIndex));
  if (!Number.isFinite(correctRaw) || correctRaw < 0 || correctRaw > 3) return null;

  const rawTopic = typeof obj.topic === 'string' ? obj.topic.trim().slice(0, 100) : '';
  const topic = rawTopic.length >= 2 ? rawTopic : 'Umumiy';

  const rawExplanation =
    typeof obj.explanation === 'string' ? obj.explanation.trim().slice(0, 800) : '';
  const explanation =
    rawExplanation.length >= 5 ? rawExplanation : 'Tushuntirish kiritilmagan.';

  const status: 'published' | 'draft' = VALID_STATUSES.includes(
    obj.status as 'published' | 'draft',
  )
    ? (obj.status as 'published' | 'draft')
    : 'published';

  const draft: RestorableQuestionDraft = {
    id,
    subject,
    difficulty,
    week,
    grade,
    topic,
    prompt: rawPrompt,
    options,
    correctIndex: correctRaw,
    explanation,
    isFreeTier: Boolean(obj.isFreeTier),
    status,
  };

  if (typeof obj.imageSvg === 'string' && obj.imageSvg.trim()) {
    draft.imageSvg = obj.imageSvg.trim().slice(0, 25000);
  }
  if (
    typeof obj.imageDataUrl === 'string' &&
    obj.imageDataUrl.length <= 150000 &&
    IMAGE_DATA_URL_RE.test(obj.imageDataUrl)
  ) {
    draft.imageDataUrl = obj.imageDataUrl;
  }
  if (Array.isArray(obj.optionSvgs) && obj.optionSvgs.length === 4) {
    const svgs: [string, string, string, string] = [
      typeof obj.optionSvgs[0] === 'string' ? obj.optionSvgs[0].trim().slice(0, 8000) : '',
      typeof obj.optionSvgs[1] === 'string' ? obj.optionSvgs[1].trim().slice(0, 8000) : '',
      typeof obj.optionSvgs[2] === 'string' ? obj.optionSvgs[2].trim().slice(0, 8000) : '',
      typeof obj.optionSvgs[3] === 'string' ? obj.optionSvgs[3].trim().slice(0, 8000) : '',
    ];
    if (svgs.some(Boolean)) {
      draft.optionSvgs = svgs;
    }
  }
  if (Array.isArray(obj.optionImages) && obj.optionImages.length === 4) {
    const imgs: [string, string, string, string] = [
      typeof obj.optionImages[0] === 'string' &&
      obj.optionImages[0].length <= 45000 &&
      IMAGE_DATA_URL_RE.test(obj.optionImages[0])
        ? obj.optionImages[0]
        : '',
      typeof obj.optionImages[1] === 'string' &&
      obj.optionImages[1].length <= 45000 &&
      IMAGE_DATA_URL_RE.test(obj.optionImages[1])
        ? obj.optionImages[1]
        : '',
      typeof obj.optionImages[2] === 'string' &&
      obj.optionImages[2].length <= 45000 &&
      IMAGE_DATA_URL_RE.test(obj.optionImages[2])
        ? obj.optionImages[2]
        : '',
      typeof obj.optionImages[3] === 'string' &&
      obj.optionImages[3].length <= 45000 &&
      IMAGE_DATA_URL_RE.test(obj.optionImages[3])
        ? obj.optionImages[3]
        : '',
    ];
    if (imgs.some(Boolean)) {
      draft.optionImages = imgs;
    }
  }

  return draft;
}

export function parseQuestionBackupJson(rawText: string): ParsedBackupResult {
  const parsed = JSON.parse(rawText) as unknown;
  let exportedAt: string | null = null;
  let list: unknown[] | null = null;

  if (Array.isArray(parsed)) {
    list = parsed;
  } else if (parsed && typeof parsed === 'object') {
    const wrapper = parsed as Record<string, unknown>;
    if (typeof wrapper.exportedAt === 'string') {
      exportedAt = wrapper.exportedAt;
    }
    if (Array.isArray(wrapper.questions)) {
      list = wrapper.questions;
    }
  }

  if (!list) {
    throw new Error('Zaxira fayl formati noto‘g‘ri. Savollar ro‘yxati topilmadi.');
  }

  const items: RestorableQuestionDraft[] = [];
  let invalidCount = 0;
  for (const entry of list) {
    const clean = sanitizeDraftFromUnknown(entry);
    if (clean) {
      items.push(clean);
    } else {
      invalidCount += 1;
    }
  }

  return {
    items,
    invalidCount,
    exportedAt,
  };
}
