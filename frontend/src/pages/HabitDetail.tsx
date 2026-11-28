import { ArrowLeft, Pencil } from 'lucide-react';
import { useMemo, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { Bar, BarChart, CartesianGrid, Line, LineChart, ReferenceLine, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { axisProps, ChartTooltip, useChartColors } from '../components/charts/chartKit';
import { HabitForm } from '../components/habits/HabitForm';
import { useHabitActions } from '../components/habits/useHabitActions';
import { Badge, Button, ErrorState, Panel, PanelHeader, Segmented, Skeleton } from '../components/ui';
import { DAY_SHORT, fmtDate, HABIT_TYPE_LABEL, pct, scheduleLabel, targetLabel } from '../lib/format';
import { Icon } from '../lib/icons';
import { useQuery } from '../lib/query';
import type { Habit } from '../lib/types';

interface Report {
  range: { from: string; to: string };
  unit: 'day' | 'week';
  rate: number | null;
  met: number;
  missed: number;
  skipped: number;
  currentStreak: number;
  longestStreak: number;
  days: { date: string; status: string; value: number }[];
  weeks: { weekStart: string; status: string; count: number; required: number }[];
  dayOfWeek: { day: number; rate: number | null; sample: number }[];
  values: { date: string; value: number }[];
  averageValue: number | null;
}

const STATUS_STYLE: Record<string, string> = {
  met: 'var(--m-accent)',
  missed: 'var(--m-danger)',
  skipped: 'var(--m-line-strong)',
  pending: 'var(--m-ink-3)',
  none: 'var(--m-raised)',
};

export default function HabitDetail() {
  const { id } = useParams();
  const [days, setDays] = useState(90);
  const { data: habit, error } = useQuery<Habit>(`/habits/${id}`);
  // Stable per selected period (a key that changed every render would refetch forever).
  const from = useMemo(() => new Date(Date.now() - days * 86400000).toISOString().slice(0, 10), [days]);
  const { data: report } = useQuery<Report>(habit ? `/habits/${id}/report?from=${from}` : null);
  const { data: history } = useQuery<{ items: { date: string; value: number; status: string; note: string | null }[] }>(`/habits/${id}/history`);
  const [editing, setEditing] = useState(false);
  const { log, undo } = useHabitActions();
  const c = useChartColors();

  if (error) return <ErrorState message={error.status === 404 ? 'This habit doesn’t exist or isn’t yours.' : error.message} />;
  if (!habit) return <Skeleton className="h-96" />;
  const measurable = habit.type === 'numeric' || habit.type === 'duration';

  return (
    <div className="space-y-6">
      <Link to="/habits" className="inline-flex items-center gap-1.5 text-[13px] text-ink-3 hover:text-ink">
        <ArrowLeft size={15} /> All habits
      </Link>
      <header className="flex flex-wrap items-start justify-between gap-4">
        <div className="flex items-center gap-4">
          <span className="flex h-14 w-14 items-center justify-center rounded-[16px]" style={{ background: `color-mix(in srgb, ${habit.color} 16%, transparent)`, color: habit.color }}>
            <Icon name={habit.icon} size={26} />
          </span>
          <div>
            <h1 className="font-display text-[30px] font-semibold leading-tight tracking-[-0.025em]">{habit.name}</h1>
            <div className="mt-1 flex flex-wrap items-center gap-2 text-[13px] text-ink-3">
              <Badge>{HABIT_TYPE_LABEL[habit.type]}</Badge>
              <span>{scheduleLabel(habit.schedule)}</span>
              {targetLabel(habit) && <span>· {targetLabel(habit)} a day</span>}
              {habit.status !== 'active' && <Badge tone="warn" className="capitalize">{habit.status}</Badge>}
            </div>
            {habit.description && <p className="mt-2 text-[14px] text-ink-2">{habit.description}</p>}
          </div>
        </div>
        <Button variant="secondary" icon={<Pencil size={15} />} onClick={() => setEditing(true)}>
          Edit
        </Button>
      </header>

      <div className="grid grid-cols-2 gap-4 md:grid-cols-4">
        {[
          ['Consistency', pct(report?.rate)],
          ['Current streak', `${habit.streak.current} ${habit.streak.unit}${habit.streak.current === 1 ? '' : 's'}`],
          ['Longest streak', `${habit.streak.longest} ${habit.streak.unit}${habit.streak.longest === 1 ? '' : 's'}`],
          [measurable ? 'Average logged' : 'Completed', measurable ? (report?.averageValue != null ? `${Math.round(report.averageValue * 10) / 10}` : '—') : String(report?.met ?? '—')],
        ].map(([label, value]) => (
          <Panel key={label} className="p-4">
            <p className="text-[13px] text-ink-3">{label}</p>
            <p className="mt-1 font-display text-[24px] font-semibold tabular">{value}</p>
          </Panel>
        ))}
      </div>

      <Panel>
        <PanelHeader
          title="History"
          subtitle="Each square is a scheduled occurrence"
          action={<Segmented size="sm" label="Period" value={days} onChange={setDays} options={[{ value: 30, label: '30d' }, { value: 90, label: '90d' }, { value: 365, label: '1y' }]} />}
        />
        <div className="px-5 pb-5 pt-4">
          {!report ? (
            <Skeleton className="h-24" />
          ) : (
            <>
              <div className="flex flex-wrap gap-[3px]" role="list" aria-label="Day history">
                {report.days.map((d) => (
                  <span key={d.date} role="listitem" title={`${fmtDate(d.date, { weekday: 'short', month: 'short', day: 'numeric' })}: ${d.status === 'none' ? 'not scheduled' : d.status}`} className="h-3.5 w-3.5 rounded-[3px]" style={{ background: STATUS_STYLE[d.status] }} />
                ))}
              </div>
              <div className="mt-3 flex flex-wrap gap-4 text-[12px] text-ink-3">
                {(['met', 'missed', 'skipped', 'none'] as const).map((s) => (
                  <span key={s} className="flex items-center gap-1.5">
                    <span className="h-2.5 w-2.5 rounded-[3px]" style={{ background: STATUS_STYLE[s] }} /> {s === 'met' ? 'Done' : s === 'none' ? 'Not scheduled / paused' : s[0]!.toUpperCase() + s.slice(1)}
                  </span>
                ))}
              </div>
            </>
          )}
        </div>
      </Panel>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        <Panel>
          <PanelHeader title="By day of the week" subtitle="Share of scheduled days completed" />
          <div className="h-[220px] px-2 pb-4 pt-4">
            {report && (
              <ResponsiveContainer>
                <BarChart data={[1, 2, 3, 4, 5, 6, 0].map((d) => ({ day: DAY_SHORT[d], rate: report.dayOfWeek[d]?.rate !== null ? Math.round((report.dayOfWeek[d]?.rate ?? 0) * 100) : null, sample: report.dayOfWeek[d]?.sample }))}>
                  <CartesianGrid vertical={false} strokeDasharray="0" />
                  <XAxis dataKey="day" {...axisProps} />
                  <YAxis {...axisProps} width={36} domain={[0, 100]} tickFormatter={(v) => `${v}%`} />
                  <Tooltip cursor={{ fill: c.raised }} content={({ active, payload, label }) => <ChartTooltip active={active} payload={payload as never} label={label as string} format={(p) => (p.value === null ? 'Not scheduled' : `${p.value}% of ${(p.payload as { sample: number }).sample} scheduled`)} />} />
                  <Bar dataKey="rate" fill={habit.color} radius={[4, 4, 0, 0]} maxBarSize={36} name="Completed" />
                </BarChart>
              </ResponsiveContainer>
            )}
          </div>
        </Panel>
        {measurable ? (
          <Panel>
            <PanelHeader title={`Logged ${habit.type === 'duration' ? 'minutes' : habit.unit ?? 'values'}`} subtitle="The dashed line is your target" />
            <div className="h-[220px] px-2 pb-4 pt-4">
              {report && (
                <ResponsiveContainer>
                  <LineChart data={report.values.map((v) => ({ ...v, label: fmtDate(v.date) }))}>
                    <CartesianGrid vertical={false} />
                    <XAxis dataKey="label" {...axisProps} minTickGap={24} />
                    <YAxis {...axisProps} width={36} />
                    <ReferenceLine y={habit.targetValue} stroke={c.ink3} strokeDasharray="4 4" />
                    <Tooltip content={({ active, payload, label }) => <ChartTooltip active={active} payload={payload as never} label={label as string} format={(p) => `${p.value} of ${habit.targetValue}`} />} />
                    <Line dataKey="value" stroke={habit.color} strokeWidth={2} dot={false} activeDot={{ r: 4 }} name="Logged" />
                  </LineChart>
                </ResponsiveContainer>
              )}
            </div>
          </Panel>
        ) : (
          <Panel>
            <PanelHeader title="Notes" />
            <p className="whitespace-pre-wrap px-5 pb-5 pt-3 text-[14px] leading-6 text-ink-2">{habit.notes || 'No notes yet. Add some from Edit — what helps, what gets in the way.'}</p>
          </Panel>
        )}
      </div>

      <Panel>
        <PanelHeader title="Completion records" subtitle="Correct a past day by clearing or logging it" />
        <div className="px-5 pb-5 pt-3">
          {!history ? (
            <Skeleton className="h-24" />
          ) : history.items.length === 0 ? (
            <p className="text-[14px] text-ink-3">No records yet.</p>
          ) : (
            <table className="w-full text-left text-[14px]">
              <thead className="text-[12px] text-ink-3">
                <tr>
                  <th className="py-2 font-medium">Date</th>
                  <th className="py-2 font-medium">Status</th>
                  {measurable && <th className="py-2 font-medium">Value</th>}
                  <th className="py-2" />
                </tr>
              </thead>
              <tbody className="divide-y divide-line">
                {history.items.slice(0, 30).map((r) => (
                  <tr key={r.date}>
                    <td className="py-2 tabular">{fmtDate(r.date, { weekday: 'short', month: 'short', day: 'numeric', year: 'numeric' })}</td>
                    <td className="py-2 capitalize text-ink-2">{r.status === 'done' ? 'Logged' : 'Skipped'}</td>
                    {measurable && <td className="py-2 tabular">{r.value}</td>}
                    <td className="py-2 text-right">
                      <button className="text-[13px] text-ink-3 hover:text-danger" onClick={() => undo(habit, r.date)}>
                        Clear
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
          {habit.status !== 'archived' && report && (
            <div className="mt-4 border-t border-line pt-4">
              <p className="mb-2 text-[13px] text-ink-3">Forgot to log yesterday?</p>
              <Button
                variant="secondary"
                size="sm"
                onClick={() => {
                  const y = new Date(`${report.range.to}T00:00:00Z`);
                  y.setUTCDate(y.getUTCDate() - 1);
                  void log(habit, { date: y.toISOString().slice(0, 10), mode: 'set', value: measurable ? habit.targetValue : 1 });
                }}
              >
                Log yesterday as done
              </Button>
            </div>
          )}
        </div>
      </Panel>

      <HabitForm open={editing} habit={habit} onClose={() => setEditing(false)} />
    </div>
  );
}
