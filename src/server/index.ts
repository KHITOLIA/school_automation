import express, { type NextFunction, type Request, type Response } from 'express';
import cors from 'cors';
import compression from 'compression';
import path from 'node:path';
import fs from 'node:fs';
import { config } from './config.js';
import { getDbDriverMode, initDatabase } from './db/client.js';
import { runMigrations } from './db/schema.js';
import { ensureDefaultClassesForAllSchools, ensureJwtSecret } from './db/defaultClasses.js';
import { createRateLimiter, isAllowedOrigin, securityHeaders } from './middleware/security.js';
import { captureBaseUrlFromRequest } from './services/whatsapp.js';
import { startAutomationScheduler } from './services/scheduler.js';

import authRoutes from './routes/auth.js';
import superAdminRoutes from './routes/superAdmin.js';
import filesRoutes from './routes/files.js';
import settingsRoutes from './routes/settings.js';
import studentsRoutes from './routes/students.js';
import admissionsRoutes from './routes/admissions.js';
import homeworkRoutes from './routes/homework.js';
import examsRoutes from './routes/exams.js';
import noticesRoutes from './routes/notices.js';
import resultsRoutes from './routes/results.js';
import feesRoutes from './routes/fees.js';
import whatsappRoutes from './routes/whatsapp.js';
import attendanceRoutes from './routes/attendance.js';
import gatePassRoutes from './routes/gatePass.js';

async function bootstrap() {
  await initDatabase();
  await runMigrations();
  await ensureJwtSecret();
  await ensureDefaultClassesForAllSchools();

  const app = express();
  app.disable('x-powered-by');
  app.set('trust proxy', 1);
  app.use(securityHeaders);
  app.use(
    cors({
      origin: (origin, callback) => {
        if (isAllowedOrigin(origin, config.appBaseUrl)) {
          callback(null, true);
        } else {
          callback(new Error('Origin not permitted by CORS'));
        }
      },
    })
  );
  app.use(compression());
  app.use(express.json({ limit: '1mb' }));
  app.use(express.urlencoded({ extended: true, limit: '1mb' }));

  app.use((req, _res, next) => {
    captureBaseUrlFromRequest(req);
    next();
  });

  app.get('/api/health', (_req, res) => {
    res.json({
      ok: true,
      service: 'edupulse-saas-platform',
      mode: 'multi-tenant',
      db: getDbDriverMode(),
      timestamp: new Date().toISOString(),
    });
  });

  // Security rate limiters
  const authLimiter = createRateLimiter({
    windowMs: 15 * 60 * 1000,
    max: 20,
    keyPrefix: 'auth',
    message: 'Too many authentication attempts. Please wait 15 minutes and try again.',
  });
  const publicLimiter = createRateLimiter({
    windowMs: 60 * 1000,
    max: 45,
    keyPrefix: 'public',
    message: 'Too many requests from this IP. Please try again in a minute.',
  });
  const apiLimiter = createRateLimiter({
    windowMs: 60 * 1000,
    max: 300,
    keyPrefix: 'api',
  });

  app.use('/api/auth/login', authLimiter);
  app.use('/api/auth/super-admin-setup', authLimiter);
  app.use('/api/auth/onboard', authLimiter);
  app.use('/api/auth/change-password', authLimiter);
  app.use('/api/public', publicLimiter);
  app.use('/api/auth/school-info', publicLimiter);
  app.use('/api', (req, res, next) => {
    if (req.path.startsWith('/webhooks/')) {
      next();
      return;
    }
    apiLimiter(req, res, next);
  });

  app.use('/api/auth', authRoutes);
  app.use('/api/super-admin', superAdminRoutes);
  app.use('/api/files', filesRoutes);
  app.use('/api', settingsRoutes);
  app.use('/api', studentsRoutes);
  app.use('/api', admissionsRoutes);
  app.use('/api', homeworkRoutes);
  app.use('/api', examsRoutes);
  app.use('/api', noticesRoutes);
  app.use('/api', resultsRoutes);
  app.use('/api', feesRoutes);
  app.use('/api', whatsappRoutes);
  app.use('/api', attendanceRoutes);
  app.use('/api', gatePassRoutes);

  const clientDist = path.resolve(process.cwd(), 'dist', 'client');
  if (fs.existsSync(clientDist)) {
    app.use(
      express.static(clientDist, {
        setHeaders: (res, filePath) => {
          if (
            filePath.endsWith('sw.js') ||
            filePath.endsWith('manifest.webmanifest') ||
            filePath.includes(`${path.sep}icons${path.sep}`)
          ) {
            res.setHeader('Cache-Control', 'no-cache, must-revalidate');
          }
        },
      })
    );
    app.get('*', (req, res, next) => {
      if (req.path.startsWith('/api/')) {
        next();
        return;
      }
      res.sendFile(path.join(clientDist, 'index.html'));
    });
  }

  // Global error handler — never expose stack traces or SQL internals to clients
  app.use((err: any, _req: Request, res: Response, _next: NextFunction) => {
    console.error('[HTTP Error]', err?.message || err);
    if (res.headersSent) return;
    if (err?.message === 'Origin not permitted by CORS') {
      res.status(403).json({ error: 'Cross-origin request blocked.' });
      return;
    }
    res.status(err?.status || 500).json({ error: 'Request failed safely.' });
  });

  startAutomationScheduler();

  app.listen(config.port, '0.0.0.0', () => {
    console.log(`[Server] EduPulse Multi-Tenant SaaS running on http://0.0.0.0:${config.port} (DB: ${getDbDriverMode()})`);
  });
}

bootstrap().catch((err) => {
  console.error('Fatal startup error:', err);
  process.exit(1);
});
