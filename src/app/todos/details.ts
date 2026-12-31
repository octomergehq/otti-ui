/**
 * The details of to-dos in the app: whose are unfolded, and the to-do that was selected in Needs you, which its chat then shows
 * with its details unfolded. For the list over a chat's message box and the To-dos tab of its sidebar alike, while the app is open.
 */
import { useSyncExternalStore } from "react";

/** What somebody folded or unfolded, by the to-do's ID. */
let chosen: ReadonlyMap<string, boolean> = new Map();
let selected: string | null = null;
const listeners = new Set<() => void>();
const changed = () => listeners.forEach((listener) => listener());
function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => void listeners.delete(listener);
}

/** Whether a to-do's details show; `byItself`, where nobody folded or unfolded them. */
export const useUnfolded = (id: string, byItself: boolean) => useSyncExternalStore(subscribe, () => chosen.get(id) ?? byItself);
export function unfold(id: string, open: boolean) {
  chosen = new Map(chosen).set(id, open);
  changed();
}

/** Selects a to-do in Needs you, whose link opens its chat. */
export function selectTodo(id: string) {
  selected = id;
  unfold(id, true);
}
/** The one selected, until its chat shows it (`selectedShown`). */
export const useSelectedTodo = () => useSyncExternalStore(subscribe, () => selected);
export function selectedShown(id: string) {
  if (selected !== id) return;
  selected = null;
  changed();
}
