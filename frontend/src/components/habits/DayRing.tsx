/**
 * Today's ring: one arc per habit scheduled today, each in the habit's own colour.
 * Completed arcs are solid; partial measurable progress fills part of its arc;
 * untouched arcs show only the track. The centre states the plain fact: n of m.
 */
import { motion } from 'motion/react';
import type { Habit } from '../../lib/types';

export function DayRing({ habits, size = 196 }: { habits: Habit[]; size?: number }) {
  const stroke = 14;
  const r = (size - stroke) / 2;
  const c = 2 * Math.PI * r;
  const n = Math.max(habits.length, 1);
  const gap = habits.length > 1 ? Math.min(10, c / n / 4) : 0;
  const seg = c / n - gap;
  const done = habits.filter((h) => h.today.done).length;
  const label = habits.length ? `${done} of ${habits.length} habits done today` : 'Nothing scheduled today';

  return (
    <div className="relative" style={{ width: size, height: size }} role="img" aria-label={label}>
      <svg width={size} height={size} className="-rotate-90">
        {habits.length === 0 && <circle cx={size / 2} cy={size / 2} r={r} fill="none" style={{ stroke: 'var(--m-line)' }} strokeWidth={stroke} />}
        {habits.map((h, i) => {
          const progress = h.today.done ? 1 : h.today.weekly ? 0 : Math.min(1, h.today.value / h.today.target);
          const offset = -(i * (seg + gap));
          return (
            <g key={h.id}>
              <circle cx={size / 2} cy={size / 2} r={r} fill="none" style={{ stroke: 'var(--m-line)' }} strokeWidth={stroke} strokeLinecap="round" strokeDasharray={`${seg} ${c - seg}`} strokeDashoffset={offset} />
              <motion.circle
                cx={size / 2}
                cy={size / 2}
                r={r}
                fill="none"
                style={{ stroke: h.color }}
                strokeWidth={stroke}
                strokeLinecap="round"
                strokeDashoffset={offset}
                initial={false}
                animate={{ strokeDasharray: `${Math.max(0.001, seg * progress)} ${c}`, opacity: progress > 0 ? 1 : 0 }}
                transition={{ duration: 0.6, ease: [0.22, 1, 0.36, 1] }}
              />
            </g>
          );
        })}
      </svg>
      <div className="absolute inset-0 flex flex-col items-center justify-center text-center">
        <span className="font-display text-[40px] font-semibold leading-none tabular">
          {done}
          <span className="text-ink-3">/{habits.length}</span>
        </span>
        <span className="mt-1 text-[13px] text-ink-3">{habits.length ? 'done today' : 'rest day'}</span>
      </div>
    </div>
  );
}
