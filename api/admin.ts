import { registerAdminRoutes } from '../server/adminRoutes.js';
import { registerTelegramAdminRoutes } from '../server/telegram/adminRoutes.js';
import {
  attachServerlessErrorAndNotFound,
  createBaseServerlessApp,
  wrapServerlessHandler,
} from '../server/serverlessHelper.js';

const app = createBaseServerlessApp();
registerAdminRoutes(app);
registerTelegramAdminRoutes(app);
attachServerlessErrorAndNotFound(app);

export default wrapServerlessHandler(app);
