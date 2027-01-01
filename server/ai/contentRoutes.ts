import type { Express, Request, Response } from 'express';
import { sanitizeString } from '../shared.js';
import {
  AI_CLONE_BATCH_TIMEOUT_MS,
  AI_CLONE_TIMEOUT_MS,
  AI_STUDY_PLAN_TIMEOUT_MS,
  AI_TIMEOUT_MSG_UZ,
  AI_WEEKLY_REPORT_TIMEOUT_MS,
  createTextInteractionWithFallback,
  getApiErrorMessage,
  hasConfiguredGeminiKey,
  stripJsonCodeFences,
} from './shared.js';

function buildFallbackStudyPlan(opts: {
  studentName: string;
  daysLeft: number;
  dailyMinutes: number;
  irtLevel: string;
  weakTopics: string[];
}) {
  const topics =
    opts.weakTopics.length > 0
      ? opts.weakTopics
      : ['Matematik masalalar', 'Mantiqiy ketma-ketlik', 'Fazoviy fikrlash'];
  const pickTopic = (idx: number) => topics[idx % topics.length];
  const shortMin = Math.max(15, Math.round(opts.dailyMinutes * 0.7));
  const examMin = Math.min(120, Math.round(opts.dailyMinutes * 1.1));

  return {
    summary: `${opts.studentName} uchun ${opts.daysLeft} kun qolganini va ${opts.irtLevel} darajani hisobga olgan 7 kunlik standart reja (${opts.dailyMinutes} daq/kun).`,
    days: [
      {
        day: 'Dushanba',
        focus: pickTopic(0),
        minutes: opts.dailyMinutes,
        modeLabel: 'Skill Tree',
        task: `${pickTopic(0)} bo‘yicha 10 ta asosiy mashqni yechib, qoidani mustahkamlang.`,
      },
      {
        day: 'Seshanba',
        focus: 'Tezkor hisob',
        minutes: shortMin,
        modeLabel: 'Tezkor hisob',
        task: 'Og‘zaki hisob va foiz/kasr misollarini vaqtga qarshi bajaring.',
      },
      {
        day: 'Chorshanba',
        focus: pickTopic(1),
        minutes: opts.dailyMinutes,
        modeLabel: 'Dinamik generator',
        task: `${pickTopic(1)} mavzusidan 8–10 ta o‘xshash namuna masala ishlang.`,
      },
      {
        day: 'Payshanba',
        focus: 'Fazoviy mantiq',
        minutes: shortMin,
        modeLabel: 'Fazoviy 3D',
        task: 'Kub yoyilmasi, simmetriya va shakllar burilishiga oid mashqlar bajaring.',
      },
      {
        day: 'Juma',
        focus: pickTopic(2),
        minutes: opts.dailyMinutes,
        modeLabel: 'Xatolar savatchasi',
        task: `Oldin xato qilingan va ${pickTopic(2)} savollarini qayta yechib tekshiring.`,
      },
      {
        day: 'Shanba',
        focus: 'OMR va tezlik',
        minutes: opts.dailyMinutes,
        modeLabel: 'OMR',
        task: 'Javob varaqasini vaqt me’yorida toza va xatosiz to‘ldirishni mashq qiling.',
      },
      {
        day: 'Yakshanba',
        focus: 'Yengil nazorat',
        minutes: examMin,
        modeLabel: 'Mock-olimpiada',
        task: 'Qisqa sinov imtihonini yechib, natijani ota-ona bilan muhokama qiling.',
      },
    ],
  };
}

export function registerContentRoutes(app: Express): void {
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

      const { interaction } = await createTextInteractionWithFallback({
        route: '/api/ai/clone',
        params: {
          input: [
            `Fan: ${subject}, Mavzu: ${topic}, Qiyinlik: ${difficulty}`,
            `Asl savol: ${originalPrompt}`,
            '',
            "Yuqoridagi savolning 'namunasini' (xuddi shu mantiqiy usul yoki qoidani tekshiradigan, lekin sonlari/voqeasi yangi bo'lgan o'xshash savol) tuzib ber.",
            "4 ta aniq javob varianti bo'lsin va ulardan faqat bittasi to'g'ri bo'lsin.",
          ].join('\n'),
          system_instruction:
            "Sen Prezident maktabi Cambridge Assessment savol tuzuvchisisan. 3–4-sinf o'quvchisi uchun aniq, mantiqan bexato, hayotiy namuna savol yarat. Faqat o'zbek tilida (ingliz tili savoli bo'lsa shart o'zbekcha yoki inglizcha qisqa matn bo'lsin).",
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
        },
        timeoutMs: AI_CLONE_TIMEOUT_MS,
        timeoutMessage: AI_TIMEOUT_MSG_UZ,
        requireNonEmptyText: true,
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
      console.error('/api/ai/clone error:', {
        status: mapped.status,
        debug: mapped.debug,
        message: err instanceof Error ? err.message : String(err),
      });
      return res.status(mapped.status).json({ error: mapped.message, debug: mapped.debug });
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

      const { interaction } = await createTextInteractionWithFallback({
        route: '/api/ai/weekly-report',
        params: {
          input,
          system_instruction:
            "Sen PM-Ustoz ta'lim platformasining ota-onalar bilan muloqot koordinatorisan. Rasmiy emas, samimiy, ishonchli va aniq o'zbek lotin tilida Telegram xabari yoz. Xabarda sun'iy intellekt, AI yoki avtomatik dastur haqida umuman eslatma.",
          store: false,
        },
        timeoutMs: AI_WEEKLY_REPORT_TIMEOUT_MS,
        timeoutMessage: AI_TIMEOUT_MSG_UZ,
        requireNonEmptyText: true,
      });

      const report = interaction.output_text?.trim();
      if (!report) {
        return res.status(502).json({ error: "Hisobot yaratib bo'lmadi." });
      }

      return res.json({ report });
    } catch (err) {
      const mapped = getApiErrorMessage(err);
      console.error('/api/ai/weekly-report error:', {
        status: mapped.status,
        debug: mapped.debug,
        message: err instanceof Error ? err.message : String(err),
      });
      return res.status(mapped.status).json({ error: mapped.message, debug: mapped.debug });
    }
  });

  // 5. AI Study Plan Generator (personalized daily schedule with diagnostic fallback template)
  app.post('/api/ai/study-plan', async (req: Request, res: Response) => {
    const daysLeft = Math.max(7, Math.min(365, Math.floor(Number(req.body?.daysLeft) || 60)));
    const dailyMinutes = Math.max(15, Math.min(120, Math.floor(Number(req.body?.dailyMinutes) || 30)));
    const irtLevel = sanitizeString(req.body?.irtLevel, 20) || 'B';
    const weakTopics = Array.isArray(req.body?.weakTopics)
      ? req.body.weakTopics.slice(0, 5).map((t: unknown) => sanitizeString(t, 80)).filter(Boolean)
      : [];
    const studentName = sanitizeString(req.body?.studentName, 60) || "O'quvchi";

    try {
      if (!hasConfiguredGeminiKey()) {
        console.warn('/api/ai/study-plan: GEMINI_API_KEY is not configured — returning diagnostic fallback plan.');
        return res.json({
          plan: buildFallbackStudyPlan({ studentName, daysLeft, dailyMinutes, irtLevel, weakTopics }),
          fallback: true,
        });
      }

      const input = [
        `O'quvchi: ${studentName}`,
        `Imtihongacha: ${daysLeft} kun`,
        `Kunlik vaqt: ${dailyMinutes} daq`,
        `IRT daraja: ${irtLevel}`,
        `Zaif mavzular: ${weakTopics.length > 0 ? weakTopics.join(', ') : 'Aralash takrorlash'}`,
        '',
        "7 kunlik (Dushanba–Yakshanba) ixcham JSON o'quv reja tuz. Faqat o'zbek lotin alifbosida, ortiqcha izohsiz:",
        '- summary: ko‘pi bilan 1 qisqa jumla (120 belgigacha).',
        '- focus: 2–4 so‘zlik mavzu.',
        '- modeLabel: faqat 1–3 so‘z (Skill Tree / Dinamik generator / OMR / Tezkor hisob / Fazoviy 3D / Xatolar savatchasi / Mock-olimpiada).',
        '- task: 1 qisqa aniq vazifa (12–15 so‘zgacha).',
      ].join('\n');

      const { interaction } = await createTextInteractionWithFallback({
        route: '/api/ai/study-plan',
        params: {
          input,
          system_instruction:
            "Sen Prezident maktabi metodistisan. Faqat ixcham, qisqa JSON qaytar (7 kun: Dushanba–Yakshanba). Yakshanba: yengil Mock-olimpiada va ota-ona tahlili.",
          store: false,
          response_format: {
            type: 'text',
            mime_type: 'application/json',
            schema: {
              type: 'object',
              properties: {
                summary: { type: 'string', description: '1 qisqa jumla (max 120 belgi).' },
                days: {
                  type: 'array',
                  items: {
                    type: 'object',
                    properties: {
                      day: { type: 'string', description: 'Hafta kuni (Dushanba–Yakshanba).' },
                      focus: { type: 'string', description: '2–4 so‘zlik fokus mavzu.' },
                      minutes: { type: 'integer', description: 'Daqiqa soni.' },
                      modeLabel: { type: 'string', description: '1–3 so‘zlik rejim nomi.' },
                      task: { type: 'string', description: '1 qisqa vazifa (max 15 so‘z).' },
                    },
                    required: ['day', 'focus', 'minutes', 'modeLabel', 'task'],
                  },
                },
              },
              required: ['summary', 'days'],
            },
          },
        },
        timeoutMs: AI_STUDY_PLAN_TIMEOUT_MS,
        timeoutMessage: AI_TIMEOUT_MSG_UZ,
        requireNonEmptyText: true,
      });

      const raw = interaction.output_text?.trim();
      if (!raw) {
        console.error('/api/ai/study-plan: Empty output_text — returning diagnostic fallback plan.');
        return res.json({
          plan: buildFallbackStudyPlan({ studentName, daysLeft, dailyMinutes, irtLevel, weakTopics }),
          fallback: true,
        });
      }
      let parsed: Record<string, unknown> | null = null;
      try {
        const obj = JSON.parse(stripJsonCodeFences(raw));
        if (obj && typeof obj === 'object') parsed = obj as Record<string, unknown>;
      } catch {
        console.error('/api/ai/study-plan: Invalid JSON from AI — returning diagnostic fallback plan.');
        return res.json({
          plan: buildFallbackStudyPlan({ studentName, daysLeft, dailyMinutes, irtLevel, weakTopics }),
          fallback: true,
        });
      }
      const rawDays = Array.isArray(parsed?.days) ? parsed.days.slice(0, 7) : [];
      const days = rawDays
        .filter((item): item is Record<string, unknown> => Boolean(item && typeof item === 'object'))
        .map((item) => ({
          day: sanitizeString(item.day, 32) || 'Kun',
          focus: sanitizeString(item.focus, 80) || 'Aralash takrorlash',
          minutes: Math.max(10, Math.min(180, Math.round(Number(item.minutes) || dailyMinutes))),
          modeLabel: sanitizeString(item.modeLabel, 48) || 'Skill Tree',
          task: sanitizeString(item.task, 180),
        }))
        .filter((item) => item.task.length > 0);
      if (days.length === 0) {
        console.error('/api/ai/study-plan: Parsed 0 valid days — returning diagnostic fallback plan.');
        return res.json({
          plan: buildFallbackStudyPlan({ studentName, daysLeft, dailyMinutes, irtLevel, weakTopics }),
          fallback: true,
        });
      }
      return res.json({
        plan: {
          summary: String(parsed?.summary || '').trim().slice(0, 220),
          days,
        },
      });
    } catch (err) {
      const mapped = getApiErrorMessage(err);
      console.error('/api/ai/study-plan error (returning diagnostic fallback plan):', {
        status: mapped.status,
        debug: mapped.debug,
        message: err instanceof Error ? err.message : String(err),
      });
      return res.json({
        plan: buildFallbackStudyPlan({ studentName, daysLeft, dailyMinutes, irtLevel, weakTopics }),
        fallback: true,
      });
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

      const { interaction } = await createTextInteractionWithFallback({
        route: '/api/ai/clone-batch',
        params: {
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
        },
        timeoutMs: AI_CLONE_BATCH_TIMEOUT_MS,
        timeoutMessage: AI_TIMEOUT_MSG_UZ,
        requireNonEmptyText: true,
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
      console.error('/api/ai/clone-batch error:', {
        status: mapped.status,
        debug: mapped.debug,
        message: err instanceof Error ? err.message : String(err),
      });
      return res.status(mapped.status).json({ error: mapped.message, debug: mapped.debug });
    }
  });
}
