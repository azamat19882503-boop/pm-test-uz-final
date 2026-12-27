import type { Difficulty, GradeLevel, Question, Subject } from '../types';
import type { ExamAttemptItem } from '../components/admin/types';

function escapeCsvCell(value: unknown): string {
  const str = String(value ?? '');
  if (/[",\n\r;]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

function triggerDownload(filename: string, content: string, mime = 'text/csv;charset=utf-8;'): void {
  const bom = '\uFEFF';
  const blob = new Blob([bom + content], { type: mime });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

const SUBJECT_NAMES: Record<Subject, string> = {
  matematika: 'Matematika',
  mantiq: 'Mantiq',
  ingliz_tili: 'Ingliz tili',
};

const LETTERS = ['A', 'B', 'C', 'D'];

export function exportQuestionsCsv(questions: Question[], filename = 'pm-ustoz-savollar.csv'): void {
  const header = [
    'ID',
    'Fan',
    'Sinf',
    'Hafta',
    'Qiyinlik',
    'Mavzu',
    'Savol',
    'A',
    'B',
    'C',
    'D',
    'Togri_javob',
    'Izoh',
    'Bepulmi',
    'Rasmlimi',
  ];
  const rows = questions.map((q) => [
    q.id,
    SUBJECT_NAMES[q.subject] || q.subject,
    q.grade,
    q.week,
    q.difficulty,
    q.topic,
    q.prompt,
    q.options[0] ?? '',
    q.options[1] ?? '',
    q.options[2] ?? '',
    q.options[3] ?? '',
    LETTERS[q.correctIndex] || 'A',
    q.explanation || '',
    q.isFreeTier ? 'Ha' : 'PRO',
    q.imageDataUrl || q.imageSvg ? 'Ha' : 'Yo‘q',
  ]);
  const csv = [header, ...rows].map((row) => row.map(escapeCsvCell).join(',')).join('\r\n');
  triggerDownload(filename, csv);
}

export function exportResultsCsv(attempts: ExamAttemptItem[], filename = 'pm-ustoz-natijalar.csv'): void {
  const header = [
    '#',
    'Ismi',
    'Holati',
    'Bolim',
    'Sinf',
    'Togri',
    'Jami',
    'Ball_foiz',
    'Vaqt_soniya',
    'Sana',
  ];
  const rows = attempts.map((a, idx) => [
    idx + 1,
    a.studentName,
    a.isGuest ? 'Mehmon' : 'Ro‘yxatdan o‘tgan',
    a.section,
    a.grade,
    a.correctCount,
    a.totalQuestions,
    `${a.scorePercent}%`,
    a.durationSeconds,
    new Date(a.createdAt).toLocaleString('uz-UZ'),
  ]);
  const csv = [header, ...rows].map((row) => row.map(escapeCsvCell).join(',')).join('\r\n');
  triggerDownload(filename, csv);
}

export function downloadQuestionTemplateCsv(): void {
  const header = ['subject', 'grade', 'week', 'difficulty', 'topic', 'prompt', 'A', 'B', 'C', 'D', 'correct', 'explanation', 'isFreeTier'];
  const sample = [
    [
      'matematika',
      '4-sinf',
      '1',
      'oson',
      'Sonlar va amallar',
      '36 + 48 yig‘indisi nechaga teng?',
      '74',
      '84',
      '82',
      '94',
      'B',
      '30 + 40 = 70 va 6 + 8 = 14. Jami: 70 + 14 = 84.',
      'true',
    ],
    [
      'mantiq',
      '4-sinf',
      '2',
      'orta',
      'Ketma-ketliklar',
      '2, 6, 12, 20, ? qatorida keyingi sonni toping.',
      '28',
      '30',
      '32',
      '26',
      'B',
      'Farqlar 4, 6, 8 ga oshmoqda. Keyingi farq 10: 20 + 10 = 30.',
      'false',
    ],
  ];
  const csv = [header, ...sample].map((row) => row.map(escapeCsvCell).join(',')).join('\r\n');
  triggerDownload('pm-ustoz-savol-shablon.csv', csv);
}

export interface ParsedDraftQuestion {
  subject: Subject;
  grade: GradeLevel;
  week: number;
  difficulty: Difficulty;
  topic: string;
  prompt: string;
  options: [string, string, string, string];
  correctIndex: number;
  explanation: string;
  isFreeTier: boolean;
}

function normalizeSubject(raw: string, fallback: Subject): Subject {
  const low = raw.toLowerCase();
  if (low.includes('mant') || low.includes('logic')) return 'mantiq';
  if (low.includes('ing') || low.includes('eng')) return 'ingliz_tili';
  if (low.includes('mat')) return 'matematika';
  return fallback;
}

function normalizeDifficulty(raw: string): Difficulty {
  const low = raw.toLowerCase();
  if (low.includes('oson') || low.includes('easy') || low === 'a') return 'oson';
  if (low.includes('qiyin') || low.includes('hard') || low === 'c') return 'qiyin';
  return 'orta';
}

function normalizeGrade(raw: string, fallback: GradeLevel): GradeLevel {
  if (raw.includes('3-4')) return '3-4-sinf';
  if (raw.includes('3')) return '3-sinf';
  if (raw.includes('4')) return '4-sinf';
  return fallback;
}

function letterToIndex(raw: string): number {
  const ch = raw.trim().toUpperCase()[0];
  const idx = LETTERS.indexOf(ch);
  return idx >= 0 ? idx : 0;
}

/**
 * Smart plain-text parser for Word / Telegram pasted questions:
 * Supports formats like:
 * 1. Savol matni
 * A) variant
 * *B) to'g'ri variant
 * C) variant
 * D) variant
 * Javob: B
 * Izoh: ...
 */
export function parseSmartImportText(
  rawText: string,
  defaults: { subject: Subject; grade: GradeLevel; week: number; difficulty: Difficulty; topic: string; isFreeTier: boolean },
): ParsedDraftQuestion[] {
  const text = rawText.replace(/\r\n/g, '\n').trim();
  if (!text) return [];

  const blocks = text
    .split(/\n(?=(?:\d+[.)]\s*|Savol\s*[:#\-]\s*|#\d+))/i)
    .map((b) => b.trim())
    .filter((b) => b.length > 8);

  const results: ParsedDraftQuestion[] = [];

  for (const block of blocks) {
    const lines = block.split('\n').map((l) => l.trim()).filter(Boolean);
    if (lines.length < 3) continue;

    let promptLines: string[] = [];
    const options: string[] = ['', '', '', ''];
    let correctIndex = -1;
    let explanation = '';
    let seenOption = false;

    for (const line of lines) {
      const ansMatch = line.match(/^(?:javob|to['‘’`]?g['‘’`]?ri\s*javob|answer)\s*[:=\-]\s*([A-D])/i);
      if (ansMatch) {
        correctIndex = letterToIndex(ansMatch[1]);
        continue;
      }
      const expMatch = line.match(/^(?:izoh|yechim|tushuntirish|explanation)\s*[:=\-]\s*(.+)/i);
      if (expMatch) {
        explanation = expMatch[1].trim();
        continue;
      }
      const optMatch = line.match(/^(\*)?\s*([A-D])[).:\-]\s*(.+)/i);
      if (optMatch) {
        seenOption = true;
        const isStarred = Boolean(optMatch[1]);
        const idx = letterToIndex(optMatch[2]);
        let optText = optMatch[3].trim();
        if (/\*+$/.test(optText)) {
          optText = optText.replace(/\*+$/, '').trim();
          correctIndex = idx;
        }
        if (isStarred) correctIndex = idx;
        if (idx >= 0 && idx < 4) options[idx] = optText;
        continue;
      }

      if (!seenOption) {
        const cleaned = line.replace(/^(?:\d+[.)]\s*|Savol\s*\d*\s*[:#\-]\s*)/i, '').trim();
        if (cleaned) promptLines.push(cleaned);
      } else if (explanation) {
        explanation += ` ${line}`;
      }
    }

    const prompt = promptLines.join(' ').trim();
    if (!prompt || options.filter(Boolean).length < 4) continue;
    if (correctIndex < 0 || correctIndex > 3) correctIndex = 0;

    results.push({
      subject: defaults.subject,
      grade: defaults.grade,
      week: Math.max(1, Math.min(36, defaults.week)),
      difficulty: defaults.difficulty,
      topic: defaults.topic.trim() || 'Umumiy',
      prompt: prompt.slice(0, 600),
      options: [
        options[0].slice(0, 200),
        options[1].slice(0, 200),
        options[2].slice(0, 200),
        options[3].slice(0, 200),
      ],
      correctIndex,
      explanation: explanation.slice(0, 800) || 'Savol shartini bosqichma-bosqich tahlil qilib yechiladi.',
      isFreeTier: defaults.isFreeTier,
    });
  }

  return results;
}

function splitCsvLine(line: string, delimiter: string): string[] {
  const result: string[] = [];
  let cur = '';
  let inQuotes = false;
  for (let i = 0; i < line.length; i += 1) {
    const ch = line[i];
    if (ch === '"') {
      if (inQuotes && line[i + 1] === '"') {
        cur += '"';
        i += 1;
      } else {
        inQuotes = !inQuotes;
      }
    } else if (ch === delimiter && !inQuotes) {
      result.push(cur.trim());
      cur = '';
    } else {
      cur += ch;
    }
  }
  result.push(cur.trim());
  return result;
}

export function parseCsvQuestions(
  csvText: string,
  defaults: { subject: Subject; grade: GradeLevel; week: number; difficulty: Difficulty; isFreeTier: boolean },
): ParsedDraftQuestion[] {
  const cleaned = csvText.replace(/^\uFEFF/, '').replace(/\r\n/g, '\n').trim();
  const lines = cleaned.split('\n').filter((l) => l.trim().length > 0);
  if (lines.length < 2) return [];

  const delimiter = lines[0].includes(';') && !lines[0].includes(',') ? ';' : ',';
  const headers = splitCsvLine(lines[0], delimiter).map((h) => h.toLowerCase().trim());

  const findCol = (names: string[]) => headers.findIndex((h) => names.some((n) => h.includes(n)));

  const colSubject = findCol(['subject', 'fan']);
  const colGrade = findCol(['grade', 'sinf']);
  const colWeek = findCol(['week', 'hafta']);
  const colDiff = findCol(['difficulty', 'qiyin']);
  const colTopic = findCol(['topic', 'mavzu']);
  const colPrompt = findCol(['prompt', 'savol', 'question']);
  const colA = findCol(['opt_a', 'variant_a']) >= 0 ? findCol(['opt_a', 'variant_a']) : headers.indexOf('a');
  const colB = findCol(['opt_b', 'variant_b']) >= 0 ? findCol(['opt_b', 'variant_b']) : headers.indexOf('b');
  const colC = findCol(['opt_c', 'variant_c']) >= 0 ? findCol(['opt_c', 'variant_c']) : headers.indexOf('c');
  const colD = findCol(['opt_d', 'variant_d']) >= 0 ? findCol(['opt_d', 'variant_d']) : headers.indexOf('d');
  const colCorrect = findCol(['correct', 'togri', 'javob']);
  const colExp = findCol(['explanation', 'izoh', 'yechim']);
  const colFree = findCol(['free', 'bepul']);

  const parsed: ParsedDraftQuestion[] = [];
  for (let i = 1; i < lines.length; i += 1) {
    const cells = splitCsvLine(lines[i], delimiter);
    const prompt = (colPrompt >= 0 ? cells[colPrompt] : cells[5])?.trim() || '';
    const optA = (colA >= 0 ? cells[colA] : cells[6])?.trim() || '';
    const optB = (colB >= 0 ? cells[colB] : cells[7])?.trim() || '';
    const optC = (colC >= 0 ? cells[colC] : cells[8])?.trim() || '';
    const optD = (colD >= 0 ? cells[colD] : cells[9])?.trim() || '';
    if (!prompt || !optA || !optB || !optC || !optD) continue;

    const rawCorrect = (colCorrect >= 0 ? cells[colCorrect] : cells[10]) || 'A';
    const rawFree = (colFree >= 0 ? cells[colFree] : '').toLowerCase();
    const isFreeTier =
      rawFree === 'true' || rawFree === 'ha' || rawFree === '1'
        ? true
        : rawFree === 'false' || rawFree === 'pro' || rawFree === '0'
          ? false
          : defaults.isFreeTier;

    const weekVal = Number(colWeek >= 0 ? cells[colWeek] : defaults.week);

    parsed.push({
      subject: colSubject >= 0 ? normalizeSubject(cells[colSubject] || '', defaults.subject) : defaults.subject,
      grade: colGrade >= 0 ? normalizeGrade(cells[colGrade] || '', defaults.grade) : defaults.grade,
      week: Number.isFinite(weekVal) ? Math.max(1, Math.min(36, Math.floor(weekVal))) : defaults.week,
      difficulty: colDiff >= 0 ? normalizeDifficulty(cells[colDiff] || '') : defaults.difficulty,
      topic: (colTopic >= 0 ? cells[colTopic] : '')?.trim().slice(0, 100) || 'Umumiy',
      prompt: prompt.slice(0, 600),
      options: [optA.slice(0, 200), optB.slice(0, 200), optC.slice(0, 200), optD.slice(0, 200)],
      correctIndex: letterToIndex(rawCorrect),
      explanation: (colExp >= 0 ? cells[colExp] : '')?.trim().slice(0, 800) || 'Yechim izohi kiritilmagan.',
      isFreeTier,
    });
  }
  return parsed;
}
