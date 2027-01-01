/**
 * The app's history: the router's (src/router.ts), which keeps a mark with every entry it writes, so that Back can
 * mean one step back in the app: to the page before, to the chat under its modal, to the page under a dialog, and from
 * the first page to the phone's sidebar.
 *
 * Going back is always the browser's own Back. Its button, its gesture (a swipe from the screen's edge) and the app's
 * own buttons therefore do the same, in a browser as in an app's web view.
 *
 * An entry's mark (`EntryMark`) says:
 *
 * - `step`: how many of the app's own entries lie beneath it. The page a document opened with has none: what the
 *   browser holds beneath that one, another site or an earlier document, is not a step in the app. `from`: the address
 *   of the one right beneath, where Back leads. `alone`: on a first page that has nothing at all beneath it, where the
 *   browser's gesture has nowhere to go (sidebar-edge.tsx).
 * - `sidebar`: its screen is the phone's sidebar (`showSidebar`), which is always the first entry, at the app's home
 *   address. `fromSidebar`: it was opened from there, so Back leads there. `pageFromSidebar`: it belongs to what covers a page
 *   from which Back leads there, a dialog or the chat's modal. That page's button looks the same under it.
 * - `panel`: how many steps the chat's modal took on a phone (chat-side-panel.tsx). `under`: the step it lies over, where
 *   its Close goes back to, past all of them.
 * - `layer`: how many of the entries at the top, this one included, belong to a dialog or a sheet over the page or to a
 *   form in it (`openLayer`). Each has the page's own address: going back from it closes what it belongs to and leaves the
 *   page as it is. A step of the chat's modal has none, also where it lies over a form in the chat.
 *
 * What lies over a page has an entry only while it is open: closed by its own button, its entry goes (`dropEntries`),
 * and a page opened from it takes its entry, so that Back never stops at a dialog that is gone.
 *
 * In the iPhone app with a sidebar of its own (phone/sidebar-view.ts) the sidebar has no entry. A page opened from it is a
 * first page, from which Back leads to the sidebar, which the app shows over it (`openFirstPage`, `showSidebar`). In the
 * sidebar's own view nothing has an entry: a dialog there closes with its buttons, or with the swipe the app tells of.
 */
import type { RouterHistory } from "@richie-router/react";
import { appHasSidebar, isAppSidebar, phone, tellApp } from "@/app/phone/bridge";
import { APP_ROUTE_PATHS } from "@/app/route-paths";

export type EntryMark = {
  readonly step: number;
  readonly from?: string;
  readonly alone?: boolean;
  readonly sidebar?: boolean;
  /** The page the sidebar took the entry of, to give it back (`leaveSidebar`). */
  readonly over?: string;
  readonly fromSidebar?: boolean;
  readonly pageFromSidebar?: boolean;
  readonly panel?: number;
  readonly under?: number;
  readonly layer?: number;
};

/** The mark's key in the entry's state, beside what the page keeps there. */
const MARK_KEY = "ottiEntry";
const FIRST_ENTRY: EntryMark = { step: 0 };
/** A step that never arrives (nothing beneath, a blocked traversal) is given up after this long. */
const STEP_TIMEOUT_MS = 1_000;
/** How long nothing animates after the browser moved through the history by itself. */
const INSTANT_MS = 400;
/** A dialog that Back asked to close and that stayed open (it asks first, it is busy) has its entry again by then. */
const REOPEN_MS = 120;

const inBrowser = typeof window !== "undefined";

function markOf(state: unknown): EntryMark {
  if (typeof state !== "object" || state === null) return FIRST_ENTRY;
  const mark = (state as Record<string, unknown>)[MARK_KEY];
  return typeof mark === "object" && mark !== null && typeof (mark as EntryMark).step === "number" ? (mark as EntryMark) : FIRST_ENTRY;
}

/** What the page itself keeps in the entry's state. */
function pageState(state: unknown): Record<string, unknown> {
  if (typeof state !== "object" || state === null) return {};
  const { [MARK_KEY]: _mark, ...rest } = state as Record<string, unknown>;
  return rest;
}

/** Whether Back leads to the phone's sidebar from the page itself, whatever covers it. */
export const pageLeadsToSidebar = ({ step, fromSidebar, pageFromSidebar }: EntryMark): boolean => step === 0 || fromSidebar === true || pageFromSidebar === true;
const overPage = (mark: EntryMark) => (pageLeadsToSidebar(mark) ? { pageFromSidebar: true } : {});

const addressOf = ({ pathname, search, hash }: { pathname: string; search: string; hash: string }) => `${pathname}${search}${hash}`;
const here = () => addressOf(window.location);

const isMarked = (state: unknown) => typeof state === "object" && state !== null && MARK_KEY in state;

let current: EntryMark = inBrowser ? markOf(window.history.state) : FIRST_ENTRY;
/** The router, once it runs. */
const followers = new Set<() => void>();
/** Who reads the marks (`useEntryMark`). */
const readers = new Set<() => void>();
/** The address the router was last told. */
let told = inBrowser ? here() : "/";

function announce() {
  for (const reader of [...readers]) reader();
}

function tellRouter() {
  told = here();
  for (const follower of [...followers]) follower();
}

function write(how: "push" | "replace", href: string, state: unknown, mark: EntryMark) {
  const next = { ...pageState(state), [MARK_KEY]: mark };
  if (how === "push") window.history.pushState(next, "", href);
  else window.history.replaceState(next, "", href);
  current = mark;
}

/* ---------- Steps ---------- */

/** The app's own step under way: `entries` that are gone, which nobody asked to leave. What the app writes meanwhile
 * waits for it (`whenSettled`), since a step counts from the entry that is current when the browser takes it. */
let dropping: number | null = null;
let waiting: (() => void)[] = [];
/** A step a button of the app takes: its change animates, the browser's own doesn't. */
let stepping: number | null = null;

function whenSettled(change: () => void) {
  if (dropping === null) change();
  else waiting.push(change);
}

function dropEntries(entries: number) {
  dropping = window.setTimeout(settle, STEP_TIMEOUT_MS);
  window.history.go(-entries);
}

function settle() {
  if (dropping === null) return;
  window.clearTimeout(dropping);
  dropping = null;
  arrive();
  const changes = waiting;
  waiting = [];
  for (const change of changes) whenSettled(change);
  if (dropping !== null) return;
  announce();
  if (here() !== told) tellRouter();
}

/** Goes `steps` entries back for a button of the app. */
export function stepBack(steps = 1) {
  takeStep(-steps);
}

/** Goes one entry forward again, for a button of the desktop app. */
export function stepForward() {
  takeStep(1);
}

/** Whether an entry of this page's own lies above, where Forward leads. Only the Navigation API says so, which the desktop
 * app's Chromium has; where there is none, nothing does. */
export const canStepForward = () => inBrowser && (window as { navigation?: { readonly canGoForward: boolean } }).navigation?.canGoForward === true;

function takeStep(entries: number) {
  if (stepping !== null) return;
  stepping = window.setTimeout(() => {
    stepping = null;
    bringsSidebar = false;
  }, STEP_TIMEOUT_MS);
  window.history.go(entries);
}

/** What the page under a dialog changed its address to meanwhile, which its own entry gets once the dialog's is gone. */
let moved: { step: number; href: string; state: unknown } | null = null;

/** The browser is at another entry: read its mark, and give the page the address it moved to under a dialog. An entry
 * without a mark is one the browser made itself, for a link to a fragment of the page: a step above the last. */
function arrive() {
  if (!isMarked(window.history.state)) write("replace", here(), window.history.state, { step: current.step + 1 });
  current = markOf(window.history.state);
  if (!moved || current.layer) return;
  const { step, href, state } = moved;
  moved = null;
  if (step === current.step) write("replace", href, state, current);
}

/** The browser moved through the history by itself (its gesture slid the page away already, its button is no gesture
 * at all): what changes with it shows at once. */
let instantTimer = 0;
function showAtOnce() {
  const root = document.documentElement;
  root.setAttribute("data-instant", "");
  window.clearTimeout(instantTimer);
  instantTimer = window.setTimeout(() => root.removeAttribute("data-instant"), INSTANT_MS);
}

/** Where the next step arrives is the sidebar's place (`showSidebar`), whatever page the first entry holds. */
let bringsSidebar = false;

function onPopState(event: PopStateEvent) {
  if (!followers.size) return;
  // The app's own event, after it changed the address: only for the router to follow.
  if (!event.isTrusted) {
    current = markOf(window.history.state);
    tellRouter();
    return;
  }
  if (dropping !== null) return settle();
  if (stepping === null) showAtOnce();
  else {
    window.clearTimeout(stepping);
    stepping = null;
  }
  arrive();
  if (bringsSidebar) {
    bringsSidebar = false;
    if (!current.sidebar) takeForSidebar();
  }
  sidebarComing = false;
  closeLayersAbove(current.step);
  // The entry of a dialog that is gone: past it, to the page it lay over.
  const gone = goneEntries();
  if (gone > 0) return dropEntries(gone);
  announce();
  tellRouter();
}

if (inBrowser) window.addEventListener("popstate", onPopState);

/* ---------- Pages ---------- */

export const appHistory: RouterHistory = {
  get location() {
    return {
      href: here(),
      pathname: window.location.pathname,
      search: window.location.search,
      hash: window.location.hash,
      state: window.history.state,
    };
  },
  listen(follower) {
    followers.add(follower);
    if (!isMarked(window.history.state)) write("replace", here(), window.history.state, { ...current, ...(window.history.length === 1 ? { alone: true } : {}) });
    // A document opened (reloaded) at a dialog's entry has no dialog.
    if (current.layer && dropping === null && !layers.length) dropEntries(current.layer);
    return () => followers.delete(follower);
  },
  /** Another page, one step above this one. Opened from a dialog, it takes the dialog's entry. The page shown already is
   * no step, as a link to it is none in a browser. */
  push(href, state) {
    const waits = dropping !== null;
    whenSettled(() => {
      const dialogs = current.layer ?? 0;
      layers.length = 0;
      sidebarComing = false;
      if (addressOf(new URL(href, window.location.href)) === here()) {
        if (dialogs) dropEntries(dialogs);
        else write("replace", href, state, current);
        return;
      }
      moved = null;
      // From now on the sidebar's way forward is the page opened from it, not the one it took the entry of.
      if (!dialogs && current.over) {
        const { over: _over, ...mark } = current;
        write("replace", here(), window.history.state, mark);
      }
      write(dialogs ? "replace" : "push", href, state, {
        step: current.step + (dialogs ? 0 : 1),
        from: here(),
        ...(current.sidebar ? { fromSidebar: true } : {}),
      });
      told = here();
      announce();
      if (waits) tellRouter();
    });
  },
  /** The page's address, in place: it stays the step it is. A page redirected from the sidebar's place is a page. */
  replace(href, state) {
    const waits = dropping !== null;
    whenSettled(() => {
      if (current.layer) moved = { step: current.step - current.layer, href, state };
      const { sidebar: _sidebar, over: _over, ...mark } = current;
      write("replace", href, state, mark);
      told = here();
      announce();
      if (waits) tellRouter();
    });
  },
};

/** A page opened from the app's own sidebar: a first page again, whatever lies beneath it. The page shown already stays as it
 * is. */
export function openFirstPage(href: string, state: unknown) {
  whenSettled(() => {
    if (addressOf(new URL(href, window.location.href)) === here()) return;
    layers.length = 0;
    moved = null;
    write("push", href, state, { step: 0, fromSidebar: true });
    announce();
    tellRouter();
  });
}

/** Changes the address of the page shown, in place, with what it keeps in the entry's state. The router follows once
 * it is told (`replaceAddress`, replace-address.ts). */
export function rewriteAddress(href: string) {
  whenSettled(() => {
    const state = window.history.state;
    if (current.layer) moved = { step: current.step - current.layer, href, state };
    write("replace", href, state, current);
  });
}

/** A step of the chat's modal: its address, one step above what shows now. */
export function pushPanelAddress(href: string) {
  whenSettled(() => {
    const { fromSidebar: _fromSidebar, layer: _layer, ...mark } = current;
    const { step, panel = 0, under = step } = current;
    write("push", href, null, { ...mark, ...overPage(current), step: step + 1, from: here(), panel: panel + 1, under });
    announce();
    tellRouter();
  });
}

/** Back past all of the chat's modal, and past what lies over it. False where nothing of it lies beneath: the address
 * opened it. */
export function leavePanel(): boolean {
  if (current.under === undefined) return false;
  stepBack(current.step - current.under);
  return true;
}

/* ---------- What lies over a page ---------- */

export type Layer = {
  /** Asks it to close, for Back. */
  close: () => void;
  /** Whether it is still open: it may ask first, or be busy. */
  isOpen: () => boolean;
  /** It covers the page (a dialog, a sheet), as a form that opened in the page doesn't. */
  covers?: boolean;
};

/** The open ones, each with the step of its entry once it has one. */
const layers: { readonly layer: Layer; step: number | null }[] = [];
let reconcileTimer = 0;

/** Whether what opens over the page is this history's to close: dialogs elsewhere (another app of the bundle) leave it alone. */
export const hasAppHistory = () => followers.size > 0 || isAppSidebar;

/** How many of the entries at the top belong to a layer that is gone. */
function goneEntries(): number {
  let gone = 0;
  while (gone < (current.layer ?? 0) && !layers.some(({ step }) => step === current.step - gone)) gone += 1;
  return gone;
}

/** Gives each open layer an entry, and takes the entries at the top whose layer is gone. One that opens as another closes
 * (a menu's dialog) takes over its entry. The entry of one that closed under something else, a form under the chat's
 * modal, stays for now: going back to it goes past it. */
function reconcile() {
  whenSettled(() => {
    let gone = goneEntries();
    for (const open of layers) {
      if (open.step !== null) continue;
      if (gone > 0) {
        gone -= 1;
        open.step = current.step - gone;
        continue;
      }
      const { fromSidebar: _fromSidebar, pageFromSidebar: _pageFromSidebar, ...mark } = current;
      // Over a form in the page Back closes that first, and the page's button says so.
      write("push", here(), window.history.state, { ...mark, ...(open.layer.covers ? overPage(current) : {}), step: current.step + 1, layer: (current.layer ?? 0) + 1 });
      open.step = current.step;
      announce();
    }
    if (gone > 0) dropEntries(gone);
  });
}

function reconcileSoon() {
  window.clearTimeout(reconcileTimer);
  reconcileTimer = window.setTimeout(reconcile, 0);
}

/** A dialog or a sheet opened over the page, or a form in it: Back closes it. Returns what to call once it is closed. */
export function openLayer(layer: Layer): () => void {
  const open: (typeof layers)[number] = { layer, step: null };
  layers.push(open);
  if (isAppSidebar) announce();
  else reconcile();
  return () => {
    const index = layers.indexOf(open);
    if (index < 0) return;
    layers.splice(index, 1);
    if (isAppSidebar) announce();
    else reconcileSoon();
  };
}

/** Closes what lies on top, for one step back where nothing has an entry. */
export const closeTopLayer = () => layers.at(-1)?.layer.close();

/** Whether a dialog or a sheet covers the page. */
export const pageCovered = () => layers.some(({ layer }) => layer.covers);

/** Closes the dialogs and the sheets over the page, for a link followed in one of them: the page it leads to can be the one
 * under them (a link to a message of the chat shown), which they would go on covering. A form in the page stays open. */
export function uncoverPage() {
  for (const { layer } of [...layers].reverse()) if (layer.covers) layer.close();
}

/** The browser went back to `kept`: what has its entry above it closes. */
function closeLayersAbove(kept: number) {
  const closed = layers.filter(({ step }) => step !== null && step > kept);
  if (!closed.length) return;
  layers.splice(0, layers.length, ...layers.filter((open) => !closed.includes(open)));
  for (const { layer } of closed.reverse()) layer.close();
  window.setTimeout(() => {
    const stayed = closed.filter((open) => open.layer.isOpen() && !layers.includes(open)).reverse();
    if (!stayed.length) return;
    for (const open of stayed) open.step = null;
    layers.push(...stayed);
    reconcile();
  }, REOPEN_MS);
}

/**
 * The page shown keeps its own place, as a chat does: it follows its end while its agent writes, also under a dialog or its
 * modal, and a message edited in it can be scrolled away from. Going back to it from such a step, the browser would scroll
 * it to where it was as the step was taken. Entries take this over from the one they were pushed from; the page that comes
 * after it is scrolled by the browser again. Returns what to call then.
 */
export function keepOwnPlace(): () => void {
  window.history.scrollRestoration = "manual";
  return () => {
    window.history.scrollRestoration = "auto";
  };
}

/* ---------- The phone's sidebar ---------- */

/** The sidebar slides over the page it takes the place of; the page goes once it is covered. */
export const SIDEBAR_SLIDE_MS = 200;
/** The sidebar is on its way: it shows already, and its entry follows. */
let sidebarComing = false;
let sidebarTimer = 0;

/** The app's own sidebar covers the page. */
let appSidebarShown = false;

/** Whether the sidebar is the screen of this document: never the page's, where the app has a sidebar of its own. */
export const sidebarShown = () => (isAppSidebar ? appSidebarShown : sidebarComing || current.sidebar === true);

/** Whether the app's own sidebar covers the page. */
export const appSidebarCovers = () => appSidebarShown;

/** The app opened its sidebar, or closed it. */
export function setAppSidebarShown(shown: boolean) {
  if (shown === appSidebarShown) return;
  appSidebarShown = shown;
  announce();
}

/** The first entry becomes the sidebar's, at the app's home address. `gone`: the page there is none to give it back to. */
function takeForSidebar(gone = false) {
  const { step, alone } = current;
  write("replace", "/", null, { step, ...(alone ? { alone } : {}), sidebar: true, ...(gone ? {} : { over: here() }) });
}

/**
 * Shows the phone's sidebar: back to it where it lies beneath, however many steps, else in the place of the document's
 * first page. `slid`: a finger pulled it all the way already. `gone`: the page shown is none to come back to.
 */
export function showSidebar({ slid = false, gone = false }: { slid?: boolean; gone?: boolean } = {}) {
  // The app's own sidebar opens over the page. New chat takes the place of one that is none to come back to.
  if (appHasSidebar || isAppSidebar) {
    if (gone && appHasSidebar) openFirstPage(APP_ROUTE_PATHS.newChat, null);
    else if (gone) tellApp(phone?.openPage?.(APP_ROUTE_PATHS.newChat, { stay: true }));
    tellApp(phone?.showSidebar?.());
    return;
  }
  whenSettled(() => {
    if (sidebarShown()) return;
    window.clearTimeout(sidebarTimer);
    const covered = slid ? 0 : SIDEBAR_SLIDE_MS + 40;
    if (current.step === 0) {
      takeForSidebar(gone);
      announce();
      sidebarTimer = window.setTimeout(() => {
        if (current.sidebar && here() !== told) tellRouter();
      }, covered);
      return;
    }
    sidebarComing = true;
    announce();
    sidebarTimer = window.setTimeout(() => whenSettled(arriveAtSidebar), covered);
  });
}

/** The sidebar covers the page: its entry becomes the current one. */
function arriveAtSidebar() {
  // A page opened meanwhile, or the browser went back by itself.
  if (!sidebarComing) return;
  if (current.step > 0) {
    bringsSidebar = true;
    stepBack(current.step);
    return;
  }
  sidebarComing = false;
  if (!current.sidebar) takeForSidebar();
  announce();
  tellRouter();
}

/** One step back: the page before, or the sidebar. `gone`: the page shown is none to come back to. */
export function goBack({ gone = false }: { gone?: boolean } = {}) {
  if (current.step === 0 || current.fromSidebar) showSidebar({ gone });
  else stepBack();
}

/** The page shown is gone (its chat was deleted): one step back from it, past what lies over it. */
export function leavePage() {
  if (isAppSidebar) return showSidebar({ gone: true });
  whenSettled(() => {
    const dialogs = current.layer ?? 0;
    layers.length = 0;
    if (dialogs) dropEntries(dialogs);
    whenSettled(() => goBack({ gone: true }));
  });
}

/** From the sidebar back to where the person was (Escape): the page it took the place of, else the one they came from. */
export function leaveSidebar() {
  if (isAppSidebar) return tellApp(phone?.hideSidebar?.());
  if (!current.sidebar) return;
  if (current.over) {
    appHistory.replace(current.over, null);
    tellRouter();
  } else {
    window.history.forward();
  }
}

/* ---------- Reading it ---------- */

export const entryMark = () => current;

export function subscribeEntry(reader: () => void): () => void {
  readers.add(reader);
  return () => {
    readers.delete(reader);
  };
}
