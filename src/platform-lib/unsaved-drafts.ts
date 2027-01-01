import { holdReload } from "./frontend-release";

/**
 * Guards an editor's unsaved drafts for as long as the tab lives: while there are any, leaving or reloading the page asks
 * first, and a new release doesn't reload the tab by itself, wherever their editor is (or isn't) shown. Call the returned
 * function when a draft came or went.
 */
export function guardDrafts(drafts: ReadonlyMap<string, unknown>): () => void {
  let releaseHold: (() => void) | null = null;
  // One function for each editor's drafts: a page keeps the same listener only once.
  const askBeforeUnload = (event: BeforeUnloadEvent) => {
    event.preventDefault();
    event.returnValue = "";
  };
  return () => {
    if (typeof window === "undefined") return;
    if (drafts.size > 0 && !releaseHold) {
      releaseHold = holdReload("unsaved");
      window.addEventListener("beforeunload", askBeforeUnload);
    } else if (drafts.size === 0 && releaseHold) {
      releaseHold();
      releaseHold = null;
      window.removeEventListener("beforeunload", askBeforeUnload);
    }
  };
}
