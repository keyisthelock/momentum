/**
 * GitHub-style annual heatmap. Colour encodes the share of scheduled habits completed
 * that day (sequential, one hue). Days with nothing scheduled stay on the base step.
 * Each cell has a hover/focus tooltip; the grid is also summarised for screen readers.
 */
import { useEffect, useMemo, useRef, useState } from 'react';
import { DAY_LETTER, fmtDate, parseDate } from '../../lib/format';

interface Day {
  date: string;
  met: number;
  scheduled: number;
  rate: number | null;
}

const CELL = 12;
const GAP = 3;

function step(d: Day): number {
  if (!d.scheduled || d.met === 0) return 0;
  const r = d.met / d.scheduled;
  if (r < 0.34) return 1;
  if (r < 0.67) return 2;
  if (r < 1) return 3;
  return 4;
}

export function Heatmap({ days, weekStartsOn = 1 }: { days: Day[]; weekStartsOn?: 0 | 1 }) {
  const [hover, setHover] = useState<{ d: Day; x: number; y: number } | null>(null);
  const scroller = useRef<HTMLDivElement>(null);
  // On narrow screens, start scrolled to the most recent weeks.
  useEffect(() => {
    if (scroller.current) scroller.current.scrollLeft = scroller.current.scrollWidth;
  }, [days.length]);
  const { weeks, months } = useMemo(() => {
    const weeks: (Day | null)[][] = [];
    let week: (Day | null)[] = [];
    if (days.length) {
      const first = parseDate(days[0]!.date).getUTCDay();
      const lead = (first - weekStartsOn + 7) % 7;
      week = Array.from({ length: lead }, () => null);
    }
    for (const d of days) {
      week.push(d);
      if (week.length === 7) (weeks.push(week), (week = []));
    }
    if (week.length) weeks.push([...week, ...Array.from({ length: 7 - week.length }, () => null)]);
    const months: { label: string; col: number }[] = [];
    weeks.forEach((w, i) => {
      const firstOfMonth = w.find((d) => d && d.date.endsWith('-01'));
      if (firstOfMonth) months.push({ label: fmtDate(firstOfMonth.date, { month: 'short' }), col: i });
    });
    return { weeks, months };
  }, [days, weekStartsOn]);

  const width = weeks.length * (CELL + GAP) + 24;
  const height = 7 * (CELL + GAP) + 20;
  const active = days.filter((d) => d.met > 0).length;
  const dayLabels = Array.from({ length: 7 }, (_, i) => DAY_LETTER[(i + weekStartsOn) % 7]);

  return (
    <div className="relative">
      <p className="sr-only">
        {active} active days out of {days.length} between {days[0] && fmtDate(days[0].date, { month: 'long', day: 'numeric', year: 'numeric' })} and{' '}
        {days.at(-1) && fmtDate(days.at(-1)!.date, { month: 'long', day: 'numeric', year: 'numeric' })}.
      </p>
      <div ref={scroller} className="overflow-x-auto pb-1" onMouseLeave={() => setHover(null)}>
        <svg width={width} height={height} role="grid" aria-label="Habit completion heatmap" className="block">
          {months.map((m) => (
            <text key={`${m.label}-${m.col}`} x={24 + m.col * (CELL + GAP)} y={10} className="fill-ink-3 text-[11px]">
              {m.label}
            </text>
          ))}
          {dayLabels.map((l, i) =>
            i % 2 === 1 ? (
              <text key={i} x={0} y={20 + i * (CELL + GAP) + CELL - 2} className="fill-ink-3 text-[10px]">
                {l}
              </text>
            ) : null,
          )}
          {weeks.map((w, wi) =>
            w.map((d, di) =>
              d ? (
                <rect
                  key={d.date}
                  x={24 + wi * (CELL + GAP)}
                  y={18 + di * (CELL + GAP)}
                  width={CELL}
                  height={CELL}
                  rx={3}
                  style={{ fill: `var(--m-seq-${step(d)})` }}
                  tabIndex={-1}
                  onMouseEnter={(e) => {
                    const r = (scroller.current!.parentElement as HTMLElement).getBoundingClientRect();
                    const c = e.currentTarget.getBoundingClientRect();
                    setHover({ d, x: c.left - r.left + CELL / 2, y: c.top - r.top });
                  }}
                >
                  <title>{`${fmtDate(d.date, { weekday: 'short', month: 'short', day: 'numeric' })}: ${d.scheduled ? `${d.met} of ${d.scheduled} done` : d.met ? `${d.met} done` : 'nothing scheduled'}`}</title>
                </rect>
              ) : null,
            ),
          )}
        </svg>
      </div>
      {hover && (
        <div className="pointer-events-none absolute z-10 -translate-x-1/2 -translate-y-full rounded-[8px] border border-line bg-surface px-2.5 py-1.5 text-[12px] shadow-lg" style={{ left: hover.x, top: hover.y - 6 }}>
          <span className="font-medium">{fmtDate(hover.d.date, { weekday: 'short', month: 'short', day: 'numeric' })}</span>
          <span className="ml-2 text-ink-2">{hover.d.scheduled ? `${hover.d.met} of ${hover.d.scheduled} done` : 'Nothing scheduled'}</span>
        </div>
      )}
      <div className="mt-2 flex items-center justify-end gap-1.5 text-[11px] text-ink-3" aria-hidden="true">
        Less
        {[0, 1, 2, 3, 4].map((s) => (
          <span key={s} className="inline-block h-[10px] w-[10px] rounded-[3px]" style={{ background: `var(--m-seq-${s})` }} />
        ))}
        More
      </div>
    </div>
  );
}
