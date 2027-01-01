import type { Express, Request, Response } from 'express';
import { sanitizeString } from '../shared.js';
import {
  createTextInteractionWithFallback,
  getApiErrorMessage,
  hasConfiguredGeminiKey,
  stripJsonCodeFences,
} from './shared.js';

const BOOK_EXTRACT_ROUTE_BUDGET_MS = 52_000;
const BOOK_EXTRACT_PAGE_TIMEOUT_MS = 48_000;
const MIN_PAGE_BUDGET_MS = 6_000;

export function registerBookExtractRoutes(app: Express): void {
  // 8. Extract structured questions + SVG diagrams / crop bounding boxes from 1-10 book page images
  app.post('/api/ai/extract-book-questions', async (req: Request, res: Response) => {
    try {
      if (!hasConfiguredGeminiKey()) {
        return res.status(503).json({
          error:
            "Serverda GEMINI_API_KEY sozlanmagan. Settings → Secrets bo‘limidan API kalitini qo‘shing va qayta urinib ko‘ring.",
        });
      }

      const rawImages = Array.isArray(req.body?.images) ? req.body.images.slice(0, 10) : [];
      if (rawImages.length === 0) {
        return res.status(400).json({ error: 'Kamida 1 ta kitob sahifasi rasmini yuklang.' });
      }

      const defaultSubject = ['matematika', 'mantiq', 'ingliz_tili'].includes(req.body?.defaultSubject)
        ? String(req.body.defaultSubject)
        : 'matematika';
      const defaultGrade = ['3-sinf', '4-sinf', '3-4-sinf'].includes(req.body?.defaultGrade)
        ? String(req.body.defaultGrade)
        : '4-sinf';
      const defaultWeek = Math.max(1, Math.min(36, Math.floor(Number(req.body?.defaultWeek) || 1)));

      const validBox = (val: unknown): [number, number, number, number] | undefined => {
        if (!Array.isArray(val) || val.length !== 4) return undefined;
        const nums = val.map((n) => Number(n));
        if (nums.some((n) => !Number.isFinite(n))) return undefined;
        const y1 = Math.max(0, Math.min(1000, Math.round(Math.min(nums[0], nums[2]))));
        const x1 = Math.max(0, Math.min(1000, Math.round(Math.min(nums[1], nums[3]))));
        const y2 = Math.max(0, Math.min(1000, Math.round(Math.max(nums[0], nums[2]))));
        const x2 = Math.max(0, Math.min(1000, Math.round(Math.max(nums[1], nums[3]))));
        if (x2 - x1 < 20 || y2 - y1 < 20) return undefined;
        return [y1, x1, y2, x2];
      };

      const extractPrompt = [
        `Sahifadagi barcha test savollarini JSON qilib ajrat. Standart: fan=${defaultSubject}, sinf=${defaultGrade}, hafta=${defaultWeek}.`,
        `Qoidalar:`,
        `- Til: o‘zbek lotin (ingliz tili savol matni aslida qolsin).`,
        `- Aynan 4 variant (5 ta bo‘lsa to‘g‘risini saqlab 4 tasini ol; faqat rasmli variantga "A shakl".."D shakl" yoz).`,
        `- correctIndex: 0..3; javob kaliti bo‘lmasa o‘zing yechib top.`,
        `- visualType: oddiy shakl/burchak/soat/son o‘qi/jadval/diagramma/kasr/panjara -> "svg" (visualSvg: toza <svg viewBox="0 0 320 200" xmlns="http://www.w3.org/2000/svg">...</svg>, script/image/havola yo‘q); murakkab rasm/foto/3D -> "crop" (cropBox: [ymin,xmin,ymax,xmax] 0..1000); chizmasiz -> "none".`,
        `- Variantlarda alohida rasm bo‘lsa optionVisuals (4 ta) ga {type, svg, cropBox} qaytar.`,
        `- explanation: 3–4-sinfga mos juda qisqa yechim (maks 450 belgi).`,
      ].join('\n');

      const schema = {
        type: 'object',
        properties: {
          questions: {
            type: 'array',
            items: {
              type: 'object',
              properties: {
                subject: { type: 'string', enum: ['matematika', 'mantiq', 'ingliz_tili'] },
                difficulty: { type: 'string', enum: ['oson', 'orta', 'qiyin'] },
                topic: { type: 'string' },
                prompt: { type: 'string' },
                options: { type: 'array', items: { type: 'string' } },
                correctIndex: { type: 'integer' },
                explanation: { type: 'string' },
                visualType: { type: 'string', enum: ['none', 'svg', 'crop'] },
                visualSvg: { type: 'string' },
                cropBox: { type: 'array', items: { type: 'integer' } },
                optionVisuals: {
                  type: 'array',
                  items: {
                    type: 'object',
                    properties: {
                      type: { type: 'string', enum: ['none', 'svg', 'crop'] },
                      svg: { type: 'string' },
                      cropBox: { type: 'array', items: { type: 'integer' } },
                    },
                    required: ['type'],
                  },
                },
              },
              required: ['subject', 'difficulty', 'topic', 'prompt', 'options', 'correctIndex', 'explanation', 'visualType'],
            },
          },
        },
        required: ['questions'],
      };

      const extracted: unknown[] = [];
      const errors: string[] = [];
      const routeDeadline = Date.now() + BOOK_EXTRACT_ROUTE_BUDGET_MS;

      for (let i = 0; i < rawImages.length; i++) {
        const remainingMs = routeDeadline - Date.now();
        if (remainingMs < MIN_PAGE_BUDGET_MS) {
          const timeoutMsg =
            'AI tahlili server vaqt chegarasiga yetdi. Sahifalarni bittadan yoki kichikroq rasm bilan qayta yuboring.';
          if (extracted.length === 0) {
            return res.status(504).json({ error: timeoutMsg, questions: extracted, errors });
          }
          errors.push(`${i + 1}-sahifa: ${timeoutMsg}`);
          break;
        }

        const img = rawImages[i] as { data?: unknown; mimeType?: unknown; pageIndex?: unknown };
        const base64 =
          typeof img?.data === 'string' ? img.data.replace(/^data:[^;]+;base64,/, '').trim() : '';
        const mimeType =
          img?.mimeType === 'image/png' || img?.mimeType === 'image/webp' || img?.mimeType === 'image/jpeg'
            ? img.mimeType
            : 'image/jpeg';
        const pageIndex = typeof img?.pageIndex === 'number' ? img.pageIndex : i;

        if (!base64) {
          errors.push(`${i + 1}-sahifa bo‘sh yoki noto‘g‘ri formatda.`);
          continue;
        }

        try {
          const pageTimeoutMs = Math.min(BOOK_EXTRACT_PAGE_TIMEOUT_MS, remainingMs);
          const { interaction } = await createTextInteractionWithFallback({
            route: '/api/ai/extract-book-questions',
            params: {
              input: [
                {
                  type: 'image',
                  mime_type: mimeType,
                  data: base64,
                },
                {
                  type: 'text',
                  text: extractPrompt,
                },
              ],
              system_instruction:
                'Kitob sahifasidan test savollarini qisqa va aniq JSON qilib ajrat. Faqat o‘zbek lotin (ingliz tili matnlari aslida). Chizmani sodda SVG yoki [ymin,xmin,ymax,xmax] cropBox qilib ber.',
              store: false,
              response_format: {
                type: 'text',
                mime_type: 'application/json',
                schema,
              },
            },
            timeoutMs: pageTimeoutMs,
            timeoutMessage:
              'Sahifa tahlili vaqtdan oshib ketdi. Kichikroq yoki tiniqroq rasm bilan qayta urinib ko‘ring.',
            requireNonEmptyText: true,
          });

          const rawText = interaction.output_text?.trim();
          if (!rawText) {
            errors.push(`${i + 1}-sahifadan AI javobi bo‘sh qaytdi.`);
            continue;
          }

          let parsed: { questions?: unknown[] };
          try {
            parsed = JSON.parse(stripJsonCodeFences(rawText)) as { questions?: unknown[] };
          } catch (parseErr) {
            console.error(`extract-book-questions page ${i + 1} JSON parse error:`, parseErr);
            errors.push(`${i + 1}-sahifa javobini JSON ko‘rinishida o‘qib bo‘lmadi.`);
            continue;
          }

          const list = Array.isArray(parsed?.questions) ? parsed.questions : [];
          for (const rawQ of list) {
            const q = rawQ as Record<string, unknown> | null;
            if (!q || typeof q.prompt !== 'string' || !Array.isArray(q.options) || q.options.length < 4) {
              continue;
            }
            const opts = q.options.slice(0, 4).map((o: unknown) => sanitizeString(String(o), 200) || '—');
            const correctIndex = Math.max(0, Math.min(3, Math.floor(Number(q.correctIndex) || 0)));
            const subj = ['matematika', 'mantiq', 'ingliz_tili'].includes(String(q.subject))
              ? String(q.subject)
              : defaultSubject;
            const diff = ['oson', 'orta', 'qiyin'].includes(String(q.difficulty)) ? String(q.difficulty) : 'orta';
            const visualType = q.visualType === 'svg' || q.visualType === 'crop' ? q.visualType : 'none';
            const visualSvg =
              visualType === 'svg' && typeof q.visualSvg === 'string'
                ? q.visualSvg.trim().slice(0, 24000)
                : '';
            const cropBox = visualType === 'crop' ? validBox(q.cropBox) : undefined;

            const rawOptVisuals = Array.isArray(q.optionVisuals) ? q.optionVisuals.slice(0, 4) : [];
            const optionVisuals =
              rawOptVisuals.length === 4
                ? rawOptVisuals.map((ov: unknown) => {
                    const item = ov as { type?: unknown; svg?: unknown; cropBox?: unknown } | null;
                    const t = item?.type === 'svg' || item?.type === 'crop' ? item.type : 'none';
                    return {
                      type: t,
                      svg: t === 'svg' && typeof item?.svg === 'string' ? item.svg.trim().slice(0, 7500) : '',
                      cropBox: t === 'crop' ? validBox(item?.cropBox) : undefined,
                    };
                  })
                : undefined;

            extracted.push({
              pageIndex,
              subject: subj,
              difficulty: diff,
              grade: defaultGrade,
              week: defaultWeek,
              topic: sanitizeString(q.topic, 100) || 'Umumiy',
              prompt: sanitizeString(q.prompt, 600),
              options: opts,
              correctIndex,
              explanation:
                sanitizeString(q.explanation, 800) || 'Savol shartini ketma-ket tahlil qilib yechiladi.',
              visualType:
                visualType === 'svg' && visualSvg ? 'svg' : visualType === 'crop' && cropBox ? 'crop' : 'none',
              visualSvg,
              cropBox,
              optionVisuals,
            });
          }
        } catch (pageErr) {
          const mapped = getApiErrorMessage(pageErr, true);
          console.error(`extract-book-questions page ${i + 1} error:`, {
            status: mapped.status,
            debug: mapped.debug,
            message: mapped.message,
          });
          if (
            mapped.status === 401 ||
            mapped.status === 403 ||
            mapped.status === 404 ||
            mapped.status === 429 ||
            (mapped.status === 504 && extracted.length === 0 && rawImages.length === 1)
          ) {
            return res
              .status(mapped.status)
              .json({ error: mapped.message, debug: mapped.debug, questions: extracted });
          }
          errors.push(`${i + 1}-sahifani tahlil qilishda xatolik: ${mapped.message}`);
        }
      }

      return res.json({ questions: extracted, errors });
    } catch (err) {
      const mapped = getApiErrorMessage(err, true);
      console.error('/api/ai/extract-book-questions error:', {
        status: mapped.status,
        debug: mapped.debug,
        message: mapped.message,
      });
      return res.status(mapped.status).json({ error: mapped.message, debug: mapped.debug });
    }
  });
}
