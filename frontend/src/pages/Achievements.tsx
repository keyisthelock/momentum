import { Lock } from 'lucide-react';
import { ErrorState, PageHeader, Panel, PanelHeader, ProgressBar, ProgressRing, Skeleton } from '../components/ui';
import { clsx, fmtDate } from '../lib/format';
import { Icon } from '../lib/icons';
import { useQuery } from '../lib/query';
import type { Challenge } from '../lib/types';

interface Summary {
  totalXp: number;
  level: number;
  currentLevelXp: number;
  nextLevelXp: number;
  levelProgress: number;
  achievements: { id: string; name: string; description: string; icon: string; tier: string; xpReward: number; earnedAt: string | null; progress: number }[];
  challenges: Challenge[];
  personalRecords: { habitId: string; name: string; color: string; icon: string; longest: number; current: number; unit: string }[];
  xpByReason: { reason: string; total: number }[];
}

const REASON: Record<string, string> = { completion: 'Habits', achievement: 'Achievements', challenge: 'Challenges', focus: 'Focus' };

export default function Achievements() {
  const { data, error, reload } = useQuery<Summary>('/gamification');
  if (error) return <ErrorState message={error.message} onRetry={reload} />;
  if (!data) return <Skeleton className="h-96" />;
  const earned = data.achievements.filter((a) => a.earnedAt).length;

  return (
    <div className="space-y-6">
      <PageHeader title="Achievements" description="Rewards for showing up. Nothing here is ever taken away — breaks included." />

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-[1fr_1.4fr]">
        <Panel className="flex items-center gap-6 p-6">
          <ProgressRing value={data.levelProgress} size={112} stroke={10} color="var(--m-violet)" label={`Level ${data.level}, ${Math.round(data.levelProgress * 100)}% to the next`}>
            <div className="text-center">
              <p className="text-[12px] text-ink-3">Level</p>
              <p className="font-display text-[34px] font-semibold leading-none tabular">{data.level}</p>
            </div>
          </ProgressRing>
          <div className="min-w-0 flex-1">
            <p className="font-display text-[22px] font-semibold tabular">{data.totalXp.toLocaleString()} XP</p>
            <p className="text-[13px] text-ink-3">{(data.nextLevelXp - data.totalXp).toLocaleString()} XP to level {data.level + 1}</p>
            <ul className="mt-4 space-y-1 text-[13px]">
              {data.xpByReason.map((r) => (
                <li key={r.reason} className="flex justify-between text-ink-2"><span>{REASON[r.reason] ?? r.reason}</span><span className="tabular">{r.total.toLocaleString()}</span></li>
              ))}
            </ul>
          </div>
        </Panel>
        <Panel>
          <PanelHeader title="This week’s challenges" subtitle="Sized to your own plan, refreshed every week" />
          <ul className="space-y-4 px-5 pb-5 pt-4">
            {data.challenges.map((c) => (
              <li key={c.id}>
                <div className="mb-1.5 flex items-baseline justify-between gap-3 text-[14px]">
                  <span className={c.completed ? 'text-ink-3 line-through' : ''}>{c.title}</span>
                  <span className="shrink-0 text-[12.5px] text-ink-3 tabular">{c.completed ? `+${c.xpReward} XP earned` : `${c.progress}/${c.target} · ${c.xpReward} XP`}</span>
                </div>
                <ProgressBar value={c.progress / c.target} color={c.completed ? 'var(--m-accent)' : 'var(--m-violet)'} />
              </li>
            ))}
          </ul>
        </Panel>
      </div>

      <section aria-labelledby="badges">
        <h2 id="badges" className="mb-3 text-[15px] font-semibold">Badges <span className="font-normal text-ink-3">· {earned} of {data.achievements.length}</span></h2>
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
          {data.achievements.map((a) => (
            <Panel as="article" key={a.id} className={clsx('p-4', !a.earnedAt && 'bg-transparent')}>
              <div className="flex items-start gap-3">
                <span className={clsx('flex h-11 w-11 shrink-0 items-center justify-center rounded-full', a.earnedAt ? 'bg-violet-soft text-violet' : 'bg-raised text-ink-3')}>
                  {a.earnedAt ? <Icon name={a.icon} size={20} /> : <Lock size={17} />}
                </span>
                <div className="min-w-0">
                  <h3 className="text-[14.5px] font-semibold">{a.name}</h3>
                  <p className="text-[12.5px] leading-5 text-ink-3">{a.description}</p>
                </div>
              </div>
              <div className="mt-3 flex items-center justify-between text-[12px] text-ink-3">
                <span className="capitalize">{a.tier} · {a.xpReward} XP</span>
                {a.earnedAt ? <span>Earned {fmtDate(a.earnedAt.slice(0, 10))}</span> : <span className="tabular">{Math.round(a.progress * 100)}%</span>}
              </div>
              {!a.earnedAt && <ProgressBar value={a.progress} className="mt-2" color="var(--m-violet)" />}
            </Panel>
          ))}
        </div>
      </section>

      <Panel>
        <PanelHeader title="Personal records" subtitle="Longest streak for each habit" />
        {data.personalRecords.length === 0 ? (
          <p className="px-5 pb-5 pt-3 text-[14px] text-ink-3">Your records will appear after your first streak.</p>
        ) : (
          <ul className="divide-y divide-line px-5 pb-2 pt-2">
            {data.personalRecords.map((r) => (
              <li key={r.habitId} className="flex items-center gap-3 py-3">
                <span style={{ color: r.color }}><Icon name={r.icon} size={17} /></span>
                <span className="flex-1 text-[14px]">{r.name}</span>
                <span className="text-[13px] text-ink-2 tabular">{r.longest} {r.unit}s{r.current === r.longest && r.current > 0 ? ' · current' : ''}</span>
              </li>
            ))}
          </ul>
        )}
      </Panel>
    </div>
  );
}
