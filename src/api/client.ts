import { createClient, isErrorResponse } from "@richie-rpc/client";
import { createTanstackQueryApi } from "@richie-rpc/react-query";
import { QueryClient } from "@tanstack/react-query";
import { authClient } from "@/platform-lib/auth-client";
import { branchWorkspaceHeaders, workspaceSessionHeaders } from "@/platform-lib/workspace-request-context";
import { contract } from "../../contract";
import { readJsonResponse, rejectMalformedJsonErrorResponse } from "../../shared/http-response";
import { isPublicSessionPagePath } from "../../shared/public-sessions";
import { isWrappedSharePagePath } from "../../shared/wrapped";
import { desktop } from "@/app/desktop/bridge";
import { desktopUnauthorized, noticeBrowserOnly } from "@/app/desktop/browser-only";

export { isErrorResponse };

let unauthorizedSignOutPromise: Promise<unknown> | null = null;
/** Set while the page loses its session on purpose (its account deletes itself): a 401 of a request still in
 * flight then signs nothing out, and the page goes where it decides. */
let signingOutOnPurpose = false;

/** The page is about to lose its session on purpose (`true`), or kept it after all (`false`). */
export function expectSignOut(expected: boolean) {
  signingOutOnPurpose = expected;
}

function logOutUnauthorizedUser() {
  if (signingOutOnPurpose) return Promise.resolve();
  // Inside Otti Desktop the app holds the sign-in: it checks it again and the page shows the app's sign-in when it
  // ended, without a web sign-out or a page load.
  if (desktop) {
    desktopUnauthorized();
    return Promise.resolve();
  }
  if (!unauthorizedSignOutPromise) {
    unauthorizedSignOutPromise = authClient.signOut()
      .catch((error) => {
        console.error("Failed to sign out after unauthorized API response", error);
      })
      .finally(() => {
        unauthorizedSignOutPromise = null;
        window.location.replace("/");
      });
  }

  return unauthorizedSignOutPromise;
}

// Create RPC client
// Header values are captured before the client yields while constructing a request.
const rpcClient = createClient(contract, {
  baseUrl: "/api",
  onResponse: async (response) => {
    // A published conversation's page and a shared Wrapped's are anyone's,
    // signed in or not: a read there that needs a sign-in (a session chip's, say) just fails, and never signs the visitor
    // out or leaves the page.
    if (response.status === 401 && !isPublicSessionPagePath(window.location.pathname) && !isWrappedSharePagePath(window.location.pathname)) {
      void logOutUnauthorizedUser();
    }
    // Inside Otti Desktop, what only a browser session may do is offered in the system browser.
    if (desktop && response.status === 403) void noticeBrowserOnly(response.clone());
    await rejectMalformedJsonErrorResponse(response);
  },
});

// Bind workspace selection to this call, including explicit per-chat headers.
// Inventory and settings requests do not inherit whichever chat is open.
function scopedRpcClient(sessionId?: string, fixed = false): typeof rpcClient {
  return Object.fromEntries(Object.entries(rpcClient).map(([name, method]) => [name, (options: any = {}) => {
    const endpoint = contract[name as keyof typeof contract];
    const context = fixed
      ? endpoint.path.startsWith("/projects/:projectId/branches/:branchName/") ? workspaceSessionHeaders(sessionId ?? "") : {}
      : branchWorkspaceHeaders(endpoint.path, options.params);
    const headers = new Headers(context);
    new Headers(options.headers).forEach((value, key) => headers.set(key, value));
    return (method as (...args: any[]) => unknown)({ ...options, headers });
  }])) as typeof rpcClient;
}
export const client = scopedRpcClient();
export function workspaceApiForSession(sessionId: string | undefined) {
  return createTanstackQueryApi(scopedRpcClient(sessionId, true), contract);
}

// Create React Query hooks
export const api = createTanstackQueryApi(client, contract);

// Create Query Client instance
export const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      staleTime: 1000 * 60 * 5, // 5 minutes
      retry: 1,
    },
  },
});

// The durable runtime transport is shared by the chat and workspace UI.
export class ApiError extends Error {
  constructor(readonly status: number, message: string) { super(message); }
}
export async function request<T>(path: string, options: RequestInit = {}): Promise<T> {
  const response = await fetch(path, {
    ...options,
    credentials: "same-origin",
    headers: { ...(options.body ? { "content-type": "application/json" } : {}), ...options.headers },
  });
  const body = await readJsonResponse<{ error?: string } & T>(response);
  if (!response.ok) throw new ApiError(response.status, body.error ?? "Request failed");
  return body as T;
}
export interface ProductUser { id: string; name: string; email: string; image: string | null; handle: string }
export interface ProductProject { id: string; slug: string; name: string; ownerId: string }
export interface ProductSession { id: string; name: string | null; projectId: string | null; branchName: string | null; state: string | null; revision: number | null; activeRunId: string | null }
export interface ProductNode { nodeId: string; parentId: string | null; revision: number; runId: string | null; payload: unknown }
export interface SessionSnapshot { sessionId: string; userId: string; state: string; revision: number; activeRunId: string | null }
export interface WorkspaceSnapshot { initialized: boolean; head: string | null; blocked: { code: string; message: string } | null; files: string[] | null; workbench: { id: string; branch: string }; runs: Record<string, { state: string }> }
