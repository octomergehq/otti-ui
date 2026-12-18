/**
 * The files a tool call or its result names, as links:
 * the file a call reads, writes or edits, the plan it shows or updates, a copy's ends, a failed file call's
 * file and the files a listing, a find or a search reports. A plain click opens the file where a message's link to it
 * opens (`WorkerFileViewer`'s link handler): a text file of the chat's checkout in the Code panel, at the lines a
 * search found or a ranged read read, any other file (an artifact, a plan, a host file) in the chat's file viewer;
 * on a large desktop both in the chat's sidebar (its Code and File tabs), beside the chat where
 * the page has room for a panel, else in a dialog (a checkout's text file on the Code page). Each link is also the
 * address of the file's own page, which Cmd/Ctrl-click, the middle button and the browser's link menu open in a
 * tab of their own.
 *
 * A tool names a path as its step's worker read it: rooted as written, or relative to the step's working directory
 * (`workerFileStepPath`, as an upload's files are). The step is the part's (`WorkerFileOriginContext`), which
 * the platform recorded. Nothing links where the chat could not open the file the tool named: a path on
 * another worker than the step's (a call's `worker`, a copy's other end, a remote's `label:path`), a step without a
 * recorded worker, a relative path without its working directory, a teammate's read of a shared session, which opens
 * only the files its messages recorded, and anything outside a chat's file viewer. Callers never link a
 * directory (no viewer shows one) or a call the model is still writing.
 */
import { useContext, type ReactNode } from "react";
import { cn } from "@/lib/utils";
import { ChatFileSourceContext, WorkerFileHrefContext, WorkerFileLinkContext, WorkerFileOriginContext } from "@/components/ui/worker-file-link-context";
import { workerFileStepPath, type WorkerFileLines, type WorkerFileLink, type WorkerFileOrigin } from "../../../shared/worker-file-reference";
import type { CodeRow } from "./tool-code-box";

export type ToolFileOptions = {
  /** The worker the path is on, by its label, as the call or result names it (a file tool's `worker`, a copy's `from`
   * or `to`); absent, null or empty: the step's own. */
  worker?: unknown;
  /** The lines to open it at: a search's match, a ranged read's lines. */
  lines?: WorkerFileLines;
};

/** The link a path a tool names makes on its step's worker; null where the chat can't open that file there. */
export function toolFileLink(path: unknown, origin: WorkerFileOrigin | null, { worker, lines }: ToolFileOptions = {}): WorkerFileLink | null {
  if (typeof path !== "string" || !path.trim() || !origin) return null;
  // Another worker's file (a remote's, which holds no workspace the chat reads): the step's worker has no such file.
  if (typeof worker === "string" && worker !== "" && worker !== origin.worker.label) return null;
  const resolved = workerFileStepPath(path, origin.cwd);
  return resolved ? { path: resolved, ...(lines ? { lines } : {}) } : null;
}

export type ToolFileOpener = {
  link: WorkerFileLink;
  /** Show the file where the chat shows a message's link to it. */
  open: () => void;
  /** The file's own page; null where it has none. */
  href: string | null;
};

/** How the chat opens a file a tool part names, with the part's step (`WorkerFileOriginContext`); null where it can't. */
export function useToolFileOpener(path: unknown, options: ToolFileOptions = {}): ToolFileOpener | null {
  const openFile = useContext(WorkerFileLinkContext);
  const fileHref = useContext(WorkerFileHrefContext);
  const origin = useContext(WorkerFileOriginContext);
  const source = useContext(ChatFileSourceContext);
  // A teammate (or anyone reading a published conversation) opens only the files the conversation recorded, and
  // a tool's file is none of them.
  if (!openFile || !origin || source.kind !== "owner") return null;
  const link = toolFileLink(path, origin, options);
  if (!link) return null;
  return { link, open: () => openFile(link, origin), href: fileHref?.(link, origin) ?? null };
}

/** The text keeps its color and size: an underline in a quiet tone marks it, in the text's own on hover. A tab's link
 * in a part looks the same (`BrowserTabLink`'s quiet appearance). */
export const QUIET_LINK_CLASS =
  "cursor-pointer rounded-sm underline decoration-muted-foreground/40 underline-offset-2 transition-colors hover:decoration-current focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring";

/**
 * A path a tool call or result names, as a link to the file (the module's comment). `children` is what it reads as,
 * the path by default; where the chat can't open the file, it is that text alone.
 */
export function ToolFileLink({ path, worker, lines, className, children }: ToolFileOptions & { path: string; className?: string; children?: ReactNode }) {
  const opener = useToolFileOpener(path, { worker, lines });
  const text = children ?? path;
  if (!opener) return <>{text}</>;
  const title = opener.link.path ?? undefined;
  if (!opener.href)
    return (
      <button type="button" className={cn(QUIET_LINK_CLASS, "inline text-left", className)} title={title} onClick={opener.open}>
        {text}
      </button>
    );
  return (
    <a
      href={opener.href}
      className={cn(QUIET_LINK_CLASS, className)}
      title={title}
      onClick={(event) => {
        // The browser opens the file's page elsewhere; a plain click shows the file in the chat.
        if (event.metaKey || event.ctrlKey || event.shiftKey || event.button !== 0) return;
        event.preventDefault();
        opener.open();
      }}
    >
      {text}
    </a>
  );
}

/**
 * `text` with the first `path` it holds as a link to that file: a result's message that names the file it changed
 * ("Task tests marked done in $OTTI_ROOT/plans/…"). Without the path in it, the text as it is.
 */
export function TextWithFileLink({ text, path, worker }: { text: string; path: unknown; worker?: unknown }) {
  const at = typeof path === "string" && path ? text.indexOf(path) : -1;
  if (at < 0) return <>{text}</>;
  const named = path as string;
  return (
    <>
      {text.slice(0, at)}
      <ToolFileLink path={named} worker={worker} />
      {text.slice(at + named.length)}
    </>
  );
}

// ---------------------------------------------------------------------------
// Listings: ls, find and grep

/** A note a listing ends with, never an entry: "[Truncated; …]", "[2 paths could not be read …]". */
const LISTING_NOTE = /^\[(?:Truncated\b|\d+ paths? could not be read\b)/;
/** What a listed entry that is no regular file says after its name (`entryLabel` of the file tools). */
const SPECIAL_ENTRY = / \((?:broken link|fifo|socket|device|special file)\)$/;

/**
 * The file a line of an `ls` or `find` result names; null for anything else: a directory (`name/`), a symbolic link
 * (`name -> target`), a special file (`name (fifo)`), a note. The tools write one entry per line.
 */
export function listedFile(line: string): string | null {
  if (!line.trim() || LISTING_NOTE.test(line) || line.endsWith("/") || line.includes(" -> ") || SPECIAL_ENTRY.test(line)) return null;
  return line;
}

/** A line of a `grep` result, `path:line:text`; null for a note or a line of another shape. */
export function searchMatch(line: string): { path: string; line: number; text: string } | null {
  if (LISTING_NOTE.test(line)) return null;
  const match = /^(.+?):(\d{1,9}):/.exec(line);
  if (!match) return null;
  const number = Number(match[2]);
  return number >= 1 ? { path: match[1]!, line: number, text: line.slice(match[0].length) } : null;
}

/** What a listing's lines name: a search's matches (`grep`), paths (`find`), or entries of `directory` (`ls`, its result's `path`). */
export type ToolListing = { kind: "grep" } | { kind: "find" } | { kind: "ls"; directory: string };

/** An entry of a listed directory, as its tool named the directory: `.` lists the working directory. */
export function listedEntryPath(directory: string, name: string): string {
  return directory === "." ? name : `${directory.replace(/\/+$/, "")}/${name}`;
}

/**
 * A listing's lines for its code box, each file it names a link (`ToolFileLink`): a match opens its file at its line;
 * directories, links, special files and the tool's notes stay text. `worker` is the call's.
 */
export function toolListingRows(content: string, listing: ToolListing, worker?: unknown): CodeRow[] {
  const lines = content.split("\n");
  if (lines.length > 1 && lines[lines.length - 1] === "") lines.pop();
  return lines.map((line) => ({ content: listingLine(line, listing, worker) }));
}

function listingLine(line: string, listing: ToolListing, worker: unknown): ReactNode {
  if (listing.kind === "grep") {
    const match = searchMatch(line);
    if (!match) return line;
    return (
      <>
        <ToolFileLink path={match.path} worker={worker} lines={{ start: match.line, end: match.line }}>
          {`${match.path}:${match.line}`}
        </ToolFileLink>
        {`:${match.text}`}
      </>
    );
  }
  const file = listedFile(line);
  if (!file) return line;
  if (listing.kind === "find") return <ToolFileLink path={file} worker={worker} />;
  return (
    <ToolFileLink path={listedEntryPath(listing.directory, file)} worker={worker}>
      {file}
    </ToolFileLink>
  );
}

/**
 * The lines a read read, when it started past the file's first line (`offset`): its link opens the file there. A read
 * from the top opens the file as a whole. Null without a text read's result.
 */
export function readLines(input: Record<string, unknown>, result: unknown): WorkerFileLines | null {
  if (!(typeof input.offset === "number" && input.offset > 1) || !result || typeof result !== "object") return null;
  const { kind, startLine, endLine } = result as Record<string, unknown>;
  if (kind === "image" || typeof startLine !== "number" || typeof endLine !== "number") return null;
  if (!Number.isSafeInteger(startLine) || !Number.isSafeInteger(endLine) || startLine < 1 || endLine < startLine) return null;
  return { start: startLine, end: endLine };
}
