import { ArrowLeft, CircleAlert, CloudOff, Download, EyeOff, FileWarning, FileX, Files, Folder, History, Info, Maximize2, MessageSquare, RefreshCw, WifiOff, X, type LucideIcon } from "lucide-react";
import { useContext, useEffect, useMemo, useState, type ReactNode, type Ref } from "react";
import { defaultRehypePlugins, defaultUrlTransform } from "streamdown";
import { Button } from "@/components/ui/button";
import { DialogClose, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { dismissToast, toast } from "@/components/ui/toast";
import { PageBackButton } from "@/app/components/MobileChatHeader";
import { AppLink } from "@/app/teams/team-ui";
import { ChatFileSourceContext, WorkerFileBaseContext, WorkerFileLinkContext, WorkerFileOriginContext } from "@/components/ui/worker-file-link-context";
import { useScrollMemory } from "@/hooks/use-scroll-memory";
import { useObjectUrl, useWorkerFile, type WorkerFileFailure } from "@/hooks/use-worker-file";
import { cn } from "@/lib/utils";
import { NO_SOURCE_WORKER, recordedRefusal, retryableRead, startFileDownload, workerFileDownloadUrl, workerFilePageHref, workerFileStreamUrl } from "@/lib/worker-file";
import { sharedRecordedRoute, wholeCopy, workerFileKey, type ChatFileSource, type WorkerFileCopy, type WorkerFileRequest } from "@/lib/worker-file-cache";
import { ImagePreview } from "@/project/components/ImagePreview";
import { FileViewModeSwitch, isMarkdownTooLargeForPreview, TextFilePreview, type FileViewMemory, type MarkdownRenderOptions } from "@/project/components/TextFilePreview";
import { rehypeMarkdownLocations } from "@/project/components/markdown-location";
import { getLanguageForFile } from "@/project/components/monaco/monaco-utils";
import type { ConversationFileKind, ConversationFileSource, ConversationFileTarget } from "../../../shared/conversation-files";
import { teamFilePagePath } from "../../../shared/teams";
import { WORKER_FILE_PREVIEW_BYTES, type WorkerFileLines, type WorkerFileLink, type WorkerFileOrigin } from "../../../shared/worker-file-reference";
import { workerImageType, workerMediaType } from "../../../shared/worker-file-types";
import { formatTransferBytes } from "./transfer-display";
import { ImageZoomToggle } from "./image-viewer-stage";
import { ChatModalBack, ChatModalClose } from "./chat-sidebar/chat-sidebar-head";
import { CopyFileLinkButton, FileShareButton, sharedFileRefOf } from "./file-share";
import { previewableName, workerFilePreview, type WorkerFilePreview } from "./worker-file-preview";

/** A file of the conversation's artifacts folder: an attachment names the worker holding it. */
export type ArtifactSource = { filename: string; worker: { resourceId: string; label: string } | null };
/** A file on this device that a message being written attaches, before it is uploaded: read in the browser, never on a worker. */
export type LocalSource = { file: File };
/** How a recorded file came into the conversation, as its file information says it: an upload's as the agent sent it to a website; a file shared on its own as its owner shared it with the team. */
export type RecordedAs = "linked" | "attached" | "saved" | "uploaded" | "shared";
/** A record's kind as its file information says it: a message's link or image, an attachment, a transfer's saved file, an upload's sent file, a file shared on its own. */
export const RECORDED_AS_OF_KIND: Readonly<Record<ConversationFileKind, RecordedAs>> = Object.freeze({
  link: "linked",
  image: "linked",
  attachment: "attached",
  download: "saved",
  export: "saved",
  upload: "uploaded",
  share: "shared",
});
/**
 * A file to show: a message's file link at its resolved path, or as written
 * with why it cannot be resolved; a file of the artifacts folder; or a
 * file on this device, named by the name the message gives it. `recorded`
 * names one of the conversation's recorded files, by its record or by
 * what shows it, read as it was recorded (the Files view, a teammate's
 * transfer); `followed`: a link followed from a previewed document, which no
 * message's record names.
 */
export type WorkerFileSelection = {
  path: string;
  origin: WorkerFileOrigin | null;
  artifact?: ArtifactSource;
  local?: LocalSource;
  error?: string;
  recorded?: ConversationFileTarget;
  recordedAs?: RecordedAs;
  followed?: boolean;
  lines?: WorkerFileLines;
  anchor?: string;
};
export type OpenFile = (link: WorkerFileLink, origin: WorkerFileOrigin | null) => void;

/**
 * One file shown: what it is, where the reader is in it (kept while
 * they follow its links, so going back returns there) and how many times
 * they asked to read it again.
 */
export type WorkerFileEntry = { id: string; selection: WorkerFileSelection; view: FileViewMemory; attempt: number };

export const linkSelection = (link: WorkerFileLink, origin: WorkerFileOrigin | null): WorkerFileSelection =>
  link.path !== null
    ? { path: link.path, origin, ...(link.lines ? { lines: link.lines } : {}), ...(link.anchor ? { anchor: link.anchor } : {}) }
    : { path: link.reference, origin, error: link.error };

export const artifactSelection = (sessionId: string, filename: string, worker: ArtifactSource["worker"]): WorkerFileSelection => ({
  path: `$OTTI_ROOT/artifacts/${sessionId}/${filename}`,
  origin: null,
  artifact: { filename, worker },
});

export const localSelection = (file: File, filename: string): WorkerFileSelection => ({ path: filename, origin: null, local: { file } });

/** One of the conversation's recorded files, by its record or by what shows it. */
export const recordedSelection = (target: ConversationFileTarget, path: string, recordedAs: RecordedAs, origin: WorkerFileOrigin | null = null): WorkerFileSelection => ({
  path,
  origin,
  recorded: target,
  recordedAs,
});

export function fileName(path: string) {
  return path.split("/").at(-1) || "Worker file";
}

/**
 * What a teammate's read names: the record a selection names, else
 * the link that shows the file. An attachment's chip names its file by its
 * path in the conversation's artifacts folder (its newest record); a message's
 * link by its path and its message's node, as the record does; a link
 * followed from a previewed document, which no message's record names, by its
 * path alone (its newest record, when a message linked it too).
 */
function teamTarget(selection: WorkerFileSelection): ConversationFileTarget {
  if (selection.recorded) return selection.recorded;
  if (selection.artifact || !selection.origin || selection.followed) return { path: selection.path };
  return { path: selection.path, nodeId: selection.origin.nodeId };
}

/**
 * How a selection is read, in one place: the owner's chat reads a
 * link on its message's worker and an artifact on the worker holding it, live,
 * and a recorded file (the Files view) on its own content route; a teammate's
 * viewer reads everything through the team's content route, as recorded. Null
 * for what nothing reads: a link that cannot be resolved, a file on this
 * device, an owner's link without a recorded worker.
 */
export function fileRequestOf(source: ChatFileSource, sessionId: string, selection: WorkerFileSelection): WorkerFileRequest | null {
  if (selection.error || selection.local) return null;
  if (source.kind !== "owner") return { kind: "recorded", sessionId, ...sharedRecordedRoute(source), target: teamTarget(selection), path: selection.path };
  if (selection.recorded) return { kind: "recorded", sessionId, team: null, target: selection.recorded, path: selection.path };
  if (selection.artifact) return { kind: "artifact", sessionId, filename: selection.artifact.filename, worker: selection.artifact.worker };
  if (selection.origin)
    return { kind: "link", sessionId, path: selection.path, nodeId: selection.origin.nodeId, workerId: selection.origin.worker.resourceId || undefined };
  return null;
}

/**
 * Opening a file no preview shows (`previewableName`: a document, an archive,
 * a program, a font…) downloads it at once, rather than showing a viewer that
 * offers nothing but its Download: true when it does. Any other file shows in
 * the viewer, and so do a file on this device and a link that names nothing
 * readable (with why). A file whose name doesn't tell shows there too, and
 * offers Download once its bytes say it is binary.
 */
export function downloadUnpreviewable(source: ChatFileSource, sessionId: string, selection: WorkerFileSelection): boolean {
  if (previewableName(selection.path)) return false;
  const request = fileRequestOf(source, sessionId, selection);
  if (!request) return false;
  downloadFile(request, fileName(selection.path));
  return true;
}

/** How long a download may take to start before a notice says it is coming: its worker may answer slowly. */
const DOWNLOAD_NOTICE_MS = 1000;

/**
 * Download a file from where the viewer's Download does, once its address
 * answers (`startFileDownload`). A notice says it is coming while it takes a
 * moment, and one that can't be read says why, with Try again where reading it
 * again can help, as the viewer's Retry does.
 */
function downloadFile(request: WorkerFileRequest, name: string) {
  let notice: number | null = null;
  const slow = window.setTimeout(() => {
    notice = toast.info(`Downloading ${name}…`);
  }, DOWNLOAD_NOTICE_MS);
  void startFileDownload(workerFileDownloadUrl(request), name).then((outcome) => {
    window.clearTimeout(slow);
    if (notice !== null) dismissToast(notice);
    if (outcome.started) return;
    const retry = request.kind === "recorded" || recordedRefusal(outcome) ? retryableRead(outcome) : true;
    toast(`Couldn't download ${name}`, {
      tone: "error",
      description: outcome.message,
      actions: retry ? [{ label: "Try again", icon: RefreshCw, onClick: () => downloadFile(request, name) }] : [],
    });
  });
}

/** The file's own page, where it fills a browser tab; null for a link that names no readable file, for a file
 * on this device, and for a recorded file, which shows only where it was opened. */
export function selectionPageHref(chatHref: string, selection: WorkerFileSelection): string | null {
  if (selection.error || selection.local || selection.recorded) return null;
  const location = { ...(selection.lines ? { lines: selection.lines } : {}), ...(selection.anchor ? { anchor: selection.anchor } : {}) };
  if (selection.artifact)
    return workerFilePageHref(chatHref, { kind: "artifact", filename: selection.artifact.filename, workerId: selection.artifact.worker?.resourceId ?? null, ...location });
  if (selection.origin) return workerFilePageHref(chatHref, { kind: "link", path: selection.path, nodeId: selection.origin.nodeId, ...location });
  return null;
}

/** Pictures, recordings and videos a preview shows from the file itself rather than from bytes it read (a picture as an SVG document never). */
const streamsWhole = (path: string) => (!!workerImageType(path) && workerImageType(path) !== "image/svg+xml") || !!workerMediaType(path);

/**
 * A file on this device, read once per file shown: a picture, a
 * recording or a video is shown from the file itself, whatever its size (the
 * browser reads it from disk); of anything else the first 8 MiB are read.
 */
function useLocalFile(file: File | null, path: string): { copy: WorkerFileCopy | null; failure: WorkerFileFailure | null } {
  const [state, setState] = useState<{ file: File; copy: WorkerFileCopy | null; failure: WorkerFileFailure | null } | null>(null);
  useEffect(() => {
    if (!file) return;
    const read = streamsWhole(path) ? Promise.resolve(new ArrayBuffer(0)) : file.slice(0, WORKER_FILE_PREVIEW_BYTES).arrayBuffer();
    let current = true;
    read.then(
      (buffer) => {
        if (current) setState({ file, copy: { bytes: new Uint8Array(buffer), size: file.size, version: null, from: null, readAt: Date.now() }, failure: null });
      },
      () => {
        if (current) setState({ file, copy: null, failure: { message: "This file could not be read from this device: it may have been moved, changed or deleted." } });
      },
    );
    return () => {
      current = false;
    };
  }, [file, path]);
  return state?.file === file ? state : { copy: null, failure: null };
}

/** An object URL of a file on this device, revoked when it is no longer shown. */
function useFileObjectUrl(file: File | null): string | null {
  const [url, setUrl] = useState<{ file: File; url: string } | null>(null);
  useEffect(() => {
    if (!file) return;
    const objectUrl = URL.createObjectURL(file);
    setUrl({ file, url: objectUrl });
    return () => URL.revokeObjectURL(objectUrl);
  }, [file]);
  return url && url.file === file ? url.url : null;
}

const localFileIds = new WeakMap<File, number>();
let localFiles = 0;
const localFileId = (file: File) => {
  let id = localFileIds.get(file);
  if (id === undefined) localFileIds.set(file, (id = ++localFiles));
  return id;
};

/** Raw text above this length uses the virtualized source viewer rather than one large element. */
const RAW_TEXT_LIMIT = 1024 * 1024;

/** Previews in the source editor, or that can switch to it, need a definite height. */
function usesEditor(preview: WorkerFilePreview, selection: WorkerFileSelection) {
  return ["markdown", "code", "svg"].includes(preview.kind) || (preview.kind === "text" && (preview.text.length > RAW_TEXT_LIMIT || !!selection.lines));
}

// Worker files are untrusted: keep HTML sanitization and safe URL filtering. Omit
// rehype-harden, which marks portable ($OTTI_ROOT/...) and bare relative links as
// blocked; links open through the worker file handler or the external-link confirmation.
const workerMarkdown: MarkdownRenderOptions = {
  rehypePlugins: [
    ...Object.entries(defaultRehypePlugins)
      .filter(([name]) => name !== "harden")
      .map(([, plugin]) => plugin),
    rehypeMarkdownLocations,
  ],
  urlTransform: defaultUrlTransform,
};

function RawText({ text }: { text: string }) {
  if (!text)
    return (
      <p role="status" className="p-6 text-center text-sm text-muted-foreground">
        This file is empty.
      </p>
    );
  return (
    <pre aria-label="File text" className="whitespace-pre-wrap p-4 font-mono text-xs leading-relaxed [overflow-wrap:anywhere]">
      {text}
    </pre>
  );
}

/** A worker file as a preview shows it. */
type ShownWorkerFile = {
  /** How the file is read: null for a file on this device and a link nothing reads. */
  request: WorkerFileRequest | null;
  copy: WorkerFileCopy | null;
  preview: WorkerFilePreview | null;
  /** Whether the copy holds all of the file; else its first 8 MiB. */
  whole: boolean;
  /**
   * Where a picture, a recording or a video shows from: an object URL of a
   * picture read whole, else the file's own address, which the browser's
   * element streams, or a file on this device itself.
   */
  mediaUrl: string | null;
  /** Why nothing can be shown: the link cannot be resolved, or no copy could be read. */
  error: string | null;
  /** The worker refused the preview (not a regular file, not permitted, or too large for an older worker): a download still reads the file where it can. */
  refused: boolean;
  /** Reading the file again failed while the copy this page kept shows. */
  staleFailure: WorkerFileFailure | null;
  reading: boolean;
  /** The file can be read (again). */
  readable: boolean;
  /** Reading it again can help: always for a live read; for a recorded file, only while its owner's worker is
   * offline, the connection failed or the server did. */
  retryable: boolean;
  /** Why a recorded file can't be read: its content route's `code`, or `network`. */
  failureCode: string | null;
  /** A live address answered with why its record can't be served either: the worker that held the file was
   * replaced or removed, and nothing holds the version recorded then. */
  recordedFailure: boolean;
};

function useShownWorkerFile(source: ChatFileSource, sessionId: string, selection: WorkerFileSelection, attempt: number): ShownWorkerFile {
  const request = useMemo(
    () => fileRequestOf(source, sessionId, selection),
    // Section/line navigation within an already-open file does not change how its bytes are read.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [source, sessionId, selection.path, selection.origin, selection.artifact, selection.local, selection.error, selection.recorded, selection.followed],
  );
  const localFile = selection.local?.file ?? null;
  const fromWorker = useWorkerFile(request, { attempt });
  const fromDevice = useLocalFile(localFile, selection.path);
  const { copy, failure, reading } = localFile ? { ...fromDevice, reading: !fromDevice.copy && !fromDevice.failure } : fromWorker;
  const bytes = copy?.bytes ?? null;
  const whole = copy ? wholeCopy(copy) : true;
  const { path } = selection;
  const preview = useMemo(() => (bytes ? workerFilePreview(path, bytes, whole) : null), [path, bytes, whole]);
  // A picture read whole keeps its type in an object URL; any other blob stays inert bytes.
  const picture = preview?.kind === "image" && whole && !localFile ? preview : null;
  const objectUrl = useObjectUrl(picture ? bytes : null, picture?.mimeType ?? null);
  // Recordings, videos and larger pictures play from the file.
  const streamed = preview?.kind === "audio" || preview?.kind === "video" || (preview?.kind === "image" && !picture);
  const localUrl = useFileObjectUrl(streamed && localFile ? localFile : null);
  const streamUrl = streamed && !localFile && request ? workerFileStreamUrl(request, copy?.version ?? null) : null;
  const unresolvable = selection.error ?? (request || localFile ? null : NO_SOURCE_WORKER);
  // A recorded file's refusal is final: its download would be refused too.
  const recorded = request?.kind === "recorded";
  // So is a live address's answer that the file's record can't be served either.
  const recordedFailure = !recorded && !copy && recordedRefusal(failure);
  return {
    request,
    copy,
    preview,
    whole,
    mediaUrl: objectUrl ?? localUrl ?? streamUrl,
    error: unresolvable ?? (!copy && failure ? failure.message : null),
    refused: !recorded && !recordedFailure && !copy && (failure?.status === 403 || failure?.status === 413),
    staleFailure: copy ? failure : null,
    reading,
    readable: request !== null,
    retryable: request !== null && (recorded || recordedFailure ? retryableRead(failure) : true),
    failureCode: failure?.code ?? null,
    recordedFailure,
  };
}

function WorkerFileBody({
  entry,
  shown,
  onFollow,
  onLocate,
  onRetry,
  viewMode,
  imageZoomed = false,
  onToggleImageZoom,
  className,
}: {
  entry: WorkerFileEntry;
  shown: ShownWorkerFile & { copy: WorkerFileCopy; preview: WorkerFilePreview };
  onFollow: OpenFile;
  onLocate?: (location: { lines?: WorkerFileLines; anchor?: string }) => void;
  onRetry: () => void;
  viewMode: "preview" | "source";
  imageZoomed?: boolean;
  onToggleImageZoom?: () => void;
  className: string;
}) {
  const { selection, view, attempt } = entry;
  const { preview, copy, mediaUrl, request } = shown;
  const { path, origin, local, lines, anchor } = selection;
  const editor = usesEditor(preview, selection);
  // A preview without the editor scrolls here; the editor's previews keep their own place.
  const scroll = useScrollMemory(editor ? undefined : view.scroll, "preview");
  // Never share a Monaco model with a branch file, another source worker's file or another file of this device, nor
  // a recorded file, the bytes its record names, with the file a live read shows now; a live address that
  // answered with its record shows the recorded bytes too.
  const modelPath = local
    ? `local-file:///${localFileId(local.file)}/${encodeURIComponent(path)}`
    : request && (request.kind === "recorded" || copy.from?.source === "recorded")
      ? `recorded-file:///${encodeURIComponent(workerFileKey(request))}/${encodeURIComponent(path)}`
      : `worker-file:///${encodeURIComponent(origin?.nodeId ?? "")}/${encodeURIComponent(path)}`;
  let body: ReactNode;
  switch (preview.kind) {
    case "binary":
      body = (
        <p className="p-4 text-sm text-muted-foreground">
          {local ? "Preview is not available for this file type." : "Preview is not available for this file type. Download to open it."}
        </p>
      );
      break;
    case "image":
      body = mediaUrl ? (
        <div
          className={cn(
            "h-full w-full bg-muted/35 dark:bg-zinc-950/60",
            imageZoomed ? "overflow-auto p-4" : "flex items-center justify-center overflow-hidden p-3 sm:p-5",
          )}
        >
          <ImagePreview
            key={`${mediaUrl}:${attempt}`}
            src={mediaUrl}
            alt={path}
            size={copy.size}
            onRetry={onRetry}
            onImageClick={onToggleImageZoom}
            className={imageZoomed ? "min-h-full min-w-full items-start justify-start" : "h-full w-full"}
            imageClassName={
              imageZoomed
                ? "m-auto block max-w-none shrink-0 cursor-zoom-out rounded-md shadow-sm ring-1 ring-border/50"
                : "block max-h-full max-w-full cursor-zoom-in rounded-md object-contain shadow-sm ring-1 ring-border/50"
            }
          />
        </div>
      ) : null;
      break;
    case "audio":
    case "video":
      // Reload plays the file again from its start.
      body = mediaUrl ? <MediaPreview key={`${mediaUrl}:${attempt}`} kind={preview.kind} src={mediaUrl} name={fileName(path)} empty={copy.size === 0} local={!!local} /> : null;
      break;
    case "text":
      body =
        preview.text.length > RAW_TEXT_LIMIT || lines ? (
          <TextFilePreview path={path} modelPath={modelPath} content={preview.text} language="plaintext" mode={viewMode} view={view} lines={lines} />
        ) : (
          <RawText text={preview.text} />
        );
      break;
    case "code":
      body = <TextFilePreview path={path} modelPath={modelPath} content={preview.text} language={preview.language} mode={viewMode} view={view} lines={lines} />;
      break;
    case "svg":
      body = (
        <TextFilePreview
          path={path}
          modelPath={modelPath}
          content={preview.text}
          language="xml"
          mode={viewMode}
          view={view}
          lines={lines}
          rendered={
            <ImagePreview src={preview.imageUrl} alt={path} size={copy.size} onRetry={onRetry} className="h-full" imageClassName="max-h-full max-w-full" />
          }
        />
      );
      break;
    case "markdown":
      // Links and images in the document resolve against this file on the same source worker. A file on this
      // device names no worker: its links and images stay ordinary ones, as the composer shows them.
      body = local ? (
        <WorkerFileLinkContext.Provider value={null}>
          <TextFilePreview path={path} modelPath={modelPath} content={preview.text} language="markdown" markdown={workerMarkdown} mode={viewMode} view={view} lines={lines} anchor={anchor} onLocationChange={onLocate} />
        </WorkerFileLinkContext.Provider>
      ) : (
        <WorkerFileLinkContext.Provider value={onFollow}>
          <WorkerFileOriginContext.Provider value={origin}>
            <WorkerFileBaseContext.Provider value={path}>
              <TextFilePreview path={path} modelPath={modelPath} content={preview.text} language="markdown" markdown={workerMarkdown} mode={viewMode} view={view} lines={lines} anchor={anchor} onLocationChange={onLocate} />
            </WorkerFileBaseContext.Provider>
          </WorkerFileOriginContext.Provider>
        </WorkerFileLinkContext.Provider>
      );
      break;
  }
  return (
    <div ref={scroll} className={className}>
      {body}
    </div>
  );
}

const readTime = (copy: WorkerFileCopy) => new Date(copy.readAt).toLocaleTimeString();

/**
 * A recording or a video in the browser's own player, streamed from the file:
 * the player asks for the byte ranges it plays and seeks to. A file the
 * browser can't decode (a codec it lacks, a damaged file) says so.
 */
function MediaPreview({ kind, src, name, empty, local }: { kind: "audio" | "video"; src: string; name: string; empty: boolean; local: boolean }) {
  const [failed, setFailed] = useState<string | null>(null);
  if (empty || failed === src)
    return (
      <p role={empty ? "status" : "alert"} className="p-4 text-sm text-muted-foreground">
        {empty
          ? "This file is empty."
          : `This browser can't play this ${kind === "audio" ? "recording" : "video"}.${local ? "" : " Download it to open it in another app."}`}
      </p>
    );
  return kind === "audio" ? (
    <div className="p-4">
      <audio controls preload="metadata" src={src} aria-label={name} className="w-full" onError={() => setFailed(src)} />
    </div>
  ) : (
    <div className="flex items-center justify-center p-2">
      <video controls preload="metadata" src={src} aria-label={name} className="max-h-[75vh] max-w-full rounded" onError={() => setFailed(src)} />
    </div>
  );
}

/**
 * Where a file is shown: the chat's side panel on wide screens, the File tab of the chat's sidebar on a large
 * desktop (`sidebar`: the panel's, with its head 48 px, in line with the app's header beside it), a dialog elsewhere
 * (full-screen on phones), or its own page in a browser tab.
 */
export type WorkerFileChrome = "panel" | "sidebar" | "modal" | "dialog" | "page";

/** How a recorded file came into the conversation, in its file information. */
const RECORDED_AS: Readonly<Record<RecordedAs, string>> = {
  linked: "The file as the message linked it, at that moment.",
  attached: "The file as it was attached to the message.",
  saved: "The file as the browser saved it into the conversation's files.",
  uploaded: "The file as the agent uploaded it to the website, from the conversation's files.",
  shared: "The file as its owner shared it with the team, at that moment.",
};

/** What a recorded file's information says of later changes: a message that links the file again, or the owner who shares
 * it again, gives the team the new version. */
const LATER_CHANGES: Readonly<Record<RecordedAs, string>> = {
  linked: "Later changes to it don't show here: a later message that links it again opens the new version.",
  attached: "Later changes to it don't show here: a later message that links it again opens the new version.",
  saved: "Later changes to it don't show here: a later message that links it again opens the new version.",
  uploaded: "Later changes to it don't show here: a later message that links it again opens the new version.",
  shared: "Later changes to it show once it is shared again.",
};

/**
 * The label of a file a live address answered with its record: the
 * version recorded then, where the file can't be read live (its worker was replaced or removed, or it is a fork's copy
 * of its original's file).
 */
const RECORDED_VERSION: Readonly<Record<RecordedAs, string>> = {
  linked: "Recorded version: the file as the message linked it.",
  attached: "Recorded version: the file as it was attached.",
  saved: "Recorded version: the file as the browser saved it.",
  uploaded: "Recorded version: the file as the agent uploaded it to the website.",
  shared: "Recorded version: the file as it was shared.",
};

/** Where a recorded file's bytes came from (`x-r5d-file-source`), never naming a worker: `owner` is the session
 * owner's name as a teammate reads it, null for the owner. */
function servedFromText(servedFrom: ConversationFileSource | null, owner: string | null): string | null {
  switch (servedFrom) {
    case "cache":
      return "From the file cache.";
    case "synchronized":
      return "From the synchronized workspace.";
    case "worker":
      return owner === null ? "From your worker." : `From ${owner}'s worker.`;
    case "stored":
      return "From the copy stored with this conversation.";
    default:
      return null;
  }
}

/** A picture whose file went with the conversation that held it: this conversation still has it as its model received it
 * (`servedFrom` `picture`), which isn't the file. */
const RECEIVED_PICTURE = "Shown as the model received it.";
const RECEIVED_PICTURE_WHY = "The file itself was deleted with the conversation it came from.";

/** What a refusal of a recorded file looks like, by its `code` (shared/conversation-files.ts). */
const UNAVAILABLE_ICONS: Readonly<Record<string, LucideIcon>> = {
  not_recorded: EyeOff,
  not_shared: EyeOff,
  withdrawn: EyeOff,
  not_synchronized: EyeOff,
  folder: Folder,
  unreadable: FileWarning,
  deleted: FileX,
  changed: History,
  owner_offline: CloudOff,
  network: WifiOff,
};

/**
 * A recorded file nothing serves: the server's sentence as it is (it
 * names the owner, never a worker), with Retry where reading it again can
 * help: while the owner's worker is offline, or the connection or the server
 * failed.
 */
function RecordedFileUnavailable({ message, code, onRetry, reading, className }: { message: string; code: string | null; onRetry: (() => void) | null; reading: boolean; className: string }) {
  const Icon = (code ? UNAVAILABLE_ICONS[code] : undefined) ?? CircleAlert;
  return (
    <div className={className}>
      <div className="flex flex-col items-center gap-3 px-6 py-12 text-center">
        <span className="flex size-10 items-center justify-center rounded-full bg-muted text-muted-foreground" aria-hidden="true">
          <Icon className="size-5" />
        </span>
        <p role="alert" className="max-w-sm text-sm text-foreground [overflow-wrap:anywhere]">
          {message}
        </p>
        {onRetry ? (
          <Button variant="outline" size="sm" onClick={onRetry} disabled={reading}>
            <RefreshCw className={cn(reading && "animate-spin motion-reduce:animate-none")} />
            Retry
          </Button>
        ) : null}
      </div>
    </div>
  );
}

/**
 * A worker file with its title bar: Back to the file it was reached from,
 * information about where it is read, Reload, Expand to its own page, and
 * Close; on its own page, the way back to its chat. The file shows at once
 * from the copy this page kept and is read again meanwhile. Expand is a
 * link to the file's page in the same tab (a Cmd- or middle-click opens a tab
 * of its own, as any link does); Back from it shows the file beside the chat
 * again (the chat's address keeps it).
 *
 * A recorded file (every file a teammate opens) is the same bytes at
 * every read: it has no Reload, its information says it is the file as it was
 * linked, attached, saved, uploaded or shared and where it was served from
 * (never which worker), and a refusal shows the server's sentence, with Retry
 * only where reading it again can help. A teammate's file has its team's page
 * (Expand) and a Copy link of it; the owner's has Share (file-share.tsx).
 */
export function WorkerFileFrame({
  chrome,
  sessionId,
  chatHref,
  entry,
  previous,
  onBack,
  onFollow,
  onLocate,
  onReload,
  onClose,
  closeButtonRef,
  pageLink,
  subtitle,
}: {
  chrome: WorkerFileChrome;
  sessionId: string;
  chatHref: string;
  entry: WorkerFileEntry;
  previous?: WorkerFileEntry | null;
  onBack?: () => void;
  onFollow: OpenFile;
  onLocate?: (location: { lines?: WorkerFileLines; anchor?: string }) => void;
  onReload: () => void;
  onClose?: () => void;
  closeButtonRef?: Ref<HTMLButtonElement>;
  /** On a page of its own, where it leads back to: its chat by default; a team's file page, the team's files when the team doesn't read the conversation. */
  pageLink?: { href: string; label: string; kind: "chat" | "files" };
  /** On a page of its own, a line under its title bar (a team's file page: who shared it, when). */
  subtitle?: ReactNode;
}) {
  const { selection, attempt } = entry;
  const source = useContext(ChatFileSourceContext);
  const shown = useShownWorkerFile(source, sessionId, selection, attempt);
  const { request, copy, preview, whole, error, refused, staleFailure, reading, readable, retryable, recordedFailure } = shown;
  const recorded = request?.kind === "recorded";
  const editor = preview !== null && usesEditor(preview, selection);
  const isImage = preview ? preview.kind === "image" : !error && !!workerImageType(selection.path);
  const [imageZoomState, setImageZoomState] = useState<{ entryId: string; zoomed: boolean }>({ entryId: entry.id, zoomed: false });
  const imageZoomed = imageZoomState.entryId === entry.id && imageZoomState.zoomed;
  const toggleImageZoom = () => setImageZoomState((current) => ({ entryId: entry.id, zoomed: current.entryId === entry.id ? !current.zoomed : true }));
  const [viewModeState, setViewModeState] = useState<{ view: FileViewMemory; mode: "preview" | "source" }>(() => ({
    view: entry.view,
    mode: entry.view.mode,
  }));
  const viewMode: "preview" | "source" = viewModeState.view === entry.view ? viewModeState.mode : entry.view.mode;
  const setViewMode = (next: "preview" | "source") => {
    entry.view.mode = next;
    setViewModeState({ view: entry.view, mode: next });
  };
  const hasPreviewToggle = !error && (preview?.kind === "markdown" || preview?.kind === "svg");
  const markdownTooLarge = useMemo(() => (preview?.kind === "markdown" ? isMarkdownTooLargeForPreview(preview.text) : false), [preview]);
  const hasImageZoom = !error && preview?.kind === "image" && copy !== null && copy.size > 0;
  // On desktop, a dialog gives editor and image views a stable tall frame, chosen from the name while
  // loading so it does not jump; other previews fit their content. Panels and pages are always full height.
  const tall = preview ? editor || preview.kind === "image" : !error && (getLanguageForFile(selection.path) !== "plaintext" || isImage || !!selection.lines);
  // The file's size as its worker reported it, which a download of more than one read can't give the browser.
  const size = copy ? formatTransferBytes(copy.size) : null;
  // A picture as the model received it has no file behind it to download.
  const receivedPicture = copy?.from?.source === "recorded" && copy.from.servedFrom === "picture";
  const downloadHref = request && !receivedPicture ? workerFileDownloadUrl(request) : null;
  const dialog = chrome === "dialog";
  const download =
    downloadHref && (copy || refused) ? (
      <Button
        asChild
        variant="outline"
        size="sm"
        className={cn(
          "shrink-0 gap-1.5 text-xs",
          dialog ? "h-9 sm:h-7" : "h-7",
          hasPreviewToggle
            ? dialog
              ? "px-2.5 has-[>svg]:px-2.5 sm:@max-[640px]/file-header:has-[>svg]:px-2 sm:@max-[520px]/file-header:has-[>svg]:px-1.5"
              : "px-2.5 has-[>svg]:px-2.5 @max-[640px]/file-header:has-[>svg]:px-2 @max-[520px]/file-header:has-[>svg]:px-1.5"
            : dialog
              ? "px-2.5 has-[>svg]:px-2.5 sm:@max-[500px]/file-header:has-[>svg]:px-2 sm:@max-[420px]/file-header:has-[>svg]:px-1.5"
              : "px-2.5 has-[>svg]:px-2.5 @max-[500px]/file-header:has-[>svg]:px-2 @max-[420px]/file-header:has-[>svg]:px-1.5",
        )}
      >
        <a
          href={downloadHref}
          download={fileName(selection.path)}
          aria-label={size ? `Download file, ${size}` : "Download file"}
          title={size ? `Download (${size})` : "Download"}
        >
          <Download className="size-3.5 shrink-0" aria-hidden="true" />
          <span className={hasPreviewToggle ? "@max-[640px]/file-header:hidden" : "@max-[500px]/file-header:hidden"}>Download</span>
          {size ? (
            <span
              className={cn(
                "font-normal tabular-nums text-muted-foreground",
                hasPreviewToggle ? "@max-[520px]/file-header:hidden" : "@max-[420px]/file-header:hidden",
              )}
            >
              {size}
            </span>
          ) : null}
        </a>
      </Button>
    ) : null;
  const hasFileActions = hasPreviewToggle || hasImageZoom || download !== null;
  // Text larger than a preview reads shows its start.
  const truncated =
    copy && !whole && (preview?.kind === "markdown" || preview?.kind === "code" || preview?.kind === "text")
      ? `Showing the first ${formatTransferBytes(copy.bytes.byteLength)} of ${formatTransferBytes(copy.size)}.${downloadHref ? " Download the file for all of it." : ""}`
      : null;
  // A teammate's file opens on its team's page (a path names the newest version shared with the team); the owner's on
  // the chat's own file page.
  const pageHref =
    chrome === "page" || chrome === "modal" ? null
      : source.kind === "team" ? (selection.error || selection.local ? null : teamFilePagePath(source.team, sessionId, selection.path))
        // A published conversation's file has no page of its own: it opens in the chat's viewer.
        : source.kind === "public" ? null
        : selectionPageHref(chatHref, selection);
  const sourceLabel = selection.artifact
    ? selection.artifact.worker?.label || "the conversation's worker"
    : selection.origin?.worker.label || "its source worker";
  // The source worker was unavailable, so a synchronized workspace file came from elsewhere.
  const from = copy?.from;
  const fallback =
    from && from.source !== "worker" && from.source !== "recorded"
      ? `${chrome === "page" ? "Its source worker" : sourceLabel} is unavailable, so this synchronized workspace file was read ${
          from.source === "synchronized-worker" ? `on ${from.worker ?? "the conversation's worker"}` : "from the synchronized workspace"
        }.`
      : null;
  // A file missing beneath the message's working directory opened from the conversation's artifacts folder instead:
  // agents link the files they save there relative to it.
  const artifactCopy = from && from.source === "worker" && from.path ? from.path : null;
  const servedFrom = recorded ? servedFromText(from?.source === "recorded" ? from.servedFrom : null, source.kind !== "owner" ? source.ownerName : null) : null;
  const recordedAs = selection.recordedAs ?? (selection.artifact ? "attached" : "linked");
  // A live address answered with the file's record: the worker that held it was replaced or removed, or it is
  // a fork's copy of its original's file. It shows as the version recorded then, and says so.
  const recordedCopy = !recorded && from?.source === "recorded" ? from : null;
  const recordedCopyAs: RecordedAs = recordedCopy?.kind ? RECORDED_AS_OF_KIND[recordedCopy.kind] : recordedAs;
  const recordedCopyFrom = recordedCopy ? servedFromText(recordedCopy.servedFrom, null) : null;
  // On a phone the chat's modal has Close and the way back; it is the whole screen, so nothing to expand to.
  const modal = chrome === "modal";
  const iconButton = dialog ? "size-10 sm:size-8" : modal ? "size-9" : "size-8";
  const Title = dialog ? DialogTitle : chrome === "page" ? "h1" : "h2";

  const header = (
    <div
      className={cn(
        "@container/file-header flex min-w-0 shrink-0 items-center gap-1 border-b border-border",
        dialog
          ? "px-3 py-2 sm:px-4"
          : chrome === "panel"
            ? "h-11 pl-3 pr-3.5"
            : chrome === "sidebar"
              ? "h-12 border-border/60 pl-3 pr-2"
              : modal
                ? "h-12 border-border/60 pl-3.5 pr-2 has-[>[data-modal-back]]:pl-1"
                : "h-12 px-3",
      )}
    >
      {modal ? (
        <ChatModalBack />
      ) : chrome === "page" ? (
        <PageBackButton />
      ) : previous && onBack ? (
        <Button
          type="button"
          variant="ghost"
          size="icon"
          className={cn("-ml-1 shrink-0 text-muted-foreground", iconButton)}
          aria-label={`Back to ${fileName(previous.selection.path)}`}
          title={`Back to ${previous.selection.path}`}
          onClick={onBack}
        >
          <ArrowLeft />
        </Button>
      ) : null}
      <Title className={cn("min-w-0 truncate font-semibold", dialog ? "text-base" : "text-sm")} title={selection.path}>
        {fileName(selection.path)}
      </Title>
      <Popover key={`${selection.origin?.nodeId}:${selection.path}`}>
        <PopoverTrigger asChild>
          <Button type="button" variant="ghost" size="icon" className={cn("shrink-0 text-muted-foreground", iconButton)} aria-label="File information">
            <Info />
          </Button>
        </PopoverTrigger>
        <PopoverContent
          align="start"
          collisionPadding={16}
          aria-label="File information"
          className="max-h-[var(--radix-popover-content-available-height)] w-80 max-w-[calc(100vw-2rem)] overflow-auto text-xs [overflow-wrap:anywhere]"
        >
          <p className="mb-2 font-mono">{selection.path}</p>
          {artifactCopy ? (
            <p className="mb-2 text-muted-foreground">
              There's no file at that path, so this is the one in this conversation's artifacts folder:{" "}
              <span className="font-mono text-foreground">{artifactCopy}</span>
            </p>
          ) : null}
          {size ? <p className="mb-2 text-muted-foreground">Size: {size}</p> : null}
          {selection.local ? (
            <p className="text-muted-foreground">
              On this device; it is uploaded to the conversation's worker when you save or send the message. Pictures, recordings and videos show
              whole, text its first 8 MiB.
            </p>
          ) : receivedPicture ? (
            <p className="text-muted-foreground">
              {RECEIVED_PICTURE} {RECEIVED_PICTURE_WHY}
            </p>
          ) : recorded || source.kind !== "owner" ? (
            // Never a worker's name: a teammate reads this.
            <p className="text-muted-foreground">
              {RECORDED_AS[recordedAs]} {LATER_CHANGES[recordedAs]}
              {servedFrom ? ` ${servedFrom}` : ""}
            </p>
          ) : recordedCopy ? (
            <p className="text-muted-foreground">
              {RECORDED_AS[recordedCopyAs]} It can't be read live now (the worker that held it was replaced or removed, or it is the original
              conversation's file), so it opens as the conversation recorded it: later changes to it don't show here.
              {recordedCopyFrom ? ` ${recordedCopyFrom}` : ""}
            </p>
          ) : selection.artifact ? (
            <p className="text-muted-foreground">Worker file from {sourceLabel}. Fetching requires that worker to be connected and the file to exist.</p>
          ) : chrome === "page" ? (
            <p className="text-muted-foreground">
              Linked by a message of this chat and read on the worker that message ran on. Files local to it need it connected and the file to exist;
              files the workspace synchronizes can also be read while it is disconnected.{fallback ? ` ${fallback}` : ""}
            </p>
          ) : (
            <p className="text-muted-foreground">
              Linked by a message that ran on {sourceLabel}
              {selection.origin?.cwd ? (
                <>
                  {" "}
                  in <span className="font-mono">{selection.origin.cwd}</span>, which its relative links start from
                </>
              ) : null}
              .{fallback ? ` ${fallback}` : ""} Its links are read on that worker wherever the conversation runs now: files local to it need it connected
              and the file to exist; files the workspace synchronizes can also be read while it is disconnected.
            </p>
          )}
          {copy && !selection.local ? (
            <p className="mt-2 text-muted-foreground">
              {recorded
                ? `Read at ${readTime(copy)}.`
                : `Read at ${readTime(copy)}. Coming back to this file shows what was read at once while the file is read again; Reload reads it now.`}
            </p>
          ) : null}
          {selection.local || receivedPicture ? null : (
            <p className="mt-2 text-muted-foreground">
              Previews show pictures, recordings and videos of any size, and the first 8 MiB of text. Download takes the whole file.
            </p>
          )}
        </PopoverContent>
      </Popover>
      <div className="ml-auto flex shrink-0 items-center gap-1.5 pl-2">
        {hasPreviewToggle ? (
          <FileViewModeSwitch
            mode={viewMode}
            isMarkdown={preview.kind === "markdown"}
            previewDisabled={markdownTooLarge}
            onChange={setViewMode}
            compactLabelsClass="@max-[520px]/file-header:sr-only"
            buttonClassName={dialog ? "max-sm:h-8 sm:@max-[520px]/file-header:px-1.5" : "@max-[520px]/file-header:px-1.5"}
          />
        ) : null}
        {hasImageZoom ? <ImageZoomToggle zoomed={imageZoomed} onToggle={toggleImageZoom} /> : null}
        {download}
        {hasFileActions ? <span className="h-5 w-px shrink-0 bg-border @min-[480px]/file-header:mx-0.5" aria-hidden="true" /> : null}
        <div className="flex shrink-0 items-center gap-0.5">
          {/* Share (the owner's) or the link a teammate's team opens it from. */}
          {selection.local || selection.error ? null : source.kind === "team" ? (
            <CopyFileLinkButton href={teamFilePagePath(source.team, sessionId, selection.path)} className={iconButton} />
          ) : source.kind === "public" ? null : (
            <FileShareButton sessionId={sessionId} fileRef={sharedFileRefOf(selection)} className={iconButton} />
          )}
          {/* A recorded file is the same bytes at every read: nothing to reload (Retry stays where it can help). */}
          {readable && !recorded ? (
            // Never disabled while it reads, so it keeps the keyboard's focus.
            <Button
              type="button"
              variant="ghost"
              size="icon"
              className={cn("text-muted-foreground", iconButton)}
              aria-label={reading ? "Reading the file" : "Reload file"}
              aria-disabled={reading || undefined}
              title={reading ? "Reading the file…" : "Reload"}
              onClick={reading ? undefined : onReload}
            >
              <RefreshCw className={cn(reading && "animate-spin motion-reduce:animate-none")} />
            </Button>
          ) : null}
          {pageHref ? (
            <Button asChild variant="ghost" size="icon" className={cn("text-muted-foreground max-sm:hidden", iconButton)}>
              <AppLink href={pageHref} aria-label="Expand: open the file as a page" title="Expand">
                <Maximize2 />
              </AppLink>
            </Button>
          ) : null}
          {chrome === "page" ? (
            <Button
              asChild
              variant="ghost"
              size="sm"
              className="h-8 gap-1.5 px-2 text-muted-foreground @max-[480px]/file-header:w-8 @max-[480px]/file-header:has-[>svg]:px-0"
            >
              <a href={pageLink?.href ?? chatHref} title={pageLink?.label ?? "Open chat"}>
                {pageLink?.kind === "files" ? <Files aria-hidden="true" /> : <MessageSquare aria-hidden="true" />}
                <span className="@max-[480px]/file-header:sr-only">{pageLink?.label ?? "Open chat"}</span>
              </a>
            </Button>
          ) : modal ? (
            <ChatModalClose />
          ) : dialog ? (
            <DialogClose asChild>
              <Button type="button" variant="ghost" size="icon" className={cn("-mr-2 text-muted-foreground", iconButton)} aria-label="Close file preview">
                <X />
              </Button>
            </DialogClose>
          ) : (
            <Button ref={closeButtonRef} type="button" variant="ghost" size="icon" className={cn("text-muted-foreground", iconButton)} aria-label="Close file preview" onClick={onClose}>
              <X />
            </Button>
          )}
        </div>
      </div>
    </div>
  );

  const bodyClass = cn("min-h-0 min-w-0 flex-1", tall ? "overflow-hidden" : "overflow-auto", dialog && !tall && "sm:flex-initial");
  const content = (
    <>
      {header}
      {subtitle && chrome === "page" ? <div className="shrink-0 border-b px-4 py-1.5 text-xs text-muted-foreground [overflow-wrap:anywhere]">{subtitle}</div> : null}
      {dialog ? (
        <DialogDescription className="sr-only">
          {selection.local
            ? "Preview of a file on this device."
            : receivedPicture
              ? RECEIVED_PICTURE
              : recorded
                ? "Preview of one of this conversation's files."
                : recordedCopy
                  ? RECORDED_VERSION[recordedCopyAs]
                  : "Preview of a worker file."}{" "}
          Open File information for its path and availability.
        </DialogDescription>
      ) : null}
      {fallback ? (
        <p role="status" className="shrink-0 border-b px-4 py-1.5 text-xs text-muted-foreground [overflow-wrap:anywhere]">
          {fallback}
        </p>
      ) : null}
      {artifactCopy ? (
        <p role="status" className="shrink-0 border-b px-4 py-1.5 text-xs text-muted-foreground [overflow-wrap:anywhere]">
          There's no file at the linked path, so this is the one in this conversation's artifacts folder.
        </p>
      ) : null}
      {receivedPicture ? (
        <p role="status" className="flex shrink-0 items-start gap-1.5 border-b px-4 py-1.5 text-xs text-muted-foreground [overflow-wrap:anywhere]">
          <History aria-hidden="true" className="mt-px size-3.5 shrink-0" />
          <span className="min-w-0">
            <span className="font-medium text-foreground">{RECEIVED_PICTURE}</span> {RECEIVED_PICTURE_WHY}
          </span>
        </p>
      ) : recordedCopy ? (
        <p role="status" className="flex shrink-0 items-start gap-1.5 border-b px-4 py-1.5 text-xs text-muted-foreground [overflow-wrap:anywhere]">
          <History aria-hidden="true" className="mt-px size-3.5 shrink-0" />
          <span className="min-w-0">
            <span className="font-medium text-foreground">{RECORDED_VERSION[recordedCopyAs]}</span> It can't be read live now, so later changes to it don't
            show here.
          </span>
        </p>
      ) : null}
      {truncated ? (
        <p role="status" className="shrink-0 border-b px-4 py-1.5 text-xs text-muted-foreground [overflow-wrap:anywhere]">
          {truncated}
        </p>
      ) : null}
      {/* A recorded file's kept copy is the file itself, whatever a later read says, unless the reader may no longer
          open it, which takes the copy away (use-worker-file.ts). */}
      {staleFailure && copy && !recorded ? (
        <div role="status" className="flex shrink-0 items-center gap-2 border-b bg-amber-500/10 px-4 py-1.5 text-xs text-amber-800 dark:text-amber-300">
          <span className="min-w-0 flex-1 [overflow-wrap:anywhere]">
            Showing the copy read at {readTime(copy)}. Reading the file again failed: {staleFailure.message}
          </span>
          <Button variant="ghost" size="xs" className="shrink-0" onClick={onReload} disabled={reading}>
            Retry
          </Button>
        </div>
      ) : null}
      {error && (recorded || recordedFailure) ? (
        <RecordedFileUnavailable message={error} code={shown.failureCode} onRetry={readable && retryable ? onReload : null} reading={reading} className={bodyClass} />
      ) : error ? (
        <div className={bodyClass}>
          <div className="space-y-3 p-4">
            <p role="alert" className="text-sm text-destructive [overflow-wrap:anywhere]">
              {error}
            </p>
            {readable && retryable ? (
              <Button variant="outline" size="sm" onClick={onReload} disabled={reading}>
                <RefreshCw className={cn(reading && "animate-spin motion-reduce:animate-none")} />
                Retry
              </Button>
            ) : null}
          </div>
        </div>
      ) : copy && preview ? (
        // A file of its own keeps its place in the history; Reload updates it in place.
        <WorkerFileBody
          key={entry.id}
          entry={entry}
          shown={{ ...shown, copy, preview }}
          onFollow={onFollow}
          onLocate={onLocate}
          onRetry={onReload}
          viewMode={viewMode}
          imageZoomed={imageZoomed}
          onToggleImageZoom={copy.size > 0 ? toggleImageZoom : undefined}
          className={bodyClass}
        />
      ) : (
        <div className={bodyClass}>
          <p role="status" className="p-4 text-sm text-muted-foreground">
            {selection.local ? "Reading the file…" : recorded ? "Loading the file…" : "Loading worker file…"}
          </p>
        </div>
      )}
    </>
  );

  if (dialog)
    return (
      <DialogContent
        showCloseButton={false}
        className={cn(
          "top-0 left-0 flex h-[100dvh] max-h-none w-[100dvw] max-w-none translate-x-0 translate-y-0 flex-col gap-0 overflow-hidden rounded-none border-0 p-0 shadow-none",
          "max-sm:pt-[env(safe-area-inset-top)] max-sm:pr-[env(safe-area-inset-right)] max-sm:pb-[env(safe-area-inset-bottom)] max-sm:pl-[env(safe-area-inset-left)]",
          "sm:top-1/2 sm:left-1/2 sm:h-auto sm:max-h-[90svh] sm:w-full sm:max-w-4xl sm:-translate-x-1/2 sm:-translate-y-1/2 sm:rounded-lg sm:border sm:shadow-lg",
          tall && "sm:h-[90svh]",
          isImage && "sm:h-[min(88dvh,56rem)] sm:max-w-[min(92vw,80rem)]",
        )}
      >
        {content}
      </DialogContent>
    );
  return <div className="flex h-full min-h-0 min-w-0 flex-1 flex-col">{content}</div>;
}
