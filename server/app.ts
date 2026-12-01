import express from 'express';
import path from 'path';
import type { DatabaseSync } from 'node:sqlite';
import { createCoreRouter } from './routes/core.ts';
import { createLmsRouter } from './routes/lms.ts';

export function createApp(db: DatabaseSync): express.Express {
  const app = express();
  app.set('trust proxy', 1);

  app.use(express.json({ limit: '2mb' }));
  app.use(express.urlencoded({ extended: true, limit: '2mb' }));

  // Scoped CORS (same-origin / configured APP_URL only; no wildcard on authenticated APIs)
  app.use((req, res, next) => {
    const origin = req.headers.origin;
    const allowedOrigin = process.env.APP_URL;
    if (origin && (origin === allowedOrigin || origin.startsWith('http://localhost:') || origin.startsWith('http://127.0.0.1:'))) {
      res.setHeader('Access-Control-Allow-Origin', origin);
      res.setHeader('Vary', 'Origin');
      res.setHeader('Access-Control-Allow-Methods', 'GET, POST, PUT, PATCH, DELETE, OPTIONS');
      res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization, X-Requested-With');
    }
    if (req.method === 'OPTIONS') {
      res.status(204).end();
      return;
    }
    next();
  });

  // Serve uploaded gallery/profile assets
  app.use('/uploads', express.static(path.resolve(process.cwd(), 'public', 'uploads')));

  // Serve downloadable project ZIP archive
  const zipPath = path.resolve(process.cwd(), 'public', 'downloads', 'cmansour-platform.zip');
  app.get(['/api/v1/download-source', '/downloads/cmansour-platform.zip'], (_req, res) => {
    res.download(zipPath, 'cmansour-platform.zip');
  });

  // Versioned REST API v1
  app.get('/api/v1/health', (_req, res) => {
    res.json({ success: true, service: 'cmansour-api', version: 'v1' });
  });
  app.use('/api/v1', createCoreRouter(db));
  app.use('/api/v1', createLmsRouter(db));

  return app;
}
