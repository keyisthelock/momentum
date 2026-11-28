import { Check, Flame, Minus, MoreHorizontal, Plus, SkipForward, Undo2 } from 'lucide-react';
import { motion } from 'motion/react';
import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { clsx, scheduleLabel, streakText, targetLabel } from '../../lib/format';
import { Icon } from '../../lib/icons';
import type { Habit } from '../../lib/types';

interface Props {
  habit: Habit;
  today: string;
  showStreaks: boolean;
  pending: boolean;
  onLog: (body: { mode?: 'set' | 'increment'; value?: number; status?: 'done' | 'skipped' }) => void;
  onUndo: () => void;
}

/** One habit on today's list, with the control that fits its type. */
export function HabitRow({ habit: h, showStreaks, pending, onLog, onUndo }: Props) {
  const [menu, setMenu] = useState(false);
  const menuRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!menu) return;
    const close = (e: MouseEvent) => !menuRef.current?.contains(e.target as Node) && setMenu(false);
    document.addEventListener('mousedown', close);
    return () => document.removeEventListener('mousedown', close);
  }, [menu]);

  const measurable = h.type === 'numeric' || h.type === 'duration';
  const done = h.today.done;
  const meta = [
    targetLabel(h),
    h.today.weekly ? `${h.today.weekly.count} of ${h.today.weekly.required} this week` : scheduleLabel(h.schedule),
  ].filter(Boolean);

  return (
    <li className={clsx('group relative flex items-center gap-3 px-4 py-3 transition-colors sm:px-5', done && 'bg-accent-soft/30')}>
      <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-[12px]" style={{ background: `color-mix(in srgb, ${h.color} 16%, transparent)`, color: h.color }}>
        <Icon name={h.icon} size={19} />
      </span>
      <div className="min-w-0 flex-1">
        <Link to={`/habits/${h.id}`} className={clsx('block truncate text-[15px] font-medium hover:underline', done ? 'text-ink-2' : 'text-ink')}>
          {h.name}
        </Link>
        <p className="mt-0.5 flex flex-wrap items-center gap-x-2 text-[12.5px] text-ink-3">
          {meta.map((m, i) => (
            <span key={i}>{m}</span>
          ))}
          {showStreaks && h.streak.current > 0 && (
            <span className="inline-flex items-center gap-0.5 text-ink-2">
              <Flame size={12} className="text-warn" aria-hidden="true" /> {streakText(h.streak)}
            </span>
          )}
          {h.today.skipped && <span className="text-ink-2">Skipped today</span>}
        </p>
        {measurable && !done && h.today.value > 0 && (
          <div className="mt-2 h-1 w-full max-w-[220px] overflow-hidden rounded-full bg-line">
            <div className="h-full rounded-full" style={{ width: `${Math.min(100, (h.today.value / h.today.target) * 100)}%`, background: h.color }} />
          </div>
        )}
      </div>

      {/* Primary control */}
      {measurable ? (
        <div className="flex items-center gap-1">
          <button
            aria-label={`Remove ${h.type === 'duration' ? '15 minutes' : 'one'} from ${h.name}`}
            disabled={pending || h.today.value <= 0}
            onClick={() => onLog({ mode: 'increment', value: h.type === 'duration' ? -15 : -1 })}
            className="hidden h-9 w-9 items-center justify-center rounded-[10px] border border-line text-ink-2 hover:text-ink disabled:opacity-40 sm:inline-flex"
          >
            <Minus size={16} />
          </button>
          <span className="min-w-[64px] text-center text-[14px] font-medium tabular" aria-live="polite">
            {h.today.value}
            <span className="text-ink-3">/{h.today.target}</span>
          </span>
          <motion.button
            whileTap={{ scale: 0.92 }}
            aria-label={`Add ${h.type === 'duration' ? '15 minutes' : 'one'} to ${h.name}`}
            disabled={pending}
            onClick={() => onLog({ mode: 'increment', value: h.type === 'duration' ? 15 : 1 })}
            className={clsx('inline-flex h-9 min-w-9 items-center justify-center gap-1 rounded-[10px] px-2 text-[13px] font-medium', done ? 'bg-accent text-accent-ink' : 'border border-line text-ink hover:border-accent')}
          >
            {done ? <Check size={16} /> : <Plus size={16} />}
            {h.type === 'duration' && !done && '15m'}
          </motion.button>
        </div>
      ) : (
        <motion.button
          whileTap={{ scale: 0.9 }}
          disabled={pending}
          onClick={() => (done ? onUndo() : onLog({ status: 'done' }))}
          aria-pressed={done}
          aria-label={done ? `Mark ${h.name} as not done` : `Mark ${h.name} as ${h.type === 'negative' ? 'avoided' : 'done'}`}
          className={clsx(
            'inline-flex h-10 w-10 items-center justify-center rounded-full border-2 transition-colors',
            done ? 'border-transparent text-white' : 'border-line-strong text-transparent hover:border-accent hover:text-accent/50',
          )}
          style={done ? { background: h.color } : undefined}
        >
          <Check size={20} strokeWidth={3} />
        </motion.button>
      )}

      {/* Secondary actions */}
      <div className="relative" ref={menuRef}>
        <button aria-label={`More actions for ${h.name}`} aria-expanded={menu} onClick={() => setMenu((m) => !m)} className="rounded-md p-1.5 text-ink-3 hover:bg-raised hover:text-ink">
          <MoreHorizontal size={18} />
        </button>
        {menu && (
          <div role="menu" className="absolute right-0 top-9 z-20 w-48 overflow-hidden rounded-[12px] border border-line bg-surface py-1 text-[14px] shadow-xl shadow-black/15">
            {!h.today.skipped && !done && (
              <button
                role="menuitem"
                className="flex w-full items-center gap-2 px-3 py-2 text-left hover:bg-raised"
                onClick={() => {
                  setMenu(false);
                  onLog({ status: 'skipped' });
                }}
              >
                <SkipForward size={15} /> Skip today (no penalty)
              </button>
            )}
            {(done || h.today.skipped || h.today.value > 0) && (
              <button
                role="menuitem"
                className="flex w-full items-center gap-2 px-3 py-2 text-left hover:bg-raised"
                onClick={() => {
                  setMenu(false);
                  onUndo();
                }}
              >
                <Undo2 size={15} /> Clear today
              </button>
            )}
            <Link role="menuitem" to={`/habits/${h.id}`} className="flex w-full items-center gap-2 px-3 py-2 hover:bg-raised">
              View history
            </Link>
          </div>
        )}
      </div>
    </li>
  );
}
