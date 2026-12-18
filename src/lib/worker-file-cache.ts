import type { ConversationFileTarget } from "../../shared/conversation-files";
import type { WorkerFileReadFrom } from "./worker-file";
import { isPublicReadTeam } from "../../shared/public-sessions";

/**
 * Where a chat's files are read. Its owner's chat reads them live: a
 * message's file link on the worker its node recorded, a file of the
 * artifacts folder on the worker holding it. A teammate reading a
 * shared session (`team`) reads the files its messages recorded, through the
 * team's content route, exactly as they were linked, attached or saved, and
 * never a worker's own address; so does anyone reading a published
 * conversation (`public`), through its public content
 * route. `ownerName` is the session owner's name as a teammate reads it (null:
 * the reader is the owner); nothing names a worker.
 */
export type ChatFileSource = { kind: "owner" } | { kind: "team"; team: string; ownerName: string | null } | { kind: "public"; ownerName: string | null };
export const OWNER_FILE_SOURCE: ChatFileSource = Object.freeze({ kind: "owner" });
/** The files of a session its reader reads by its team: through the team, or (`PUBLIC_READ_TEAM`) a published
 * conversation's through its public routes. */
export function readerFileSource(team: string, ownerName: string | null): Exclude<ChatFileSource, { kind: "owner" }> {
  return isPublicReadTeam(team) ? { kind: "public", ownerName } : { kind: "team", team, ownerName };
}

/** What a recorded file's request names of a reader who isn't the owner: its team's content route, or the public one. */
export function sharedRecordedRoute(source: Exclude<ChatFileSource, { kind: "owner" }>): { team: string | null; public?: true } {
  return source.kind === "public" ? { team: null, public: true } : { team: source.team };
}

/**
 * A worker file a chat previews: a message's file link, read on the worker its
 * node recorded, or a file of the conversation's artifacts folder.
 * `workerId` is the recorded worker when it is known: messages of the
 * same worker then share one copy of a file. A recorded file is one of
 * the conversation's files as its record holds it, by the record or by the
 * link that names it, through the team's content route (`team`) or its
 * owner's own (null); `path` is the path it shows under.
 */
export type WorkerFileRequest =
  | { kind: "link"; sessionId: string; path: string; nodeId: string; workerId?: string }
  | { kind: "artifact"; sessionId: string; filename: string; worker: { resourceId: string } | null }
  | { kind: "recorded"; sessionId: string; team: string | null; target: ConversationFileTarget; path: string; public?: true };
export type RecordedFileRequest = Extract<WorkerFileRequest, { kind: "recorded" }>;

/**
 * One read of a worker file: what it holds of the file (`bytes`:
 * all of it, or its start when `size` is larger), the file's size and version
 * as its worker reported them (`version` pins a player's later reads), where
 * the bytes came from and when.
 */
export type WorkerFileCopy = { bytes: Uint8Array; size: number; version: string | null; from: WorkerFileReadFrom | null; readAt: number };

/** Whether a copy holds the whole file. */
export const wholeCopy = (copy: Pick<WorkerFileCopy, "bytes" | "size">) => copy.bytes.byteLength >= copy.size;

/**
 * The copies this page read, so a file shows at once when it is opened
 * again, reached back to or shown inline again. They stay in this tab's memory
 * only, never on disk: a reload or another tab starts without them. Previews
 * read a file again whenever they open it and show the new copy when it
 * changed. The least recently shown copies go first beyond this many bytes.
 */
const CACHE_BYTES = 64 * 1024 * 1024;
const copies = new Map<string, WorkerFileCopy>();
let cachedBytes = 0;

/** A kept copy's key. A recorded file's is its route's (the team's or the owner's) and what names it, so that a
 * teammate's read and the owner's live read of the same path never share a copy. */
export function workerFileKey(request: WorkerFileRequest): string {
  if (request.kind === "recorded") {
    const { target } = request;
    const names = "id" in target ? { id: target.id } : { path: target.path, node: target.nodeId ?? null, sha256: target.sha256 ?? null };
    return JSON.stringify(["recorded", request.sessionId, request.public ? "public" : request.team, names]);
  }
  return request.kind === "link"
    ? JSON.stringify(["link", request.sessionId, request.workerId ? `worker:${request.workerId}` : `node:${request.nodeId}`, request.path])
    : JSON.stringify(["artifact", request.sessionId, request.worker?.resourceId ?? null, request.filename]);
}

/** The copy this page last read of the file, if it still has one. */
export function cachedWorkerFile(request: WorkerFileRequest): WorkerFileCopy | null {
  const key = workerFileKey(request);
  const copy = copies.get(key);
  if (!copy) return null;
  // Most recently shown last: eviction starts from the front.
  copies.delete(key);
  copies.set(key, copy);
  return copy;
}

function forget(key: string) {
  const copy = copies.get(key);
  if (!copy) return;
  copies.delete(key);
  cachedBytes -= copy.bytes.byteLength;
}

/** Keep a copy just read, in place of the file's previous one. */
export function keepWorkerFile(request: WorkerFileRequest, copy: WorkerFileCopy) {
  const key = workerFileKey(request);
  forget(key);
  if (copy.bytes.byteLength > CACHE_BYTES) return;
  copies.set(key, copy);
  cachedBytes += copy.bytes.byteLength;
  for (const oldest of copies.keys()) {
    if (cachedBytes <= CACHE_BYTES) break;
    forget(oldest);
  }
}

/** A file the reader may no longer open (its owner stopped sharing it) is no longer shown from memory either. */
export function forgetWorkerFile(request: WorkerFileRequest) {
  forget(workerFileKey(request));
}

/** A deleted artifact is no longer shown from memory, by its chips or by links naming it. A recorded file's
 * copy stays: it is the file as it was recorded, which deleting the file today doesn't change. */
export function forgetArtifactFile(sessionId: string, filename: string) {
  const paths = new Set([`$OTTI_ROOT/artifacts/${sessionId}/${filename}`, `$OTTI_ROOT/artifacts/$OTTI_SESSION_ID/${filename}`]);
  for (const key of [...copies.keys()]) {
    const [kind, session, , name] = JSON.parse(key) as [string, string, string | null, unknown];
    if (kind === "recorded" || session !== sessionId) continue;
    if (kind === "artifact" ? name === filename : typeof name === "string" && paths.has(name)) forget(key);
  }
}

export function sameBytes(a: Uint8Array, b: Uint8Array): boolean {
  if (a === b) return true;
  if (a.byteLength !== b.byteLength) return false;
  for (let index = 0; index < a.byteLength; index++) if (a[index] !== b[index]) return false;
  return true;
}
