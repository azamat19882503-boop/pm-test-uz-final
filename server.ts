import 'dotenv/config';
import express from 'express';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { createApiApp } from './server/app.js';
import {
  DEFAULT_SITE_URL,
  resolveSiteOrigin,
  rewriteSeoSiteOrigin,
} from './shared/platformDefaults.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT) || 3000;
const isProduction = process.env.NODE_ENV === 'production';

async function startServer() {
  const app = createApiApp();

  // Mount Vite middleware in dev or serve static dist in prod
  if (!isProduction) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true, hmr: false },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(__dirname, 'dist');
    if (fs.existsSync(distPath)) {
      const distIndexPath = path.resolve(distPath, 'index.html');
      const cachedIndexHtml = fs.existsSync(distIndexPath)
        ? fs.readFileSync(distIndexPath, 'utf8')
        : '';
      app.use(
        express.static(distPath, {
          index: false,
          maxAge: '7d',
          setHeaders: (res, filePath) => {
            if (filePath.endsWith('.html') || filePath.endsWith('sw.js')) {
              res.setHeader('Cache-Control', 'no-cache');
            }
          },
        }),
      );
      app.get('*', (_req, res) => {
        res.setHeader('Cache-Control', 'no-cache');
        if (!cachedIndexHtml) {
          res.sendFile(distIndexPath);
          return;
        }
        const runtimeOrigin =
          resolveSiteOrigin(process.env.VITE_SITE_URL || process.env.APP_URL) || DEFAULT_SITE_URL;
        res.type('html').send(rewriteSeoSiteOrigin(cachedIndexHtml, runtimeOrigin));
      });
    }
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`PM-Ustoz server running on http://localhost:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
