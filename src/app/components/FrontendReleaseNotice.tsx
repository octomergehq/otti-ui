import { RefreshCw } from "lucide-react";
import { Button } from "@/components/ui/button";
import { useFrontendRelease } from "@/platform-hooks/use-frontend-release";
import type { ReloadBlocker } from "@/platform-lib/frontend-release";

/** When an automatic reload is waiting for work in flight, say for what. */
function waitingFor(blockedBy: ReloadBlocker[]): string | null {
  if (blockedBy.includes("unsaved")) return "Save your changes to update.";
  if (blockedBy.includes("sending")) return "Updates after your message is sent.";
  if (blockedBy.includes("uploading")) return "Updates after the upload.";
  if (blockedBy.includes("responding")) return "Updates when the response finishes.";
  return null;
}

/**
 * The quiet notice for a tab whose bundle is no longer the live one, or
 * whose page was served before a restore of the database: what it shows was
 * taken back. The tab reloads by itself at the next safe point; this offers it
 * sooner.
 */
export function FrontendReleaseNotice() {
  const { state, reloadNow } = useFrontendRelease();
  if (state.status !== "available") return null;
  const hint = state.automatic ? waitingFor(state.blockedBy) : null;
  const title = state.restored ? "Restored from a backup." : state.revision === null ? "Part of this page did not load." : "New version available.";
  return (
    // Centred over the page, which keeps its scrollbar's place.
    <div
      role="status"
      className="fixed left-[calc(50%-var(--scrollbar-compensation)/2)] top-14 z-40 flex max-w-[calc(100vw-2rem)] -translate-x-1/2 items-center gap-3 rounded-full border bg-background/95 py-1 pl-4 pr-1 text-xs shadow-sm backdrop-blur"
    >
      <span className="min-w-0">
        <span className="font-medium">{title}</span>
        {hint && <span className="ml-1 hidden text-muted-foreground sm:inline">{hint}</span>}
      </span>
      <Button type="button" size="xs" variant="secondary" className="rounded-full" onClick={reloadNow}>
        <RefreshCw aria-hidden />
        Reload
      </Button>
    </div>
  );
}
