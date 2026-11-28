import { useCallback, useState } from 'react';
import { ApiError, del, post } from '../../lib/api';
import { useCelebrate } from '../../lib/celebrate';
import { invalidate } from '../../lib/query';
import { useToast } from '../../lib/toast';
import type { Habit, Rewards } from '../../lib/types';

export const DATA_KEYS = ['/dashboard', '/habits', '/completions', '/analytics', '/gamification', '/notifications', '/insights', '/categories'];

export function useHabitActions() {
  const toast = useToast();
  const celebrate = useCelebrate();
  const [pending, setPending] = useState<string | null>(null);

  const log = useCallback(
    async (habit: Pick<Habit, 'id' | 'name'>, body: { date?: string; mode?: 'set' | 'increment'; value?: number; status?: 'done' | 'skipped'; note?: string | null }) => {
      setPending(habit.id);
      try {
        const r = await post<{ habit: Habit; rewards: Rewards; celebrate: boolean }>(`/habits/${habit.id}/completions`, body);
        invalidate(...DATA_KEYS);
        celebrate(r.rewards, r.celebrate, habit.name);
        if (r.rewards.completedChallenges.length) toast({ kind: 'success', message: `Weekly challenge complete: ${r.rewards.completedChallenges[0]!.title}` });
        return r.habit;
      } catch (e) {
        toast({ kind: 'error', message: e instanceof ApiError ? e.message : 'Could not save. Try again.' });
        return null;
      } finally {
        setPending(null);
      }
    },
    [celebrate, toast],
  );

  const undo = useCallback(
    async (habit: Pick<Habit, 'id'>, date: string) => {
      setPending(habit.id);
      try {
        await del(`/habits/${habit.id}/completions/${date}`);
        invalidate(...DATA_KEYS);
      } catch (e) {
        if (!(e instanceof ApiError && e.status === 404)) toast({ kind: 'error', message: e instanceof ApiError ? e.message : 'Could not undo.' });
      } finally {
        setPending(null);
      }
    },
    [toast],
  );

  return { log, undo, pending };
}
