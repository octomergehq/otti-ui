/**
 * Archiving a session from the app's controls: a conversation, its main session with every sub-agent, leaves its
 * owner's lists, goes quiet and turns read-only until it is unarchived.
 *
 * - `useSessionArchive` archives and unarchives wherever the app offers it (a row's menu and the E key, the chat
 *   header's menu, the session table's selection, the Archived page). A conversation at rest is
 *   archived at once and the toast offers Undo and Show in Archived (Archive branch… for the last live session of a
 *   merged branch); one at work asks first (Stop and archive), once for all of them. The flows are
 *   session-archive-model.ts's.
 * - An archived session's chat shows `ArchivedSessionNotice` where the composer was, and its header
 *   `ArchivedChip`.
 */
import { useMemo, useState } from "react";
import { Archive, ArchiveRestore, Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { useAccount } from "@/app/account-scope";
import { useArchiveDialogs } from "./archive-dialogs";
import { archivedWhen, archiveSessionsFlow, unarchiveSessionsFlow, useOpenHref, type SessionArchiveView } from "./session-archive-model";
import { useCurrentUserId } from "./use-archive";

export type SessionArchiveActions = {
  /** Archives the conversations of these sessions: at once those at rest; those at work after Stop and archive. */
  archive: (sessionIds: readonly string[]) => Promise<void>;
  /** Unarchives them; one whose branch is archived too asks to unarchive both. */
  unarchive: (sessionIds: readonly string[]) => Promise<void>;
};

/**
 * Archive and Unarchive, with their toasts and dialogs. Each is one request (100 sessions at a time): its answer says
 * for each conversation whether it was archived, is at work (nothing changed: Stop and archive asks first), or was
 * refused, and why.
 */
export function useSessionArchive(): SessionArchiveActions {
  const openDialog = useArchiveDialogs();
  const openHref = useOpenHref();
  return useMemo(() => {
    const deps = { openDialog, openHref };
    return { archive: (sessionIds) => archiveSessionsFlow(sessionIds, deps), unarchive: (sessionIds) => unarchiveSessionsFlow(sessionIds, deps) };
  }, [openDialog, openHref]);
}

/**
 * An archived session's chat, in the composer's place: when and by whom, that it's read-only and kept, and
 * Unarchive, which brings the composer back with its draft. Its fill is opaque, as the archived branch's notice's:
 * it docks over the scrolling transcript.
 */
export function ArchivedSessionNotice({ sessionId, archive, className }: { sessionId: string; archive: SessionArchiveView; className?: string }) {
  const userId = useCurrentUserId();
  const { team } = useAccount();
  const { unarchive } = useSessionArchive();
  const [pending, setPending] = useState(false);
  return (
    <div
      role="note"
      className={cn("flex flex-wrap items-center gap-x-3 gap-y-2 rounded-xl border border-border bg-[color-mix(in_oklab,var(--muted)_40%,var(--background))] px-4 py-3 text-sm", className)}
    >
      <Archive aria-hidden className="size-4 shrink-0 text-muted-foreground" />
      <p className="min-w-0 flex-1">
        {archivedWhen(archive, userId)}. <span className="text-muted-foreground">It's read-only and off {team ? "everyone's" : "your"} list; everything in it is kept.</span>
      </p>
      <Button
        size="sm"
        disabled={pending}
        onClick={() => {
          setPending(true);
          void unarchive([sessionId]).finally(() => setPending(false));
        }}
      >
        {pending ? <Loader2 className="animate-spin" /> : <ArchiveRestore />}
        Unarchive
      </Button>
    </div>
  );
}

/** The header's mark of an archived session, next to its name: on the owner's chat, `archive` says when and
 * by whom; on a teammate's view of a session its owner archived (frozen), `title` says it. */
export function ArchivedChip({ archive, title, className }: { archive?: SessionArchiveView; title?: string; className?: string }) {
  const userId = useCurrentUserId();
  const { team } = useAccount();
  return (
    <span
      title={title ?? (archive ? `${archivedWhen(archive, userId)}: read-only and off ${team ? "everyone's" : "your"} list` : undefined)}
      className={cn("inline-flex h-5 shrink-0 items-center gap-1 rounded-md border border-border bg-muted/60 px-1.5 text-[11px] font-medium leading-none text-muted-foreground", className)}
    >
      <Archive aria-hidden className="size-3" />
      Archived
    </span>
  );
}
