import { createClient, isErrorResponse } from "@richie-rpc/client";
import { QueryClient } from "@tanstack/react-query";
import { authClient } from "@/platform-lib/auth-client";
import { noteServerTime } from "@/platform-lib/server-clock";
import { branchWorkspaceHeaders, workspaceSessionHeaders } from "@/platform-lib/workspace-request-context";
import { contract } from "../../contract";
import { MACHINE_READ_AGING_MS } from "../../shared/external-freshness";
import { readJsonResponse, rejectMalformedJsonErrorResponse } from "../../shared/http-response";
import { isPublicSessionPagePath } from "../../shared/public-sessions";
import { teamAccountPath } from "../../shared/team-account";
import { isWrappedSharePagePath } from "../../shared/wrapped";
import { desktop } from "@/app/desktop/bridge";
import { desktopUnauthorized, noticeBrowserOnly } from "@/app/desktop/browser-only";
import { leaveForSignIn } from "@/app/sign-in-return";
import { noticeRecentSignInRefusal } from "@/app/recent-sign-in-requests";
import { withApproval } from "@/app/approvals/approval-requests";
import { proofHeaders } from "@/app/confirmation/proof";
import { withConfirmation } from "@/app/confirmation/questions";
import { phone } from "@/app/phone/bridge";
import { chatReadable, chatReadsHeld, goneChatError } from "@/app/chat/deleted-chats";
import { createQueryApi } from "./query-api";
import { withRefusals } from "./refusals";

export { isErrorResponse };

let unauthorizedSignOutPromise: Promise<unknown> | null = null;
/** Set while the page loses its session on purpose (the person logs out, the account deletes itself): a 401 of a
 * request still in flight then signs nothing out, and the page goes where it decides, never to the sign-in. */
let signingOutOnPurpose = false;

/** The page is about to lose its session on purpose (`true`), or kept it after all (`false`). */
export function expectSignOut(expected: boolean) {
  signingOutOnPurpose = expected;
}

/** Whether the page is losing its session on purpose. */
export const signOutExpected = () => signingOutOnPurpose;

function logOutUnauthorizedUser() {
  if (signingOutOnPurpose) return Promise.resolve();
  // The desktop app holds the sign-in itself: it checks it again and the page shows the app's sign-in when it
  // ended, without a web sign-out or a page load.
  if (desktop) {
    desktopUnauthorized();
    return Promise.resolve();
  }
  // Inside the iPhone app the session that ended was its web view's: the app keeps its own sign-in, which approving
  // again gives a new session. The page shows the app's sign-in where it is, so the new session comes back to this
  // page, and signs the phone out of nothing.
  if (phone) {
    queryClient.setQueryData(["auth", "session"], null);
    return Promise.resolve();
  }
  if (!unauthorizedSignOutPromise) {
    unauthorizedSignOutPromise = authClient.signOut()
      .catch((error) => {
        console.error("Failed to sign out after unauthorized API response", error);
      })
      .finally(() => {
        unauthorizedSignOutPromise = null;
        leaveForSignIn();
      });
  }

  return unauthorizedSignOutPromise;
}

// Header values are captured before the client yields while constructing a request.
const createRpcClient = (baseUrl: string) => createClient(withRefusals(contract), {
  baseUrl,
  headers: () => ({
    // A read goes out at once. Chrome sends the requests for one address one after the other otherwise, across all of the
    // app's tabs, as the first answer may do for the others. The API's answers are `no-store`, so none ever does, and each
    // tab only waited for the others' reads. The server answers those that come at the same moment with one read.
    "cache-control": "no-cache",
    // The proof that the page's person confirmed it's them, as it is when the request goes out.
    ...proofHeaders(),
  }),
  onResponse: async (response) => {
    noteServerTime(response);
    // A published conversation's page and a shared Wrapped's are anyone's,
    // signed in or not: a read there that needs a sign-in (a session chip's, say) just fails, and never signs the visitor
    // out or leaves the page.
    if (response.status === 401 && !isPublicSessionPagePath(window.location.pathname) && !isWrappedSharePagePath(window.location.pathname)) {
      void logOutUnauthorizedUser();
    }
    // Inside the desktop app, what only a browser session may do is offered in the system browser.
    if (desktop && response.status === 403) void noticeBrowserOnly(response.clone());
    // Where signing in again confirms it's the person: "Confirm it's you" (src/app/recent-sign-in.tsx).
    else if (response.status === 403) void noticeRecentSignInRefusal(response.clone());
    await rejectMalformedJsonErrorResponse(response);
  },
});
const rpcClient = createRpcClient("/api");

// Bind workspace selection to this call, including explicit per-chat headers.
// Inventory and settings requests do not inherit whichever chat is open.
// A read that names a chat (its `sessionId`) waits while this tab deletes the chat, and never goes out once the chat
// is gone for this tab: it fails as the server's not found would (src/app/chat/deleted-chats.ts).
function scopedRpcClient(sessionId?: string, fixed = false, rpc = rpcClient): typeof rpcClient {
  return Object.fromEntries(Object.entries(rpc).map(([name, method]) => [name, (options: any = {}) => {
    const endpoint = contract[name as keyof typeof contract];
    const context = fixed
      ? endpoint.path.startsWith("/projects/:projectId/branches/:branchName/") ? workspaceSessionHeaders(sessionId ?? "") : {}
      : branchWorkspaceHeaders(endpoint.path, options.params);
    const headers = new Headers(context);
    new Headers(options.headers).forEach((value, key) => headers.set(key, value));
    // What waits for the person asks them where the page is, and then goes on: "Confirm it's you" in a browser, and
    // inside the desktop app the approval of the account's owner.
    const send = () => withConfirmation(() => withApproval(async () => (method as (...args: any[]) => unknown)({ ...options, headers })));
    const chat = endpoint.type === "standard" && endpoint.method === "GET" ? namedChat(options) : null;
    if (!chat || !chatReadsHeld(chat)) return send();
    return chatReadable(chat).then((readable) => (readable ? send() : Promise.reject(goneChatError())));
  }])) as typeof rpcClient;
}
/** The chat a request names: its `sessionId`, in its path or its query. */
function namedChat(options: { params?: { sessionId?: unknown }; query?: { sessionId?: unknown } }): string | null {
  const sessionId = options.params?.sessionId ?? options.query?.sessionId;
  return typeof sessionId === "string" && sessionId ? sessionId : null;
}
export const client = scopedRpcClient();
export function workspaceApiForSession(sessionId: string | undefined) {
  return createQueryApi(scopedRpcClient(sessionId, true), contract);
}

// Create React Query hooks
export const api = createQueryApi(client, contract);

export type AccountApi = { client: typeof client; api: typeof api };
const teamAccountApis = new Map<string, AccountApi>();
/** The routes of a team's own account (`teamAccountPath`): what the same routes answer for one's own. The parts of the app
 * that work on either take them from `useAccount` (src/app/account-scope.tsx). */
export function teamAccountApi(slug: string): AccountApi {
  const known = teamAccountApis.get(slug);
  if (known) return known;
  const teamClient = scopedRpcClient(undefined, false, createRpcClient(teamAccountPath(slug)));
  const made = { client: teamClient, api: createQueryApi(teamClient, contract) };
  teamAccountApis.set(slug, made);
  return made;
}

// Create Query Client instance
export const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      staleTime: 1000 * 60 * 5, // 5 minutes
      retry: 1,
    },
  },
});

// Whether a worker can take work changes by itself, so a view that shows the workers again (New Chat opened again, a
// tab shown again, the network back) reads them at once, unless their last read is as fresh as a view's poll keeps it.
// Until that read is there, the last one keeps the state it read (`machineReadNow`).
queryClient.setQueryDefaults(["getUserWorkers"], { staleTime: MACHINE_READ_AGING_MS });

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
