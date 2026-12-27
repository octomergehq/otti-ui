/**
 * The Archived page's Chats dialogs (ArchivedSessions.tsx): a
 * suggestion's banner and its Review…, which lists what the suggestion names, all checked (nothing is archived by
 * itself), and Delete… of archived sessions.
 */
import { useState, type ReactNode } from "react";
import { Archive, Loader2, Sparkles, Trash2 } from "lucide-react";
import type { client } from "@/api/client";
import { apiErrorMessage } from "@/api/api-error";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { useHeld } from "@/hooks/use-held";
import { PRODUCT_NAME } from "@/app/product-name";
import { deleteChatsInOrder } from "@/app/components/delete-chats";
import { useSidebarPins } from "@/app/components/sidebar-pins";
import type { ArchivedSession } from "../../../contract";
import { formatDay } from "./archive-model";
import { sessionName } from "./archived-session-rows";
import { countChats } from "@/app/chat-counts";
import { quoted, refreshAfterSessionArchive } from "./session-archive-model";

/** A team's archive of the user's own live sessions, as the Archived page's suggestions name it. */
type TeamSuggestion = Awaited<ReturnType<typeof client.getArchivedSessions>>["payload"]["suggestions"]["teams"][number];

/** A suggestion (never acted on by itself), with its Review…. */
export function SuggestionBanner({ children, review, onReview }: { children: ReactNode; review: string; onReview: () => void }) {
  return (
    <div className="flex flex-wrap items-center gap-3 rounded-lg border border-cyan-600/25 bg-cyan-600/[0.045] px-4 py-3 text-sm dark:border-cyan-400/25 dark:bg-cyan-400/[0.06]">
      <Sparkles aria-hidden className="size-4 shrink-0 text-cyan-700 dark:text-cyan-400" />
      <p className="min-w-0 flex-1">{children}</p>
      <Button variant="outline" size="sm" onClick={onReview}>
        {review}
      </Button>
    </div>
  );
}

/** One item a Review… lists: its name, what leads its line (a teammate's initial), and where it is. */
export type ReviewItem = { id: string; name: string; lead?: ReactNode; detail: string };

/**
 * Review… (a suggestion is never acted on by itself): what it suggests, all checked, so that one click acts on them
 * after a look.
 */
export function ReviewDialog({
  checkLabel,
  confirm,
  onClose,
  onConfirm,
  ...suggested
}: {
  title: string;
  description: ReactNode;
  items: readonly ReviewItem[];
  checkLabel: (name: string) => string;
  confirm: (count: number) => string;
  onClose: () => void;
  onConfirm: (ids: readonly string[]) => Promise<void>;
}) {
  const [running, setRunning] = useState(false);
  // What was confirmed, while it is archived: 100 at a time, and what is archived leaves the suggestion.
  const { title, description, items } = useHeld(suggested, running);
  const [checked, setChecked] = useState<ReadonlySet<string>>(() => new Set(items.map((item) => item.id)));
  const chosen = items.filter((item) => checked.has(item.id));
  const all = chosen.length === items.length;
  return (
    <Dialog open onOpenChange={(next) => !next && !running && onClose()}>
      <DialogContent className="max-h-[90dvh] overflow-y-auto sm:max-w-xl">
        <DialogHeader>
          <DialogTitle>{title}</DialogTitle>
          <DialogDescription>{description}</DialogDescription>
        </DialogHeader>
        <div className="flex items-center gap-2 px-1">
          <Checkbox
            checked={all ? true : chosen.length ? "indeterminate" : false}
            onCheckedChange={() => setChecked(all ? new Set() : new Set(items.map((item) => item.id)))}
            aria-label={all ? "Uncheck all" : "Check all"}
          />
          <span className="text-xs text-muted-foreground">{countChats(chosen.length)} checked</span>
        </div>
        <ul className="max-h-[50dvh] divide-y overflow-y-auto rounded-md border text-sm">
          {items.map((item) => (
            <li key={item.id} className="flex items-center gap-3 px-3 py-2">
              <Checkbox
                checked={checked.has(item.id)}
                onCheckedChange={(value) =>
                  setChecked((previous) => {
                    const next = new Set(previous);
                    if (value === true) next.add(item.id);
                    else next.delete(item.id);
                    return next;
                  })
                }
                aria-label={checkLabel(item.name)}
              />
              <div className="min-w-0 flex-1">
                <p className="flex min-w-0 items-center gap-1.5">
                  <span className="truncate font-medium">{item.name}</span>
                  {item.lead}
                </p>
                <p className="truncate text-xs text-muted-foreground">{item.detail}</p>
              </div>
            </li>
          ))}
        </ul>
        <div className="flex justify-end gap-2">
          <Button variant="outline" disabled={running} onClick={onClose}>
            Cancel
          </Button>
          <Button
            disabled={running || !chosen.length}
            onClick={() => {
              setRunning(true);
              void onConfirm(chosen.map((item) => item.id)).finally(() => setRunning(false));
            }}
          >
            {running ? <Loader2 className="animate-spin" /> : <Archive />}
            {confirm(chosen.length)}
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}

/**
 * Review… of a team's archive of the user's own sessions: a team archive never takes the user's own work out
 * of their lists, so their Archived page suggests archiving it for them too, with their own Archive (it freezes them).
 */
export function TeamSuggestionReview({
  suggestion,
  projectLabel,
  onClose,
  onArchive,
}: {
  suggestion: TeamSuggestion | undefined;
  projectLabel: (projectId: string) => string;
  onClose: () => void;
  onArchive: (sessionIds: readonly string[]) => Promise<void>;
}) {
  if (!suggestion) return null;
  const team = suggestion.team.name;
  const one = suggestion.sessions.length === 1;
  return (
    <ReviewDialog
      title={one ? `Archive the chat ${team} archived?` : `Archive the chats ${team} archived?`}
      description={
        <>
          {team} archived {one ? "this chat of yours" : `these ${suggestion.sessions.length.toLocaleString()} chats of yours`} for the team; your own work stays in your lists until
          you archive it. Archiving takes {one ? "it" : "them"} off your list, read-only, with everything kept; unarchive any of them whenever you like.
        </>
      }
      items={suggestion.sessions.map((session) => ({
        id: session.sessionId,
        name: sessionName(session),
        detail: `${projectLabel(session.projectId)} · ${session.branchName} · Archived for ${team}${session.archivedBy ? ` by ${session.archivedBy.name}` : ""}, ${formatDay(session.archivedAt)}`,
      }))}
      checkLabel={(name) => `Archive ${name}`}
      confirm={(count) => `Archive ${count ? count.toLocaleString() : ""}`}
      onClose={onClose}
      onConfirm={async (ids) => {
        await onArchive(ids);
        onClose();
      }}
    />
  );
}

/** Delete… of archived sessions: erased for good, as Delete chat… does (its sub-agents stay, archived). */
export function DeleteArchivedSessionsDialog({ sessions, onClose, onDeleted }: { sessions: readonly ArchivedSession[]; onClose: () => void; onDeleted: (deleted: ReadonlySet<string>) => void }) {
  const pins = useSidebarPins();
  const [running, setRunning] = useState(false);
  const [progress, setProgress] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [left, setLeft] = useState(sessions);
  const one = left.length === 1;
  const remove = async () => {
    setRunning(true);
    setError(null);
    try {
      const result = await deleteChatsInOrder(
        left.map((session) => ({ sessionId: session.sessionId, projectId: session.target.type === "project" ? session.target.projectId : null })),
        { pins, onProgress: (completed, total) => setProgress(`Deleting ${Math.min(completed + 1, total)} of ${total}…`) },
      );
      void refreshAfterSessionArchive();
      onDeleted(result.deleted);
      if (result.failed.length) {
        setLeft(left.filter((session) => !result.deleted.has(session.sessionId)));
        setError(apiErrorMessage(result.error, `Could not delete ${countChats(result.failed.length)}. You can retry.`));
        return;
      }
      onClose();
    } catch (cause) {
      setError(apiErrorMessage(cause, "Could not delete the chats. Try again."));
    } finally {
      setRunning(false);
      setProgress(null);
    }
  };
  return (
    <Dialog open onOpenChange={(next) => !next && !running && onClose()}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{one ? "Delete chat?" : `Delete ${countChats(left.length)}?`}</DialogTitle>
          <DialogDescription>
            This permanently deletes {one ? quoted(left[0]?.name) : `these ${left.length} archived chats`}: {PRODUCT_NAME} erases {one ? "its" : "their"} messages, tool results,
            images and files within minutes, and your workers delete {one ? "its artifacts folder" : "their artifacts folders"}. {one ? "Its branch stays as it is" : "Their branches stay as they are"}.
            This can't be undone.
          </DialogDescription>
        </DialogHeader>
        {progress ? <p className="text-sm text-muted-foreground">{progress}</p> : null}
        {error ? (
          <p role="alert" className="text-sm text-destructive">
            {error}
          </p>
        ) : null}
        <div className="flex justify-end gap-2">
          <Button variant="outline" disabled={running} onClick={onClose}>
            Cancel
          </Button>
          <Button variant="destructive" disabled={running || !left.length} onClick={() => void remove()}>
            {running ? <Loader2 className="size-4 animate-spin" /> : <Trash2 className="size-4" />}
            {one ? "Delete chat" : `Delete ${left.length}`}
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}
