/**
 * What keeps the list's rows from rendering again when nothing they show changed:
 * memoized rows compare their props by identity, so what reaches them keeps its identity while it is unchanged.
 *
 * - `useStableById`: a response's items (sessions, groups, branches), each kept as the object the list had while it
 *   is deep-equal to it. The query's structural sharing does that only within one query key and only by position,
 *   so a session that moves up, a project opened or a page added (another key) would otherwise make every row new.
 * - `useStableCallback`: one function for the list's life that calls the latest one passed, for rows' handlers.
 */
import { replaceEqualDeep } from "@tanstack/react-query";
import { useCallback, useMemo, useRef } from "react";

/** `items`, each replaced by the previous item of the same ID while it is deep-equal to it. */
export function useStableById<T>(items: readonly T[], idOf: (item: T) => string): readonly T[] {
  const previous = useRef(new Map<string, T>());
  return useMemo(() => {
    const kept = new Map<string, T>();
    const result = items.map((item) => {
      const id = idOf(item);
      const before = previous.current.get(id);
      const stable = before === undefined ? item : (replaceEqualDeep(before, item) as T);
      kept.set(id, stable);
      return stable;
    });
    previous.current = kept;
    return result;
    // idOf is the caller's pure function of an item.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [items]);
}

/** A function that keeps its identity and calls the latest `fn` (which runs in event handlers, after a render). */
export function useStableCallback<A extends unknown[], R>(fn: (...args: A) => R): (...args: A) => R {
  const latest = useRef(fn);
  latest.current = fn;
  return useCallback((...args: A) => latest.current(...args), []);
}

/** A value derived from `source` once per source object (`source` objects keep their identity while unchanged). */
export function derivedOnce<S extends object, V>(cache: WeakMap<S, V>, source: S, derive: (source: S) => V): V {
  const known = cache.get(source);
  if (known !== undefined) return known;
  const value = derive(source);
  cache.set(source, value);
  return value;
}
