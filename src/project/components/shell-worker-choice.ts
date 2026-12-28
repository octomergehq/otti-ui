import { workerSelectable, type PromptWorker } from "@/app/chat/worker-selection";

/**
 * Which worker a branch's Shell page opens its shell on. Opening a
 * shell on a worker also prepares the branch's checkout there, so the page
 * opens one by itself only when the choice is clear, and otherwise waits for
 * the person to choose.
 */

/** The query parameter of a link that names the worker for the Shell page. */
export const SHELL_WORKER_PARAM = "worker";
/** The query parameter of a link that names the chat whose shell the Shell page shows: a chat's Shell link and its
 * terminal's Expand, so that the page attaches the shell the chat's panel runs. */
export const SHELL_SESSION_PARAM = "session";

/** The query parameter of an address that names one of the running shells there, which the Shell page or the chat's
 * Shell view shows and then takes out of the address. */
export const SHELL_TERMINAL_PARAM = "terminal";

/** A link to a branch's Shell page (`shellPagePath`) that opens its shell on `worker`, or shows the shell of the chat
 * `session` names; with `terminal`, that one of its running shells. */
export function shellPageHref(shellPagePath: string, link: { worker?: string | null; session?: string | null; terminal?: string | null } = {}): string {
  const params = new URLSearchParams();
  if (link.session) params.set(SHELL_SESSION_PARAM, link.session);
  if (link.worker) params.set(SHELL_WORKER_PARAM, link.worker);
  if (link.terminal) params.set(SHELL_TERMINAL_PARAM, link.terminal);
  const query = params.toString();
  return query ? `${shellPagePath}?${query}` : shellPagePath;
}

/** The worker a Shell page address names, if any. */
export function linkedShellWorker(search: string): string | null {
  return new URLSearchParams(search).get(SHELL_WORKER_PARAM) || null;
}

/** The chat a Shell page address names, if any. */
export function linkedShellSession(search: string): string | null {
  return new URLSearchParams(search).get(SHELL_SESSION_PARAM) || null;
}

/** The running shell a Shell page address names, if any. */
export function linkedShellTerminal(search: string): string | null {
  return new URLSearchParams(search).get(SHELL_TERMINAL_PARAM) || null;
}

/** The address without the worker it names, or null when it names none. */
export function withoutLinkedShellWorker(href: string): string | null {
  const url = new URL(href);
  if (!url.searchParams.has(SHELL_WORKER_PARAM)) return null;
  url.searchParams.delete(SHELL_WORKER_PARAM);
  return `${url.pathname}${url.search}${url.hash}`;
}

/**
 * The worker the Shell page opens its first shell on by itself, or null while
 * the person chooses:
 *
 * 1. the worker the link names (the chat's, for a chat's shell);
 * 2. else the one this tab chose for the branch before;
 *
 * each while it is listed, even while it reconnects: its shell opens, or
 * reattaches, once it is back. Else the only worker with a workspace, once it
 * is ready. A remote holds no checkout of the branch: it is used only when the
 * person chooses it. With several workers and no link or earlier choice, the
 * person chooses: a worker that is still connecting, or one they mean to
 * start, may be the one they want.
 */
export function initialShellWorker(workers: readonly PromptWorker[], hints: { linked: string | null; saved: string | null }): string | null {
  for (const label of [hints.linked, hints.saved]) {
    if (label !== null && workers.some((worker) => worker.label === label)) return label;
  }
  const workspaceWorkers = workers.filter((worker) => !worker.remote);
  const only = workspaceWorkers.length === 1 ? workspaceWorkers[0]! : null;
  return only !== null && workerSelectable(only) ? only.label : null;
}
