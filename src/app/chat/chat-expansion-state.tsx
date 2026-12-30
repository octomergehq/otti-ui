import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useState,
  useSyncExternalStore,
  type Dispatch,
  type ReactNode,
  type SetStateAction,
} from "react";

const ExpansionScopeContext = createContext("chat");
/** Loads the complete bodies behind a history row's summarized panels. */
const ExpansionLoadContext = createContext<(() => void) | null>(null);
const expansionState = new Map<string, boolean>();
/** The disclosures on screen, by key: one opened from outside its row (`openItemDisclosures`) opens there too. */
const expansionListeners = new Map<string, Set<() => void>>();

/**
 * Opens what folds an item's own words, whether its row is on screen or not: a peer agent's message (its disclosure,
 * agent-message-row.tsx) and a long message's start ("Show more", user-message-content.tsx). A link to the item (a
 * search's match, the session table's timeline) shows what it names.
 */
export function openItemDisclosures(itemId: string) {
  for (const local of ["tool-disclosure:peer-message", `user-message:${itemId}`]) {
    const key = `chat:${itemId}:${local}`;
    expansionState.set(key, true);
    for (const listener of expansionListeners.get(key) ?? []) listener();
  }
}

export function ChatExpansionScope({ scope, children }: { scope: string; children: ReactNode }) {
  const parentScope = useContext(ExpansionScopeContext);
  return <ExpansionScopeContext.Provider value={`${parentScope}:${scope}`}>{children}</ExpansionScopeContext.Provider>;
}

/** Expanding any disclosure inside `children` calls `onExpand` (for example to load full tool results). */
export function ChatExpansionLoader({ onExpand, children }: { onExpand: (() => void) | null; children: ReactNode }) {
  return <ExpansionLoadContext.Provider value={onExpand}>{children}</ExpansionLoadContext.Provider>;
}

/** Keeps disclosure state when a virtualized history row unmounts. */
export function useChatExpansion(localKey: string, initiallyExpanded = false): [boolean, Dispatch<SetStateAction<boolean>>] {
  const scope = useContext(ExpansionScopeContext);
  const load = useContext(ExpansionLoadContext);
  const key = `${scope}:${localKey}`;
  const [expanded, setExpandedState] = useState(() => expansionState.get(key) ?? initiallyExpanded);
  const setExpanded = useCallback<Dispatch<SetStateAction<boolean>>>(
    (next) => {
      setExpandedState((current) => {
        const resolved = typeof next === "function" ? next(current) : next;
        expansionState.set(key, resolved);
        return resolved;
      });
    },
    [key],
  );
  // Expanded panels show complete bodies; a windowed history row may hold summaries.
  useEffect(() => {
    if (expanded) load?.();
  }, [expanded, load]);
  // Opened from outside the row (`openItemDisclosures`).
  useEffect(() => {
    const listener = () => setExpandedState(expansionState.get(key) ?? initiallyExpanded);
    let listeners = expansionListeners.get(key);
    if (!listeners) expansionListeners.set(key, (listeners = new Set()));
    listeners.add(listener);
    return () => {
      listeners.delete(listener);
      if (!listeners.size) expansionListeners.delete(key);
    };
  }, [key, initiallyExpanded]);
  return [expanded, setExpanded];
}

/*
 * Transcript disclosures: folded segments, tool rows, thinking and
 * notice rows. They live outside React state so they survive virtualization,
 * and the transcript's row model reads them while it lays out rows.
 *
 * "Expand all tool work" opens every one of them and is remembered per
 * browser. An explicit toggle wins over it until it changes again.
 */
const EXPAND_ALL_STORAGE_KEY = "r5d:transcript:expand-all";
const transcriptOpen = new Map<string, boolean>();
const transcriptListeners = new Set<() => void>();
let transcriptVersion = 0;
let expandAll = readExpandAll();

function readExpandAll(): boolean {
  try {
    return typeof localStorage !== "undefined" && localStorage.getItem(EXPAND_ALL_STORAGE_KEY) === "true";
  } catch {
    return false;
  }
}

function emitTranscript() {
  transcriptVersion++;
  for (const listener of transcriptListeners) listener();
}

function subscribeTranscript(listener: () => void) {
  transcriptListeners.add(listener);
  return () => {
    transcriptListeners.delete(listener);
  };
}

/** Changes whenever a transcript disclosure or "Expand all tool work" changes. */
export function useTranscriptDisclosureVersion(): number {
  return useSyncExternalStore(subscribeTranscript, () => transcriptVersion, () => transcriptVersion);
}

/** Whether a transcript disclosure is open; explicit choices and Expand all override its default. */
export function isTranscriptOpen(key: string, fallback = false): boolean {
  return transcriptOpen.get(key) ?? (expandAll || fallback);
}

export function setTranscriptOpen(key: string, open: boolean) {
  transcriptOpen.set(key, open);
  emitTranscript();
}

/** A transcript disclosure; keys are scoped by the chat (`TranscriptScope`). */
export function useTranscriptOpen(localKey: string, fallback = false): [boolean, (open: boolean) => void] {
  useTranscriptDisclosureVersion();
  const scope = useContext(TranscriptScopeContext);
  const key = `${scope}:${localKey}`;
  return [isTranscriptOpen(key, fallback), useCallback((open: boolean) => setTranscriptOpen(key, open), [key])];
}

const TranscriptScopeContext = createContext("chat");

/** Scopes transcript disclosures to one chat. */
export function TranscriptScope({ scope, children }: { scope: string; children: ReactNode }) {
  return <TranscriptScopeContext.Provider value={scope}>{children}</TranscriptScopeContext.Provider>;
}

export function useTranscriptScope(): string {
  return useContext(TranscriptScopeContext);
}

const expandAllListeners = new Set<() => void>();

/** Calls `listener` right before "Expand all tool work" changes, with the page still as it was. Returns what ends it. */
export function onBeforeExpandAll(listener: () => void) {
  expandAllListeners.add(listener);
  return () => {
    expandAllListeners.delete(listener);
  };
}

/** "Expand all tool work": opens every segment and row, in every chat of this browser. */
export function useExpandAllToolWork(): [boolean, (next: boolean) => void] {
  useTranscriptDisclosureVersion();
  return [
    expandAll,
    useCallback((next: boolean) => {
      for (const listener of expandAllListeners) listener();
      expandAll = next;
      try {
        if (next) localStorage.setItem(EXPAND_ALL_STORAGE_KEY, "true");
        else localStorage.removeItem(EXPAND_ALL_STORAGE_KEY);
      } catch {
        // Private browsing without storage: the choice holds for this tab.
      }
      // Expand all means all: earlier toggles no longer override it.
      transcriptOpen.clear();
      emitTranscript();
    }, []),
  ];
}
