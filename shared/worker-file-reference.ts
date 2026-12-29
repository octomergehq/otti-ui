import { msysPath } from "@ricsam/r5d-api/host-paths";

/** Recorded by the platform at a model boundary, never inferred from Markdown. */
export type WorkerFileSource = { label: string; resourceId: string };
/**
 * Where a message's file links resolve: the node that recorded it, the
 * worker its step ran on and that step's working directory there, a portable
 * path (`$OTTI_ROOT` or `$OTTI_ROOT/projects/<slug>/<branch>`). A message
 * recorded before working directories were has no `cwd`: its relative links
 * cannot be resolved, and never against today's directory. Nor can those of a
 * message recorded before the portable root was `$OTTI_ROOT`: a `$R5D_ROOT…`
 * working directory is no `isWorkerFileCwd`.
 */
export type WorkerFileOrigin = { nodeId: string; worker: WorkerFileSource; cwd?: string };
/**
 * How much of a file a preview reads first: all of a file of at most
 * this size, the start of a larger one. Text shows what it read, with a note
 * when that is not all of it; pictures, recordings and videos larger than this
 * stream from the file's address instead.
 */
export const WORKER_FILE_PREVIEW_BYTES = 8 * 1024 * 1024;

const ROOT = "$OTTI_ROOT";
const unsafeCharacter = (value: string) => value.includes("\\") || [...value].some((char) => char.charCodeAt(0) < 32 || char.charCodeAt(0) === 127);

/**
 * The lines a link names after its file: `#L12`, `#L12-L20` (also `#L12-20`, and GitHub's columns, `#L12C5-L20C3`),
 * `:12`, `:12:5` (a line and its column) or `:12-20`. They are not part of the file's name: the chat opens the file at
 * them (the Code panel and file viewer mark and scroll to them).
 */
export type WorkerFileLines = { start: number; end: number };
const LINE_SUFFIX = /(?::(\d{1,9})(?:-(\d{1,9})|:\d{1,9})?|#L(\d{1,9})(?:C\d{1,9})?(?:-L?(\d{1,9})(?:C\d{1,9})?)?)$/;

/** The lines a Markdown destination's suffix names (`WorkerFileLines`), first to last; null when it names none. */
export function workerFileLines(href: string): WorkerFileLines | null {
  const match = LINE_SUFFIX.exec(href);
  if (!match) return null;
  const start = Number(match[1] ?? match[3]);
  const end = Number(match[2] ?? match[4] ?? start);
  if (!(start >= 1) || !(end >= 1)) return null;
  return { start: Math.min(start, end), end: Math.max(start, end) };
}

/** Lines in a URL query parameter (`12`, `12-16`). */
export const formatWorkerFileLines = (lines: WorkerFileLines) => (lines.start === lines.end ? String(lines.start) : `${lines.start}-${lines.end}`);
export function parseWorkerFileLines(value: string | null | undefined): WorkerFileLines | null {
  const match = value ? /^(\d{1,9})(?:-(\d{1,9}))?$/.exec(value) : null;
  if (!match) return null;
  const start = Number(match[1]);
  const end = Number(match[2] ?? match[1]);
  if (start < 1 || end < 1) return null;
  return { start: Math.min(start, end), end: Math.max(start, end) };
}

/**
 * The section fragment a Markdown destination names after its file (`#architecture`, `#the-viewer-854`), decoded.
 * Null when the destination has no fragment, an empty fragment, or a line suffix (`#L12`, `#L12-L20`).
 */
export function workerFileAnchor(href: string): string | null {
  const hash = href.indexOf("#");
  if (hash === -1) return null;
  const fragment = href.slice(hash + 1);
  if (!fragment) return null;
  if (workerFileLines(href.slice(hash))) return null;
  try {
    const decoded = decodeURIComponent(fragment).trim();
    return decoded || null;
  } catch {
    const trimmed = fragment.trim();
    return trimmed || null;
  }
}

/**
 * The portable root's former name (before the agent-facing rename to `$OTTI_ROOT`). A path whose first segment is
 * `$R5D_ROOT` (after any leading `./`) is refused by every file tool with RETIRED_ROOT_REFUSAL: it is never resolved,
 * and never taken as a relative path, which would make a directory of that name. The refusal says what was refused
 * and names no replacement (a clean cut); links of that form are no file references.
 */
export const RETIRED_ROOT_REFUSAL = "Paths starting with $R5D_ROOT are not accepted.";
export function isRetiredRootPath(value: unknown): boolean {
  return typeof value === "string" && value.replace(/^(?:\.\/+)+/, "").split("/", 1)[0] === "$R5D_ROOT";
}

/** A recorded working directory: `$OTTI_ROOT`, or a normalized path beneath it. */
export function isWorkerFileCwd(value: unknown): value is string {
  if (typeof value !== "string" || value.length > 4096 || unsafeCharacter(value)) return false;
  if (value === ROOT) return true;
  return value.startsWith(`${ROOT}/`) && value.slice(ROOT.length + 1).split("/").every((segment) => segment !== "" && segment !== "." && segment !== "..");
}

/** Recognize local Markdown destinations without treating web URLs as worker files. A drive path of a worker on Windows
 * (`C:/…`, `C:\…`) is named as Git Bash there writes it, `/c/…`, which that worker takes as well: every path here has
 * `/` alone. */
export function workerFileReference(href: string, decode = true): string | null {
  // Strip presentation metadata (query, fragment, or a line suffix, `WorkerFileLines`) before decoding so an encoded
  // `#`, `?` or colon remains a literal filename character. API paths (`decode = false`) are already canonical.
  let value = decode ? href.split(/[?#]/)[0]!.replace(LINE_SUFFIX, "") : href;
  try {
    if (decode) value = decodeURIComponent(value);
  } catch {
    return null;
  }
  if (value.startsWith("file://")) {
    if (!value.startsWith("file:///")) return null;
    value = value.slice(7);
  }
  if (/^\/?[A-Za-z]:[\\/]/.test(value)) value = msysPath(value.replace(/^\//, ""));
  if (unsafeCharacter(value) || value.startsWith("//")) return null;
  if (!(value.startsWith("/") || value.startsWith("~/") || value.startsWith(`${ROOT}/`))) return null;
  if (decode && (value === "/" || value === "~/" || value === `${ROOT}/`)) return null;
  return value;
}

/**
 * The path segments of a relative Markdown destination, such as
 * `notes.md`, `./shots/a.png` or `../report.txt`. Null when the destination is
 * not a relative path: a URL, a fragment, a query or a rooted path, which
 * belongs to workerFileReference. Links use URL syntax: a query, fragment or
 * line suffix is not part of the name. A file name with a line suffix, such as
 * `README.md:12` or `README.md:12-20`, is a file even though it reads like a URL scheme.
 */
export function workerFileRelativeSegments(href: string): string[] | null {
  if (!href || /^[/\\~$?#]/.test(href)) return null;
  if (/^[a-z][a-z\d+.-]*:/i.test(href) && !/^[^:/?#]*\.[^:/?#]*:\d+(?:-\d+|:\d+)?$/.test(href)) return null;
  let target = href.split(/[?#]/)[0]!.replace(LINE_SUFFIX, "");
  try {
    target = decodeURIComponent(target);
  } catch {
    return null;
  }
  if (!target || unsafeCharacter(target)) return null;
  return target.split("/");
}

/** The folder of a rooted worker file path, against which its document links resolve. */
export function workerFileDirectory(path: string): string {
  return path.slice(0, path.lastIndexOf("/"));
}

/**
 * Resolve relative segments against a rooted directory (`$OTTI_ROOT…`, `~…` or
 * `/…`): a chat message's recorded working directory, or the folder of a
 * previewed document. `above` names the root a destination climbs out of;
 * null when the destination names the root itself, which is no file.
 */
export function workerFileResolve(directory: string, segments: readonly string[]): { path: string } | { above: string } | null {
  const folder = `${directory}/`;
  const root = [`${ROOT}/`, "~/", "/"].find((prefix) => folder.startsWith(prefix));
  if (!root) return null;
  const resolved = folder.slice(root.length).split("/").filter(Boolean);
  for (const segment of segments) {
    if (segment === "..") {
      if (resolved.length === 0) return { above: root === "/" ? root : root.slice(0, -1) };
      resolved.pop();
    } else if (segment && segment !== ".") resolved.push(segment);
  }
  const path = resolved.length ? workerFileReference(root + resolved.join("/"), false) : null;
  return path ? { path } : null;
}

/**
 * A path a tool call names (an upload's source), as its step's worker reads
 * it: a rooted path as written, a relative one against the step's working
 * directory (`cwd`, `isWorkerFileCwd`). Null for a path that names no readable
 * file there, such as one under the retired root (`$R5D_ROOT/…`, a clean cut).
 * Paths are not Markdown: nothing is decoded and no line suffix is cut, so a
 * relative path with `?`, `#` or `%` is not read. The chat opens an upload's
 * files by it, and the server records them by it, so the two name
 * one path.
 */
export function workerFileStepPath(path: string, cwd: string | null | undefined): string | null {
  if (isRetiredRootPath(path)) return null;
  const rooted = workerFileReference(path, false);
  if (rooted) return rooted;
  if (/[?#%]/.test(path) || !isWorkerFileCwd(cwd)) return null;
  const segments = workerFileRelativeSegments(path);
  const resolved = segments ? workerFileResolve(cwd, segments) : null;
  return resolved && "path" in resolved ? resolved.path : null;
}

/** Routes that intentionally point into the web app, never at worker files. */
const APP_ROUTE = /^\/(?:api\/|preview-api\/|workspace\/chat\/|browser\/tabs\/|b\/[^/]+\/[^/]+\/(?:chat|files|shell)(?:\/|$))/;

/** The path of an artifact's made-up web address: `/artifacts/<session>/<path>` or `/a/<session>/<path>`. */
const ARTIFACT_ADDRESS = /^\/(?:artifacts|a)\/([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})\/(.+)$/i;

/**
 * The file a made-up web address of an artifact names:
 * agents sometimes link a file of a conversation's artifacts folder as
 * `<app origin>/artifacts/<session>/<path>` (once `<app origin>/a/<session>/<path>`), an address the server doesn't
 * have, where they mean `$OTTI_ROOT/artifacts/<session>/<path>`. The answer is that path. `appOrigin` is the app's
 * own origin: the chat's page's (`window.location.origin`) and the server's configured origin, which are the same,
 * so the chat and the runner's recording agree. A query, fragment or line suffix is not part of the name. Null for
 * anything else: another origin's address of the same shape, a session that isn't a session ID, a path that climbs
 * out of the folder.
 */
export function workerFileArtifactAddress(href: string, appOrigin: string | null | undefined): string | null {
  if (!appOrigin || !/^https?:\/\//i.test(href)) return null;
  let url: URL;
  let own: string;
  try {
    url = new URL(href);
    own = new URL(appOrigin).origin;
  } catch {
    return null;
  }
  if (url.origin !== own || url.username || url.password) return null;
  const match = ARTIFACT_ADDRESS.exec(url.pathname.replace(LINE_SUFFIX, ""));
  if (!match) return null;
  let segments: string[];
  try {
    segments = match[2]!.split("/").map((segment) => decodeURIComponent(segment));
  } catch {
    return null;
  }
  if (segments.some((segment) => !segment || segment === "." || segment === ".." || segment.includes("/") || unsafeCharacter(segment))) return null;
  return `${ROOT}/artifacts/${match[1]!.toLowerCase()}/${segments.join("/")}`;
}

/** The portable root where a destination holds it: as written or percent-encoded (`%24OTTI_ROOT`), then a slash, also
 * as written or encoded. */
const HELD_ROOT = /(?:\$|%24)OTTI_ROOT(?:\/|%2[Ff])/;
/** What a reader doesn't see before a path: formatting characters (zero-width spaces and joiners, direction marks)
 * and white space. */
const UNSEEN = /[\p{Cf}\s]/gu;
/** Where a path can start in an address: after a slash, at its query, a parameter's value or its fragment. */
const ADDRESS_BOUNDARY = /[/?&=#]$/;

/** Whether a destination is an address of the app: on its own origin (`appOrigin`), or one of its routes, root-relative. */
function appAddress(href: string, appOrigin: string | null | undefined): boolean {
  if (APP_ROUTE.test(href)) return true;
  if (!appOrigin || !/^https?:\/\//i.test(href)) return false;
  try {
    const url = new URL(href);
    return url.origin === new URL(appOrigin).origin && !url.username && !url.password;
  } catch {
    return false;
  }
}

/** Whether what comes before a path is only characters a reader doesn't see, with at most a slash among them. */
function strayPrefix(prefix: string): boolean {
  let text = prefix;
  try {
    text = decodeURIComponent(prefix);
  } catch {
    // As written: a prefix that doesn't decode is judged by what it spells.
  }
  const seen = text.replace(UNSEEN, "");
  return seen === "" || seen === "/";
}

/** Whether a destination names a file beneath the portable root: no segment of its name is empty, `.` or `..`. */
function portableFile(destination: string): boolean {
  const path = workerFileReference(destination);
  if (!path?.startsWith(`${ROOT}/`)) return false;
  return path
    .slice(ROOT.length + 1)
    .split("/")
    .every((segment) => segment !== "" && segment !== "." && segment !== "..");
}

/**
 * The portable path a destination wraps. Agents sometimes write a file's `$OTTI_ROOT/…` path, the link they mean,
 * inside something else, and the link opened nothing:
 *
 * - an address of the app (on `appOrigin`, or one of its routes, root-relative), with the path in its path, its query
 *   or its fragment, as written or percent-encoded: `<app origin>/b/<project>/<branch>/chat/$OTTI_ROOT/…`,
 *   `…/chat/<session>#$OTTI_ROOT/…`, `…/chat/<session>?file=%24OTTI_ROOT%2F…`;
 * - a stray slash (`/$OTTI_ROOT/…`), or characters a reader doesn't see, such as a zero-width space or joiner.
 *
 * No address of the app holds `$OTTI_ROOT`, and no folder at a disk's root is named so: the path is what the link
 * means. The answer is the destination from the path on, which `workerMarkdownLink` resolves as it resolves the
 * path: a query, fragment or line suffix after it is not part of the name, and in a query the path ends with its
 * parameter. `appOrigin` is the app's own origin, as for `workerFileArtifactAddress`, so the chat and the runner's
 * recording agree. Null for anything else: a destination that is the path already, another site's address, a
 * file page's own address (the path is its `path` parameter's), a name with an empty, `.` or `..` segment.
 */
export function workerFileWrappedPath(href: string, appOrigin: string | null | undefined): string | null {
  const at = href.search(HELD_ROOT);
  if (at <= 0) return null;
  const before = href.slice(0, at);
  let destination = href.slice(at);
  if (!strayPrefix(before)) {
    if (!ADDRESS_BOUNDARY.test(before) || !appAddress(href, appOrigin)) return null;
    const query = href.indexOf("?");
    const fragment = href.indexOf("#");
    if (query !== -1 && query < at && (fragment === -1 || at < fragment)) {
      if (before.slice(Math.max(before.lastIndexOf("?"), before.lastIndexOf("&")) + 1) === "path=") return null;
      destination = destination.split("&")[0]!;
    }
  }
  return portableFile(destination) ? destination : null;
}

/** A Markdown destination that names a worker file: the rooted path
 * it resolves to, with any line suffix (`WorkerFileLines`) or section fragment
 * (`anchor`), or the destination as written and why it cannot be resolved. */
export type WorkerFileLink =
  | { path: string; lines?: WorkerFileLines; anchor?: string; reference?: undefined; error?: undefined }
  | { path: null; reference: string; error: string; lines?: undefined; anchor?: undefined };

/**
 * What `workerMarkdownLink` answers for a destination of history that no
 * longer opens: the reader sees its text, with no link and no preview.
 */
export const TEXT_ONLY = "text-only";

/**
 * Whether a Markdown destination names a path under the retired portable root
 * (`$R5D_ROOT/…`, before `$OTTI_ROOT`; `isRetiredRootPath`), also
 * URL-encoded. Such a link is a clean cut: it opens nothing, as a file or as
 * an address, and nothing tells the reader what replaced it.
 */
export function namesRetiredRoot(href: string): boolean {
  let value = href;
  try {
    value = decodeURIComponent(href);
  } catch {
    // As written: a destination that doesn't decode still names what it spells.
  }
  return isRetiredRootPath(value);
}

/**
 * What a Markdown destination in a chat names. Null for a web or app
 * address, which keeps the external-link flow. Rooted paths (`/…`, `~/…`,
 * `$OTTI_ROOT/…`, `file:///…`) name themselves on the message's worker. A
 * relative path resolves against the folder of the previewed document it is
 * in (`base`), else against the working directory its message recorded
 * (`origin.cwd`), never against today's. A message without any recorded
 * worker (a user's) has nothing a relative link could start from: it stays a
 * link.
 *
 * History's links that no longer open are `TEXT_ONLY`: a path under the
 * retired root (`$R5D_ROOT/…`), and a relative path in an agent message with
 * no working directory to resolve against: one recorded before working
 * directories were, or one under the retired root, which is no working
 * directory now (`isWorkerFileCwd`).
 *
 * An artifact's made-up web address on the app's own origin (`appOrigin`)
 * names the artifact (`workerFileArtifactAddress`), as its
 * `$OTTI_ROOT/artifacts/…` path would, and a `$OTTI_ROOT/…` path wrapped in an
 * address of the app, a stray slash or characters a reader doesn't see names
 * that path (`workerFileWrappedPath`).
 *
 * The chat and the runner share it: the files a finished message's
 * links name are recorded with the message exactly as the chat resolves them
 * (shared/conversation-file-links.ts).
 */
export function workerMarkdownLink(
  source: string,
  base: string | null,
  origin: Pick<WorkerFileOrigin, "cwd"> | null,
  appOrigin?: string | null,
): WorkerFileLink | typeof TEXT_ONLY | null {
  if (!source) return null;
  const href = workerFileWrappedPath(source, appOrigin) ?? source;
  if (APP_ROUTE.test(href)) return null;
  if (namesRetiredRoot(href)) return TEXT_ONLY;
  const lines = workerFileLines(href);
  const anchor = workerFileAnchor(href);
  const withLocation = (path: string): WorkerFileLink => ({ path, ...(lines ? { lines } : {}), ...(anchor ? { anchor } : {}) });
  const address = workerFileArtifactAddress(href, appOrigin);
  if (address) return withLocation(address);
  const rooted = workerFileReference(href);
  if (rooted) return withLocation(rooted);
  const segments = workerFileRelativeSegments(href);
  if (!segments || (!base && !origin)) return null;
  const cwd = origin?.cwd;
  const directory = base ? workerFileDirectory(base) : isWorkerFileCwd(cwd) ? cwd : null;
  if (directory === null) return TEXT_ONLY;
  const resolved = workerFileResolve(directory, segments);
  if (!resolved) return null;
  if ("above" in resolved)
    return { path: null, reference: source, error: `File unavailable: this relative link leads above ${resolved.above} from ${directory || "/"}, so it cannot be resolved.` };
  return withLocation(resolved.path);
}

/** A conversation's ID as an artifacts folder's name (`$OTTI_ROOT/artifacts/<session>`). */
const SESSION_FOLDER = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * Where a message's link to a missing file of its working directory is read
 * instead: the same path in the conversation's artifacts folder. Agents save
 * the files they make for people there and often link them relative to that
 * folder (`shot.png`, `shots/a.png`, `artifacts/shot.png`), while the chat
 * resolves a relative link against the message's working directory
 * (`workerMarkdownLink`). A leading `artifacts` segment, then the
 * conversation's ID or `$OTTI_SESSION_ID`, names the folder itself.
 *
 * `path` is the file as the chat names it, `cwd` the message's recorded
 * working directory (`isWorkerFileCwd`) and `sessionId` the conversation's
 * ID, which names the folder in the answer, as the worker reads it. Null for
 * a path that isn't beneath the working directory, one in another
 * conversation's artifacts folder, and one that would fall back to itself.
 * The reader, the recording and Share apply it alike, only when the file at
 * `path` doesn't exist.
 */
export function workerFileArtifactsFallback(path: string, cwd: string | null | undefined, sessionId: string): string | null {
  if (!isWorkerFileCwd(cwd) || !SESSION_FOLDER.test(sessionId)) return null;
  const own = path.replaceAll("$OTTI_SESSION_ID", sessionId);
  const prefix = `${cwd}/`;
  if (!own.startsWith(prefix)) return null;
  let segments = own.slice(prefix.length).split("/");
  if (segments.some((segment) => !segment || segment === "." || segment === ".." || unsafeCharacter(segment))) return null;
  if (segments[0] === "artifacts") {
    segments = segments.slice(1);
    if (segments[0] === sessionId) segments = segments.slice(1);
    else if (segments.length > 1 && SESSION_FOLDER.test(segments[0]!)) return null;
  }
  if (!segments.length) return null;
  const fallback = `${ROOT}/artifacts/${sessionId}/${segments.join("/")}`;
  return fallback === own ? null : fallback;
}
