import { registerTelegramWebhookRoutes } from '../server/telegramBot.js';
import {
  attachServerlessErrorAndNotFound,
  createBaseServerlessApp,
  wrapServerlessHandler,
} from '../server/serverlessHelper.js';

const app = createBaseServerlessApp();
registerTelegramWebhookRoutes(app);
attachServerlessErrorAndNotFound(app);

export default wrapServerlessHandler(app);
