import 'dotenv/config';
import http from 'node:http';
import path from 'node:path';
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
import express from 'express';
import { requireAuth } from './src/middleware/auth.ts';
import { attachWebSocketHub } from './server/wsHub.ts';
import { coreRouter } from './server/routes/core.ts';
import { academicsRouter } from './server/routes/academics.ts';
import { operationsRouter } from './server/routes/operations.ts';
import { campusRouter } from './server/routes/campus.ts';
import { systemRouter } from './server/routes/system.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env['PORT'] ?? 3000);
const isProduction = process.env['NODE_ENV'] === 'production';

async function startServer() {
  const app = express();
  app.disable('x-powered-by');
  app.use(express.json({ limit: '15mb' }));

  // Lightweight public health check (no DB probe on boot)
  app.get('/api/health', (_req, res) => {
    res.json({ status: 'ok', app: 'HHSMS', school: 'Hulla High School' });
  });

  // Protected REST API routes (Firebase ID token + DB-backed RBAC)
  app.use('/api', requireAuth, coreRouter);
  app.use('/api', requireAuth, academicsRouter);
  app.use('/api', requireAuth, operationsRouter);
  app.use('/api', requireAuth, campusRouter);
  app.use('/api', requireAuth, systemRouter);

  // Unknown API routes return clean JSON 404
  app.use('/api/*', (_req, res) => {
    res.status(404).json({ error: 'API endpoint not found.' });
  });

  // Error handler
  app.use((err: Error, _req: express.Request, res: express.Response, _next: express.NextFunction) => {
    console.error('Unhandled server error:', err);
    res.status(500).json({ error: 'Internal server error.' });
  });

  const httpServer = http.createServer(app);
  attachWebSocketHub(httpServer);

  if (!isProduction) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true, hmr: false },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    if (fs.existsSync(distDir)) {
      app.use(express.static(distDir));
      app.get('*', (_req, res) => {
        res.sendFile(path.join(distDir, 'index.html'));
      });
    }
  }

  httpServer.listen(PORT, '0.0.0.0', () => {
    console.log(`HHSMS server listening on http://localhost:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start HHSMS server:', err);
  process.exit(1);
});
