import { registerTelegramAuthRoutes } from '../server/telegram/authHelpers.js';
import { registerSubscriptionStatusRoute } from '../server/telegram/subscriptions.js';
import { createAdminStateMiddleware } from '../server/shared.js';
import {
  attachServerlessErrorAndNotFound,
  createBaseServerlessApp,
  wrapServerlessHandler,
} from '../server/serverlessHelper.js';

const app = createBaseServerlessApp();
app.use('/api', createAdminStateMiddleware());
registerTelegramAuthRoutes(app);
registerSubscriptionStatusRoute(app);
attachServerlessErrorAndNotFound(app);

export default wrapServerlessHandler(app);
