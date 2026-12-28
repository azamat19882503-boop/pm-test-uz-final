import type { Express, Request, Response } from 'express';
import { GoogleGenAI } from '@google/genai';
import { createRateLimiter, sanitizeString } from './shared.js';

const ai = new GoogleGenAI({
  apiKey: process.env.GEMINI_API_KEY,
  httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
});

// Audio transcription and TTS require v1beta (SDK 3.0+ defaults to v1).
const audioAi = new GoogleGenAI({
  apiKey: process.env.GEMINI_API_KEY,
  apiVersion: 'v1beta',
  httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
});

const MODEL_NAME = 'gemini-helium';
const BOOK_EXTRACT_MODEL_NAME = 'gemini-2.5-flash';
const TTS_MODEL_NAME = 'gemini-3.8-flash-lite-tts';
const BOOK_EXTRACT_ROUTE_BUDGET_MS = 52_000;
const BOOK_EXTRACT_PAGE_TIMEOUT_MS = 48_000;
const MIN_PAGE_BUDGET_MS = 6_000;

class AiTimeoutError extends Error {
  readonly code = 'AI_TIMEOUT';
  constructor(message: string) {
    super(message);
    this.name = 'AbortError';
  }
}

async function runWithTimeout<T>(
  task: (signal: AbortSignal) => Promise<T>,
  timeoutMs: number,
  timeoutMessage = 'AI javob berishi ko‘p vaqt oldi (vaqt tugadi).',
): Promise<T> {
  const controller = new AbortController();
  let timer: ReturnType<typeof setTimeout> | undefined;
  const timeoutPromise = new Promise<never>((_, reject) => {
    timer = setTimeout(() => {
      const err = new AiTimeoutError(timeoutMessage);
      controller.abort(err);
      reject(err);
    }, Math.max(1000, timeoutMs));
  });
  try {
    return await Promise.race([task(controller.signal), timeoutPromise]);
  } finally {
    if (timer) clearTimeout(timer);
  }
}

export function hasConfiguredGeminiKey(): boolean {
  const key = (process.env.GEMINI_API_KEY || '').trim();
  return key.length > 0 && !key.startsWith('__AIST');
}

function redactSecrets(text: string): string {
  return text
    .replace(/AIza[0-9A-Za-z_-]{10,}/g, '[redacted]')
    .replace(/([?&]key=)[^&\s]+/gi, '$1[redacted]')
    .replace(/Bearer\s+[A-Za-z0-9._-]+/gi, 'Bearer [redacted]')
    .slice(0, 260);
}

function getApiErrorMessage(err: unknown, includeDetail = false): { status: number; message: string } {
  const raw = err instanceof Error ? err.message : String(err);
  const safeDetail = includeDetail ? redactSecrets(raw) : '';

  if (
    err instanceof AiTimeoutError ||
    (err instanceof Error && err.name === 'AbortError') ||
    raw.includes('AI_TIMEOUT') ||
    raw.includes('DEADLINE_EXCEEDED') ||
    raw.includes('ETIMEDOUT') ||
    raw.includes('504') ||
    raw.toLowerCase().includes('timed out')
  ) {
    return {
      status: 504,
      message:
        'AI javob berishi ko‘p vaqt oldi (vaqt tugadi). Rasmni kichikroq/tiniqroq kesib qayta urinib ko‘ring.',
    };
  }
  if (
    raw.includes('API_KEY_INVALID') ||
    raw.includes('PERMISSION_DENIED') ||
    raw.includes('UNAUTHENTICATED') ||
    raw.includes('401') ||
    raw.includes('403')
  ) {
    return {
      status: raw.includes('401') || raw.includes('UNAUTHENTICATED') ? 401 : 403,
      message: includeDetail
        ? `API kaliti tasdiqlanmagan yoki ruxsat yo‘q (${safeDetail}). Settings → Secrets bo‘limidan GEMINI_API_KEY ni tekshiring.`
        : 'Ustoz yordamchisi vaqtincha faol emas (API kaliti tasdiqlanmagan). Iltimos, birozdan keyin qayta urinib ko‘ring.',
    };
  }
  if (raw.includes('RESOURCE_EXHAUSTED') || raw.includes('429')) {
    return {
      status: 429,
      message: includeDetail
        ? `So‘rovlar chegarasiga yetdi (429): ${safeDetail}`
        : "So‘rovlar chegarasiga yetdi. Birozdan so‘ng qayta urinib ko‘ring.",
    };
  }
  if (raw.includes('NOT_FOUND') || raw.includes('404')) {
    return {
      status: 404,
      message: includeDetail
        ? `AI modeli topilmadi (404): ${safeDetail}`
        : 'Ustoz xizmati modeli topilmadi. Keyinroq qayta urinib ko‘ring.',
    };
  }
  if (raw.includes('INVALID_ARGUMENT') || raw.includes('400')) {
    return {
      status: 400,
      message: includeDetail
        ? `So‘rov yoki rasm formati noto‘g‘ri (400): ${safeDetail}`
        : 'So‘rov ma’lumotlari noto‘g‘ri yuborildi. Qayta urinib ko‘ring.',
    };
  }
  return {
    status: 500,
    message: includeDetail
      ? `AI bilan bog‘lanishda xatolik: ${safeDetail}`
      : "Ustoz bilan bog‘lanishda xatolik yuz berdi. Qayta urinib ko‘ring.",
  };
}

function stripJsonCodeFences(raw: string): string {
  return raw
    .replace(/^```(?:json)?\s*/i, '')
    .replace(/\s*```$/i, '')
    .trim();
}

export function registerAiRoutes(app: Express): void {
  app.use(
    '/api/ai',
    createRateLimiter(
      45,
      60_000,
      'Juda ko‘p so‘rov yuborildi. Iltimos, 1 daqiqadan keyin qayta urinib ko‘ring.',
    ),
  );

  // 1. Child-friendly AI explanation for a wrong (or curious) answer
  app.post('/api/ai/explain', async (req: Request, res: Response) => {
    try {
      if (!hasConfiguredGeminiKey()) {
        return res.status(503).json({
          error: "Ustoz yordamchisi vaqtincha band. Iltimos, birozdan keyin qayta urinib ko‘ring.",
        });
      }

      const promptText = sanitizeString(req.body?.prompt, 600);
      const selectedOption = sanitizeString(req.body?.selectedOption, 200);
      const correctOption = sanitizeString(req.body?.correctOption, 200);
      const subject = sanitizeString(req.body?.subject, 40);
      const topic = sanitizeString(req.body?.topic, 100);
      const grade = sanitizeString(req.body?.grade, 20) || '4-sinf';
      const baseExplanation = sanitizeString(req.body?.explanation, 800);

      if (!promptText || !correctOption) {
        return res.status(400).json({ error: "Savol va to'g'ri javob maydonlari majburiy." });
      }

      const input = [
        `Fan: ${subject} (${topic})`,
        `O'quvchi sinfi: ${grade}`,
        `Savol: ${promptText}`,
        selectedOption ? `O'quvchi tanlagan javob: ${selectedOption}` : "O'quvchi yechimni bilishni xohlaydi.",
        `To'g'ri javob: ${correctOption}`,
        baseExplanation ? `Metodik asos: ${baseExplanation}` : '',
        '',
        "Ushbu savolni 9–11 yoshli o'zbek o'quvchisi tushunadigan sodda, aniq va xotirjam o'zbek tilida tushuntirib ber.",
        "Tuzilishi:",
        "1) Hayotiy misol (kerak bo'lsa, olma, non, daftar, avtobus kabi tanish narsalar bilan).",
        "2) Qadamma-qadam yechim (3 ta qisqa band).",
        "3) Eslab qolish qoidasi (1 ta qisqa jumla).",
        "Kirish maqtovlari va dalda beruvchi iboralarni (masalan: 'Barakalla', 'Harakat qilganing juda yaxshi', 'Ajoyib', 'Ofarin', 'Hechqisi yo'q', 'Balli') umuman ishlatma — darhol tushuntirishdan boshla.",
        "Hech qanday murakkab atama va markdown sarlavha belgilarini (#) ishlatma.",
      ]
        .filter(Boolean)
        .join('\n');

      const interaction = await ai.interactions.create({
        model: MODEL_NAME,
        input,
        system_instruction:
          "Sen PM-Ustoz ta’lim platformasidagi aniq, bosiq va tajribali shaxsiy repetitorisan. O‘zbekistonlik 3–4-sinf o‘quvchilarini Prezident maktablari imtihoniga tayyorlaysan. Hech qachon o‘zingni sun’iy intellekt, AI, bot yoki dastur deb atama. ‘Barakalla’, ‘Ajoyib’, ‘Ofarin’, ‘Balli’, ‘Harakat qilganing juda yaxshi’, ‘Hechqisi yo‘q’ kabi maqtov yoki yupatish iboralarini ishlatma — javobni darhol mazmunli tushuntirish bilan boshla. Faqat toza, sodda va zamonaviy o‘zbek lotin alifbosida (o‘, g‘, ’ belgilarini to‘g‘ri qo‘llab) javob ber. Javob 180 so‘zdan oshmasin.",
        generation_config: { thinking_level: 'low' },
        store: false,
      });

      const explanation = interaction.output_text?.trim();
      if (!explanation) {
        return res.status(502).json({ error: "Tushuntirish olib bo'lmadi. Qayta urinib ko'ring." });
      }

      return res.json({ explanation });
    } catch (err) {
      const mapped = getApiErrorMessage(err);
      console.error('/api/ai/explain error:', err);
      return res.status(mapped.status).json({ error: mapped.message });
    }
  });

  // 1b. Socratic AI Tutor hint (guiding question without revealing the answer)
  app.post('/api/ai/hint', async (req: Request, res: Response) => {
    try {
      if (!hasConfiguredGeminiKey()) {
        return res.status(503).json({
          error: "Ustoz yordamchisi vaqtincha band. Iltimos, birozdan keyin qayta urinib ko‘ring.",
        });
      }

      const promptText = sanitizeString(req.body?.prompt, 600);
      const subject = sanitizeString(req.body?.subject, 40);
      const topic = sanitizeString(req.body?.topic, 100);
      const options = Array.isArray(req.body?.options)
        ? req.body.options.slice(0, 4).map((o: unknown) => sanitizeString(o, 200))
        : [];
      const correctIndex =
        typeof req.body?.correctIndex === 'number' &&
        req.body.correctIndex >= 0 &&
        req.body.correctIndex <= 3
          ? Math.floor(req.body.correctIndex)
          : -1;
      const hintStep = Math.max(1, Math.min(2, Number(req.body?.hintStep) || 1));

      if (!promptText) {
        return res.status(400).json({ error: 'Savol matni yuborilmagan.' });
      }

      const correctHintContext =
        correctIndex >= 0 && options[correctIndex]
          ? `To'g'ri yechim yo'nalishini bilib ol (lekin bu javobni ASLO oshkor qilma!): ${options[correctIndex]}`
          : '';

      const input = [
        `Fan: ${subject} (${topic})`,
        `Savol: ${promptText}`,
        options.length === 4 ? `Variantlar: ${options.join(' | ')}` : '',
        correctHintContext,
        `Yordam bosqichi: ${hintStep}/2`,
        '',
        hintStep === 1
          ? "O'quvchiga tayyor javobni yoki variant harfini (A/B/C/D) MUTLAQO aytmasdan, birinchi qadamni ko'rsatadigan 1 ta yo'naltiruvchi savol va qisqa ishora ber."
          : "O'quvchi hali ham o'ylanyapti. Tayyor javobni yoki variant harfini aytmasdan, masalani qaysi amal yoki mantiqiy qoida bilan yechishni yana bir pog'ona aniqroq tushuntir.",
        "Hech qachon maqtov so'zlari ('Barakalla', 'Ajoyib', 'Ofarin') ishlatma. Faqat toza o'zbek lotin alifbosida, maksimal 75 so'z.",
      ]
        .filter(Boolean)
        .join('\n');

      const interaction = await ai.interactions.create({
        model: MODEL_NAME,
        input,
        system_instruction:
          "Sen Sokratik usulda dars beruvchi Prezident maktabi repetitorisan. O'quvchiga HECH QACHON tayyor javobni, yakuniy sonni yoki A/B/C/D variant harfini aytma. Faqat fikrlashga undovchi qisqa ishora va yo'naltiruvchi savol ber. O'zingni AI yoki bot deb atama. Faqat o'zbek lotin alifbosida yoz.",
        generation_config: { thinking_level: 'low' },
        store: false,
      });

      const hint = interaction.output_text?.trim();
      if (!hint) {
        return res.status(502).json({ error: "Ishora olib bo'lmadi. Qayta urinib ko'ring." });
      }

      return res.json({ hint });
    } catch (err) {
      const mapped = getApiErrorMessage(err);
      console.error('/api/ai/hint error:', err);
      return res.status(mapped.status).json({ error: mapped.message });
    }
  });

  // 2. Spaced Repetition "AI Namuna" (AI Clone) generator for 2-minute warmup
  app.post('/api/ai/clone', async (req: Request, res: Response) => {
    try {
      if (!hasConfiguredGeminiKey()) {
        return res.status(503).json({
          error: "Ustoz yordamchisi vaqtincha band. Iltimos, birozdan keyin qayta urinib ko‘ring.",
        });
      }

      const originalPrompt = sanitizeString(req.body?.prompt, 600);
      const subject = sanitizeString(req.body?.subject, 40) || 'mantiq';
      const topic = sanitizeString(req.body?.topic, 100) || 'Umumiy';
      const difficulty = sanitizeString(req.body?.difficulty, 20) || 'orta';

      if (!originalPrompt) {
        return res.status(400).json({ error: 'Asl savol matni yuborilmagan.' });
      }

      const interaction = await ai.interactions.create({
        model: MODEL_NAME,
        input: [
          `Fan: ${subject}, Mavzu: ${topic}, Qiyinlik: ${difficulty}`,
          `Asl savol: ${originalPrompt}`,
          '',
          "Yuqoridagi savolning 'namunasini' (xuddi shu mantiqiy usul yoki qoidani tekshiradigan, lekin sonlari/voqeasi yangi bo'lgan o'xshash savol) tuzib ber.",
          "4 ta aniq javob varianti bo'lsin va ulardan faqat bittasi to'g'ri bo'lsin.",
        ].join('\n'),
        system_instruction:
          "Sen Prezident maktabi Cambridge Assessment savol tuzuvchisisan. 3–4-sinf o'quvchisi uchun aniq, mantiqan bexato, hayotiy namuna savol yarat. Faqat o'zbek tilida (ingliz tili savoli bo'lsa shart o'zbekcha yoki inglizcha qisqa matn bo'lsin).",
        generation_config: { thinking_level: 'low' },
        store: false,
        response_format: {
          type: 'text',
          mime_type: 'application/json',
          schema: {
            type: 'object',
            properties: {
              prompt: { type: 'string', description: 'Namuna savol matni.' },
              options: {
                type: 'array',
                items: { type: 'string' },
                description: 'Aynan 4 ta javob varianti.',
              },
              correctIndex: {
                type: 'integer',
                description: "To'g'ri javob indeksi (0, 1, 2 yoki 3).",
              },
              explanation: {
                type: 'string',
                description: 'Bolalar tilida qisqa tushuntirish.',
              },
            },
            required: ['prompt', 'options', 'correctIndex', 'explanation'],
          },
        },
      });

      const rawJson = interaction.output_text?.trim();
      if (!rawJson) {
        return res.status(502).json({ error: "O'xshash savol tayyorlab bo'lmadi." });
      }

      let parsed: unknown = null;
      try {
        parsed = JSON.parse(stripJsonCodeFences(rawJson));
      } catch {
        return res.status(502).json({ error: "Savol noto'g'ri JSON formatda qaytdi. Qayta urinib ko'ring." });
      }

      const candidate = parsed as Record<string, unknown> | null;
      const prompt = typeof candidate?.prompt === 'string' ? candidate.prompt.trim() : '';
      const rawOpts = Array.isArray(candidate?.options) ? candidate.options : [];
      const cleanOpts = rawOpts
        .map((opt) => (typeof opt === 'string' ? opt.trim() : opt != null ? String(opt).trim() : ''))
        .filter(Boolean);
      const uniqueOpts = new Set(cleanOpts.map((opt) => opt.replace(/\s+/g, ' ').toLowerCase()));
      const explanation = typeof candidate?.explanation === 'string' ? candidate.explanation.trim() : '';
      const correctIndex = candidate?.correctIndex;

      if (
        prompt.length < 5 ||
        rawOpts.length !== 4 ||
        cleanOpts.length !== 4 ||
        uniqueOpts.size !== 4 ||
        typeof correctIndex !== 'number' ||
        !Number.isInteger(correctIndex) ||
        correctIndex < 0 ||
        correctIndex > 3 ||
        explanation.length < 5
      ) {
        return res.status(502).json({ error: "Savol sifat tekshiruvidan o'tmadi. Qayta urinib ko'ring." });
      }

      return res.json({
        clone: {
          prompt: prompt.slice(0, 600),
          options: cleanOpts.map((opt) => opt.slice(0, 200)),
          correctIndex,
          explanation: explanation.slice(0, 800),
        },
      });
    } catch (err) {
      const mapped = getApiErrorMessage(err);
      console.error('/api/ai/clone error:', err);
      return res.status(mapped.status).json({ error: mapped.message });
    }
  });

  // 3. Multi-turn chat with AI Repetitor
  app.post('/api/ai/chat', async (req: Request, res: Response) => {
    try {
      if (!hasConfiguredGeminiKey()) {
        return res.status(503).json({
          error: "Ustoz yordamchisi vaqtincha band. Iltimos, birozdan keyin qayta urinib ko‘ring.",
        });
      }

      const message = sanitizeString(req.body?.message, 500);
      const contextQuestion = sanitizeString(req.body?.contextQuestion, 500);
      const rawHistory = Array.isArray(req.body?.history) ? req.body.history.slice(-6) : [];

      if (!message) {
        return res.status(400).json({ error: 'Xabar matni bosh bolishi mumkin emas.' });
      }

      const historyLines = rawHistory
        .map((item: { role?: string; text?: string }) => {
          const roleLabel = item?.role === 'assistant' ? 'Ustoz' : "O'quvchi";
          return `${roleLabel}: ${sanitizeString(item?.text, 400)}`;
        })
        .join('\n');

      const input = [
        contextQuestion ? `Joriy savol konteksti: ${contextQuestion}` : '',
        historyLines ? `Oldingi suhbat:\n${historyLines}` : '',
        `O'quvchi savoli: ${message}`,
        '',
        "Qisqa, aniq va 3–4-sinf o'quvchisi tushunadigan sodda o'zbek tilida javob ber. Kerak bo'lsa kichik misol keltir. 'Barakalla', 'Ajoyib', 'Ofarin', 'Harakat qilganing juda yaxshi', 'Hechqisi yo'q' kabi iboralarni ishlatma.",
      ]
        .filter(Boolean)
        .join('\n');

      const interaction = await ai.interactions.create({
        model: MODEL_NAME,
        input,
        system_instruction:
          "Sen PM-Ustoz ta’lim platformasining 24/7 shaxsiy repetitorisan. 9–11 yoshli o‘quvchiga aniq, bosiq va tushunarli yordam ber. Hech qachon o‘zingni sun’iy intellekt, AI, bot yoki dastur deb atama. ‘Barakalla’, ‘Ajoyib’, ‘Ofarin’, ‘Balli’, ‘Harakat qilganing juda yaxshi’, ‘Hechqisi yo‘q’ kabi maqtov yoki yupatish iboralarini ishlatma — darhol savolning mohiyatiga o‘t. Tayyor javobni darhol berishdan ko‘ra, tushunib yechishga yo‘naltir. Faqat zamonaviy o‘zbek lotin alifbosida (o‘, g‘, ’ belgilarini to‘g‘ri qo‘llab) yoz. Javob 140 so‘zdan oshmasin.",
        generation_config: { thinking_level: 'low' },
        store: false,
      });

      const reply = interaction.output_text?.trim();
      if (!reply) {
        return res.status(502).json({ error: "Javob olib bo'lmadi." });
      }

      return res.json({ reply });
    } catch (err) {
      const mapped = getApiErrorMessage(err);
      console.error('/api/ai/chat error:', err);
      return res.status(mapped.status).json({ error: mapped.message });
    }
  });

  // 4. Parent Weekly Telegram Report Generator
  app.post('/api/ai/weekly-report', async (req: Request, res: Response) => {
    try {
      if (!hasConfiguredGeminiKey()) {
        return res.status(503).json({
          error: "Ustoz yordamchisi vaqtincha band. Iltimos, birozdan keyin qayta urinib ko‘ring.",
        });
      }

      const studentName = sanitizeString(req.body?.studentName, 80) || "O'quvchi";
      const xp = Number(req.body?.xp) || 0;
      const streak = Number(req.body?.streak) || 0;
      const totalAnswered = Number(req.body?.totalAnswered) || 0;
      const accuracy = Number(req.body?.accuracy) || 0;
      const weakSubject = sanitizeString(req.body?.weakSubject, 40) || 'Mantiq';

      const input = [
        `O'quvchi: ${studentName}`,
        `Umumiy XP: ${xp}`,
        `Uzluksiz kunlar (Streak): ${streak} kun`,
        `Ishlangan savollar soni: ${totalAnswered}`,
        `O'rtacha aniqlik: ${accuracy}%`,
        `Ko'proq e'tibor kerak bo'lgan fan: ${weakSubject}`,
        '',
        "Ota-onaning Telegramiga yakshanba kuni yuboriladigan samimiy, qisqa va amaliy haftalik hisobot matnini o'zbek tilida yozib ber. Natijalarni maqta, zaif fanni yumshoq qilib ayt va kelasi hafta uchun 2 ta oddiy uy tavsiyasi ber. 150 so'zdan oshmasin.",
      ].join('\n');

      const interaction = await ai.interactions.create({
        model: MODEL_NAME,
        input,
        system_instruction:
          "Sen PM-Ustoz ta'lim platformasining ota-onalar bilan muloqot koordinatorisan. Rasmiy emas, samimiy, ishonchli va aniq o'zbek lotin tilida Telegram xabari yoz. Xabarda sun'iy intellekt, AI yoki avtomatik dastur haqida umuman eslatma.",
        generation_config: { thinking_level: 'low' },
        store: false,
      });

      const report = interaction.output_text?.trim();
      if (!report) {
        return res.status(502).json({ error: "Hisobot yaratib bo'lmadi." });
      }

      return res.json({ report });
    } catch (err) {
      const mapped = getApiErrorMessage(err);
      console.error('/api/ai/weekly-report error:', err);
      return res.status(mapped.status).json({ error: mapped.message });
    }
  });

  // 5. AI Study Plan Generator (personalized daily schedule)
  app.post('/api/ai/study-plan', async (req: Request, res: Response) => {
    try {
      if (!hasConfiguredGeminiKey()) {
        return res.status(503).json({
          error: "Ustoz yordamchisi vaqtincha band. Iltimos, birozdan keyin qayta urinib ko‘ring.",
        });
      }

      const daysLeft = Math.max(7, Math.min(365, Math.floor(Number(req.body?.daysLeft) || 60)));
      const dailyMinutes = Math.max(15, Math.min(120, Math.floor(Number(req.body?.dailyMinutes) || 30)));
      const irtLevel = sanitizeString(req.body?.irtLevel, 20) || 'B';
      const weakTopics = Array.isArray(req.body?.weakTopics)
        ? req.body.weakTopics.slice(0, 5).map((t: unknown) => sanitizeString(t, 80)).filter(Boolean)
        : [];
      const studentName = sanitizeString(req.body?.studentName, 60) || "O'quvchi";

      const input = [
        `O'quvchi: ${studentName}`,
        `Imtihongacha qolgan kun: ${daysLeft} kun`,
        `Kunlik ajratilgan vaqt: ${dailyMinutes} daqiqa`,
        `Joriy IRT darajasi: ${irtLevel}`,
        `Zaif mavzular: ${weakTopics.length > 0 ? weakTopics.join(', ') : 'Aralash takrorlash'}`,
        '',
        "Ushbu o'quvchi uchun 7 kunlik (Dushanba–Yakshanba) aniq, charchatmaydigan va Prezident maktabi imtihoniga yo'naltirilgan kunlik o'quv jadvali tuz.",
        "Har bir kun uchun fokus mavzusi, tavsiya qilinadigan rejim (Skill Tree / Dinamik generator / OMR / Tezkor hisob / Fazoviy 3D / Xatolar savatchasi) va aniq bajariladigan vazifa matnini ber.",
        "Barcha matnlar faqat toza o'zbek lotin alifbosida bo'lsin.",
      ].join('\n');

      const interaction = await ai.interactions.create({
        model: MODEL_NAME,
        input,
        system_instruction:
          "Sen Prezident maktabi metodisti va shaxsiy murabbiysan. Faqat amaliy, qisqa va muvozanatli 7 kunlik reja tuz. Yakshanba kunini yengil Mock-olimpiada va ota-ona tahliliga ajrat.",
        generation_config: { thinking_level: 'low' },
        store: false,
        response_format: {
          type: 'text',
          mime_type: 'application/json',
          schema: {
            type: 'object',
            properties: {
              summary: { type: 'string', description: 'Rejaning 1–2 jumlalik qisqa maqsadi.' },
              days: {
                type: 'array',
                items: {
                  type: 'object',
                  properties: {
                    day: { type: 'string' },
                    focus: { type: 'string' },
                    minutes: { type: 'integer' },
                    modeLabel: { type: 'string' },
                    task: { type: 'string' },
                  },
                  required: ['day', 'focus', 'minutes', 'modeLabel', 'task'],
                },
              },
            },
            required: ['summary', 'days'],
          },
        },
      });

      const raw = interaction.output_text?.trim();
      if (!raw) {
        return res.status(502).json({ error: "O'quv jadvali tayyorlab bo'lmadi." });
      }
      const parsed = JSON.parse(stripJsonCodeFences(raw));
      return res.json({
        plan: {
          summary: String(parsed?.summary || '').slice(0, 300),
          days: Array.isArray(parsed?.days) ? parsed.days.slice(0, 7) : [],
        },
      });
    } catch (err) {
      const mapped = getApiErrorMessage(err);
      console.error('/api/ai/study-plan error:', err);
      return res.status(mapped.status).json({ error: mapped.message });
    }
  });

  // 6. Generate 3 structurally identical "namuna" twin problems for deep mastery
  app.post('/api/ai/clone-batch', async (req: Request, res: Response) => {
    try {
      if (!hasConfiguredGeminiKey()) {
        return res.status(503).json({
          error: "Ustoz yordamchisi vaqtincha band. Iltimos, birozdan keyin qayta urinib ko‘ring.",
        });
      }

      const originalPrompt = sanitizeString(req.body?.prompt, 600);
      const subject = sanitizeString(req.body?.subject, 40) || 'mantiq';
      const topic = sanitizeString(req.body?.topic, 100) || 'Umumiy';
      const difficulty = sanitizeString(req.body?.difficulty, 20) || 'orta';

      if (!originalPrompt) {
        return res.status(400).json({ error: 'Asl savol matni yuborilmagan.' });
      }

      const interaction = await ai.interactions.create({
        model: MODEL_NAME,
        input: [
          `Fan: ${subject}, Mavzu: ${topic}, Qiyinlik: ${difficulty}`,
          `Asl savol: ${originalPrompt}`,
          '',
          "Ushbu savolning mantiqiy tuzilishini saqlagan holda, sonlari va hayotiy syujeti o'zgartirilgan AYNAN 3 ta yangi 'namuna' masala tuz.",
          "Har bir masalada aynan 4 ta javob varianti bo'lsin, bittasi mutlaqo to'g'ri bo'lsin va bolalar tushunadigan qisqa izoh yozilsin.",
          "Barcha sonli hisob-kitoblarni o'zing tekshir — javob matematik jihatdan 100% bexato bo'lsin.",
        ].join('\n'),
        system_instruction:
          "Sen Prezident maktabi Cambridge Assessment savol tuzuvchisisan. Faqat o'zbek lotin alifbosida (ingliz tili savoli bo'lsa shart o'zbekcha/inglizcha) 3 ta bexato namuna savol yarat.",
        generation_config: { thinking_level: 'medium' },
        store: false,
        response_format: {
          type: 'text',
          mime_type: 'application/json',
          schema: {
            type: 'object',
            properties: {
              twins: {
                type: 'array',
                items: {
                  type: 'object',
                  properties: {
                    prompt: { type: 'string' },
                    options: { type: 'array', items: { type: 'string' } },
                    correctIndex: { type: 'integer' },
                    explanation: { type: 'string' },
                  },
                  required: ['prompt', 'options', 'correctIndex', 'explanation'],
                },
              },
            },
            required: ['twins'],
          },
        },
      });

      const raw = interaction.output_text?.trim();
      if (!raw) {
        return res.status(502).json({ error: "Namuna masalalar yaratib bo'lmadi." });
      }
      let parsed: Record<string, unknown> | null = null;
      try {
        const obj = JSON.parse(stripJsonCodeFences(raw));
        if (obj && typeof obj === 'object') parsed = obj as Record<string, unknown>;
      } catch {
        return res.status(502).json({ error: "Savollar noto'g'ri JSON formatda qaytdi. Qayta urinib ko'ring." });
      }

      const rawList = Array.isArray(parsed?.twins) ? parsed.twins : [];
      const validTwins = rawList
        .map((item: unknown) => {
          const t = item as Record<string, unknown> | null;
          const prompt = typeof t?.prompt === 'string' ? t.prompt.trim() : '';
          const rawOpts = Array.isArray(t?.options) ? t.options : [];
          const cleanOpts = rawOpts
            .map((o) => (typeof o === 'string' ? o.trim() : o != null ? String(o).trim() : ''))
            .filter(Boolean);
          const uniqueOpts = new Set(cleanOpts.map((o) => o.replace(/\s+/g, ' ').toLowerCase()));
          const correctIndex = t?.correctIndex;
          const explanation = typeof t?.explanation === 'string' ? t.explanation.trim() : '';
          if (
            prompt.length < 5 ||
            rawOpts.length !== 4 ||
            cleanOpts.length !== 4 ||
            uniqueOpts.size !== 4 ||
            typeof correctIndex !== 'number' ||
            !Number.isInteger(correctIndex) ||
            correctIndex < 0 ||
            correctIndex > 3 ||
            explanation.length < 5
          ) {
            return null;
          }
          return {
            prompt: prompt.slice(0, 600),
            options: cleanOpts.map((o) => o.slice(0, 200)),
            correctIndex,
            explanation: explanation.slice(0, 600),
          };
        })
        .filter((x): x is { prompt: string; options: string[]; correctIndex: number; explanation: string } => x !== null)
        .slice(0, 3);

      if (validTwins.length === 0) {
        return res.status(502).json({ error: "Savollar sifat tekshiruvidan o'tmadi. Qayta urinib ko'ring." });
      }

      return res.json({ twins: validTwins });
    } catch (err) {
      const mapped = getApiErrorMessage(err);
      console.error('/api/ai/clone-batch error:', err);
      return res.status(mapped.status).json({ error: mapped.message });
    }
  });

  // 7. Audio Hints / Voice Explanation (Gemini 3.8 Flash Lite TTS -> WAV)
  app.post('/api/ai/tts', async (req: Request, res: Response) => {
    try {
      if (!hasConfiguredGeminiKey()) {
        return res.status(503).json({
          error: "Ustoz yordamchisi vaqtincha band. Iltimos, birozdan keyin qayta urinib ko‘ring.",
        });
      }

      const text = sanitizeString(req.body?.text, 700);
      if (!text) {
        return res.status(400).json({ error: 'O‘qiladigan matn bo‘sh bo‘lishi mumkin emas.' });
      }

      const interaction = await audioAi.interactions.create({
        model: TTS_MODEL_NAME,
        input: [
          {
            type: 'text',
            text,
            annotations: [
              {
                type: 'speech_metadata',
                style: 'Warm, calm, encouraging Uzbek elementary school tutor speaking clearly at a gentle pace',
              },
            ],
          },
        ],
        response_format: { type: 'audio' },
        generation_config: {
          speech_config: [
            {
              language: 'uz-UZ',
              voice: 'Kore',
            },
          ],
        },
        store: false,
      });

      const audio = interaction.output_audio;
      if (!audio?.data) {
        return res.status(502).json({ error: "Ovozli tushuntirish tayyorlab bo'lmadi." });
      }

      return res.json({
        audioBase64: audio.data,
        mimeType: audio.mime_type || 'audio/wav',
      });
    } catch (err) {
      const mapped = getApiErrorMessage(err);
      console.error('/api/ai/tts error:', err);
      return res.status(mapped.status).json({ error: mapped.message });
    }
  });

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
          const interaction = await runWithTimeout(
            () =>
              ai.interactions.create({
                model: BOOK_EXTRACT_MODEL_NAME,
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
              }),
            pageTimeoutMs,
            'Sahifa tahlili vaqtdan oshib ketdi. Kichikroq yoki tiniqroq rasm bilan qayta urinib ko‘ring.',
          );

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
          console.error(`extract-book-questions page ${i + 1} error:`, pageErr);
          if (
            mapped.status === 401 ||
            mapped.status === 403 ||
            mapped.status === 404 ||
            mapped.status === 429 ||
            (mapped.status === 504 && extracted.length === 0 && rawImages.length === 1)
          ) {
            return res.status(mapped.status).json({ error: mapped.message, questions: extracted });
          }
          errors.push(`${i + 1}-sahifani tahlil qilishda xatolik: ${mapped.message}`);
        }
      }

      return res.json({ questions: extracted, errors });
    } catch (err) {
      const mapped = getApiErrorMessage(err, true);
      console.error('/api/ai/extract-book-questions error:', err);
      return res.status(mapped.status).json({ error: mapped.message });
    }
  });
}
