/**
 * A view of the branch beside a chat: a head with the view's icon and name,
 * Expand, which goes to the view's page at its place, and Close; then the view itself, the same component as its
 * page, laid out for the panel's width:
 *
 * - Git: `RepositoryDiffPanel`, the Synced changes, read-only on an archived branch. Its views and the branch Compare
 *   compares with stand in the head in place of the view's name, and its Refresh before Expand (repository-toolbar.tsx);
 *   its name shows until they do.
 * - Shell: `ShellView` on the chat's worker, in the chat's workbench: closing the panel and opening it again attaches
 *   the same shell, and so does Expand (the Shell page then names the chat, `?session=`). A shell chosen among the
 *   chat's commands comes in the address (`&terminal=`), which stops naming it once the view shows it. An archived
 *   branch has no checkout, and says so.
 * - Code: `BranchCodeViewer`, its open file and the lines a link marked kept in the chat's address
 *   (`?view=code&path=…&lines=…`). Its toolbar stands in the head: its files button and file in
 *   place of the view's name, its file actions before Expand, then Share for the open file (file-share.tsx: a team
 *   opens it, with its link, without the chat). Closing it over unsaved edits asks first.
 * - Settings: `BranchSettingsView`, its section kept in the chat's address (`?view=settings&section=…`).
 *
 * A branch the project doesn't have says so in each (B15), and nothing starts or retries. Escape belongs to the view
 * (a terminal needs it): Close and the view's button in the header close the panel. The rest of a view's toolbar stays
 * under the head, as on its page.
 *
 * On a large desktop the same views are the branch's tabs of the chat's sidebar (`placement` "sidebar"),
 * unchanged but for the head: 48 px, in line with the app's header beside it, and without
 * Close, since the strip switches tabs and folds the sidebar. On a phone they are tabs of the chat's modal (`placement`
 * "modal"): the same head with Close at its end, without Expand, since the modal is the whole screen, and past the first
 * thing opened there the way back at its start.
 */
import { useCallback, useEffect, useRef, useState } from "react";
import { Loader2, Maximize2, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { toast } from "@/components/ui/toast";
import { ArchivedBranchPageNotice } from "@/app/archive/archived-branch-notices";
import { useArchivedBranch } from "@/app/archive/use-archive";
import { AbsentBranchNotice } from "@/app/branch/AbsentBranchNotice";
import { BRANCH_VIEW_ICONS, BRANCH_VIEW_NAMES, branchViewHref } from "@/app/branch/branch-views";
import { useAbsentBranch } from "@/app/branch/use-branch-data";
import { BranchSettingsPage as BranchSettingsView } from "@/app/components/BranchSettingsPage";
import { usePageLocation } from "@/app/replace-address";
import { AppLink } from "@/app/teams/team-ui";
import { BranchCodeViewer, type CodePlace, type CodeViewerControl } from "@/project/components/BranchCodeViewer";
import { discardCodeDrafts, useCodeDraftPaths } from "@/project/components/code-editor/code-drafts";
import { UnsavedCodeDialog } from "@/project/components/code-editor/UnsavedCodeDialog";
import { ShellLoading } from "@/project/components/ShellNotice";
import { ShellView } from "@/project/components/ShellView";
import { getChatSidePanelTriggerId, useChatSidePanel, withPanelRequest, type BranchPanelView } from "./chat-side-panel";
import { ChatModalBack, ChatModalClose } from "./chat-sidebar/chat-sidebar-head";
import { codeAddressPath, formatCodeLines, parseCodeLines, takeCodeLinkFallback } from "./code-links";
import { FileShareButton } from "./file-share";
import { PANEL_HEAD_BUTTON, type PanelHeadSlots } from "./panel-head";
import { RepositoryDiffPanel } from "./repository-diff-panel";

function PanelLoading() {
  return (
    <div role="status" aria-label="Loading" className="flex min-h-0 flex-1 items-center justify-center text-muted-foreground">
      <Loader2 className="size-4 animate-spin" aria-hidden="true" />
    </div>
  );
}

export function BranchViewPanel({
  view,
  projectId,
  branchName,
  sessionId,
  workerLabel,
  placement = "panel",
}: {
  view: BranchPanelView;
  projectId: string;
  branchName: string;
  sessionId: string;
  /** The chat's worker: its shell runs there, as the chat's tools do. */
  workerLabel: string | null;
  /** `panel`: the side panel beside the chat. `sidebar`: a tab of the chat's sidebar on a large desktop. `modal`: a tab of
   * the chat's modal on a phone. */
  placement?: "panel" | "sidebar" | "modal";
}) {
  const { request, sidebar, modal, insteadOfShown, closePanel, setPanelPlace, focusPending, focusTaken } = useChatSidePanel();
  const inSidebar = placement === "sidebar";
  const inModal = placement === "modal";
  // The sidebar may show the view without the address naming it yet (its default tab).
  const place = inSidebar ? (sidebar?.tab === view ? sidebar.place : {}) : request?.view === view ? request.place : {};
  const archived = useArchivedBranch(projectId, branchName);
  const absent = useAbsentBranch(projectId, branchName);
  const closeRef = useRef<HTMLButtonElement>(null);
  const expandRef = useRef<HTMLAnchorElement>(null);
  // Where Code puts its toolbar in the head: its file in place of the view's name, its actions before Expand; and Git its
  // views and the branch it compares with.
  const [titleSlot, setTitleSlot] = useState<HTMLElement | null>(null);
  const [actionsSlot, setActionsSlot] = useState<HTMLElement | null>(null);
  const name = BRANCH_VIEW_NAMES[view];
  const Icon = BRANCH_VIEW_ICONS[view];
  const code = view === "code";
  const codeControl = useRef<CodeViewerControl | null>(null);
  const unsaved = useCodeDraftPaths(projectId, branchName);
  const [askClose, setAskClose] = useState<{ fromKeyboard: boolean } | null>(null);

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
  // A file a chat's link opened here that the synchronized copy lacks (ignored by Git, not published yet) or that
  // isn't text after all: the chat's file viewer shows it, read on the worker, in place of the panel.
  const codeUnavailable = useCallback((path: string) => {
    const fallback = takeCodeLinkFallback(projectId, branchName, path);
    if (!fallback) return false;
    // In place of Code, which had nothing to show: Back doesn't stop at it.
    insteadOfShown(fallback);
    return true;
  }, [branchName, insteadOfShown, projectId]);
  // The shell the address names is this chat's only in this chat's own address: following a link to another chat's shell
  // names that one before the page changes.
  const ownAddress = usePageLocation() !== null;
  const terminalTaken = useCallback(() => setPanelPlace("shell", {}), [setPanelPlace]);
  // In a phone's modal a section is a step further, whose way back leads to the overview.
  const openSection = useCallback((section: string | null) => setPanelPlace("settings", section ? { section } : {}, section !== null), [setPanelPlace]);

  // Opened by a person, from its button or a link: the focus goes into the panel, to Close (to Expand in the sidebar,
  // which has no Close). Not when the address brings it back.
  useEffect(() => {
    if (!focusPending) return;
    (inSidebar ? expandRef.current : closeRef.current)?.focus({ preventScroll: true });
    focusTaken();
  }, [focusPending, focusTaken, inSidebar, view]);

  let body;
  if (absent === undefined || (view === "shell" && archived === undefined)) body = view === "shell" ? <ShellLoading /> : <PanelLoading />;
  else if (absent)
    body = (
      <AbsentBranchNotice
        projectId={projectId}
        branchName={branchName}
        feature={view === "git" ? "git history or changes" : view === "shell" ? "shell" : view === "code" ? "files" : "settings"}
      />
    );
  else if (view === "git")
    body = (
      <RepositoryDiffPanel
        projectId={projectId}
        branchName={branchName}
        readOnly={!!archived}
        panelHead={titleSlot && actionsSlot ? ({ title: titleSlot, actions: actionsSlot } satisfies PanelHeadSlots) : null}
      />
    );
  else if (view === "shell")
    body = archived ? (
      <ArchivedBranchPageNotice projectId={projectId} branchName={branchName} branch={archived} feature="Shell" />
    ) : place.terminal && !ownAddress ? (
      <ShellLoading />
    ) : (
      <ShellView
        key={sessionId}
        projectId={projectId}
        branchName={branchName}
        workerLabel={workerLabel ?? undefined}
        sessionId={sessionId}
        terminalId={place.terminal}
        onTerminalTaken={terminalTaken}
      />
    );
  else if (view === "code")
    body = (
      <BranchCodeViewer
        projectId={projectId}
        branchName={branchName}
        path={place.path ?? null}
        lines={parseCodeLines(place.lines)}
        anchor={place.section ?? null}
        onPlaceChange={codePlaceChange}
        panelHead={titleSlot && actionsSlot ? ({ title: titleSlot, actions: actionsSlot } satisfies PanelHeadSlots) : null}
        onUnavailable={codeUnavailable}
        controlRef={codeControl}
      />
    );
  else
    body = (
      <BranchSettingsView
        projectId={projectId}
        branchName={branchName}
        section={place.section}
        onOpenSection={openSection}
        overviewHref={withPanelRequest(window.location, { view: "settings", place: {} })}
      />
    );

  // The head's height and insets: in the side panel its end inset puts Close under the header's menu button (both 30 px
  // from the page's edge); in the sidebar it lines up with the header beside it, as every tab's head does
  // (`ChatSidebarHead`).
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
            <h2 className="sr-only">{name}</h2>
            <div ref={setTitleSlot} className="flex min-w-0 flex-1 items-center gap-1" />
            <div ref={setActionsSlot} className="flex shrink-0 items-center gap-1 empty:hidden" />
            <span className="mx-1 h-5 w-px shrink-0 bg-border" aria-hidden="true" />
          </>
        ) : view === "git" ? (
          // Git's views and the branch Compare compares with stand in the head (repository-toolbar.tsx): its name shows
          // only while they don't (the panel loading, a branch the project doesn't have).
          <>
            <h2 className="flex min-w-0 flex-1 items-center gap-2 text-sm font-medium [&:not(:has(+div:empty))]:sr-only">
              <Icon className="size-4 shrink-0" aria-hidden="true" />
              <span className="truncate">{name}</span>
            </h2>
            <div ref={setTitleSlot} className="flex min-w-0 flex-1 items-center empty:hidden" />
            <div ref={setActionsSlot} className="flex shrink-0 items-center gap-1 empty:hidden" />
          </>
        ) : (
          <h2 className="flex min-w-0 flex-1 items-center gap-2 text-sm font-medium">
            <Icon className="size-4 shrink-0" aria-hidden="true" />
            <span className="truncate">{name}</span>
          </h2>
        )}
        {/* Share the open file with a team (file-share.tsx), as the file viewer does: the checkout's file as it is now. */}
        {code && place.path && absent === false ? (
          <FileShareButton sessionId={sessionId} fileRef={{ kind: "checkout", path: codeAddressPath(place.path) }} className={PANEL_HEAD_BUTTON} />
        ) : null}
        {inModal ? (
          <ChatModalClose />
        ) : (
          <Button asChild variant="ghost" size="icon" className={PANEL_HEAD_BUTTON}>
            <AppLink ref={expandRef} href={branchViewHref(view, { projectId, branchName, sessionId, place })} aria-label={`Expand: open ${name} as a page`} title="Expand">
              <Maximize2 aria-hidden="true" />
            </AppLink>
          </Button>
        )}
        {inSidebar || inModal ? null : (
          <Button
            ref={closeRef}
            type="button"
            variant="ghost"
            size="icon"
            className={PANEL_HEAD_BUTTON}
            aria-label={`Close ${name}`}
            title="Close"
            onClick={(event) => {
              const fromKeyboard = event.detail === 0;
              if (code && unsaved.size > 0) setAskClose({ fromKeyboard });
              else close(fromKeyboard);
            }}
          >
            <X aria-hidden="true" />
          </Button>
        )}
      </div>
      <div className="flex min-h-0 min-w-0 flex-1 flex-col">{body}</div>
      {code && (
        <UnsavedCodeDialog
          open={askClose !== null}
          paths={[...unsaved]}
          onKeepEditing={() => setAskClose(null)}
          onDiscard={() => {
            const fromKeyboard = askClose?.fromKeyboard ?? false;
            discardCodeDrafts(projectId, branchName);
            setAskClose(null);
            close(fromKeyboard);
          }}
          onSave={async () => {
            const fromKeyboard = askClose?.fromKeyboard ?? false;
            const saved = (await codeControl.current?.saveAll()) ?? false;
            setAskClose(null);
            if (saved) close(fromKeyboard);
            else toast("Not everything was saved", { description: "The file that wasn't is open, with what went wrong.", tone: "error" });
          }}
        />
      )}
    </>
  );
}
