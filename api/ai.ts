import { registerAiRoutes } from '../server/aiRoutes.js';
import {
  attachServerlessErrorAndNotFound,
  createBaseServerlessApp,
  wrapServerlessHandler,
} from '../server/serverlessHelper.js';

export const maxDuration = 60;

const app = createBaseServerlessApp();
registerAiRoutes(app);
attachServerlessErrorAndNotFound(app);

export default wrapServerlessHandler(app);
