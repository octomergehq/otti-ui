/**
 * Split or unified diffs on the Git page: one choice for every diff
 * (Changes, a commit, Compare), remembered in this browser and followed by
 * every open diff and tab at once. A diff narrower than `SPLIT_MIN_WIDTH`
 * is unified whatever the choice, and its toggle says so.
 */
import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { Columns2, Rows2 } from "lucide-react";
import { cn } from "@/lib/utils";

export type RepositoryDiffMode = "split" | "unified";

/** The narrowest diff shown split. */
export const SPLIT_MIN_WIDTH = 700;

const STORAGE_KEY = "r5d:diff-view";
const listeners = new Set<() => void>();
/** The choice when the browser keeps no storage (a private window refusing it). */
let unsaved: RepositoryDiffMode | null = null;

function readMode(): RepositoryDiffMode {
  try {
    const stored = localStorage.getItem(STORAGE_KEY);
    if (stored === "split" || stored === "unified") return stored;
  } catch {
    // Storage refused: the choice lasts for this page.
  }
  return unsaved ?? "split";
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  // Another tab's choice.
  const onStorage = (event: StorageEvent) => {
    if (event.key === STORAGE_KEY) listener();
  };
  window.addEventListener("storage", onStorage);
  return () => {
    listeners.delete(listener);
    window.removeEventListener("storage", onStorage);
  };
}

export function setRepositoryDiffMode(mode: RepositoryDiffMode) {
  unsaved = mode;
  try {
    localStorage.setItem(STORAGE_KEY, mode);
  } catch {
    // Kept in `unsaved` for this page.
  }
  for (const listener of listeners) listener();
}

export function useRepositoryDiffMode(): RepositoryDiffMode {
  return useSyncExternalStore(subscribe, readMode, () => "split");
}

/** Split or Unified, for a diff header as wide as its diff. */
export function RepositoryDiffModeToggle({ className }: { className?: string }) {
  const mode = useRepositoryDiffMode();
  const group = useRef<HTMLDivElement>(null);
  // The header's width is the diff's: narrower than SPLIT_MIN_WIDTH, the diff is unified.
  const [room, setRoom] = useState<number | null>(null);
  useEffect(() => {
    const header = group.current?.parentElement;
    if (!header) return;
    const observer = new ResizeObserver(([entry]) => setRoom(entry?.borderBoxSize?.[0]?.inlineSize ?? header.getBoundingClientRect().width));
    observer.observe(header);
    return () => observer.disconnect();
  }, []);
  const splitFits = room === null || room >= SPLIT_MIN_WIDTH;
  const shown = splitFits ? mode : "unified";
  return (
    <div ref={group} className={cn("flex shrink-0 items-center rounded-md bg-muted p-0.5 font-sans", className)} role="group" aria-label="Diff view">
      {(
        [
          ["split", "Split", Columns2],
          ["unified", "Unified", Rows2],
        ] as const
      ).map(([value, label, Icon]) => (
        <button
          key={value}
          type="button"
          aria-pressed={shown === value}
          disabled={value === "split" && !splitFits}
          onClick={() => setRepositoryDiffMode(value)}
          title={
            value === "unified"
              ? "Show the changes in one column"
              : splitFits
                ? "Show the two versions side by side"
                : "Too narrow to show the two versions side by side"
          }
          className={cn(
            "inline-flex h-9 items-center gap-1 rounded px-2 text-[11px] font-medium text-muted-foreground transition-colors hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:pointer-events-none disabled:opacity-50 md:h-6",
            shown === value && "bg-background text-foreground shadow-xs",
          )}
        >
          <Icon className="size-3" aria-hidden="true" />
          {label}
        </button>
      ))}
    </div>
  );
}
