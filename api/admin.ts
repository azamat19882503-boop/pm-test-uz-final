import { registerAdminRoutes } from '../server/adminRoutes.js';
import { registerTelegramAdminRoutes } from '../server/telegram/adminRoutes.js';
import { createAdminStateMiddleware } from '../server/shared.js';
import {
  attachServerlessErrorAndNotFound,
  createBaseServerlessApp,
  wrapServerlessHandler,
} from '../server/serverlessHelper.js';

const app = createBaseServerlessApp();
app.use('/api', createAdminStateMiddleware());
registerAdminRoutes(app);
registerTelegramAdminRoutes(app);
attachServerlessErrorAndNotFound(app);

export default wrapServerlessHandler(app);
