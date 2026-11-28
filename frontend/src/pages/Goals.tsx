import { Check, MoreHorizontal, Plus, Trash2 } from 'lucide-react';
import { type FormEvent, useState } from 'react';
import { SummitArt } from '../components/ui/illustrations';
import { Badge, Button, EmptyState, ErrorState, Field, IconButton, Input, Modal, PageHeader, Panel, ProgressBar, Select, Skeleton, Textarea } from '../components/ui';
import { ApiError, del, patch, post } from '../lib/api';
import { clsx, fmtDate } from '../lib/format';
import { invalidate, useQuery } from '../lib/query';
import { useToast } from '../lib/toast';
import type { Goal, Habit } from '../lib/types';

function GoalForm({ open, onClose }: { open: boolean; onClose: () => void }) {
  const { data: habits } = useQuery<{ items: Habit[] }>(open ? '/habits' : null);
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [targetDate, setTargetDate] = useState('');
  const [habitId, setHabitId] = useState('');
  const [milestones, setMilestones] = useState<string[]>(['']);
  const [saving, setSaving] = useState(false);
  const toast = useToast();
  async function submit(e: FormEvent) {
    e.preventDefault();
    if (!title.trim()) return;
    setSaving(true);
    try {
      await post('/goals', { title: title.trim(), description: description.trim() || null, targetDate: targetDate || null, habitId: habitId || null, milestones: milestones.map((m) => m.trim()).filter(Boolean) });
      invalidate('/goals');
      toast({ kind: 'success', message: 'Goal created' });
      setTitle(''); setDescription(''); setTargetDate(''); setHabitId(''); setMilestones(['']);
      onClose();
    } catch (err) {
      toast({ kind: 'error', message: err instanceof ApiError ? err.message : 'Could not create the goal.' });
    } finally {
      setSaving(false);
    }
  }
  return (
    <Modal open={open} onClose={onClose} title="New goal" footer={<><Button variant="ghost" onClick={onClose}>Cancel</Button><Button type="submit" form="goal-form" loading={saving} disabled={!title.trim()}>Create goal</Button></>}>
      <form id="goal-form" onSubmit={submit} className="space-y-4">
        <Field label="Goal" id="g-title"><Input id="g-title" value={title} onChange={(e) => setTitle(e.target.value)} placeholder="Run a 10K" maxLength={120} /></Field>
        <Field label="Why it matters (optional)" id="g-desc"><Textarea id="g-desc" rows={2} value={description} onChange={(e) => setDescription(e.target.value)} maxLength={1000} /></Field>
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <Field label="Target date" id="g-date"><Input id="g-date" type="date" value={targetDate} onChange={(e) => setTargetDate(e.target.value)} /></Field>
          <Field label="Supporting habit" id="g-habit">
            <Select id="g-habit" value={habitId} onChange={(e) => setHabitId(e.target.value)}>
              <option value="">None</option>
              {habits?.items.map((h) => <option key={h.id} value={h.id}>{h.name}</option>)}
            </Select>
          </Field>
        </div>
        <fieldset className="space-y-2">
          <legend className="mb-1 text-[13px] font-medium text-ink-2">Milestones</legend>
          {milestones.map((m, i) => (
            <Input key={i} aria-label={`Milestone ${i + 1}`} value={m} placeholder={`Milestone ${i + 1}`} onChange={(e) => setMilestones(milestones.map((x, j) => (j === i ? e.target.value : x)))} maxLength={120} />
          ))}
          {milestones.length < 20 && <Button type="button" size="sm" variant="secondary" icon={<Plus size={14} />} onClick={() => setMilestones([...milestones, ''])}>Add milestone</Button>}
        </fieldset>
      </form>
    </Modal>
  );
}

function GoalCard({ g, habitName }: { g: Goal; habitName?: string }) {
  const toast = useToast();
  const [newMs, setNewMs] = useState('');
  const [menu, setMenu] = useState(false);
  const run = async (fn: () => Promise<unknown>) => {
    try {
      const r = await fn();
      invalidate('/goals', '/gamification', '/dashboard');
      return r;
    } catch (err) {
      toast({ kind: 'error', message: err instanceof ApiError ? err.message : 'Something went wrong.' });
    }
  };
  const done = g.status === 'completed';
  return (
    <Panel as="article" className={clsx('flex flex-col p-5', g.status === 'archived' && 'opacity-70')}>
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <h2 className="font-display text-[19px] font-semibold leading-snug">{g.title}</h2>
          <div className="mt-1 flex flex-wrap gap-2 text-[12.5px] text-ink-3">
            {g.targetDate && <span>Target {fmtDate(g.targetDate, { month: 'short', day: 'numeric', year: 'numeric' })}</span>}
            {habitName && <span>· via {habitName}</span>}
            {done && <Badge tone="accent">Completed</Badge>}
          </div>
        </div>
        <div className="relative">
          <IconButton label="Goal actions" onClick={() => setMenu(!menu)} aria-expanded={menu}><MoreHorizontal size={18} /></IconButton>
          {menu && (
            <div role="menu" className="absolute right-0 top-10 z-10 w-44 rounded-[12px] border border-line bg-surface py-1 text-[14px] shadow-xl">
              {g.status !== 'archived' && <button role="menuitem" className="block w-full px-3 py-2 text-left hover:bg-raised" onClick={() => { setMenu(false); void run(() => patch(`/goals/${g.id}`, { status: 'archived' })); }}>Archive</button>}
              {g.status !== 'active' && <button role="menuitem" className="block w-full px-3 py-2 text-left hover:bg-raised" onClick={() => { setMenu(false); void run(() => patch(`/goals/${g.id}`, { status: 'active' })); }}>Reopen</button>}
              <button role="menuitem" className="block w-full px-3 py-2 text-left text-danger hover:bg-raised" onClick={() => { setMenu(false); void run(() => del(`/goals/${g.id}`)); }}>Delete</button>
            </div>
          )}
        </div>
      </div>
      {g.description && <p className="mt-2 text-[14px] leading-6 text-ink-2">{g.description}</p>}
      <div className="mt-4 flex items-center gap-3">
        <ProgressBar value={g.progress} className="flex-1" />
        <span className="text-[12.5px] text-ink-3 tabular">{Math.round(g.progress * 100)}%</span>
      </div>
      <ul className="mt-4 space-y-1">
        {g.milestones.map((m) => (
          <li key={m.id} className="group flex items-center gap-2.5">
            <button
              role="checkbox"
              aria-checked={m.done}
              aria-label={m.title}
              onClick={() => run(() => patch(`/goals/${g.id}/milestones/${m.id}`, { done: !m.done }))}
              className={clsx('flex h-5 w-5 shrink-0 items-center justify-center rounded-[6px] border', m.done ? 'border-transparent bg-accent text-accent-ink' : 'border-line-strong')}
            >
              {m.done && <Check size={13} strokeWidth={3} />}
            </button>
            <span className={clsx('flex-1 text-[14px]', m.done && 'text-ink-3 line-through')}>{m.title}</span>
            <button aria-label={`Delete milestone ${m.title}`} className="text-ink-3 opacity-0 hover:text-danger focus:opacity-100 group-hover:opacity-100" onClick={() => run(() => del(`/goals/${g.id}/milestones/${m.id}`))}><Trash2 size={14} /></button>
          </li>
        ))}
      </ul>
      <form className="mt-3 flex gap-2" onSubmit={(e) => { e.preventDefault(); if (newMs.trim()) void run(() => post(`/goals/${g.id}/milestones`, { title: newMs.trim() })).then(() => setNewMs('')); }}>
        <Input value={newMs} onChange={(e) => setNewMs(e.target.value)} placeholder="Add a milestone" aria-label="New milestone" className="h-9" maxLength={120} />
      </form>
      {!done && g.status === 'active' && (
        <Button
          className="mt-4 self-start"
          variant="secondary"
          size="sm"
          onClick={async () => {
            const r = await run(() => patch<Goal>(`/goals/${g.id}`, { status: 'completed' }));
            if (r) toast({ kind: 'success', message: `Goal complete: ${g.title}` });
          }}
        >
          Mark goal complete
        </Button>
      )}
    </Panel>
  );
}

export default function Goals() {
  const { data, error, loading, reload } = useQuery<{ items: Goal[] }>('/goals');
  const { data: habits } = useQuery<{ items: Habit[] }>('/habits');
  const [open, setOpen] = useState(false);
  return (
    <div>
      <PageHeader title="Goals" description="Bigger outcomes, broken into milestones and backed by your daily habits." actions={<Button icon={<Plus size={16} />} onClick={() => setOpen(true)}>New goal</Button>} />
      {error ? (
        <ErrorState message={error.message} onRetry={reload} />
      ) : loading ? (
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2"><Skeleton className="h-64" /><Skeleton className="h-64" /></div>
      ) : !data?.items.length ? (
        <Panel><EmptyState illustration={<SummitArt />} title="Set a goal worth working towards" body="Name the outcome, add a few milestones, and link the habit that will get you there." action={<Button icon={<Plus size={16} />} onClick={() => setOpen(true)}>Create a goal</Button>} /></Panel>
      ) : (
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
          {data.items.map((g) => <GoalCard key={g.id} g={g} habitName={habits?.items.find((h) => h.id === g.habitId)?.name} />)}
        </div>
      )}
      <GoalForm open={open} onClose={() => setOpen(false)} />
    </div>
  );
}
