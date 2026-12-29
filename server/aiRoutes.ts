import type { Express } from 'express';
import { createRateLimiter } from './shared.js';
import { registerBookExtractRoutes } from './ai/bookExtractRoutes.js';
import { registerContentRoutes } from './ai/contentRoutes.js';
import { hasConfiguredGeminiKey } from './ai/shared.js';
import { registerTtsRoutes } from './ai/ttsRoutes.js';
import { registerTutorRoutes } from './ai/tutorRoutes.js';

export { hasConfiguredGeminiKey };

export function registerAiRoutes(app: Express): void {
  app.use(
    '/api/ai',
    createRateLimiter(
      45,
      60_000,
      'Juda ko‘p so‘rov yuborildi. Iltimos, 1 daqiqadan keyin qayta urinib ko‘ring.',
    ),
  );

  registerTutorRoutes(app);
  registerContentRoutes(app);
  registerTtsRoutes(app);
  registerBookExtractRoutes(app);
}
