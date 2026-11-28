import { Archive, ArchiveRestore, Flame, Pause, Pencil, Play, Plus, Tags, Trash2 } from 'lucide-react';
import { useEffect, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { HabitForm } from '../components/habits/HabitForm';
import { DATA_KEYS } from '../components/habits/useHabitActions';
import { SeedlingArt } from '../components/ui/illustrations';
import { Badge, Button, EmptyState, ErrorState, Field, IconButton, Input, Modal, PageHeader, Panel, Segmented, Skeleton } from '../components/ui';
import { ApiError, del, patch, post } from '../lib/api';
import { HABIT_TYPE_LABEL, scheduleLabel, streakText, targetLabel } from '../lib/format';
import { HABIT_COLORS, Icon } from '../lib/icons';
import { invalidate, useQuery } from '../lib/query';
import { useToast } from '../lib/toast';
import type { Category, Habit } from '../lib/types';

function CategoryManager({ open, onClose }: { open: boolean; onClose: () => void }) {
  const { data } = useQuery<{ items: Category[] }>(open ? '/categories' : null);
  const toast = useToast();
  const [name, setName] = useState('');
  const [color, setColor] = useState(HABIT_COLORS[3]!);
  const [editing, setEditing] = useState<Record<string, string>>({});
  const act = async (fn: () => Promise<unknown>, ok?: string) => {
    try {
      await fn();
      invalidate(...DATA_KEYS);
      if (ok) toast({ kind: 'success', message: ok });
    } catch (e) {
      toast({ kind: 'error', message: e instanceof ApiError ? e.message : 'Something went wrong.' });
    }
  };
  return (
    <Modal open={open} onClose={onClose} title="Categories">
      <ul className="divide-y divide-line">
        {data?.items.map((c) => (
          <li key={c.id} className="flex items-center gap-3 py-2.5">
            <span className="h-3 w-3 shrink-0 rounded-full" style={{ background: c.color }} />
            <Input
              aria-label={`Rename ${c.name}`}
              value={editing[c.id] ?? c.name}
              onChange={(e) => setEditing((s) => ({ ...s, [c.id]: e.target.value }))}
              onBlur={() => editing[c.id] !== undefined && editing[c.id] !== c.name && editing[c.id]!.trim() && act(() => patch(`/categories/${c.id}`, { name: editing[c.id]!.trim() }), 'Category renamed')}
              className="h-9"
            />
            <IconButton label={`Delete ${c.name}`} onClick={() => act(() => del(`/categories/${c.id}`), 'Category deleted. Its habits are now uncategorised.')}>
              <Trash2 size={16} />
            </IconButton>
          </li>
        ))}
      </ul>
      <form
        className="mt-4 flex items-end gap-2"
        onSubmit={(e) => {
          e.preventDefault();
          if (!name.trim()) return;
          void act(() => post('/categories', { name: name.trim(), color, icon: 'sparkles' }), 'Category added').then(() => setName(''));
        }}
      >
        <div className="flex-1">
          <Field label="New category" id="new-cat">
            <Input id="new-cat" value={name} onChange={(e) => setName(e.target.value)} maxLength={50} placeholder="e.g. Creativity" />
          </Field>
        </div>
        <div className="flex h-10 items-center gap-1">
          {HABIT_COLORS.slice(0, 5).map((c) => (
            <button type="button" key={c} aria-label={`Colour ${c}`} aria-pressed={color === c} onClick={() => setColor(c)} className={`h-6 w-6 rounded-full ${color === c ? 'ring-2 ring-ink ring-offset-2 ring-offset-surface' : ''}`} style={{ background: c }} />
          ))}
        </div>
        <Button type="submit">Add</Button>
      </form>
    </Modal>
  );
}

export default function Habits() {
  const [params, setParams] = useSearchParams();
  const [tab, setTab] = useState<'active' | 'paused' | 'archived'>('active');
  const { data, error, loading, reload } = useQuery<{ items: Habit[] }>(`/habits?status=${tab}`);
  const { data: cats } = useQuery<{ items: Category[] }>('/categories');
  const [form, setForm] = useState<{ open: boolean; habit: Habit | null }>({ open: false, habit: null });
  const [confirmDelete, setConfirmDelete] = useState<Habit | null>(null);
  const [catsOpen, setCatsOpen] = useState(false);
  const toast = useToast();

  useEffect(() => {
    if (params.get('new') === '1') {
      setForm({ open: true, habit: null });
      setParams({}, { replace: true });
    }
  }, [params, setParams]);

  const action = async (h: Habit, a: 'pause' | 'resume' | 'archive' | 'unarchive') => {
    try {
      await post(`/habits/${h.id}/${a}`);
      invalidate(...DATA_KEYS);
      const msg = { pause: 'Paused. Your streak is kept safe.', resume: 'Resumed', archive: 'Archived', unarchive: 'Restored' }[a];
      toast({ kind: 'success', message: `${h.name}: ${msg}`, action: a === 'archive' ? { label: 'Undo', onClick: () => void action(h, 'unarchive') } : undefined });
    } catch (e) {
      toast({ kind: 'error', message: e instanceof ApiError ? e.message : 'Could not update the habit.' });
    }
  };

  const catName = (id: string | null) => cats?.items.find((c) => c.id === id)?.name;

  return (
    <div>
      <PageHeader
        title="Habits"
        description="Everything you’re building, and how each one is scheduled."
        actions={
          <>
            <Button variant="secondary" icon={<Tags size={16} />} onClick={() => setCatsOpen(true)}>
              Categories
            </Button>
            <Button icon={<Plus size={16} />} onClick={() => setForm({ open: true, habit: null })}>
              New habit
            </Button>
          </>
        }
      />
      <div className="mb-4">
        <Segmented label="Habit status" value={tab} onChange={setTab} options={[{ value: 'active', label: 'Active' }, { value: 'paused', label: 'Paused' }, { value: 'archived', label: 'Archived' }]} />
      </div>

      {error ? (
        <ErrorState message={error.message} onRetry={reload} />
      ) : loading ? (
        <div className="space-y-3">{[0, 1, 2].map((i) => <Skeleton key={i} className="h-20" />)}</div>
      ) : !data?.items.length ? (
        <Panel>
          <EmptyState
            illustration={<SeedlingArt />}
            title={tab === 'active' ? 'No active habits yet' : tab === 'paused' ? 'Nothing paused' : 'The archive is empty'}
            body={tab === 'active' ? 'Start with one habit you can do in two minutes. You can always make it bigger later.' : tab === 'paused' ? 'Pause a habit when life gets busy — its streak waits for you.' : 'Archived habits keep their full history here.'}
            action={tab === 'active' ? <Button icon={<Plus size={16} />} onClick={() => setForm({ open: true, habit: null })}>Create a habit</Button> : undefined}
          />
        </Panel>
      ) : (
        <Panel as="div">
          <ul className="divide-y divide-line">
            {data.items.map((h) => (
              <li key={h.id} className="flex flex-wrap items-center gap-4 px-5 py-4">
                <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-[12px]" style={{ background: `color-mix(in srgb, ${h.color} 16%, transparent)`, color: h.color }}>
                  <Icon name={h.icon} size={20} />
                </span>
                <div className="min-w-0 flex-1 basis-52">
                  <Link to={`/habits/${h.id}`} className="text-[15px] font-medium hover:underline">
                    {h.name}
                  </Link>
                  <div className="mt-1 flex flex-wrap items-center gap-1.5 text-[12.5px] text-ink-3">
                    <Badge>{HABIT_TYPE_LABEL[h.type]}</Badge>
                    <span>{scheduleLabel(h.schedule)}</span>
                    {targetLabel(h) && <span>· {targetLabel(h)}</span>}
                    {catName(h.categoryId) && <span>· {catName(h.categoryId)}</span>}
                    {h.reminders.length > 0 && <span>· reminder {h.reminders.map((r) => r.time).join(', ')}</span>}
                  </div>
                </div>
                <div className="ml-auto flex items-center gap-1 text-[13px] text-ink-2">
                  {h.streak.current > 0 && (
                    <span className="mr-2 inline-flex items-center gap-1">
                      <Flame size={14} className="text-warn" /> {streakText(h.streak)}
                    </span>
                  )}
                  <IconButton label={`Edit ${h.name}`} onClick={() => setForm({ open: true, habit: h })}>
                    <Pencil size={16} />
                  </IconButton>
                  {h.status === 'active' && (
                    <IconButton label={`Pause ${h.name}`} onClick={() => action(h, 'pause')}>
                      <Pause size={16} />
                    </IconButton>
                  )}
                  {h.status === 'paused' && (
                    <IconButton label={`Resume ${h.name}`} onClick={() => action(h, 'resume')}>
                      <Play size={16} />
                    </IconButton>
                  )}
                  {h.status !== 'archived' ? (
                    <IconButton label={`Archive ${h.name}`} onClick={() => action(h, 'archive')}>
                      <Archive size={16} />
                    </IconButton>
                  ) : (
                    <IconButton label={`Restore ${h.name}`} onClick={() => action(h, 'unarchive')}>
                      <ArchiveRestore size={16} />
                    </IconButton>
                  )}
                  <IconButton label={`Delete ${h.name}`} onClick={() => setConfirmDelete(h)} className="hover:text-danger">
                    <Trash2 size={16} />
                  </IconButton>
                </div>
              </li>
            ))}
          </ul>
        </Panel>
      )}

      <HabitForm open={form.open} habit={form.habit} onClose={() => setForm({ open: false, habit: null })} />
      <CategoryManager open={catsOpen} onClose={() => setCatsOpen(false)} />
      <Modal
        open={!!confirmDelete}
        onClose={() => setConfirmDelete(null)}
        title="Delete habit?"
        footer={
          <>
            <Button variant="ghost" onClick={() => setConfirmDelete(null)}>
              Keep it
            </Button>
            <Button
              variant="danger"
              onClick={async () => {
                const h = confirmDelete!;
                setConfirmDelete(null);
                try {
                  await del(`/habits/${h.id}`);
                  invalidate(...DATA_KEYS);
                  toast({ kind: 'success', message: `Deleted “${h.name}”` });
                } catch (e) {
                  toast({ kind: 'error', message: e instanceof ApiError ? e.message : 'Could not delete.' });
                }
              }}
            >
              Delete permanently
            </Button>
          </>
        }
      >
        <p className="text-[14px] leading-6 text-ink-2">
          “{confirmDelete?.name}” and its entire history will be removed. If you might come back to it, archive it instead — that keeps your records.
        </p>
      </Modal>
    </div>
  );
}
