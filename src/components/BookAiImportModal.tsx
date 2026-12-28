import { useMemo, useRef, useState } from 'react';
import {
  CheckCircle2,
  Crop,
  ImagePlus,
  Loader2,
  Save,
  Sparkles,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import type { Difficulty, GradeLevel, Question, QuestionStatus, Subject } from '../types.ts';
import {
  cropNormalizedRegion,
  sanitizeSvgMarkup,
} from '../lib/visualSanitizer.ts';
import { QuestionVisual } from './QuestionVisual.tsx';
import {
  computePromptSimilarity,
  DEFAULT_DEDUPE_THRESHOLD,
  normalizeForCompare,
} from '../lib/questionDedupe.ts';

const MAX_IMAGE_DIMENSION = 1400;
const JPEG_QUALITY = 0.78;
const TARGET_MAX_BYTES = 380 * 1024;
const CLIENT_REQUEST_TIMEOUT_MS = 56_000;

interface BookPageItem {
  id: string;
  name: string;
  dataUrl: string;
  base64: string;
  mimeType: string;
  width: number;
  height: number;
  sizeBytes: number;
}

function estimateBase64Bytes(base64: string): number {
  if (!base64) return 0;
  const padding = base64.endsWith('==') ? 2 : base64.endsWith('=') ? 1 : 0;
  return Math.max(0, Math.floor((base64.length * 3) / 4) - padding);
}

function loadImageElement(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error('Rasmni brauzerda o‘qib bo‘lmadi. Boshqa JPG/PNG/WebP rasm tanlang.'));
    img.src = src;
  });
}

/**
 * Resizes and compresses an image file or data URL in the browser via Canvas
 * so neither width nor height exceeds `maxDimension` (1400px by default),
 * encoding as JPEG (`0.78`) and adaptively stepping down quality/scale if
 * needed to keep the payload lightweight (~380 KB max) while preserving
 * crisp text and math formulas.
 */
async function compressBookImage(
  source: File | string,
  maxDimension = MAX_IMAGE_DIMENSION,
  initialQuality = JPEG_QUALITY,
): Promise<{
  dataUrl: string;
  base64: string;
  mimeType: string;
  width: number;
  height: number;
  sizeBytes: number;
}> {
  const isFile = typeof source !== 'string';
  const src = isFile ? URL.createObjectURL(source) : source;
  try {
    const img = await loadImageElement(src);
    const natW = Math.max(1, img.naturalWidth || 1);
    const natH = Math.max(1, img.naturalHeight || 1);
    const longestSide = Math.max(natW, natH);
    let scale = longestSide > maxDimension ? maxDimension / longestSide : 1;

    const mimeType = 'image/jpeg';
    const qualitySteps = [initialQuality, 0.7, 0.62, 0.54];
    let bestResult: {
      dataUrl: string;
      base64: string;
      width: number;
      height: number;
      sizeBytes: number;
    } | null = null;

    const render = (targetScale: number, quality: number) => {
      const width = Math.max(1, Math.round(natW * targetScale));
      const height = Math.max(1, Math.round(natH * targetScale));
      const canvas = document.createElement('canvas');
      canvas.width = width;
      canvas.height = height;
      const ctx = canvas.getContext('2d');
      if (!ctx) {
        throw new Error('Canvas konteksti ochilmadi. Brauzerni yangilab qayta urinib ko‘ring.');
      }
      ctx.fillStyle = '#FFFFFF';
      ctx.fillRect(0, 0, width, height);
      ctx.imageSmoothingEnabled = true;
      ctx.imageSmoothingQuality = 'high';
      ctx.drawImage(img, 0, 0, width, height);
      const dataUrl = canvas.toDataURL(mimeType, quality);
      const base64 = dataUrl.split(',')[1] || '';
      if (!base64) {
        throw new Error('Rasmni siqishda bo‘sh natija olindi.');
      }
      return {
        dataUrl,
        base64,
        width,
        height,
        sizeBytes: estimateBase64Bytes(base64),
      };
    };

    for (const q of qualitySteps) {
      const attempt = render(scale, q);
      bestResult = attempt;
      if (attempt.sizeBytes <= TARGET_MAX_BYTES) break;
    }

    // Last-resort gentle downscale if a very dense page still exceeds target size
    if (bestResult && bestResult.sizeBytes > TARGET_MAX_BYTES && Math.max(bestResult.width, bestResult.height) > 1000) {
      scale = scale * 0.82;
      const smaller = render(scale, 0.62);
      if (smaller.sizeBytes < bestResult.sizeBytes) {
        bestResult = smaller;
      }
    }

    if (!bestResult) {
      throw new Error('Rasmni siqishda bo‘sh natija olindi.');
    }

    return { ...bestResult, mimeType };
  } finally {
    if (isFile) URL.revokeObjectURL(src);
  }
}

function formatServerError(
  status: number,
  parsed: Record<string, unknown> | null,
  rawText: string,
): string {
  const serverMsg =
    typeof parsed?.error === 'string' && parsed.error.trim()
      ? parsed.error.trim()
      : typeof parsed?.message === 'string' && parsed.message.trim()
        ? parsed.message.trim()
        : '';
  if (serverMsg) {
    return `${serverMsg} (HTTP ${status})`;
  }
  const stripped = rawText
    .replace(/<[^>]+>/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 240);
  if (stripped) {
    return `Server xatosi (HTTP ${status}): ${stripped}`;
  }
  if (status === 413) {
    return 'Rasm hajmi juda katta (HTTP 413). Kichikroq rasm yuklab ko‘ring.';
  }
  if (status === 502 || status === 504) {
    return `Server vaqtida javob bermadi (HTTP ${status}). Qayta urinib ko‘ring.`;
  }
  return `Server bilan bog‘lanishda xatolik (HTTP ${status}).`;
}

interface ExtractedDraft {
  draftId: string;
  selected: boolean;
  pageIndex: number;
  subject: Subject;
  difficulty: Difficulty;
  grade: GradeLevel;
  week: number;
  topic: string;
  prompt: string;
  options: [string, string, string, string];
  correctIndex: number;
  explanation: string;
  status: QuestionStatus;
  isFreeTier: boolean;
  imageSvg: string;
  imageDataUrl: string;
  cropBox?: [number, number, number, number];
  optionSvgs: [string, string, string, string];
  optionImages: [string, string, string, string];
  isDuplicate?: boolean;
  similarityPercent?: number;
}

interface BookAiImportModalProps {
  open: boolean;
  onClose: () => void;
  isAdmin: boolean;
  existingQuestions?: Question[];
  onSaveBatch: (
    items: Omit<Question, 'totalAttempts' | 'wrongAttempts' | 'createdBy' | 'createdAt' | 'updatedAt'>[],
  ) => Promise<number>;
}

const OPTION_LETTERS = ['A', 'B', 'C', 'D'] as const;

export function BookAiImportModal({
  open,
  onClose,
  isAdmin,
  existingQuestions = [],
  onSaveBatch,
}: BookAiImportModalProps) {
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [step, setStep] = useState<'upload' | 'review'>('upload');
  const [pages, setPages] = useState<BookPageItem[]>([]);
  const [defaultSubject, setDefaultSubject] = useState<Subject>('matematika');
  const [defaultGrade, setDefaultGrade] = useState<GradeLevel>('4-sinf');
  const [defaultWeek, setDefaultWeek] = useState<number>(1);
  const [defaultStatus, setDefaultStatus] = useState<QuestionStatus>('published');
  const [defaultFreeTier, setDefaultFreeTier] = useState<boolean>(false);

  const [compressing, setCompressing] = useState(false);
  const [extracting, setExtracting] = useState(false);
  const [progressText, setProgressText] = useState('');
  const [errorText, setErrorText] = useState('');
  const [warnings, setWarnings] = useState<string[]>([]);

  const [drafts, setDrafts] = useState<ExtractedDraft[]>([]);
  const [saving, setSaving] = useState(false);
  const [editingSvgId, setEditingSvgId] = useState<string | null>(null);
  const [recropTarget, setRecropTarget] = useState<{
    draftId: string;
    pageIndex: number;
    box: [number, number, number, number];
  } | null>(null);

  const selectedCount = useMemo(() => drafts.filter((d) => d.selected).length, [drafts]);

  if (!open) return null;

  const handleFilesSelected = async (files: FileList | File[]) => {
    const incoming = Array.from(files).filter((f) => f.type.startsWith('image/'));
    if (incoming.length === 0) {
      setErrorText('Faqat rasm fayllarini (JPG, PNG, WebP) yuklang.');
      return;
    }

    const slotsLeft = Math.max(0, 10 - pages.length);
    if (slotsLeft === 0) {
      setErrorText('Bir martada ko‘pi bilan 10 ta kitob sahifasi yuklash mumkin.');
      return;
    }

    setErrorText('');
    setCompressing(true);
    try {
      const toProcess = incoming.slice(0, slotsLeft);
      const nextItems: BookPageItem[] = [];
      for (const file of toProcess) {
        const compressed = await compressBookImage(file, MAX_IMAGE_DIMENSION, JPEG_QUALITY);
        nextItems.push({
          id: `pg_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
          name: file.name,
          dataUrl: compressed.dataUrl,
          base64: compressed.base64,
          mimeType: compressed.mimeType,
          width: compressed.width,
          height: compressed.height,
          sizeBytes: compressed.sizeBytes,
        });
      }
      setPages((prev) => [...prev, ...nextItems]);
    } catch (err) {
      setErrorText(err instanceof Error ? err.message : 'Rasmni qayta ishlashda xatolik.');
    } finally {
      setCompressing(false);
    }
  };

  const handleExtract = async () => {
    if (pages.length === 0) {
      setErrorText('Kamida 1 ta kitob sahifasi rasmini yuklang.');
      return;
    }

    setExtracting(true);
    setErrorText('');
    setWarnings([]);
    const collectedDrafts: ExtractedDraft[] = [];
    const pageErrors: string[] = [];
    let fatalError = '';

    try {
      for (let i = 0; i < pages.length; i++) {
        const page = pages[i];
        const ready =
          page.mimeType === 'image/jpeg' &&
          page.width <= MAX_IMAGE_DIMENSION &&
          page.height <= MAX_IMAGE_DIMENSION &&
          page.sizeBytes > 0 &&
          page.sizeBytes <= TARGET_MAX_BYTES * 1.25 &&
          page.base64
            ? { base64: page.base64, mimeType: page.mimeType, sizeBytes: page.sizeBytes }
            : await compressBookImage(page.dataUrl, MAX_IMAGE_DIMENSION, JPEG_QUALITY);

        const sizeKb = Math.max(1, Math.round(ready.sizeBytes / 1024));
        setProgressText(`Sahifa tahlil qilinmoqda: ${i + 1} / ${pages.length} (~${sizeKb} KB)...`);

        const controller = new AbortController();
        const timeoutId = window.setTimeout(() => controller.abort(), CLIENT_REQUEST_TIMEOUT_MS);
        let res: Response;
        try {
          res = await fetch('/api/ai/extract-book-questions', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            signal: controller.signal,
            body: JSON.stringify({
              images: [{ data: ready.base64, mimeType: ready.mimeType, pageIndex: i }],
              defaultSubject,
              defaultGrade,
              defaultWeek,
            }),
          });
        } catch (fetchErr) {
          if (fetchErr instanceof DOMException && fetchErr.name === 'AbortError') {
            pageErrors.push(
              `${i + 1}-sahifa: Tahlil vaqti tugadi. Tiniqroq yoki kichikroq kesilgan rasm bilan qayta urinib ko‘ring.`,
            );
            continue;
          }
          pageErrors.push(
            `${i + 1}-sahifa: Tarmoq xatoligi (${fetchErr instanceof Error ? fetchErr.message : 'aloqa uzildi'}).`,
          );
          continue;
        } finally {
          window.clearTimeout(timeoutId);
        }

        const rawText = await res.text();
        let data: Record<string, unknown> | null = null;
        if (rawText) {
          try {
            const parsed = JSON.parse(rawText);
            if (parsed && typeof parsed === 'object') data = parsed as Record<string, unknown>;
          } catch {
            data = null;
          }
        }

        if (!res.ok) {
          const reason = formatServerError(res.status, data, rawText);
          if (
            res.status === 400 ||
            res.status === 401 ||
            res.status === 403 ||
            res.status === 404 ||
            res.status === 413 ||
            res.status === 429 ||
            res.status === 503
          ) {
            fatalError = reason;
            setErrorText(reason);
            break;
          }
          pageErrors.push(`${i + 1}-sahifa: ${reason}`);
          continue;
        }

        if (!data) {
          const reason = `Server JSON o‘rniga noto‘g‘ri javob qaytardi: ${rawText.slice(0, 180) || 'bo‘sh javob'}`;
          pageErrors.push(`${i + 1}-sahifa: ${reason}`);
          continue;
        }

        if (Array.isArray(data.errors) && data.errors.length > 0) {
          pageErrors.push(...data.errors.map((e: unknown) => String(e)));
        }

        const items = Array.isArray(data.questions) ? data.questions : [];
        for (const q of items) {
          let imageSvg = '';
          let imageDataUrl = '';
          let cropBox: [number, number, number, number] | undefined;

          if (q.visualType === 'svg' && q.visualSvg) {
            imageSvg = sanitizeSvgMarkup(q.visualSvg, 25000);
          } else if (q.visualType === 'crop' && Array.isArray(q.cropBox) && q.cropBox.length === 4) {
            cropBox = q.cropBox as [number, number, number, number];
            imageDataUrl = await cropNormalizedRegion(page.dataUrl, cropBox, {
              maxWidth: 520,
              paddingPct: 0.02,
              maxDataUrlLen: 120000,
            });
          }

          const optionSvgs: [string, string, string, string] = ['', '', '', ''];
          const optionImages: [string, string, string, string] = ['', '', '', ''];
          if (Array.isArray(q.optionVisuals) && q.optionVisuals.length === 4) {
            for (let oi = 0; oi < 4; oi++) {
              const ov = q.optionVisuals[oi];
              if (ov?.type === 'svg' && ov?.svg) {
                optionSvgs[oi] = sanitizeSvgMarkup(ov.svg, 8000);
              } else if (ov?.type === 'crop' && Array.isArray(ov?.cropBox) && ov.cropBox.length === 4) {
                optionImages[oi] = await cropNormalizedRegion(page.dataUrl, ov.cropBox, {
                  maxWidth: 220,
                  paddingPct: 0.02,
                  maxDataUrlLen: 40000,
                });
              }
            }
          }

          const rawPrompt = typeof q.prompt === 'string' ? q.prompt.trim().slice(0, 600) : '';
          const normPrompt = normalizeForCompare(rawPrompt);
          let bestSim = 0;
          for (const ex of existingQuestions) {
            const sim = computePromptSimilarity(normPrompt, normalizeForCompare(ex.prompt));
            if (sim > bestSim) bestSim = sim;
            if (bestSim >= 0.995) break;
          }
          if (bestSim < DEFAULT_DEDUPE_THRESHOLD) {
            for (const prev of collectedDrafts) {
              const sim = computePromptSimilarity(normPrompt, normalizeForCompare(prev.prompt));
              if (sim > bestSim) bestSim = sim;
              if (bestSim >= 0.995) break;
            }
          }
          const isDup = bestSim >= DEFAULT_DEDUPE_THRESHOLD;

          collectedDrafts.push({
            draftId: `ai_${Date.now()}_${collectedDrafts.length}_${Math.random().toString(36).slice(2, 5)}`,
            selected: !isDup,
            isDuplicate: isDup,
            similarityPercent: Math.round(bestSim * 100),
            pageIndex: i,
            subject: (['matematika', 'mantiq', 'ingliz_tili'].includes(q.subject)
              ? q.subject
              : defaultSubject) as Subject,
            difficulty: (['oson', 'orta', 'qiyin'].includes(q.difficulty)
              ? q.difficulty
              : 'orta') as Difficulty,
            grade: defaultGrade,
            week: defaultWeek,
            topic: typeof q.topic === 'string' && q.topic.trim() ? q.topic.trim().slice(0, 100) : 'Umumiy',
            prompt: rawPrompt,
            options: [
              String(q.options?.[0] ?? 'A').slice(0, 200),
              String(q.options?.[1] ?? 'B').slice(0, 200),
              String(q.options?.[2] ?? 'C').slice(0, 200),
              String(q.options?.[3] ?? 'D').slice(0, 200),
            ],
            correctIndex: Math.max(0, Math.min(3, Math.floor(Number(q.correctIndex) || 0))),
            explanation:
              typeof q.explanation === 'string' && q.explanation.trim().length >= 5
                ? q.explanation.trim().slice(0, 800)
                : 'Savol shartini bosqichma-bosqich tahlil qilib yechiladi.',
            status: defaultStatus,
            isFreeTier: defaultFreeTier,
            imageSvg,
            imageDataUrl,
            cropBox,
            optionSvgs,
            optionImages,
          });
        }
      }

      setWarnings(pageErrors);
      if (collectedDrafts.length > 0) {
        setDrafts(collectedDrafts);
        setStep('review');
      } else if (fatalError) {
        setErrorText(fatalError);
      } else if (pageErrors.length > 0) {
        setErrorText(pageErrors.join(' | '));
      } else {
        setErrorText('Yuklangan rasmlardan aniq test savollari topilmadi. Yana tiniqroq rasm yuklab ko‘ring.');
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      setErrorText(
        msg.toLowerCase().includes('failed to fetch')
          ? `Serverga ulanib bo‘lmadi (Failed to fetch). Internet yoki server holatini tekshiring.`
          : `Tahlil jarayonida xatolik: ${msg}`,
      );
    } finally {
      setExtracting(false);
      setProgressText('');
    }
  };

  const updateDraft = (draftId: string, patch: Partial<ExtractedDraft>) => {
    setDrafts((prev) => prev.map((d) => (d.draftId === draftId ? { ...d, ...patch } : d)));
  };

  const handleApplyRecrop = async () => {
    if (!recropTarget) return;
    const page = pages[recropTarget.pageIndex];
    if (!page) return;
    const cropped = await cropNormalizedRegion(page.dataUrl, recropTarget.box, {
      maxWidth: 520,
      paddingPct: 0.01,
      maxDataUrlLen: 120000,
    });
    updateDraft(recropTarget.draftId, {
      imageDataUrl: cropped,
      imageSvg: '',
      cropBox: recropTarget.box,
    });
    setRecropTarget(null);
  };

  const handleSaveSelected = async () => {
    const chosen = drafts.filter((d) => d.selected && !d.isDuplicate && d.prompt.trim().length >= 8);
    if (chosen.length === 0) {
      setErrorText('Saqlash uchun kamida 1 ta takrorlanmagan savolni belgilang (shart >= 8 belgi).');
      return;
    }

    setSaving(true);
    setErrorText('');
    try {
      const payload = chosen.map((d, idx) => {
        const cleanId = `ai_${Date.now().toString(36)}_${idx}_${Math.random().toString(36).slice(2, 5)}`
          .replace(/[^a-zA-Z0-9_-]/g, '')
          .slice(0, 64);
        const item: Omit<Question, 'totalAttempts' | 'wrongAttempts' | 'createdBy' | 'createdAt' | 'updatedAt'> = {
          id: cleanId,
          subject: d.subject,
          difficulty: d.difficulty,
          week: Math.max(1, Math.min(36, Math.floor(d.week))),
          grade: d.grade,
          topic: d.topic.trim().slice(0, 100) || 'Umumiy',
          prompt: d.prompt.trim().slice(0, 600),
          options: [
            d.options[0].trim().slice(0, 200) || 'A',
            d.options[1].trim().slice(0, 200) || 'B',
            d.options[2].trim().slice(0, 200) || 'C',
            d.options[3].trim().slice(0, 200) || 'D',
          ],
          correctIndex: d.correctIndex,
          explanation: d.explanation.trim().slice(0, 800) || 'Bosqichma-bosqich yechiladi.',
          isFreeTier: d.isFreeTier,
          status: d.status,
        };
        const safeSvg = d.imageSvg ? sanitizeSvgMarkup(d.imageSvg, 25000) : '';
        if (safeSvg) item.imageSvg = safeSvg;
        else if (d.imageDataUrl) item.imageDataUrl = d.imageDataUrl;

        const hasOptSvgs = d.optionSvgs.some((s) => Boolean(s));
        if (hasOptSvgs) {
          item.optionSvgs = [
            sanitizeSvgMarkup(d.optionSvgs[0], 8000),
            sanitizeSvgMarkup(d.optionSvgs[1], 8000),
            sanitizeSvgMarkup(d.optionSvgs[2], 8000),
            sanitizeSvgMarkup(d.optionSvgs[3], 8000),
          ];
        }
        const hasOptImgs = d.optionImages.some((s) => Boolean(s));
        if (hasOptImgs) {
          item.optionImages = [
            d.optionImages[0],
            d.optionImages[1],
            d.optionImages[2],
            d.optionImages[3],
          ];
        }
        return item;
      });

      await onSaveBatch(payload);
      setStep('upload');
      setPages([]);
      setDrafts([]);
      setWarnings([]);
      onClose();
    } catch (err) {
      setErrorText(err instanceof Error ? err.message : 'Bazaga saqlashda xatolik yuz berdi.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-[#0F2140]/60 backdrop-blur-[2px] flex items-center justify-center p-3 sm:p-5">
      <div className="bg-white rounded-3xl w-full max-w-5xl max-h-[92vh] flex flex-col overflow-hidden shadow-2xl border border-[#D6E4F7]">
        {/* Header */}
        <div className="px-6 py-4 border-b border-[#E6EEF7] flex items-center justify-between gap-4 bg-gradient-to-r from-[#EFF6FF] via-white to-[#ECFDF5]">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-10 h-10 rounded-xl bg-gradient-to-br from-[#2563EB] to-[#0D9488] text-white flex items-center justify-center shrink-0">
              <Sparkles className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <h2 className="font-display text-lg sm:text-xl font-extrabold text-[#0F2140] truncate">
                Kitob rasmlaridan AI test yuklash
              </h2>
              <p className="text-xs text-[#425470] truncate">
                1–10 ta sahifa · Savol, SVG diagramma va avtomatik qirqilgan rasmlar
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Yopish"
            className="w-9 h-9 rounded-xl hover:bg-slate-100 text-slate-500 flex items-center justify-center cursor-pointer shrink-0"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto p-5 sm:p-6 space-y-5">
          {errorText && (
            <div className="p-3.5 rounded-xl bg-red-50 border border-red-200 text-xs sm:text-sm text-red-900 font-medium">
              {errorText}
            </div>
          )}

          {warnings.length > 0 && (
            <div className="p-3.5 rounded-xl bg-amber-50 border border-amber-200 text-xs text-amber-900 space-y-1">
              <div className="font-bold">Ayrim sahifalarda eslatmalar:</div>
              {warnings.map((w, i) => (
                <div key={i}>• {w}</div>
              ))}
            </div>
          )}

          {step === 'upload' && (
            <div className="space-y-5">
              {/* Drop Zone */}
              <div
                onDragOver={(e) => e.preventDefault()}
                onDrop={(e) => {
                  e.preventDefault();
                  if (e.dataTransfer.files) void handleFilesSelected(e.dataTransfer.files);
                }}
                className="rounded-2xl border-2 border-dashed border-[#93C5FD] bg-[#F5FAFF] hover:bg-[#EFF6FF] transition-colors p-7 sm:p-9 text-center space-y-3"
              >
                <input
                  ref={fileInputRef}
                  type="file"
                  accept="image/*"
                  multiple
                  className="hidden"
                  onChange={(e) => {
                    if (e.target.files) void handleFilesSelected(e.target.files);
                    e.target.value = '';
                  }}
                />
                <div className="w-12 h-12 rounded-2xl bg-[#DBEAFE] text-[#1D4ED8] flex items-center justify-center mx-auto">
                  {compressing ? <Loader2 className="w-6 h-6 animate-spin" /> : <ImagePlus className="w-6 h-6" />}
                </div>
                <div className="space-y-1">
                  <div className="font-display font-bold text-base text-[#0F2140]">
                    Kitob sahifalari rasmlarini shu yerga tashlang ({pages.length}/10)
                  </div>
                  <p className="text-xs text-[#425470]">
                    JPG, PNG yoki WebP · Tiniq va tekis olingan rasm yaxshiroq natija beradi
                  </p>
                </div>
                <button
                  type="button"
                  disabled={compressing || pages.length >= 10}
                  onClick={() => fileInputRef.current?.click()}
                  className="btn-primary-soft h-10 px-5 rounded-xl text-xs font-bold inline-flex items-center gap-2 cursor-pointer disabled:opacity-60"
                >
                  <Upload className="w-4 h-4" />
                  <span>Rasmlarni tanlash</span>
                </button>
              </div>

              {/* Thumbnails */}
              {pages.length > 0 && (
                <div className="grid grid-cols-2 sm:grid-cols-5 gap-3">
                  {pages.map((p, idx) => (
                    <div
                      key={p.id}
                      className="relative group rounded-xl border border-[#DDE6F2] bg-slate-50 overflow-hidden aspect-[3/4]"
                    >
                      <img src={p.dataUrl} alt={p.name} className="w-full h-full object-cover" />
                      <div className="absolute top-1.5 left-1.5 px-2 py-0.5 rounded-md bg-[#0F2140]/80 text-white text-[10px] font-bold">
                        {idx + 1}-sahifa
                      </div>
                      <div className="absolute bottom-1.5 left-1.5 px-1.5 py-0.5 rounded bg-[#0F2140]/75 text-white text-[10px] font-medium">
                        {Math.max(1, Math.round(p.sizeBytes / 1024))} KB
                      </div>
                      <button
                        type="button"
                        onClick={() => setPages((prev) => prev.filter((item) => item.id !== p.id))}
                        aria-label="Sahifani o‘chirish"
                        className="absolute top-1.5 right-1.5 w-6 h-6 rounded-md bg-red-600 text-white flex items-center justify-center opacity-90 hover:opacity-100 cursor-pointer"
                      >
                        <Trash2 className="w-3 h-3" />
                      </button>
                    </div>
                  ))}
                </div>
              )}

              {/* Default Metadata Controls */}
              <div className="card-soft rounded-2xl p-4 grid grid-cols-2 sm:grid-cols-5 gap-3 items-end">
                <label className="text-xs font-medium text-slate-600 space-y-1">
                  <span>Standart fan</span>
                  <select
                    value={defaultSubject}
                    onChange={(e) => setDefaultSubject(e.target.value as Subject)}
                    className="w-full h-9 px-2.5 rounded-lg border border-[#DDE6F2] bg-white text-xs text-[#10203A]"
                  >
                    <option value="matematika">Matematika</option>
                    <option value="mantiq">Tanqidiy fikrlash</option>
                    <option value="ingliz_tili">Ingliz tili</option>
                  </select>
                </label>
                <label className="text-xs font-medium text-slate-600 space-y-1">
                  <span>Sinf</span>
                  <select
                    value={defaultGrade}
                    onChange={(e) => setDefaultGrade(e.target.value as GradeLevel)}
                    className="w-full h-9 px-2.5 rounded-lg border border-[#DDE6F2] bg-white text-xs text-[#10203A]"
                  >
                    <option value="3-sinf">3-sinf</option>
                    <option value="4-sinf">4-sinf</option>
                    <option value="3-4-sinf">3–4-sinf</option>
                  </select>
                </label>
                <label className="text-xs font-medium text-slate-600 space-y-1">
                  <span>Hafta (1–36)</span>
                  <input
                    type="number"
                    min={1}
                    max={36}
                    value={defaultWeek}
                    onChange={(e) => setDefaultWeek(Math.max(1, Math.min(36, Number(e.target.value) || 1)))}
                    className="w-full h-9 px-2.5 rounded-lg border border-[#DDE6F2] font-mono text-xs text-[#10203A]"
                  />
                </label>
                <label className="text-xs font-medium text-slate-600 space-y-1">
                  <span>Holat</span>
                  <select
                    value={defaultStatus}
                    onChange={(e) => setDefaultStatus(e.target.value as QuestionStatus)}
                    className="w-full h-9 px-2.5 rounded-lg border border-[#DDE6F2] bg-white text-xs text-[#10203A]"
                  >
                    <option value="published">Nashr qilingan</option>
                    <option value="draft">Qoralama</option>
                  </select>
                </label>
                <label className="flex items-center gap-2 h-9 px-2.5 rounded-lg border border-[#DDE6F2] bg-[#F8FAFD] text-xs font-medium text-[#10203A] cursor-pointer">
                  <input
                    type="checkbox"
                    checked={defaultFreeTier}
                    onChange={(e) => setDefaultFreeTier(e.target.checked)}
                    className="accent-[#2563EB]"
                  />
                  <span>Bepul tarif</span>
                </label>
              </div>

              {extracting && (
                <div className="p-4 rounded-2xl bg-[#EFF6FF] border border-[#BFDBFE] flex items-center gap-3 text-sm font-semibold text-[#1E3A8A]">
                  <Loader2 className="w-5 h-5 animate-spin text-[#2563EB] shrink-0" />
                  <span>{progressText || 'Sahifalar tahlil qilinmoqda...'}</span>
                </div>
              )}
            </div>
          )}

          {step === 'review' && (
            <div className="space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="text-sm font-bold text-[#0F2140] flex items-center gap-2">
                  <CheckCircle2 className="w-4 h-4 text-[#059669]" />
                  <span>
                    {drafts.length} ta savol ajratildi · {selectedCount} tasi saqlashga belgilangan
                  </span>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      const allSelected = drafts.every((d) => d.selected);
                      setDrafts((prev) => prev.map((d) => ({ ...d, selected: !allSelected })));
                    }}
                    className="h-8 px-3 rounded-lg border border-[#DDE6F2] bg-white text-xs font-semibold text-[#10203A] hover:bg-slate-50 cursor-pointer"
                  >
                    {drafts.every((d) => d.selected) ? 'Belgilarni olish' : 'Barchasini belgilash'}
                  </button>
                  <button
                    type="button"
                    onClick={() => setStep('upload')}
                    className="h-8 px-3 rounded-lg border border-[#DDE6F2] bg-white text-xs font-semibold text-[#2563EB] hover:bg-[#EFF6FF] cursor-pointer"
                  >
                    ← Sahifalarga qaytish
                  </button>
                </div>
              </div>

              <div className="space-y-4">
                {drafts.map((d, idx) => (
                  <div
                    key={d.draftId}
                    className={`rounded-2xl border p-4 sm:p-5 space-y-4 transition-all ${
                      d.selected ? 'border-[#93C5FD] bg-white shadow-sm' : 'border-slate-200 bg-slate-50/70 opacity-75'
                    }`}
                  >
                    {/* Card Header */}
                    <div className="flex flex-wrap items-center justify-between gap-3 pb-3 border-b border-[#E6EEF7]">
                      <label className={`flex items-center gap-2.5 ${d.isDuplicate ? 'cursor-not-allowed' : 'cursor-pointer'}`}>
                        <input
                          type="checkbox"
                          checked={d.isDuplicate ? false : d.selected}
                          disabled={d.isDuplicate}
                          onChange={(e) => {
                            if (!d.isDuplicate) {
                              updateDraft(d.draftId, { selected: e.target.checked });
                            }
                          }}
                          className="w-4 h-4 accent-[#2563EB] disabled:opacity-40"
                        />
                        <span className="font-display font-bold text-sm text-[#0F2140]">
                          #{idx + 1} · {d.pageIndex + 1}-sahifa
                        </span>
                        {d.isDuplicate && (
                          <span className="px-2 py-0.5 rounded-lg bg-amber-100 border border-amber-300 text-[11px] font-bold text-amber-900">
                            Takrorlangan savol ({d.similarityPercent || 100}% o‘xshash — o‘tkazib yuboriladi)
                          </span>
                        )}
                      </label>

                      <div className="flex flex-wrap items-center gap-2">
                        <select
                          value={d.subject}
                          onChange={(e) => updateDraft(d.draftId, { subject: e.target.value as Subject })}
                          className="h-8 px-2 rounded-lg border border-[#DDE6F2] bg-white text-xs"
                        >
                          <option value="matematika">Matematika</option>
                          <option value="mantiq">Tanqidiy fikrlash</option>
                          <option value="ingliz_tili">Ingliz tili</option>
                        </select>
                        <select
                          value={d.difficulty}
                          onChange={(e) => updateDraft(d.draftId, { difficulty: e.target.value as Difficulty })}
                          className="h-8 px-2 rounded-lg border border-[#DDE6F2] bg-white text-xs"
                        >
                          <option value="oson">Oson</option>
                          <option value="orta">O‘rta</option>
                          <option value="qiyin">Qiyin</option>
                        </select>
                        <input
                          type="text"
                          value={d.topic}
                          onChange={(e) => updateDraft(d.draftId, { topic: e.target.value })}
                          placeholder="Mavzu"
                          className="h-8 px-2.5 rounded-lg border border-[#DDE6F2] text-xs w-32"
                        />
                        <button
                          type="button"
                          onClick={() => setDrafts((prev) => prev.filter((item) => item.draftId !== d.draftId))}
                          aria-label="O‘chirish"
                          className="w-8 h-8 rounded-lg hover:bg-red-50 text-red-600 flex items-center justify-center cursor-pointer"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </div>
                    </div>

                    {/* Prompt */}
                    <textarea
                      rows={2}
                      value={d.prompt}
                      onChange={(e) => updateDraft(d.draftId, { prompt: e.target.value })}
                      className="w-full p-3 rounded-xl border border-[#DDE6F2] text-sm font-medium text-[#0F2140] focus:outline-none focus:ring-2 focus:ring-[#2563EB]"
                      placeholder="Savol sharti..."
                    />

                    {/* Visual Preview & Controls */}
                    <div className="space-y-2">
                      {(d.imageSvg || d.imageDataUrl) && (
                        <div className="flex flex-col sm:flex-row sm:items-center gap-3">
                          <QuestionVisual svg={d.imageSvg} dataUrl={d.imageDataUrl} alt={`Savol ${idx + 1} chizmasi`} />
                          <div className="flex flex-wrap sm:flex-col gap-2">
                            {pages[d.pageIndex] && (
                              <button
                                type="button"
                                onClick={() =>
                                  setRecropTarget({
                                    draftId: d.draftId,
                                    pageIndex: d.pageIndex,
                                    box: d.cropBox || [150, 150, 600, 850],
                                  })
                                }
                                className="h-8 px-3 rounded-lg border border-[#DDE6F2] bg-white hover:bg-[#EFF6FF] text-xs font-semibold text-[#1D4ED8] inline-flex items-center gap-1.5 cursor-pointer"
                              >
                                <Crop className="w-3.5 h-3.5" />
                                <span>Qayta qirqish</span>
                              </button>
                            )}
                            <button
                              type="button"
                              onClick={() => setEditingSvgId(editingSvgId === d.draftId ? null : d.draftId)}
                              className="h-8 px-3 rounded-lg border border-[#DDE6F2] bg-white hover:bg-slate-50 text-xs font-semibold text-[#10203A] cursor-pointer"
                            >
                              {editingSvgId === d.draftId ? 'SVG yopish' : 'SVG tahrirlash'}
                            </button>
                            <button
                              type="button"
                              onClick={() => updateDraft(d.draftId, { imageSvg: '', imageDataUrl: '' })}
                              className="h-8 px-3 rounded-lg border border-red-200 bg-red-50 hover:bg-red-100 text-xs font-semibold text-red-700 cursor-pointer"
                            >
                              Rasmni olib tashlash
                            </button>
                          </div>
                        </div>
                      )}

                      {!d.imageSvg && !d.imageDataUrl && pages[d.pageIndex] && (
                        <div className="flex flex-wrap items-center gap-2">
                          <button
                            type="button"
                            onClick={() =>
                              setRecropTarget({
                                draftId: d.draftId,
                                pageIndex: d.pageIndex,
                                box: [200, 150, 550, 850],
                              })
                            }
                            className="h-8 px-3 rounded-lg border border-[#DDE6F2] bg-[#F8FAFD] hover:bg-[#EFF6FF] text-xs font-semibold text-[#1D4ED8] inline-flex items-center gap-1.5 cursor-pointer"
                          >
                            <Crop className="w-3.5 h-3.5" />
                            <span>Sahifadan rasm qirqish</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => setEditingSvgId(editingSvgId === d.draftId ? null : d.draftId)}
                            className="h-8 px-3 rounded-lg border border-[#DDE6F2] bg-[#F8FAFD] hover:bg-slate-100 text-xs font-semibold text-[#425470] cursor-pointer"
                          >
                            SVG kod kiritish
                          </button>
                        </div>
                      )}

                      {editingSvgId === d.draftId && (
                        <textarea
                          rows={4}
                          value={d.imageSvg}
                          onChange={(e) => updateDraft(d.draftId, { imageSvg: e.target.value, imageDataUrl: '' })}
                          placeholder='<svg viewBox="0 0 320 200" xmlns="http://www.w3.org/2000/svg">...</svg>'
                          className="w-full p-2.5 rounded-xl border border-[#DDE6F2] font-mono text-[11px] bg-slate-50 text-[#0F2140]"
                        />
                      )}
                    </div>

                    {/* Options */}
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                      {d.options.map((opt, oi) => {
                        const isCorrect = d.correctIndex === oi;
                        const optSvg = d.optionSvgs[oi];
                        const optImg = d.optionImages[oi];
                        return (
                          <div
                            key={oi}
                            className={`rounded-xl border p-2.5 flex items-start gap-2 ${
                              isCorrect ? 'border-emerald-400 bg-emerald-50/60' : 'border-[#DDE6F2] bg-white'
                            }`}
                          >
                            <input
                              type="radio"
                              name={`correct_${d.draftId}`}
                              checked={isCorrect}
                              onChange={() => updateDraft(d.draftId, { correctIndex: oi })}
                              className="mt-2 accent-emerald-600 cursor-pointer"
                              aria-label={`${OPTION_LETTERS[oi]} to‘g‘ri javob`}
                            />
                            <div className="flex-1 space-y-1.5 min-w-0">
                              <input
                                type="text"
                                value={opt}
                                onChange={(e) => {
                                  const nextOpts = [...d.options] as [string, string, string, string];
                                  nextOpts[oi] = e.target.value;
                                  updateDraft(d.draftId, { options: nextOpts });
                                }}
                                placeholder={`${OPTION_LETTERS[oi]} varianti`}
                                className="w-full h-8 px-2 rounded-lg border border-[#DDE6F2] bg-white text-xs text-[#0F2140]"
                              />
                              {(optSvg || optImg) && (
                                <QuestionVisual
                                  svg={optSvg}
                                  dataUrl={optImg}
                                  compact
                                  allowZoom={false}
                                  alt={`${OPTION_LETTERS[oi]} chizmasi`}
                                />
                              )}
                            </div>
                          </div>
                        );
                      })}
                    </div>

                    {/* Explanation */}
                    <input
                      type="text"
                      value={d.explanation}
                      onChange={(e) => updateDraft(d.draftId, { explanation: e.target.value })}
                      placeholder="Qisqa tushuntirish..."
                      className="w-full h-9 px-3 rounded-xl border border-[#DDE6F2] text-xs text-slate-700 bg-[#F8FAFD]"
                    />
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="px-6 py-4 border-t border-[#E6EEF7] bg-white flex flex-wrap items-center justify-between gap-3">
          <div className="text-xs text-slate-500">
            {!isAdmin
              ? 'Ko‘rish rejimi: saqlangan savollar vaqtincha brauzerda ko‘rinadi.'
              : 'Saqlashda Firestore questionsVersion avtomatik +1 ga oshiriladi.'}
          </div>
          <div className="flex items-center gap-2.5">
            <button
              type="button"
              onClick={onClose}
              className="h-10 px-4 rounded-xl border border-[#DDE6F2] bg-white hover:bg-slate-50 text-xs font-semibold text-[#10203A] cursor-pointer"
            >
              Bekor qilish
            </button>
            {step === 'upload' ? (
              <button
                type="button"
                disabled={extracting || pages.length === 0}
                onClick={() => void handleExtract()}
                className="btn-primary-soft h-10 px-5 rounded-xl text-xs font-bold inline-flex items-center gap-2 cursor-pointer disabled:opacity-60"
              >
                {extracting ? <Loader2 className="w-4 h-4 animate-spin" /> : <Sparkles className="w-4 h-4" />}
                <span>{extracting ? 'Tahlil qilinmoqda...' : `Savollarni ajratish (${pages.length})`}</span>
              </button>
            ) : (
              <button
                type="button"
                disabled={saving || selectedCount === 0}
                onClick={() => void handleSaveSelected()}
                className="btn-primary-soft h-10 px-5 rounded-xl text-xs font-bold inline-flex items-center gap-2 cursor-pointer disabled:opacity-60"
              >
                {saving ? <Loader2 className="w-4 h-4 animate-spin" /> : <Save className="w-4 h-4" />}
                <span>
                  {saving ? 'Saqlanmoqda...' : `Firestore bazasiga saqlash (${selectedCount} ta)`}
                </span>
              </button>
            )}
          </div>
        </div>
      </div>

      {/* Inline Re-Crop Modal */}
      {recropTarget && pages[recropTarget.pageIndex] && (
        <div
          className="fixed inset-0 z-[80] bg-[#0F2140]/75 flex items-center justify-center p-4"
          onClick={() => setRecropTarget(null)}
        >
          <div
            className="bg-white rounded-3xl p-5 max-w-2xl w-full max-h-[90vh] overflow-y-auto space-y-4 shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between">
              <h3 className="font-display font-bold text-base text-[#0F2140]">
                Rasm sohasini aniq qirqish ({recropTarget.pageIndex + 1}-sahifa)
              </h3>
              <button
                type="button"
                onClick={() => setRecropTarget(null)}
                className="w-8 h-8 rounded-lg hover:bg-slate-100 flex items-center justify-center cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="relative rounded-xl overflow-hidden border border-[#D6E4F7] bg-slate-100">
              <img
                src={pages[recropTarget.pageIndex].dataUrl}
                alt="Qirqish sahifasi"
                className="w-full h-auto block"
              />
              <div
                className="absolute border-2 border-[#2563EB] bg-[#2563EB]/20 pointer-events-none"
                style={{
                  top: `${recropTarget.box[0] / 10}%`,
                  left: `${recropTarget.box[1] / 10}%`,
                  height: `${Math.max(2, (recropTarget.box[2] - recropTarget.box[0]) / 10)}%`,
                  width: `${Math.max(2, (recropTarget.box[3] - recropTarget.box[1]) / 10)}%`,
                }}
              />
            </div>

            <div className="grid grid-cols-2 gap-3 text-xs">
              {(
                [
                  { label: 'Yuqori (ymin)', idx: 0 },
                  { label: 'Chap (xmin)', idx: 1 },
                  { label: 'Pastki (ymax)', idx: 2 },
                  { label: 'O‘ng (xmax)', idx: 3 },
                ] as const
              ).map(({ label, idx }) => (
                <label key={label} className="space-y-1">
                  <div className="flex justify-between font-medium text-slate-600">
                    <span>{label}</span>
                    <span className="font-mono">{recropTarget.box[idx]}</span>
                  </div>
                  <input
                    type="range"
                    min={0}
                    max={1000}
                    value={recropTarget.box[idx]}
                    onChange={(e) => {
                      const next = [...recropTarget.box] as [number, number, number, number];
                      next[idx] = Number(e.target.value);
                      setRecropTarget({ ...recropTarget, box: next });
                    }}
                    className="w-full accent-[#2563EB]"
                  />
                </label>
              ))}
            </div>

            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setRecropTarget(null)}
                className="h-9 px-4 rounded-xl border border-[#DDE6F2] text-xs font-semibold cursor-pointer"
              >
                Bekor
              </button>
              <button
                type="button"
                onClick={() => void handleApplyRecrop()}
                className="btn-primary-soft h-9 px-4 rounded-xl text-xs font-bold cursor-pointer"
              >
                Qirqib qo‘llash
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
