import { createContext, useCallback, useContext, useEffect, useImperativeHandle, useLayoutEffect, useReducer, useRef, type ReactNode, type Ref } from "react";
import { createPortal } from "react-dom";
import { Dialog } from "@/components/ui/dialog";
import { ChatFileSourceContext, WorkerFileHrefContext, WorkerFileLinkContext, WorkerFileSessionContext } from "@/components/ui/worker-file-link-context";
import { newFileViewMemory, type FileViewMemory } from "@/project/components/TextFilePreview";
import type { ConversationFileTarget } from "../../../shared/conversation-files";
import { formatWorkerFileLines, type WorkerFileLines, type WorkerFileLink, type WorkerFileOrigin } from "../../../shared/worker-file-reference";
import { workerFilePageTarget } from "@/lib/worker-file";
import { OWNER_FILE_SOURCE, type ChatFileSource } from "@/lib/worker-file-cache";
import { useOptionalChatSidePanel, type PanelPlace } from "./chat-side-panel";
import {
  artifactSelection,
  downloadUnpreviewable,
  fileName,
  linkSelection,
  localSelection,
  recordedSelection,
  selectionPageHref,
  WorkerFileFrame,
  type ArtifactSource,
  type OpenFile,
  type RecordedAs,
  type WorkerFileEntry,
  type WorkerFileSelection,
} from "./worker-file-view";

/**
 * Preview a file of the conversation's artifacts folder: an attached
 * or uploaded file, by name, from the worker that holds it (else the
 * conversation's worker). Null outside a WorkerFileViewer.
 */
export const ArtifactPreviewContext = createContext<((filename: string, worker?: ArtifactSource["worker"]) => void) | null>(null);
export const useArtifactPreview = () => useContext(ArtifactPreviewContext);
/** The address of an artifact's own page, for chips that open it in a tab of its own. Null outside a WorkerFileViewer. */
const ArtifactHrefContext = createContext<((filename: string, worker?: ArtifactSource["worker"]) => string | null) | null>(null);
export const useArtifactHref = () => useContext(ArtifactHrefContext);
/**
 * Preview a file on this device that a message being written attaches,
 * under the name the message gives it, before it is uploaded: in the
 * chat's file viewer, like the conversation's files. Null outside a
 * WorkerFileViewer, such as New Chat, whose composer shows it itself.
 */
const LocalFilePreviewContext = createContext<((file: File, filename: string) => void) | null>(null);
export const useLocalFilePreview = () => useContext(LocalFilePreviewContext);
/**
 * Show one of the conversation's recorded files, as it was recorded:
 * by its record (the Files view) or by what shows it (a teammate's transfer),
 * under `path`. `origin` is the step whose worker reads the links of a
 * document it is, live, in its owner's chat. Null outside a WorkerFileViewer.
 */
export type OpenRecordedFile = (target: ConversationFileTarget, path: string, recordedAs: RecordedAs, origin?: WorkerFileOrigin | null) => void;
const RecordedFilePreviewContext = createContext<OpenRecordedFile | null>(null);
export const useRecordedFilePreview = () => useContext(RecordedFilePreviewContext);
/**
 * The name of the file the viewer shows, null while it shows none: the large desktop's sidebar names its File tab by
 * it, also for a file whose place the address can't keep (a recorded file, one on this device).
 */
const ShownFileNameContext = createContext<string | null>(null);
export const useShownFileName = () => useContext(ShownFileNameContext);

/** The open file and the files it was reached from through links in previewed documents. */
type Navigation = { entry: WorkerFileEntry | null; history: WorkerFileEntry[] };
type NavigationAction =
  | { type: "open" | "follow"; entry: WorkerFileEntry }
  | { type: "locate"; lines?: WorkerFileLines; anchor?: string }
  | { type: "back" | "reload" | "close" };

const CLOSED: Navigation = { entry: null, history: [] };

function navigate(state: Navigation, action: NavigationAction): Navigation {
  switch (action.type) {
    case "open":
      return { entry: action.entry, history: [] };
    case "follow":
      // The entry left keeps its reader's place: Back returns there.
      return { entry: action.entry, history: state.entry ? [...state.history, state.entry] : [] };
    case "locate": {
      if (!state.entry) return state;
      const { lines: _prevLines, anchor: _prevAnchor, ...rest } = state.entry.selection;
      const selection: WorkerFileSelection = {
        ...rest,
        ...(action.lines ? { lines: action.lines } : {}),
        ...(action.anchor ? { anchor: action.anchor } : {}),
      };
      return { ...state, entry: { ...state.entry, selection } };
    }
    case "back":
      return state.history.length ? { entry: state.history.at(-1)!, history: state.history.slice(0, -1) } : state;
    case "reload":
      return state.entry ? { ...state, entry: { ...state.entry, attempt: state.entry.attempt + 1 } } : state;
    case "close":
      return state.entry || state.history.length ? CLOSED : state;
  }
}

let entries = 0;
const newEntry = (selection: WorkerFileSelection, view: FileViewMemory = newFileViewMemory()): WorkerFileEntry => ({ id: `file-${++entries}`, selection, view, attempt: 0 });

/**
 * Where a file is in the chat's address (`?view=file&…`): its own page's parameters, so that
 * Back from that page and a reload show it again (`workerFilePageHref`). A file on this device, a link that names
 * no readable file, a recorded file and a link followed inside a shared session's document have none: they
 * show while the chat stays open, and not after a reload. A shared session's address never names a worker.
 */
export function selectionPlace(selection: WorkerFileSelection, source: ChatFileSource = OWNER_FILE_SOURCE): PanelPlace {
  if (selection.error || selection.local || selection.recorded) return {};
  if (source.kind !== "owner" && selection.followed) return {};
  const location = {
    ...(selection.lines ? { lines: formatWorkerFileLines(selection.lines) } : {}),
    ...(selection.anchor ? { section: selection.anchor } : {}),
  };
  if (selection.artifact)
    return {
      artifact: selection.artifact.filename,
      ...(source.kind !== "team" && selection.artifact.worker ? { worker: selection.artifact.worker.resourceId } : {}),
      ...location,
    };
  if (selection.origin) return { path: selection.path, node: selection.origin.nodeId, ...location };
  return {};
}

const placeKey = (place: PanelPlace) => JSON.stringify(Object.entries(place).sort(([left], [right]) => left.localeCompare(right)));

/** The file an address names, as the file's own page reads it: a link by its path and the node that read it (whose
 * worker reads it again), an artifact by its name and its worker (omitted for a team read). Null where it names nothing readable. */
function selectionOfPlace(sessionId: string, place: PanelPlace, source: ChatFileSource): WorkerFileSelection | null {
  const target = workerFilePageTarget(new URLSearchParams(place));
  if (!target) return null;
  const location = { ...(target.lines ? { lines: target.lines } : {}), ...(target.anchor ? { anchor: target.anchor } : {}) };
  if (target.kind === "link") return { path: target.path, origin: { nodeId: target.nodeId, worker: { label: "", resourceId: "" } }, ...location };
  const worker = source.kind !== "team" && target.workerId ? { resourceId: target.workerId, label: "" } : null;
  return { ...artifactSelection(sessionId, target.filename, worker), ...location };
}

/** The files this tab showed beside its chats, by chat and place: coming back to one (Back from its page) shows it as
 * it was, its source's name and the reader's place in it included. */
const shownFiles = new Map<string, { selection: WorkerFileSelection; view: FileViewMemory }>();
const SHOWN_FILES_KEPT = 50;
const sourceScopeOf = (source: ChatFileSource) => (source.kind === "team" ? `team:${source.team}` : source.kind);
function rememberShown(sessionId: string, source: ChatFileSource, entry: WorkerFileEntry) {
  const place = selectionPlace(entry.selection, source);
  if (!Object.keys(place).length) return;
  const key = `${sourceScopeOf(source)}\u0000${sessionId}\u0000${placeKey(place)}`;
  shownFiles.delete(key);
  shownFiles.set(key, { selection: entry.selection, view: entry.view });
  if (shownFiles.size > SHOWN_FILES_KEPT) shownFiles.delete(shownFiles.keys().next().value!);
}

/** A dialog open over the page: the shared ones, and the agent's questions', which is the page's own (questions-dialog.tsx). */
const OPEN_DIALOG = "[data-slot='dialog-content'][data-state='open'], [data-questions-dialog]:not([inert])";

/**
 * The chat's file viewer: the files its messages link and its
 * artifacts. With `presentation` "panel", a chat page shows the file in
 * its side panel where the page has room for one beside the chat, in the File
 * tab of the chat's sidebar on a large desktop and of its modal on a phone, and
 * in a dialog elsewhere; the
 * chat's address keeps the file (`?view=file&…`), so that Back from the file's
 * own page and a reload show it again. Latest's preview, already a dialog, uses a dialog.
 * Links in a previewed document open in the same place, with Back to the
 * document and the place the reader left it. Every file link is also the
 * address of the file's own page (`chatHref/file`), where Expand goes. A file
 * no preview shows (a document, an archive, a program: `previewableName`)
 * downloads when a link, a chip or a row opens it, rather than showing here
 * with nothing but its Download (`downloadUnpreviewable`); its address and its
 * page still show it here.
 *
 * A file opened from a dialog over the chat's page (the agent's questions, a
 * whole message) shows above that dialog, and closing it leads back there. On a
 * phone the chat's modal opens above a dialog by itself. Elsewhere a dialog
 * covers the panel and the sidebar, so the file shows in a viewer of its own
 * (`above`), a dialog that the chat's address doesn't name.
 *
 * `source` says where its files are read: the owner's own chat reads
 * them live; a shared session's page (`team`) reads the files its messages
 * recorded through the team, for everything below it (links, inline images,
 * attachment chips, transfers' files), and its files have no page of their own.
 *
 * `codeLinks` routes a link elsewhere first: a project chat shows links to its
 * checkout's text files in the Code panel. It answers
 * whether it took the link, and is given what shows the link here instead,
 * for when the Code panel can't show the file.
 */
export function WorkerFileViewer({
  sessionId,
  chatHref,
  presentation = "dialog",
  source = OWNER_FILE_SOURCE,
  codeLinks,
  openRef,
  children,
}: {
  sessionId: string;
  chatHref: string;
  presentation?: "panel" | "dialog";
  source?: ChatFileSource;
  codeLinks?: (link: WorkerFileLink, showHere: () => void) => boolean;
  /** Opens a file here from outside it: the chat's viewer, for a file that shows above a dialog. */
  openRef?: Ref<(selection: WorkerFileSelection) => void>;
  children: ReactNode;
}) {
  const [{ entry, history }, dispatch] = useReducer(navigate, CLOSED);
  const sidePanel = useOptionalChatSidePanel();
  // On a chat's page, whose address keeps what is open beside it; elsewhere (Latest's preview) a dialog.
  const panelMode = presentation === "panel" && sidePanel?.enabled === true;
  // On a large desktop the chat's sidebar, whose File tab shows the file, and on a phone its modal, whose File tab does;
  // between them the side panel where the page has room for one, else the dialog.
  const modal = panelMode ? sidePanel.modal : null;
  const sidebar = panelMode ? (sidePanel.sidebar ?? modal) : null;
  const inPanel = panelMode && (sidebar !== null || sidePanel.room === true);
  const openPanel = sidePanel?.openPanel;
  const closePanel = sidePanel?.closePanel;
  const activePanel = sidePanel?.activePanel ?? null;
  const filePanel = sidePanel?.filePanel ?? null;
  // Its file shows: the sidebar's File tab is open, or the side panel is the file's.
  const fileShown = sidebar ? sidebar.tab === "file" && !sidebar.folded : activePanel === "file";
  // The File tab stays in the sidebar's strip while another tab shows: its file stays open, unseen, until its ×.
  const keepFile = sidebar !== null && sidebar.file !== null;
  /** What had the focus when a file opened, which gets it back when the reader closes the file. */
  const opener = useRef<HTMLElement | null>(null);
  const focusPanel = useRef(false);
  const closeButton = useRef<HTMLButtonElement>(null);

  // What the chat's address says is shown beside it.
  const addressPlace = panelMode && sidePanel.request?.view === "file" ? sidePanel.request.place : null;
  const addressKey = addressPlace ? placeKey(addressPlace) : null;

  // Everywhere but in a phone's modal, what opens would open under a dialog that is open over the page.
  const opensUnder = panelMode && modal === null;
  const covered = useCallback(() => opensUnder && document.querySelector(OPEN_DIALOG) !== null, [opensUnder]);
  const above = useRef<((selection: WorkerFileSelection) => void) | null>(null);

  const show = useCallback(
    (action: Extract<NavigationAction, { entry: WorkerFileEntry }> | { type: "back"; to: WorkerFileEntry }) => {
      const shown = action.type === "back" ? action.to : action.entry;
      dispatch(action.type === "back" ? { type: "back" } : action);
      rememberShown(sessionId, source, shown);
      // The address names the file shown: in the panel, or in the dialog where the page has no room for one.
      if (panelMode) openPanel?.("file", selectionPlace(shown.selection, source));
    },
    [openPanel, panelMode, sessionId, source],
  );
  const openFrom = useCallback(
    (selection: WorkerFileSelection) => {
      // A file no preview shows downloads instead: the viewer would offer nothing but its Download.
      if (downloadUnpreviewable(source, sessionId, selection)) return;
      if (above.current && covered()) return above.current(selection);
      opener.current = document.activeElement instanceof HTMLElement ? document.activeElement : null;
      focusPanel.current = true;
      show({ type: "open", entry: newEntry(selection) });
    },
    [covered, sessionId, show, source],
  );
  useImperativeHandle(openRef, () => openFrom, [openFrom]);
  const open = useCallback<OpenFile>(
    (link, origin) => {
      const here = () => openFrom(linkSelection(link, origin));
      // From a dialog a text file shows above it too: the Code panel is under it, and the Code page takes the chat's place.
      if (covered() || !codeLinks?.(link, here)) here();
    },
    [codeLinks, covered, openFrom],
  );
  const openArtifact = useCallback(
    (filename: string, worker?: ArtifactSource["worker"]) =>
      openFrom(artifactSelection(sessionId, filename, source.kind !== "owner" ? null : (worker ?? null))),
    [openFrom, sessionId, source.kind],
  );
  const openLocal = useCallback((file: File, filename: string) => openFrom(localSelection(file, filename)), [openFrom]);
  const openRecorded = useCallback<OpenRecordedFile>(
    (target, path, recordedAs, origin = null) => openFrom(recordedSelection(target, path, recordedAs, origin)),
    [openFrom],
  );
  // A link in a previewed document: no message's record names it, so a teammate's read names it by its path.
  // A file no preview shows downloads, and the document stays.
  const follow = useCallback<OpenFile>(
    (link, origin) => {
      const selection: WorkerFileSelection = { ...linkSelection(link, origin), followed: true };
      const here = () => {
        if (!downloadUnpreviewable(source, sessionId, selection)) show({ type: "follow", entry: newEntry(selection) });
      };
      if (!codeLinks?.(link, here)) here();
    },
    [codeLinks, sessionId, show, source],
  );
  const entryRef = useRef(entry);
  entryRef.current = entry;
  const locate = useCallback(
    (location: { lines?: WorkerFileLines; anchor?: string }) => {
      const current = entryRef.current;
      if (!current) return;
      const { lines: _prevLines, anchor: _prevAnchor, ...rest } = current.selection;
      const selection: WorkerFileSelection = {
        ...rest,
        ...(location.lines ? { lines: location.lines } : {}),
        ...(location.anchor ? { anchor: location.anchor } : {}),
      };
      dispatch({ type: "locate", lines: location.lines, anchor: location.anchor });
      rememberShown(sessionId, source, { ...current, selection });
      if (panelMode) openPanel?.("file", selectionPlace(selection, source));
    },
    [openPanel, panelMode, sessionId, source],
  );
  const previous = history.at(-1) ?? null;
  const back = useCallback(() => {
    if (previous) show({ type: "back", to: previous });
  }, [previous, show]);
  const reload = useCallback(() => dispatch({ type: "reload" }), []);
  const close = useCallback(() => {
    dispatch({ type: "close" });
    if (panelMode) closePanel?.();
  }, [closePanel, panelMode]);
  const closeAndReturn = useCallback(() => {
    close();
    const returnTo = opener.current;
    opener.current = null;
    // Without scrolling: the transcript may have moved on since the file opened.
    window.requestAnimationFrame(() => {
      if (returnTo?.isConnected) returnTo.focus({ preventScroll: true });
    });
  }, [close]);
  // A teammate's files show where they were opened: none has a page of its own.
  const ownPages = source.kind === "owner";
  const fileHref = useCallback(
    (link: WorkerFileLink, origin: WorkerFileOrigin | null) =>
      ownPages && link.path !== null && origin ? selectionPageHref(chatHref, linkSelection(link, origin)) : null,
    [chatHref, ownPages],
  );
  const artifactHref = useCallback(
    (filename: string, worker?: ArtifactSource["worker"]) => (ownPages ? selectionPageHref(chatHref, artifactSelection(sessionId, filename, worker ?? null)) : null),
    [chatHref, ownPages, sessionId],
  );

  useEffect(() => {
    dispatch({ type: "close" });
  }, [sessionId]);

  // The address leads. It names no file: another view replaced the file beside the chat, or Back
  // went to an address without one, and the file closes (not while the sidebar's File tab keeps it). It names another
  // file than the one shown (Back from the file's page, Forward, a reload): that one shows, as this tab last showed it
  // where it can. A file without a place of its own (on this device, or a link to nothing readable) shows while the
  // address says a file is open.
  const sourceScope = sourceScopeOf(source);
  const entryKey = entry ? placeKey(selectionPlace(entry.selection, source)) : null;
  useEffect(() => {
    if (!panelMode) return;
    if (addressKey === null) {
      if (entryKey !== null && !keepFile) dispatch({ type: "close" });
      return;
    }
    if (entryKey !== null && (entryKey === addressKey || addressKey === placeKey({}))) return;
    const remembered = shownFiles.get(`${sourceScope}\u0000${sessionId}\u0000${addressKey}`);
    const selection = remembered?.selection ?? (addressPlace ? selectionOfPlace(sessionId, addressPlace, source) : null);
    if (selection) dispatch({ type: "open", entry: newEntry(selection, remembered?.view) });
    else closePanel?.();
    // The address's file by its key; the rest is read as it is then.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [addressKey, keepFile, panelMode, sessionId, sourceScope]);

  // A file opened from the chat takes the focus into the panel, as the branch's views do; a dialog takes it itself.
  const panelShown = inPanel && entry !== null && fileShown && filePanel !== null;
  const entryId = entry?.id;
  useLayoutEffect(() => {
    if (!focusPanel.current) return;
    if (!inPanel) focusPanel.current = false;
    else if (panelShown) {
      focusPanel.current = false;
      closeButton.current?.focus({ preventScroll: true });
    }
  }, [entryId, inPanel, panelShown]);

  const frame = (chrome: "panel" | "sidebar" | "modal" | "dialog") =>
    entry ? (
      <WorkerFileFrame
        chrome={chrome}
        sessionId={sessionId}
        chatHref={chatHref}
        entry={entry}
        previous={previous}
        onBack={back}
        onFollow={follow}
        onLocate={locate}
        onReload={reload}
        onClose={closeAndReturn}
        closeButtonRef={closeButton}
      />
    ) : null;

  return (
    <ChatFileSourceContext.Provider value={source}>
    <WorkerFileSessionContext.Provider value={sessionId}>
      <WorkerFileHrefContext.Provider value={fileHref}>
        <ArtifactPreviewContext.Provider value={openArtifact}>
          <ArtifactHrefContext.Provider value={artifactHref}>
            <LocalFilePreviewContext.Provider value={openLocal}>
              <RecordedFilePreviewContext.Provider value={openRecorded}>
                <ShownFileNameContext.Provider value={entry ? fileName(entry.selection.path) : null}>
                  <WorkerFileLinkContext.Provider value={open}>{children}</WorkerFileLinkContext.Provider>
                </ShownFileNameContext.Provider>
              </RecordedFilePreviewContext.Provider>
            </LocalFilePreviewContext.Provider>
          </ArtifactHrefContext.Provider>
        </ArtifactPreviewContext.Provider>
        {inPanel ? (
          panelShown ? (
            createPortal(frame(modal ? "modal" : sidebar ? "sidebar" : "panel"), filePanel)
          ) : null
        ) : (
          <Dialog
            open={entry !== null}
            onOpenChange={(isOpen) => {
              if (!isOpen) closeAndReturn();
            }}
          >
            {frame("dialog")}
          </Dialog>
        )}
        {opensUnder ? (
          <WorkerFileViewer sessionId={sessionId} chatHref={chatHref} source={source} openRef={above}>
            {null}
          </WorkerFileViewer>
        ) : null}
      </WorkerFileHrefContext.Provider>
    </WorkerFileSessionContext.Provider>
    </ChatFileSourceContext.Provider>
  );
}
