/**
 * The Files view: one view of a conversation's files, for its owner (the
 * chat's menu) and its teammates (a shared session's menu), in place of Viewed
 * images.
 *
 * - **Files**: the files the agent worked with, each once by its path, newest
 *   first, a page at a time: what its messages link, its attachments, what its
 *   browser's downloads and page exports saved and the files of its artifacts
 *   folder its browser uploads sent. The records behind them (one per message
 *   that named a file, each with its bytes then) stay the server's and otti's;
 *   the list shows a file's name and folder. A file opens in a file viewer at
 *   its latest version: its owner's as it is now, read live as the chat's link
 *   reads it; a teammate's at the newest version shared with their team,
 *   through the team, by its path.
 * - **Viewed images**: the images its model saw, from the copies the server
 *   stored for the model, as the gallery showed them.
 *
 * Sharing, for its owner: a conversation a team reads, or members it is shared
 * with, shares its own files with them, with nothing to choose per file, so
 * its list shows no sharing but on a file they can't open (outside the
 * conversation's own files), marked Not shared. In a conversation no team
 * reads, each file has Share: it shares that one file with a team on its own,
 * without the conversation (file-share.tsx). A teammate's list holds only what
 * they may open. Nothing here names a worker to a teammate.
 *
 * It shows in two places. The menus' Files… opens it in a dialog, a tab for
 * each list, whose files open in a viewer of its own (the menu may be outside
 * the chat). On a large desktop the chat sidebar's Files tab keeps it open:
 * the files over the viewed images in one column, each list only once it
 * holds something, each file opening in the chat's own viewer, the sidebar's
 * File tab. The lists, their rows and the image browsing are the same in both
 * (`layout`).
 */
import { useContext, useEffect, useId, useMemo, useRef, useState, type KeyboardEvent, type ReactNode } from "react";
import { useInfiniteQuery } from "@tanstack/react-query";
import { apiErrorMessage } from "@/api/api-error";
import {
  ArrowLeft,
  ChevronLeft,
  ChevronRight,
  Download,
  ExternalLink,
  EyeOff,
  FileOutput,
  Files,
  ImageIcon,
  ImageOff,
  Images,
  Link2,
  Loader2,
  Paperclip,
  RefreshCw,
  Share2,
  Upload,
  type LucideIcon,
} from "lucide-react";
import { client, request } from "@/api/client";
import { useBackCloses } from "@/app/navigation/use-app-history";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { WorkerFileLinkContext } from "@/components/ui/worker-file-link-context";
import { cn } from "@/lib/utils";
import { OWNER_FILE_SOURCE, type ChatFileSource } from "@/lib/worker-file-cache";
import { useAccount } from "@/app/account-scope";
import { useTargetShares, type ShareTarget } from "@/app/teams/share-dialog";
import {
  canonicalConversationPath,
  type ConversationFile,
  type ConversationFileKind,
  type ConversationFilesPage,
  type SharedFileRef,
} from "../../../shared/conversation-files";
import type { SessionImage, SessionImageDelivery, SessionImagesPage } from "../../../shared/session-images";
import { teamSessionPath } from "../../../shared/teams";
import type { WorkerFileOrigin } from "../../../shared/worker-file-reference";
import { teamSessionsBasePath } from "./chat-session-registry";
import { PUBLIC_SESSIONS_BASE_PATH, publicSessionPath } from "../../../shared/public-sessions";
import { FileShareButton, useFileSharedWith } from "./file-share";
import { savedFileIcon } from "./saved-file-preview";
import { savedFileName } from "./transfer-display";
import { ImageZoomToggle } from "./image-viewer-stage";
import { RECORDED_AS_OF_KIND } from "./worker-file-view";
import { useArtifactPreview, useRecordedFilePreview, WorkerFileViewer } from "./worker-file-viewer";

/**
 * Who reads the Files view: the conversation's owner, from their chat's menu
 * (`chatHref`, where its files' own pages are; `share`, what Share… shares,
 * null for a conversation no team can read), or a teammate through `team`
 * (`ownerName`: the owner's name as they read it, null for the owner reading
 * their own session through the team).
 */
export type FilesReader =
  | { kind: "owner"; chatHref: string; share: ShareTarget | null }
  | { kind: "team"; team: string; ownerName: string | null }
  // Anyone reading a published conversation: its files as recorded, through its public routes.
  | { kind: "public"; ownerName: string | null };

type Tab = "files" | "images";
/** Where the view shows: today's dialog, or kept open in the chat sidebar's Files tab. */
type Layout = "dialog" | "panel";

/**
 * A file viewer of the Files view's own, where it is shown outside the chat's: a menu may live outside the chat (a row
 * of the sidebar, the header). Its files open there as the chat opens them, through the team for a teammate, on the
 * owner's own content route for the owner.
 */
export function ConversationFilesViewer({ sessionId, reader, children }: { sessionId: string; reader: FilesReader; children: ReactNode }) {
  const team = reader.kind === "team" ? reader.team : null;
  const publicRead = reader.kind === "public";
  const ownerName = reader.kind !== "owner" ? reader.ownerName : null;
  const source = useMemo<ChatFileSource>(
    () => (publicRead ? { kind: "public", ownerName } : team === null ? OWNER_FILE_SOURCE : { kind: "team", team, ownerName }),
    [publicRead, team, ownerName],
  );
  const chatHref = reader.kind === "team" ? teamSessionPath(reader.team, sessionId) : reader.kind === "public" ? publicSessionPath(sessionId) : reader.chatHref;
  return (
    <WorkerFileViewer sessionId={sessionId} chatHref={chatHref} source={source}>
      {children}
    </WorkerFileViewer>
  );
}

/** Mounted only from a single chat's menu, the owner's or a team reader's. It reads records and metadata, not the
 * transcript or a worker directory, so it includes unloaded history as well. */
export function ConversationFilesDialog({ sessionId, displayName, reader, onClose, returnFocus }: {
  sessionId: string;
  displayName: string;
  reader: FilesReader;
  onClose: () => void;
  returnFocus: () => void;
}) {
  // The files open in a viewer of their own: the menu may live outside the chat's (a row of the sidebar, the header).
  return (
    <ConversationFilesViewer sessionId={sessionId} reader={reader}>
      <FilesDialog sessionId={sessionId} displayName={displayName} reader={reader} onClose={onClose} returnFocus={returnFocus} />
    </ConversationFilesViewer>
  );
}

/** Where the images the model saw are read: the owner's routes, or the team's. */
const imagesBasePath = (reader: FilesReader) => (reader.kind === "team" ? teamSessionsBasePath(reader.team) : reader.kind === "public" ? PUBLIC_SESSIONS_BASE_PATH : "/api/sessions");

function FilesDialog({ sessionId, displayName, reader, onClose, returnFocus }: { sessionId: string; displayName: string; reader: FilesReader; onClose: () => void; returnFocus: () => void }) {
  const [tab, setTab] = useState<Tab>("files");
  const images = useViewedImages(sessionId, imagesBasePath(reader), tab === "images");
  const browser = useImageBrowser(images, tab === "images");
  const enlarged = browser.index;

  return (
    <Dialog open onOpenChange={(open) => { if (!open) onClose(); }}>
      <DialogContent
        className={cn(
          "flex max-w-[calc(100%-1rem)] flex-col gap-0 overflow-hidden p-0",
          // An enlarged image gets the image viewers' room: most of the screen.
          enlarged >= 0 ? "h-[min(88dvh,56rem)] sm:max-w-[min(92vw,80rem)]" : "h-[min(48rem,90dvh)] sm:max-w-4xl",
        )}
        onCloseAutoFocus={(event) => { event.preventDefault(); returnFocus(); }}
        onEscapeKeyDown={(event) => { if (enlarged >= 0) { event.preventDefault(); browser.back(); } }}
        // The tabs' own arrow keys (they move between the tabs) don't also move the enlarged image.
        onKeyDown={browser.onArrowKeys}
      >
        <DialogHeader className="shrink-0 px-5 pb-2 pt-4 pr-12 text-left">
          <DialogTitle className="flex items-center gap-2 text-base"><Files className="size-4 text-muted-foreground" aria-hidden />Files</DialogTitle>
          <DialogDescription className="truncate" title={displayName}>{displayName}</DialogDescription>
        </DialogHeader>
        <Tabs value={tab} onValueChange={(value) => setTab(value as Tab)} className="min-h-0 flex-1 gap-0">
          <div className="shrink-0 border-b px-3">
            <TabsList variant="line" aria-label="What to show">
              <TabsTrigger value="files"><Files aria-hidden />Files</TabsTrigger>
              <TabsTrigger value="images"><Images aria-hidden />Viewed images</TabsTrigger>
            </TabsList>
          </div>
          <TabsContent value="files" className="flex min-h-0 flex-col">
            <DialogFilesList sessionId={sessionId} reader={reader} />
          </TabsContent>
          <TabsContent value="images" className="flex min-h-0 flex-col">
            <ViewedImages images={images} browser={browser} readOnly={reader.kind !== "owner"} layout="dialog" />
          </TabsContent>
        </Tabs>
      </DialogContent>
    </Dialog>
  );
}

/** The dialog's Files tab: it reads the files each time it shows. */
function DialogFilesList({ sessionId, reader }: { sessionId: string; reader: FilesReader }) {
  const files = useConversationFiles(sessionId, reader);
  return <FilesList files={files} reader={reader} layout="dialog" />;
}

/**
 * The Files view kept open in the chat sidebar's Files tab: the files and the viewed images,
 * both read as the tab opens, and what its head shows of them (`count`, `refresh`). `ConversationFilesPanelBody`
 * shows them.
 */
export function useConversationFilesPanel(sessionId: string, reader: FilesReader) {
  const files = useConversationFiles(sessionId, reader);
  const images = useViewedImages(sessionId, imagesBasePath(reader), true);
  const browser = useImageBrowser(images, true);
  const loaded = files.files.length;
  const more = files.query.hasNextPage;
  return {
    files,
    images,
    browser,
    /** How many files are loaded, as the dialog counts them; null until the first page has come. */
    count: files.query.isPending ? null : { text: `${loaded}${more ? "+" : ""}`, label: `${loaded} file${loaded === 1 ? "" : "s"}${more ? " loaded" : ""}` },
    /** Both lists read again: the head's Refresh. */
    refresh: () => {
      void files.query.refetch();
      images.refresh();
    },
    refreshing: (files.query.isFetching && !files.query.isFetchingNextPage) || (images.query.isFetching && !images.query.isFetchingNextPage),
  };
}
export type ConversationFilesPanel = ReturnType<typeof useConversationFilesPanel>;

/**
 * The panel's body: the files over the images the model saw, in one column that the tab scrolls. A list with nothing
 * in it is left out, with no empty state (the head still counts the files): with
 * no files the images come first, and with neither the tab is empty. An image opened from them takes all of it, as in
 * the dialog, with All images (and Escape) back and the arrow keys to its neighbours. A file opens in the file viewer
 * the view is rendered in: inside the chat, the chat's own, which shows it in the sidebar's File tab; elsewhere one of
 * its own (`ConversationFilesViewer`).
 */
export function ConversationFilesPanelBody({ panel, reader }: { panel: ConversationFilesPanel; reader: FilesReader }) {
  const { browser } = panel;
  const readOnly = reader.kind !== "owner";
  if (browser.current)
    return (
      <div
        className="flex min-h-0 flex-1 flex-col"
        onKeyDown={(event) => {
          if (event.key === "Escape" && !event.defaultPrevented) {
            event.preventDefault();
            event.stopPropagation();
            browser.back();
            return;
          }
          browser.onArrowKeys(event);
        }}
      >
        <ViewedImages images={panel.images} browser={browser} readOnly={readOnly} layout="panel" />
      </div>
    );
  const noFiles = loadedEmpty(panel.files.query, panel.files.files.length);
  const noImages = loadedEmpty(panel.images.query, panel.images.entries.length);
  return (
    <div className="@container/files flex flex-col pb-2">
      {noFiles ? null : <FilesList files={panel.files} reader={reader} layout="panel" />}
      {noImages ? null : <ViewedImages images={panel.images} browser={browser} readOnly={readOnly} layout="panel" first={noFiles} />}
    </div>
  );
}

/** A list read to its end with nothing in it: not while its first page loads, after an error or with pages to come. */
function loadedEmpty(query: { isPending: boolean; isError: boolean; hasNextPage: boolean }, count: number): boolean {
  return !query.isPending && !query.isError && !query.hasNextPage && count === 0;
}

// ---------------------------------------------------------------------------
// Files

/** The icon of how a file came into the conversation, beside its kind's label (the team's Files tab's). */
export const CONVERSATION_FILE_KIND_ICONS: Readonly<Record<ConversationFileKind, LucideIcon>> = { link: Link2, image: ImageIcon, attachment: Paperclip, download: Download, export: FileOutput, upload: Upload, share: Share2 };
/** How each kind came in, as the file's information and its reasons say it. */
const RECORDED_AS = RECORDED_AS_OF_KIND;

/**
 * One file of the list: every record of its path (`$OTTI_SESSION_ID` and the
 * conversation's ID name one folder), newest first, one per message that
 * linked, attached, saved or uploaded it. The list shows the file once, by
 * its newest record; teammates open it while any record of it is shared.
 */
type FileEntry = { key: string; records: ConversationFile[] };

/** The list's files, each once, in the order of their newest records (the pages come newest first). */
function fileEntries(files: readonly ConversationFile[], sessionId: string): FileEntry[] {
  const entries = new Map<string, FileEntry>();
  for (const file of files) {
    const key = canonicalConversationPath(file.path, sessionId);
    const entry = entries.get(key);
    if (entry) entry.records.push(file);
    else entries.set(key, { key, records: [file] });
  }
  return [...entries.values()];
}

/** A download's or an export's copy reads as the file's own name, as in the transcript (`<16 hex digits>-<name>`). */
const shownName = (file: ConversationFile) => (file.kind === "download" || file.kind === "export" ? savedFileName(file.name) : file.name);

/** Where a file is, under its name: its folder, without `$OTTI_ROOT/`, the conversation's own artifacts and memory folders by their names. */
function shownFolder(path: string, sessionId: string): string {
  const folder = canonicalConversationPath(path, sessionId).replace(/\/+$/, "").split("/").slice(0, -1).join("/");
  const relative = folder.replace(/^\$OTTI_ROOT(?:\/|$)/, "");
  for (const own of ["artifacts", "memory"])
    if (relative === `${own}/${sessionId}` || relative.startsWith(`${own}/${sessionId}/`)) return own + relative.slice(own.length + 1 + sessionId.length);
  return relative;
}

/** Why those who read the conversation can't open a file, as its Not shared mark says on hover. */
function notSharedReason(file: ConversationFile): string {
  const when = RECORDED_AS[file.kind];
  if (file.state === "missing") return `It was missing when it was ${when}. Share it to give a team the file as it is now.`;
  if (file.state === "unreadable") return `It couldn't be read when it was ${when}. Share it to give a team the file as it is now.`;
  if (file.scope === null) return "It's outside this chat's own files (such as /tmp or your home folder). Share it to give a team a copy of it as it is now.";
  return "Those who read this chat don't open it. Share it to give a team the file as it is now.";
}

/**
 * What a row's Share shares (file-share.tsx): the file as the row opens it,
 * a message's link by its path and node, an attachment or a saved file no
 * message node names as a file of the artifacts folder. Null for a folder.
 */
function rowShareRef(file: ConversationFile): SharedFileRef | null {
  if (file.state === "folder") return null;
  if (file.kind !== "attachment" && file.nodeId) return { kind: "link", path: file.path, nodeId: file.nodeId };
  const filename = file.path.startsWith("$OTTI_ROOT/artifacts/") ? file.path.split("/").at(-1) : undefined;
  return filename ? { kind: "artifact", filename, workerId: null } : null;
}

const filesQueryKey = (reader: FilesReader, sessionId: string) => ["conversationFiles", reader.kind === "team" ? reader.team : reader.kind === "public" ? "~public" : null, sessionId] as const;

async function listFiles(reader: FilesReader, sessionId: string, cursor: string | null, signal: AbortSignal): Promise<ConversationFilesPage> {
  const query = cursor ? { cursor } : {};
  if (reader.kind === "team") return (await client.listTeamSessionFiles({ params: { team: reader.team, sessionId }, query, abortSignal: signal })).payload;
  if (reader.kind === "public") return (await client.listPublicSessionFiles({ params: { sessionId }, query, abortSignal: signal })).payload;
  return (await client.listSessionFiles({ params: { sessionId }, query, abortSignal: signal })).payload;
}

/** The conversation's files, each once by its path, newest first, a page at a time, read again each time a list of
 * them shows; for its owner, who reads the conversation, which decides what each row offers. */
function useConversationFiles(sessionId: string, reader: FilesReader) {
  const owner = reader.kind === "owner";
  const queryKey = filesQueryKey(reader, sessionId);
  const query = useInfiniteQuery({
    queryKey,
    initialPageParam: null as string | null,
    queryFn: ({ pageParam, signal }) => listFiles(reader, sessionId, pageParam, signal),
    getNextPageParam: (page) => page.nextCursor ?? undefined,
    staleTime: 0,
    refetchOnMount: "always",
    refetchOnWindowFocus: false,
  });
  // Who reads the conversation: teams, through a share of it, of a session above it, of its branch or its project, or
  // the members it (or a session above it) is shared with. Its files are shared with them, with nothing to choose. Where
  // no team reads it, each file has Share, which shares it with one on its own. Nothing while it isn't known, nor in a
  // team's own chat, whose files everyone in the team opens.
  const { team } = useAccount();
  const sharesQuery = useTargetShares(owner && !team ? reader.share : null);
  const shares = sharesQuery.data?.status === 200 ? sharesQuery.data.payload : null;
  const teams = shares ? shares.shares.length > 0 : false;
  const members = shares ? shares.members.length > 0 : false;
  const known = owner && !team && (reader.share === null || shares !== null);
  const sharing = useMemo((): RowSharing | null => (known ? { teams, members } : null), [known, teams, members]);
  const files = useMemo(() => fileEntries(query.data?.pages.flatMap((page) => page.files) ?? [], sessionId), [query.data, sessionId]);
  return { query, files, sharing, sessionId };
}
type ConversationFilesState = ReturnType<typeof useConversationFiles>;

/**
 * The files. In the dialog: their count and Refresh over them, the list scrolling above the note on what teammates
 * open. In the panel: rows that the tab's body scrolls, their count and Refresh in the tab's head, and the note under
 * them.
 */
function FilesList({ files: state, reader, layout }: { files: ConversationFilesState; reader: FilesReader; layout: Layout }) {
  const { query, files, sharing, sessionId } = state;
  const owner = reader.kind === "owner";
  const panel = layout === "panel";
  // The dialog's tab is as tall as the dialog; the panel's lists are as tall as what they hold.
  const centered = panel ? "py-10" : "h-full";
  const list = (
    <>
      {query.isPending ? (
        <div className={cn("flex items-center justify-center gap-2 text-sm text-muted-foreground", centered)} role="status"><Loader2 className="size-4 animate-spin" />Loading files…</div>
      ) : loadedEmpty(query, files.length) ? (
        <div className={cn("flex flex-col items-center justify-center gap-3 px-6 text-center", centered)}>
          <Files className="size-8 text-muted-foreground/60" aria-hidden />
          <p className="text-sm font-medium">No files yet</p>
          <p className="max-w-sm text-sm text-muted-foreground">
            Files linked or attached in messages, and those the agent downloads, exports or uploads in the browser, appear here{owner ? "" : " when they're shared"}.
          </p>
        </div>
      ) : (
        <ul className={panel ? "divide-y divide-border/60" : "divide-y overflow-hidden rounded-lg border"} aria-label="Files">
          {files.map((file) => (
            <FileRow key={file.key} file={file} sessionId={sessionId} reader={reader} sharing={sharing} layout={layout} />
          ))}
        </ul>
      )}
      {query.isError ? (
        <div className="my-4 flex flex-col items-center gap-2 text-center" role="alert">
          <p className="text-sm text-destructive">{apiErrorMessage(query.error, `Could not load ${files.length ? "more " : ""}files. Please try again.`)}</p>
          <Button variant="outline" size="sm" disabled={query.isFetching} onClick={() => void (query.isFetchNextPageError ? query.fetchNextPage() : query.refetch())}>Retry</Button>
        </div>
      ) : null}
      {query.hasNextPage && !query.isError ? (
        <div className="mt-4 flex justify-center">
          <Button variant="outline" size={panel ? "sm" : "default"} disabled={query.isFetching} onClick={() => void query.fetchNextPage()}>{query.isFetchingNextPage ? <Loader2 className="animate-spin" /> : null}Load more files</Button>
        </div>
      ) : null}
    </>
  );
  const notePlace = panel ? "px-2.5 pt-3 pb-1 text-[11px] leading-4" : "shrink-0 border-t px-5 py-3 text-xs";
  const note = (
    <p className={cn(notePlace, "text-muted-foreground")}>
      {reader.kind === "public"
        ? "Each file as the chat recorded it, at its newest version."
        : reader.kind === "team"
        ? "Each file at the newest version shared with you."
        : sharing?.teams || sharing?.members
          ? `Each opens here as it is now. Those who read this chat open its files too, all but those marked Not shared.${sharing.teams ? "" : " Share gives a team one file without the chat."}`
          : `The files the agent worked with in this chat. Each opens as it is now${sharing ? ", and Share gives a team one file without the chat" : ""}.`}
    </p>
  );
  if (panel)
    return (
      <section aria-label="Files" className="px-1.5 pt-1">
        {list}
        {note}
      </section>
    );
  return (
    <>
      <div className="flex shrink-0 items-center justify-between gap-2 px-5 py-2">
        <p className="text-xs text-muted-foreground" aria-live="polite">
          {query.isPending ? "\u00a0" : `${files.length} file${files.length === 1 ? "" : "s"}${query.hasNextPage ? " loaded" : ""}`}
        </p>
        <Button variant="ghost" size="sm" disabled={query.isFetching} onClick={() => void query.refetch()}>
          <RefreshCw className={query.isFetching && !query.isFetchingNextPage ? "animate-spin motion-reduce:animate-none" : ""} />Refresh
        </Button>
      </div>
      <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-4 pb-4">{list}</div>
      {note}
    </>
  );
}

/**
 * Who reads the conversation, for its owner's rows: `teams`, `members` of one it is shared with, or nobody. A file its
 * readers can't open is marked Not shared; Share is on that one while a team reads the conversation, and on every file
 * where none does. Null for a teammate's list, and while it isn't known.
 */
type RowSharing = { teams: boolean; members: boolean };

/**
 * One file of the list: its name and folder, which open it at its latest version, and for its owner, its Share where it
 * has one. Where the sidebar's panel has no room for both (it measures its own width, `@container/files`), the sharing
 * goes under the name.
 */
function FileRow({ file: entry, sessionId, reader, sharing, layout }: { file: FileEntry; sessionId: string; reader: FilesReader; sharing: RowSharing | null; layout: Layout }) {
  const file = entry.records[0]!;
  const open = useRowOpener(file, reader);
  const panel = layout === "panel";
  const name = shownName(file);
  const folder = shownFolder(file.path, sessionId);
  const Icon = file.state === "folder" ? Files : savedFileIcon(name);
  // In a conversation someone reads, a file none of whose records they may open says Not shared until a team opens it on
  // its own (Share's own answer, read once for both); where a team reads it, only such a file has Share.
  const notShared = !!sharing && (sharing.teams || sharing.members) && file.state !== "folder" && !entry.records.some((record) => record.shared);
  const shareRef = notShared || (sharing && !sharing.teams) ? rowShareRef(file) : null;
  const sharedOnItsOwn = useFileSharedWith(sessionId, notShared ? shareRef : null).length > 0;
  const face = (
    <>
      <span className="flex size-8 shrink-0 items-center justify-center rounded-md border bg-muted/40 text-muted-foreground" aria-hidden="true">
        <Icon className="size-4" />
      </span>
      <span className="min-w-0 flex-1" title={file.path}>
        <span className="block truncate font-mono text-[12.5px] leading-5 text-foreground">{name}</span>
        {folder ? <span className="block truncate font-mono text-[11px] leading-4 text-muted-foreground">{folder}</span> : null}
      </span>
    </>
  );
  return (
    <li className={panel ? "px-1.5 py-2" : "bg-background px-3 py-2"}>
      <div className={panel ? "flex flex-wrap items-center gap-x-3 gap-y-1.5 @min-[30rem]/files:flex-nowrap" : "flex items-center gap-3"}>
        {open ? (
          <button
            type="button"
            onClick={open}
            className="-mx-1 flex min-w-0 flex-1 cursor-pointer items-center gap-3 rounded-md px-1 py-0.5 text-left transition-colors hover:bg-muted/60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            {face}
          </button>
        ) : (
          <div className="flex min-w-0 flex-1 items-center gap-3 py-0.5 opacity-80">{face}</div>
        )}
        {notShared || shareRef ? (
          <div className={cn("flex shrink-0 items-center gap-2", panel && "@max-[30rem]/files:w-full @max-[30rem]/files:justify-end @max-[30rem]/files:pl-11")}>
            {notShared && !sharedOnItsOwn ? (
              <span className="inline-flex items-center gap-1 text-xs text-muted-foreground" title={notSharedReason(file)}>
                <EyeOff className="size-3.5" aria-hidden="true" />Not shared
              </span>
            ) : null}
            <FileShareButton sessionId={sessionId} fileRef={shareRef} labelled />
          </div>
        ) : null}
      </div>
    </li>
  );
}

/**
 * How a row opens its file at its latest version, or null. Its owner's as it
 * is now, as the chat's link opens it: read live on the worker the message
 * that names it ran on; an attachment, or a saved file no message node names,
 * as a file of the conversation's artifacts folder, as its chip reads it. A
 * teammate's at the newest version shared with their team, through the team,
 * by its path, as the file's page in the team opens it. A folder opens
 * nothing.
 */
function useRowOpener(file: ConversationFile, reader: FilesReader): (() => void) | null {
  const openRecorded = useRecordedFilePreview();
  const openLink = useContext(WorkerFileLinkContext);
  const openArtifact = useArtifactPreview();
  if (file.state === "folder") return null;
  if (reader.kind !== "owner") return openRecorded ? () => openRecorded({ path: file.path }, file.path, RECORDED_AS[file.kind]) : null;
  // The step its record names, whose worker reads it, as in the chat; in a document it opens, links are read there too.
  if (file.kind !== "attachment" && file.nodeId && openLink) {
    const origin: WorkerFileOrigin = { nodeId: file.nodeId, worker: { label: "", resourceId: "" } };
    return () => openLink({ path: file.path }, origin);
  }
  const filename = file.path.startsWith("$OTTI_ROOT/artifacts/") ? file.path.split("/").at(-1) : undefined;
  return openArtifact && filename ? () => openArtifact(filename) : null;
}

// ---------------------------------------------------------------------------
// Viewed images: the images the model saw, as the gallery showed them

const sourceLabels: Record<SessionImage["source"], string> = {
  read: "File read",
  screenshot: "Screenshot",
  mcp: "MCP image",
  attachment: "Attachment",
};

function filename(image: SessionImage) {
  return image.file.split("/").pop() || image.file;
}

/**
 * One tile: an image and every view of the same bytes. The agent re-reading a
 * file, or screenshotting an unchanged page, adds a view to the tile of its
 * newest view rather than another tile. Views are counted among the pages
 * loaded so far.
 */
type GalleryEntry = {
  key: string;
  /** The newest view: its file, time, URL and sizes stand for the entry. */
  image: SessionImage;
  views: number;
  delivery?: SessionImageDelivery;
};

const seen = (delivery?: SessionImageDelivery) => delivery?.status === "attached" || delivery?.status === "identical";

function galleryEntries(images: readonly SessionImage[]): GalleryEntry[] {
  const entries: GalleryEntry[] = [];
  const bySha = new Map<string, GalleryEntry>();
  for (const image of images) {
    const entry = bySha.get(image.sha256);
    if (!entry) {
      const created: GalleryEntry = { key: image.sha256, image, views: 1, ...(image.delivery ? { delivery: image.delivery } : {}) };
      bySha.set(image.sha256, created);
      entries.push(created);
      continue;
    }
    entry.views++;
    // Seen by the model when any view reached it; otherwise the newest decision says why not.
    if (image.delivery && !seen(entry.delivery) && (seen(image.delivery) || !entry.delivery)) entry.delivery = image.delivery;
  }
  return entries;
}

/** Why the model never saw an image, or null. */
function notSeen(delivery?: SessionImageDelivery): { summary: string; reason?: string } | null {
  if (delivery?.status === "overBudget") return { summary: "Not seen by the model: it did not fit this chat's image budget." };
  if (delivery?.status === "unavailable") return { summary: "Not seen by the model: it could not be loaded.", ...(delivery.reason ? { reason: delivery.reason } : {}) };
  return null;
}

/** The stored copy is smaller than the original: the model received a downscaled image. */
function downscaled(image: SessionImage): boolean {
  return !!(image.stored && image.delivered && image.width && image.height &&
    (image.width > image.delivered.width || image.height > image.delivered.height));
}

/** The images of the conversation's recorded history, through `basePath` (the owner's routes or the team's), read
 * once the tab first shows. */
function useViewedImages(sessionId: string, basePath: string, shown: boolean) {
  // Bumped by Refresh: previews that failed load again.
  const [retry, setRetry] = useState(0);
  const [wanted, setWanted] = useState(shown);
  if (shown && !wanted) setWanted(true);
  const query = useInfiniteQuery({
    queryKey: ["sessionImages", basePath, sessionId],
    initialPageParam: null as string | null,
    queryFn: ({ pageParam, signal }) => {
      const params = new URLSearchParams();
      if (pageParam) params.set("cursor", pageParam);
      return request<SessionImagesPage>(`${basePath}/${encodeURIComponent(sessionId)}/images?${params}`, { signal });
    },
    getNextPageParam: (page) => page.nextCursor ?? undefined,
    enabled: wanted,
    staleTime: 0,
    refetchOnMount: "always",
    refetchOnWindowFocus: false,
  });
  const entries = useMemo(() => galleryEntries(query.data?.pages.flatMap((page) => page.images) ?? []), [query.data]);
  return { query, entries, retry, refresh: () => { setRetry((value) => value + 1); void query.refetch(); } };
}
type ViewedImagesState = ReturnType<typeof useViewedImages>;

/** Loads an image the user is likely to open next into the browser's HTTP
 * cache, without showing it. Only stored copies: the browser keeps those
 * (the server serves them as immutable), while a worker file would download twice. */
function usePrefetchImage(image: SessionImage | undefined) {
  const url = image?.stored ? image.url : null;
  useEffect(() => {
    if (!url) return;
    const preload = new Image();
    preload.decoding = "async";
    preload.src = url;
  }, [url]);
}

function PreviewMessage({ title, detail, action }: { title: string; detail?: string | null; action?: ReactNode }) {
  return (
    <div className="flex h-full min-h-28 flex-col items-center justify-center gap-2 p-4 text-center text-xs text-muted-foreground">
      <ImageOff className="size-5" aria-hidden />
      <span>{title}</span>
      {detail ? <p className="max-w-sm">{detail}</p> : null}
      {action}
    </div>
  );
}

/**
 * One image, as the browser loads it: a thumbnail lazily, the enlarged image
 * at once. Stored copies come from the browser's HTTP cache after their first
 * view; a worker file (an image the server never stored) downloads each time.
 * `retry` changing loads a failed image again (Refresh).
 */
function StoredImagePreview({ image, enlarged = false, retry, zoom }: { image: SessionImage; enlarged?: boolean; retry: number; zoom?: ImageZoom }) {
  // A team reader and an image the server did not keep: only its owner's worker has it.
  if (!image.url) return <PreviewMessage title="Preview not shared" detail={enlarged ? "This image was not stored with the chat, so only its owner can open it from their worker." : null} />;
  return <LoadedPreview key={image.url} image={image} url={image.url} enlarged={enlarged} retry={retry} zoom={zoom} />;
}

/** The enlarged image's Fit ↔ 100%: its actual size scrolls, a click on it toggles. */
type ImageZoom = { zoomed: boolean; onToggle: () => void };

function LoadedPreview({ image, url, enlarged, retry, zoom }: { image: SessionImage; url: string; enlarged: boolean; retry: number; zoom?: ImageZoom }) {
  const [state, setState] = useState<"loading" | "ready" | "failed">("loading");
  const [attempt, setAttempt] = useState(0);
  const [retried, setRetried] = useState(retry);
  const again = () => {
    setState("loading");
    setAttempt((value) => value + 1);
  };
  if (retried !== retry) {
    setRetried(retry);
    if (state === "failed") again();
  }
  if (state === "failed") {
    return (
      <PreviewMessage
        title="Preview unavailable"
        detail={!enlarged ? null : image.stored ? "The stored image could not be loaded." : "The original worker may be offline, or the image may have been removed."}
        action={enlarged ? <Button variant="outline" size="sm" onClick={again}><RefreshCw />Retry preview</Button> : null}
      />
    );
  }
  return (
    <div className="relative h-full w-full">
      {state === "loading" ? (
        enlarged ? (
          // Shown only after a moment, so a cached image never flashes it.
          <div className="absolute inset-0 flex flex-col items-center justify-center gap-2 text-xs text-muted-foreground animate-in fade-in fill-mode-both delay-150 duration-300">
            <Loader2 className="size-5 animate-spin motion-reduce:animate-none" aria-hidden />
            <span role="status">Loading image…</span>
          </div>
        ) : (
          <div className="absolute inset-0 animate-in fade-in fill-mode-both delay-150 duration-300" aria-hidden>
            <div className="h-full w-full animate-pulse rounded bg-muted/70 motion-reduce:animate-none" />
          </div>
        )
      ) : null}
      {zoom ? (
        // As the image viewers show it: fitted without upscaling, or at its actual size with scrolling both ways.
        <div className={cn("h-full w-full", zoom.zoomed ? "overflow-auto" : "flex items-center justify-center overflow-hidden")}>
          {zoom.zoomed ? (
            <div className="flex min-h-full min-w-full">
              <img
                key={attempt}
                src={url}
                alt={filename(image)}
                decoding="async"
                onClick={zoom.onToggle}
                className={cn("m-auto block max-w-none shrink-0 cursor-zoom-out rounded-md shadow-sm ring-1 ring-border/50", state !== "ready" && "opacity-0")}
                onLoad={() => setState("ready")}
                onError={() => setState("failed")}
              />
            </div>
          ) : (
            <img
              key={attempt}
              src={url}
              alt={filename(image)}
              decoding="async"
              onClick={state === "ready" ? zoom.onToggle : undefined}
              className={cn("block max-h-full max-w-full cursor-zoom-in rounded-md object-contain shadow-sm ring-1 ring-border/50", state !== "ready" && "opacity-0")}
              onLoad={() => setState("ready")}
              onError={() => setState("failed")}
            />
          )}
        </div>
      ) : (
        <img
          key={attempt}
          src={url}
          alt={filename(image)}
          loading={enlarged ? "eager" : "lazy"}
          decoding="async"
          className={cn("h-full w-full object-contain", state !== "ready" && "opacity-0")}
          onLoad={() => setState("ready")}
          onError={() => setState("failed")}
        />
      )}
    </div>
  );
}

/** The enlarged image's facts: file, kind, sizes, time and what the model got. */
function EntryDetails({ entry }: { entry: GalleryEntry }) {
  const { image } = entry;
  const missed = notSeen(entry.delivery);
  const smaller = downscaled(image);
  return (
    <div className="shrink-0 space-y-1 border-t px-5 py-3">
      <p className="max-h-16 overflow-auto break-all font-mono text-xs" title={image.file}>{image.file}</p>
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-muted-foreground">
        <span>{sourceLabels[image.source]}</span>
        {image.width && image.height ? <span className="tabular-nums">{image.width} × {image.height}</span> : null}
        {smaller ? <span className="tabular-nums">Shown as the model received it: {image.delivered!.width} × {image.delivered!.height}</span> : null}
        {smaller && image.originalUrl ? (
          <a href={image.originalUrl} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 text-primary underline-offset-2 hover:underline">
            Open original<ExternalLink className="size-3" aria-hidden />
          </a>
        ) : null}
        <time dateTime={image.createdAt}>{new Date(image.createdAt).toLocaleString()}</time>
        {entry.views > 1 ? <span>Viewed {entry.views} times</span> : null}
      </div>
      {missed ? (
        <div className="text-xs">
          <p className="flex items-center gap-1.5 text-amber-700 dark:text-amber-400"><EyeOff className="size-3.5 shrink-0" aria-hidden />{missed.summary}</p>
          {missed.reason ? <p className="mt-0.5 max-h-12 overflow-auto break-words text-muted-foreground">{missed.reason}</p> : null}
        </div>
      ) : null}
    </div>
  );
}

/**
 * Which viewed image is enlarged (none while the list `shown` isn't), at its actual size or fitted, and the focus
 * between it and its tile: opening one moves the focus to All images, All images back to the tile it was opened from.
 */
function useImageBrowser(images: ViewedImagesState, shown: boolean) {
  const [selected, setSelected] = useState<string | null>(null);
  // The enlarged image at its actual size (100%) or fitted, as the image viewers show it; each image opens fitted.
  const [zoomed, setZoomed] = useState(false);
  const index = shown ? images.entries.findIndex((entry) => entry.key === selected) : -1;
  const thumbnails = useRef(new Map<string, HTMLButtonElement>());
  const backButton = useRef<HTMLButtonElement>(null);
  const move = (key: string) => {
    setSelected(key);
    setZoomed(false);
  };
  const back = () => {
    const key = selected;
    setSelected(null);
    setZoomed(false);
    requestAnimationFrame(() => {
      if (key) thumbnails.current.get(key)?.focus();
    });
  };
  // On a phone the browser's Back is All images too.
  useBackCloses(index >= 0, back);
  return {
    index,
    current: index >= 0 ? images.entries[index]! : null,
    zoomed,
    toggleZoom: () => setZoomed((value) => !value),
    back,
    select: (entry: GalleryEntry) => {
      move(entry.key);
      requestAnimationFrame(() => backButton.current?.focus());
    },
    move,
    /** The arrow keys browse to the enlarged image's neighbours; not with a modifier, nor after a control used them
     * (the dialog's tabs move between the tabs with them). */
    onArrowKeys: (event: KeyboardEvent<HTMLElement>) => {
      if (index < 0 || event.defaultPrevented || event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return;
      const next = event.key === "ArrowLeft" ? index - 1 : event.key === "ArrowRight" ? index + 1 : -1;
      if (next >= 0 && next < images.entries.length) {
        event.preventDefault();
        move(images.entries[next]!.key);
      }
    },
    thumbnails: thumbnails.current,
    backButton,
  };
}
type ImageBrowser = ReturnType<typeof useImageBrowser>;

/**
 * The images the model saw, as the gallery showed them: a grid of tiles, each image enlarged with its neighbours a key
 * away. In the dialog the grid has a tab of its own; in the panel it follows the files under a caption (`first`: there
 * are no files over it to rule it off from), two tiles a row in the narrowest sidebar and three in a wider one.
 */
function ViewedImages({ images, browser, readOnly, layout, first = false }: { images: ViewedImagesState; browser: ImageBrowser; readOnly: boolean; layout: Layout; first?: boolean }) {
  const { query, entries, retry } = images;
  const { current, index, zoomed, thumbnails, backButton } = browser;
  const panel = layout === "panel";
  const headingId = useId();
  // Browsing on from the enlarged image finds its neighbours loaded.
  usePrefetchImage(current ? entries[index + 1]?.image : undefined);
  usePrefetchImage(current ? entries[index - 1]?.image : undefined);
  if (current)
    return (
      <>
        <div className="flex shrink-0 items-center justify-between gap-2 px-3 py-2">
          <Button ref={backButton} variant="ghost" size="sm" onClick={browser.back}><ArrowLeft />All images</Button>
          <div className="flex items-center gap-2">
            {/* Fit ↔ 100% and the image on a tab of its own, as the image viewers offer them. */}
            {current.image.url ? (
              <>
                <ImageZoomToggle zoomed={zoomed} onToggle={browser.toggleZoom} />
                <Button asChild variant="ghost" size="icon-sm" className="text-muted-foreground hover:text-foreground">
                  <a href={current.image.url} target="_blank" rel="noopener noreferrer" aria-label="Open image in new tab" title="Open in new tab">
                    <ExternalLink className="size-3.5" aria-hidden="true" />
                  </a>
                </Button>
              </>
            ) : null}
            <span className={cn("text-xs tabular-nums text-muted-foreground", panel && "whitespace-nowrap")} aria-live="polite">{index + 1} / {entries.length}{query.hasNextPage ? "+" : ""}</span>
            <Button variant="ghost" size="icon-sm" aria-label="Previous image" disabled={index === 0} onClick={() => browser.move(entries[index - 1]!.key)}><ChevronLeft /></Button>
            <Button variant="ghost" size="icon-sm" aria-label="Next image" disabled={index === entries.length - 1} onClick={() => browser.move(entries[index + 1]!.key)}><ChevronRight /></Button>
          </div>
        </div>
        <div className={cn("min-h-0 flex-1 bg-muted/35 dark:bg-zinc-950/60", zoomed ? "p-4" : "p-3 sm:p-5")}>
          <StoredImagePreview key={current.key} image={current.image} enlarged retry={retry} zoom={{ zoomed, onToggle: browser.toggleZoom }} />
        </div>
        <EntryDetails entry={current} />
      </>
    );
  const centered = panel ? "py-8" : "h-full";
  const grid = (
    <>
      {query.isPending ? (
        <div className={cn("flex items-center justify-center gap-2 text-sm text-muted-foreground", centered)} role="status"><Loader2 className="size-4 animate-spin" />Loading images…</div>
      ) : loadedEmpty(query, entries.length) ? (
        <div className={cn("flex flex-col items-center justify-center gap-3 px-6 text-center", centered)}>
          <Images className="size-8 text-muted-foreground/60" aria-hidden />
          <p className="text-sm font-medium">No viewed images yet</p>
          <p className="max-w-sm text-sm text-muted-foreground">Images read by the agent, browser screenshots, and image attachments appear here.</p>
        </div>
      ) : (
        <ul className={panel ? "grid grid-cols-2 gap-2 px-1 @min-[26rem]/files:grid-cols-3" : "grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4"} aria-label="Viewed images">
          {entries.map((entry, position) => {
            const missed = notSeen(entry.delivery);
            return (
              <li key={entry.key} className="min-w-0">
                <button
                  ref={(element) => { if (element) thumbnails.set(entry.key, element); else thumbnails.delete(entry.key); }}
                  type="button"
                  aria-label={`Open image ${position + 1}: ${filename(entry.image)}${entry.views > 1 ? `, viewed ${entry.views} times` : ""}${missed ? ", not seen by the model" : ""}`}
                  onClick={() => browser.select(entry)}
                  className="w-full overflow-hidden rounded-lg border text-left transition-colors hover:border-foreground/40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                >
                  <div className="aspect-[4/3] bg-muted/30 p-2"><StoredImagePreview image={entry.image} retry={retry} /></div>
                  <div className="space-y-1 border-t px-3 py-2.5">
                    <p className="truncate font-mono text-xs" title={entry.image.file}>{filename(entry.image)}</p>
                    <p className="truncate text-[11px] text-muted-foreground">
                      {sourceLabels[entry.image.source]}{entry.views > 1 ? ` · ${entry.views} views` : ""}
                    </p>
                    {missed ? (
                      <p className="flex items-center gap-1 truncate text-[11px] text-amber-700 dark:text-amber-400"><EyeOff className="size-3 shrink-0" aria-hidden />Not seen by the model</p>
                    ) : null}
                  </div>
                </button>
              </li>
            );
          })}
        </ul>
      )}
      {query.isError ? (
        <div className="my-4 flex flex-col items-center gap-2 text-center" role="alert">
          <p className="text-sm text-destructive">Could not load {entries.length ? "more " : ""}images. Please try again.</p>
          <Button variant="outline" size="sm" disabled={query.isFetching} onClick={() => void (query.isFetchNextPageError ? query.fetchNextPage() : query.refetch())}>Retry</Button>
        </div>
      ) : null}
      {query.hasNextPage && !query.isError ? (
        <div className="mt-4 flex justify-center"><Button variant="outline" size={panel ? "sm" : "default"} disabled={query.isFetching} onClick={() => void query.fetchNextPage()}>{query.isFetchingNextPage ? <Loader2 className="animate-spin" /> : null}Load more images</Button></div>
      ) : null}
    </>
  );
  const note = readOnly
    ? "The images the model saw, from this chat’s recorded history. Images stored with the chat show here; others stay on the owner’s worker."
    : "The images the model saw, from this chat’s recorded history. Images stored with the chat show without their worker; older ones need their original files to remain available.";
  if (panel)
    return (
      <section aria-labelledby={headingId} className={cn("px-1.5 pt-3", !first && "mt-3 border-t border-border/60")}>
        <h3 id={headingId} className="px-1.5 pb-2 text-[10.5px] font-semibold tracking-[0.08em] text-muted-foreground uppercase">
          Viewed images
          {!query.isPending ? (
            <span className="tabular-nums">
              {" · "}
              {entries.length}
              {query.hasNextPage ? "+" : ""}
            </span>
          ) : null}
        </h3>
        {grid}
        <p className="px-1.5 pt-3 pb-1 text-[11px] leading-4 text-muted-foreground">{note}</p>
      </section>
    );
  return (
    <>
      <div className="flex shrink-0 items-center justify-between gap-2 px-5 py-2">
        <p className="text-xs text-muted-foreground" aria-live="polite">{query.isPending ? "\u00a0" : `${entries.length} image${entries.length === 1 ? "" : "s"}${query.hasNextPage ? " loaded" : ""}`}</p>
        <Button variant="ghost" size="sm" disabled={query.isFetching} onClick={images.refresh}>
          <RefreshCw className={query.isFetching && !query.isFetchingNextPage ? "animate-spin motion-reduce:animate-none" : ""} />Refresh
        </Button>
      </div>
      <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-4 pb-4">{grid}</div>
      <p className="shrink-0 border-t px-5 py-3 text-xs text-muted-foreground">{note}</p>
    </>
  );
}
