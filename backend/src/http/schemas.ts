/** Request validation schemas (zod). Unknown keys are stripped; every string is length-bounded. */
import { z } from 'zod';
import { isValidLocalDate, isValidTimeZone } from '../lib/dates.js';

export const localDate = z.string().refine(isValidLocalDate, 'Use a valid date in YYYY-MM-DD format');
export const timeZone = z.string().max(64).refine(isValidTimeZone, 'Unknown time zone');
const hhmm = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, 'Use 24-hour HH:MM');
const color = z.string().regex(/^#[0-9a-fA-F]{6}$/, 'Use a hex colour like #10b981');
const icon = z.string().regex(/^[a-z0-9-]{1,40}$/, 'Invalid icon');
const text = (max: number) => z.string().trim().max(max);
const optText = (max: number) => text(max).nullish().transform((v) => (v === '' ? null : v));

export const ids = {
  id: z.object({ id: z.string().uuid('Invalid id') }),
  habitDate: z.object({ id: z.string().uuid(), date: localDate }),
  goalMilestone: z.object({ id: z.string().uuid(), milestoneId: z.string().uuid() }),
  date: z.object({ date: localDate }),
};

export const pagination = z.object({
  page: z.coerce.number().int().min(1).max(10_000).default(1),
  pageSize: z.coerce.number().int().min(1).max(100).default(20),
});

export const auth = {
  register: z.object({
    email: z.string().trim().toLowerCase().email().max(254),
    password: z.string().min(10, 'Use at least 10 characters').max(200),
    displayName: text(80).min(1, 'Tell us what to call you'),
    timeZone: timeZone.optional(),
  }),
  login: z.object({ email: z.string().trim().toLowerCase().email().max(254), password: z.string().min(1).max(200) }),
  changePassword: z.object({ currentPassword: z.string().max(200).optional(), newPassword: z.string().min(10, 'Use at least 10 characters').max(200) }),
};

const schedule = z.object({
  frequency: z.enum(['daily', 'custom', 'weekly']),
  days: z.array(z.number().int().min(0).max(6)).max(7).optional(),
  timesPerWeek: z.number().int().min(1).max(7).nullish(),
});

const habitBase = {
  name: text(80).min(1, 'Give your habit a name'),
  description: optText(300),
  notes: optText(2000),
  icon,
  color,
  categoryId: z.string().uuid().nullish(),
  targetValue: z.number().positive().max(100000).optional(),
  unit: optText(30),
  schedule,
  reminders: z.array(z.object({ time: hhmm, enabled: z.boolean().default(true) })).max(5).optional(),
};

export const habits = {
  create: z.object({
    ...habitBase,
    type: z.enum(['boolean', 'numeric', 'duration', 'negative', 'weekly_target']),
    startDate: localDate.optional(),
  }),
  update: z.object({ ...habitBase, type: z.enum(['boolean', 'numeric', 'duration', 'negative', 'weekly_target']).optional() }).partial(),
  listQuery: z.object({ status: z.enum(['active', 'paused', 'archived']).optional() }),
  reorder: z.object({ ids: z.array(z.string().uuid()).max(500) }),
  history: z.object({ from: localDate.default('1900-01-01'), to: localDate.default('9999-12-31') }),
  completion: z.object({
    date: localDate.optional(),
    mode: z.enum(['set', 'increment']).optional(),
    value: z.number().min(-100000).max(100000).optional(),
    status: z.enum(['done', 'skipped']).optional(),
    note: optText(500),
  }),
  category: z.object({ name: text(50).min(1), color, icon }),
  categoryUpdate: z.object({ name: text(50).min(1), color, icon, sortOrder: z.number().int().min(0).max(1000) }).partial(),
};

export const analytics = {
  range: z.object({ from: localDate.optional(), to: localDate.optional(), habitId: z.string().uuid().optional(), categoryId: z.string().uuid().optional() }),
  heatmap: z.object({ year: z.coerce.number().int().min(2000).max(2100).optional(), habitId: z.string().uuid().optional() }),
};

export const profile = {
  update: z.object({ displayName: text(80).min(1).optional(), timeZone: timeZone.optional() }),
  preferences: z
    .object({
      theme: z.enum(['system', 'light', 'dark']),
      weekStartsOn: z.union([z.literal(0), z.literal(1)]),
      reducedMotion: z.boolean(),
      celebrationsEnabled: z.boolean(),
      showStreaks: z.boolean(),
      reminderNotifications: z.boolean(),
      insightsEnabled: z.boolean(),
      aiCoachEnabled: z.boolean(),
      aiCoachIncludeMood: z.boolean(),
      telemetryEnabled: z.boolean(),
      hideJournalPreviews: z.boolean(),
      pomodoroFocusMinutes: z.number().int().min(5).max(120),
      pomodoroBreakMinutes: z.number().int().min(1).max(60),
    })
    .partial(),
  avatar: z.object({ dataUrl: z.string().max(1_500_000) }),
  deleteAccount: z.object({ password: z.string().max(200).optional(), email: z.string().max(254).optional() }),
};

export const goals = {
  create: z.object({
    title: text(120).min(1),
    description: optText(1000),
    targetDate: localDate.nullish(),
    habitId: z.string().uuid().nullish(),
    milestones: z.array(text(120).min(1)).max(20).optional(),
  }),
  update: z.object({
    title: text(120).min(1).optional(),
    description: optText(1000),
    targetDate: localDate.nullish(),
    habitId: z.string().uuid().nullish(),
    status: z.enum(['active', 'completed', 'archived']).optional(),
  }),
  milestone: z.object({ title: text(120).min(1) }),
  milestoneUpdate: z.object({ title: text(120).min(1).optional(), done: z.boolean().optional() }),
};

export const journal = {
  list: pagination.extend({ kind: z.enum(['journal', 'reflection']).optional(), q: text(100).optional() }),
  create: z.object({ date: localDate.optional(), kind: z.enum(['journal', 'reflection']).default('journal'), title: optText(120), body: text(20000).min(1, 'Write something first') }),
  update: z.object({ title: optText(120), body: text(20000).min(1).optional() }),
};

export const mood = {
  put: z.object({ mood: z.number().int().min(1).max(5), energy: z.number().int().min(1).max(5).nullish(), note: optText(500) }),
  list: z.object({ from: localDate.optional(), to: localDate.optional() }),
};

export const focus = {
  start: z.object({ habitId: z.string().uuid().nullish(), mode: z.enum(['pomodoro', 'custom']), plannedMinutes: z.number().int().min(1).max(240) }),
  finish: z.object({ status: z.enum(['completed', 'cancelled']), actualSeconds: z.number().int().min(0).max(86400) }),
};

export const notifications = {
  list: pagination.extend({ unread: z.enum(['true', 'false']).optional() }),
};

export const insights = {
  coach: z.object({
    message: text(1000).min(1),
    history: z.array(z.object({ role: z.enum(['user', 'assistant']), content: text(2000) })).max(16).default([]),
  }),
};
