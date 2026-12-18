import { useSyncExternalStore } from "react";
import { holdReload } from "@/platform-lib/frontend-release";

/**
 * The code editor's unsaved edits, by file, for as long as the tab lives: a file
 * left for another, the panel closed and opened again, or Expand to the Code page, all find their draft again. Each
 * draft remembers the version of the file it was edited from (`baseSha256`), which its save expects: a file that
 * changed on the server meanwhile is a conflict, never overwritten.
 */
export type CodeDraft = { content: string; baseSha256: string };

const drafts = new Map<string, CodeDraft>();
const listeners = new Set<() => void>();
/** Changes with every set, so `useSyncExternalStore` sees a new snapshot. */
let revision = 0;

const branchKey = (projectId: string, branchName: string) => JSON.stringify([projectId, branchName]);
/** A file's key: its branch and its path in the code viewer's form (`/src/app.ts`). */
export const codeDraftKey = (projectId: string, branchName: string, path: string) => JSON.stringify([projectId, branchName, path]);

export function getCodeDraft(key: string): CodeDraft | undefined {
  return drafts.get(key);
}

/** Keeps `draft` for the file, or forgets the file's draft (null): saved, reloaded or discarded. Only a file gaining or
 * losing its draft is news to the listeners (the tree's dots): typing into a draft is not. */
export function setCodeDraft(key: string, draft: CodeDraft | null) {
  const had = drafts.has(key);
  if (draft === null) drafts.delete(key);
  else drafts.set(key, draft);
  if (had === (draft !== null)) return;
  revision++;
  guardPage();
  for (const listener of listeners) listener();
}

/**
 * While any file has unsaved edits, leaving or reloading the page asks first, and a new release doesn't reload the tab
 * by itself, wherever the drafts' editor is (or isn't) shown.
 */
let releaseHold: (() => void) | null = null;
const askBeforeUnload = (event: BeforeUnloadEvent) => {
  event.preventDefault();
  event.returnValue = "";
};
function guardPage() {
  if (typeof window === "undefined") return;
  if (drafts.size > 0 && !releaseHold) {
    releaseHold = holdReload("unsaved");
    window.addEventListener("beforeunload", askBeforeUnload);
  } else if (drafts.size === 0 && releaseHold) {
    releaseHold();
    releaseHold = null;
    window.removeEventListener("beforeunload", askBeforeUnload);
  }
}

/** The paths of a branch's files with unsaved edits. */
export function codeDraftPaths(projectId: string, branchName: string): string[] {
  const prefix = branchKey(projectId, branchName).slice(0, -1);
  const paths: string[] = [];
  for (const key of drafts.keys()) {
    if (!key.startsWith(`${prefix},`)) continue;
    const parsed = JSON.parse(key) as [string, string, string];
    if (parsed[0] === projectId && parsed[1] === branchName) paths.push(parsed[2]);
  }
  return paths.sort();
}

/** Whether any file of any branch has unsaved edits: leaving the page asks first. */
export const hasAnyCodeDraft = () => drafts.size > 0;

/** Forgets every unsaved edit of a branch's files (Discard, when the Code panel closes). */
export function discardCodeDrafts(projectId: string, branchName: string) {
  for (const path of codeDraftPaths(projectId, branchName)) setCodeDraft(codeDraftKey(projectId, branchName, path), null);
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

/** The paths of a branch's files with unsaved edits, followed as they change (the file tree's dots, the Code button's). */
export function useCodeDraftPaths(projectId: string, branchName: string): ReadonlySet<string> {
  const snapshot = useSyncExternalStore(subscribe, () => revision);
  return cachedPaths(snapshot, projectId, branchName);
}

const cache = new Map<string, { revision: number; paths: ReadonlySet<string> }>();
/** A branch's draft paths at `at` (a revision): an unchanged set keeps its identity, so what depends on it doesn't
 * render again for another branch's draft. */
function cachedPaths(at: number, projectId: string, branchName: string): ReadonlySet<string> {
  const scope = branchKey(projectId, branchName);
  const cached = cache.get(scope);
  if (cached && cached.revision === at) return cached.paths;
  const paths = new Set(codeDraftPaths(projectId, branchName));
  const same = cached && cached.paths.size === paths.size && [...paths].every((path) => cached.paths.has(path));
  const kept = same ? cached.paths : paths;
  cache.set(scope, { revision: at, paths: kept });
  return kept;
}
