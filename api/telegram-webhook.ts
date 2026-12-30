import { registerTelegramWebhookRoutes } from '../server/telegramBot.js';
import { createAdminStateMiddleware } from '../server/shared.js';
import {
  attachServerlessErrorAndNotFound,
  createBaseServerlessApp,
  wrapServerlessHandler,
} from '../server/serverlessHelper.js';

const app = createBaseServerlessApp();
app.use('/api', createAdminStateMiddleware());
registerTelegramWebhookRoutes(app);
attachServerlessErrorAndNotFound(app);

export default wrapServerlessHandler(app);
