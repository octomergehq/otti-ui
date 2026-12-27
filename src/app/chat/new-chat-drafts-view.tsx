/**
 * New Chat's drafts under its composer (new-chat-drafts.ts): every draft this
 * browser keeps is a chip. The draft in the composer shows that it is saved
 * (or that this browser would not store it), copies its text and deletes it,
 * without going through the editor; another one opens it in the composer,
 * keeping the one there; × deletes one after asking; New draft keeps the
 * composer's draft and starts another.
 */
import { useEffect, useState, type ReactNode } from "react";
import { AlertTriangle, Check, FilePen, Paperclip, Plus, X } from "lucide-react";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { CopyButton } from "@/components/ui/copy-button";
import { cn } from "@/lib/utils";
import { useIsMobile } from "@/hooks/use-mobile";
import { shortRelativeTime } from "@/app/teams/team-ui";
import { PRODUCT_NAME } from "@/app/product-name";
import { withReferenceNames } from "./artifact-reference";
import { isChatDraftUnsaved } from "./draft-storage";
import { deleteNewChatDraft, NEW_CHAT_DRAFT_SCOPE, useNewChatDrafts, type NewChatDraftSummary } from "./new-chat-drafts";

/** Other drafts shown before "more": a phone has a chip a line. */
const SHOWN_DRAFTS = 6;
const SHOWN_DRAFTS_MOBILE = 3;

/** The time, a minute at a time, for the chips' "5 min". */
function useMinuteClock(): number {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), 60_000);
    return () => window.clearInterval(timer);
  }, []);
  return now;
}

const savedAgo = (draft: NewChatDraftSummary, now: number) => (draft.savedAt ? shortRelativeTime(new Date(draft.savedAt).toISOString(), now) : "");
const savedAt = (draft: NewChatDraftSummary) => (draft.savedAt ? new Date(draft.savedAt).toLocaleString() : "an earlier visit");
const titleOf = (draft: NewChatDraftSummary) => draft.title || (draft.files === 1 ? "1 file" : `${draft.files} files`);

export function NewChatDraftChips({
  className,
  activeId,
  activeText,
  disabled,
  onOpen,
  onNew,
  onDeleteActive,
}: {
  /** How the page lays the chips out. */
  className?: string;
  /** The draft in the composer. */
  activeId: string;
  /** What the composer holds now: its chip copies it. */
  activeText: string;
  /** While the composer hands its message to the queue. */
  disabled: boolean;
  onOpen: (draft: NewChatDraftSummary) => void;
  onNew: () => void;
  /** Delete the composer's draft, once confirmed: the page discards it and starts another. */
  onDeleteActive: () => void;
}) {
  const { drafts } = useNewChatDrafts();
  const now = useMinuteClock();
  const isMobile = useIsMobile();
  const [expanded, setExpanded] = useState(false);
  // The draft × asks about: one of the others, or the composer's (`active`).
  const [deleting, setDeleting] = useState<{ title: string; files: number; id: string; active: boolean } | null>(null);
  const active = drafts.find((draft) => draft.id === activeId) ?? null;
  // The composer's last save failed: its text is only in this tab.
  const unsaved = isChatDraftUnsaved(NEW_CHAT_DRAFT_SCOPE, activeId);
  const others = drafts.filter((draft) => draft.id !== activeId);
  const shown = expanded ? others : others.slice(0, isMobile ? SHOWN_DRAFTS_MOBILE : SHOWN_DRAFTS);
  if (!active && !unsaved && others.length === 0) return null;
  const copyText = withReferenceNames(activeText).trim() ? withReferenceNames(activeText) : "";
  // Copy text and Delete on the composer's own draft: they never go through the editor.
  const activeActions = (
    <>
      <span className="mx-0.5 h-3.5 w-px shrink-0 bg-current opacity-20" aria-hidden="true" />
      <CopyButton
        text={copyText}
        variant="ghost"
        size="icon-xs"
        className="size-5 shrink-0 cursor-pointer rounded-full text-muted-foreground/80 hover:bg-primary/15 hover:text-foreground"
        iconClassName="size-3"
        copiedIconClassName="size-3"
        title="Copy text"
        copiedTitle="Copied the draft's text"
      />
      <button
        type="button"
        disabled={disabled}
        onClick={() => setDeleting({ id: activeId, title: active?.title ?? "", files: active?.files ?? 0, active: true })}
        className="inline-flex size-5 shrink-0 cursor-pointer items-center justify-center rounded-full text-muted-foreground/80 transition-colors hover:bg-destructive/15 hover:text-destructive disabled:cursor-not-allowed disabled:opacity-60"
        aria-label="Delete this draft"
        title="Delete this draft"
      >
        <X className="size-3" aria-hidden="true" />
      </button>
    </>
  );
  const activeChip = (state: "saved" | "unsaved", className: string, title: string, children: ReactNode) => (
    <span className={cn("inline-flex h-7 max-w-full items-center gap-1.5 rounded-full border pl-2.5 pr-1 text-xs", className)} data-draft-state={state} data-draft-id={activeId}>
      <span className="inline-flex min-w-0 items-center gap-1.5" title={title}>
        {children}
      </span>
      {activeActions}
    </span>
  );

  return (
    <section aria-label="Drafts in this browser" className={className} data-new-chat-drafts="">
      {unsaved
        ? activeChip(
            "unsaved",
            "border-amber-500/40 bg-amber-500/10 text-amber-800 dark:text-amber-300",
            "This browser would not store the draft (its storage is full or turned off): it is only in this tab. Send it, or copy its text somewhere safe.",
            <>
              <AlertTriangle className="size-3.5 shrink-0" aria-hidden="true" />
              <span className="truncate">Not saved in this browser</span>
            </>,
          )
        : active
          ? activeChip(
              "saved",
              "border-primary/40 bg-primary/10 text-foreground",
              `Saved in this browser (${savedAt(active)}). ${PRODUCT_NAME} keeps it here until you send or delete it, also when the page reloads or you leave it.`,
              <>
                <Check className="size-3.5 shrink-0 text-emerald-600 dark:text-emerald-400" aria-hidden="true" />
                <span className={cn("min-w-0 max-w-[16rem] truncate", !active.title && "italic")}>{titleOf(active)}</span>
                <span className="shrink-0 text-muted-foreground">Saved</span>
              </>,
            )
          : null}
      {shown.map((draft) => (
        <span
          key={draft.id}
          className="group inline-flex h-7 max-w-full items-center rounded-full border border-border bg-background text-xs text-muted-foreground transition-colors hover:border-primary/40 hover:text-foreground"
          data-draft-id={draft.id}
        >
          <button
            type="button"
            disabled={disabled}
            onClick={() => onOpen(draft)}
            className="inline-flex h-full min-w-0 cursor-pointer items-center gap-1.5 rounded-l-full pl-2.5 pr-1 disabled:cursor-not-allowed disabled:opacity-60"
            aria-label={`Open draft: ${titleOf(draft)}`}
            title={`${draft.excerpt || titleOf(draft)}\n\nSaved in this browser ${savedAt(draft)}. Open it in the composer; the draft there stays a chip.`}
          >
            <FilePen className="size-3.5 shrink-0" aria-hidden="true" />
            <span className={cn("min-w-0 max-w-[13rem] truncate", !draft.title && "italic")}>{titleOf(draft)}</span>
            {draft.files && draft.title ? (
              <span className="inline-flex shrink-0 items-center gap-0.5" aria-label={draft.files === 1 ? "1 file" : `${draft.files} files`}>
                <Paperclip className="size-3" aria-hidden="true" />
                {draft.files}
              </span>
            ) : null}
            <span className="shrink-0 text-muted-foreground/70">{savedAgo(draft, now)}</span>
          </button>
          <button
            type="button"
            disabled={disabled}
            onClick={() => setDeleting({ id: draft.id, title: draft.title, files: draft.files, active: false })}
            className="mr-1 inline-flex size-5 shrink-0 cursor-pointer items-center justify-center rounded-full text-muted-foreground/70 transition-colors hover:bg-destructive/15 hover:text-destructive disabled:cursor-not-allowed disabled:opacity-60"
            aria-label={`Delete draft: ${titleOf(draft)}`}
            title="Delete this draft"
          >
            <X className="size-3" aria-hidden="true" />
          </button>
        </span>
      ))}
      {others.length > shown.length ? (
        <button
          type="button"
          onClick={() => setExpanded(true)}
          className="inline-flex h-7 cursor-pointer items-center rounded-full px-2 text-xs text-muted-foreground hover:text-foreground"
        >
          {others.length - shown.length} more
        </button>
      ) : null}
      {active ? (
        <button
          type="button"
          disabled={disabled}
          onClick={onNew}
          className="inline-flex h-7 cursor-pointer items-center gap-1 rounded-full border border-dashed border-border px-2.5 text-xs text-muted-foreground transition-colors hover:border-primary/40 hover:text-foreground disabled:cursor-not-allowed disabled:opacity-60"
          title="Keep this draft and start another one"
        >
          <Plus className="size-3.5" aria-hidden="true" />
          New draft
        </button>
      ) : null}
      <AlertDialog open={deleting !== null} onOpenChange={(open) => !open && setDeleting(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Delete this draft?</AlertDialogTitle>
            <AlertDialogDescription className="[overflow-wrap:anywhere]">
              {deleting?.title ? `“${deleting.title}”` : "The draft"}
              {deleting?.files ? " and its files are" : " is"} deleted from this browser. This can't be undone.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Keep it</AlertDialogCancel>
            <AlertDialogAction
              onClick={() => {
                if (deleting?.active) onDeleteActive();
                else if (deleting) void deleteNewChatDraft(deleting.id);
                setDeleting(null);
              }}
            >
              Delete
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </section>
  );
}
