import { Pause, Play, RotateCcw, Square } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { HourglassArt } from '../components/ui/illustrations';
import { Button, EmptyState, Field, PageHeader, Panel, PanelHeader, ProgressRing, Segmented, Select } from '../components/ui';
import { DATA_KEYS } from '../components/habits/useHabitActions';
import { ApiError, post } from '../lib/api';
import { useCelebrate } from '../lib/celebrate';
import { fmtDate } from '../lib/format';
import { invalidate, useQuery } from '../lib/query';
import { useSession } from '../lib/session';
import { useToast } from '../lib/toast';
import type { FocusSession, Habit, Paged, Rewards } from '../lib/types';

type Phase = 'idle' | 'focus' | 'paused' | 'break';

function mmss(s: number) {
  const m = Math.floor(s / 60);
  return `${String(m).padStart(2, '0')}:${String(Math.floor(s % 60)).padStart(2, '0')}`;
}

export default function Focus() {
  const { preferences } = useSession();
  const focusMin = preferences?.pomodoroFocusMinutes ?? 25;
  const breakMin = preferences?.pomodoroBreakMinutes ?? 5;
  const [mode, setMode] = useState<'pomodoro' | 'custom'>('pomodoro');
  const [custom, setCustom] = useState(50);
  const [habitId, setHabitId] = useState('');
  const [phase, setPhase] = useState<Phase>('idle');
  const [elapsed, setElapsed] = useState(0);
  const [session, setSession] = useState<FocusSession | null>(null);
  const tick = useRef<number | null>(null);
  const lastTs = useRef<number>(0);
  const toast = useToast();
  const celebrate = useCelebrate();
  const { data: habits } = useQuery<{ items: Habit[] }>('/habits?status=active');
  const { data: history } = useQuery<Paged<FocusSession>>('/focus-sessions?page=1&pageSize=10');
  const planned = (mode === 'pomodoro' ? focusMin : custom) * 60;
  const total = phase === 'break' ? breakMin * 60 : planned;
  const remaining = Math.max(0, total - elapsed);

  // Wall-clock based ticking stays accurate even if the tab is throttled.
  useEffect(() => {
    if (phase !== 'focus' && phase !== 'break') return;
    lastTs.current = performance.now();
    tick.current = window.setInterval(() => {
      const now = performance.now();
      setElapsed((e) => e + (now - lastTs.current) / 1000);
      lastTs.current = now;
    }, 250);
    return () => {
      if (tick.current) clearInterval(tick.current);
    };
  }, [phase]);

  useEffect(() => {
    document.title = phase === 'focus' || phase === 'break' ? `${mmss(remaining)} · ${phase === 'focus' ? 'Focus' : 'Break'} · Momentum` : 'Focus · Momentum';
  }, [remaining, phase]);

  async function finish(status: 'completed' | 'cancelled') {
    if (!session) return;
    const actual = Math.round(elapsed);
    setSession(null);
    try {
      const r = await post<{ session: FocusSession; rewards: Rewards }>(`/focus-sessions/${session.id}/finish`, { status, actualSeconds: actual });
      invalidate(...DATA_KEYS, '/focus-sessions');
      if (status === 'completed') {
        celebrate(r.rewards, preferences?.celebrationsEnabled ?? true);
        toast({ kind: 'success', message: `Focus session saved — ${Math.round(actual / 60)} minutes${r.rewards.xpGained ? `, +${r.rewards.xpGained} XP` : ''}.` });
      }
    } catch (e) {
      toast({ kind: 'error', message: e instanceof ApiError ? e.message : 'Could not save the session.' });
    }
  }

  useEffect(() => {
    if (remaining > 0) return;
    if (phase === 'focus') {
      void finish('completed');
      if (mode === 'pomodoro') {
        setElapsed(0);
        setPhase('break');
      } else setPhase('idle');
    } else if (phase === 'break') {
      setElapsed(0);
      setPhase('idle');
      toast({ kind: 'info', message: 'Break over. Ready for another round?' });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [remaining, phase]);

  async function start() {
    try {
      const s = await post<FocusSession>('/focus-sessions', { mode, plannedMinutes: planned / 60, habitId: habitId || null });
      setSession(s);
      setElapsed(0);
      setPhase('focus');
    } catch (e) {
      toast({ kind: 'error', message: e instanceof ApiError ? e.message : 'Could not start a session.' });
    }
  }

  const durationHabits = habits?.items.filter((h) => h.type === 'duration') ?? [];
  const running = phase === 'focus' || phase === 'paused';

  return (
    <div className="space-y-6">
      <PageHeader title="Focus" description="A timer for deep work. Link it to a time-based habit and the minutes are logged for you." />
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-[1.3fr_1fr]">
        <Panel className="flex flex-col items-center px-6 py-8">
          <ProgressRing value={total ? elapsed / total : 0} size={240} stroke={12} color={phase === 'break' ? 'var(--m-violet)' : 'var(--m-accent)'} label={`${mmss(remaining)} remaining`}>
            <div className="text-center">
              <p className="font-display text-[52px] font-semibold leading-none tabular" aria-live="off">{mmss(remaining)}</p>
              <p className="mt-2 text-[13px] text-ink-3">{phase === 'break' ? 'Break' : phase === 'paused' ? 'Paused' : phase === 'focus' ? 'Focusing' : 'Ready'}</p>
            </div>
          </ProgressRing>
          <div className="mt-8 flex flex-wrap justify-center gap-2">
            {phase === 'idle' && <Button size="lg" icon={<Play size={17} />} onClick={start}>Start focusing</Button>}
            {phase === 'focus' && <Button size="lg" variant="secondary" icon={<Pause size={17} />} onClick={() => setPhase('paused')}>Pause</Button>}
            {phase === 'paused' && <Button size="lg" icon={<Play size={17} />} onClick={() => setPhase('focus')}>Resume</Button>}
            {running && (
              <>
                <Button size="lg" variant="secondary" icon={<Square size={15} />} onClick={() => { void finish(elapsed >= 60 ? 'completed' : 'cancelled'); setPhase('idle'); setElapsed(0); }}>
                  Finish early
                </Button>
                <Button size="lg" variant="ghost" icon={<RotateCcw size={15} />} onClick={() => { void finish('cancelled'); setPhase('idle'); setElapsed(0); }}>
                  Discard
                </Button>
              </>
            )}
            {phase === 'break' && <Button size="lg" variant="secondary" onClick={() => { setPhase('idle'); setElapsed(0); }}>Skip break</Button>}
          </div>
        </Panel>

        <div className="space-y-6">
          <Panel className="space-y-4 p-5">
            <Segmented label="Timer type" value={mode} onChange={(m) => phase === 'idle' && setMode(m)} options={[{ value: 'pomodoro', label: `Pomodoro ${focusMin}/${breakMin}` }, { value: 'custom', label: 'Custom' }]} />
            {mode === 'custom' && (
              <Field label={`Length: ${custom} minutes`} id="custom-len">
                <input id="custom-len" type="range" min={5} max={180} step={5} value={custom} disabled={phase !== 'idle'} onChange={(e) => setCustom(Number(e.target.value))} className="w-full" />
              </Field>
            )}
            <Field label="Count towards a habit" id="focus-habit" hint={durationHabits.length ? 'Completed minutes are added to this habit for today.' : 'Create a time-based habit (e.g. “Study 2 hours”) to link sessions to it.'}>
              <Select id="focus-habit" value={habitId} disabled={phase !== 'idle'} onChange={(e) => setHabitId(e.target.value)}>
                <option value="">Don’t link</option>
                {durationHabits.map((h) => <option key={h.id} value={h.id}>{h.name}</option>)}
              </Select>
            </Field>
            <p className="text-[12.5px] text-ink-3">Change the Pomodoro lengths in Settings.</p>
          </Panel>
          <Panel>
            <PanelHeader title="Recent sessions" subtitle={history ? `${history.total} in total` : undefined} />
            {history && history.items.length === 0 ? (
              <EmptyState illustration={<HourglassArt />} title="No sessions yet" body="Your completed focus sessions will be listed here." />
            ) : (
              <ul className="divide-y divide-line px-5 pb-3 pt-2 text-[14px]">
                {history?.items.map((s) => (
                  <li key={s.id} className="flex justify-between py-2.5">
                    <span>{fmtDate(s.date, { weekday: 'short', month: 'short', day: 'numeric' })}</span>
                    <span className={s.status === 'completed' ? 'tabular text-ink' : 'tabular text-ink-3'}>{s.status === 'completed' ? `${Math.round(s.actualSeconds / 60)} min` : s.status}</span>
                  </li>
                ))}
              </ul>
            )}
          </Panel>
        </div>
      </div>
    </div>
  );
}
