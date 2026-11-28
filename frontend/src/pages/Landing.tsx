import { BarChart3, CalendarCheck2, Check, Lightbulb, Moon, PauseCircle, ShieldCheck, Sun, Trophy } from 'lucide-react';
import { motion } from 'motion/react';
import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { DayRing } from '../components/habits/DayRing';
import { Logo } from '../components/layout/Logo';
import { Button } from '../components/ui';
import { clsx } from '../lib/format';
import { Icon } from '../lib/icons';
import { useSession } from '../lib/session';
import type { Habit } from '../lib/types';

/** Deterministic example year for the hero illustration (clearly labelled as an example). */
function exampleYear() {
  let s = 7;
  const rnd = () => ((s = (s * 16807) % 2147483647) / 2147483647);
  return Array.from({ length: 364 }, (_, i) => {
    const warm = Math.min(1, 0.35 + i / 420);
    const dip = i > 150 && i < 172 ? 0.45 : 0;
    const r = rnd();
    const v = r < warm - dip ? (r < (warm - dip) * 0.55 ? 4 : r < (warm - dip) * 0.8 ? 3 : 2) : r < 0.9 ? 1 : 0;
    return v;
  });
}

function YearField() {
  const { reducedMotion } = useSession();
  const year = useMemo(exampleYear, []);
  return (
    <figure className="w-full">
      <div className="grid w-full grid-flow-col grid-rows-7 gap-[3px]" style={{ gridTemplateColumns: 'repeat(52, minmax(0, 1fr))' }} aria-hidden="true">
        {year.map((v, i) => (
          <motion.span
            key={i}
            className="block aspect-square rounded-[3px]"
            style={{ background: `var(--m-seq-${v})` }}
            initial={reducedMotion ? false : { opacity: 0, scale: 0.4 }}
            animate={{ opacity: 1, scale: 1 }}
            transition={{ delay: reducedMotion ? 0 : Math.floor(i / 7) * 0.018, duration: 0.35, ease: [0.22, 1, 0.36, 1] }}
          />
        ))}
      </div>
      <figcaption className="mt-3 text-[13px] text-ink-3">An example year in Momentum. Each square is a day; brighter means more of that day's plan got done. The pale stretch mid-year is a break — it doesn't erase anything.</figcaption>
    </figure>
  );
}

const PREVIEW: Habit[] = [
  { id: 'p1', name: 'Read 20 pages', icon: 'book-open', color: '#8b5cf6', type: 'boolean', targetValue: 1 },
  { id: 'p2', name: 'Drink water', icon: 'glass-water', color: '#0ea5e9', type: 'numeric', targetValue: 8, unit: 'glasses' },
  { id: 'p3', name: 'Morning without social media', icon: 'phone-off', color: '#ec4899', type: 'negative', targetValue: 1 },
  { id: 'p4', name: 'Exercise', icon: 'dumbbell', color: '#10b981', type: 'weekly_target', targetValue: 1 },
].map((h) => ({
  categoryId: null,
  description: null,
  notes: null,
  status: 'active',
  startDate: '2026-01-01',
  schedule: { frequency: 'daily', days: [], timesPerWeek: null, effectiveFrom: '2026-01-01' },
  reminders: [],
  streak: { current: 0, longest: 0, unit: 'day' },
  today: { scheduledToday: true, value: 0, target: h.type === 'numeric' ? 8 : 1, done: false, skipped: false },
  ...h,
})) as Habit[];

function InteractivePreview() {
  const [values, setValues] = useState<Record<string, number>>({ p2: 5 });
  const habits = PREVIEW.map((h) => {
    const value = values[h.id] ?? 0;
    return { ...h, today: { ...h.today, value, done: value >= h.today.target } };
  });
  const tap = (h: Habit) => setValues((v) => ({ ...v, [h.id]: h.type === 'numeric' ? ((v[h.id] ?? 0) >= 8 ? 0 : (v[h.id] ?? 0) + 1) : v[h.id] ? 0 : 1 }));
  return (
    <div className="rounded-[20px] border border-line bg-surface p-5 shadow-2xl shadow-black/10 sm:p-6">
      <div className="flex items-center justify-between">
        <div>
          <p className="text-[13px] text-ink-3">Saturday</p>
          <p className="font-display text-xl font-semibold">Good morning</p>
        </div>
        <span className="rounded-full bg-raised px-2.5 py-1 text-[12px] text-ink-2">Try it — nothing is saved</span>
      </div>
      <div className="mt-5 grid items-center gap-6 sm:grid-cols-[auto_1fr]">
        <div className="mx-auto">
          <DayRing habits={habits} size={168} />
        </div>
        <ul className="divide-y divide-line">
          {habits.map((h) => (
            <li key={h.id} className="flex items-center gap-3 py-2.5">
              <span className="flex h-9 w-9 items-center justify-center rounded-[10px]" style={{ background: `color-mix(in srgb, ${h.color} 16%, transparent)`, color: h.color }}>
                <Icon name={h.icon} size={17} />
              </span>
              <span className="flex-1 text-[14px]">
                {h.name}
                {h.type === 'numeric' && <span className="ml-1.5 text-ink-3 tabular">{h.today.value}/8</span>}
              </span>
              <button
                onClick={() => tap(h)}
                aria-pressed={h.today.done}
                aria-label={`${h.today.done ? 'Undo' : h.type === 'numeric' ? 'Add a glass to' : 'Complete'} ${h.name}`}
                className={clsx('flex h-8 w-8 items-center justify-center rounded-full border-2 transition-colors', h.today.done ? 'border-transparent text-white' : 'border-line-strong text-transparent hover:border-accent')}
                style={h.today.done ? { background: h.color } : undefined}
              >
                {h.type === 'numeric' && !h.today.done ? <span className="text-[14px] font-semibold text-ink-2">+</span> : <Check size={16} strokeWidth={3} />}
              </button>
            </li>
          ))}
        </ul>
      </div>
    </div>
  );
}

const FEATURES = [
  { icon: CalendarCheck2, title: 'Counts the days you planned', body: 'A Mon–Wed–Fri habit done every Mon, Wed and Fri is a perfect streak. Weekly targets are judged by the week, not the day.' },
  { icon: PauseCircle, title: 'Breaks without penalty', body: 'Pause a habit for a holiday or skip a day when you need rest. Paused and skipped days never break a streak.' },
  { icon: BarChart3, title: 'Analytics from your real data', body: 'An annual heatmap, weekly and monthly consistency, categories and per-habit reports — all calculated from what you logged.' },
  { icon: Lightbulb, title: 'Insights that show their working', body: 'Every suggestion comes with the numbers behind it, like “weekdays 86% vs weekends 41% over 8 weeks.” No data, no claim.' },
  { icon: Trophy, title: 'Gentle gamification', body: 'Experience, levels, achievements and weekly challenges sized to your own plan. Nothing is ever taken away.' },
  { icon: ShieldCheck, title: 'Private by design', body: 'Your habits, journal and mood are visible only to you. Export everything or delete your account at any time.' },
];

const STEPS = [
  { title: 'Plan', body: 'Add a habit and say how you’ll track it: a yes/no, a count, minutes, something to avoid, or a weekly target. Choose its days and a reminder.' },
  { title: 'Check in', body: 'Each day Momentum shows only what’s scheduled. Tap to complete, count up, or start a focus timer that logs minutes for you.' },
  { title: 'Review', body: 'Watch the year fill in. Insights point out patterns — your strongest day, a target that may be too high — so you can adjust.' },
];

function ThemePreview({ dark }: { dark: boolean }) {
  return (
    <div className={clsx(dark && 'dark', 'rounded-[16px] border border-line bg-bg p-4')}>
      <div className="rounded-[12px] border border-line bg-surface p-4">
        <div className="mb-3 flex items-center justify-between">
          <span className="text-[13px] font-semibold text-ink">{dark ? 'Dark' : 'Light'}</span>
          {dark ? <Moon size={15} className="text-ink-3" /> : <Sun size={15} className="text-ink-3" />}
        </div>
        <div className="grid gap-[3px]" style={{ gridTemplateColumns: 'repeat(14, minmax(0, 1fr))' }}>
          {Array.from({ length: 42 }, (_, i) => (
            <span key={i} className="aspect-square rounded-[2px]" style={{ background: `var(--m-seq-${[4, 3, 4, 2, 0, 4, 3, 1, 4, 4, 2, 3, 4, 3][i % 14]})` }} />
          ))}
        </div>
        <div className="mt-3 flex items-center gap-2">
          <span className="h-2 flex-1 rounded-full bg-accent" />
          <span className="h-2 w-10 rounded-full bg-violet" />
          <span className="h-2 w-6 rounded-full bg-line" />
        </div>
      </div>
    </div>
  );
}

export default function Landing() {
  const { status } = useSession();
  const signedIn = status === 'signed-in';
  return (
    <div className="min-h-dvh bg-bg text-ink">
      <header className="sticky top-0 z-30 border-b border-line/70 bg-bg/85 backdrop-blur">
        <nav className="mx-auto flex h-16 max-w-6xl items-center justify-between px-5" aria-label="Site">
          <Link to="/" aria-label="Momentum home">
            <Logo />
          </Link>
          <div className="hidden items-center gap-7 text-[14px] text-ink-2 md:flex">
            <a href="#features" className="hover:text-ink">Features</a>
            <a href="#how" className="hover:text-ink">How it works</a>
            <a href="#themes" className="hover:text-ink">Themes</a>
          </div>
          <div className="flex items-center gap-2">
            {signedIn ? (
              <Link to="/dashboard"><Button size="sm">Open Momentum</Button></Link>
            ) : (
              <>
                <Link to="/login" className="px-3 text-[14px] text-ink-2 hover:text-ink">Sign in</Link>
                <Link to="/register"><Button size="sm">Get started</Button></Link>
              </>
            )}
          </div>
        </nav>
      </header>

      <main>
        <section className="mx-auto max-w-6xl px-5 pb-16 pt-14 sm:pt-20">
          <div className="grid grid-cols-1 gap-12 lg:grid-cols-[1.05fr_1fr] lg:items-center">
            <div>
              <h1 className="font-display text-[44px] font-semibold leading-[1.02] tracking-[-0.035em] sm:text-[64px]">Become better, one day at a time.</h1>
              <p className="mt-5 max-w-[34rem] text-[17px] leading-7 text-ink-2">
                Momentum is a habit tracker that measures what you actually planned. Streaks follow your schedule, breaks don't count against you, and every insight is backed by your own numbers.
              </p>
              <div className="mt-8 flex flex-wrap gap-3">
                <Link to={signedIn ? '/dashboard' : '/register'}><Button size="lg">{signedIn ? 'Go to today' : 'Create a free account'}</Button></Link>
                {!signedIn && <Link to="/login?demo=1"><Button size="lg" variant="secondary">Explore the demo</Button></Link>}
              </div>
            </div>
            <InteractivePreview />
          </div>
          <div className="mt-16">
            <YearField />
          </div>
        </section>

        <section id="features" className="border-t border-line bg-surface/50">
          <div className="mx-auto max-w-6xl px-5 py-20">
            <h2 className="max-w-xl font-display text-[32px] font-semibold leading-tight tracking-[-0.025em]">Built around how habits really work</h2>
            <div className="mt-10 grid gap-x-10 gap-y-9 sm:grid-cols-2 lg:grid-cols-3">
              {FEATURES.map(({ icon: I, title, body }) => (
                <div key={title}>
                  <I size={22} className="text-accent" strokeWidth={1.8} />
                  <h3 className="mt-3 text-[16px] font-semibold">{title}</h3>
                  <p className="mt-1.5 text-[14.5px] leading-6 text-ink-2">{body}</p>
                </div>
              ))}
            </div>
          </div>
        </section>

        <section id="how" className="mx-auto max-w-6xl px-5 py-20">
          <h2 className="font-display text-[32px] font-semibold tracking-[-0.025em]">How Momentum works</h2>
          <ol className="mt-10 grid gap-6 md:grid-cols-3">
            {STEPS.map((s, i) => (
              <li key={s.title} className="relative rounded-[16px] border border-line bg-surface p-6">
                <span className="font-display text-[40px] font-semibold leading-none text-accent tabular">{i + 1}</span>
                <h3 className="mt-4 text-[17px] font-semibold">{s.title}</h3>
                <p className="mt-2 text-[14.5px] leading-6 text-ink-2">{s.body}</p>
              </li>
            ))}
          </ol>
        </section>

        <section id="themes" className="border-t border-line">
          <div className="mx-auto grid max-w-6xl gap-10 px-5 py-20 lg:grid-cols-[1fr_1.4fr] lg:items-center">
            <div>
              <h2 className="font-display text-[32px] font-semibold tracking-[-0.025em]">Easy on the eyes, day or night</h2>
              <p className="mt-3 text-[15px] leading-7 text-ink-2">Momentum follows your system theme or the one you pick. Both themes are tuned for contrast, and motion calms down automatically if you've asked your device to reduce it.</p>
            </div>
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <ThemePreview dark={false} />
              <ThemePreview dark />
            </div>
          </div>
        </section>

        <section className="mx-auto max-w-6xl px-5 pb-24">
          <div className="flex flex-col items-start justify-between gap-6 rounded-[20px] border border-line bg-surface p-8 sm:flex-row sm:items-center sm:p-10">
            <div>
              <h2 className="font-display text-[28px] font-semibold tracking-[-0.02em]">Start with one small habit.</h2>
              <p className="mt-1 text-[15px] text-ink-2">It takes under a minute to set up. You can explore the demo first if you prefer.</p>
            </div>
            <Link to={signedIn ? '/dashboard' : '/register'}><Button size="lg">{signedIn ? 'Open Momentum' : 'Create your account'}</Button></Link>
          </div>
        </section>
      </main>

      <footer className="border-t border-line">
        <div className="mx-auto flex max-w-6xl flex-col gap-6 px-5 py-10 text-[13px] text-ink-3 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-center gap-3">
            <Logo />
          </div>
          <nav className="flex flex-wrap gap-x-6 gap-y-2" aria-label="Footer">
            <a href="#features" className="hover:text-ink">Features</a>
            <a href="#how" className="hover:text-ink">How it works</a>
            <Link to="/login" className="hover:text-ink">Sign in</Link>
            <a href="/api/docs" className="hover:text-ink">API documentation</a>
          </nav>
          <p>Built with React, Express and Microsoft Azure.</p>
        </div>
      </footer>
    </div>
  );
}
