import { Download, TriangleAlert, TrendingUp } from 'lucide-react';
import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { Bar, BarChart, CartesianGrid, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { axisProps, ChartTooltip, useChartColors } from '../components/charts/chartKit';
import { Heatmap } from '../components/charts/Heatmap';
import { ChartArt } from '../components/ui/illustrations';
import { Button, EmptyState, ErrorState, PageHeader, Panel, PanelHeader, Segmented, Select, Skeleton } from '../components/ui';
import { addDays, DAY_SHORT, downloadUrl, fmtDate, pct } from '../lib/format';
import { Icon } from '../lib/icons';
import { useQuery } from '../lib/query';
import { useSession } from '../lib/session';
import type { AnalyticsSummary, Category, Habit, HabitPerf, Heatmap as HeatmapData } from '../lib/types';

const PERIODS = [
  { value: 7, label: '7 days' },
  { value: 30, label: '30 days' },
  { value: 90, label: '90 days' },
  { value: 365, label: '1 year' },
];

function HabitLine({ h, right }: { h: HabitPerf; right: string }) {
  return (
    <li className="flex items-center gap-3 py-2.5">
      <span style={{ color: h.color }}><Icon name={h.icon} size={17} /></span>
      <Link to={`/habits/${h.habitId}`} className="flex-1 truncate text-[14px] hover:underline">{h.name}</Link>
      <span className="text-[13px] text-ink-2 tabular">{right}</span>
    </li>
  );
}

export default function Analytics() {
  const { preferences } = useSession();
  const [period, setPeriod] = useState(30);
  const [habitId, setHabitId] = useState('');
  const [categoryId, setCategoryId] = useState('');
  const today = useMemo(() => new Date().toISOString().slice(0, 10), []);
  const from = addDays(today, -(period - 1));
  const qs = new URLSearchParams({ from, ...(habitId ? { habitId } : {}), ...(categoryId ? { categoryId } : {}) }).toString();
  const { data, error, loading, reload } = useQuery<AnalyticsSummary>(`/analytics/summary?${qs}`);
  const { data: heat } = useQuery<HeatmapData>(`/analytics/heatmap${habitId ? `?habitId=${habitId}` : ''}`);
  const { data: habits } = useQuery<{ items: Habit[] }>('/habits');
  const { data: cats } = useQuery<{ items: Category[] }>('/categories');
  const [view, setView] = useState<'chart' | 'table'>('chart');
  const c = useChartColors();

  const weekly = data?.weekly.map((w) => ({ ...w, label: fmtDate(w.weekStart), pct: w.rate === null ? null : Math.round(w.rate * 100) })) ?? [];
  const monthly = data?.monthly.map((m) => ({ ...m, label: fmtDate(`${m.month}-01`, { month: 'short', year: '2-digit' }), pct: m.rate === null ? null : Math.round(m.rate * 100) })) ?? [];
  const daily = data?.daily.map((d) => ({ ...d, label: fmtDate(d.date), pct: d.rate === null ? null : Math.round(d.rate * 100) })) ?? [];
  const catMax = Math.max(1, ...(data?.categories.map((x) => x.completions) ?? [1]));
  const wso = preferences?.weekStartsOn ?? 1;

  return (
    <div className="space-y-6">
      <PageHeader
        title="Analytics"
        description="Every figure here is calculated from your own completion records."
        actions={
          <Button variant="secondary" icon={<Download size={16} />} onClick={() => downloadUrl(`/api/analytics/export.csv?from=${from}`)}>
            Export CSV
          </Button>
        }
      />

      <div className="flex flex-wrap items-center gap-3" role="group" aria-label="Filters">
        <Segmented label="Period" value={period} onChange={setPeriod} options={PERIODS} />
        <div className="w-full sm:w-52"><Select aria-label="Habit" value={habitId} onChange={(e) => setHabitId(e.target.value)}>
          <option value="">All habits</option>
          {habits?.items.map((h) => <option key={h.id} value={h.id}>{h.name}</option>)}
        </Select></div>
        <div className="w-full sm:w-48"><Select aria-label="Category" value={categoryId} onChange={(e) => setCategoryId(e.target.value)}>
          <option value="">All categories</option>
          {cats?.items.map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}
        </Select></div>
      </div>

      {error ? (
        <ErrorState message={error.message} onRetry={reload} />
      ) : loading || !data ? (
        <div className="grid grid-cols-1 gap-4 md:grid-cols-4">{[0, 1, 2, 3].map((i) => <Skeleton key={i} className="h-24" />)}<Skeleton className="h-64 md:col-span-4" /></div>
      ) : data.totals.allTimeCompleted === 0 ? (
        <Panel>
          <EmptyState illustration={<ChartArt />} title="Your charts will grow here" body="Log a habit for a few days and Momentum will chart your consistency, streaks and patterns." action={<Link to="/dashboard"><Button>Go to today</Button></Link>} />
        </Panel>
      ) : (
        <>
          <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
            {[
              ['Consistency', pct(data.totals.rate), `${data.totals.met} of ${data.totals.scheduled} scheduled`],
              ['Completed in period', data.totals.met.toLocaleString(), `${data.totals.allTimeCompleted.toLocaleString()} all time`],
              ['Focus time', `${Math.floor(data.totals.focusMinutes / 60)}h ${data.totals.focusMinutes % 60}m`, 'From completed sessions'],
              ['Average mood', data.totals.averageMood ? `${data.totals.averageMood.toFixed(1)} / 5` : '—', `${data.mood.length} check-ins`],
            ].map(([l, v, h]) => (
              <Panel key={l} className="p-4">
                <p className="text-[13px] text-ink-3">{l}</p>
                <p className="mt-1 font-display text-[26px] font-semibold tabular">{v}</p>
                <p className="text-[12px] text-ink-3">{h}</p>
              </Panel>
            ))}
          </div>

          <Panel>
            <PanelHeader title="The last 12 months" subtitle={heat ? `${heat.totalMet.toLocaleString()} completions` : undefined} />
            <div className="px-5 pb-5 pt-4">{heat ? <Heatmap days={heat.days} weekStartsOn={wso} /> : <Skeleton className="h-32" />}</div>
          </Panel>

          <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
            <Panel>
              <PanelHeader title="Weekly completion" subtitle="Share of scheduled habits completed each week" action={<Segmented size="sm" label="View" value={view} onChange={setView} options={[{ value: 'chart', label: 'Chart' }, { value: 'table', label: 'Table' }]} />} />
              {view === 'chart' ? (
                <div className="h-[240px] px-2 pb-4 pt-4">
                  <ResponsiveContainer>
                    <BarChart data={weekly}>
                      <CartesianGrid vertical={false} />
                      <XAxis dataKey="label" {...axisProps} minTickGap={16} />
                      <YAxis {...axisProps} width={38} domain={[0, 100]} tickFormatter={(v) => `${v}%`} />
                      <Tooltip cursor={{ fill: c.raised }} content={({ active, payload, label }) => <ChartTooltip active={active} payload={payload as never} label={`Week of ${label}`} format={(p) => { const w = p.payload as { met: number; scheduled: number }; return `${p.value ?? 0}% · ${w.met} of ${w.scheduled}`; }} />} />
                      <Bar dataKey="pct" fill={c.accent} radius={[4, 4, 0, 0]} maxBarSize={28} name="Completed" />
                    </BarChart>
                  </ResponsiveContainer>
                </div>
              ) : (
                <div className="max-h-[240px] overflow-y-auto px-5 pb-4 pt-3">
                  <table className="w-full text-[13px]">
                    <thead className="text-ink-3"><tr><th className="py-1.5 text-left font-medium">Week of</th><th className="text-right font-medium">Done</th><th className="text-right font-medium">Rate</th></tr></thead>
                    <tbody className="divide-y divide-line">{weekly.map((w) => <tr key={w.weekStart}><td className="py-1.5">{w.label}</td><td className="text-right tabular">{w.met}/{w.scheduled}</td><td className="text-right tabular">{pct(w.rate)}</td></tr>)}</tbody>
                  </table>
                </div>
              )}
            </Panel>
            <Panel>
              <PanelHeader title={period > 60 ? 'Monthly consistency' : 'Daily consistency'} subtitle="Completion rate over time" />
              <div className="h-[240px] px-2 pb-4 pt-4">
                <ResponsiveContainer>
                  <LineChart data={period > 60 ? monthly : daily}>
                    <CartesianGrid vertical={false} />
                    <XAxis dataKey="label" {...axisProps} minTickGap={20} />
                    <YAxis {...axisProps} width={38} domain={[0, 100]} tickFormatter={(v) => `${v}%`} />
                    <Tooltip cursor={{ stroke: c.lineStrong }} content={({ active, payload, label }) => <ChartTooltip active={active} payload={payload as never} label={label as string} format={(p) => (p.value === null ? 'Nothing scheduled' : `${p.value}% completed`)} />} />
                    <Line dataKey="pct" stroke={c.accent} strokeWidth={2} dot={period > 60 ? { r: 4, fill: c.accent, stroke: c.surface, strokeWidth: 2 } : false} activeDot={{ r: 5 }} connectNulls name="Completed" />
                  </LineChart>
                </ResponsiveContainer>
              </div>
            </Panel>
          </div>

          <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
            <Panel>
              <PanelHeader title="By category" subtitle="Completions in this period" />
              <ul className="space-y-3 px-5 pb-5 pt-4">
                {data.categories.length === 0 && <li className="text-[14px] text-ink-3">No completions in this period.</li>}
                {data.categories.map((x) => (
                  <li key={x.categoryId ?? 'none'}>
                    <div className="mb-1 flex justify-between text-[13px]"><span>{x.name}</span><span className="text-ink-2 tabular">{x.completions}</span></div>
                    <div className="h-2 rounded-full bg-raised"><div className="h-2 rounded-full" style={{ width: `${(x.completions / catMax) * 100}%`, background: x.color }} /></div>
                  </li>
                ))}
              </ul>
            </Panel>
            <Panel>
              <PanelHeader title="Most consistent" />
              <ul className="divide-y divide-line px-5 pb-3 pt-2">
                {data.mostConsistent.length === 0 ? <li className="py-2.5 text-[14px] text-ink-3">Needs at least five scheduled days per habit.</li> : data.mostConsistent.map((h) => <HabitLine key={h.habitId} h={h} right={pct(h.rate)} />)}
              </ul>
            </Panel>
            <Panel>
              <PanelHeader title="Needs attention" />
              <ul className="divide-y divide-line px-5 pb-3 pt-2">
                {data.needsAttention.length === 0 ? (
                  <li className="flex items-center gap-2 py-2.5 text-[14px] text-ink-3"><TrendingUp size={15} /> Nothing slipping. Nice.</li>
                ) : (
                  data.needsAttention.map((h) => <HabitLine key={h.habitId} h={h} right={h.recentMisses >= 3 ? `${h.recentMisses} missed in a row` : pct(h.rate)} />)
                )}
              </ul>
              {data.needsAttention.length > 0 && <p className="flex items-start gap-2 border-t border-line px-5 py-3 text-[12.5px] text-ink-3"><TriangleAlert size={14} className="mt-0.5 shrink-0" /> Consider a smaller target, fewer days, or a pause.</p>}
            </Panel>
          </div>

          <Panel>
            <PanelHeader title="Habit performance" subtitle="Current streak compared with each habit’s personal best" />
            <div className="overflow-x-auto px-5 pb-5 pt-3">
              <table className="w-full min-w-[640px] text-left text-[14px]">
                <thead className="text-[12px] text-ink-3">
                  <tr><th className="py-2 font-medium">Habit</th><th className="py-2 font-medium">Consistency</th><th className="py-2 font-medium">Done</th><th className="py-2 font-medium">Missed</th><th className="py-2 font-medium">Streak vs best</th></tr>
                </thead>
                <tbody className="divide-y divide-line">
                  {data.habits.map((h) => (
                    <tr key={h.habitId}>
                      <td className="py-2.5"><Link to={`/habits/${h.habitId}`} className="flex items-center gap-2 hover:underline"><span style={{ color: h.color }}><Icon name={h.icon} size={16} /></span>{h.name}</Link></td>
                      <td className="tabular">{pct(h.rate)}</td>
                      <td className="tabular">{h.met}</td>
                      <td className="tabular">{h.missed}</td>
                      <td>
                        <div className="flex items-center gap-2">
                          <div className="relative h-2 w-32 rounded-full bg-raised">
                            <div className="absolute inset-y-0 left-0 rounded-full" style={{ width: `${h.longestStreak ? (h.currentStreak / h.longestStreak) * 100 : 0}%`, background: h.color }} />
                          </div>
                          <span className="text-[12.5px] text-ink-2 tabular">{h.currentStreak} / {h.longestStreak} {h.unit}s</span>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </Panel>

          <Panel>
            <PanelHeader title="Day of the week" subtitle="Which days your plan holds up best" />
            <div className="grid grid-cols-7 gap-2 px-5 pb-5 pt-4">
              {Array.from({ length: 7 }, (_, i) => (i + wso) % 7).map((d) => {
                const e = data.dayOfWeek[d]!;
                return (
                  <div key={d} className="text-center">
                    <div className="mx-auto flex h-24 w-full max-w-12 items-end overflow-hidden rounded-[8px] bg-raised">
                      <div className="w-full rounded-[8px] bg-accent" style={{ height: `${(e.rate ?? 0) * 100}%` }} title={`${DAY_SHORT[d]}: ${pct(e.rate)}`} />
                    </div>
                    <p className="mt-1.5 text-[12px] text-ink-3">{DAY_SHORT[d]}</p>
                    <p className="text-[13px] font-medium tabular">{pct(e.rate)}</p>
                  </div>
                );
              })}
            </div>
          </Panel>
        </>
      )}
    </div>
  );
}
