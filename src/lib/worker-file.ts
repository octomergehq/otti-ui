import {
  CONVERSATION_FILE_KINDS,
  CONVERSATION_FILE_SOURCES,
  CONVERSATION_FILE_UNAVAILABLE,
  RECORDED_VERSION_REASONS,
  ownConversationFileUrl,
  publicConversationFileUrl,
  recordedVersionReasonText,
  teamConversationFileUrl,
  type ConversationFileKind,
  type ConversationFileSource,
  type RecordedVersionReason,
} from "../../shared/conversation-files";
import {
  formatWorkerFileLines,
  parseWorkerFileLines,
  WORKER_FILE_PREVIEW_BYTES,
  workerFileReference,
  type WorkerFileLines,
} from "../../shared/worker-file-reference";
import { workerMediaType } from "../../shared/worker-file-types";
import { forgetArtifactFile, forgetWorkerFile, keepWorkerFile, type RecordedFileRequest, type WorkerFileCopy, type WorkerFileRequest } from "./worker-file-cache";

export const NO_SOURCE_WORKER = "File unavailable: this message has no recorded source worker. Ask the agent to share a new link.";

/** Where a worker file's bytes came from: its message's source worker,
 * or, while that worker is unavailable, the synchronized workspace read on
 * another worker or from the synchronized copy itself. A recorded file's
 * came from the file cache, the synchronized workspace, its owner's
 * worker or the conversation's own copy (`servedFrom`, null when the server
 * didn't say), and the worker is never named;
 * `kind` is how it came into the conversation (`x-r5d-file-recorded`). A live
 * address answers with a record where it can't read the file where it is: its
 * worker is disconnected, doesn't answer, was replaced or removed, the file was
 * deleted there, or it is a fork's copy of its original's file. `live` says why (`because`, with the
 * worker it is about) and when the file was recorded; null for any other
 * recorded file. `path` is the file a live read read when it isn't
 * the one the link names (`x-r5d-file-path`): the one at the same path in the
 * conversation's artifacts folder, for a file missing beneath the message's
 * working directory. */
export type WorkerFileReadFrom =
  | { source: "worker" | "synchronized-worker" | "synchronized"; worker: string | null; path?: string }
  | { source: "recorded"; servedFrom: ConversationFileSource | null; kind: ConversationFileKind | null; live: RecordedVersion | null };
/** The version a live address answered with: when the chat recorded it, and why the file isn't read where it is. */
export type RecordedVersion = { recordedAt: string | null; because: RecordedVersionReason; worker: string | null };

/** Where a recorded file's bytes came from, as its answer says; null when it doesn't. */
function servedFromOf(response: Response): ConversationFileSource | null {
  const source = response.headers.get("x-r5d-file-source");
  return CONVERSATION_FILE_SOURCES.find((known) => known === source) ?? null;
}

/** A header a file's answer URI-encodes: a worker's name, a path. */
function encodedHeader(response: Response, name: string): string | null {
  try {
    return decodeURIComponent(response.headers.get(name) ?? "") || null;
  } catch {
    return null;
  }
}

/** Why a live address answered with the recorded version, and from when it is; null for any other answer. */
function recordedVersionOf(response: Response): RecordedVersion | null {
  const because = RECORDED_VERSION_REASONS.find((reason) => reason === response.headers.get("x-r5d-file-recorded-because"));
  return because ? { recordedAt: response.headers.get("x-r5d-file-recorded-at"), because, worker: encodedHeader(response, "x-r5d-file-worker") } : null;
}

/** A recorded file's answer: where its bytes came from, the record's kind, and for a live address why. Null for a live read's. */
function recordedFrom(response: Response): Extract<WorkerFileReadFrom, { source: "recorded" }> | null {
  const kind = response.headers.get("x-r5d-file-recorded");
  if (kind === null) return null;
  return {
    source: "recorded",
    servedFrom: servedFromOf(response),
    kind: (CONVERSATION_FILE_KINDS as readonly string[]).includes(kind) ? (kind as ConversationFileKind) : null,
    live: recordedVersionOf(response),
  };
}

/** Created once: every picture a chat shows from its recorded version says when that is. */
let recordedTime: Intl.DateTimeFormat | undefined;

/** What marks a file that opened as the chat recorded it: from when it is and why, after its name "Recorded version". */
export function recordedVersionText({ recordedAt, because, worker }: RecordedVersion): string {
  const at = recordedAt ? new Date(recordedAt) : null;
  recordedTime ??= new Intl.DateTimeFormat(undefined, { dateStyle: "medium", timeStyle: "short" });
  const when = at && !Number.isNaN(at.getTime()) ? ` from ${recordedTime.format(at)}` : "";
  return `${when}, because ${recordedVersionReasonText(because, worker)}.`;
}

function readFrom(response: Response): WorkerFileReadFrom | null {
  const recorded = recordedFrom(response);
  if (recorded) return recorded;
  const source = response.headers.get("x-r5d-file-source");
  if (source !== "worker" && source !== "synchronized-worker" && source !== "synchronized") return null;
  const path = encodedHeader(response, "x-r5d-file-path");
  return { source, worker: encodedHeader(response, "x-r5d-file-worker"), ...(path ? { path } : {}) };
}

/** A message's file link's address: its whole file to download; with `preview`, the address a preview reads and streams from
 * (a picture, recording or video with its type); with `version`, every read pinned to the version an earlier read returned. */
export function workerFileUrl(sessionId: string, path: string, nodeId: string, options: { preview?: boolean; version?: string | null } = {}): string {
  const query = new URLSearchParams({ path, node: nodeId });
  if (options.preview) query.set("preview", "1");
  if (options.version) query.set("version", options.version);
  return `/api/product/sessions/${encodeURIComponent(sessionId)}/worker-file?${query}`;
}

/**
 * A recorded file's address: the team's content route for a teammate
 * reading a shared session, the owner's own for one of their conversations.
 * Its whole file to download; with `preview`, what a preview reads and a
 * player streams; with `version`, pinned to an earlier answer's.
 */
export function recordedFileUrl(request: RecordedFileRequest, options: { preview?: boolean; version?: string | null } = {}): string {
  if (request.public) return publicConversationFileUrl(request.sessionId, request.target, options);
  return request.team
    ? teamConversationFileUrl(request.team, request.sessionId, request.target, options)
    : ownConversationFileUrl(request.sessionId, request.target, options);
}

/** Where the browser downloads the whole file a request reads: the worker (or the record) again, not the preview's bytes, whatever its size. */
export function workerFileDownloadUrl(request: WorkerFileRequest): string {
  switch (request.kind) {
    case "link":
      return workerFileUrl(request.sessionId, request.path, request.nodeId);
    case "artifact":
      return artifactFileUrl(request.sessionId, request.filename, { worker: request.worker });
    case "recorded":
      return recordedFileUrl(request);
  }
}

/** How starting a download went: it started (or a click before this one is starting it), with why when it is the
 * recorded version (`recorded`); or why the file can't be read: the server's sentence, its status and `code` (a
 * recorded file's). */
export type FileDownloadStart = { started: true; recorded?: RecordedVersion } | { started: false; message: string; status?: number; code?: string };

const DOWNLOAD_READ_FAILED = "The file couldn't be read. Try again.";
const DOWNLOAD_CONNECTION_FAILED = "The file couldn't be read: the connection to the server failed. Try again.";

/** The download addresses being checked: another click on the same file meanwhile starts nothing more. */
const startingDownloads = new Set<string>();

/**
 * Download a whole file at its download address (`workerFileDownloadUrl`), as
 * a link with the `download` attribute does, once the address answers a read
 * of the file's first byte. A download the browser started at once would save
 * whatever the address answers, a refusal's sentence too, or say only that it
 * failed; this says why instead, as the file viewer does. Call it from a click:
 * the browser lets a page download what a person asked for.
 */
export async function startFileDownload(href: string, name: string): Promise<FileDownloadStart> {
  if (startingDownloads.has(href)) return { started: true };
  startingDownloads.add(href);
  let recorded: RecordedVersion | null = null;
  try {
    const response = await fetch(href, { credentials: "same-origin", cache: "no-store", headers: { range: "bytes=0-0" } });
    if (!response.ok) {
      const result = await response.json().catch(() => null);
      return {
        started: false,
        message: typeof result?.error === "string" ? result.error : DOWNLOAD_READ_FAILED,
        status: response.status,
        ...(typeof result?.code === "string" ? { code: result.code } : {}),
      };
    }
    recorded = recordedVersionOf(response);
    // Only its answer was wanted: the download reads the file again, whole.
    void response.body?.cancel().catch(() => undefined);
  } catch {
    return { started: false, message: DOWNLOAD_CONNECTION_FAILED, code: "network" };
  } finally {
    startingDownloads.delete(href);
  }
  const link = document.createElement("a");
  link.href = href;
  link.download = name;
  link.hidden = true;
  document.body.append(link);
  link.click();
  link.remove();
  return { started: true, ...(recorded ? { recorded } : {}) };
}

/**
 * Where a player or a picture larger than a preview's read streams the file
 * from, every read pinned to the version the preview read. The
 * browser's element asks for the byte ranges it needs.
 */
export function workerFileStreamUrl(request: WorkerFileRequest, version: string | null): string {
  switch (request.kind) {
    case "link":
      return workerFileUrl(request.sessionId, request.path, request.nodeId, { preview: true, version });
    case "artifact":
      return artifactFileUrl(request.sessionId, request.filename, { worker: request.worker, version });
    case "recorded":
      return recordedFileUrl(request, { preview: true, version });
  }
}

/** Why a read failed, as the reader is told: the server's sentence, its status and `code` (a recorded file's). */
export type FileReadError = Error & { status?: number; code?: string; final?: boolean };

const READ_FAILED = "File unavailable: the worker may be disconnected or the file deleted.";
/** A recorded file's read that failed without the server's reason: it names no worker. */
const RECORDED_READ_FAILED = "The file couldn't be read. Try again.";
const RECORDED_CONNECTION_FAILED = "The file couldn't be read: the connection to the server failed. Try again.";

/**
 * Whether reading a recorded file again can help: only its owner's
 * worker is offline, the connection failed, or the server failed. A refusal
 * (not shared, stopped sharing, changed, deleted) stays as it is.
 */
export function retryableRead(failure: { status?: number; code?: string } | null | undefined): boolean {
  if (!failure) return false;
  if (failure.code === "owner_offline" || failure.code === "network") return true;
  return !failure.code && (failure.status === undefined || failure.status >= 500 || failure.status === 429);
}

/** Whether a failure is a recorded file's refusal (its content route's `code`), which a live address answers too where it
 * reads the file's record: its sentence says why nothing serves the recorded version. */
export function recordedRefusal(failure: { code?: string } | null | undefined): boolean {
  return !!failure?.code && (CONVERSATION_FILE_UNAVAILABLE as readonly string[]).includes(failure.code);
}

/**
 * Reads the start of a file for a preview: a Range of its first
 * `length` bytes, which is all of a smaller file. The answer's Content-Range
 * (or `x-r5d-file-size`) gives the file's size, `x-r5d-file-version` its
 * version. A server that sends more than was asked is read no further.
 */
async function readStart(url: string, length: number, signal: AbortSignal, failed = READ_FAILED) {
  const response = await fetch(url, { credentials: "same-origin", cache: "no-store", signal, headers: { range: `bytes=0-${length - 1}` } });
  if (!response.ok) {
    const result = await response.json().catch(() => null);
    const message = typeof result?.error === "string" ? result.error : failed;
    throw Object.assign(new Error(message), { status: response.status, ...(typeof result?.code === "string" ? { code: result.code } : {}) });
  }
  const parts: Uint8Array[] = [];
  let received = 0;
  if (response.body) {
    const reader = response.body.getReader();
    try {
      while (received < length) {
        const next = await reader.read();
        if (next.done) break;
        parts.push(next.value);
        received += next.value.byteLength;
      }
    } finally {
      await reader.cancel().catch(() => undefined);
    }
  }
  const bytes = new Uint8Array(Math.min(received, length));
  let offset = 0;
  for (const part of parts) {
    if (offset >= bytes.byteLength) break;
    const piece = part.subarray(0, bytes.byteLength - offset);
    bytes.set(piece, offset);
    offset += piece.byteLength;
  }
  // A range's answer names the file's size; so does a whole answer, by its length where nothing else does (an upload's central copy).
  const total =
    /^bytes \d+-\d+\/(\d+)$/.exec(response.headers.get("content-range") ?? "")?.[1] ??
    response.headers.get("x-r5d-file-size") ??
    (response.status === 200 ? response.headers.get("content-length") : null);
  const size = Number(total);
  return {
    bytes,
    // Without either header the file is what was read, or more where the body went on.
    size: Number.isSafeInteger(size) && size >= bytes.byteLength ? size : received > bytes.byteLength ? received : bytes.byteLength,
    version: response.headers.get("x-r5d-file-version"),
    response,
  };
}

/** How much of a file a preview reads first: one byte of a recording or a video, which play from the file's address; the first 8 MiB of anything else. */
const previewReadLength = (name: string) => (workerMediaType(name) ? 1 : WORKER_FILE_PREVIEW_BYTES);

/** The same authenticated, source-node-bound read for dialogs and inline images. */
export async function fetchWorkerFile(sessionId: string, path: string, nodeId: string, signal: AbortSignal) {
  const { bytes, size, version, response } = await readStart(workerFileUrl(sessionId, path, nodeId, { preview: true }), previewReadLength(path), signal);
  return { bytes, size, version, from: readFrom(response) };
}

/**
 * A file of the conversation's artifacts folder: on the worker that holds it (an attachment's owner, `worker`), on
 * the worker a message ran on (`node`), else on the conversation's worker; `version` pins every read. The file's
 * name goes in the query: Cloudflare treats an address whose path ends in an extension it caches by default (.webm,
 * .png, .zip, .bin, …) as a static file, so it drops a first request's Range header and answers the whole file, and it
 * rewrites `no-store` to its browser cache TTL; an address without one stays dynamic.
 */
export function artifactFileUrl(
  sessionId: string,
  filename: string,
  options: { worker?: { resourceId: string } | null; node?: string | null; version?: string | null } = {},
): string {
  const query = new URLSearchParams({ file: filename });
  if (options.worker) query.set("worker", options.worker.resourceId);
  if (options.node) query.set("node", options.node);
  if (options.version) query.set("version", options.version);
  return `/preview-api/artifacts/${encodeURIComponent(sessionId)}?${query}`;
}

export async function fetchArtifactFile(sessionId: string, filename: string, worker: { resourceId: string } | null | undefined, signal: AbortSignal) {
  const { bytes, size, version, response } = await readStart(artifactFileUrl(sessionId, filename, { worker }), previewReadLength(filename), signal);
  // Its worker is off or gone, or it is a fork's copy of its original's file: its record answered.
  return { bytes, size, version, from: recordedFrom(response) };
}

/**
 * A recorded file's start, for a preview: exactly the bytes its
 * record names, from the file cache, the synchronized workspace or its owner's
 * worker (`x-r5d-file-source`). A refusal carries the server's sentence and
 * `code`; one that says the reader may not open the file (403, 404, 400) is
 * `final`: the copy this page kept goes with it. A connection that failed is
 * `network`.
 */
async function fetchRecordedFile(request: RecordedFileRequest, signal: AbortSignal) {
  let read;
  try {
    read = await readStart(recordedFileUrl(request, { preview: true }), previewReadLength(request.path), signal, RECORDED_READ_FAILED);
  } catch (error) {
    if (signal.aborted) throw error;
    const status = (error as FileReadError).status;
    if (status === undefined) throw Object.assign(new Error(RECORDED_CONNECTION_FAILED), { code: "network" });
    if (status === 400 || status === 403 || status === 404) {
      forgetWorkerFile(request);
      throw Object.assign(error as FileReadError, { final: true });
    }
    throw error;
  }
  return { bytes: read.bytes, size: read.size, version: read.version, from: recordedFrom(read.response) ?? { source: "recorded" as const, servedFrom: servedFromOf(read.response), kind: null, live: null } };
}

/** Read a previewed file from its worker (or its record) and keep the copy in this page's memory. */
export async function readWorkerFile(request: WorkerFileRequest, signal: AbortSignal): Promise<WorkerFileCopy> {
  const read =
    request.kind === "artifact"
      ? await fetchArtifactFile(request.sessionId, request.filename, request.worker, signal)
      : request.kind === "recorded"
        ? await fetchRecordedFile(request, signal)
        : await fetchWorkerFile(request.sessionId, request.path, request.nodeId, signal);
  const copy = { ...read, readAt: Date.now() };
  keepWorkerFile(request, copy);
  return copy;
}

/** Delete a file of the conversation's artifacts folder. Resolves false when it was already gone. */
export async function deleteArtifactFile(sessionId: string, filename: string, worker?: { resourceId: string } | null): Promise<boolean> {
  const query = worker ? `?${new URLSearchParams({ worker: worker.resourceId })}` : "";
  const response = await fetch(`/api/sessions/${encodeURIComponent(sessionId)}/artifacts/${encodeURIComponent(filename)}${query}`, {
    method: "DELETE",
    credentials: "same-origin",
  });
  const result = await response.json().catch(() => null);
  if (!response.ok) throw new Error(typeof result?.error === "string" ? result.error : `Could not delete ${filename}`);
  forgetArtifactFile(sessionId, filename);
  return result?.deleted === true;
}

/**
 * A previewed file's own page: the file filling a browser tab, at
 * `<chat address>/file`. A file link names its path and the node whose worker
 * reads it (`?path=…&node=…`), an artifact its name and the worker holding it
 * (`?artifact=…&worker=…`), plus any linked `lines` (`&lines=12-20`) or
 * Markdown `anchor` (`&section=heading-slug`).
 */
export type WorkerFilePageTarget =
  | { kind: "link"; path: string; nodeId: string; lines?: WorkerFileLines; anchor?: string }
  | { kind: "artifact"; filename: string; workerId: string | null; lines?: WorkerFileLines; anchor?: string };

export function workerFilePageHref(chatHref: string, target: WorkerFilePageTarget): string {
  const query =
    target.kind === "link"
      ? new URLSearchParams({ path: target.path, node: target.nodeId })
      : new URLSearchParams(target.workerId ? { artifact: target.filename, worker: target.workerId } : { artifact: target.filename });
  if (target.lines) query.set("lines", formatWorkerFileLines(target.lines));
  if (target.anchor) query.set("section", target.anchor);
  return `${chatHref}/file?${query}`;
}

/** What a file page's address names; null when it names nothing valid. */
export function workerFilePageTarget(search: URLSearchParams): WorkerFilePageTarget | null {
  const path = search.get("path");
  const nodeId = search.get("node");
  const artifact = search.get("artifact");
  const lines = parseWorkerFileLines(search.get("lines"));
  const rawSection = search.get("section")?.trim() || null;
  const location = { ...(lines ? { lines } : {}), ...(rawSection ? { anchor: rawSection } : {}) };
  if (path && nodeId) return workerFileReference(path, false) ? { kind: "link", path, nodeId, ...location } : null;
  if (artifact) return { kind: "artifact", filename: artifact, workerId: search.get("worker"), ...location };
  return null;
}

/** A file page fills its tab: the app shows it without its navigation. A chat's, and a team's file page
 * (`/t/<team>/s/<session>/file`). */
export function isWorkerFilePagePath(pathname: string): boolean {
  return /^\/(?:(?:b\/[^/]+\/[^/]+|workspace)\/chat|t\/[^/]+\/s)\/[^/]+\/file\/?$/.test(pathname);
}

/**
 * SVG is only shown as an image, which never runs its scripts or loads other
 * resources. Unlike a blob: URL, a data: URL cannot be opened as a document in
 * the application's origin.
 */
export function svgDataUrl(bytes: Uint8Array): string {
  let binary = "";
  for (let offset = 0; offset < bytes.length; offset += 0x8000) binary += String.fromCharCode(...bytes.subarray(offset, offset + 0x8000));
  return `data:image/svg+xml;base64,${btoa(binary)}`;
}
