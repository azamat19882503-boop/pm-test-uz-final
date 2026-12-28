import { registerTelegramAuthRoutes } from '../server/telegram/authHelpers.js';
import { registerSubscriptionStatusRoute } from '../server/telegram/subscriptions.js';
import {
  attachServerlessErrorAndNotFound,
  createBaseServerlessApp,
  wrapServerlessHandler,
} from '../server/serverlessHelper.js';

const app = createBaseServerlessApp();
registerTelegramAuthRoutes(app);
registerSubscriptionStatusRoute(app);
attachServerlessErrorAndNotFound(app);

export default wrapServerlessHandler(app);
