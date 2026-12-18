/**
 * Optimistic changes, saved in order (Settings → Your agents' switches and
 * order). Each key (one host's agents, the order of hosts) shows the value
 * chosen last at once, over the server's. Its saves run one at a time, each
 * sending the latest value, so the server ends with the last choice however
 * fast the person clicks and however the requests interleave with polls.
 *
 * A save that fails while it is still the latest is dropped: the page shows
 * the server's value again (the rollback) and `onError` says what failed. One
 * that a newer choice replaced meanwhile gives way to it silently.
 */
import { useCallback, useEffect, useRef, useState } from "react";

type Entry<T> = { value: T; seq: number; running: boolean };

export function useOptimisticSaves<T>({ save, onError }: { save: (key: string, value: T) => Promise<void>; onError: (key: string, value: T, error: unknown) => void }) {
  const [pending, setPending] = useState<ReadonlyMap<string, T>>(() => new Map());
  const entries = useRef(new Map<string, Entry<T>>());
  // The latest callbacks, so a save under way reports through the page as it is now.
  const latest = useRef({ save, onError });
  useEffect(() => {
    latest.current = { save, onError };
  });

  const settle = useCallback((key: string) => {
    entries.current.delete(key);
    setPending((current) => {
      const next = new Map(current);
      next.delete(key);
      return next;
    });
  }, []);

  const run = useCallback(
    async (key: string) => {
      const entry = entries.current.get(key);
      if (!entry) return;
      entry.running = true;
      const { value, seq } = entry;
      let failure: { error: unknown } | null = null;
      try {
        await latest.current.save(key, value);
      } catch (error) {
        failure = { error };
      }
      if (entry.seq !== seq) {
        // A newer choice came in while this one was saved: save it next.
        void run(key);
        return;
      }
      entry.running = false;
      settle(key);
      if (failure) latest.current.onError(key, value, failure.error);
    },
    [settle],
  );

  /** Shows `value` for `key` at once and saves it after any save of `key` under way. */
  const change = useCallback(
    (key: string, value: T) => {
      const entry = entries.current.get(key);
      if (entry) {
        entry.value = value;
        entry.seq += 1;
      } else entries.current.set(key, { value, seq: 1, running: false });
      setPending((current) => new Map(current).set(key, value));
      if (!entry?.running) void run(key);
    },
    [run],
  );

  return { pending, change };
}
