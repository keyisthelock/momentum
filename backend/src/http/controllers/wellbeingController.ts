import type { Request, Response } from 'express';
import type { Ctx } from '../../services/context.js';
import { focusService, goalService, journalService, moodService } from '../../services/wellbeingService.js';
import { parse, uid } from '../middleware.js';
import { focus as F, goals as G, ids, journal as J, mood as M, pagination } from '../schemas.js';

export function wellbeingController(ctx: Ctx) {
  return {
    // Journal & reflections
    listJournal: async (req: Request, res: Response) => res.json(await journalService.list(ctx, uid(req), parse(J.list, req.query))),
    todayReflection: async (req: Request, res: Response) => res.json(await journalService.today(ctx, uid(req))),
    getJournal: async (req: Request, res: Response) => res.json(await journalService.get(ctx, uid(req), parse(ids.id, req.params).id)),
    createJournal: async (req: Request, res: Response) => res.status(201).json(await journalService.create(ctx, uid(req), parse(J.create, req.body))),
    updateJournal: async (req: Request, res: Response) =>
      res.json(await journalService.update(ctx, uid(req), parse(ids.id, req.params).id, parse(J.update, req.body))),
    deleteJournal: async (req: Request, res: Response) => {
      await journalService.remove(ctx, uid(req), parse(ids.id, req.params).id);
      res.status(204).end();
    },

    // Mood
    listMood: async (req: Request, res: Response) => {
      const q = parse(M.list, req.query);
      res.json({ items: await moodService.list(ctx, uid(req), q.from, q.to) });
    },
    putMood: async (req: Request, res: Response) => res.json(await moodService.put(ctx, uid(req), parse(ids.date, req.params).date, parse(M.put, req.body))),
    deleteMood: async (req: Request, res: Response) => {
      await moodService.remove(ctx, uid(req), parse(ids.date, req.params).date);
      res.status(204).end();
    },

    // Focus
    listFocus: async (req: Request, res: Response) => {
      const q = parse(pagination, req.query);
      res.json(await focusService.list(ctx, uid(req), q.page, q.pageSize));
    },
    startFocus: async (req: Request, res: Response) => res.status(201).json(await focusService.start(ctx, uid(req), parse(F.start, req.body))),
    finishFocus: async (req: Request, res: Response) =>
      res.json(await focusService.finish(ctx, uid(req), parse(ids.id, req.params).id, parse(F.finish, req.body))),

    // Goals
    listGoals: async (req: Request, res: Response) => res.json({ items: await goalService.list(ctx, uid(req)) }),
    getGoal: async (req: Request, res: Response) => res.json(await goalService.get(ctx, uid(req), parse(ids.id, req.params).id)),
    createGoal: async (req: Request, res: Response) => res.status(201).json(await goalService.create(ctx, uid(req), parse(G.create, req.body))),
    updateGoal: async (req: Request, res: Response) => res.json(await goalService.update(ctx, uid(req), parse(ids.id, req.params).id, parse(G.update, req.body))),
    deleteGoal: async (req: Request, res: Response) => {
      await goalService.remove(ctx, uid(req), parse(ids.id, req.params).id);
      res.status(204).end();
    },
    addMilestone: async (req: Request, res: Response) =>
      res.status(201).json(await goalService.addMilestone(ctx, uid(req), parse(ids.id, req.params).id, parse(G.milestone, req.body).title)),
    updateMilestone: async (req: Request, res: Response) => {
      const p = parse(ids.goalMilestone, req.params);
      res.json(await goalService.updateMilestone(ctx, uid(req), p.id, p.milestoneId, parse(G.milestoneUpdate, req.body)));
    },
    deleteMilestone: async (req: Request, res: Response) => {
      const p = parse(ids.goalMilestone, req.params);
      res.json(await goalService.deleteMilestone(ctx, uid(req), p.id, p.milestoneId));
    },
  };
}
