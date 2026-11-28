import type { Request, Response } from 'express';
import { notFound } from '../../lib/errors.js';
import { notificationsRepo } from '../../repositories/notifications.js';
import { accountService } from '../../services/accountService.js';
import type { Ctx } from '../../services/context.js';
import { processReminders } from '../../services/reminderService.js';
import { parse, sessionCookieOptions, uid } from '../middleware.js';
import { ids, notifications as N, profile as P } from '../schemas.js';

export function accountController(ctx: Ctx) {
  return {
    updateProfile: async (req: Request, res: Response) => res.json(await accountService.updateProfile(ctx, uid(req), parse(P.update, req.body))),
    getPreferences: async (req: Request, res: Response) => res.json((await accountService.me(ctx, uid(req))).preferences),
    updatePreferences: async (req: Request, res: Response) => res.json(await accountService.updatePreferences(ctx, uid(req), parse(P.preferences, req.body))),
    uploadAvatar: async (req: Request, res: Response) => res.json(await accountService.setAvatar(ctx, uid(req), parse(P.avatar, req.body).dataUrl)),
    getAvatar: async (req: Request, res: Response) => {
      const file = await accountService.getAvatar(ctx, uid(req));
      res.setHeader('content-type', file.contentType);
      res.setHeader('cache-control', 'private, max-age=300');
      res.setHeader('x-content-type-options', 'nosniff');
      res.send(file.data);
    },
    deleteAvatar: async (req: Request, res: Response) => {
      await accountService.removeAvatar(ctx, uid(req));
      res.status(204).end();
    },
    exportData: async (req: Request, res: Response) => {
      const data = await accountService.exportAll(ctx, uid(req));
      res.setHeader('content-disposition', `attachment; filename="momentum-export-${new Date().toISOString().slice(0, 10)}.json"`);
      res.setHeader('cache-control', 'no-store');
      res.json(data);
    },
    deleteAccount: async (req: Request, res: Response) => {
      await accountService.deleteAccount(ctx, uid(req), parse(P.deleteAccount, req.body ?? {}));
      res.clearCookie(ctx.config.session.cookieName, sessionCookieOptions(ctx));
      res.status(204).end();
    },

    // Notifications
    listNotifications: async (req: Request, res: Response) => {
      const q = parse(N.list, req.query);
      const r = await notificationsRepo.list(ctx.db, uid(req), { unreadOnly: q.unread === 'true', limit: q.pageSize, offset: (q.page - 1) * q.pageSize });
      res.json({
        items: r.items.map((n) => ({ id: n.Id, type: n.Type, title: n.Title, body: n.Body, link: n.Link, readAt: n.ReadAt, createdAt: n.CreatedAt })),
        page: q.page,
        pageSize: q.pageSize,
        total: r.total,
        unread: r.unread,
      });
    },
    readNotification: async (req: Request, res: Response) => {
      const { id } = parse(ids.id, req.params);
      const userId = uid(req);
      if (!(await notificationsRepo.exists(ctx.db, userId, id))) throw notFound('Notification');
      await notificationsRepo.markRead(ctx.db, userId, id);
      res.status(204).end();
    },
    readAllNotifications: async (req: Request, res: Response) => {
      res.json({ updated: await notificationsRepo.markAllRead(ctx.db, uid(req)) });
    },
    deleteNotification: async (req: Request, res: Response) => {
      const { id } = parse(ids.id, req.params);
      if (!(await notificationsRepo.delete(ctx.db, uid(req), id))) throw notFound('Notification');
      res.status(204).end();
    },

    // Background jobs (called by the Azure Functions timer trigger)
    runReminders: async (_req: Request, res: Response) => res.json(await processReminders(ctx)),
  };
}
