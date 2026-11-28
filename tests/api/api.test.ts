/**
 * API integration tests: a real HTTP server on a random port, real cookies, real CSRF,
 * an in-memory database. Uses only Node's built-in test runner and fetch.
 */
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import type { AddressInfo } from 'node:net';
import { createApp } from '../../backend/src/http/app.js';
import { seedDemo } from '../../backend/src/scripts/seedDemo.js';
import { testContext } from '../helpers/context.js';

let base = '';
let server: { close: () => void } & { address(): AddressInfo | string | null };
let ctx: Awaited<ReturnType<typeof testContext>>;

class Client {
  private cookies = new Map<string, string>();
  csrf = '';
  async req(method: string, path: string, body?: unknown, extraHeaders: Record<string, string> = {}) {
    const headers: Record<string, string> = { ...extraHeaders };
    if (body !== undefined) headers['content-type'] = 'application/json';
    if (this.cookies.size) headers.cookie = [...this.cookies].map(([k, v]) => `${k}=${v}`).join('; ');
    if (method !== 'GET' && this.csrf && !('x-csrf-token' in extraHeaders)) headers['x-csrf-token'] = this.csrf;
    const res = await fetch(base + path, { method, headers, body: body === undefined ? undefined : JSON.stringify(body), redirect: 'manual' });
    for (const c of res.headers.getSetCookie()) {
      const [pair] = c.split(';');
      const [k, ...v] = pair!.split('=');
      const value = v.join('=');
      if (/expires=Thu, 01 Jan 1970/i.test(c) || value === '') this.cookies.delete(k!);
      else this.cookies.set(k!, value);
    }
    const text = await res.text();
    let json: any = null;
    try {
      json = text ? JSON.parse(text) : null;
    } catch {
      json = text;
    }
    return { status: res.status, body: json, headers: res.headers };
  }
  async init() {
    this.csrf = (await this.req('GET', '/api/auth/csrf')).body.csrfToken;
    return this;
  }
}

before(async () => {
  ctx = await testContext();
  await seedDemo(ctx);
  const app = createApp(ctx);
  server = await new Promise((resolve) => {
    const s = app.listen(0, () => resolve(s as never));
  });
  base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
});
after(() => server.close());

test('health and OpenAPI document', async () => {
  const c = new Client();
  assert.equal((await c.req('GET', '/api/health')).body.status, 'ok');
  const spec = (await c.req('GET', '/api/openapi.json')).body;
  assert.equal(spec.openapi, '3.1.0');
  assert.ok(Object.keys(spec.paths).length > 40);
});

test('unauthenticated requests are rejected with a consistent error envelope', async () => {
  const c = await new Client().init();
  const r = await c.req('GET', '/api/habits');
  assert.equal(r.status, 401);
  assert.equal(r.body.error.code, 'unauthorized');
  assert.ok(r.body.error.requestId);
  assert.equal((await c.req('GET', '/api/nope')).status, 401);
});

test('CSRF: state-changing requests without the token are refused', async () => {
  const c = await new Client().init();
  const r = await c.req('POST', '/api/auth/login', { email: 'a@b.co', password: 'x' }, { 'x-csrf-token': 'wrong' });
  assert.equal(r.status, 403);
  assert.equal(r.body.error.code, 'csrf_failed');
});

test('register → session cookie → me → logout', async () => {
  const c = await new Client().init();
  const bad = await c.req('POST', '/api/auth/register', { email: 'not-an-email', password: 'short', displayName: '' });
  assert.equal(bad.status, 422);
  assert.ok(bad.body.error.details.length >= 2);
  const r = await c.req('POST', '/api/auth/register', { email: 'carol@example.com', password: 'a very good password', displayName: 'Carol', timeZone: 'Europe/London' });
  assert.equal(r.status, 201);
  assert.equal(r.body.user.email, 'carol@example.com');
  assert.ok(!('passwordHash' in r.body.user));
  const me = await c.req('GET', '/api/auth/me');
  assert.equal(me.status, 200);
  assert.equal(me.body.user.timeZone, 'Europe/London');
  assert.equal((await c.req('POST', '/api/auth/logout')).status, 204);
  assert.equal((await c.req('GET', '/api/auth/me')).status, 401);
});

test('full habit lifecycle over HTTP', async () => {
  const c = await new Client().init();
  await c.req('POST', '/api/auth/register', { email: 'dave@example.com', password: 'a very good password', displayName: 'Dave', timeZone: 'UTC' });
  const created = await c.req('POST', '/api/habits', {
    name: 'Drink water', icon: 'glass-water', color: '#0ea5e9', type: 'numeric', targetValue: 8, unit: 'glasses',
    schedule: { frequency: 'daily' }, reminders: [{ time: '10:00', enabled: true }],
  });
  assert.equal(created.status, 201, JSON.stringify(created.body));
  const id = created.body.id;
  assert.equal(created.body.today.target, 8);
  const log = await c.req('POST', `/api/habits/${id}/completions`, { mode: 'increment', value: 8 });
  assert.equal(log.status, 200);
  assert.equal(log.body.habit.today.done, true);
  assert.ok(log.body.rewards.newAchievements.some((a: { id: string }) => a.id === 'first_step'));
  const dash = await c.req('GET', '/api/dashboard');
  assert.equal(dash.body.stats.completedToday, 1);
  const patch = await c.req('PATCH', `/api/habits/${id}`, { name: 'Hydrate', schedule: { frequency: 'custom', days: [1, 3, 5] } });
  assert.equal(patch.body.name, 'Hydrate');
  assert.deepEqual(patch.body.schedule.days, [1, 3, 5]);
  assert.equal((await c.req('POST', `/api/habits/${id}/pause`)).body.status, 'paused');
  assert.equal((await c.req('POST', `/api/habits/${id}/resume`)).body.status, 'active');
  assert.equal((await c.req('POST', `/api/habits/${id}/archive`)).body.status, 'archived');
  assert.equal((await c.req('POST', `/api/habits/${id}/completions`, {})).status, 409);
  const csv = await c.req('GET', '/api/analytics/export.csv');
  assert.match(csv.headers.get('content-type')!, /text\/csv/);
  assert.match(String(csv.body), /Hydrate/);
  assert.equal((await c.req('DELETE', `/api/habits/${id}`)).status, 204);
  assert.equal((await c.req('GET', `/api/habits/${id}`)).status, 404);
});

test('user isolation over HTTP: another user’s ids return 404', async () => {
  const owner = await new Client().init();
  await owner.req('POST', '/api/auth/register', { email: 'erin@example.com', password: 'a very good password', displayName: 'Erin' });
  const h = (await owner.req('POST', '/api/habits', { name: 'Private', icon: 'lock', color: '#111111', type: 'boolean', schedule: { frequency: 'daily' } })).body;
  const j = (await owner.req('POST', '/api/journal', { body: 'my private journal' })).body.entry;

  const intruder = await new Client().init();
  await intruder.req('POST', '/api/auth/register', { email: 'mallory@example.com', password: 'a very good password', displayName: 'Mallory' });
  for (const [m, p, b] of [
    ['GET', `/api/habits/${h.id}`],
    ['PATCH', `/api/habits/${h.id}`, { name: 'x' }],
    ['DELETE', `/api/habits/${h.id}`],
    ['POST', `/api/habits/${h.id}/completions`, {}],
    ['GET', `/api/habits/${h.id}/history`],
    ['GET', `/api/habits/${h.id}/report`],
    ['GET', `/api/journal/${j.id}`],
    ['DELETE', `/api/journal/${j.id}`],
  ] as [string, string, unknown?][]) {
    const r = await intruder.req(m, p, b);
    assert.equal(r.status, 404, `${m} ${p} → ${r.status}`);
  }
  assert.equal((await owner.req('GET', `/api/habits/${h.id}`)).status, 200);
});

test('demo login and read models', async () => {
  const c = await new Client().init();
  const r = await c.req('POST', '/api/auth/demo');
  assert.equal(r.status, 200);
  assert.equal(r.body.user.isDemo, true);
  for (const p of ['/api/dashboard', '/api/analytics/summary?from=2026-09-01', '/api/analytics/heatmap', '/api/gamification', '/api/insights', '/api/journal?page=1&pageSize=5', '/api/goals', '/api/notifications', '/api/focus-sessions', '/api/mood']) {
    const res = await c.req('GET', p);
    assert.equal(res.status, 200, `${p}: ${JSON.stringify(res.body)}`);
  }
  const journal = await c.req('GET', '/api/journal?page=1&pageSize=5');
  assert.equal(journal.body.items.length, 5);
  assert.ok(journal.body.total > 5);
  assert.equal((await c.req('POST', '/api/users/me/delete', { password: 'momentum-demo' })).status, 403);
});

test('jobs endpoint requires the jobs key', async () => {
  const c = new Client();
  assert.equal((await c.req('POST', '/api/internal/jobs/reminders')).status, 403);
});
