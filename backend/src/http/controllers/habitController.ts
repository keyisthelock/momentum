import type { Request, Response } from 'express';
import { completionsRepo } from '../../repositories/habits.js';
import { completionService } from '../../services/completionService.js';
import type { Ctx } from '../../services/context.js';
import { habitService } from '../../services/habitService.js';
import { parse, uid } from '../middleware.js';
import { habits as S, ids } from '../schemas.js';

export function habitController(ctx: Ctx) {
  return {
    list: async (req: Request, res: Response) => {
      const q = parse(S.listQuery, req.query);
      res.json({ items: await habitService.list(ctx, uid(req), q.status) });
    },
    get: async (req: Request, res: Response) => {
      const { id } = parse(ids.id, req.params);
      res.json(await habitService.get(ctx, uid(req), id));
    },
    create: async (req: Request, res: Response) => {
      const body = parse(S.create, req.body);
      res.status(201).json(await habitService.create(ctx, uid(req), body));
    },
    update: async (req: Request, res: Response) => {
      const { id } = parse(ids.id, req.params);
      const body = parse(S.update, req.body);
      res.json(await habitService.update(ctx, uid(req), id, body));
    },
    remove: async (req: Request, res: Response) => {
      const { id } = parse(ids.id, req.params);
      await habitService.remove(ctx, uid(req), id);
      res.status(204).end();
    },
    action: (action: 'pause' | 'resume' | 'archive' | 'unarchive') => async (req: Request, res: Response) => {
      const { id } = parse(ids.id, req.params);
      res.json(await habitService.setStatus(ctx, uid(req), id, action));
    },
    reorder: async (req: Request, res: Response) => {
      const { ids: order } = parse(S.reorder, req.body);
      await habitService.reorder(ctx, uid(req), order);
      res.status(204).end();
    },
    history: async (req: Request, res: Response) => {
      const { id } = parse(ids.id, req.params);
      const q = parse(S.history, req.query);
      res.json({ items: await habitService.history(ctx, uid(req), id, q.from, q.to) });
    },
    logCompletion: async (req: Request, res: Response) => {
      const { id } = parse(ids.id, req.params);
      const body = parse(S.completion, req.body ?? {});
      res.json(await completionService.log(ctx, uid(req), id, body));
    },
    listCompletions: async (req: Request, res: Response) => {
      const q = parse(S.history, req.query);
      const rows = await completionsRepo.listForUser(ctx.db, uid(req), q.from, q.to);
      res.json({ items: rows.slice(0, 5000).map((r) => ({ habitId: r.HabitId, date: r.LocalDate, value: Number(r.Value), status: r.Status, note: r.Note })) });
    },
    deleteCompletion: async (req: Request, res: Response) => {
      const { id, date } = parse(ids.habitDate, req.params);
      res.json(await completionService.remove(ctx, uid(req), id, date));
    },
    listCategories: async (req: Request, res: Response) => {
      res.json({ items: await habitService.listCategories(ctx, uid(req)) });
    },
    createCategory: async (req: Request, res: Response) => {
      res.status(201).json(await habitService.createCategory(ctx, uid(req), parse(S.category, req.body)));
    },
    updateCategory: async (req: Request, res: Response) => {
      const { id } = parse(ids.id, req.params);
      res.json(await habitService.updateCategory(ctx, uid(req), id, parse(S.categoryUpdate, req.body)));
    },
    deleteCategory: async (req: Request, res: Response) => {
      const { id } = parse(ids.id, req.params);
      await habitService.deleteCategory(ctx, uid(req), id);
      res.status(204).end();
    },
  };
}
