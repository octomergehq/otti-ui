import { useSyncExternalStore } from "react";

/**
 * Which commands the reader opened or folded in Commands, by run: a running command shows open and a finished one
 * folded until the reader chooses otherwise, and the choice holds for that command, also after it ends. Kept in this
 * browser (every tab follows at once), the newest `KEPT` choices; without browser storage they last for the page.
 */
const KEY = "r5d:chat-sidebar-commands-open";
const KEPT = 200;

export type OpenChoices = ReadonlyMap<string, boolean>;

const NONE: OpenChoices = new Map();
const listeners = new Set<() => void>();
/** The choices as last read or made here; null until read (and after another tab changed them). */
let choices: OpenChoices | null = null;

function read(): OpenChoices {
  if (choices) return choices;
  let stored: OpenChoices = NONE;
  try {
    const value: unknown = JSON.parse(localStorage.getItem(KEY) ?? "null");
    if (value && typeof value === "object" && !Array.isArray(value))
      stored = new Map(Object.entries(value).filter((entry): entry is [string, boolean] => typeof entry[1] === "boolean"));
  } catch {
    // Nothing stored, or storage refused: no choices.
  }
  choices = stored;
  return stored;
}

/** Opens or folds a command (`open`), as the reader chose: the newest choice is kept longest. */
export function chooseCommandOpen(runId: string, open: boolean) {
  const next = new Map(read());
  next.delete(runId);
  next.set(runId, open);
  for (const oldest of next.keys()) {
    if (next.size <= KEPT) break;
    next.delete(oldest);
  }
  choices = next;
  try {
    localStorage.setItem(KEY, JSON.stringify(Object.fromEntries(next)));
  } catch {
    // Kept in `choices` for this page.
  }
  for (const listener of listeners) listener();
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  // Another tab's choice replaces what this page read.
  const onStorage = (event: StorageEvent) => {
    if (event.key !== KEY && event.key !== null) return;
    choices = null;
    listener();
  };
  window.addEventListener("storage", onStorage);
  return () => {
    listeners.delete(listener);
    window.removeEventListener("storage", onStorage);
  };
}

/** The reader's choices: `get(runId)` is true for a command they opened, false for one they folded. */
export function useCommandOpenChoices(): OpenChoices {
  return useSyncExternalStore(subscribe, read, () => NONE);
}
