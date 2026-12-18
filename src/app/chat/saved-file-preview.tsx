/**
 * The files transfers name, in the transcript: the files browser transfers
 * save into the conversation's artifacts folder (a download's copy, a page
 * export's files) and the files an upload sends from the worker to the
 * browser. **Preview** opens one in the chat's file viewer, from the
 * worker that holds it: beside the chat where the page has room, else in a
 * dialog. Like a file link, it is also the address of the file's own page,
 * which Cmd/Ctrl-click opens in a tab of its own. A file no preview can show
 * (a PDF, an archive) has **Download** instead.
 *
 * Files are named by untrusted results and calls (`transferFiles` in
 * transfer-display.ts); the viewer reads them on their worker as they are now,
 * and a teammate's as the transfer recorded them, through the team:
 * what a download or an export saved, and what an upload sent from the
 * conversation's artifacts folder. Paths, hashes, operation ids and
 * the raw result stay in "Transfer details".
 */
import { createContext, useContext, type ReactNode } from "react";
import { Download, Eye, File, FileAudio, FileImage, FileText, FileVideo, type LucideIcon } from "lucide-react";
import { cn } from "@/lib/utils";
import { artifactFileUrl, workerFileDownloadUrl, workerFileUrl } from "@/lib/worker-file";
import { sharedRecordedRoute } from "@/lib/worker-file-cache";
import type { ConversationFileTarget } from "../../../shared/conversation-files";
import {
  ChatFileSourceContext,
  WorkerFileHrefContext,
  WorkerFileLinkContext,
  WorkerFileOriginContext,
  WorkerFileSessionContext,
} from "@/components/ui/worker-file-link-context";
import { getLanguageForFile } from "@/project/components/monaco/monaco-utils";
import {
  isWorkerFileCwd,
  workerFileStepPath,
  type WorkerFileOrigin,
} from "../../../shared/worker-file-reference";
import { workerImageType, workerMediaType } from "../../../shared/worker-file-types";
import { DetailList, JsonBox, PartDisclosure, PartNote } from "./tool-code-box";
import { formatTransferBytes, isTransferToolName, type TransferCall, type TransferFile } from "./transfer-display";
import { isToolRecord } from "../../../shared/tool-display-data";
import { useTransfers } from "./transfer-progress";
import { useNamesWorkers } from "./chat-access";
import { previewableName } from "./worker-file-preview";
import { useArtifactHref, useArtifactPreview, useRecordedFilePreview } from "./worker-file-viewer";

// ---------------------------------------------------------------------------
// The transcript's transfer calls

/**
 * The calls that started transfers on the displayed path, by call id, and the
 * transfers their recorded results name, by operation id: a poll and a
 * transfer's notice name only the operation, and an upload's files are in its
 * call. Provided by the transcript; empty elsewhere.
 */
export type TransferCalls = { calls: ReadonlyMap<string, TransferCall>; operations: ReadonlyMap<string, string> };
const NO_TRANSFER_CALLS: TransferCalls = { calls: new Map(), operations: new Map() };
export const TransferCallsContext = createContext<TransferCalls>(NO_TRANSFER_CALLS);

/** A step's recorded worker and working directory, when the node has a well-formed one. */
function nodeOrigin(value: unknown): WorkerFileOrigin | null {
  return isToolRecord(value) && typeof value.nodeId === "string" && isToolRecord(value.worker) && typeof value.worker.resourceId === "string" && typeof value.worker.label === "string"
    ? (value as WorkerFileOrigin)
    : null;
}

/**
 * The transfer calls and operations of the displayed path's nodes
 * (`TransferCallsContext`): each call that can start a transfer with its input
 * and step, and each transfer a call's recorded result names (a transfer that
 * continued in the background records its operation).
 */
export function transferCallsOf(nodes: Iterable<unknown>): TransferCalls {
  const calls = new Map<string, TransferCall>();
  const operations = new Map<string, string>();
  for (const node of nodes) {
    if (!isToolRecord(node)) continue;
    if (node.type === "assistant_message" && Array.isArray(node.toolCalls)) {
      const origin = nodeOrigin(node.fileOrigin);
      for (const call of node.toolCalls)
        if (isToolRecord(call) && typeof call.id === "string" && typeof call.name === "string" && isTransferToolName(call.name)) calls.set(call.id, { name: call.name, input: call.input, origin });
    } else if (node.type === "tool_result" && Array.isArray(node.toolResults)) {
      for (const entry of node.toolResults) {
        const result = isToolRecord(entry) ? entry.result : undefined;
        if (isToolRecord(entry) && typeof entry.toolCallId === "string" && isToolRecord(result) && result.type === "artifact_transfer" && typeof result.operationId === "string")
          operations.set(result.operationId, entry.toolCallId);
      }
    }
  }
  return { calls, operations };
}

/** The call that started the transfer `operationId` names: by its live record, else by the call's recorded result. */
export function useTransferCallOf(operationId: unknown): { call?: TransferCall; toolCallId?: string } {
  const { calls, operations } = useContext(TransferCallsContext);
  const transfers = useTransfers();
  if (typeof operationId !== "string") return {};
  const toolCallId = transfers.find((transfer) => transfer.operationId === operationId)?.toolCallId ?? operations.get(operationId);
  return toolCallId ? { call: calls.get(toolCallId), toolCallId } : {};
}

// ---------------------------------------------------------------------------
// Opening a file

export type TransferFileOpener = {
  /** Show the file in the chat's file viewer. */
  open: () => void;
  /** The file's own page, or null where it has none. */
  href: string | null;
  /** Where the browser downloads the whole file. */
  download: string;
};

/**
 * A file's path as its step's worker reads it: a rooted path as written, a
 * relative one against the step's working directory (`workerFileStepPath`,
 * which the server records an upload's files by).
 */
function stepPath(path: string, origin: WorkerFileOrigin): string | null {
  return workerFileStepPath(path, isWorkerFileCwd(origin.cwd) ? origin.cwd : null);
}

/**
 * Whether a path an upload's call names is in a conversation's artifacts
 * folder (`$OTTI_ROOT/artifacts/<conversation>/…`, or that folder's host path
 * on the worker): the only upload sources the server records, which a
 * teammate can open.
 */
function inArtifactsFolder(path: string): boolean {
  const segments = path.startsWith("$OTTI_ROOT/") ? path.slice("$OTTI_ROOT/".length).split("/") : path.startsWith("/") ? path.slice(1).split("/") : null;
  if (!segments || segments.some((segment) => !segment || segment === "." || segment === "..")) return false;
  const at = path.startsWith("$OTTI_ROOT/") ? (segments[0] === "artifacts" ? 0 : -1) : segments.lastIndexOf("artifacts", segments.length - 3);
  return at >= 0 && segments.length - at >= 3;
}

/**
 * How the chat opens a file a transfer names, or null where it can't: outside
 * a chat's file viewer.
 *
 * The file's own step (an upload's call) or else `origin`, the step whose
 * part shows it, reads it: on that step's worker, as that message's file link,
 * wherever the chat runs now, and its download streams the whole file.
 * A file its result places on another worker (a remote the call named), or
 * shown without a step (a transfer's notice without its call), opens as a file
 * of the conversation's artifacts folder on that worker, of any size
 * there too.
 *
 * A teammate reading a shared session opens what a download or an
 * export saved as its result recorded it, through the team: by its path in
 * the conversation's artifacts folder, the step that shows it and its SHA-256.
 * An upload's file opens the same way, as the upload sent it, when the call
 * read it in a conversation's artifacts folder on the call's own worker:
 * by the path the call names as its step resolves it and the call's
 * step. Other upload sources, which no record names, have nothing to open
 * there.
 */
export function useTransferFileOpener(file: TransferFile | undefined, origin: WorkerFileOrigin | null): TransferFileOpener | null {
  const openLink = useContext(WorkerFileLinkContext);
  const linkHref = useContext(WorkerFileHrefContext);
  const sessionId = useContext(WorkerFileSessionContext);
  const source = useContext(ChatFileSourceContext);
  const openArtifact = useArtifactPreview();
  const artifactHref = useArtifactHref();
  const openRecorded = useRecordedFilePreview();
  if (!file || !sessionId) return null;
  const step = file.origin ?? origin;
  // An upload from a remote (its call's `worker`) read the file there, not on the step's worker.
  const sameWorker = !!step && (file.worker ? file.worker.resourceId === step.worker.resourceId : !file.remote || file.remote === step.worker.label);
  if (source.kind !== "owner") {
    if (!openRecorded) return null;
    if (file.artifact) {
      const target: ConversationFileTarget = { path: file.path, ...(step ? { nodeId: step.nodeId } : {}), ...(file.sha256 ? { sha256: file.sha256 } : {}) };
      return {
        open: () => openRecorded(target, file.path, "saved"),
        href: null,
        download: workerFileDownloadUrl({ kind: "recorded", sessionId, ...sharedRecordedRoute(source), target, path: file.path }),
      };
    }
    const sent = step && sameWorker ? stepPath(file.path, step) : null;
    if (!step || !sent || !inArtifactsFolder(sent)) return null;
    const target: ConversationFileTarget = { path: sent, nodeId: step.nodeId };
    return {
      open: () => openRecorded(target, sent, "uploaded"),
      href: null,
      download: workerFileDownloadUrl({ kind: "recorded", sessionId, ...sharedRecordedRoute(source), target, path: sent }),
    };
  }
  const path = step && sameWorker ? stepPath(file.path, step) : null;
  if (openLink && step && path) {
    const link = { path };
    return {
      open: () => openLink(link, step),
      href: linkHref?.(link, step) ?? null,
      download: workerFileUrl(sessionId, path, step.nodeId),
    };
  }
  const { worker, artifact } = file;
  if (openArtifact && worker && artifact && artifact.sessionId === sessionId)
    return {
      open: () => openArtifact(artifact.filename, worker),
      href: artifactHref?.(artifact.filename, worker) ?? null,
      download: artifactFileUrl(sessionId, artifact.filename, { worker }),
    };
  return null;
}

/** Whether a preview can show the file: a picture, a recording, a video, text or code, of any size. */
export function previewableFile(file: TransferFile): boolean {
  return previewableName(file.name);
}

/** A file's kind at a glance: a picture, a recording, a video, text or another file. */
export function savedFileIcon(name: string): LucideIcon {
  if (workerImageType(name)) return FileImage;
  const media = workerMediaType(name);
  if (media) return media.kind === "audio" ? FileAudio : FileVideo;
  return getLanguageForFile(name) !== "plaintext" || /\.(?:txt|log|csv|tsv|pdf)$/i.test(name) ? FileText : File;
}

/**
 * **Preview** for one file, on a tool row, a transfer's notice, a call and a
 * result; **Download** for a file no preview can show. Nothing where the chat
 * can't open the file.
 */
export function TransferFileAction({ file, origin, className }: { file: TransferFile; origin: WorkerFileOrigin | null; className?: string }) {
  const opener = useTransferFileOpener(file, origin);
  if (!opener) return null;
  const classes = cn(
    "inline-flex h-6 shrink-0 cursor-pointer items-center gap-1 whitespace-nowrap rounded-md px-1.5 text-xs text-slate-600 transition-colors hover:bg-muted hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring dark:text-slate-300",
    className,
  );
  if (!previewableFile(file)) {
    const label = `Download ${file.name}`;
    return (
      <a href={opener.download} download={file.name} className={classes} aria-label={label} title={label}>
        <Download aria-hidden className="size-3.5 shrink-0" />
        Download
      </a>
    );
  }
  const label = `Preview ${file.name}`;
  const face = (
    <>
      <Eye aria-hidden className="size-3.5 shrink-0" />
      Preview
    </>
  );
  if (!opener.href)
    return (
      <button type="button" className={classes} aria-label={label} title={label} onClick={opener.open}>
        {face}
      </button>
    );
  return (
    <a
      href={opener.href}
      className={classes}
      aria-label={label}
      title={label}
      onClick={(event) => {
        // The browser opens the file's page elsewhere; a plain click shows the file here.
        if (event.metaKey || event.ctrlKey || event.shiftKey || event.button !== 0) return;
        event.preventDefault();
        opener.open();
      }}
    >
      {face}
    </a>
  );
}

// ---------------------------------------------------------------------------
// Showing files

/** One file on a line: its kind, its name, its size and **Preview** (or **Download**). The path is its tooltip. */
export function TransferFileLine({ file, origin }: { file: TransferFile; origin: WorkerFileOrigin | null }) {
  const Icon = savedFileIcon(file.name);
  return (
    <div className="flex min-w-0 items-center gap-2 text-xs leading-[19px]">
      <Icon aria-hidden className="size-3.5 shrink-0 text-muted-foreground" />
      <span className="min-w-0 font-mono text-[11.5px] text-slate-700 [overflow-wrap:anywhere] dark:text-slate-200" title={file.path}>
        {file.name}
      </span>
      {file.size !== undefined ? <span className="shrink-0 tabular-nums text-muted-foreground">{formatTransferBytes(file.size)}</span> : null}
      <TransferFileAction file={file} origin={origin} className="-my-0.5" />
    </div>
  );
}

/** What a transfer did with its files, in words: a line under them. */
export type TransferFilesKind = "saved" | "uploaded";

/**
 * The files a transfer names, in its result part or notice: each with
 * **Preview** (or **Download**), then what happened to them in words. A
 * replay (a poll of a finished transfer) says that it is what the transfer
 * recorded. The step that recorded the result comes from the part
 * (`WorkerFileOriginContext`).
 */
export function TransferFilesView({ files, kind, replay = false }: { files: TransferFile[]; kind: TransferFilesKind; replay?: boolean }) {
  const origin = useContext(WorkerFileOriginContext);
  // A teammate's read names no worker: "In this chat's files".
  const namesWorkers = useNamesWorkers();
  const workers = namesWorkers ? [...new Set(files.flatMap((file) => (file.worker ? [file.worker.label] : [])))] : [];
  const what =
    kind === "uploaded"
      ? `${files.length === 1 ? "Attached" : `${files.length} files attached`} to the file input in the browser tab`
      : `In this chat's files${workers.length ? ` on ${workers.join(", ")}` : ""}`;
  return (
    <div className="min-w-0 space-y-1">
      {files.map((file, index) => (
        <TransferFileLine key={`${file.path}:${index}`} file={file} origin={origin} />
      ))}
      <PartNote>
        {what}
        {replay ? ". As the transfer recorded it when it finished: the file may have changed since." : null}
      </PartNote>
    </div>
  );
}

/**
 * The files an upload's call sends (its call part): each with Preview, read
 * on the call's worker; a file outside this chat's files also names its path.
 */
export function UploadSourcesView({ files }: { files: TransferFile[] }) {
  const origin = useContext(WorkerFileOriginContext);
  const sessionId = useContext(WorkerFileSessionContext);
  const inChat = (path: string) => {
    const folder = /^\$OTTI_ROOT\/artifacts\/([^/]+)\/[^/]+$/.exec(path)?.[1];
    return folder === "$OTTI_SESSION_ID" || (!!sessionId && folder === sessionId);
  };
  return (
    <div className="min-w-0">
      <div className="mb-1 text-xs text-muted-foreground">{files.length === 1 ? "file" : `${files.length} files`}</div>
      <div className="min-w-0 space-y-1">
        {files.map((file, index) => (
          <div key={`${file.path}:${index}`} className="min-w-0">
            <TransferFileLine file={file} origin={origin} />
            {inChat(file.path) ? null : (
              <div className="ml-[22px] font-mono text-[11px] leading-[17px] text-muted-foreground [overflow-wrap:anywhere]">{file.path}</div>
            )}
          </div>
        ))}
      </div>
      {files.every((file) => inChat(file.path)) ? <PartNote className="mt-1">From this chat's files</PartNote> : null}
    </div>
  );
}

/**
 * "Transfer details": where the files are (each path), their worker and hash,
 * other facts the caller adds (the operation, from → to), then the raw
 * result. Closed until the reader opens it.
 */
export function TransferDetails({ files = [], facts = [], value }: { files?: TransferFile[]; facts?: Array<[string, ReactNode] | null | undefined | false>; value: unknown }) {
  const single = files.length === 1 ? files[0] : undefined;
  // A teammate's read names no worker; the raw result below stays as recorded.
  const namesWorkers = useNamesWorkers();
  return (
    <PartDisclosure label="Transfer details" expansionKey="transfer-details">
      <DetailList
        className="mb-1.5 mt-0"
        items={[
          ...(single ? [["path", single.path] as [string, ReactNode]] : files.map((file): [string, ReactNode] => [file.name, file.path])),
          namesWorkers && single?.worker ? ["worker", single.worker.label] : null,
          single?.sha256 ? ["sha256", single.sha256] : null,
          ...facts,
        ]}
      />
      <JsonBox value={value} expansionKey="transfer-details" />
    </PartDisclosure>
  );
}
