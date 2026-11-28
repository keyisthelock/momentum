import cookieParser from 'cookie-parser';
import cors from 'cors';
import express, { type Express } from 'express';
import rateLimit from 'express-rate-limit';
import helmet from 'helmet';
import fs from 'node:fs';
import path from 'node:path';
import swaggerUi from 'swagger-ui-express';
import { repoRoot } from '../config/env.js';
import type { Ctx } from '../services/context.js';
import { csrf, errorHandler, notFoundHandler, requestId, sessionLoader } from './middleware.js';
import { buildOpenApi } from './openapi.js';
import { apiRouter } from './routes.js';

export function createApp(ctx: Ctx): Express {
  const app = express();
  app.disable('x-powered-by');
  if (ctx.config.trustProxy) app.set('trust proxy', ctx.config.trustProxy); // App Service runs behind a proxy

  app.use(requestId());
  app.use(
    helmet({
      contentSecurityPolicy: {
        useDefaults: true,
        directives: {
          'default-src': ["'self'"],
          'script-src': ["'self'"],
          'style-src': ["'self'", "'unsafe-inline'"],
          'img-src': ["'self'", 'data:', 'blob:'],
          'font-src': ["'self'", 'data:'],
          'connect-src': ["'self'"],
          'frame-ancestors': ["'none'"],
          'form-action': ["'self'", 'https://login.microsoftonline.com'],
        },
      },
      crossOriginEmbedderPolicy: false,
      referrerPolicy: { policy: 'strict-origin-when-cross-origin' },
    }),
  );
  app.use(
    cors({
      origin: (origin, cb) => cb(null, !origin || ctx.config.corsOrigins.includes(origin)),
      credentials: true,
      methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE'],
      allowedHeaders: ['content-type', 'x-csrf-token', 'x-request-id'],
      maxAge: 600,
    }),
  );
  app.use(express.json({ limit: '2mb' }));
  app.use(cookieParser());

  const api = express.Router();
  api.use(
    rateLimit({
      windowMs: 5 * 60_000,
      limit: ctx.config.nodeEnv === 'test' ? 100_000 : 1500,
      standardHeaders: 'draft-7',
      legacyHeaders: false,
      message: { error: { code: 'rate_limited', message: 'Too many requests. Please slow down.' } },
    }),
  );
  api.use((_req, res, next) => {
    res.setHeader('cache-control', 'no-store'); // private data must never be cached by proxies
    next();
  });
  api.use(csrf(ctx, ['/internal/jobs/']));
  api.use(sessionLoader(ctx));

  const spec = buildOpenApi(ctx);
  api.get('/openapi.json', (_req, res) => res.json(spec));
  api.use(
    '/docs',
    helmet.contentSecurityPolicy({ directives: { 'script-src': ["'self'", "'unsafe-inline'"], 'img-src': ["'self'", 'data:'] } }),
    swaggerUi.serve,
    swaggerUi.setup(spec, { customSiteTitle: 'Momentum API', swaggerOptions: { withCredentials: true } }),
  );
  api.use(apiRouter(ctx));
  api.use(notFoundHandler());
  app.use('/api', api);

  // In production the built frontend is served by the same App Service (one origin → simple, secure cookies).
  const dist = path.join(repoRoot, 'frontend', 'dist');
  if (fs.existsSync(path.join(dist, 'index.html'))) {
    app.use(express.static(dist, { index: false, maxAge: '1h', setHeaders: (res, file) => {
      if (/\/assets\//.test(file)) res.setHeader('cache-control', 'public, max-age=31536000, immutable');
    } }));
    app.get(/^(?!\/api\/).*/, (_req, res) => res.sendFile(path.join(dist, 'index.html')));
  }

  app.use(errorHandler(ctx));
  return app;
}
