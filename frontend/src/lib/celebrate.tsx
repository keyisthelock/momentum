/**
 * Milestone celebrations. Shown only when the user has celebrations enabled, and only for
 * real events returned by the API (new achievement, streak milestone, level-up). With
 * reduced motion the card appears without confetti or movement.
 */
import { AnimatePresence, motion } from 'motion/react';
import { createContext, type ReactNode, useCallback, useContext, useEffect, useState } from 'react';
import { Icon } from './icons';
import { useSession } from './session';
import type { Rewards } from './types';
import { Button } from '../components/ui';

interface Celebration {
  title: string;
  body: string;
  icon: string;
  tone: 'accent' | 'violet';
}

const Ctx = createContext<(r: Rewards, celebrate: boolean, habitName?: string) => void>(() => undefined);

const PIECES = Array.from({ length: 28 }, (_, i) => ({
  x: (i * 37) % 100,
  delay: (i % 7) * 0.05,
  rot: (i * 53) % 360,
  color: ['var(--m-accent)', 'var(--m-violet)', '#f59e0b', '#0ea5e9'][i % 4],
}));

export function CelebrationProvider({ children }: { children: ReactNode }) {
  const [queue, setQueue] = useState<Celebration[]>([]);
  const { reducedMotion } = useSession();
  const current = queue[0];

  const push = useCallback((r: Rewards, celebrate: boolean, habitName?: string) => {
    if (!celebrate) return;
    const items: Celebration[] = [];
    if (r.milestone) {
      items.push({
        title: `${r.milestone.streak}-${r.milestone.unit} streak`,
        body: `${habitName ?? 'This habit'} has held for ${r.milestone.streak} scheduled ${r.milestone.unit}s in a row.`,
        icon: 'sprout',
        tone: 'accent',
      });
    }
    for (const a of r.newAchievements) items.push({ title: a.name, body: `${a.description} +${a.xpReward} XP`, icon: a.icon, tone: 'violet' });
    if (r.leveledUp) items.push({ title: `Level ${r.level}`, body: 'Steady progress adds up.', icon: 'mountain', tone: 'violet' });
    if (items.length) setQueue((q) => [...q, ...items]);
  }, []);

  useEffect(() => {
    if (!current) return;
    const t = setTimeout(() => setQueue((q) => q.slice(1)), 5200);
    return () => clearTimeout(t);
  }, [current]);

  return (
    <Ctx.Provider value={push}>
      {children}
      <AnimatePresence>
        {current && (
          <motion.div
            key={current.title}
            className="fixed inset-x-0 top-6 z-[70] flex justify-center px-4"
            initial={{ opacity: 0, y: reducedMotion ? 0 : -16 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, transition: { duration: 0.2 } }}
          >
            {!reducedMotion && (
              <div className="pointer-events-none absolute inset-x-0 top-0 h-64 overflow-hidden" aria-hidden="true">
                {PIECES.map((p, i) => (
                  <motion.span
                    key={i}
                    className="absolute top-0 block h-2.5 w-1.5 rounded-[2px]"
                    style={{ left: `${p.x}%`, background: p.color }}
                    initial={{ y: -20, rotate: p.rot, opacity: 1 }}
                    animate={{ y: 240, rotate: p.rot + 220, opacity: 0 }}
                    transition={{ duration: 1.6, delay: p.delay, ease: 'easeOut' }}
                  />
                ))}
              </div>
            )}
            <div role="status" className="relative flex w-full max-w-md items-center gap-4 rounded-[16px] border border-line bg-surface p-4 shadow-2xl shadow-black/20">
              <div className={`flex h-12 w-12 shrink-0 items-center justify-center rounded-full ${current.tone === 'violet' ? 'bg-violet-soft text-violet' : 'bg-accent-soft text-accent'}`}>
                <Icon name={current.icon} size={22} />
              </div>
              <div className="min-w-0 flex-1">
                <p className="font-display text-[17px] font-semibold">{current.title}</p>
                <p className="text-[13px] text-ink-2">{current.body}</p>
              </div>
              <Button variant="ghost" size="sm" onClick={() => setQueue((q) => q.slice(1))}>
                Close
              </Button>
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </Ctx.Provider>
  );
}

export const useCelebrate = () => useContext(Ctx);
