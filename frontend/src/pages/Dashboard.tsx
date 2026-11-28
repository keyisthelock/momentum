import { Bell, Flame, NotebookPen, Plus, Smile, Sparkles } from 'lucide-react';
import { useState } from 'react';
import { Link } from 'react-router-dom';
import { Bar, BarChart, ResponsiveContainer, Tooltip, XAxis } from 'recharts';
import { axisProps, ChartTooltip, useChartColors } from '../components/charts/chartKit';
import { MonthCalendar } from '../components/charts/MonthCalendar';
import { DayRing } from '../components/habits/DayRing';
import { HabitForm } from '../components/habits/HabitForm';
import { HabitRow } from '../components/habits/HabitRow';
import { DATA_KEYS, useHabitActions } from '../components/habits/useHabitActions';
import { SeedlingArt } from '../components/ui/illustrations';
import { Badge, Button, EmptyState, ErrorState, Panel, PanelHeader, ProgressBar, Skeleton } from '../components/ui';
import { ApiError, put } from '../lib/api';
import { fmtDate, greeting, pct, plural, scheduleLabel } from '../lib/format';
import { Icon } from '../lib/icons';
import { invalidate, useQuery } from '../lib/query';
import { useToast } from '../lib/toast';
import type { Dashboard as DashboardData } from '../lib/types';

const MOODS = ['Rough', 'Low', 'Okay', 'Good', 'Great'];

function Stat({ label, value, hint }: { label: string; value: string; hint?: string }) {
  return (
    <div className="min-w-0">
      <p className="text-[13px] text-ink-3">{label}</p>
      <p className="mt-0.5 font-display text-[26px] font-semibold leading-tight tabular">{value}</p>
      {hint && <p className="text-[12px] text-ink-3">{hint}</p>}
    </div>
  );
}

function MoodCheckin({ today, current }: { today: string; current: DashboardData['checkins']['mood'] }) {
  const toast = useToast();
  const [saving, setSaving] = useState<number | null>(null);
  const choose = async (mood: number) => {
    setSaving(mood);
    try {
      await put(`/mood/${today}`, { mood });
      invalidate('/dashboard', '/mood', '/analytics', '/gamification');
    } catch (e) {
      toast({ kind: 'error', message: e instanceof ApiError ? e.message : 'Could not save your check-in.' });
    } finally {
      setSaving(null);
    }
  };
  return (
    <div>
      <p className="mb-2 flex items-center gap-2 text-[14px] font-medium">
        <Smile size={16} className="text-ink-3" /> How are you feeling?
      </p>
      <div className="grid grid-cols-5 gap-1.5" role="radiogroup" aria-label="Mood today">
        {MOODS.map((m, i) => (
          <button
            key={m}
            role="radio"
            aria-checked={current?.mood === i + 1}
            disabled={saving !== null}
            onClick={() => choose(i + 1)}
            className={`rounded-[10px] border px-1 py-2 text-[12px] font-medium transition-colors ${current?.mood === i + 1 ? 'border-accent bg-accent-soft text-ink' : 'border-line text-ink-2 hover:border-line-strong'}`}
          >
            <span className="mb-0.5 block text-[15px] tabular" aria-hidden="true">{i + 1}</span>
            {m}
          </button>
        ))}
      </div>
    </div>
  );
}

export default function Dashboard() {
  const { data, error, loading, reload } = useQuery<DashboardData>('/dashboard');
  const { log, undo, pending } = useHabitActions();
  const [creating, setCreating] = useState(false);
  const c = useChartColors();

  if (error && !data) return <ErrorState message={error.message} onRetry={reload} />;
  if (loading || !data) {
    return (
      <div className="space-y-6" aria-busy="true" aria-label="Loading your day">
        <Skeleton className="h-10 w-72" />
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-[1.6fr_1fr]">
          <Skeleton className="h-[420px]" />
          <Skeleton className="h-[420px]" />
        </div>
      </div>
    );
  }

  const first = data.displayName.split(' ')[0];
  const month = data.today.slice(0, 7);
  const hasAny = data.habits.length + data.otherHabits.length > 0;

  return (
    <div className="space-y-6">
      <header className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="text-[14px] text-ink-3">{fmtDate(data.today, { weekday: 'long', month: 'long', day: 'numeric' })}</p>
          <h1 className="mt-0.5 font-display text-[30px] font-semibold leading-tight tracking-[-0.025em] sm:text-[34px]">
            {greeting(data.timeZone)}, {first}
          </h1>
          <p className="mt-1.5 max-w-xl text-[15px] text-ink-2">{data.message}</p>
        </div>
        <Button icon={<Plus size={16} />} onClick={() => setCreating(true)}>
          New habit
        </Button>
      </header>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-[1.55fr_1fr]">
        {/* Today */}
        <Panel>
          <PanelHeader
            title="Today’s habits"
            subtitle={data.habits.length ? `${data.stats.completedToday} of ${plural(data.stats.scheduledToday, 'habit')} done` : undefined}
            action={<Link to="/habits" className="text-[13px] font-medium text-accent hover:underline">Manage</Link>}
          />
          {!hasAny ? (
            <EmptyState
              illustration={<SeedlingArt />}
              title="Plant your first habit"
              body="Pick something small enough to do on your worst day. You can add a schedule, a target and a reminder."
              action={<Button icon={<Plus size={16} />} onClick={() => setCreating(true)}>Create a habit</Button>}
            />
          ) : data.habits.length === 0 ? (
            <EmptyState illustration={<SeedlingArt />} title="Nothing scheduled today" body={`Enjoy the rest day. ${data.scheduledTomorrow ? `${plural(data.scheduledTomorrow, 'habit')} tomorrow.` : ''}`} />
          ) : (
            <ul className="mt-3 divide-y divide-line">
              {data.habits.map((h) => (
                <HabitRow
                  key={h.id}
                  habit={h}
                  today={data.today}
                  showStreaks={data.preferences.showStreaks}
                  pending={pending === h.id}
                  onLog={(body) => log(h, body)}
                  onUndo={() => undo(h, data.today)}
                />
              ))}
            </ul>
          )}
          {data.otherHabits.length > 0 && (
            <div className="border-t border-line px-5 py-3 text-[13px] text-ink-3">
              Not today: {data.otherHabits.slice(0, 4).map((h) => `${h.name} (${h.status === 'paused' ? 'paused' : scheduleLabel(h.schedule)})`).join(', ')}
              {data.otherHabits.length > 4 && ` and ${data.otherHabits.length - 4} more`}
            </div>
          )}
        </Panel>

        {/* Progress */}
        <Panel className="flex flex-col">
          <div className="flex flex-col items-center px-5 pb-5 pt-6">
            <DayRing habits={data.habits} />
            <div className="mt-6 grid w-full grid-cols-3 gap-3 text-center">
              <Stat label="Today" value={pct(data.stats.todayRate)} />
              <Stat label="Last 7 days" value={pct(data.stats.weekRate)} />
              <Stat label="Completed" value={data.stats.totalCompleted.toLocaleString()} />
            </div>
          </div>
          {data.preferences.showStreaks && (
            <div className="flex items-center justify-around border-t border-line px-5 py-4 text-[13px]">
              <span className="flex items-center gap-1.5 text-ink-2">
                <Flame size={16} className="text-warn" /> Best current streak <strong className="text-ink tabular">{data.stats.bestCurrentStreak}</strong>
              </span>
              <span className="text-ink-2">
                Longest <strong className="text-ink tabular">{data.stats.longestStreak}</strong>
              </span>
            </div>
          )}
          <Link to="/achievements" className="group block border-t border-line px-5 py-4">
            <div className="mb-2 flex items-center justify-between text-[13px]">
              <span className="font-medium text-ink">Level {data.level.level}</span>
              <span className="text-ink-3 tabular">
                {data.level.totalXp - data.level.currentLevelXp} / {data.level.nextLevelXp - data.level.currentLevelXp} XP
              </span>
            </div>
            <ProgressBar value={data.level.progress} color="var(--m-violet)" />
          </Link>
          <div className="mt-auto border-t border-line px-5 py-4">
            <MoodCheckin today={data.today} current={data.checkins.mood} />
            <Link to="/journal?reflect=1" className="mt-3 flex items-center gap-2 text-[13px] text-ink-2 hover:text-ink">
              <NotebookPen size={15} /> {data.checkins.reflectionWritten ? 'Today’s reflection is written' : 'Write today’s reflection'}
            </Link>
          </div>
        </Panel>
      </div>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
        <Panel className="lg:col-span-2">
          <PanelHeader title="Last two weeks" subtitle="Scheduled habits completed each day" action={<Link to="/analytics" className="text-[13px] font-medium text-accent hover:underline">Analytics</Link>} />
          <div className="h-[200px] px-2 pb-3 pt-4">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={data.trend.map((d) => ({ ...d, label: fmtDate(d.date, { weekday: 'narrow' }), full: fmtDate(d.date, { weekday: 'short', month: 'short', day: 'numeric' }) }))} barCategoryGap={6}>
                <XAxis dataKey="label" {...axisProps} interval={0} />
                <Tooltip cursor={{ fill: c.raised }} content={({ active, payload }) => <ChartTooltip active={active} payload={payload as never} label={(payload?.[0]?.payload as { full?: string })?.full} format={(p) => { const d = p.payload as { met: number; scheduled: number }; return d.scheduled ? `${d.met} of ${d.scheduled} done` : 'Nothing scheduled'; }} />} />
                <Bar dataKey="scheduled" fill={c.line} radius={[4, 4, 0, 0]} isAnimationActive={false} name="Scheduled" />
                <Bar dataKey="met" fill={c.accent} radius={[4, 4, 0, 0]} name="Done" />
              </BarChart>
            </ResponsiveContainer>
          </div>
          <div className="flex gap-4 px-5 pb-4 text-[12px] text-ink-3" aria-hidden="true">
            <span className="flex items-center gap-1.5"><span className="h-2 w-2 rounded-full" style={{ background: c.accent }} /> Done</span>
            <span className="flex items-center gap-1.5"><span className="h-2 w-2 rounded-full" style={{ background: c.line }} /> Scheduled</span>
          </div>
        </Panel>
        <Panel>
          <PanelHeader title={fmtDate(`${month}-01`, { month: 'long', year: 'numeric' })} action={<Link to="/calendar" className="text-[13px] font-medium text-accent hover:underline">Calendar</Link>} />
          <div className="px-5 pb-5 pt-3">
            <MonthCalendar month={month} today={data.today} days={data.month} />
          </div>
        </Panel>
      </div>

      <div className="grid grid-cols-1 gap-6 md:grid-cols-3">
        <Panel>
          <PanelHeader title="Upcoming reminders" />
          <div className="px-5 pb-5 pt-3">
            {data.reminders.length === 0 ? (
              <p className="flex items-center gap-2 text-[14px] text-ink-3"><Bell size={15} /> No more reminders today.</p>
            ) : (
              <ul className="space-y-2.5">
                {data.reminders.map((r) => (
                  <li key={`${r.habitId}-${r.time}`} className="flex items-center gap-3 text-[14px]">
                    <span className="w-12 text-ink-3 tabular">{r.time}</span>
                    <span style={{ color: r.color }}><Icon name={r.icon} size={16} /></span>
                    <span className="truncate">{r.name}</span>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </Panel>
        <Panel>
          <PanelHeader title="This week’s challenges" action={<Link to="/achievements" className="text-[13px] font-medium text-accent hover:underline">All</Link>} />
          <ul className="space-y-3.5 px-5 pb-5 pt-3">
            {data.challenges.map((ch) => (
              <li key={ch.id}>
                <div className="mb-1.5 flex items-baseline justify-between gap-3 text-[13.5px]">
                  <span className={ch.completed ? 'text-ink-3 line-through' : 'text-ink'}>{ch.title}</span>
                  <span className="shrink-0 text-[12px] text-ink-3 tabular">{ch.progress}/{ch.target}</span>
                </div>
                <ProgressBar value={ch.progress / ch.target} color={ch.completed ? 'var(--m-accent)' : 'var(--m-violet)'} />
              </li>
            ))}
          </ul>
        </Panel>
        <Panel>
          <PanelHeader title="Recent achievements" />
          <div className="px-5 pb-5 pt-3">
            {data.recentAchievements.length === 0 ? (
              <p className="flex items-center gap-2 text-[14px] text-ink-3"><Sparkles size={15} /> Complete a habit to earn your first.</p>
            ) : (
              <ul className="space-y-3">
                {data.recentAchievements.map((a) => (
                  <li key={a.id} className="flex items-center gap-3">
                    <span className="flex h-9 w-9 items-center justify-center rounded-full bg-violet-soft text-violet"><Icon name={a.icon} size={17} /></span>
                    <div className="min-w-0">
                      <p className="text-[14px] font-medium">{a.name}</p>
                      <p className="truncate text-[12px] text-ink-3">{a.description}</p>
                    </div>
                    <Badge tone="violet" className="ml-auto capitalize">{a.tier}</Badge>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </Panel>
      </div>

      <HabitForm open={creating} onClose={() => setCreating(false)} onSaved={() => invalidate(...DATA_KEYS)} />
    </div>
  );
}
