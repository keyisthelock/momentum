import type { NextFunction, Request, RequestHandler, Response } from 'express';
import { randomUUID } from 'node:crypto';
import { ZodError, type ZodTypeAny, type z } from 'zod';
import { newToken, safeEqual } from '../lib/crypto.js';
import { AppError, forbidden, unauthorized, validationError } from '../lib/errors.js';
import type { Ctx } from '../services/context.js';
import { authService } from '../services/authService.js';
import { trackException } from './telemetry.js';

declare module 'express-serve-static-core' {
  interface Request {
    requestId: string;
    auth?: { userId: string; sessionId: string };
  }
}

/** Wraps async handlers so rejected promises reach the error middleware (Express 4). */
export const ah =
  (fn: (req: Request, res: Response, next: NextFunction) => Promise<unknown>): RequestHandler =>
  (req, res, next) => {
    fn(req, res, next).catch(next);
  };

export function requestId(): RequestHandler {
  return (req, res, next) => {
    const incoming = req.header('x-request-id');
    req.requestId = incoming && /^[\w-]{8,64}$/.test(incoming) ? incoming : randomUUID();
    res.setHeader('x-request-id', req.requestId);
    next();
  };
}

export function sessionCookieOptions(ctx: Ctx, expires?: Date) {
  return {
    httpOnly: true,
    secure: ctx.config.session.cookieSecure,
    sameSite: 'lax' as const,
    path: '/',
    ...(expires ? { expires } : {}),
  };
}

/** Resolves the session cookie (if any) and attaches req.auth. Never throws. */
export function sessionLoader(ctx: Ctx): RequestHandler {
  return ah(async (req, res, next) => {
    const token = req.cookies?.[ctx.config.session.cookieName] as string | undefined;
    if (token && token.length <= 128) {
      const s = await authService.resolve(ctx, token);
      if (s) {
        req.auth = { userId: s.userId, sessionId: s.sessionId };
        if (s.refreshedExpiry) res.cookie(ctx.config.session.cookieName, token, sessionCookieOptions(ctx, s.refreshedExpiry));
      } else {
        res.clearCookie(ctx.config.session.cookieName, sessionCookieOptions(ctx));
      }
    }
    next();
  });
}

export const requireAuth: RequestHandler = (req, _res, next) => {
  if (!req.auth) return next(unauthorized());
  next();
};

export function uid(req: Request): string {
  if (!req.auth) throw unauthorized();
  return req.auth.userId;
}

/**
 * CSRF protection (double-submit token). The session cookie is SameSite=Lax and the API
 * only accepts JSON, but state-changing requests must *also* echo a random token from a
 * separate cookie in the X-CSRF-Token header — something a cross-site page cannot read.
 */
export function csrf(ctx: Ctx, exemptPrefixes: string[] = []): RequestHandler {
  const name = ctx.config.session.csrfCookieName;
  return (req, res, next) => {
    let token = req.cookies?.[name] as string | undefined;
    if (!token) {
      token = newToken(24);
      res.cookie(name, token, { httpOnly: false, secure: ctx.config.session.cookieSecure, sameSite: 'strict', path: '/' });
      req.cookies = { ...(req.cookies ?? {}), [name]: token };
    }
    res.locals.csrfToken = token;
    if (['GET', 'HEAD', 'OPTIONS'].includes(req.method)) return next();
    if (exemptPrefixes.some((p) => req.path.startsWith(p))) return next();
    const header = req.header('x-csrf-token');
    if (!header || !req.cookies?.[name] || !safeEqual(header, req.cookies[name])) {
      return next(new AppError(403, 'csrf_failed', 'Your session security token is missing or expired. Refresh the page and try again.'));
    }
    next();
  };
}

/** Validates req.body / req.query / req.params with a zod schema and replaces them with the parsed value. */
export function parse<T extends ZodTypeAny>(schema: T, value: unknown): z.infer<T> {
  const r = schema.safeParse(value);
  if (!r.success) throw validationError(r.error.issues.map((i) => ({ path: i.path.join('.'), message: i.message })));
  return r.data;
}

export function notFoundHandler(): RequestHandler {
  return (req, _res, next) => next(new AppError(404, 'route_not_found', `No route for ${req.method} ${req.path}`));
}

export function errorHandler(ctx: Ctx) {
  return (err: unknown, req: Request, res: Response, _next: NextFunction) => {
    let status = 500;
    let body: { code: string; message: string; details?: unknown } = { code: 'internal_error', message: 'Something went wrong on our side. Please try again.' };
    if (err instanceof AppError) {
      status = err.status;
      body = { code: err.code, message: err.message, ...(err.details ? { details: err.details } : {}) };
    } else if (err instanceof ZodError) {
      status = 422;
      body = { code: 'validation_error', message: 'Some fields are invalid.', details: err.issues };
    } else if ((err as { type?: string }).type === 'entity.parse.failed') {
      status = 400;
      body = { code: 'invalid_json', message: 'The request body is not valid JSON.' };
    } else if ((err as { type?: string }).type === 'entity.too.large') {
      status = 413;
      body = { code: 'payload_too_large', message: 'The request is too large.' };
    }
    if (status >= 500) {
      ctx.log.error('unhandled error', { requestId: req.requestId, path: req.path, err });
      trackException(err, { requestId: req.requestId });
    }
    res.status(status).json({ error: { ...body, requestId: req.requestId } });
  };
}

export function jobKey(ctx: Ctx): RequestHandler {
  return (req, _res, next) => {
    const key = ctx.config.jobs.apiKey;
    const given = req.header('x-jobs-key') ?? '';
    if (!key) return next(forbidden('Background jobs endpoint is disabled (JOBS_API_KEY not set).'));
    if (!safeEqual(given, key)) return next(forbidden('Invalid jobs key.'));
    next();
  };
}
