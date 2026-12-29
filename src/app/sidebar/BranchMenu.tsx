/**
 * A branch's group in a menu: the branch's own actions, since the list has no branch rows to carry them. Under a
 * caption with the branch's name: Code, Git and Shell; Branch settings; Open pull request (the
 * branch's review, from its stored state); Share…; Archive branch…; Delete branch…, or Retry deletion… after a
 * deletion failed. What can't be done now is disabled with its reason in the menu, and the dialogs say
 * how many chats and sub-agents go along, since the row it opens from is one session's.
 *
 * `useBranchMenu` returns the items, for a `RowMenu` (or a `DropdownMenuContent`), and the dialogs, which the
 * caller renders outside the menu: a menu's content leaves when it closes. The session's menu, the branch header's
 * menu and the Branches page's rows use it. A menu beside the branch header's switch, which has the branch's views
 * already, leaves them out (`views: false`).
 */
import { useState, type ReactNode } from "react";
import { useMatches, useNavigate } from "@richie-router/react";
import { Archive, CodeXml, GitCompareArrows, Loader2, RotateCcw, Settings, Share2, SquareTerminal, Trash2 } from "lucide-react";
import { api, isErrorResponse, queryClient } from "@/api/client";
import { apiErrorMessage } from "@/api/api-error";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { useHeld } from "@/hooks/use-held";
import { APP_ROUTE_PATHS } from "@/app/route-paths";
import { useArchiveDialogs } from "@/app/archive/archive-dialogs";
import { useDeletesBranches, useProjectTeam } from "@/app/project/project-team";
import { ShareDialog, type ShareTarget } from "@/app/teams/share-dialog";
import { useSidebarPins } from "@/app/components/sidebar-pins";
import { useSidebarLayout } from "@/app/components/use-sidebar-layout";
import { markNewChatsDeleted } from "@/app/chat/new-chat-queue";
import { holdChatReads, markChatGone } from "@/app/chat/deleted-chats";
import { branchDeletionOutcome, deletionRetryText, sendDeletion, withAcceptedBranchDeletions, type SidebarBranchDeletionState } from "@/app/components/projects-sidebar-deletion";
import { countChatsAndSubagents, countTogether } from "@/app/chat-counts";
import { BranchName } from "./BranchName";
import { branchReviewOf, useProjectBranches, type BranchRowState } from "./branch-state";
import { MenuCaption, MenuItem, MenuRow, MenuTile } from "./menu";
import { REVIEW_MARK_ICON } from "./row-parts";
import { PRODUCT_NAME } from "@/app/product-name";
import { inDesktop } from "@/app/desktop/bridge";
import { LocalFolderItems } from "@/app/desktop/menus/local-folder";

/** The branch a menu acts on. `projectSlug` names it in the archive dialog. */
export type BranchMenuTarget = { projectId: string; projectSlug: string; branchName: string };

/**
 * What the menu knows of the branch's sessions: how many visible ones it holds, sub-agents included (what its dialogs
 * say goes along until they know how many of them are chats; null while unknown), how many of them still hold
 * execution, of which `own` is the menu's own session (the refusal then speaks of it), and how many processes run on
 * it. A deletion is refused while one works or runs.
 */
export type BranchMenuFacts = { sessions: number | null; busy: number; ownBusy?: boolean; processes: number };

/** Why the branch can't be deleted now, as the menu says it; null when it can. */
export function branchDeletionReason(state: BranchRowState, facts: BranchMenuFacts): string | null {
  if (!state.known) return "Loading the branch…";
  if (state.primary) return "The primary branch is deleted only with its project.";
  if (state.branchId === null) return `This branch no longer exists on ${PRODUCT_NAME}.`;
  if (state.lifecycle === "deleting") return "The branch is being deleted.";
  if (state.lifecycle === "archiving") return "The branch is being archived.";
  if (facts.busy > 0)
    return facts.ownBusy && facts.busy === 1 ? "The agent is working. Stop it first." : `${facts.busy === 1 ? "An agent is" : `${facts.busy} agents are`} working on this branch. Stop ${facts.busy === 1 ? "it" : "them"} first.`;
  if (facts.processes > 0) return `${facts.processes === 1 ? "A process runs" : `${facts.processes} processes run`} on this branch. Stop ${facts.processes === 1 ? "it" : "them"} first.`;
  return null;
}

/** Why the branch can't be archived now; null when it can. The archive dialog explains anything else in the way.
 * `withProject`: whether the user may archive its project, as they may their own. */
export function branchArchiveReason(state: BranchRowState, withProject = true): string | null {
  if (!state.known) return "Loading the branch…";
  if (state.primary) return `The primary branch is archived only with its project${withProject ? ": Archive project… in the project's menu" : ""}.`;
  if (state.branchId === null) return `This branch no longer exists on ${PRODUCT_NAME}.`;
  if (state.lifecycle === "deleting") return "The branch is being deleted.";
  if (state.lifecycle === "deletion-failed") return "Its deletion failed: retry it first.";
  if (state.lifecycle === "archiving") return "The branch is being archived.";
  return null;
}

/** A project's cached branch list, as far as a deletion changes it. */
type BranchListData = { status: 200; payload: { branches: Array<{ id: string; deletion: (SidebarBranchDeletionState & { requestedAt: string }) | null }> } };

/**
 * Shows an answered deletion in the project's branch list at once (a deleted branch leaves; one that another
 * request still deletes shows as being deleted), then reloads the list in the background.
 */
export async function showAcceptedBranchDeletions(projectId: string, accepted: ReadonlySet<string>, gone: ReadonlySet<string>) {
  const queryKey = ["getProjectBranches", projectId];
  await queryClient.cancelQueries({ queryKey });
  const now = new Date().toISOString();
  queryClient.setQueryData<BranchListData>(queryKey, (data) =>
    data?.status === 200 ? { ...data, payload: { ...data.payload, branches: withAcceptedBranchDeletions(data.payload.branches, accepted, gone, now) } } : data,
  );
  void queryClient.invalidateQueries({ queryKey });
}

export function useBranchMenu({
  target,
  state,
  facts,
  share,
  shareHint,
  views = true,
}: {
  target: BranchMenuTarget;
  state: BranchRowState;
  facts: BranchMenuFacts;
  /** What Share… shares from: the session the menu is about (its dialog also offers the branch and the project), or the branch. */
  share?: ShareTarget;
  /** Who reads it now, under Share… (the phone's chat menu, the branch header's menu). */
  shareHint?: ReactNode;
  /** Code, Git and Shell, and Branch settings: false where the branch header's switch has them. */
  views?: boolean;
}): { items: ReactNode; dialogs: ReactNode; active: boolean } {
  const navigate = useNavigate();
  const openArchiveDialog = useArchiveDialogs();
  // On a team's own project everyone in the team reads the branch already, and its admins delete it, since its chats go
  // with it.
  const team = useProjectTeam(target.projectId);
  const deletes = useDeletesBranches(target.projectId);
  const [dialog, setDialog] = useState<"share" | "delete" | null>(null);
  const params = { projectId: target.projectId, branchName: target.branchName };
  const openView = (to: typeof APP_ROUTE_PATHS.branchCode | typeof APP_ROUTE_PATHS.branchGit | typeof APP_ROUTE_PATHS.branchShell | typeof APP_ROUTE_PATHS.branchSettings) => void navigate({ to, params });
  const archiveReason = branchArchiveReason(state, deletes);
  const deleteReason = state.lifecycle === "deletion-failed" ? null : branchDeletionReason(state, facts);
  const shareTarget: ShareTarget = share ?? { kind: "branch", projectId: target.projectId, branchName: target.branchName };
  // The branch's review (Open pull request), on its host: the stored record's noun and label, with its title.
  const review = branchReviewOf(state.git);
  const ReviewIcon = review ? REVIEW_MARK_ICON[review.state ?? "linked"] : null;
  const items = (
    <>
      <MenuCaption>
        <span className="shrink-0">Branch</span>
        <BranchName name={target.branchName} className="min-w-0 text-[10.5px] font-medium normal-case tracking-normal" namespaceClassName="" />
      </MenuCaption>
      {views ? (
        <>
          <MenuRow>
            <MenuTile icon={<CodeXml />} onSelect={() => openView(APP_ROUTE_PATHS.branchCode)}>
              Code
            </MenuTile>
            <MenuTile icon={<GitCompareArrows />} onSelect={() => openView(APP_ROUTE_PATHS.branchGit)}>
              Git
            </MenuTile>
            <MenuTile icon={<SquareTerminal />} onSelect={() => openView(APP_ROUTE_PATHS.branchShell)}>
              Shell
            </MenuTile>
          </MenuRow>
          {team ? null : (
            <MenuItem icon={<Settings />} onSelect={() => openView(APP_ROUTE_PATHS.branchSettings)}>
              Branch settings
            </MenuItem>
          )}
        </>
      ) : null}
      {/* The desktop app: the branch's checkout on this computer (Open in VS Code, Reveal in Finder, Copy path). */}
      {inDesktop ? (
        <LocalFolderItems
          projectSlug={target.projectSlug}
          branchName={target.branchName}
          reason={state.known && state.branchId === null ? `This branch no longer exists on ${PRODUCT_NAME}.` : state.lifecycle === "deleting" ? "The branch is being deleted." : null}
        />
      ) : null}
      {review && ReviewIcon ? (
        <MenuItem icon={<ReviewIcon />} href={review.url} external hint={review.title ?? undefined}>
          Open {review.noun} {review.label}
        </MenuItem>
      ) : null}
      {team ? null : (
        <MenuItem icon={<Share2 />} reason={state.branchId === null && share?.kind !== "session" ? `This branch no longer exists on ${PRODUCT_NAME}.` : null} hint={shareHint} onSelect={() => setDialog("share")}>
          Share…
        </MenuItem>
      )}
      <MenuItem
        icon={<Archive />}
        reason={archiveReason}
        onSelect={() => state.branchId && openArchiveDialog({ kind: "archive", branches: [{ projectId: target.projectId, projectSlug: target.projectSlug, branchName: target.branchName, branchId: state.branchId }] })}
      >
        Archive branch…
      </MenuItem>
      {!deletes ? null : state.lifecycle === "deletion-failed" ? (
        <MenuItem icon={<RotateCcw />} reason={deleteReason} destructive hint={state.deletionError ? `Last attempt: ${state.deletionError}` : undefined} onSelect={() => setDialog("delete")}>
          Retry deletion…
        </MenuItem>
      ) : (
        <MenuItem icon={<Trash2 />} reason={deleteReason} destructive onSelect={() => setDialog("delete")}>
          Delete branch…
        </MenuItem>
      )}
    </>
  );
  const dialogs = (
    <>
      {dialog === "share" ? <ShareDialog target={shareTarget} open onOpenChange={(open) => !open && setDialog(null)} /> : null}
      {dialog === "delete" && state.branchId ? (
        <DeleteBranchDialog target={target} branchId={state.branchId} retry={state.lifecycle === "deletion-failed"} lastError={state.deletionError} sessions={facts.sessions} onClose={() => setDialog(null)} />
      ) : null}
    </>
  );
  // `active`: one of its dialogs is open, so a menu mounted only while it shows stays mounted until it closes.
  return { items, dialogs, active: dialog !== null };
}

/**
 * Delete branch…: says what goes along (its chats and sub-agents, by count, and its checkout) and deletes it in the request. A
 * refusal keeps the dialog open with its reason; a storage step that fails leaves the branch's rows with the red
 * mark, and Retry deletion… in their menu. Deleted, the sessions' pins go, they are gone for this tab (a chat of the
 * branch open here asks nothing more, and its page says it was deleted), and a page of the branch leaves for the
 * project's Branches page.
 */
export function DeleteBranchDialog({
  target,
  branchId,
  retry,
  lastError,
  sessions,
  onClose,
}: {
  target: BranchMenuTarget;
  branchId: string;
  retry: boolean;
  lastError: string | null;
  sessions: number | null;
  onClose: () => void;
}) {
  const navigate = useNavigate();
  const phone = useSidebarLayout() === "phone";
  const pins = useSidebarPins();
  const routeParams = (useMatches().at(-1)?.params ?? {}) as { projectId?: string; branchName?: string; sessionId?: string };
  const mutation = api.deleteProjectBranches.useMutation();
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [retrying, setRetrying] = useState<string | null>(null);
  const onBranchPage = routeParams.projectId === target.projectId && routeParams.branchName === target.branchName;
  const remove = async () => {
    if (pending) return;
    setPending(true);
    setError(null);
    try {
      // A chat of the branch open here goes with it: its reads wait for the outcome, and never go out once it's gone.
      const outcome = await holdChatReads(onBranchPage && routeParams.sessionId ? [routeParams.sessionId] : [], async () => {
        const { payload } = await sendDeletion(
          () => mutation.mutateAsync({ params: { projectId: target.projectId }, body: { branches: [{ branchName: target.branchName, branchId }] } }),
          setRetrying,
        );
        const outcome = branchDeletionOutcome(payload.results, branchId);
        if (outcome.deleted) for (const sessionId of outcome.sessionIds) markChatGone(sessionId);
        return outcome;
      });
      if (!outcome.deleted && !outcome.deleting) {
        setError(outcome.error);
        void queryClient.invalidateQueries({ queryKey: ["getProjectBranches", target.projectId] });
        return;
      }
      await showAcceptedBranchDeletions(target.projectId, new Set(outcome.deleted ? [] : [branchId]), new Set(outcome.deleted ? [branchId] : []));
      if (outcome.deleted) {
        pins?.setSessionPins(outcome.sessionIds.map((sessionId) => ({ sessionId, projectId: target.projectId })), false);
        markNewChatsDeleted({ sessionIds: outcome.sessionIds });
      }
      void Promise.all([
        queryClient.invalidateQueries({ queryKey: ["getProjectChats", target.projectId] }),
        queryClient.invalidateQueries({ queryKey: ["getRecentChats"] }),
        queryClient.invalidateQueries({ queryKey: ["getUnseenChats"] }),
      ]);
      onClose();
      // On a phone the project's page takes the place of the branch's, which Back would lead to.
      if (onBranchPage) navigate({ to: APP_ROUTE_PATHS.projectBranches, params: { projectId: target.projectId }, replace: phone });
    } catch (cause) {
      setError(isErrorResponse(cause) && cause.status === 404 ? "The branch is gone already." : apiErrorMessage(cause, "Could not delete the branch"));
    } finally {
      setPending(false);
      setRetrying(null);
    }
  };
  // How many of them are chats, the project's branch list says, read as the dialog opens.
  const branches = useProjectBranches(target.projectId);
  const listedNow = branches.data?.status === 200 ? branches.data.payload.branches.find((branch) => branch.id === branchId) : undefined;
  // What was confirmed, while it is deleted: the branch leaves that list before the dialog closes.
  const { listed, count } = useHeld({ listed: listedNow, count: listedNow ? listedNow.sessionCount : sessions }, pending);
  const goes = count === null ? "its chats" : count === 0 ? "no chats" : listed ? countChatsAndSubagents(listed.sessionCount - listed.subagentCount, listed.subagentCount) : countTogether(count);
  const onlySubagents = !!listed && listed.sessionCount === listed.subagentCount;
  return (
    <Dialog open onOpenChange={(open) => !open && !pending && onClose()}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle className="break-words">
            {retry ? "Retry deleting" : "Delete"} <span className="font-mono">{target.branchName}</span>?
          </DialogTitle>
          <DialogDescription>
            This permanently deletes the branch from {PRODUCT_NAME} and its checkout from every worker, with {goes} on it
            {count === 0
              ? ""
              : count === 1
                ? ": its messages, tool results, images and files, and its artifacts folder on your workers"
                : ": their messages, tool results, images and files, and their artifacts folders on your workers"}
            , and stops the processes still running in it. This can't be undone.
          </DialogDescription>
        </DialogHeader>
        {retry && lastError ? <p className="text-sm text-destructive">Last attempt failed: {lastError}</p> : null}
        {error ? (
          <p role="alert" className="text-sm text-destructive">
            {error}
          </p>
        ) : null}
        {pending ? (
          <p role="status" className="text-sm text-muted-foreground">
            Deleting {target.branchName}…{retrying ? ` ${deletionRetryText(retrying)}` : ""}
          </p>
        ) : null}
        <div className="flex flex-wrap justify-end gap-2">
          <Button variant="outline" onClick={onClose} disabled={pending}>
            Cancel
          </Button>
          <Button variant="destructive" onClick={() => void remove()} disabled={pending}>
            {pending ? <Loader2 className="size-4 animate-spin" /> : <Trash2 className="size-4" />}
            {retry ? "Retry deletion" : !count ? "Delete branch" : `Delete branch and ${onlySubagents ? "sub-agent" : "chat"}${count === 1 ? "" : "s"}`}
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}
