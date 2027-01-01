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

export function registerTutorRoutes(app: Express): void {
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
        "Ushbu savolni 9–11 yoshli o'quvchi tushunadigan sodda o'zbek tilida 3–4 ta qisqa va tushunarli bosqichdan iborat ixcham matn shaklida tushuntirib ber.",
        "Har bir bosqich 1–2 qisqa gapdan oshmasin (1), 2), 3), 4) ko'rinishida).",
        "Kirish maqtovlari va dalda beruvchi iboralarni ('Barakalla', 'Ajoyib', 'Ofarin', 'Hechqisi yo'q', 'Balli') ishlatma — darhol 1-bosqichdan boshla.",
        "Hech qanday murakkab atama va markdown sarlavha belgilarini (#) ishlatma.",
      ]
        .filter(Boolean)
        .join('\n');

      const { interaction } = await createTextInteractionWithFallback({
        route: '/api/ai/explain',
        params: {
          input,
          system_instruction:
            "Sen PM-Ustoz platformasidagi aniq va tajribali shaxsiy repetitorisan. O‘zbekistonlik 3–4-sinf o‘quvchilarini Prezident maktablari imtihoniga tayyorlaysan. O‘zingni AI yoki bot deb atama. Maqtov iboralarisiz darhol 3–4 ta qisqa bosqichli yechimni zamonaviy o‘zbek lotin alifbosida (o‘, g‘, ’ belgilarini to‘g‘ri qo‘llab) yoz. Javob juda ixcham (maksimal 110 so‘z) bo‘lsin.",
          store: false,
        },
        timeoutMs: AI_EXPLAIN_TIMEOUT_MS,
        timeoutMessage: AI_TIMEOUT_MSG_UZ,
        requireNonEmptyText: true,
      });

      const explanation = interaction.output_text?.trim();
      if (!explanation) {
        return res.status(502).json({ error: "Tushuntirish olib bo'lmadi. Qayta urinib ko'ring." });
      }

      return res.json({ explanation });
    } catch (err) {
      const mapped = getApiErrorMessage(err);
      console.error('/api/ai/explain error:', {
        status: mapped.status,
        debug: mapped.debug,
        message: err instanceof Error ? err.message : String(err),
      });
      return res.status(mapped.status).json({ error: mapped.message, debug: mapped.debug });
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
