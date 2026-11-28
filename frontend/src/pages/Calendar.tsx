import { ChevronLeft, ChevronRight } from 'lucide-react';
import { useMemo, useState } from 'react';
import { MonthCalendar } from '../components/charts/MonthCalendar';
import { useHabitActions } from '../components/habits/useHabitActions';
import { Button, PageHeader, Panel, PanelHeader, Skeleton } from '../components/ui';
import { fmtDate, parseDate } from '../lib/format';
import { Icon } from '../lib/icons';
import { useQuery } from '../lib/query';
import { useSession } from '../lib/session';
import type { Habit, Heatmap } from '../lib/types';

function shiftMonth(m: string, n: number) {
  const d = parseDate(`${m}-01`);
  d.setUTCMonth(d.getUTCMonth() + n);
  return d.toISOString().slice(0, 7);
}

export default function CalendarPage() {
  const { preferences } = useSession();
  const { data: heat } = useQuery<Heatmap>('/analytics/heatmap');
  const today = heat?.to ?? new Date().toISOString().slice(0, 10);
  const [month, setMonth] = useState<string | null>(null);
  const m = month ?? today.slice(0, 7);
  const [selected, setSelected] = useState<string | null>(null);
  const day = selected ?? today;
  const { data: habits } = useQuery<{ items: Habit[] }>('/habits');
  const { log, undo, pending } = useHabitActions();
  const { data: records } = useQuery<{ items: { habitId: string; date: string; value: number; status: 'done' | 'skipped' }[] }>(`/completions?from=${day}&to=${day}`);
  const minMonth = useMemo(() => heat?.from.slice(0, 7) ?? '2000-01', [heat]);

  return (
    <div>
      <PageHeader title="Calendar" description="Each ring shows how much of that day’s plan you completed. Pick a day to review or correct it." />
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-[1.2fr_1fr]">
        <Panel>
          <PanelHeader
            title={fmtDate(`${m}-01`, { month: 'long', year: 'numeric' })}
            action={
              <div className="flex gap-1">
                <Button variant="ghost" size="sm" aria-label="Previous month" disabled={m <= minMonth} onClick={() => setMonth(shiftMonth(m, -1))}><ChevronLeft size={16} /></Button>
                <Button variant="ghost" size="sm" aria-label="Next month" disabled={m >= today.slice(0, 7)} onClick={() => setMonth(shiftMonth(m, 1))}><ChevronRight size={16} /></Button>
              </div>
            }
          />
          <div className="px-5 pb-5 pt-4">
            {heat ? <MonthCalendar month={m} today={today} days={heat.days} weekStartsOn={preferences?.weekStartsOn ?? 1} onSelect={(d) => d <= today && setSelected(d)} selected={day} /> : <Skeleton className="h-72" />}
          </div>
        </Panel>
        <Panel>
          <PanelHeader title={fmtDate(day, { weekday: 'long', month: 'long', day: 'numeric' })} subtitle={day === today ? 'Today' : 'Tap a habit to log or clear this day'} />
          <ul className="divide-y divide-line px-5 pb-3 pt-2">
            {!habits || !records ? (
              <Skeleton className="my-3 h-32" />
            ) : (
              habits.items
                .filter((h) => h.status !== 'archived' && h.startDate <= day)
                .map((h) => {
                  const r = records.items.find((x) => x.habitId === h.id);
                  const measurable = h.type === 'numeric' || h.type === 'duration';
                  const done = r?.status === 'done' && (measurable ? r.value >= h.targetValue : r.value > 0);
                  const scheduled = h.schedule.frequency !== 'custom' || h.schedule.days.includes(parseDate(day).getUTCDay());
                  return (
                    <li key={h.id} className="flex items-center gap-3 py-2.5">
                      <span style={{ color: h.color }}><Icon name={h.icon} size={17} /></span>
                      <span className="flex-1 text-[14px]">
                        {h.name}
                        {!scheduled && !done && <span className="ml-2 text-[12px] text-ink-3">not scheduled</span>}
                        {r?.status === 'skipped' && <span className="ml-2 text-[12px] text-ink-3">skipped</span>}
                        {measurable && r?.status === 'done' && <span className="ml-2 text-[12px] text-ink-3 tabular">{r.value}/{h.targetValue}</span>}
                      </span>
                      <Button
                        size="sm"
                        variant={done ? 'primary' : 'secondary'}
                        disabled={pending === h.id}
                        onClick={() => (done ? undo(h, day) : log(h, { date: day, mode: 'set', value: h.type === 'numeric' || h.type === 'duration' ? h.targetValue : 1 }))}
                        aria-pressed={done}
                      >
                        {done ? 'Done' : 'Log'}
                      </Button>
                    </li>
                  );
                })
            )}
          </ul>
        </Panel>
      </div>
    </div>
  );
}
