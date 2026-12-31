import { createContext, useCallback, useContext, useEffect, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { useLocation } from "@richie-router/react";
import { someUnseen } from "@/app/todos/seen";
import { useSidebarLayout } from "@/app/components/use-sidebar-layout";
import { entryMark, keepOwnPlace, leavePanel, pushPanelAddress, stepBack } from "@/app/navigation/app-history";
import { useEntryMark } from "@/app/navigation/use-app-history";
import { readableQuery, replaceAddress } from "@/app/replace-address";
import { cn } from "@/lib/utils";
import type { ChatPin } from "../../../shared/chat-pins";
import { foldSidebarShortcut, isTypingTarget } from "./chat-sidebar/shortcuts";
import { isClosableTab, isConversationTab, type ChatSidebarTab, type ClosableTab } from "./chat-sidebar/types";

/**
 * The chat's side panel (the sidebar design, section 6): the branch's views that open beside a chat from its
 * header, Git, Shell, Code and Settings, and a previewed file, opened from the chat's messages. On a large
 * desktop the chat's sidebar takes its place: the same views and the file as tabs of one
 * sidebar beside the top bar, with the conversation's own tabs (To-dos while the user has something to do in the chat, Plan,
 * Commands, Agents, Files, Usage, and Pinned while a message is pinned), a command's, and
 * the agent's open questions while it asks (Questions). On a phone, which has no room beside the chat, the same tabs are a
 * modal over it (`ChatModalControl`).
 */
export type BranchPanelView = "git" | "shell" | "code" | "settings";
export type ChatSidePanel = BranchPanelView | "file";

export const BRANCH_PANEL_VIEWS: readonly BranchPanelView[] = ["git", "shell", "code", "settings"];
/** Those of a branch of a team's own project: a branch's settings are one person's. */
export const TEAM_BRANCH_VIEWS: readonly BranchPanelView[] = ["git", "shell", "code"];

export const CHAT_SIDE_PANEL_ID = "chat-side-panel";

/** A panel is at least this wide… */
export const MIN_PANEL_WIDTH = 360;
/** …and leaves the chat this much, however wide it is dragged. */
export const MIN_CHAT_WIDTH = 480;
/** The page beside the app's sidebar has room for a panel from this width: about a 1130 px window beside a sidebar
 * at its default 288 px, less with the sidebar collapsed. Narrower, the header's views go to their pages. */
export const PANEL_ROOM = MIN_PANEL_WIDTH + MIN_CHAT_WIDTH;
/** From this width of the page beside the app's sidebar a chat's page is a large desktop's: the chat's sidebar takes
 * the side panel's place, about a 1600 px window beside the app's sidebar at its default 288 px. Narrower, everything
 * is as it was before the sidebar. */
export const LARGE_PAGE = 1320;
/** The sidebar's strip of tabs at the window's edge, which is all of it while it is folded. */
export const CHAT_SIDEBAR_STRIP_WIDTH = 44;
/** On a phone the modal slides down before its entry goes (`ChatModalControl.close`), and its stylesheet has the same. */
export const CHAT_MODAL_SLIDE_MS = 180;

export function isBranchPanelView(view: string): view is BranchPanelView {
  return (BRANCH_PANEL_VIEWS as readonly string[]).includes(view);
}

/** The header button of a branch view, which gets the focus back when its panel closes from the keyboard. */
export function getChatSidePanelTriggerId(panel: ChatSidePanel): string {
  return `chat-${panel}-panel-trigger`;
}

/** Where a view is: Code's open file (`path`) and the lines a link marked in it (`lines`), Settings' section, the file a
 * previewed file's page names, the run a command's tab shows, the running shell for Shell to show from then on
 * (`terminal`, which it takes out of the address). */
export type PanelPlace = Readonly<Record<string, string>>;
/** What the chat's address says is open beside it: `?view=` and the view's place. Mid-size screens show only the side
 * panel's views (the branch's and a file) and leave the rest, the sidebar's own tabs, in the address. */
export type PanelRequest = { view: ChatSidebarTab; place: PanelPlace };

const VIEW_PARAM = "view";
/** Each view's place in the address. The file's are its own page's (`workerFilePageHref`). */
const PLACE_PARAMS: Record<ChatSidebarTab, readonly string[]> = {
  questions: [],
  todos: [],
  plan: [],
  commands: [],
  agents: [],
  files: [],
  usage: [],
  pinned: [],
  git: [],
  shell: ["terminal"],
  code: ["path", "lines", "section"],
  settings: ["section"],
  file: ["path", "node", "artifact", "worker", "lines", "section"],
  command: ["run"],
};
const PANEL_PARAMS = [VIEW_PARAM, ...new Set(Object.values(PLACE_PARAMS).flat())];

function isChatView(value: string | null): value is ChatSidebarTab {
  return value !== null && Object.hasOwn(PLACE_PARAMS, value);
}

/** What an address's query (`?view=code&path=src/app.ts`) asks to show beside the chat; null for nothing. */
export function readPanelRequest(search: string): PanelRequest | null {
  const params = new URLSearchParams(search);
  const view = params.get(VIEW_PARAM);
  if (!isChatView(view)) return null;
  const place: Record<string, string> = {};
  for (const key of PLACE_PARAMS[view]) {
    const value = params.get(key);
    if (value) place[key] = value;
  }
  return { view, place };
}

/** The address with `request` in its query in place of any panel there, the rest of the query kept. */
export function withPanelRequest(location: { pathname: string; search: string; hash: string }, request: PanelRequest | null): string {
  const params = new URLSearchParams(location.search);
  for (const key of PANEL_PARAMS) params.delete(key);
  if (request) {
    params.set(VIEW_PARAM, request.view);
    for (const key of PLACE_PARAMS[request.view]) {
      const value = request.place[key];
      if (value) params.set(key, value);
    }
  }
  return `${location.pathname}${readableQuery(params)}${location.hash}`;
}

const samePlace = (left: PanelPlace, right: PanelPlace) => {
  const keys = Object.keys(left);
  return keys.length === Object.keys(right).length && keys.every((key) => left[key] === right[key]);
};

type PanelOpenOptions = {
  /** A person opened it: the panel's head takes the focus once it shows. */
  focus?: boolean;
  /** A folded sidebar opens for this visit of the chat alone: that it is folded is still the reader's choice. */
  visit?: boolean;
};

/** Which chat's page shows the sidebar on a large desktop: an owner's project chat, with its branch's tabs, an owner's
 * workspace chat, which has no branch, a team's own chat, whose branch has no settings, or a teammate's shared session or
 * a published chat, read-only, with its branch's Git and Code: Shell and Settings are its owner's. */
export type ChatSidebarPage = "branch" | "team" | "workspace" | "shared" | "published";

/** The branch's tabs each page's sidebar has. */
const PAGE_BRANCH_TABS: Record<ChatSidebarPage, readonly BranchPanelView[]> = {
  branch: BRANCH_PANEL_VIEWS,
  team: TEAM_BRANCH_VIEWS,
  workspace: [],
  shared: ["git", "code"],
  published: ["git", "code"],
};

/**
 * The chat's sidebar on a large desktop, as its page and its chat read it. `Chat` renders the
 * strip's tabs (`strip`) and the conversation's tabs and a command's (`tabPanel`) there, since they need what only the
 * chat knows; the page renders the rest.
 */
export type ChatSidebarControl = {
  /** The tab shown, or marked while the sidebar is folded: the address's (`?view=`), else To-dos where one was due, else the
   * last tab used in this browser, else Plan, else Commands (on a published chat the one its page names, `setDefaultTab`). */
  tab: ChatSidebarTab;
  /** Its place (Code's file, Settings' section, the file's or the command's). */
  place: PanelPlace;
  /** The branch's tabs the sidebar has: all of them on a project chat (Git, Shell, Code, Settings), Git and Code on a
   * teammate's shared session, none on a workspace chat. */
  branchTabs: readonly BranchPanelView[];
  /** Only the strip shows: the reader's choice, kept in this browser, or a published chat has nothing to show by
   * itself. A folded sidebar opens by itself for a chat's unseen questions and to-dos, until that chat is left. */
  folded: boolean;
  toggleFolded: () => void;
  /** A tab's button in the strip: opens its tab (unfolding the sidebar), or folds the sidebar when its tab is open. */
  selectTab: (tab: ChatSidebarTab) => void;
  /** The closable tabs while they are in the strip: the File tab with the place of the file it shows, the Command tab
   * with the run it shows. */
  file: PanelPlace | null;
  command: string | null;
  /** The agent asks: Questions is in the strip, at its top (`reportQuestions`). */
  questions: boolean;
  /** The user has something to do in the chat, due or snoozed: To-dos is in the strip (`reportTodos`). */
  todos: boolean;
  /** The chat's pinned messages, how many Pinned's place in the strip says; none, and the strip has no Pinned
   * (`reportPins`). */
  pins: readonly ChatPin[];
  /** A closable tab's ×: it leaves the strip, and when it showed, the sidebar returns to the tab it showed before. */
  closeTab: (tab: ClosableTab) => void;
  /** The panel's body while it shows one of the conversation's tabs or a command's: `Chat` renders it there. */
  tabPanel: HTMLElement | null;
  setTabPanel: (element: HTMLElement | null) => void;
  /** The strip's place for its tabs, under its fold button: `Chat` renders them there, with their badges. */
  strip: HTMLElement | null;
  setStrip: (element: HTMLElement | null) => void;
};

/**
 * The same tabs on a phone, in a modal over the chat (`ChatSidebarModal`): the chat stays under it as it was. The
 * address names the tab as beside the chat, and each thing opened is a step (navigation/app-history.ts): Back goes one
 * back in the modal, then closes it. `folded` is the modal closed.
 */
export type ChatModalControl = ChatSidebarControl & {
  open: boolean;
  /** Its Close was pressed: it slides away, and its entries go once it has. */
  closing: boolean;
  /** The chat's header opens it at the tab used last. */
  show: () => void;
  close: () => void;
  /** To what the modal showed before; null at the first thing opened. */
  back: (() => void) | null;
};

type ChatSidePanelContextValue = {
  /** The page is a chat's, whose address keeps its panel; elsewhere nothing opens beside it. */
  enabled: boolean;
  /** What the chat's address asks to show beside it; null on a page that isn't a chat. */
  request: PanelRequest | null;
  /** The view the side panel shows: the request, where the page has room for a panel and no sidebar. */
  activePanel: ChatSidePanel | null;
  /** Whether the page beside the app's sidebar has room for a panel and the chat (`PANEL_ROOM`); null until measured. */
  room: boolean | null;
  /** Whether the page beside the app's sidebar is a large desktop's (`LARGE_PAGE`); null until measured. */
  large: boolean | null;
  /** The chat's sidebar, where the page has it (an owner's chat or a teammate's shared session on a large desktop); null
   * elsewhere. */
  sidebar: ChatSidebarControl | null;
  /** The chat's modal, where the page has it (a chat's page on a phone); null elsewhere. */
  modal: ChatModalControl | null;
  /** Opens a view beside the chat in place of the one open, at `place` (else where it was last on this chat). On a large
   * desktop it opens the sidebar's tab, unfolding the sidebar; on a phone the modal, a step further. */
  openPanel: (view: ChatSidebarTab, place?: PanelPlace, options?: PanelOpenOptions) => void;
  /** What `open` opens takes the place of what shows, rather than a step after it: a file its view can't show, which
   * another view shows instead. */
  insteadOfShown: (open: () => void) => void;
  /** A view's header button: opens it, or closes it when it is open. */
  togglePanel: (view: BranchPanelView, options?: PanelOpenOptions) => void;
  /** Closes what the address names: the side panel's view; on a large desktop a closable tab (returning to the tab
   * shown before it), or another tab (the sidebar shows its default). */
  closePanel: () => void;
  /** Moves the open view to another place (another file in Code, another section of Settings), in the address.
   * `followed`: by a link of what shows, which in a phone's modal is a step further, for Back to return to it. */
  setPanelPlace: (view: ChatSidebarTab, place: PanelPlace, followed?: boolean) => void;
  /** A person opened the panel from its button: the panel's head takes the focus once it shows, then `focusTaken`. */
  focusPending: boolean;
  focusTaken: () => void;
  /** The file panel's body while it is open: the chat's file viewer renders the file there. */
  filePanel: HTMLElement | null;
  setFilePanel: (element: HTMLElement | null) => void;
  /** The page beside the app's sidebar, whose width says whether a panel has room (`ChatPanelRoom`). */
  setMainColumn: (element: HTMLElement | null) => void;
  /** That page, which the chat's sidebar measures for its width (a share of it). */
  mainColumn: HTMLElement | null;
  /** A teammate's shared session that is an account workspace chat says it has no branch: its sidebar then has no
   * branch tabs, as an owner's workspace chat has none. */
  setBranchless: (branchless: boolean) => void;
  /** A published chat says which tab its sidebar opens at by itself, in place of Plan: one that has something to show.
   * Null: none has, and only the strip shows until the reader opens one. */
  setDefaultTab: (tab: ChatSidebarTab | null) => void;
  /** The chat shown says which question requests are open (its open questions, open-questions.tsx), and whether it has
   * read them since it was opened (`caughtUp`), or null once it has gone: Questions is in the sidebar's strip while one
   * is, it shows as a chat with one opens, a new one opens it over the conversation's tabs, and when the last one closes
   * the sidebar returns to the tab it showed before. */
  reportQuestions: (ids: readonly string[] | null, caughtUp?: boolean) => void;
  /** The chat shown says what its user has to do in it, now and once it is back from a snooze, or null while it doesn't know or
   * has gone: To-dos is among the tabs while something is, and the one the sidebar opens at by itself while something is due. */
  reportTodos: (todos: ChatTodoIds | null) => void;
  /** The pinned messages of the chat shown (`reportPins`): its header's menu leads to them where the page has no sidebar. */
  pins: readonly ChatPin[];
  /** The chat shown says which of its messages are pinned, or null once it has gone: Pinned is among the tabs while one
   * is, and when the last one is unpinned the sidebar returns to the tab it showed before. */
  reportPins: (pins: readonly ChatPin[] | null) => void;
  /** The chat shown says which of its tabs have nothing to show (Plan without a plan, Agents without sub-agents), or
   * null once it has gone: the sidebar passes over them, to the tab shown before. A phone's modal has them all. */
  reportEmptyTabs: (tabs: readonly ChatSidebarTab[] | null) => void;
};

const ChatSidePanelContext = createContext<ChatSidePanelContextValue | null>(null);

const FOLDED_KEY = "r5d:chat-sidebar-folded";
const TAB_KEY = "r5d:chat-sidebar-tab";
/** The questions that were on screen beside the sidebar in this browser, each its chat's path and request, latest last. */
const SEEN_QUESTIONS_KEY = "r5d:chat-sidebar-seen-questions";
const SEEN_QUESTIONS_KEPT = 500;

function readStored(key: string): string | null {
  try {
    return localStorage.getItem(key);
  } catch {
    // Storage refused (a private window): nothing stored.
    return null;
  }
}

function writeStored(key: string, value: string) {
  try {
    localStorage.setItem(key, value);
  } catch {
    // Storage refused: the choice lasts for the page.
  }
}

function readSeenQuestions(): readonly string[] {
  try {
    const stored: unknown = JSON.parse(readStored(SEEN_QUESTIONS_KEY) ?? "[]");
    return Array.isArray(stored) ? stored : [];
  } catch {
    return [];
  }
}

const seenQuestionKey = (path: string, id: string) => `${path} ${id}`;

/** Whether a tab is this chat's alone: the closable ones, whose file or command is its, Questions, there only while its
 * agent asks, To-dos, there only while its user has something to do in it, and Pinned, there only while one of its messages is
 * pinned. */
const ofThisChat = (tab: ChatSidebarTab) => isClosableTab(tab) || tab === "questions" || tab === "todos" || tab === "pinned";

/** A tab the sidebar can open by itself on another chat. */
function rememberedTab(value: string | null): ChatSidebarTab | null {
  return isChatView(value) && !ofThisChat(value) ? value : null;
}

/** What the sidebar of the published chat at `path` opens at by itself (`setDefaultTab`). */
type DefaultTab = { path: string; tab: ChatSidebarTab };
/** A tab that is always there: what shows without a plan, and what unfolding a sidebar that has nothing to show by
 * itself opens. */
const FALLBACK_TAB: ChatSidebarTab = "commands";

/** The question requests the chat at `path` reports open (`reportQuestions`). */
type ReportedQuestions = { path: string; ids: readonly string[]; caughtUp: boolean };
/** What the user has to do in a chat, by the to-dos' IDs. */
export type ChatTodoIds = { due: readonly string[]; snoozed: readonly string[] };
const allTodos = (todos: ChatTodoIds | null): readonly string[] => (todos ? [...todos.due, ...todos.snoozed] : []);
/** What the chat at `path` reports of it (`reportTodos`). `leads`: it is the tab the sidebar shows by itself, since something was due
 * as the chat opened, or became due while the reader wasn't at a view of the branch, a file or a command, whose place it doesn't
 * take, or since the reader opened the tab. */
type ReportedTodos = ChatTodoIds & { path: string; leads: boolean };
/** A sidebar that its reader keeps folded opened by itself in the chat at `path`, for this visit: for its questions, or for these
 * of its to-dos (`todos`). It folds again with the last of them. */
type Opened = { path: string; todos: readonly string[] | null };
/** The pinned messages the chat at `path` reports (`reportPins`). */
type ReportedPins = { path: string; pins: readonly ChatPin[] };
const NO_PINS: readonly ChatPin[] = [];
/** The tabs the chat at `path` reports as having nothing to show (`reportEmptyTabs`). */
type ReportedEmptyTabs = { path: string; tabs: readonly ChatSidebarTab[] };
const NO_TABS: readonly ChatSidebarTab[] = [];

const sameIds = (left: readonly string[], right: readonly string[]) => left.length === right.length && left.every((id, index) => id === right[index]);

type ClosableTabs = { path: string; file: PanelPlace | null; command: string | null };
const NO_CLOSABLE_TABS: ClosableTabs = { path: "", file: null, command: null };
const NO_PLACE: PanelPlace = {};

/**
 * The chat's side panel, kept in the chat's address (`?view=git`, `?view=code&path=…`): each open, switch and close
 * replaces the address without a history entry, so Back from a view's page and a reload bring the panel back as it
 * was, and another chat opens without one. `enabled` on a chat's page only. Where the page beside the app's sidebar
 * is narrower than `PANEL_ROOM`, no panel shows, and a view of the branch that is open closes; a previewed file moves
 * to a dialog and stays open.
 *
 * On an owner's chat or a teammate's shared session (`sidebar`) where the page beside the app's sidebar is at least
 * `LARGE_PAGE` wide, the chat's sidebar shows instead: the address names its tab the same way
 * (`?view=plan`, `?view=command&run=…`); without one the last tab used in this browser shows, else Plan, else Commands.
 * Whether it is folded and the last tab used are kept in this browser (its width too, by `ChatSidebar`); the File and
 * Command tabs stay in its strip while another tab shows, until their ×. Plan is there only while the chat shows a plan
 * and Agents only while it has sub-agents (`reportEmptyTabs`): the sidebar passes over an empty one, whatever names it.
 * A published chat's page names the tab it opens at (`setDefaultTab`), and with nothing to show the sidebar rests
 * folded, whatever is kept, until the reader opens a tab.
 *
 * Questions (`?view=questions`) is in the strip while the chat's agent asks (`reportQuestions`). A chat that opens with
 * open requests shows it, unless the address names a branch's view, a file or a command. A request that comes while the
 * chat is open opens it only over one of the conversation's tabs. A folded sidebar stays folded, except as one's own chat
 * opens with requests or to-dos not seen in this browser: then it opens for that chat, and the reader's choice is kept for
 * others. The requests come first; once they are answered, unseen to-dos keep it open.
 * When the last open request closes, the address returns to the tab shown before it, and a sidebar opened for the
 * requests folds again. So the address does from Pinned (`?view=pinned`), there while a message of the chat is pinned
 * (`reportPins`), once none is.
 *
 * To-dos (`?view=todos`) is there while the user has something to do in the chat, due or snoozed (`reportTodos`). A chat with
 * something due opens at it where the address names no tab, and once nothing is left the last tab used shows again. What becomes
 * due meanwhile takes the place of a tab that shows by itself too, but not of a view of the branch, a file or a command: the
 * strip's count says it. On a phone they are one line over the message box (ChatTodos.tsx), which opens their tab in the modal;
 * the modal closes once nothing is left there.
 *
 * On a phone the chat has the tabs in a modal instead (`modal`), open while the address names one of them. What opens in
 * it adds a history entry, so that Back takes it back; its tabs change in place. Questions keep their own dialog there.
 */
export function ChatSidePanelProvider({ enabled, sidebar: sidebarPage = null, children }: { enabled: boolean; sidebar?: ChatSidebarPage | null; children: ReactNode }) {
  const { searchStr, pathname } = useLocation();
  const request = useMemo(() => (enabled ? readPanelRequest(searchStr) : null), [enabled, searchStr]);
  const requestRef = useRef(request);
  requestRef.current = request;
  const [filePanel, setFilePanel] = useState<HTMLElement | null>(null);
  const [tabPanel, setTabPanel] = useState<HTMLElement | null>(null);
  const [strip, setStrip] = useState<HTMLElement | null>(null);
  const [focusPending, setFocusPending] = useState(false);
  const [mainWidth, setMainWidth] = useState<number | null>(null);
  const room = mainWidth ? mainWidth >= PANEL_ROOM : null;
  const large = mainWidth ? mainWidth >= LARGE_PAGE : null;
  const phone = useSidebarLayout() === "phone";
  // On a phone the chat is a step under what opens over it, and in it.
  useEffect(() => (enabled && phone ? keepOwnPlace() : undefined), [enabled, phone]);
  const inModal = enabled && sidebarPage !== null && phone;
  const inModalRef = useRef(inModal);
  inModalRef.current = inModal;
  const sidebarShown = enabled && sidebarPage !== null && large === true && !phone;
  const sidebarShownRef = useRef(sidebarShown);
  sidebarShownRef.current = sidebarShown;
  const hasTabs = sidebarShown || inModal;
  // A shared session without a branch (an account workspace chat) has none of its tabs; the page says so, and another
  // page starts with its own.
  const [branchlessPath, setBranchlessPath] = useState<string | null>(null);
  const branchless = branchlessPath !== null && branchlessPath === pathname;
  const setBranchless = useCallback((value: boolean) => setBranchlessPath(value ? window.location.pathname : null), []);
  const branchTabs = sidebarPage && !branchless ? PAGE_BRANCH_TABS[sidebarPage] : PAGE_BRANCH_TABS.workspace;
  const [defaultTab, setDefaultTabState] = useState<DefaultTab | null>(null);
  const setDefaultTab = useCallback((tab: ChatSidebarTab | null) => setDefaultTabState(tab && { path: window.location.pathname, tab }), []);
  // Where each view was last on a chat, by the chat's path, so that opening it again returns there.
  const places = useRef(new Map<string, PanelPlace>());
  const placeKey = useCallback((view: ChatSidebarTab) => `${window.location.pathname}\u0000${view}`, []);

  // The sidebar's own state, kept in this browser: folded or not, and the last tab used, read when the app opens and
  // written on each choice (another browser tab keeps its own until it opens again).
  const [foldedByReader, setFoldedState] = useState(() => readStored(FOLDED_KEY) === "1");
  const foldedRef = useRef(foldedByReader);
  // The chat that opened the folded sidebar, until the reader folds it or leaves the chat.
  const [opened, setOpened] = useState<Opened | null>(null);
  const setFolded = useCallback((next: boolean) => {
    setFoldedState(next);
    setOpened(null);
    writeStored(FOLDED_KEY, next ? "1" : "0");
  }, []);
  const [lastTab, setLastTab] = useState(() => rememberedTab(readStored(TAB_KEY)));
  const rememberTab = useCallback((tab: ChatSidebarTab) => {
    if (ofThisChat(tab)) return;
    setLastTab(tab);
    writeStored(TAB_KEY, tab);
  }, []);

  // The closable tabs of the chat shown: what the address opens stays in the strip while another tab shows, until its
  // ×, and leaves with the chat (another path) or the sidebar (a narrower window), or as the modal closes.
  const [closableState, setClosableState] = useState(NO_CLOSABLE_TABS);
  const closable = closableState.path === pathname ? closableState : NO_CLOSABLE_TABS;
  const fileTab = hasTabs ? (request?.view === "file" ? request.place : closable.file) : null;
  const commandRun = hasTabs ? (request?.view === "command" ? (request.place.run ?? null) : closable.command) : null;
  const fileTabRef = useRef(fileTab);
  fileTabRef.current = fileTab;
  const commandRunRef = useRef(commandRun);
  commandRunRef.current = commandRun;
  useEffect(() => {
    if (!hasTabs || (inModal && !request)) {
      setClosableState(NO_CLOSABLE_TABS);
      return;
    }
    if (!request || !isClosableTab(request.view)) return;
    const { view, place } = request;
    setClosableState((previous) => {
      const base = previous.path === pathname ? previous : { ...NO_CLOSABLE_TABS, path: pathname };
      if (view === "file") return base.file && samePlace(base.file, place) ? base : { ...base, file: place };
      const run = place.run ?? null;
      return !run || base.command === run ? base : { ...base, command: run };
    });
  }, [hasTabs, inModal, pathname, request]);

  // The question requests the chat shown has open, as it reports them; null while it doesn't know (another chat's report
  // is not this one's).
  const [reported, setReported] = useState<ReportedQuestions | null>(null);
  const questionIds = reported && reported.path === pathname ? reported.ids : null;
  const questionsCaughtUp = reported?.path === pathname && reported.caughtUp;
  const questionsOpen = (questionIds?.length ?? 0) > 0;
  const reportQuestions = useCallback((ids: readonly string[] | null, caughtUp = false) => {
    const path = window.location.pathname;
    setReported((previous) => {
      if (ids === null) return previous?.path === path ? null : previous;
      return previous && previous.path === path && previous.caughtUp === caughtUp && sameIds(previous.ids, ids) ? previous : { path, ids, caughtUp };
    });
  }, []);
  // What a chat left brought goes with it: its report, which it makes anew when opened again, and the opened sidebar.
  useEffect(() => {
    setReported((previous) => (previous && previous.path !== pathname ? null : previous));
    setReportedTodos((previous) => (previous && previous.path !== pathname ? null : previous));
    setReportedEmpty((previous) => (previous && previous.path !== pathname ? null : previous));
    setOpened((previous) => (previous?.path === pathname ? previous : null));
  }, [pathname]);

  // What the user has to do in the chat shown, as it reports it, the same way.
  const [reportedTodos, setReportedTodos] = useState<ReportedTodos | null>(null);
  const knownTodos = reportedTodos && reportedTodos.path === pathname ? reportedTodos : null;
  const hasTodos = !!knownTodos && (knownTodos.due.length > 0 || knownTodos.snoozed.length > 0);
  // The latest report at once: what the chat asks for beside it, before this renders again, goes by it.
  const todosRef = useRef<ChatTodoIds | null>(null);
  const todosLead = hasTodos && knownTodos.leads;
  const reportTodos = useCallback((todos: ChatTodoIds | null) => {
    const path = window.location.pathname;
    todosRef.current = todos;
    const tab = foldedRef.current ? undefined : shownRef.current?.view;
    const free = !tab || !(isBranchPanelView(tab) || isClosableTab(tab));
    setReportedTodos((previous) => {
      const before = previous?.path === path ? previous : null;
      if (!todos) return before ? null : previous;
      const due = todos.due.length > 0;
      return { ...todos, path, leads: before ? before.leads || (due && free) : due };
    });
    // What comes while the sidebar is open for to-dos is one of them.
    if (todos && openedRef.current?.todos) setOpened((previous) => previous?.todos ? { path, todos: [...new Set([...previous.todos, ...allTodos(todos)])] } : previous);
  }, []);

  // The pinned messages the chat shown reports, the same way.
  const [reportedPins, setReportedPins] = useState<ReportedPins | null>(null);
  const knownPins = reportedPins && reportedPins.path === pathname ? reportedPins.pins : null;
  const pins = knownPins ?? NO_PINS;
  const hasPins = pins.length > 0;
  const reportPins = useCallback((next: readonly ChatPin[] | null) => {
    const path = window.location.pathname;
    setReportedPins((previous) => (next === null ? (previous?.path === path ? null : previous) : { path, pins: next }));
  }, []);

  // And the tabs it has nothing to show in; none while it hasn't said.
  const [reportedEmpty, setReportedEmpty] = useState<ReportedEmptyTabs | null>(null);
  const emptyTabs = reportedEmpty && reportedEmpty.path === pathname ? reportedEmpty.tabs : NO_TABS;
  const reportEmptyTabs = useCallback((tabs: readonly ChatSidebarTab[] | null) => {
    const path = window.location.pathname;
    setReportedEmpty((previous) => {
      if (tabs === null) return previous?.path === path ? null : previous;
      return previous && previous.path === path && sameIds(previous.tabs, tabs) ? previous : { path, tabs };
    });
  }, []);

  // The tab the sidebar shows: the address's where this chat has it (a workspace chat has no branch's tabs, a shared
  // session only Git and Code, a command needs its run, Questions an open request, To-dos something to do, Pinned a pinned
  // message, Plan a plan and Agents sub-agents), else To-dos where one was due (`leads`), else the last tab used in this
  // browser, else Plan, in whose place a published chat's page names its own, else Commands. Questions the agent no longer
  // asks gives way to the tab shown before it, and so do Pinned once nothing is pinned, and an emptied Plan or Agents.
  const available = useCallback(
    (tab: ChatSidebarTab, run: string | null) => {
      if (isBranchPanelView(tab)) return branchTabs.includes(tab);
      if (tab === "command") return run !== null;
      if (tab === "questions") return questionsOpen && !inModal;
      // The modal stays for the moment it slides away with the last of them.
      if (tab === "todos") return inModal ? !!knownTodos : hasTodos;
      if (tab === "pinned") return hasPins;
      return inModal || !emptyTabs.includes(tab);
    },
    [branchTabs, emptyTabs, hasPins, hasTodos, inModal, knownTodos, questionsOpen],
  );
  // The tabs shown on this chat, the latest last: a closable tab's ×, and Questions once the agent asks nothing more,
  // return to the one before it.
  const history = useRef<{ path: string; tabs: ChatSidebarTab[] }>({ path: "", tabs: [] });
  /** The latest tab shown on this chat but `tab` that it still has, where it was: where closing `tab` returns. */
  const tabBefore = useCallback(
    (tab: ChatSidebarTab, isAvailable: (candidate: ChatSidebarTab) => boolean): PanelRequest | null => {
      const tabs = history.current.path === window.location.pathname ? history.current.tabs : [];
      const back = tabs.findLast((candidate) => candidate !== tab && isAvailable(candidate));
      if (!back) return null;
      const place = back === "file" ? (fileTabRef.current ?? {}) : back === "command" ? { run: commandRunRef.current ?? "" } : (places.current.get(placeKey(back)) ?? {});
      return { view: back, place };
    },
    [placeKey],
  );
  let shown: PanelRequest | null = null;
  // A published chat has nothing to show by itself, and its reader opened nothing.
  let resting = false;
  if (sidebarShown) {
    if (request && available(request.view, commandRun)) shown = request;
    else if (request && ((request.view === "questions" && questionIds) || (request.view === "pinned" && knownPins) || emptyTabs.includes(request.view)))
      shown = tabBefore(request.view, (tab) => available(tab, commandRun));
    if (!shown) {
      const used = lastTab && available(lastTab, commandRun) ? lastTab : null;
      const named = defaultTab?.path === pathname && available(defaultTab.tab, null) ? defaultTab.tab : null;
      const opensAt = todosLead ? "todos" : (used ?? (sidebarPage === "published" ? named : available("plan", null) ? "plan" : FALLBACK_TAB));
      resting = opensAt === null;
      shown = { view: opensAt ?? FALLBACK_TAB, place: NO_PLACE };
    }
  }
  const restingRef = useRef(resting);
  restingRef.current = resting;
  // For its to-dos it is open while one of those is left, or while it shows another tab, which the reader opened.
  const openedHere = opened?.path === pathname && (!opened.todos || (request !== null && request.view !== "todos") || opened.todos.some((id) => knownTodos && allTodos(knownTodos).includes(id)));
  const folded = (foldedByReader && !openedHere) || resting;
  foldedRef.current = folded;
  const openedRef = useRef(opened);
  openedRef.current = openedHere ? opened : null;
  // The modal is open while the address names one of its tabs; closed, it is at the tab it opens at.
  const modalOpen = inModal && request !== null && available(request.view, commandRun);
  if (inModal) shown = modalOpen ? request : { view: lastTab && available(lastTab, null) ? lastTab : branchTabs.includes("git") ? "git" : "files", place: NO_PLACE };
  const shownRef = useRef(shown);
  shownRef.current = shown;
  const modalOpenRef = useRef(modalOpen);
  modalOpenRef.current = modalOpen;

  const shownTab = shown?.view ?? null;
  useEffect(() => {
    if (!shownTab || resting) return;
    const tabs = history.current.path === pathname ? history.current.tabs : [];
    history.current = { path: pathname, tabs: [...tabs.filter((tab) => tab !== shownTab), shownTab].slice(-12) };
  }, [pathname, resting, shownTab]);

  /** `step`: what opens is a step further (a phone's modal), not in the place of what the address names. */
  const write = useCallback(
    (next: PanelRequest | null, step = false) => {
      if (!enabled) return;
      const current = requestRef.current;
      if (current && (!next || next.view !== current.view || !samePlace(next.place, current.place))) places.current.set(placeKey(current.view), current.place);
      if (next) places.current.set(placeKey(next.view), next.place);
      const href = withPanelRequest(window.location, next);
      if (step) pushPanelAddress(href);
      else replaceAddress(href);
    },
    [enabled, placeKey],
  );
  const instead = useRef(false);
  const insteadOfShown = useCallback((open: () => void) => {
    instead.current = true;
    try {
      open();
    } finally {
      instead.current = false;
    }
  }, []);
  const openPanel = useCallback(
    (view: ChatSidebarTab, place?: PanelPlace, options?: PanelOpenOptions) => {
      // A closable tab still in the strip opens at what it shows.
      const open = view === "file" ? fileTabRef.current : view === "command" && commandRunRef.current ? { run: commandRunRef.current } : null;
      const next = { view, place: place ?? open ?? places.current.get(placeKey(view)) ?? {} };
      if (inModalRef.current) {
        const showing = requestRef.current;
        const same = showing?.view === view && samePlace(showing.place, next.place);
        write(next, !same && !(showing && instead.current));
        // The modal takes the focus itself.
        rememberTab(view);
        return;
      }
      write(next);
      setFocusPending(!!options?.focus);
      // On a large desktop the tab opens unfolded, and becomes the one a chat opens at without `?view=`.
      if (sidebarShownRef.current) {
        if (foldedRef.current) {
          if (options?.visit) setOpened({ path: window.location.pathname, todos: view === "todos" ? allTodos(todosRef.current) : null });
          else setFolded(false);
        }
        rememberTab(view);
        // The tab for the rest of the visit, also where the address loses it: a link to the chat, as a to-do's on the user's
        // list, names none.
        if (view === "todos") setReportedTodos((previous) => (previous?.path === window.location.pathname ? { ...previous, leads: true } : previous));
      }
    },
    [placeKey, rememberTab, setFolded, write],
  );
  const focusTaken = useCallback(() => setFocusPending(false), []);
  const closeTab = useCallback(
    (tab: ClosableTab) => {
      setClosableState((previous) => (previous.path === window.location.pathname ? { ...previous, [tab]: null } : previous));
      if (shownRef.current?.view !== tab) return;
      // The tab shown before it: the latest still in the strip.
      const other: ClosableTab = tab === "file" ? "command" : "file";
      const otherOpen = other === "file" ? fileTabRef.current !== null : commandRunRef.current !== null;
      const back = tabBefore(tab, (candidate) => (candidate !== other || otherOpen) && available(candidate, commandRunRef.current));
      // None before it on this page (it was reloaded on the closable tab): a command returns to Commands, where it was
      // expanded, rather than to the last tab used in this browser; a file to the sidebar's default.
      if (!back) return tab === "command" ? write({ view: "commands", place: {} }) : write(null);
      write(back);
    },
    [available, tabBefore, write],
  );
  // The modal slides away, then goes back past everything it showed; one the address opened has nothing beneath it.
  const [closing, setClosing] = useState(false);
  const closeTimer = useRef(0);
  const closeModal = useCallback(() => {
    if (!requestRef.current || closeTimer.current) return;
    setClosing(true);
    closeTimer.current = window.setTimeout(() => {
      if (!leavePanel()) write(null);
      // Should the step never come, it is back rather than gone with its page still named.
      closeTimer.current = window.setTimeout(() => {
        closeTimer.current = 0;
        setClosing(false);
      }, 1_500);
    }, CHAT_MODAL_SLIDE_MS);
  }, [write]);
  useEffect(() => {
    if (request) return;
    window.clearTimeout(closeTimer.current);
    closeTimer.current = 0;
    setClosing(false);
  }, [request]);
  useEffect(() => () => window.clearTimeout(closeTimer.current), []);
  const closePanel = useCallback(() => {
    if (inModalRef.current) return modalOpenRef.current ? closeModal() : write(null);
    setFocusPending(false);
    const view = requestRef.current?.view;
    if (sidebarShownRef.current && view && isClosableTab(view)) closeTab(view);
    else write(null);
  }, [closeModal, closeTab, write]);
  const togglePanel = useCallback(
    (view: BranchPanelView, options?: PanelOpenOptions) => {
      if (requestRef.current?.view === view) closePanel();
      else openPanel(view, undefined, options);
    },
    [closePanel, openPanel],
  );
  const setPanelPlace = useCallback(
    (view: ChatSidebarTab, place: PanelPlace, followed = false) => {
      // On a large desktop the tab shown may be the sidebar's default, which the address doesn't name yet.
      const current = sidebarShownRef.current ? shownRef.current : requestRef.current;
      if (current?.view !== view || samePlace(current.place, place)) return;
      write({ view, place }, followed && inModalRef.current);
    },
    [write],
  );
  const selectTab = useCallback(
    (tab: ChatSidebarTab) => {
      // The modal's tabs change in place: Back goes where it would have gone from the one before.
      if (inModalRef.current) insteadOfShown(() => openPanel(tab));
      else if (shownRef.current?.view === tab && !foldedRef.current) setFolded(true);
      else openPanel(tab);
    },
    [insteadOfShown, openPanel, setFolded],
  );
  const toggleFolded = useCallback(() => {
    if (restingRef.current) openPanel(FALLBACK_TAB);
    else setFolded(!foldedRef.current);
  }, [openPanel, setFolded]);

  // A chat that opens with questions shows them, whichever tab was used last; a view its address names (a link, a
  // reload) stays. While it is open, a new request opens Questions only over one of the conversation's tabs. A folded
  // sidebar opens only as one's own chat opens, for requests not seen before. Where Questions doesn't open, the banner
  // above the composer and the strip's count say it instead.
  const visit = useRef<{ path: string; ids: ReadonlySet<string>; caughtUp: boolean } | null>(null);
  useEffect(() => {
    // Leaving the chat ends the visit: opened again, it shows its questions again.
    if (visit.current && visit.current.path !== pathname) visit.current = null;
    if (!sidebarShown || !questionIds) return;
    const before = visit.current;
    const added = questionIds.filter((id) => !before?.ids.has(id));
    visit.current = { path: pathname, ids: new Set([...(before?.ids ?? []), ...added]), caughtUp: questionsCaughtUp || !!before?.caughtUp };
    const tab = shownRef.current?.view;
    if (!added.length || !tab) return;
    // The chat is opening until its questions were met as they are now: one read before shows those of then first.
    // A published chat's questions aren't its reader's to answer.
    const opening = !before?.caughtUp && sidebarPage !== "published";
    // One that opened for to-dos as the chat opened gives way to requests not seen before, as one that is folded does.
    if (foldedRef.current || (opening && openedRef.current?.todos)) {
      const seen = readSeenQuestions();
      if (!opening || sidebarPage === "shared" || added.every((id) => seen.includes(seenQuestionKey(pathname, id)))) return;
      setOpened({ path: pathname, todos: null });
    } else if (!isConversationTab(tab) && !(opening && requestRef.current?.view !== tab)) return;
    write({ view: "questions", place: NO_PLACE });
  }, [pathname, questionIds, questionsCaughtUp, sidebarPage, sidebarShown, write]);

  // Questions on screen are seen, after the rule above read what was seen before. A background tab shows nothing.
  useEffect(() => {
    if (!sidebarShown || !questionIds?.length) return;
    const see = () => {
      if (document.visibilityState !== "visible") return;
      const keys = questionIds.map((id) => seenQuestionKey(pathname, id));
      const others = readSeenQuestions().filter((key) => !keys.includes(key));
      writeStored(SEEN_QUESTIONS_KEY, JSON.stringify([...others, ...keys].slice(-SEEN_QUESTIONS_KEPT)));
    };
    see();
    document.addEventListener("visibilitychange", see);
    return () => document.removeEventListener("visibilitychange", see);
  }, [pathname, questionIds, sidebarShown]);

  // The last open request closed while the address names Questions: it names the tab shown before it again (the one the
  // sidebar shows meanwhile), so that a later request opens Questions only by the rule above.
  useEffect(() => {
    if (!questionIds || questionIds.length || request?.view !== "questions") return;
    // Opened for these questions, the sidebar folds again with the last of them, unless there are to-dos not seen yet: it
    // goes on to those. One that opened for to-dos before the questions came is theirs still.
    const by = openedRef.current;
    const goesOn = !!by && !by.todos && someUnseen(todosRef.current?.due ?? []);
    if (goesOn) setOpened({ path: by.path, todos: allTodos(todosRef.current) });
    else if (!by?.todos) setOpened(null);
    if (goesOn) write({ view: "todos", place: NO_PLACE });
    else write(sidebarShownRef.current ? tabBefore("questions", (tab) => available(tab, commandRunRef.current)) : null);
  }, [available, questionIds, request, tabBefore, write]);

  // A folded sidebar opens at To-dos as one's own chat opens with some that were on no screen of this browser yet, before the
  // chat is painted. Those that come while it is open only count in the strip.
  const metTodos = useRef<string | null>(null);
  useLayoutEffect(() => {
    if (metTodos.current !== pathname) metTodos.current = null;
    if (!sidebarShown || !knownTodos || metTodos.current) return;
    metTodos.current = pathname;
    if (!foldedRef.current || sidebarPage === "shared" || sidebarPage === "published" || !someUnseen(knownTodos.due)) return;
    setOpened({ path: pathname, todos: allTodos(knownTodos) });
    // What the address names was folded away.
    if (requestRef.current) write(null);
  }, [knownTodos, pathname, sidebarPage, sidebarShown, write]);

  // So does Pinned, once the chat has no pinned message left. A phone's modal goes back past what it showed.
  useEffect(() => {
    if (!knownPins || knownPins.length || request?.view !== "pinned") return;
    if (inModalRef.current && leavePanel()) return;
    write(sidebarShownRef.current ? tabBefore("pinned", (tab) => available(tab, commandRunRef.current)) : null);
  }, [available, knownPins, request, tabBefore, write]);

  // To-dos has gone from the address once nothing is left to do: an Undo shows it again by itself, as something due does. A
  // phone's modal closes with it.
  useEffect(() => {
    if (!knownTodos || hasTodos || request?.view !== "todos") return;
    if (inModal) closeModal();
    else write(null);
  }, [closeModal, hasTodos, inModal, knownTodos, request, write]);

  // The room goes (the window narrows, the sidebar widens): a view of the branch that is open closes. A previewed
  // file stays: its viewer shows it in a dialog meanwhile. The sidebar's own tabs stay in the address, unseen, for when
  // the window is a large desktop's again. A teammate's Git and Code have no pages: without the room they cover the
  // chat (the shared session's page), so there only the room going closes them, not opening them without it.
  const hadRoom = useRef(room);
  useEffect(() => {
    const before = hadRoom.current;
    hadRoom.current = room;
    if (inModal || room !== false || !request || !isBranchPanelView(request.view)) return;
    // A phone turned on its side has no modal, nor room beside the chat: the modal's entries go with it.
    const steps = entryMark().panel;
    if (steps) return stepBack(steps);
    if ((sidebarPage === "shared" || sidebarPage === "published") && before !== true) return;
    write(null);
  }, [inModal, room, request, sidebarPage, write]);

  // ⌘⌥B (Ctrl+Alt+B) folds the sidebar and opens it again, wherever the focus is but where someone types (as ⌘U).
  useEffect(() => {
    if (!sidebarShown) return;
    const shortcut = foldSidebarShortcut();
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.defaultPrevented || !shortcut.matches(event) || isTypingTarget(event.target)) return;
      event.preventDefault();
      toggleFolded();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [sidebarShown, toggleFolded]);

  const observer = useRef<ResizeObserver | null>(null);
  const [mainColumn, setMainColumnElement] = useState<HTMLElement | null>(null);
  const setMainColumn = useCallback((element: HTMLElement | null) => {
    observer.current?.disconnect();
    observer.current = null;
    setMainColumnElement(element);
    if (!element) return;
    setMainWidth(element.getBoundingClientRect().width);
    observer.current = new ResizeObserver(() => setMainWidth(element.getBoundingClientRect().width));
    observer.current.observe(element);
  }, []);

  const shownPlace = shown?.place ?? null;
  const tabs = useMemo<Omit<ChatSidebarControl, "folded" | "toggleFolded" | "questions" | "todos" | "closeTab"> | null>(
    () =>
      shownTab && shownPlace
        ? { tab: shownTab, place: shownPlace, branchTabs, selectTab, file: fileTab, command: commandRun, pins, tabPanel, setTabPanel, strip, setStrip }
        : null,
    [shownTab, shownPlace, branchTabs, selectTab, fileTab, commandRun, pins, tabPanel, strip],
  );
  const sidebar = useMemo<ChatSidebarControl | null>(
    () => (tabs && sidebarShown ? { ...tabs, folded, toggleFolded, questions: questionsOpen, todos: hasTodos, closeTab } : null),
    [tabs, sidebarShown, folded, toggleFolded, questionsOpen, hasTodos, closeTab],
  );
  const modalSteps = useEntryMark().panel ?? 0;
  const modal = useMemo<ChatModalControl | null>(() => {
    if (!tabs || !inModal) return null;
    const show = () => openPanel(tabs.tab);
    return {
      ...tabs,
      folded: !modalOpen,
      toggleFolded: modalOpen ? closeModal : show,
      questions: false,
      todos: hasTodos,
      closeTab: closeModal,
      open: modalOpen,
      closing,
      show,
      close: closeModal,
      back: modalOpen && modalSteps > 1 ? () => stepBack() : null,
    };
  }, [tabs, inModal, modalOpen, hasTodos, closeModal, openPanel, closing, modalSteps]);

  const activePanel = !hasTabs && room && request && (isBranchPanelView(request.view) || request.view === "file") ? request.view : null;
  const value = useMemo(
    () => ({
      enabled,
      request,
      activePanel,
      room,
      large,
      sidebar,
      modal,
      openPanel,
      insteadOfShown,
      togglePanel,
      closePanel,
      setPanelPlace,
      focusPending,
      focusTaken,
      filePanel,
      setFilePanel,
      setMainColumn,
      mainColumn,
      setBranchless,
      setDefaultTab,
      reportQuestions,
      reportTodos,
      pins,
      reportPins,
      reportEmptyTabs,
    }),
    [enabled, request, activePanel, room, large, sidebar, modal, openPanel, insteadOfShown, togglePanel, closePanel, setPanelPlace, focusPending, focusTaken, filePanel, setMainColumn, mainColumn, setBranchless, setDefaultTab, reportQuestions, reportTodos, pins, reportPins, reportEmptyTabs],
  );
  return <ChatSidePanelContext.Provider value={value}>{children}</ChatSidePanelContext.Provider>;
}

/**
 * The page beside the app's sidebar (the root layout's main column), measured for the side panel's room. Where the
 * chat's sidebar shows, its end keeps the sidebar's width (`--chat-sidebar-width`, published by `ChatSidebar`), so
 * the notices under the header, and the chat, end at the sidebar's edge. `inert`: the phone's sidebar covers it.
 */
export function ChatPanelRoom({ className, inert, children }: { className?: string; inert?: boolean; children: ReactNode }) {
  const setMainColumn = useContext(ChatSidePanelContext)?.setMainColumn;
  return (
    <div ref={setMainColumn} inert={inert} className={cn("pr-[var(--chat-sidebar-width)]", className)}>
      {children}
    </div>
  );
}

export function useChatSidePanel(): ChatSidePanelContextValue {
  const value = useContext(ChatSidePanelContext);
  if (!value) throw new Error("useChatSidePanel must be used within ChatSidePanelProvider");
  return value;
}

/** The side panel where the page has it; null elsewhere, such as a file's own page. */
export function useOptionalChatSidePanel(): ChatSidePanelContextValue | null {
  return useContext(ChatSidePanelContext);
}

/** The chat's sidebar where the page shows it; null elsewhere, and below a large desktop. */
export function useChatSidebar(): ChatSidebarControl | null {
  return useContext(ChatSidePanelContext)?.sidebar ?? null;
}

/** The chat's modal, open or closed, on a phone; null elsewhere. */
export function useChatModal(): ChatModalControl | null {
  return useContext(ChatSidePanelContext)?.modal ?? null;
}

/** The chat's tabs, whichever the page has: the sidebar's on a large desktop, the modal's on a phone; else null. */
export function useChatTabs(): ChatSidebarControl | null {
  const panels = useContext(ChatSidePanelContext);
  return panels?.sidebar ?? panels?.modal ?? null;
}
