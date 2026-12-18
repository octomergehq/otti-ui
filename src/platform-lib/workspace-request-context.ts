/** Capture the chat workspace at request creation; retries must reuse it. */
export function routeWorkspaceSessionId(pathname = typeof location === "undefined" ? "" : location.pathname): string | undefined {
  const match = /^(?:\/b\/[^/]+\/[^/]+|\/workspace)\/chat\/([^/]+)\/?$/.exec(pathname);
  if (!match) return undefined;
  try { return decodeURIComponent(match[1]!); } catch { return undefined; }
}
export function workspaceSessionHeaders(sessionId = routeWorkspaceSessionId()): Record<string, string> {
  return sessionId ? { "X-R5D-Session-Id": sessionId } : {};
}

export function branchWorkspaceHeaders(path: string, params: Record<string, unknown> = {}, pathname = typeof location === "undefined" ? "" : location.pathname): Record<string, string> {
  if (!path.startsWith("/projects/:projectId/branches/:branchName/")) return {};
  const sessionId = routeWorkspaceSessionId(pathname);
  if (!sessionId) return {};
  const branch = /^\/b\/([^/]+)\/([^/]+)\/chat\//.exec(pathname);
  if (branch) {
    try { if (decodeURIComponent(branch[1]!) !== params.projectId || decodeURIComponent(branch[2]!) !== params.branchName) return {}; }
    catch { return {}; }
  }
  return workspaceSessionHeaders(sessionId);
}
