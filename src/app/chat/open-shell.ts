/**
 * The shells among a chat's commands: the terminals its person opened (the Shell view, `otti shell`). The lists of
 * commands show one with the Shell view's name and icon, and choosing it opens it there: the same terminal, whichever
 * tab, device or CLI opened it.
 */
import { useCallback } from "react";
import { useOpenHref } from "@/app/archive/session-archive-model";
import { branchViewHref } from "@/app/branch/branch-views";
import { useSidebarLayout } from "@/app/components/use-sidebar-layout";
import { APP_ROUTE_PATHS, resolveRoutePath } from "@/app/route-paths";
import { routeWorkspaceSessionId } from "@/platform-lib/workspace-request-context";
import { useOptionalChatSidePanel, withPanelRequest } from "./chat-side-panel";
import type { ActiveProcessRun } from "./running-processes-banner";

/** The terminal by which the Shell view shows a run: a shell that runs. Null for a command, a shell that ended, one whose
 * stop its worker couldn't confirm, and one its chat has moved away from. */
export function openableShell(run: Pick<ActiveProcessRun, "shell" | "status">): string | null {
  return run.status === "running" || run.status === "starting" ? (run.shell?.terminalId ?? null) : null;
}

/**
 * Opens a shell (`openableShell`) in its chat's Shell view: beside the chat, or over it on a phone. A sub-agent's shell,
 * and one of a chat that isn't open here, opens with its chat. Where the page has no room for the view, its page shows
 * it.
 */
export function useOpenShell(): (run: ActiveProcessRun) => void {
  const panels = useOptionalChatSidePanel();
  const openHref = useOpenHref();
  const phone = useSidebarLayout() === "phone";
  // Unknown until the page is measured (null): taken as room, as the view then shows once it is.
  const room = phone || panels?.room !== false;
  const openPanel = panels?.enabled ? panels.openPanel : undefined;
  return useCallback(
    (run) => {
      const terminal = openableShell(run);
      if (!terminal || !run.sessionId || run.target?.type !== "project") return;
      const { sessionId, target: { projectId, branchName } } = run;
      if (!room) return openHref(branchViewHref("shell", { projectId, branchName, sessionId, terminal }));
      if (openPanel && routeWorkspaceSessionId() === sessionId) return openPanel("shell", { terminal }, { focus: true });
      const pathname = resolveRoutePath(APP_ROUTE_PATHS.branchChat, { projectId, branchName, sessionId });
      if (pathname) openHref(withPanelRequest({ pathname, search: "", hash: "" }, { view: "shell", place: { terminal } }));
    },
    [openHref, openPanel, room],
  );
}
