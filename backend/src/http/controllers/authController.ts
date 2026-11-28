import type { Request, Response } from 'express';
import { AppError, featureUnavailable } from '../../lib/errors.js';
import { authService } from '../../services/authService.js';
import { accountService } from '../../services/accountService.js';
import type { Ctx } from '../../services/context.js';
import { parse, sessionCookieOptions, uid } from '../middleware.js';
import { auth as S } from '../schemas.js';
import { trackEvent } from '../telemetry.js';

const OAUTH_COOKIE = 'momentum_oauth';

export function authController(ctx: Ctx) {
  const setSession = (res: Response, s: { token: string; expiresAt: Date }) => res.cookie(ctx.config.session.cookieName, s.token, sessionCookieOptions(ctx, s.expiresAt));
  const ua = (req: Request) => req.header('user-agent') ?? null;

  let msalClient: import('@azure/msal-node').ConfidentialClientApplication | null = null;
  const msal = async () => {
    const e = ctx.config.entra;
    if (!e) throw featureUnavailable('Microsoft sign-in is not configured on this server.');
    if (!msalClient) {
      const { ConfidentialClientApplication } = await import('@azure/msal-node');
      msalClient = new ConfidentialClientApplication({
        auth: { clientId: e.clientId, authority: `https://login.microsoftonline.com/${e.tenantId}`, clientSecret: e.clientSecret },
      });
    }
    return msalClient;
  };

  return {
    csrf: async (_req: Request, res: Response) => {
      res.json({ csrfToken: res.locals.csrfToken });
    },

    providers: async (_req: Request, res: Response) => {
      res.json({ password: true, microsoft: !!ctx.config.entra, demo: ctx.config.demoMode });
    },

    register: async (req: Request, res: Response) => {
      const body = parse(S.register, req.body);
      const s = await authService.register(ctx, body, ua(req));
      setSession(res, s);
      trackEvent('user_registered');
      res.status(201).json({ user: s.user });
    },

    login: async (req: Request, res: Response) => {
      const body = parse(S.login, req.body);
      const s = await authService.login(ctx, body, ua(req));
      setSession(res, s);
      res.json({ user: s.user });
    },

    demo: async (req: Request, res: Response) => {
      const s = await authService.demoLogin(ctx, ua(req));
      setSession(res, s);
      res.json({ user: s.user });
    },

    logout: async (req: Request, res: Response) => {
      const token = req.cookies?.[ctx.config.session.cookieName] as string | undefined;
      if (token) await authService.logout(ctx, token);
      res.clearCookie(ctx.config.session.cookieName, sessionCookieOptions(ctx));
      res.status(204).end();
    },

    /** Like /me but returns 200 { user: null } when signed out (no error noise on public pages). */
    session: async (req: Request, res: Response) => {
      if (!req.auth) return res.json({ user: null, preferences: null });
      res.json(await accountService.me(ctx, req.auth.userId));
    },

    me: async (req: Request, res: Response) => {
      res.json(await accountService.me(ctx, uid(req)));
    },

    changePassword: async (req: Request, res: Response) => {
      const body = parse(S.changePassword, req.body);
      await authService.changePassword(ctx, uid(req), req.auth!.sessionId, body);
      res.status(204).end();
    },

    microsoftStart: async (req: Request, res: Response) => {
      const client = await msal();
      const { CryptoProvider } = await import('@azure/msal-node');
      const crypto = new CryptoProvider();
      const { verifier, challenge } = await crypto.generatePkceCodes();
      const state = crypto.createNewGuid();
      const mode = req.query.mode === 'link' && req.auth ? 'link' : 'login';
      res.cookie(OAUTH_COOKIE, JSON.stringify({ state, verifier, mode }), { ...sessionCookieOptions(ctx, new Date(Date.now() + 10 * 60_000)), path: '/api/auth/microsoft' });
      const url = await client.getAuthCodeUrl({
        scopes: ['openid', 'profile', 'email'],
        redirectUri: ctx.config.entra!.redirectUri,
        codeChallenge: challenge,
        codeChallengeMethod: 'S256',
        state,
        prompt: 'select_account',
      });
      res.redirect(url);
    },

    microsoftCallback: async (req: Request, res: Response) => {
      const app = ctx.config.publicAppUrl;
      const fail = (code: string) => res.redirect(`${app}/login?error=${encodeURIComponent(code)}`);
      let saved: { state: string; verifier: string; mode: 'login' | 'link' };
      try {
        saved = JSON.parse(req.cookies?.[OAUTH_COOKIE] ?? '');
      } catch {
        return fail('oauth_state');
      }
      res.clearCookie(OAUTH_COOKIE, { ...sessionCookieOptions(ctx), path: '/api/auth/microsoft' });
      if (typeof req.query.state !== 'string' || req.query.state !== saved.state || typeof req.query.code !== 'string') return fail('oauth_state');
      try {
        const client = await msal();
        const result = await client.acquireTokenByCode({
          code: req.query.code,
          codeVerifier: saved.verifier,
          redirectUri: ctx.config.entra!.redirectUri,
          scopes: ['openid', 'profile', 'email'],
        });
        const claims = result.idTokenClaims as { oid?: string; email?: string; preferred_username?: string; name?: string; tid?: string };
        if (!claims.oid) return fail('oauth_claims');
        const outcome = await authService.signInWithEntra(
          ctx,
          { oid: claims.oid, email: claims.email ?? claims.preferred_username, name: claims.name, tid: claims.tid },
          ua(req),
          saved.mode === 'link' ? req.auth?.userId : undefined,
        );
        if ('linked' in outcome) return res.redirect(`${app}/settings?linked=microsoft`);
        setSession(res, outcome.session);
        res.redirect(`${app}/dashboard`);
      } catch (e) {
        ctx.log.warn('microsoft sign-in failed', { err: e instanceof AppError ? e.code : (e as Error).message });
        return fail(e instanceof AppError ? e.code : 'oauth_failed');
      }
    },
  };
}
