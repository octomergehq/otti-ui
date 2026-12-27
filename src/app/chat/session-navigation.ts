import type { useNavigate } from "@richie-router/react";
import type { SessionTarget } from "../../../shared/session-target";
import { APP_ROUTE_PATHS, resolveRoutePath } from "@/app/route-paths";

type Navigate = ReturnType<typeof useNavigate>;

export function getChatSessionHref(target: SessionTarget, sessionId: string): string {
  const href =
    target.type === "workspace"
      ? resolveRoutePath(APP_ROUTE_PATHS.workspaceChat, { sessionId })
      : resolveRoutePath(APP_ROUTE_PATHS.branchChat, {
          projectId: target.projectId,
          branchName: target.branchName,
          sessionId,
        });

  if (!href) throw new Error("Unable to resolve the chat's address");
  return href;
}

export function getChatSessionTextHref(target: SessionTarget, sessionId: string): string {
  const href =
    target.type === "workspace"
      ? resolveRoutePath(APP_ROUTE_PATHS.workspaceChatText, { sessionId })
      : resolveRoutePath(APP_ROUTE_PATHS.branchChatText, {
          projectId: target.projectId,
          branchName: target.branchName,
          sessionId,
        });

  if (!href) throw new Error("Unable to resolve the address of the chat's text");
  return href;
}

/** Current query parameters as a router `search` record; undefined when empty. */
export function searchRecord(searchStr: string): Record<string, string> | undefined {
  const entries = [...new URLSearchParams(searchStr).entries()];
  return entries.length ? Object.fromEntries(entries) : undefined;
}

export function navigateToChatSession(
  navigate: Navigate,
  target: SessionTarget,
  sessionId: string,
  options: { replace?: boolean; search?: Record<string, string> } = {},
): void {
  if (target.type === "workspace") {
    navigate({ to: APP_ROUTE_PATHS.workspaceChat, params: { sessionId }, search: options.search, replace: options.replace });
    return;
  }

  navigate({
    to: APP_ROUTE_PATHS.branchChat,
    params: { projectId: target.projectId, branchName: target.branchName, sessionId },
    search: options.search,
    replace: options.replace,
  });
}
