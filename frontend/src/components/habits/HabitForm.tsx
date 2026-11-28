import { Ban, CalendarRange, Check, Clock, Hash, Plus, Trash2 } from 'lucide-react';
import { type FormEvent, type ReactNode, useEffect, useState } from 'react';
import { ApiError, patch, post } from '../../lib/api';
import { clsx, DAY_SHORT } from '../../lib/format';
import { HABIT_COLORS, HABIT_ICONS, Icon } from '../../lib/icons';
import { invalidate, useQuery } from '../../lib/query';
import { useToast } from '../../lib/toast';
import type { Category, Habit, HabitType } from '../../lib/types';
import { Button, Field, Input, Modal, Select, Textarea } from '../ui';
import { DATA_KEYS } from './useHabitActions';

const TYPES: { type: HabitType; label: string; example: string; icon: ReactNode }[] = [
  { type: 'boolean', label: 'Yes / no', example: 'Read today', icon: <Check size={18} /> },
  { type: 'numeric', label: 'Count', example: 'Drink 8 glasses of water', icon: <Hash size={18} /> },
  { type: 'duration', label: 'Time', example: 'Study for 2 hours', icon: <Clock size={18} /> },
  { type: 'negative', label: 'Avoid', example: 'No social media', icon: <Ban size={18} /> },
  { type: 'weekly_target', label: 'Weekly target', example: 'Exercise 4× a week', icon: <CalendarRange size={18} /> },
];

interface FormState {
  name: string;
  type: HabitType;
  icon: string;
  color: string;
  categoryId: string;
  targetValue: string;
  unit: string;
  frequency: 'daily' | 'custom' | 'weekly';
  days: number[];
  timesPerWeek: number;
  reminders: { time: string; enabled: boolean }[];
  description: string;
  notes: string;
}

function initial(h?: Habit | null): FormState {
  return {
    name: h?.name ?? '',
    type: h?.type ?? 'boolean',
    icon: h?.icon ?? 'sparkles',
    color: h?.color ?? HABIT_COLORS[0]!,
    categoryId: h?.categoryId ?? '',
    targetValue: h ? String(h.targetValue) : '',
    unit: h?.unit ?? '',
    frequency: h?.schedule.frequency ?? 'daily',
    days: h?.schedule.days.length ? h.schedule.days : [1, 2, 3, 4, 5],
    timesPerWeek: h?.schedule.timesPerWeek ?? 3,
    reminders: h?.reminders.map((r) => ({ time: r.time, enabled: r.enabled })) ?? [],
    description: h?.description ?? '',
    notes: h?.notes ?? '',
  };
}

export function HabitForm({ open, onClose, habit, onSaved }: { open: boolean; onClose: () => void; habit?: Habit | null; onSaved?: (h: Habit) => void }) {
  const [f, setF] = useState<FormState>(() => initial(habit));
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [saving, setSaving] = useState(false);
  const { data: cats } = useQuery<{ items: Category[] }>(open ? '/categories' : null);
  const toast = useToast();
  const editing = !!habit;

  useEffect(() => {
    if (open) {
      setF(initial(habit));
      setErrors({});
    }
  }, [open, habit]);

  const set = <K extends keyof FormState>(k: K, v: FormState[K]) => setF((s) => ({ ...s, [k]: v }));
  const measurable = f.type === 'numeric' || f.type === 'duration';
  const weekly = f.type === 'weekly_target';

  async function submit(e: FormEvent) {
    e.preventDefault();
    const errs: Record<string, string> = {};
    if (!f.name.trim()) errs.name = 'Give your habit a name';
    if (measurable && !(Number(f.targetValue) > 0)) errs.targetValue = 'Enter a target above zero';
    if (!weekly && f.frequency === 'custom' && f.days.length === 0) errs.days = 'Pick at least one day';
    setErrors(errs);
    if (Object.keys(errs).length) return;
    setSaving(true);
    const body = {
      name: f.name.trim(),
      icon: f.icon,
      color: f.color,
      categoryId: f.categoryId || null,
      ...(editing ? {} : { type: f.type }),
      targetValue: measurable ? Number(f.targetValue) : undefined,
      unit: f.type === 'numeric' ? f.unit.trim() || null : undefined,
      schedule: weekly ? { frequency: 'weekly', timesPerWeek: f.timesPerWeek } : { frequency: f.frequency === 'weekly' ? 'daily' : f.frequency, days: f.days },
      reminders: f.reminders,
      description: f.description.trim() || null,
      notes: f.notes.trim() || null,
    };
    try {
      const saved = editing ? await patch<Habit>(`/habits/${habit!.id}`, body) : await post<Habit>('/habits', body);
      invalidate(...DATA_KEYS);
      toast({ kind: 'success', message: editing ? 'Habit updated' : `Added “${saved.name}”` });
      onSaved?.(saved);
      onClose();
    } catch (err) {
      if (err instanceof ApiError && err.details) setErrors(err.fieldErrors());
      toast({ kind: 'error', message: err instanceof ApiError ? err.message : 'Could not save the habit.' });
    } finally {
      setSaving(false);
    }
  }

  return (
    <Modal
      open={open}
      onClose={onClose}
      size="lg"
      title={editing ? 'Edit habit' : 'New habit'}
      footer={
        <>
          <Button variant="ghost" onClick={onClose} type="button">
            Cancel
          </Button>
          <Button type="submit" form="habit-form" loading={saving}>
            {editing ? 'Save changes' : 'Create habit'}
          </Button>
        </>
      }
    >
      <form id="habit-form" onSubmit={submit} className="space-y-6" noValidate>
        <Field label="Name" id="habit-name" error={errors.name}>
          <Input id="habit-name" value={f.name} onChange={(e) => set('name', e.target.value)} placeholder="e.g. Read 20 pages" maxLength={80} aria-invalid={!!errors.name} />
        </Field>

        {!editing && (
          <fieldset>
            <legend className="mb-2 text-[13px] font-medium text-ink-2">How do you track it?</legend>
            <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
              {TYPES.map((t) => (
                <button
                  type="button"
                  key={t.type}
                  aria-pressed={f.type === t.type}
                  onClick={() => set('type', t.type)}
                  className={clsx('rounded-[12px] border p-3 text-left transition-colors', f.type === t.type ? 'border-accent bg-accent-soft/50' : 'border-line hover:border-line-strong')}
                >
                  <span className={clsx('mb-1.5 flex', f.type === t.type ? 'text-accent' : 'text-ink-3')}>{t.icon}</span>
                  <span className="block text-[14px] font-medium">{t.label}</span>
                  <span className="block text-[12px] text-ink-3">{t.example}</span>
                </button>
              ))}
            </div>
          </fieldset>
        )}

        {measurable && (
          <div className="grid grid-cols-2 gap-3">
            <Field label={f.type === 'duration' ? 'Target (minutes per day)' : 'Daily target'} id="habit-target" error={errors.targetValue}>
              <Input id="habit-target" type="number" min={1} inputMode="decimal" value={f.targetValue} onChange={(e) => set('targetValue', e.target.value)} placeholder={f.type === 'duration' ? '120' : '8'} aria-invalid={!!errors.targetValue} />
            </Field>
            {f.type === 'numeric' && (
              <Field label="Unit" id="habit-unit">
                <Input id="habit-unit" value={f.unit} onChange={(e) => set('unit', e.target.value)} placeholder="glasses" maxLength={30} />
              </Field>
            )}
          </div>
        )}

        <fieldset>
          <legend className="mb-2 text-[13px] font-medium text-ink-2">Schedule</legend>
          {weekly ? (
            <div className="flex items-center gap-3">
              <Input type="number" min={1} max={7} value={f.timesPerWeek} onChange={(e) => set('timesPerWeek', Math.max(1, Math.min(7, Number(e.target.value) || 1)))} className="w-20" aria-label="Times per week" />
              <span className="text-[14px] text-ink-2">times per week, on any days</span>
            </div>
          ) : (
            <>
              <div className="mb-3 flex gap-2">
                {(['daily', 'custom'] as const).map((fr) => (
                  <button type="button" key={fr} aria-pressed={f.frequency === fr} onClick={() => set('frequency', fr)} className={clsx('rounded-full border px-3 py-1.5 text-[13px] font-medium', f.frequency === fr ? 'border-accent bg-accent-soft/60 text-ink' : 'border-line text-ink-2')}>
                    {fr === 'daily' ? 'Every day' : 'Specific days'}
                  </button>
                ))}
              </div>
              {f.frequency === 'custom' && (
                <div className="flex flex-wrap gap-1.5" role="group" aria-label="Days of the week">
                  {[1, 2, 3, 4, 5, 6, 0].map((d) => (
                    <button
                      type="button"
                      key={d}
                      aria-pressed={f.days.includes(d)}
                      onClick={() => set('days', f.days.includes(d) ? f.days.filter((x) => x !== d) : [...f.days, d].sort())}
                      className={clsx('h-9 w-12 rounded-[10px] border text-[13px] font-medium', f.days.includes(d) ? 'border-transparent bg-accent text-accent-ink' : 'border-line text-ink-2')}
                    >
                      {DAY_SHORT[d]}
                    </button>
                  ))}
                </div>
              )}
              {errors.days && <p className="mt-1 text-[12px] text-danger">{errors.days}</p>}
              {editing && <p className="mt-2 text-[12px] text-ink-3">Schedule changes apply from today. Past days keep the schedule they had, so your history stays accurate.</p>}
            </>
          )}
        </fieldset>

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <Field label="Category" id="habit-category">
            <Select id="habit-category" value={f.categoryId} onChange={(e) => set('categoryId', e.target.value)}>
              <option value="">No category</option>
              {cats?.items.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </Select>
          </Field>
          <div>
            <p className="mb-1.5 text-[13px] font-medium text-ink-2">Reminders</p>
            <div className="space-y-2">
              {f.reminders.map((r, i) => (
                <div key={i} className="flex items-center gap-2">
                  <Input type="time" value={r.time} aria-label={`Reminder ${i + 1} time`} onChange={(e) => set('reminders', f.reminders.map((x, j) => (j === i ? { ...x, time: e.target.value } : x)))} className="w-32" />
                  <button type="button" aria-label="Remove reminder" onClick={() => set('reminders', f.reminders.filter((_, j) => j !== i))} className="rounded-md p-2 text-ink-3 hover:text-danger">
                    <Trash2 size={16} />
                  </button>
                </div>
              ))}
              {f.reminders.length < 5 && (
                <Button type="button" variant="secondary" size="sm" icon={<Plus size={14} />} onClick={() => set('reminders', [...f.reminders, { time: '09:00', enabled: true }])}>
                  Add reminder
                </Button>
              )}
            </div>
          </div>
        </div>

        <fieldset>
          <legend className="mb-2 text-[13px] font-medium text-ink-2">Icon and colour</legend>
          <div className="mb-3 flex flex-wrap gap-1.5">
            {Object.keys(HABIT_ICONS).map((name) => (
              <button
                type="button"
                key={name}
                aria-label={`Icon ${name.replace(/-/g, ' ')}`}
                aria-pressed={f.icon === name}
                onClick={() => set('icon', name)}
                className={clsx('flex h-9 w-9 items-center justify-center rounded-[10px] border', f.icon === name ? 'border-transparent' : 'border-line text-ink-2 hover:text-ink')}
                style={f.icon === name ? { background: `color-mix(in srgb, ${f.color} 18%, transparent)`, color: f.color } : undefined}
              >
                <Icon name={name} size={17} />
              </button>
            ))}
          </div>
          <div className="flex flex-wrap gap-2">
            {HABIT_COLORS.map((c) => (
              <button
                type="button"
                key={c}
                aria-label={`Colour ${c}`}
                aria-pressed={f.color === c}
                onClick={() => set('color', c)}
                className={clsx('h-7 w-7 rounded-full ring-offset-2 ring-offset-surface', f.color === c && 'ring-2 ring-ink')}
                style={{ background: c }}
              />
            ))}
          </div>
        </fieldset>

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <Field label="Description" id="habit-desc" hint="Shown under the name">
            <Input id="habit-desc" value={f.description} onChange={(e) => set('description', e.target.value)} maxLength={300} placeholder="Why it matters" />
          </Field>
          <Field label="Personal notes" id="habit-notes">
            <Textarea id="habit-notes" value={f.notes} onChange={(e) => set('notes', e.target.value)} maxLength={2000} className="min-h-10" rows={1} placeholder="Anything that helps" />
          </Field>
        </div>
      </form>
    </Modal>
  );
}
