/**
 * A tiny data-fetching layer: cached GETs keyed by path, shared between components,
 * with prefix-based invalidation after mutations. (Deliberately small — no extra dependency.)
 */
import { useCallback, useEffect, useState, useSyncExternalStore } from 'react';
import { ApiError, get } from './api';

interface Entry<T = unknown> {
  data?: T;
  error?: ApiError;
  promise?: Promise<void>;
  stale: boolean;
}

const cache = new Map<string, Entry>();
const subs = new Map<string, Set<() => void>>();

function notify(key: string) {
  subs.get(key)?.forEach((f) => f());
}

function load(key: string) {
  const e = cache.get(key) ?? { stale: true };
  cache.set(key, e);
  if (e.promise) return e.promise;
  e.promise = get<unknown>(key)
    .then((data) => {
      cache.set(key, { data, stale: false });
    })
    .catch((err: unknown) => {
      cache.set(key, { data: e.data, error: err instanceof ApiError ? err : new ApiError(0, 'error', String(err)), stale: false });
    })
    .finally(() => notify(key));
  return e.promise;
}

/** Marks every cached key starting with one of the prefixes as stale and refetches the mounted ones. */
export function invalidate(...prefixes: string[]) {
  for (const key of cache.keys()) {
    if (prefixes.some((p) => key.startsWith(p))) {
      const e = cache.get(key)!;
      cache.set(key, { ...e, stale: true, promise: undefined });
      if (subs.get(key)?.size) void load(key);
    }
  }
}

export function clearCache() {
  cache.clear();
}

/** Seeds the cache (e.g. with a mutation response) without a round-trip. */
export function setQueryData<T>(key: string, updater: (old: T | undefined) => T) {
  const e = cache.get(key) ?? { stale: false };
  cache.set(key, { ...e, data: updater(e.data as T | undefined), error: undefined });
  notify(key);
}

export function useQuery<T>(key: string | null) {
  const subscribe = useCallback(
    (cb: () => void) => {
      if (!key) return () => undefined;
      const set = subs.get(key) ?? new Set();
      set.add(cb);
      subs.set(key, set);
      return () => set.delete(cb);
    },
    [key],
  );
  const snapshot = useSyncExternalStore(subscribe, () => (key ? cache.get(key) : undefined));
  const [, force] = useState(0);
  useEffect(() => {
    if (!key) return;
    const e = cache.get(key);
    if (!e || e.stale) void load(key).then(() => force((n) => n + 1));
  }, [key, snapshot?.stale]);
  const entry = snapshot as Entry<T> | undefined;
  return {
    data: entry?.data,
    error: entry?.error,
    loading: !!key && entry?.data === undefined && !entry?.error,
    refreshing: !!entry?.promise && entry?.data !== undefined,
    reload: () => key && invalidate(key),
  };
}
