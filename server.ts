import path from 'node:path';
import cookieParser from 'cookie-parser';
import dotenv from 'dotenv';
import express from 'express';
import { createServer as createViteServer } from 'vite';
import { getDb } from './server/db';
import { hydrateSqliteFromMongo, pushAllCollectionsToMongo } from './server/mongo';
import { createApiRouter } from './server/routes';
import { seedIfEmpty } from './server/seed';

dotenv.config();

async function startServer() {
  // Initialize SQLite database, hydrate from MongoDB if available, & seed defaults if empty
  getDb();
  const hydrated = await hydrateSqliteFromMongo();
  seedIfEmpty();
  if (!hydrated) {
    await pushAllCollectionsToMongo();
  }

  const app = express();
  const PORT = Number(process.env.PORT || 3000);

  app.set('trust proxy', 1);

  // Security headers (no X-Frame-Options: DENY so AI Studio preview iframe works seamlessly)
  app.use((_req, res, next) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
    res.setHeader('Permissions-Policy', 'camera=(), microphone=(), geolocation=()');
    res.setHeader('X-Robots-Tag', 'noindex, nofollow');
    next();
  });

  app.use(cookieParser());
  app.use(express.json({ limit: '4mb' }));

  app.use('/api', createApiRouter());

  // Error handler (never leak stack traces)
  app.use((err: Error, _req: express.Request, res: express.Response, _next: express.NextFunction) => {
    console.error('[server error]', err.message);
    if (!res.headersSent) {
      res.status(500).json({
        error: { code: 'INTERNAL_ERROR', message: 'An unexpected server error occurred' },
      });
    }
  });

  if (process.env.NODE_ENV === 'production') {
    const distDir = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  } else {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`AV QUOTATIONS portal running on http://localhost:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
