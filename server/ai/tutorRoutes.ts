import type { Express, Request, Response } from 'express';
import { sanitizeString } from '../shared.js';
import {
  AI_CHAT_TIMEOUT_MS,
  AI_EXPLAIN_TIMEOUT_MS,
  AI_HINT_TIMEOUT_MS,
  AI_TIMEOUT_MSG_UZ,
  createTextInteractionWithFallback,
  getApiErrorMessage,
  hasConfiguredGeminiKey,
} from './shared.js';

function splitExplanationSteps(baseExplanation: string): string[] {
  if (!baseExplanation.trim()) return [];
  const normalized = baseExplanation
    .replace(/\s*(?:→|=>|->|⇒)\s*/g, '. ')
    .replace(/\r?\n+/g, '. ')
    .replace(/;\s+/g, '. ');
  return normalized
    .split(/(?<=[.!?])\s+/)
    .map((part) => part.replace(/^[•●▪▸►\-*]\s*/, '').replace(/[.\s]+$/, '').trim())
    .filter((part) => part.length > 0);
}

function buildFallbackDetailedExplanation(params: {
  topic: string;
  selectedOption: string;
  correctOption: string;
  isStudentCorrect: boolean;
  baseExplanation: string;
}): string {
  const topicLabel = params.topic.trim() || 'ushbu';
  const steps = splitExplanationSteps(params.baseExplanation);

  const step1 = params.topic.trim()
    ? `Bu «${topicLabel}» mavzusidagi savolda shartdagi berilgan ma’lumotlarni tartib bilan qo‘llab, to‘g‘ri variantni topishimiz kerak.`
    : 'Bu savolda shartdagi asosiy ma’lumotlarni ajratib olib, tartib bilan to‘g‘ri javobni topishimiz kerak.';

  const step2Lines =
    steps.length > 0
      ? steps.map((s, idx) => `${idx + 1}-qadam: ${s}.`)
      : [
          '1-qadam: Savol shartidagi sonlar va kalit so‘zlarni diqqat bilan o‘qing.',
          `2-qadam: Shartdagi bog‘lanishni qo‘llab hisoblaganda natija «${params.correctOption}» ga keladi.`,
        ];

  const step3 = params.isStudentCorrect
    ? `Siz to‘g‘ri variantni («${params.correctOption}») tanladingiz. Bunday savollarda boshqa o‘quvchilar ko‘pincha shoshilib oraliq natijani belgilab qo‘yishadi.`
    : params.selectedOption
      ? `Siz tanlagan «${params.selectedOption}» varianti yakuniy natijaga mos kelmadi. Bunday masalalarda ko‘pincha shoshilib oraliq bosqichni belgilash yoki amallar ketma-ketligida adashish uchraydi — keyingi safar har bir qadamni alohida tekshirib ko‘ring.`
      : 'Bunday savollarda chalg‘ituvchi variantlarga tushmaslik uchun shartdagi asosiy ma’lumotlarni ajratib olib, har bir amalni ketma-ket bajaring.';

  const step4 = `Yuqoridagi qadamlarni qayta solishtirib ko‘rsak, savol shartiga to‘liq mos keladigan to‘g‘ri javob — «${params.correctOption}».`;

  return [
    `1. Masala shartini tushunish:\n${step1}`,
    `2. Qadam-baqadam yechish:\n${step2Lines.join('\n')}`,
    `3. Xatolik tahlili:\n${step3}`,
    `4. Tekshirish va xulosa:\n${step4}`,
  ].join('\n\n');
}

export function registerTutorRoutes(app: Express): void {
  // 1. Child-friendly AI explanation for a wrong (or curious) answer
  app.post('/api/ai/explain', async (req: Request, res: Response) => {
    const promptText = sanitizeString(req.body?.prompt, 600);
    const options: string[] = Array.isArray(req.body?.options)
      ? req.body.options.slice(0, 4).map((o: unknown) => sanitizeString(o, 200))
      : [];
    const selectedOption = sanitizeString(req.body?.selectedOption, 200);
    const correctOption = sanitizeString(req.body?.correctOption, 200);
    const subject = sanitizeString(req.body?.subject, 40);
    const topic = sanitizeString(req.body?.topic, 100);
    const grade = sanitizeString(req.body?.grade, 20) || '4-sinf';
    const baseExplanation = sanitizeString(req.body?.explanation, 800);

    if (!promptText || !correctOption) {
      return res.status(400).json({ error: "Savol va to'g'ri javob maydonlari majburiy." });
    }

    const isStudentCorrect = Boolean(
      selectedOption &&
        selectedOption.trim().toLowerCase() === correctOption.trim().toLowerCase(),
    );

    const buildFallbackPayload = (model: string, status: number) => ({
      explanation: buildFallbackDetailedExplanation({
        topic,
        selectedOption,
        correctOption,
        isStudentCorrect,
        baseExplanation,
      }),
      fallback: true,
      debug: { model, status },
    });

    try {
      if (!hasConfiguredGeminiKey()) {
        console.warn('/api/ai/explain: GEMINI_API_KEY is not configured; returning fallback.');
        return res.json(buildFallbackPayload('gemini-2.5-flash', 503));
      }

      const formattedOptions =
        options.length > 0
          ? `Variantlar: ${options.map((opt, idx) => `${String.fromCharCode(65 + idx)}) ${opt}`).join(' | ')}`
          : '';

      const input = [
        `Fan: ${subject} (${topic})`,
        `O‘quvchi sinfi: ${grade}`,
        `Savol: ${promptText}`,
        formattedOptions,
        selectedOption
          ? `O‘quvchi tanlagan javob: ${selectedOption} (${isStudentCorrect ? 'to‘g‘ri' : 'noto‘g‘ri'})`
          : "O‘quvchi hali variant tanlamagan, batafsil yechimni bilishni xohlaydi.",
        `To‘g‘ri javob: ${correctOption}`,
        baseExplanation
          ? `Qisqa yechim izohi (ekranda tepada allaqachon ko‘rinib turibdi — buni AYNAN takrorlama, uning o‘rniga sodda misol va tushunarli mantiq bilan chuqurroq tushuntir): ${baseExplanation}`
          : '',
        '',
        "Ushbu savolni 3–4-sinf o‘quvchisi (9–11 yosh) osongina tushunadigan sodda va iliq o‘zbek tilida aynan quyidagi 4 ta bo‘limda batafsil tushuntirib ber:",
        '1. Masala shartini tushunish: nima ma’lum va nimani topish kerakligini 1–2 sodda gapda yoz.',
        '2. Qadam-baqadam yechish: har bir amal nega aynan shunday bajarilishini sodda qilib tushuntir va kerakli formula yoki qoidani eslat.',
        isStudentCorrect
          ? '3. Xatolik tahlili: o‘quvchi to‘g‘ri javobni topgan; bu savolda boshqa o‘quvchilar qayerda adashishi (qaysi chalg‘ituvchi variantga tushishi) mumkinligini qisqa tushuntir.'
          : `3. Xatolik tahlili: o‘quvchi "${selectedOption}" variantini tanlagan — u qayerda adashgan bo‘lishi mumkinligini muloyimlik bilan, ranjitmasdan tushuntir.`,
        '4. Tekshirish va xulosa: natijani qisqa tekshirib ko‘rsat va yakuniy javobni aniq ayt.',
        '',
        "Muhim qoidalar: tepada ko‘rinib turgan qisqa yechim izohini aynan ko‘chirib yozma. Markdown sarlavha (#), yulduzcha (**), orqa qo‘shtirnoq (`) ishlatma. Kirish maqtovlari ('Barakalla', 'Ajoyib', 'Ofarin', 'Hechqisi yo‘q') yozmasdan darhol '1. Masala shartini tushunish:' dan boshla.",
      ]
        .filter(Boolean)
        .join('\n');

      const { interaction } = await createTextInteractionWithFallback({
        route: '/api/ai/explain',
        params: {
          input,
          system_instruction:
            "Sen PM-Ustoz platformasidagi tajribali boshlang‘ich sinf repetitorisan. 3–4-sinf o‘quvchilarini Prezident maktablari imtihoniga tayyorlaysan. O‘zingni AI yoki bot deb atama. Qisqa yechim izohini aynan takrorlamasdan, berilgan 4 ta bo‘limda (1. Masala shartini tushunish, 2. Qadam-baqadam yechish, 3. Xatolik tahlili, 4. Tekshirish va xulosa) zamonaviy o‘zbek lotin alifbosida (o‘, g‘, ’ belgilarini to‘g‘ri qo‘llab) sodda, aniq va tushunarli tushuntirish yoz. Markdown belgilar (#, **, `) ishlatma. Javob maksimal 220 so‘z bo‘lsin.",
          store: false,
        },
        timeoutMs: AI_EXPLAIN_TIMEOUT_MS,
        timeoutMessage: AI_TIMEOUT_MSG_UZ,
        requireNonEmptyText: true,
      });

      const explanation = interaction.output_text?.trim();
      if (!explanation) {
        return res.json(buildFallbackPayload('gemini-2.5-flash', 502));
      }

      return res.json({ explanation });
    } catch (err) {
      const mapped = getApiErrorMessage(err);
      console.error('/api/ai/explain error (returning fallback):', {
        status: mapped.status,
        debug: mapped.debug,
        message: err instanceof Error ? err.message : String(err),
      });
      return res.json(
        buildFallbackPayload(
          mapped.debug?.model || 'gemini-2.5-flash',
          mapped.debug?.status || mapped.status || 500,
        ),
      );
    }
  });

  // 1b. Socratic AI Tutor hint (guiding question without revealing the answer)
  app.post('/api/ai/hint', async (req: Request, res: Response) => {
    const fallbackError = "Ustoz yordamini yuklab bo‘lmadi. Iltimos, qayta urinib ko‘ring.";
    try {
      if (!hasConfiguredGeminiKey()) {
        console.warn('/api/ai/hint: GEMINI_API_KEY is not configured.');
        return res.status(503).json({
          error: "Ustoz yordamchisi vaqtincha faol emas (API kaliti sozlanmagan). Iltimos, keyinroq qayta urinib ko‘ring.",
          code: 'MISSING_API_KEY',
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
          ? "O'quvchiga tayyor javobni yoki variant harfini (A/B/C/D) MUTLAQO aytmasdan, 3 ta qisqa va tushunarli bosqichda (1), 2), 3)) birinchi qadam va yo'naltiruvchi ishora ber."
          : "O'quvchi hali ham o'ylanyapti. Tayyor javobni yoki variant harfini aytmasdan, 3–4 ta qisqa bosqichda (1), 2), 3)) qaysi amal yoki mantiqiy qoida bilan yechishni aniqroq ko'rsat.",
        "Hech qachon maqtov so'zlari ('Barakalla', 'Ajoyib', 'Ofarin') va markdown sarlavha (#) ishlatma. Faqat toza o'zbek lotin alifbosida, ixcham (maksimal 80 so'z).",
      ]
        .filter(Boolean)
        .join('\n');

      const { interaction } = await createTextInteractionWithFallback({
        route: '/api/ai/hint',
        params: {
          input,
          system_instruction:
            "Sen Sokratik usulda dars beruvchi Prezident maktabi repetitorisan. O'quvchiga HECH QACHON tayyor javobni, yakuniy sonni yoki A/B/C/D variant harfini aytma. Javobni 3–4 ta juda qisqa va tushunarli bosqich (1), 2), 3)) shaklida ber. O'zingni AI yoki bot deb atama. Faqat o'zbek lotin alifbosida yoz.",
          store: false,
        },
        timeoutMs: AI_HINT_TIMEOUT_MS,
        timeoutMessage: AI_TIMEOUT_MSG_UZ,
        requireNonEmptyText: true,
      });

      const hint = interaction.output_text?.trim();
      if (!hint) {
        return res.status(502).json({ error: fallbackError, code: 'EMPTY_RESPONSE' });
      }

      return res.json({ hint });
    } catch (err) {
      const mapped = getApiErrorMessage(err);
      console.error('/api/ai/hint error:', {
        status: mapped.status,
        debug: mapped.debug,
        message: err instanceof Error ? err.message : String(err),
      });
      return res.status(mapped.status).json({
        error: mapped.message,
        code: `HTTP_${mapped.status}`,
        debug: mapped.debug,
      });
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

      const { interaction } = await createTextInteractionWithFallback({
        route: '/api/ai/chat',
        params: {
          input,
          system_instruction:
            "Sen PM-Ustoz ta’lim platformasining 24/7 shaxsiy repetitorisan. 9–11 yoshli o‘quvchiga aniq, bosiq va tushunarli yordam ber. Hech qachon o‘zingni sun’iy intellekt, AI, bot yoki dastur deb atama. ‘Barakalla’, ‘Ajoyib’, ‘Ofarin’, ‘Balli’, ‘Harakat qilganing juda yaxshi’, ‘Hechqisi yo‘q’ kabi maqtov yoki yupatish iboralarini ishlatma — darhol savolning mohiyatiga o‘t. Tayyor javobni darhol berishdan ko‘ra, tushunib yechishga yo‘naltir. Faqat zamonaviy o‘zbek lotin alifbosida (o‘, g‘, ’ belgilarini to‘g‘ri qo‘llab) yoz. Javob 140 so‘zdan oshmasin.",
          store: false,
        },
        timeoutMs: AI_CHAT_TIMEOUT_MS,
        timeoutMessage: AI_TIMEOUT_MSG_UZ,
        requireNonEmptyText: true,
      });

      const reply = interaction.output_text?.trim();
      if (!reply) {
        return res.status(502).json({ error: "Javob olib bo'lmadi." });
      }

      return res.json({ reply });
    } catch (err) {
      const mapped = getApiErrorMessage(err);
      console.error('/api/ai/chat error:', {
        status: mapped.status,
        debug: mapped.debug,
        message: err instanceof Error ? err.message : String(err),
      });
      return res.status(mapped.status).json({ error: mapped.message, debug: mapped.debug });
    }
  });
}
