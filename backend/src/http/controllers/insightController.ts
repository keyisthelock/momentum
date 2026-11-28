import type { Request, Response } from 'express';
import { analyticsService } from '../../services/analyticsService.js';
import { type Ctx, userScope } from '../../services/context.js';
import { dashboardService } from '../../services/dashboardService.js';
import { gamificationSummary } from '../../services/gamificationService.js';
import { insightsService } from '../../services/insightsService.js';
import { parse, uid } from '../middleware.js';
import { analytics as A, ids, insights as I } from '../schemas.js';

/** Dashboard, analytics, gamification and insights (read models). */
export function insightController(ctx: Ctx) {
  return {
    dashboard: async (req: Request, res: Response) => res.json(await dashboardService.get(ctx, uid(req))),
    summary: async (req: Request, res: Response) => res.json(await analyticsService.summary(ctx, uid(req), parse(A.range, req.query))),
    heatmap: async (req: Request, res: Response) => res.json(await analyticsService.heatmap(ctx, uid(req), parse(A.heatmap, req.query))),
    habitReport: async (req: Request, res: Response) => {
      const { id } = parse(ids.id, req.params);
      res.json(await analyticsService.habitReport(ctx, uid(req), id, parse(A.range, req.query)));
    },
    exportCsv: async (req: Request, res: Response) => {
      const q = parse(A.range, req.query);
      const csv = await analyticsService.exportCsv(ctx, uid(req), q);
      res.setHeader('content-type', 'text/csv; charset=utf-8');
      res.setHeader('content-disposition', `attachment; filename="momentum-history-${new Date().toISOString().slice(0, 10)}.csv"`);
      res.setHeader('cache-control', 'no-store');
      res.send('﻿' + csv); // BOM so Excel opens UTF-8 correctly
    },
    gamification: async (req: Request, res: Response) => res.json(await gamificationSummary(ctx.db, await userScope(ctx, uid(req)))),
    insights: async (req: Request, res: Response) => res.json(await insightsService.list(ctx, uid(req))),
    coach: async (req: Request, res: Response) => {
      const body = parse(I.coach, req.body);
      res.json(await insightsService.coach(ctx, uid(req), body.message, body.history));
    },
  };
}
