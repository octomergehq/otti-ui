type ChatHeaderSessionTarget = { type: "project"; projectId: string; branchName: string } | { type: "workspace" } | undefined;

/** The branch whose header a chat shows: the session's target, else the route's while the session loads. */
export type ChatHeaderBranchNavigation = { projectId: string; branchName: string };

export function resolveChatHeaderBranchNavigation(input: {
  routeProjectId?: string;
  routeBranchName?: string;
  sessionTarget: ChatHeaderSessionTarget;
}): ChatHeaderBranchNavigation | null {
  if (input.sessionTarget?.type === "workspace") return null;
  const projectId = input.sessionTarget?.type === "project" ? input.sessionTarget.projectId : input.routeProjectId;
  const branchName = input.sessionTarget?.type === "project" ? input.sessionTarget.branchName : input.routeBranchName;
  return projectId && branchName ? { projectId, branchName } : null;
}
