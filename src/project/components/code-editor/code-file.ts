import { codeSearchParams, type CodeFileListResponse, type CodeSearchQuery, type CodeSearchResponse } from "../../../../shared/code-search";
import { buildCodeApiPath, type CodeSource } from "../branch-code-loader";

/** A text file of a branch's checkout as the code editor reads it (`/code/preview`). */
export type CodeFile = {
  path: string;
  size: number;
  content: string;
  /** Only the first 1 MiB is in `content`. */
  truncated: boolean;
  /** The version of the whole file as stored, which a save expects; null where the source has none (skill files). */
  sha256: string | null;
  /** Never for a team's reader (a shared session's branch), whatever the answer says. */
  editable: boolean;
  /** Why the editor can't save it, for people; null when it can. */
  readOnlyReason: string | null;
};

/** A read that failed: `status` 404 (the synchronized copy has no such file), 415 (not text) or another. */
export class CodeFileError extends Error {
  constructor(
    message: string,
    readonly status: number | null,
  ) {
    super(message);
  }
}

/** The server's reason for a refusal, else a fallback naming its status. */
async function refusal(response: Response): Promise<string> {
  try {
    const body = (await response.json()) as { error?: unknown };
    if (typeof body?.error === "string" && body.error.trim()) return body.error.trim();
  } catch {
    /* Not a JSON error. */
  }
  return `Failed to load the file (HTTP ${response.status})`;
}

/** Reads a text file of the source's synchronized working tree, `path` in the viewer's form (`/src/app.ts`). */
export async function loadCodeFile(fetchImpl: typeof fetch, source: CodeSource, path: string, signal?: AbortSignal): Promise<CodeFile> {
  const query = new URLSearchParams({ path });
  let response: Response;
  try {
    response = await fetchImpl(`${buildCodeApiPath(source, "/preview")}?${query.toString()}`, { signal });
  } catch (error) {
    if (signal?.aborted) throw error;
    throw new CodeFileError(error instanceof Error && error.message ? error.message : "The file could not be loaded", null);
  }
  if (!response.ok) throw new CodeFileError(await refusal(response), response.status);
  const payload = (await response.json()) as Partial<CodeFile> | null;
  if (!payload || payload.path !== path || typeof payload.content !== "string" || typeof payload.truncated !== "boolean")
    throw new CodeFileError("The server returned an invalid file. Reload it or download the file.", null);
  const sha256 = typeof payload.sha256 === "string" && /^[a-f0-9]{64}$/.test(payload.sha256) ? payload.sha256 : null;
  // A reader of a shared session's branch never edits it, whatever the answer says (the server says so too).
  const editable = source.kind === "branch" && payload.editable === true && sha256 !== null && !payload.truncated;
  return {
    path,
    size: typeof payload.size === "number" ? payload.size : payload.content.length,
    content: payload.content,
    truncated: payload.truncated,
    sha256,
    editable,
    readOnlyReason: editable ? null : typeof payload.readOnlyReason === "string" && payload.readOnlyReason ? payload.readOnlyReason : null,
  };
}

/** The raw file's address (`/code/raw`), for downloads and pictures. */
export function codeRawUrl(source: CodeSource, path: string, version: number | string = 0): string {
  const query = new URLSearchParams({ path, v: String(version) });
  return `${buildCodeApiPath(source, "/raw")}?${query.toString()}`;
}

/** A read of the source's files list or a search, refused or unanswered: the server's reason, else the status. */
async function readJson<T>(fetchImpl: typeof fetch, url: string, signal: AbortSignal | undefined, valid: (payload: unknown) => payload is T): Promise<T> {
  let response: Response;
  try {
    response = await fetchImpl(url, { signal, headers: { Accept: "application/json" } });
  } catch (error) {
    if (signal?.aborted) throw error;
    throw new CodeFileError(error instanceof Error && error.message ? error.message : "The server didn't answer", null);
  }
  if (!response.ok) throw new CodeFileError(await refusal(response), response.status);
  const payload: unknown = await response.json().catch(() => null);
  if (!valid(payload)) throw new CodeFileError("The server answered something unexpected. Try again.", null);
  return payload;
}

/** Every file of the source for Go to file (`/code/files`), in the viewer's form (`/src/app.ts`). */
export function loadCodeFileList(fetchImpl: typeof fetch, source: CodeSource, signal?: AbortSignal): Promise<CodeFileListResponse> {
  return readJson(fetchImpl, buildCodeApiPath(source, "/files"), signal, (payload): payload is CodeFileListResponse =>
    !!payload && typeof payload === "object" && Array.isArray((payload as CodeFileListResponse).files) && typeof (payload as CodeFileListResponse).truncated === "boolean");
}

/** The source's files searched for `query` (`/code/search`). */
export function searchCode(fetchImpl: typeof fetch, source: CodeSource, query: CodeSearchQuery, signal?: AbortSignal): Promise<CodeSearchResponse> {
  return readJson(fetchImpl, `${buildCodeApiPath(source, "/search")}?${codeSearchParams(query).toString()}`, signal, (payload): payload is CodeSearchResponse =>
    !!payload && typeof payload === "object" && Array.isArray((payload as CodeSearchResponse).files) && typeof (payload as CodeSearchResponse).matchCount === "number");
}

/** A path as people read it: without the leading slash (`src/app.ts`). */
export const displayCodePath = (path: string) => path.replace(/^\/+/, "");
/** The folder of a path as people read it (`src/components`), empty at the top. */
export function displayCodeFolder(path: string): string {
  const shown = displayCodePath(path);
  const slash = shown.lastIndexOf("/");
  return slash < 0 ? "" : shown.slice(0, slash);
}
export const codeFileName = (path: string) => path.split("/").filter(Boolean).at(-1) ?? path;
