import type { Express, Request, Response } from 'express';
import { createRateLimiter, sanitizeString } from '../shared.js';
import { normalizeUzbekTextForTts } from '../uzbekTtsNormalizer.js';
import {
  audioAi,
  getApiErrorMessage,
  hasConfiguredGeminiKey,
  runWithTimeout,
  TTS_MODEL_NAME,
  TTS_TIMEOUT_MS,
} from './shared.js';

const TTS_CACHE_MAX_ENTRIES = 60;
const TTS_ERROR_UZ = "Ovozli yordamni yuklab bo'lmadi, matnni o'qib chiqing";

const ttsAudioCache = new Map<string, { audioBase64: string; mimeType: string }>();

function getCachedTtsAudio(key: string): { audioBase64: string; mimeType: string } | null {
  const hit = ttsAudioCache.get(key);
  if (!hit) return null;
  // Refresh LRU recency
  ttsAudioCache.delete(key);
  ttsAudioCache.set(key, hit);
  return hit;
}

function setCachedTtsAudio(key: string, value: { audioBase64: string; mimeType: string }): void {
  if (ttsAudioCache.has(key)) {
    ttsAudioCache.delete(key);
  } else if (ttsAudioCache.size >= TTS_CACHE_MAX_ENTRIES) {
    const oldestKey = ttsAudioCache.keys().next().value;
    if (oldestKey) ttsAudioCache.delete(oldestKey);
  }
  ttsAudioCache.set(key, value);
}

export function registerTtsRoutes(app: Express): void {
  // 7. Uzbek (and optional English) AI TTS via Gemini 3.8 Flash Lite TTS -> WAV
  const handleTtsRequest = async (req: Request, res: Response) => {
    try {
      if (!hasConfiguredGeminiKey()) {
        console.warn(`${req.path}: GEMINI_API_KEY is not configured.`);
        return res.status(503).json({
          error: TTS_ERROR_UZ,
          code: 'MISSING_API_KEY',
        });
      }

      const rawText = sanitizeString(req.body?.text, 1800);
      if (!rawText) {
        return res.status(400).json({ error: 'O‘qiladigan matn bo‘sh bo‘lishi mumkin emas.' });
      }

      const langParam = req.body?.lang === 'en' ? 'en' : 'uz';
      const subject = sanitizeString(req.body?.subject, 40).toLowerCase();
      const preparedText =
        langParam === 'en'
          ? normalizeUzbekTextForTts(rawText, 750, { subject: 'ingliz_tili', lang: 'en' })
          : normalizeUzbekTextForTts(rawText, 2200, { subject, lang: 'uz' });

      if (!preparedText) {
        return res.status(400).json({ error: 'O‘qiladigan matn bo‘sh bo‘lishi mumkin emas.' });
      }

      const cacheKey = `${langParam}:${preparedText}`;
      const cached = getCachedTtsAudio(cacheKey);
      if (cached) {
        return res.json({
          audioBase64: cached.audioBase64,
          mimeType: cached.mimeType,
          cached: true,
        });
      }

      const speechStyle =
        langParam === 'en'
          ? 'Clear, friendly, gentle-paced elementary school English teacher'
          : 'Native Uzbek elementary school teacher speaking clearly, warmly, and naturally in Uzbek at a calm pace for 9 to 10 year old children';

      const createTtsCall = (includeLanguage: boolean) =>
        runWithTimeout(
          () =>
            audioAi.interactions.create({
              model: TTS_MODEL_NAME,
              input: [
                {
                  type: 'text',
                  text: preparedText,
                  annotations: [
                    {
                      type: 'speech_metadata',
                      style: speechStyle,
                    },
                  ],
                },
              ],
              response_format: { type: 'audio' },
              generation_config: {
                speech_config: [
                  includeLanguage
                    ? {
                        language: langParam === 'en' ? 'en-US' : 'uz-UZ',
                        voice: 'Kore',
                      }
                    : {
                        voice: 'Kore',
                      },
                ],
              },
              store: false,
            }),
          TTS_TIMEOUT_MS,
          TTS_ERROR_UZ,
        );

      let interaction;
      try {
        interaction = await createTtsCall(true);
      } catch (firstErr) {
        const msg = firstErr instanceof Error ? firstErr.message : String(firstErr);
        // Retry once without explicit BCP-47 language tag if the TTS model rejects uz-UZ
        if (
          langParam === 'uz' &&
          (msg.includes('INVALID_ARGUMENT') || msg.includes('400') || msg.toLowerCase().includes('language'))
        ) {
          console.warn(`${req.path}: retrying without explicit language=uz-UZ due to:`, msg.slice(0, 160));
          interaction = await createTtsCall(false);
        } else {
          throw firstErr;
        }
      }

      const audio = interaction.output_audio;
      if (!audio?.data) {
        return res.status(502).json({ error: TTS_ERROR_UZ, code: 'EMPTY_AUDIO' });
      }

      const payload = {
        audioBase64: audio.data,
        mimeType: audio.mime_type || 'audio/wav',
      };
      setCachedTtsAudio(cacheKey, payload);

      return res.json(payload);
    } catch (err) {
      const mapped = getApiErrorMessage(err);
      console.error(`${req.path} error:`, err);
      return res.status(mapped.status).json({ error: TTS_ERROR_UZ, code: `HTTP_${mapped.status}` });
    }
  };

  app.post(
    '/api/uzbek-tts',
    createRateLimiter(
      30,
      60_000,
      'Juda ko‘p ovoz so‘rovi yuborildi. Iltimos, biroz kutib qayta urinib ko‘ring.',
    ),
    handleTtsRequest,
  );
  app.post('/api/ai/tts', handleTtsRequest);
}
