import { DAY_LETTER, clsx, parseDate } from '../../lib/format';

interface Day {
  date: string;
  met: number;
  scheduled: number;
}

/** A compact month grid: each day shows a filled arc proportional to that day's completion. */
export function MonthCalendar({ month, today, days, weekStartsOn = 1, onSelect, selected }: { month: string; today: string; days: Day[]; weekStartsOn?: 0 | 1; onSelect?: (d: string) => void; selected?: string }) {
  const first = parseDate(`${month}-01`);
  const lead = (first.getUTCDay() - weekStartsOn + 7) % 7;
  const last = new Date(Date.UTC(first.getUTCFullYear(), first.getUTCMonth() + 1, 0)).getUTCDate();
  const byDate = new Map(days.map((d) => [d.date, d]));
  const cells: (string | null)[] = [...Array.from({ length: lead }, () => null), ...Array.from({ length: last }, (_, i) => `${month}-${String(i + 1).padStart(2, '0')}`)];
  const heads = Array.from({ length: 7 }, (_, i) => DAY_LETTER[(i + weekStartsOn) % 7]);

  return (
    <div>
      <div className="grid grid-cols-7 gap-1 text-center text-[11px] text-ink-3" aria-hidden="true">
        {heads.map((h, i) => (
          <span key={i}>{h}</span>
        ))}
      </div>
      <div className="mt-1 grid grid-cols-7 gap-1" role="grid" aria-label="Month">
        {cells.map((d, i) => {
          if (!d) return <span key={`e${i}`} />;
          const info = byDate.get(d);
          const r = info && info.scheduled ? info.met / info.scheduled : info?.met ? 1 : 0;
          const future = d > today;
          const content = (
            <>
              <svg viewBox="0 0 36 36" className="absolute inset-0 h-full w-full -rotate-90" aria-hidden="true">
                <circle cx="18" cy="18" r="15" fill="none" style={{ stroke: 'var(--m-line)' }} strokeWidth="3" opacity={future ? 0.4 : 1} />
                {r > 0 && <circle cx="18" cy="18" r="15" fill="none" style={{ stroke: 'var(--m-accent)' }} strokeWidth="3" strokeLinecap="round" strokeDasharray={`${r * 94.25} 94.25`} />}
              </svg>
              <span className={clsx('relative text-[12px] tabular', d === today ? 'font-semibold text-ink' : future ? 'text-ink-3' : 'text-ink-2')}>{Number(d.slice(8))}</span>
            </>
          );
          const label = `${parseDate(d).toUTCString().slice(0, 11)}: ${info?.scheduled ? `${info.met} of ${info.scheduled} done` : 'nothing scheduled'}`;
          return onSelect ? (
            <button key={d} type="button" onClick={() => onSelect(d)} aria-label={label} aria-pressed={selected === d} className={clsx('relative flex aspect-square items-center justify-center rounded-full', selected === d && 'bg-raised ring-1 ring-line-strong')}>
              {content}
            </button>
          ) : (
            <div key={d} role="gridcell" aria-label={label} className="relative flex aspect-square items-center justify-center" title={label}>
              {content}
            </div>
          );
        })}
      </div>
    </div>
  );
}
