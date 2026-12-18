/**
 * Directory loading for the read-only branch code viewer.
 *
 * One loader serves one source (a project's branch, or a shared session's). It deduplicates concurrent loads of a
 * directory, keeps failed loads failed until an explicit retry (a failure must
 * never re-trigger itself through a render), and drops every response that
 * arrives after the loader was disposed, so a project or branch switch can
 * never paint the previous tree.
 */

import { isPublicReadTeam, PUBLIC_SESSIONS_BASE_PATH } from "../../../shared/public-sessions";

export type CodePreviewKind = "text" | "image" | "binary";

export type CodeEntry = {
  name: string;
  path: string;
  type: "file" | "directory";
  size: number | null;
  mimeType: string | null;
  previewKind: CodePreviewKind;
};

export type CodeDirectoryResponse = {
  directory: string;
  entries: CodeEntry[];
};

export type DirectoryLoadState =
  | { status: "loading"; entries: CodeEntry[] }
  | { status: "ready"; entries: CodeEntry[] }
  | {
      status: "error";
      entries: CodeEntry[];
      error: string;
      /** The server said the read can be retried (storage is busy or briefly unavailable). */
      retryable: boolean;
      /** The server's suggested wait before retrying, when it sent one. */
      retryAfterMs?: number;
    };

export const ROOT_DIRECTORY = "/";
export const DEFAULT_DIRECTORY_REQUEST_TIMEOUT_MS = 30_000;

/**
 * Whose files the code viewer reads: a branch of the owner's project, through its routes
 * (`/api/projects/<project>/branches/<branch>/code`), or, for a member of a team, the branch of a session shared with
 * the team, through the team's read-only routes (`/api/teams/<team>/sessions/<session>/code`),
 * which the reader never edits; for anyone reading a published conversation
 * (`PUBLIC_READ_TEAM`), its public routes (`/api/public/sessions/<session>/code`).
 */
export type CodeSource = { kind: "branch"; projectId: string; branchName: string } | { kind: "team"; team: string; sessionId: string };

export function buildCodeApiPath(source: CodeSource, suffix = ""): string {
  return source.kind === "branch"
    ? `/api/projects/${encodeURIComponent(source.projectId)}/branches/${encodeURIComponent(source.branchName)}/code${suffix}`
    : `${isPublicReadTeam(source.team) ? PUBLIC_SESSIONS_BASE_PATH : `/api/teams/${encodeURIComponent(source.team)}/sessions`}/${encodeURIComponent(source.sessionId)}/code${suffix}`;
}

export function buildDirectoryRequestUrl(source: CodeSource, directory: string): string {
  const searchParams = new URLSearchParams();
  if (directory !== ROOT_DIRECTORY) searchParams.set("dir", directory);
  return `${buildCodeApiPath(source)}${searchParams.size > 0 ? `?${searchParams.toString()}` : ""}`;
}

export type DirectoryLoadFailure = { error: string; retryable: boolean; retryAfterMs?: number };

/**
 * Turn a non-OK listing response into what the viewer shows. The server's
 * JSON error is the message (for example that the branch has no
 * synchronized files yet); a bare status is a fallback, not a substitute for it.
 */
export async function describeDirectoryLoadFailure(response: Response): Promise<DirectoryLoadFailure> {
  let message: string | undefined;
  let retryableBody = false;
  try {
    const body = (await response.json()) as { error?: unknown; retryable?: unknown };
    if (typeof body?.error === "string" && body.error.trim().length > 0) message = body.error.trim();
    retryableBody = body?.retryable === true;
  } catch {
    /* Not JSON: an edge or proxy error page. */
  }
  const retryable = retryableBody || response.status === 502 || response.status === 503 || response.status === 504;
  const retryAfterSeconds = Number(response.headers.get("Retry-After"));
  const retryAfterMs = Number.isFinite(retryAfterSeconds) && retryAfterSeconds > 0 ? retryAfterSeconds * 1000 : undefined;
  return {
    error: message ?? `Failed to load files (HTTP ${response.status})`,
    retryable,
    ...(retryAfterMs !== undefined ? { retryAfterMs } : {}),
  };
}

export type BranchCodeDirectoryLoader = {
  /** The cached or freshly loaded listing, or null when the load failed or the loader is gone. */
  load(directory: string, options?: { force?: boolean }): Promise<CodeDirectoryResponse | null>;
  /** An explicit retry after a failure; the only thing that repeats a failed request. */
  retry(directory: string): Promise<CodeDirectoryResponse | null>;
  getState(directory: string): DirectoryLoadState | undefined;
  /** Abort in-flight requests and ignore anything that still arrives. */
  dispose(): void;
};

export function createBranchCodeDirectoryLoader(options: {
  source: CodeSource;
  onStateChange: (directory: string, state: DirectoryLoadState) => void;
  fetchImpl?: typeof fetch;
  requestTimeoutMs?: number;
}): BranchCodeDirectoryLoader {
  const fetchImpl = options.fetchImpl ?? fetch;
  const requestTimeoutMs = options.requestTimeoutMs ?? DEFAULT_DIRECTORY_REQUEST_TIMEOUT_MS;
  const states = new Map<string, DirectoryLoadState>();
  const inFlight = new Map<string, { promise: Promise<CodeDirectoryResponse | null>; controller: AbortController }>();
  let disposed = false;

  const publish = (directory: string, state: DirectoryLoadState): void => {
    if (disposed) return;
    states.set(directory, state);
    options.onStateChange(directory, state);
  };

  const request = async (directory: string): Promise<CodeDirectoryResponse | null> => {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(new Error(`Timed out after ${Math.round(requestTimeoutMs / 1000)}s waiting for the file listing`)), requestTimeoutMs);
    const previousEntries = states.get(directory)?.entries ?? [];
    const promise = (async (): Promise<CodeDirectoryResponse | null> => {
      try {
        const response = await fetchImpl(buildDirectoryRequestUrl(options.source, directory), {
          signal: controller.signal,
          headers: { Accept: "application/json" },
        });
        if (disposed) return null;
        if (!response.ok) {
          const failure = await describeDirectoryLoadFailure(response);
          if (disposed) return null;
          publish(directory, { status: "error", entries: previousEntries, ...failure });
          return null;
        }
        const payload = (await response.json()) as CodeDirectoryResponse;
        if (disposed) return null;
        if (!payload || !Array.isArray(payload.entries)) {
          publish(directory, { status: "error", entries: previousEntries, error: "The server returned an invalid file listing", retryable: true });
          return null;
        }
        publish(directory, { status: "ready", entries: payload.entries });
        return payload;
      } catch (error) {
        if (disposed) return null;
        const reason = controller.signal.aborted && controller.signal.reason instanceof Error ? controller.signal.reason : error;
        publish(directory, {
          status: "error",
          entries: previousEntries,
          error: reason instanceof Error && reason.message ? reason.message : "Failed to load files",
          retryable: true,
        });
        return null;
      } finally {
        clearTimeout(timeout);
        if (inFlight.get(directory)?.controller === controller) inFlight.delete(directory);
      }
    })();
    inFlight.set(directory, { promise, controller });
    publish(directory, { status: "loading", entries: previousEntries });
    return promise;
  };

  return {
    load(directory, loadOptions = {}) {
      if (disposed) return Promise.resolve(null);
      const active = inFlight.get(directory);
      if (active) return active.promise;
      const cached = states.get(directory);
      if (!loadOptions.force && cached?.status === "ready") return Promise.resolve({ directory, entries: cached.entries });
      // A failed directory stays failed until it is explicitly retried or
      // refreshed; rendering must not be able to turn an error into a request.
      if (!loadOptions.force && cached?.status === "error") return Promise.resolve(null);
      return request(directory);
    },
    retry(directory) {
      return this.load(directory, { force: true });
    },
    getState(directory) {
      return states.get(directory);
    },
    dispose() {
      disposed = true;
      for (const { controller } of inFlight.values()) controller.abort(new Error("Superseded"));
      inFlight.clear();
    },
  };
}
