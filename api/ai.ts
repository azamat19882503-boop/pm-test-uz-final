import { registerAiRoutes } from '../server/aiRoutes.js';
import {
  attachServerlessErrorAndNotFound,
  createBaseServerlessApp,
  wrapServerlessHandler,
} from '../server/serverlessHelper.js';

const app = createBaseServerlessApp();
registerAiRoutes(app);
attachServerlessErrorAndNotFound(app);

export default wrapServerlessHandler(app);
