/**
 * The branch's views of a session shared with a team, beside its chat, for a member of the team, or of a published
 * conversation, for anyone (`PUBLIC_READ_TEAM`, its public routes): Git and Code, read-only. Sharing a session shares
 * its branch's code, the server's synchronized checkout and its history; Shell and Settings stay the owner's.
 *
 * Laid out as the owner's chat lays out its branch's views (`BranchViewPanel`):
 *
 * - **Where**: a tab of the chat's sidebar on a large desktop; beside the chat (the side panel) where the page has
 *   room for it; on a phone a tab of the chat's modal; else over the chat, the whole window (`TeamBranchViewSheet`): a
 *   reader has no Git or Code page, so where the owner's views go to their pages, the reader's cover the chat until Close.
 * - **The head**: in the sidebar 48 px, in line with the app's header beside it, without Close (the strip switches
 *   tabs and folds the sidebar); in the side panel and over the chat 44 px, with Close. Code's toolbar stands in it: its
 *   files button and file in place of the view's name, its file actions at its end; and Git's views and the branch
 *   Compare compares with, in place of the view's name, with its Refresh at the head's end. No Expand: a reader has no
 *   Git or Code page; and no Share: the files aren't the reader's to share.
 * - **Git**: `TeamRepositoryDiffPanel`, the session's branch compared with the project's primary branch, its History,
 *   a commit and its Working tree; no commit form, Push, Pull or operations.
 * - **Code**: `BranchCodeViewer` over the team's read (`teamRead`): browse and read the files, Reload from server,
 *   Copy path and Download; nothing is edited, saved or kept as a draft. Its place (the open file, the lines and the
 *   Markdown section a link marked) is kept in the chat's address (`?view=code&path=…&lines=…`), as the owner's is.
 */
import { useCallback, useEffect, useMemo, useRef, useState, type ReactElement } from "react";
import * as DialogPrimitive from "@radix-ui/react-dialog";
import { useQuery } from "@tanstack/react-query";
import { X } from "lucide-react";
import { apiErrorMessage } from "@/api/api-error";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent } from "@/components/ui/dialog";
import { gitButtonState, type GitButtonState } from "@/app/branch/branch-git";
import { BRANCH_VIEW_ICONS, BRANCH_VIEW_NAMES } from "@/app/branch/branch-views";
import { resolveChatHeaderRepositoryState } from "@/app/chat/chat-header-repository-state";
import { getChatSidePanelTriggerId, useChatSidePanel } from "@/app/chat/chat-side-panel";
import { ChatModalBack, ChatModalClose } from "@/app/chat/chat-sidebar/chat-sidebar-head";
import { codeAddressPath, formatCodeLines, parseCodeLines } from "@/app/chat/code-links";
import { PANEL_HEAD_BUTTON, type PanelHeadSlots } from "@/app/chat/panel-head";
import { TeamRepositoryDiffPanel } from "@/app/chat/repository-diff-panel";
import { TEAM_REPOSITORY_POLL_MS, teamRepositoryStateRead, useTeamRepositoryFacts } from "@/app/chat/repository-source";
import { BranchCodeViewer, type CodePlace } from "@/project/components/BranchCodeViewer";
import { useReaderSessionInfo } from "./shared-session-info";
import { relativeTime } from "./team-ui";

/** The branch's views a team's reader has: Git and Code. */
export type TeamBranchView = "git" | "code";

export const isTeamBranchView = (view: string): view is TeamBranchView => view === "git" || view === "code";

export function TeamBranchViewPanel({
  view,
  team,
  sessionId,
  placement,
}: {
  view: TeamBranchView;
  team: string;
  sessionId: string;
  /** `panel`: the side panel beside the chat. `sidebar`: a tab of the chat's sidebar on a large desktop. `sheet`: over
   * the chat where the page has no room for the panel (`TeamBranchViewSheet`), whose title its heading is. `modal`: a tab
   * of the chat's modal on a phone. */
  placement: "panel" | "sidebar" | "sheet" | "modal";
}) {
  const { request, sidebar, modal, closePanel, setPanelPlace, focusPending, focusTaken } = useChatSidePanel();
  const inSidebar = placement === "sidebar";
  const inModal = placement === "modal";
  // The sidebar may show the view without the address naming it yet (its default tab).
  const place = inSidebar ? (sidebar?.tab === view ? sidebar.place : {}) : request?.view === view ? request.place : {};
  const headingRef = useRef<HTMLHeadingElement>(null);
  const closeRef = useRef<HTMLButtonElement>(null);
  // Where Code puts its toolbar in the head: its file in place of the view's name, its actions at the head's end.
  const [titleSlot, setTitleSlot] = useState<HTMLElement | null>(null);
  const [actionsSlot, setActionsSlot] = useState<HTMLElement | null>(null);
  const name = BRANCH_VIEW_NAMES[view];
  const Icon = BRANCH_VIEW_ICONS[view];
  const code = view === "code";
  // Over the chat, the view's heading names the dialog it stands in.
  const titled = (heading: ReactElement) => (placement === "sheet" ? <DialogPrimitive.Title asChild>{heading}</DialogPrimitive.Title> : heading);
  // The session's branch names the files' head: from the session's info, which its page reads and keeps current (this
  // reads the page's entry without asking for it again).
  const branchName = useReaderSessionInfo(team, sessionId, false).info?.session.branchName ?? null;
  const teamRead = useMemo(() => ({ team, sessionId }), [team, sessionId]);

  const close = useCallback(
    (fromKeyboard: boolean) => {
      closePanel();
      // From the keyboard (a click with no pointer behind it), the focus goes back to the view's button; after a
      // pointer's click nothing takes it, so that no ring shows where the pointer didn't ask for one.
      if (fromKeyboard) window.requestAnimationFrame(() => document.getElementById(getChatSidePanelTriggerId(view))?.focus());
    },
    [closePanel, view],
  );
  const codePlaceChange = useCallback(
    (next: CodePlace, followed: boolean) =>
      setPanelPlace(
        "code",
        {
          path: codeAddressPath(next.path),
          ...(next.lines ? { lines: formatCodeLines(next.lines) } : {}),
          ...(next.anchor ? { section: next.anchor } : {}),
        },
        followed,
      ),
    [setPanelPlace],
  );

  // Opened by a person, from its button or a link: the focus goes into the panel, to Close; in the sidebar, which has
  // no Close (and a reader no Expand), to the view's heading. Not when the address brings it back.
  useEffect(() => {
    if (!focusPending) return;
    (inSidebar ? headingRef.current : closeRef.current)?.focus({ preventScroll: true });
    focusTaken();
  }, [focusPending, focusTaken, inSidebar, view]);

  const body =
    view === "git" ? (
      <TeamRepositoryDiffPanel
        team={team}
        sessionId={sessionId}
        panelHead={titleSlot && actionsSlot ? ({ title: titleSlot, actions: actionsSlot } satisfies PanelHeadSlots) : null}
      />
    ) : (
      <BranchCodeViewer
        // The session's branch: another one (the session moved) opens its own files.
        key={branchName ?? ""}
        teamRead={teamRead}
        branchName={branchName}
        path={place.path ?? null}
        lines={parseCodeLines(place.lines)}
        anchor={place.section ?? null}
        onPlaceChange={codePlaceChange}
        panelHead={titleSlot && actionsSlot ? ({ title: titleSlot, actions: actionsSlot } satisfies PanelHeadSlots) : null}
      />
    );

  // The head's height and insets, as the owner's (`BranchViewPanel`): in the side panel its end inset puts Close under
  // the header's menu button; in the sidebar it lines up with the header beside it.
  const back = inModal && modal?.back ? <ChatModalBack /> : null;
  const head = inSidebar || inModal
    ? code || back
      ? "flex h-12 shrink-0 items-center gap-1 border-b border-border/60 pl-1.5 pr-2"
      : "flex h-12 shrink-0 items-center gap-2 border-b border-border/60 pl-3.5 pr-2"
    : code
      ? "flex h-11 shrink-0 items-center gap-1 border-b border-border pl-1.5 pr-3.5"
      : "flex h-11 shrink-0 items-center gap-2 border-b border-border pl-3 pr-3.5";

  return (
    <>
      <div className={head}>
        {back}
        {code ? (
          <>
            {titled(
              <h2 ref={headingRef} tabIndex={-1} className="sr-only">
                {name}
              </h2>,
            )}
            <div ref={setTitleSlot} className="flex min-w-0 flex-1 items-center gap-1" />
            <div ref={setActionsSlot} className="flex shrink-0 items-center gap-1 empty:hidden" />
            {inSidebar ? null : <span className="mx-1 h-5 w-px shrink-0 bg-border" aria-hidden="true" />}
          </>
        ) : view === "git" ? (
          // Git's views and the branch Compare compares with stand in the head (repository-toolbar.tsx), as on the
          // owner's: the view's name shows only while they don't (its facts loading).
          <>
            {titled(
              <h2
                ref={headingRef}
                tabIndex={-1}
                className="flex min-w-0 flex-1 items-center gap-2 text-sm font-medium outline-none [&:not(:has(+div:empty))]:sr-only"
              >
                <Icon className="size-4 shrink-0" aria-hidden="true" />
                <span className="truncate">{name}</span>
              </h2>,
            )}
            <div ref={setTitleSlot} className="flex min-w-0 flex-1 items-center empty:hidden" />
            <div ref={setActionsSlot} className="flex shrink-0 items-center gap-1 empty:hidden" />
          </>
        ) : (
          titled(
            <h2 ref={headingRef} tabIndex={-1} className="flex min-w-0 flex-1 items-center gap-2 text-sm font-medium outline-none">
              <Icon className="size-4 shrink-0" aria-hidden="true" />
              <span className="truncate">{name}</span>
            </h2>,
          )
        )}
        {inModal ? <ChatModalClose /> : inSidebar ? null : (
          <Button
            ref={closeRef}
            type="button"
            variant="ghost"
            size="icon"
            className={PANEL_HEAD_BUTTON}
            aria-label={`Close ${name}`}
            title="Close"
            onClick={(event) => close(event.detail === 0)}
          >
            <X aria-hidden="true" />
          </Button>
        )}
      </div>
      <div className="flex min-h-0 min-w-0 flex-1 flex-col">{body}</div>
    </>
  );
}

/**
 * The branch's Git or Code where the page has no room for the side panel (a phone, a narrow window): over the chat, the
 * whole window, with the panel's head and Close, until Close, Escape or Back to the chat's address without the view.
 * The address keeps it (`?view=git`, `?view=code&path=…`), as it keeps the side panel.
 */
export function TeamBranchViewSheet({ view, team, sessionId }: { view: TeamBranchView; team: string; sessionId: string }) {
  const { closePanel } = useChatSidePanel();
  return (
    <Dialog open onOpenChange={(open) => !open && closePanel()}>
      <DialogContent
        showCloseButton={false}
        aria-describedby={undefined}
        className="top-0 left-0 flex h-dvh max-h-dvh w-screen max-w-none translate-x-0 translate-y-0 flex-col gap-0 overflow-hidden rounded-none border-0 p-0 pt-[env(safe-area-inset-top)] pb-[env(safe-area-inset-bottom)] sm:max-w-none"
      >
        <TeamBranchViewPanel view={view} team={team} sessionId={sessionId} placement="sheet" />
      </DialogContent>
    </Dialog>
  );
}

/**
 * What the shared session's sidebar strip says of its branch's Git, its badge and card, for a member of the team: what
 * the owner's header says (`gitButtonState`) over the reader's reads: the commits not pushed and behind the remote (or
 * new commits on it, a remote that couldn't be read) from the branch's stored state, and the uncommitted changes (+/−
 * in n files) from its Working tree. Null while either is unknown, and when `team` is null, which reads nothing. Both
 * are read again every 30 s while it shows: nothing tells a reader that the owner's branch moved.
 */
export function useTeamSessionGitButton(team: string | null, sessionId: string): GitButtonState | null {
  const facts = useTeamRepositoryFacts(team, sessionId);
  const branch = facts.data;
  const state = useQuery({
    ...teamRepositoryStateRead(team ?? "", sessionId, branch?.branchName ?? ""),
    enabled: team !== null && branch !== undefined,
    refetchInterval: TEAM_REPOSITORY_POLL_MS,
  });
  const payload = state.data;
  const error = state.error ? apiErrorMessage(state.error, "Repository status is unavailable") : null;
  return useMemo(() => {
    if (team === null || !branch || (!payload && !error)) return null;
    return gitButtonState(branch.state, resolveChatHeaderRepositoryState({ payload, error, isPending: false }), relativeTime);
  }, [team, branch, payload, error]);
}
