import { evaluateDays, evaluateWeeks, isWeekly } from '../domain/habits.js';
import { generateInsights, type InsightHabitInput } from '../domain/insights.js';
import { addDays, maxDate } from '../lib/dates.js';
import { featureUnavailable } from '../lib/errors.js';
import { moodRepo } from '../repositories/wellbeing.js';
import { analyticsService } from './analyticsService.js';
import { type Ctx, loadHabitData, userScope } from './context.js';

const WINDOW_DAYS = 56; // eight weeks

export const insightsService = {
  async list(ctx: Ctx, userId: string) {
    const scope = await userScope(ctx, userId);
    if (!scope.prefs.insightsEnabled) return { enabled: false, insights: [], window: null, coachAvailable: false };
    const from = addDays(scope.today, -(WINDOW_DAYS - 1));
    const data = await loadHabitData(ctx.db, userId, from, scope.today);
    const inputs: InsightHabitInput[] = data.bundles
      .filter((b) => b.row.Status !== 'archived')
      .map((b) => {
        const comps = data.completions.get(b.row.Id)!;
        const start = maxDate(from, b.row.StartDate);
        const weekly = isWeekly(b.def, scope.today);
        return {
          id: b.row.Id,
          name: b.row.Name,
          type: b.row.HabitType,
          targetValue: Number(b.row.TargetValue),
          unit: b.row.Unit,
          days: weekly ? [] : evaluateDays(b.def, comps, start, scope.today, scope.today),
          // Only fully elapsed weeks are used for weekly insights.
          weeks: weekly ? evaluateWeeks(b.def, comps, start, scope.today, scope.today, scope.weekStartsOn).filter((w) => w.status !== 'pending') : [],
        };
      });
    const moods = (await moodRepo.list(ctx.db, userId, from, scope.today)).map((m) => ({ date: m.LocalDate, mood: m.Mood }));
    return {
      enabled: true,
      insights: generateInsights(inputs, moods, scope.today),
      window: { from, to: scope.today, days: WINDOW_DAYS },
      coachAvailable: !!ctx.config.openai && scope.prefs.aiCoachEnabled,
      coachConfigured: !!ctx.config.openai,
    };
  },

  /**
   * Optional conversational coach (Azure OpenAI). Disabled unless the server has Azure
   * OpenAI credentials AND the user has opted in. The model only receives aggregate,
   * computed statistics and the deterministic insights — never journal text, and mood
   * data only if the user separately allowed it. Credentials stay server-side.
   */
  async coach(ctx: Ctx, userId: string, message: string, history: { role: 'user' | 'assistant'; content: string }[]) {
    const scope = await userScope(ctx, userId);
    const ai = ctx.config.openai;
    if (!ai) throw featureUnavailable('The AI coach is not configured on this server.');
    if (!scope.prefs.aiCoachEnabled) throw featureUnavailable('Enable the AI coach in Settings → Privacy to use it.');

    const { insights } = await this.list(ctx, userId);
    const summary = await analyticsService.summary(ctx, userId, {});
    const facts = {
      period: summary.range,
      overallCompletionRate: summary.totals.rate,
      habits: summary.habits
        .filter((h) => h.status !== 'archived')
        .map((h) => ({ name: h.name, type: h.type, rate: h.rate, currentStreak: h.currentStreak, longestStreak: h.longestStreak, unit: h.unit })),
      dayOfWeek: summary.dayOfWeek,
      averageMood: scope.prefs.aiCoachIncludeMood ? summary.totals.averageMood : undefined,
      insights: insights.map((i) => ({ message: i.message, evidence: i.evidence })),
    };
    const system = [
      'You are Momentum Coach, a warm, concise habit coach inside a habit-tracking app.',
      'Use ONLY the JSON facts provided about this user. If the facts do not support a claim, say you do not have enough data.',
      'Never invent numbers. Encourage sustainable progress; never shame the user or encourage compulsive behaviour.',
      'You are not a medical or mental-health professional; suggest professional help for health concerns.',
      'Keep answers under 150 words.',
      `FACTS: ${JSON.stringify(facts)}`,
    ].join('\n');

    const url = `${ai.endpoint}/openai/deployments/${encodeURIComponent(ai.deployment)}/chat/completions?api-version=${encodeURIComponent(ai.apiVersion)}`;
    const res = await fetch(url, {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'api-key': ai.apiKey },
      body: JSON.stringify({
        messages: [{ role: 'system', content: system }, ...history.slice(-8), { role: 'user', content: message }],
        temperature: 0.4,
        max_tokens: 400,
      }),
      signal: AbortSignal.timeout(20_000),
    });
    if (!res.ok) {
      ctx.log.warn('azure openai request failed', { status: res.status });
      throw featureUnavailable('The AI coach could not respond right now. Please try again later.');
    }
    const json = (await res.json()) as { choices?: { message?: { content?: string } }[] };
    const reply = json.choices?.[0]?.message?.content?.trim();
    if (!reply) throw featureUnavailable('The AI coach returned an empty response.');
    return { reply, groundedOn: { insights: insights.length, habits: facts.habits.length } };
  },
};
