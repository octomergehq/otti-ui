import { useCallback, useSyncExternalStore } from "react";

/**
 * A size the reader chose by dragging a pane's edge: kept in this
 * browser and followed at once by every pane showing it, in this tab and
 * others. Without browser storage (a private window refusing it) the choice
 * lasts for the page, as the diff mode's does (repository-diff-mode.tsx).
 */
const listeners = new Map<string, Set<() => void>>();
/** This page's choices: they hold even where storage refuses a write. */
const chosen = new Map<string, number>();

function readStoredSize(key: string): number | null {
  const recent = chosen.get(key);
  if (recent !== undefined) return recent;
  try {
    const stored = localStorage.getItem(key);
    const value = stored?.trim() ? Number(stored) : Number.NaN;
    if (Number.isFinite(value)) return value;
  } catch {
    // Storage refused: nothing stored.
  }
  return null;
}

export function setStoredSize(key: string, value: number) {
  chosen.set(key, value);
  try {
    localStorage.setItem(key, String(value));
  } catch {
    // Kept in `chosen` for this page.
  }
  for (const listener of listeners.get(key) ?? []) listener();
}

/** The size stored under `key`, or null before the reader chose one. */
export function useStoredSize(key: string): number | null {
  const subscribe = useCallback(
    (listener: () => void) => {
      const keyListeners = listeners.get(key) ?? new Set<() => void>();
      listeners.set(key, keyListeners);
      keyListeners.add(listener);
      // Another tab's choice replaces this page's.
      const onStorage = (event: StorageEvent) => {
        if (event.key !== key) return;
        chosen.delete(key);
        listener();
      };
      window.addEventListener("storage", onStorage);
      return () => {
        keyListeners.delete(listener);
        window.removeEventListener("storage", onStorage);
      };
    },
    [key],
  );
  return useSyncExternalStore(
    subscribe,
    () => readStoredSize(key),
    () => null,
  );
}
