/** OpenAPI 3.1 description of the Momentum REST API, served at /api/openapi.json and /api/docs. */
import type { Ctx } from '../services/context.js';

type Method = 'get' | 'post' | 'put' | 'patch' | 'delete';
interface Op {
  tag: string;
  summary: string;
  auth?: boolean;
  body?: string; // component schema name
  query?: Record<string, string>;
  params?: string[];
  ok?: number;
  okSchema?: string;
}

const routes: [Method, string, Op][] = [
  ['get', '/health', { tag: 'System', summary: 'Health check (includes a database round-trip)', auth: false }],
  ['get', '/auth/csrf', { tag: 'Authentication', summary: 'Get the CSRF token to send as X-CSRF-Token on state-changing requests', auth: false }],
  ['get', '/auth/providers', { tag: 'Authentication', summary: 'Which sign-in methods are enabled', auth: false }],
  ['post', '/auth/register', { tag: 'Authentication', summary: 'Create an account and start a session', auth: false, body: 'RegisterRequest', ok: 201, okSchema: 'UserEnvelope' }],
  ['post', '/auth/login', { tag: 'Authentication', summary: 'Sign in with email and password', auth: false, body: 'LoginRequest', okSchema: 'UserEnvelope' }],
  ['post', '/auth/demo', { tag: 'Authentication', summary: 'Sign in to the seeded demo account (demo mode only)', auth: false }],
  ['post', '/auth/logout', { tag: 'Authentication', summary: 'End the current session', auth: false, ok: 204 }],
  ['get', '/auth/session', { tag: 'Authentication', summary: 'Current session ({ user: null } when signed out)', auth: false }],
  ['get', '/auth/me', { tag: 'Authentication', summary: 'Current user and preferences' }],
  ['post', '/auth/password', { tag: 'Authentication', summary: 'Change password (signs out other devices)', body: 'ChangePasswordRequest', ok: 204 }],
  ['get', '/auth/microsoft/start', { tag: 'Authentication', summary: 'Begin Microsoft Entra ID sign-in (redirect)', auth: false, query: { mode: 'login | link' }, ok: 302 }],
  ['get', '/auth/microsoft/callback', { tag: 'Authentication', summary: 'Entra ID redirect URI', auth: false, ok: 302 }],
  ['get', '/dashboard', { tag: 'Dashboard', summary: 'Everything the dashboard needs in one request' }],
  ['get', '/habits', { tag: 'Habits', summary: 'List habits (non-archived by default)', query: { status: 'active | paused | archived' } }],
  ['post', '/habits', { tag: 'Habits', summary: 'Create a habit', body: 'HabitInput', ok: 201, okSchema: 'Habit' }],
  ['post', '/habits/reorder', { tag: 'Habits', summary: 'Persist habit order', body: 'ReorderRequest', ok: 204 }],
  ['get', '/habits/{id}', { tag: 'Habits', summary: 'Get a habit with today’s state and streak', params: ['id'], okSchema: 'Habit' }],
  ['patch', '/habits/{id}', { tag: 'Habits', summary: 'Update a habit (schedule changes create a new schedule version)', params: ['id'], body: 'HabitInput', okSchema: 'Habit' }],
  ['delete', '/habits/{id}', { tag: 'Habits', summary: 'Delete a habit and its history', params: ['id'], ok: 204 }],
  ['post', '/habits/{id}/pause', { tag: 'Habits', summary: 'Pause (streak is preserved)', params: ['id'], okSchema: 'Habit' }],
  ['post', '/habits/{id}/resume', { tag: 'Habits', summary: 'Resume a paused habit', params: ['id'], okSchema: 'Habit' }],
  ['post', '/habits/{id}/archive', { tag: 'Habits', summary: 'Archive', params: ['id'], okSchema: 'Habit' }],
  ['post', '/habits/{id}/unarchive', { tag: 'Habits', summary: 'Restore from the archive', params: ['id'], okSchema: 'Habit' }],
  ['get', '/habits/{id}/history', { tag: 'Habit completion', summary: 'Completion records for a habit', params: ['id'], query: { from: 'YYYY-MM-DD', to: 'YYYY-MM-DD' } }],
  ['post', '/habits/{id}/completions', { tag: 'Habit completion', summary: 'Log, update or skip a day (idempotent per habit per day)', params: ['id'], body: 'CompletionInput', okSchema: 'CompletionResult' }],
  ['delete', '/habits/{id}/completions/{date}', { tag: 'Habit completion', summary: 'Undo a day (reverses its XP)', params: ['id', 'date'], okSchema: 'CompletionResult' }],
  ['get', '/completions', { tag: 'Habit completion', summary: 'All of your completion records in a date range', query: { from: 'YYYY-MM-DD', to: 'YYYY-MM-DD' } }],
  ['get', '/habits/{id}/report', { tag: 'Analytics', summary: 'Habit-specific performance report', params: ['id'], query: { from: 'YYYY-MM-DD', to: 'YYYY-MM-DD' } }],
  ['get', '/categories', { tag: 'Habits', summary: 'List categories' }],
  ['post', '/categories', { tag: 'Habits', summary: 'Create a category', body: 'CategoryInput', ok: 201 }],
  ['patch', '/categories/{id}', { tag: 'Habits', summary: 'Update a category', params: ['id'], body: 'CategoryInput' }],
  ['delete', '/categories/{id}', { tag: 'Habits', summary: 'Delete a category (habits become uncategorised)', params: ['id'], ok: 204 }],
  ['get', '/analytics/summary', { tag: 'Analytics', summary: 'Rates, trends, categories, most consistent and needs-attention habits', query: { from: 'YYYY-MM-DD', to: 'YYYY-MM-DD', habitId: 'uuid', categoryId: 'uuid' } }],
  ['get', '/analytics/heatmap', { tag: 'Analytics', summary: 'Annual heatmap (last 365 days, or a calendar year)', query: { year: 'number', habitId: 'uuid' } }],
  ['get', '/analytics/export.csv', { tag: 'Analytics', summary: 'Download completion history as CSV', query: { from: 'YYYY-MM-DD', to: 'YYYY-MM-DD' } }],
  ['get', '/gamification', { tag: 'Achievements', summary: 'XP, level, achievements, challenges and personal records' }],
  ['get', '/insights', { tag: 'Insights', summary: 'Deterministic, evidence-backed insights' }],
  ['post', '/insights/coach', { tag: 'Insights', summary: 'Optional Azure OpenAI coach (requires server config + user opt-in)', body: 'CoachRequest' }],
  ['get', '/journal', { tag: 'Journal', summary: 'List entries (paginated, searchable)', query: { page: 'number', pageSize: 'number', kind: 'journal | reflection', q: 'string' } }],
  ['get', '/journal/today', { tag: 'Journal', summary: 'Today’s reflection prompt and entry' }],
  ['post', '/journal', { tag: 'Journal', summary: 'Create an entry or daily reflection', body: 'JournalInput', ok: 201 }],
  ['get', '/journal/{id}', { tag: 'Journal', summary: 'Get an entry', params: ['id'] }],
  ['patch', '/journal/{id}', { tag: 'Journal', summary: 'Update an entry', params: ['id'], body: 'JournalInput' }],
  ['delete', '/journal/{id}', { tag: 'Journal', summary: 'Delete an entry', params: ['id'], ok: 204 }],
  ['get', '/mood', { tag: 'Journal', summary: 'Mood check-ins in a range', query: { from: 'YYYY-MM-DD', to: 'YYYY-MM-DD' } }],
  ['put', '/mood/{date}', { tag: 'Journal', summary: 'Record the mood check-in for a day (upsert)', params: ['date'], body: 'MoodInput' }],
  ['delete', '/mood/{date}', { tag: 'Journal', summary: 'Delete a mood check-in', params: ['date'], ok: 204 }],
  ['get', '/focus-sessions', { tag: 'Focus sessions', summary: 'List focus sessions (paginated)', query: { page: 'number', pageSize: 'number' } }],
  ['post', '/focus-sessions', { tag: 'Focus sessions', summary: 'Start a focus session', body: 'FocusStart', ok: 201 }],
  ['post', '/focus-sessions/{id}/finish', { tag: 'Focus sessions', summary: 'Complete or cancel a running session', params: ['id'], body: 'FocusFinish' }],
  ['get', '/goals', { tag: 'Goals', summary: 'List goals with milestones' }],
  ['post', '/goals', { tag: 'Goals', summary: 'Create a goal', body: 'GoalInput', ok: 201 }],
  ['get', '/goals/{id}', { tag: 'Goals', summary: 'Get a goal', params: ['id'] }],
  ['patch', '/goals/{id}', { tag: 'Goals', summary: 'Update a goal (status: active | completed | archived)', params: ['id'], body: 'GoalInput' }],
  ['delete', '/goals/{id}', { tag: 'Goals', summary: 'Delete a goal', params: ['id'], ok: 204 }],
  ['post', '/goals/{id}/milestones', { tag: 'Goals', summary: 'Add a milestone', params: ['id'], ok: 201 }],
  ['patch', '/goals/{id}/milestones/{milestoneId}', { tag: 'Goals', summary: 'Rename or tick a milestone', params: ['id', 'milestoneId'] }],
  ['delete', '/goals/{id}/milestones/{milestoneId}', { tag: 'Goals', summary: 'Delete a milestone', params: ['id', 'milestoneId'] }],
  ['patch', '/users/me', { tag: 'User profile', summary: 'Update display name or time zone' }],
  ['get', '/users/me/preferences', { tag: 'User profile', summary: 'Get preferences' }],
  ['patch', '/users/me/preferences', { tag: 'User profile', summary: 'Update preferences (theme, privacy, celebrations, …)' }],
  ['put', '/users/me/avatar', { tag: 'User profile', summary: 'Upload a profile picture (PNG/JPEG/WebP data URL, ≤ 1 MB)' }],
  ['get', '/users/me/avatar', { tag: 'User profile', summary: 'Download your profile picture' }],
  ['delete', '/users/me/avatar', { tag: 'User profile', summary: 'Remove your profile picture', ok: 204 }],
  ['get', '/users/me/export', { tag: 'User profile', summary: 'Export all of your data as JSON' }],
  ['post', '/users/me/delete', { tag: 'User profile', summary: 'Permanently delete your account and data', ok: 204 }],
  ['get', '/notifications', { tag: 'Notifications', summary: 'List notifications (paginated)', query: { page: 'number', pageSize: 'number', unread: 'true | false' } }],
  ['post', '/notifications/read-all', { tag: 'Notifications', summary: 'Mark all as read' }],
  ['post', '/notifications/{id}/read', { tag: 'Notifications', summary: 'Mark one as read', params: ['id'], ok: 204 }],
  ['delete', '/notifications/{id}', { tag: 'Notifications', summary: 'Delete a notification', params: ['id'], ok: 204 }],
  ['post', '/internal/jobs/reminders', { tag: 'System', summary: 'Process due reminders (called by Azure Functions; X-Jobs-Key header)', auth: false }],
];

const obj = (properties: Record<string, unknown>, required: string[] = []) => ({ type: 'object', properties, ...(required.length ? { required } : {}) });
const date = { type: 'string', format: 'date', example: '2026-11-28' };

const schemas = {
  Error: obj({ error: obj({ code: { type: 'string' }, message: { type: 'string' }, details: {}, requestId: { type: 'string' } }, ['code', 'message']) }),
  RegisterRequest: obj({ email: { type: 'string', format: 'email' }, password: { type: 'string', minLength: 10 }, displayName: { type: 'string' }, timeZone: { type: 'string', example: 'Asia/Kolkata' } }, ['email', 'password', 'displayName']),
  LoginRequest: obj({ email: { type: 'string', format: 'email' }, password: { type: 'string' } }, ['email', 'password']),
  ChangePasswordRequest: obj({ currentPassword: { type: 'string' }, newPassword: { type: 'string', minLength: 10 } }, ['newPassword']),
  UserEnvelope: obj({ user: obj({ id: { type: 'string' }, email: { type: 'string' }, displayName: { type: 'string' }, timeZone: { type: 'string' }, totalXp: { type: 'integer' }, isDemo: { type: 'boolean' } }) }),
  Schedule: obj({ frequency: { enum: ['daily', 'custom', 'weekly'] }, days: { type: 'array', items: { type: 'integer', minimum: 0, maximum: 6 }, description: '0 = Sunday' }, timesPerWeek: { type: 'integer', minimum: 1, maximum: 7 } }, ['frequency']),
  HabitInput: obj(
    {
      name: { type: 'string' },
      description: { type: 'string' },
      notes: { type: 'string' },
      icon: { type: 'string', example: 'book-open' },
      color: { type: 'string', example: '#10b981' },
      categoryId: { type: 'string', format: 'uuid' },
      type: { enum: ['boolean', 'numeric', 'duration', 'negative', 'weekly_target'] },
      targetValue: { type: 'number', description: 'Required for numeric/duration (minutes)' },
      unit: { type: 'string', example: 'glasses' },
      startDate: date,
      schedule: { $ref: '#/components/schemas/Schedule' },
      reminders: { type: 'array', items: obj({ time: { type: 'string', example: '21:30' }, enabled: { type: 'boolean' } }) },
    },
    ['name', 'icon', 'color', 'type', 'schedule'],
  ),
  Habit: obj({
    id: { type: 'string' },
    name: { type: 'string' },
    type: { type: 'string' },
    status: { enum: ['active', 'paused', 'archived'] },
    schedule: { $ref: '#/components/schemas/Schedule' },
    today: obj({ scheduledToday: { type: 'boolean' }, value: { type: 'number' }, target: { type: 'number' }, done: { type: 'boolean' }, skipped: { type: 'boolean' } }),
    streak: obj({ current: { type: 'integer' }, longest: { type: 'integer' }, unit: { enum: ['day', 'week'] } }),
  }),
  CompletionInput: obj({ date, mode: { enum: ['set', 'increment'] }, value: { type: 'number' }, status: { enum: ['done', 'skipped'] }, note: { type: 'string' } }),
  CompletionResult: obj({
    habit: { $ref: '#/components/schemas/Habit' },
    rewards: obj({ xpGained: { type: 'integer' }, totalXp: { type: 'integer' }, level: { type: 'integer' }, leveledUp: { type: 'boolean' }, newAchievements: { type: 'array', items: { type: 'object' } }, milestone: { type: 'object', nullable: true } }),
    celebrate: { type: 'boolean' },
  }),
  ReorderRequest: obj({ ids: { type: 'array', items: { type: 'string', format: 'uuid' } } }, ['ids']),
  CategoryInput: obj({ name: { type: 'string' }, color: { type: 'string' }, icon: { type: 'string' } }),
  CoachRequest: obj({ message: { type: 'string' }, history: { type: 'array', items: obj({ role: { enum: ['user', 'assistant'] }, content: { type: 'string' } }) } }, ['message']),
  JournalInput: obj({ date, kind: { enum: ['journal', 'reflection'] }, title: { type: 'string' }, body: { type: 'string' } }, ['body']),
  MoodInput: obj({ mood: { type: 'integer', minimum: 1, maximum: 5 }, energy: { type: 'integer', minimum: 1, maximum: 5 }, note: { type: 'string' } }, ['mood']),
  FocusStart: obj({ habitId: { type: 'string', format: 'uuid' }, mode: { enum: ['pomodoro', 'custom'] }, plannedMinutes: { type: 'integer' } }, ['mode', 'plannedMinutes']),
  FocusFinish: obj({ status: { enum: ['completed', 'cancelled'] }, actualSeconds: { type: 'integer' } }, ['status', 'actualSeconds']),
  GoalInput: obj({ title: { type: 'string' }, description: { type: 'string' }, targetDate: date, habitId: { type: 'string' }, status: { enum: ['active', 'completed', 'archived'] }, milestones: { type: 'array', items: { type: 'string' } } }),
};

export function buildOpenApi(ctx: Ctx) {
  const paths: Record<string, Record<string, unknown>> = {};
  for (const [method, p, op] of routes) {
    const parameters = [
      ...(op.params ?? []).map((name) => ({ name, in: 'path', required: true, schema: { type: 'string', ...(name === 'date' ? { format: 'date' } : { format: 'uuid' }) } })),
      ...Object.entries(op.query ?? {}).map(([name, description]) => ({ name, in: 'query', required: false, description, schema: { type: 'string' } })),
      ...(method !== 'get' && op.auth !== false ? [{ name: 'X-CSRF-Token', in: 'header', required: true, schema: { type: 'string' }, description: 'From GET /auth/csrf' }] : []),
    ];
    const ok = op.ok ?? 200;
    const responses: Record<string, unknown> = {
      [ok]: { description: ok === 204 ? 'No content' : ok === 302 ? 'Redirect' : 'Success', ...(op.okSchema ? { content: { 'application/json': { schema: { $ref: `#/components/schemas/${op.okSchema}` } } } } : {}) },
      '4XX': { description: 'Client error', content: { 'application/json': { schema: { $ref: '#/components/schemas/Error' } } } },
    };
    if (op.auth !== false) responses['401'] = { description: 'Not signed in', content: { 'application/json': { schema: { $ref: '#/components/schemas/Error' } } } };
    paths[p] = paths[p] ?? {};
    paths[p][method] = {
      tags: [op.tag],
      summary: op.summary,
      ...(op.auth === false ? { security: [] } : {}),
      ...(parameters.length ? { parameters } : {}),
      ...(op.body ? { requestBody: { required: true, content: { 'application/json': { schema: { $ref: `#/components/schemas/${op.body}` } } } } } : {}),
      responses,
    };
  }
  return {
    openapi: '3.1.0',
    info: {
      title: 'Momentum API',
      version: '1.0.0',
      description:
        'REST API for the Momentum habit tracker. Authentication uses an HTTP-only session cookie; state-changing requests must include the X-CSRF-Token header (GET /api/auth/csrf). Errors use a consistent envelope: { error: { code, message, details?, requestId } }. List endpoints that can grow paginate with page/pageSize and return { items, page, pageSize, total }.',
    },
    servers: [{ url: '/api', description: ctx.config.appMode === 'azure' ? 'Azure App Service' : 'Local' }],
    components: {
      securitySchemes: { session: { type: 'apiKey', in: 'cookie', name: ctx.config.session.cookieName } },
      schemas,
    },
    security: [{ session: [] }],
    tags: ['Authentication', 'Dashboard', 'Habits', 'Habit completion', 'Analytics', 'Achievements', 'Insights', 'Journal', 'Focus sessions', 'Goals', 'User profile', 'Notifications', 'System'].map((name) => ({ name })),
    paths,
  };
}
