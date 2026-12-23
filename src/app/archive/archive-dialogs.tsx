import { createContext, useCallback, useContext, useRef, useState, type ReactNode } from "react";
import { useMatches, useNavigate } from "@richie-router/react";
import { queryClient } from "@/api/client";
import { APP_ROUTE_PATHS } from "@/app/route-paths";
import { useSidebarPins } from "@/app/components/sidebar-pins";
import { useSidebarLayout } from "@/app/components/use-sidebar-layout";
import { showSidebar } from "@/app/navigation/app-history";
import { markNewChatsDeleted } from "@/app/chat/new-chat-queue";
import { ArchiveBranchesDialog, ArchiveProjectDialog } from "./archive-branches-dialog";
import { UnarchiveBranchesDialog, UnarchiveProjectDialog } from "./unarchive-dialogs";
import { DeleteArchivedBranchesDialog, DeleteProjectDialog, type ArchivedBranchesDeleted } from "./delete-archived-dialogs";
import type { ArchiveBranchTarget, ArchivedBranchTarget, ProjectTarget } from "./archive-model";
import { StopAndArchiveDialog, UnarchiveBranchAndSessionDialog, type UnarchiveSessionBranch } from "./session-archive-dialogs";
import { useOpenHref, type SessionArchivePreview } from "./session-archive-model";

/** What an archive dialog is opened for. Sessions: Stop and archive for conversations at
 * work (`others`: the previews of the conversations at rest selected with them, archived with them), and Unarchive
 * branch and session for one whose branch is archived too. */
export type ArchiveDialogRequest =
  | { kind: "archive"; branches: ArchiveBranchTarget[] }
  | { kind: "unarchive"; branches: ArchivedBranchTarget[] }
  | { kind: "delete"; branches: ArchivedBranchTarget[] }
  | { kind: "archive-project"; project: ProjectTarget }
  | { kind: "unarchive-project"; project: ProjectTarget }
  | { kind: "delete-project"; project: ProjectTarget }
  | { kind: "stop-and-archive"; previews: SessionArchivePreview[]; others?: SessionArchivePreview[] }
  | { kind: "unarchive-session-branch"; session: { id: string; name: string | null }; branch: UnarchiveSessionBranch };

const ArchiveDialogsContext = createContext<((request: ArchiveDialogRequest) => void) | null>(null);

/** Opens an archive dialog: Archive…, Unarchive…, and Delete… of archived work. */
export function useArchiveDialogs(): (request: ArchiveDialogRequest) => void {
  return useContext(ArchiveDialogsContext) ?? noop;
}
const noop = () => {};

/**
 * The archive dialogs of the whole app, opened from the sidebar's menus,
 * the branch pages' banners, the chat composer's
 * notice and the Archived view. They live here, not in the rows that open
 * them, so they stay open while those rows move: an archived branch's
 * sessions leave the sidebar's list, an archived project the project list.
 * One dialog at a time; each request opens a fresh one.
 */
export function ArchiveDialogsProvider({ children }: { children: ReactNode }) {
  const navigate = useNavigate();
  const phone = useSidebarLayout() === "phone";
  const params = (useMatches().at(-1)?.params ?? {}) as { projectId?: string; branchName?: string };
  const route = useRef(params);
  route.current = params;
  const pins = useSidebarPins();
  const openHref = useOpenHref();
  const [dialog, setDialog] = useState<{ id: number; request: ArchiveDialogRequest; open: boolean } | null>(null);
  const serial = useRef(0);
  const open = useCallback((request: ArchiveDialogRequest) => setDialog({ id: ++serial.current, request, open: true }), []);
  // A closed dialog goes once its closing animation ran, with its queries (a preview asks the server afresh).
  const onOpenChange = (next: boolean) => {
    setDialog((current) => (current ? { ...current, open: next } : current));
    if (next) return;
    const closing = dialog?.id;
    window.setTimeout(() => setDialog((current) => (current && current.id === closing && !current.open ? null : current)), 300);
  };

  // A deleted branch's conversations leave the pins, New Chat's slots of their first messages say they were deleted,
  // and its page is left for its project's page (Branches), which takes its place on a phone.
  const branchesDeleted = ({ projectId, branchNames, sessionIds }: ArchivedBranchesDeleted) => {
    if (pins && sessionIds.length) pins.setSessionPins(sessionIds.map((sessionId) => ({ sessionId, projectId })), false);
    markNewChatsDeleted({ sessionIds });
    const { projectId: routeProject, branchName } = route.current;
    if (routeProject === projectId && branchName && branchNames.includes(branchName)) navigate({ to: APP_ROUTE_PATHS.projectBranches, params: { projectId }, replace: phone });
  };
  // A deleted project leaves the pins, its chats' slots in New Chat say they were deleted, and its pages are left for
  // home, on a phone for the sidebar.
  const projectDeleted = (projectId: string) => {
    if (route.current.projectId === projectId) {
      if (phone) showSidebar({ gone: true });
      else navigate({ to: APP_ROUTE_PATHS.home });
    }
    markNewChatsDeleted({ projectId });
    if (pins) {
      const remaining = pins.pinnedItems.filter((item) => (item.type === "project" ? item.id !== projectId : item.projectId !== projectId));
      if (remaining.length !== pins.pinnedItems.length) pins.setPinnedItems(remaining);
    }
    void queryClient.invalidateQueries({ queryKey: ["getProjects"] });
  };

  const request = dialog?.request;
  const key = dialog?.id;
  const shown = dialog?.open ?? false;
  return (
    <ArchiveDialogsContext.Provider value={open}>
      {children}
      {request?.kind === "archive" ? <ArchiveBranchesDialog key={key} open={shown} onOpenChange={onOpenChange} branches={request.branches} /> : null}
      {request?.kind === "unarchive" ? <UnarchiveBranchesDialog key={key} open={shown} onOpenChange={onOpenChange} branches={request.branches} /> : null}
      {request?.kind === "delete" ? (
        <DeleteArchivedBranchesDialog key={key} open={shown} onOpenChange={onOpenChange} branches={request.branches} onDeleted={branchesDeleted} />
      ) : null}
      {request?.kind === "archive-project" ? <ArchiveProjectDialog key={key} open={shown} onOpenChange={onOpenChange} project={request.project} /> : null}
      {request?.kind === "unarchive-project" ? <UnarchiveProjectDialog key={key} open={shown} onOpenChange={onOpenChange} project={request.project} /> : null}
      {request?.kind === "delete-project" ? (
        <DeleteProjectDialog key={key} open={shown} onOpenChange={onOpenChange} project={request.project} onDeleted={projectDeleted} />
      ) : null}
      {request?.kind === "stop-and-archive" ? (
        <StopAndArchiveDialog key={key} open={shown} onOpenChange={onOpenChange} previews={request.previews} others={request.others ?? []} deps={{ openDialog: open, openHref }} />
      ) : null}
      {request?.kind === "unarchive-session-branch" ? (
        <UnarchiveBranchAndSessionDialog key={key} open={shown} onOpenChange={onOpenChange} session={request.session} branch={request.branch} />
      ) : null}
    </ArchiveDialogsContext.Provider>
  );
}
