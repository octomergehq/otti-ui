/**
 * Stale-tab reload.
 *
 * An open tab keeps running the bundle it loaded. Every web process serves the
 * build label of its own bundle at `FRONTEND_REVISION_PATH`; a tab compares
 * that with the label compiled into it. A label changes with every source
 * revision without naming it; this module calls it the tab's or the server's
 * revision. Once they differ, the tab shows a quiet notice and reloads itself
 * at the next safe point:
 *
 * - nothing holds the page: no response in progress in the open chat, no send
 *   or upload in flight, no unsaved edits, no reader scrolled back through a
 *   conversation (`holdReload`);
 * - the person has not typed, clicked, scrolled or entered shell input for a
 *   few seconds;
 * - no dialog, menu or list popup is open, and focus is not in a field whose
 *   text a reload would lose (persisted fields are marked `data-reload-safe`);
 * - the browser is online.
 *
 * Otherwise it waits and checks again. The reload keeps the route and the
 * scroll position (reload-scroll.ts); drafts, pending sends and the shell's
 * saved id come back through their own storage.
 *
 * A restore of the database reloads a tab in the same way: the document names
 * the newest restore its web process found when it started (an opaque label in
 * its `r5d-restore` meta), and `FRONTEND_REVISION_PATH` names it too. Every
 * restore restarts web, so once a tab's label and the server's differ, what the
 * tab holds (its conversations' revisions, status and queue versions, which it
 * never takes back, and its change-feed fingerprints) describes work that the
 * restore took back.
 *
 * A failed dynamic import, or a same-origin script or stylesheet that does not
 * load (after a new release the new generation does not serve the old bundle's
 * hashed assets), reloads once as soon as nothing holds the page, and only
 * after the server has answered. Both kinds of reload are guarded against
 * loops: a reload that comes back with the same bundle does not repeat by
 * itself; the notice still offers it.
 *
 * A page that leaves for another address stops what it still loads, in Safari
 * as soon as it starts to leave. Nothing is missing then, and a reload would
 * keep the person here: a page that sends them on holds `leaving` meanwhile.
 *
 * There is no service worker and no retained-asset scheme: reloading at a safe
 * point is the declared strategy.
 */

import { FRONTEND_REVISION_PATH, RESTORE_META_NAME, type FrontendRevisionAnswer } from "../../shared/frontend-revision";

declare const __R5D_BUILD_LABEL__: string | undefined;

/** Work in the page that an automatic reload must not interrupt. */
export type ReloadHoldReason = "responding" | "sending" | "uploading" | "unsaved" | "reading" | "leaving";
/** Why an automatic reload is waiting. */
export type ReloadBlocker = ReloadHoldReason | "input" | "dialog" | "editing" | "offline";

export type FrontendReleaseState =
  | { status: "current" }
  | {
      status: "available";
      /** The revision the server now serves when it differs from this bundle's; null when only an asset failed to
       * load or the database was restored. */
      revision: string | null;
      /** The database was restored from a backup since this page loaded. */
      restored: boolean;
      /** Whether the tab reloads by itself once nothing blocks it (false after a guarded loop). */
      automatic: boolean;
      blockedBy: ReloadBlocker[];
    };

/** Holds and recent input, shared by every component of the page. */
export class ReloadGuard {
  private readonly holds = new Map<symbol, ReloadHoldReason>();
  private readonly listeners = new Set<() => void>();
  private lastInput = Number.NEGATIVE_INFINITY;

  constructor(private readonly now: () => number = () => Date.now()) {}

  /** Keep automatic reloads away until the returned release is called. */
  hold(reason: ReloadHoldReason): () => void {
    const key = Symbol(reason);
    this.holds.set(key, reason);
    this.changed();
    return () => {
      if (this.holds.delete(key)) this.changed();
    };
  }

  /** The person just interacted with the page. */
  noteInput() {
    this.lastInput = this.now();
  }

  get lastInputAt() {
    return this.lastInput;
  }

  reasons(): ReloadHoldReason[] {
    return [...new Set(this.holds.values())];
  }

  onChange(listener: () => void) {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  }

  private changed() {
    for (const listener of this.listeners) listener();
  }
}

export const reloadGuard = new ReloadGuard();
export const holdReload = (reason: ReloadHoldReason) => reloadGuard.hold(reason);
/** Input that the window-level listeners may not see (for example a terminal's own input handling). */
export const noteReloadActivity = () => reloadGuard.noteInput();

export type ReleaseClock = {
  now(): number;
  setTimeout(callback: () => void, ms: number): unknown;
  clearTimeout(handle: unknown): void;
};
const systemClock: ReleaseClock = {
  now: () => Date.now(),
  setTimeout: (callback, ms) => setTimeout(callback, ms),
  clearTimeout: (handle) => clearTimeout(handle as ReturnType<typeof setTimeout>),
};

export type FrontendReleaseTimings = {
  /** How often an open tab asks which revision is live. */
  pollMs: number;
  /** Input this recent defers an automatic reload. */
  quietMs: number;
  /** While a reload waits, how often the safe point is checked again. */
  recheckMs: number;
  /** A guarded reload does not repeat by itself within this window. */
  loopGuardMs: number;
};
export const DEFAULT_FRONTEND_RELEASE_TIMINGS: FrontendReleaseTimings = {
  pollMs: 30_000,
  quietMs: 5_000,
  recheckMs: 1_000,
  loopGuardMs: 10 * 60_000,
};

export type FrontendReleaseOptions = Partial<FrontendReleaseTimings> & {
  compiledRevision: string;
  /** The restore label the document was served with (its `r5d-restore` meta); null before any restore. */
  documentRestore?: string | null;
  /** The live revision and restore label, or null when the server did not answer. A server from before restores
   * were told answers no `restore`. */
  fetchRevision: () => Promise<{ revision: string; restore?: string | null } | null>;
  reload: () => void;
  /** Runs right before an automatic or requested reload (scroll is saved here). */
  beforeReload?: () => void;
  /** Survives the reload; holds the loop guards. */
  storage?: Pick<Storage, "getItem" | "setItem" | "removeItem">;
  guard?: ReloadGuard;
  /** Page facts outside the hold registry: dialogs, focus, connectivity. */
  pageBlocker?: () => ReloadBlocker | null;
  clock?: ReleaseClock;
};

const VERSION_RELOAD_KEY = "r5d:frontend-release:reload";
const ASSET_RELOAD_KEY = "r5d:frontend-release:asset-reload";
/** Focus, visibility and connectivity checks are at most this frequent. */
const EVENT_CHECK_INTERVAL_MS = 5_000;
/** A reload that has not replaced the page by then was cancelled (a "Leave site?" prompt). */
const RELOAD_CANCELLED_AFTER_MS = 10_000;

function readRecord<T>(storage: FrontendReleaseOptions["storage"], key: string): T | null {
  try {
    const value = JSON.parse(storage?.getItem(key) ?? "null");
    return value && typeof value === "object" && typeof value.at === "number" ? (value as T) : null;
  } catch {
    return null;
  }
}

function writeRecord(storage: FrontendReleaseOptions["storage"], key: string, value: unknown) {
  try {
    storage?.setItem(key, JSON.stringify(value));
  } catch {
    // Without storage the guard only lasts for this page; the reload still happens.
  }
}

export class FrontendRelease {
  private readonly options: FrontendReleaseOptions;
  private readonly timings: FrontendReleaseTimings;
  private readonly clock: ReleaseClock;
  private readonly guard: ReloadGuard;
  private readonly listeners = new Set<(state: FrontendReleaseState) => void>();
  private state: FrontendReleaseState = { status: "current" };
  /** The server's revision when it differs from this bundle's. */
  private observed: string | null = null;
  /** The server's restore label differs from the document's: the database was restored since the page loaded. */
  private restored = false;
  /** What the server serves, its revision and restore label: the target of a reload. */
  private target: string | null = null;
  /** A target whose automatic reload already came back with this bundle, until the guard expires. */
  private suppressed: { target: string; until: number } | null = null;
  /** An asset of this bundle failed to load. */
  private assetFailed = false;
  /** Whether the last revision request was answered. */
  private reachable = false;
  private started = false;
  private reloading = false;
  private checking = false;
  private lastCheckAt = Number.NEGATIVE_INFINITY;
  private pollTimer: unknown;
  private recheckTimer: unknown;
  private unsubscribeGuard?: () => void;

  constructor(options: FrontendReleaseOptions) {
    this.options = options;
    const defaults = DEFAULT_FRONTEND_RELEASE_TIMINGS;
    this.timings = {
      pollMs: options.pollMs ?? defaults.pollMs,
      quietMs: options.quietMs ?? defaults.quietMs,
      recheckMs: options.recheckMs ?? defaults.recheckMs,
      loopGuardMs: options.loopGuardMs ?? defaults.loopGuardMs,
    };
    this.clock = options.clock ?? systemClock;
    this.guard = options.guard ?? reloadGuard;
    const previous = readRecord<{ from: string; to: string; at: number }>(options.storage, VERSION_RELOAD_KEY);
    if (previous) {
      // The previous automatic reload asked for `to` and still got this bundle and document
      // (a cache, or a request that reached the old generation): do not loop.
      if (previous.from === this.identity && this.clock.now() - previous.at < this.timings.loopGuardMs)
        this.suppressed = { target: previous.to, until: previous.at + this.timings.loopGuardMs };
      else options.storage?.removeItem(VERSION_RELOAD_KEY);
    }
  }

  get compiledRevision() {
    return this.options.compiledRevision;
  }

  /** This page's revision and restore label, as a reload's record names them. */
  private get identity() {
    return `${this.options.compiledRevision}\n${this.options.documentRestore ?? ""}`;
  }

  getState(): FrontendReleaseState {
    return this.state;
  }

  subscribe(listener: (state: FrontendReleaseState) => void) {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  }

  start() {
    if (this.started) return;
    this.started = true;
    this.unsubscribeGuard = this.guard.onChange(() => this.evaluate());
    this.schedulePoll();
  }

  stop() {
    this.started = false;
    this.unsubscribeGuard?.();
    this.clock.clearTimeout(this.pollTimer);
    this.clock.clearTimeout(this.recheckTimer);
  }

  /** Ask again soon: the tab regained focus or visibility, or came back online. */
  checkSoon() {
    if (this.clock.now() - this.lastCheckAt < EVENT_CHECK_INTERVAL_MS) return;
    void this.check();
  }

  /** Ask the server which revision is live, then act on the answer. */
  async check() {
    if (!this.started || this.checking || this.reloading) return;
    this.checking = true;
    this.lastCheckAt = this.clock.now();
    this.clock.clearTimeout(this.pollTimer);
    try {
      let answer: Awaited<ReturnType<FrontendReleaseOptions["fetchRevision"]>> = null;
      try {
        answer = await this.options.fetchRevision();
      } catch {
        answer = null;
      }
      this.reachable = answer !== null;
      if (answer !== null) {
        this.observed = answer.revision === this.options.compiledRevision ? null : answer.revision;
        // A server that names no restore (from before restores were told) has none to compare.
        this.restored = answer.restore !== undefined && answer.restore !== (this.options.documentRestore ?? null);
        this.target = `${answer.revision}\n${answer.restore ?? ""}`;
      }
    } finally {
      this.checking = false;
    }
    this.evaluate();
    this.schedulePoll();
  }

  /** A dynamic import, script or stylesheet of this bundle failed to load. */
  assetLoadFailed() {
    if (this.assetFailed || this.guard.reasons().includes("leaving")) return;
    this.assetFailed = true;
    // Reload only once the server answers: reloading while it is unreachable
    // would replace the page with the browser's error page.
    void this.check();
  }

  /** The person asked for the reload. */
  reloadNow() {
    this.performReload(this.changed ? "version" : "asset");
  }

  /** The server serves another revision, or the database was restored since the page loaded. */
  private get changed() {
    return this.observed !== null || this.restored;
  }

  private blockers(waitForQuiet: boolean): ReloadBlocker[] {
    const blockers: ReloadBlocker[] = this.guard.reasons();
    const page = this.options.pageBlocker?.() ?? null;
    if (page === "offline") blockers.push(page);
    if (!waitForQuiet) return blockers;
    if (this.clock.now() - this.guard.lastInputAt < this.timings.quietMs) blockers.push("input");
    if (page && page !== "offline") blockers.push(page);
    return blockers;
  }

  private assetReloadAllowed() {
    const previous = readRecord<{ revision: string; at: number }>(this.options.storage, ASSET_RELOAD_KEY);
    return !previous || previous.revision !== this.options.compiledRevision || this.clock.now() - previous.at >= this.timings.loopGuardMs;
  }

  private evaluate() {
    if (!this.started || this.reloading) return;
    this.clock.clearTimeout(this.recheckTimer);
    if (!this.changed && !this.assetFailed) return this.publish({ status: "current" });
    // A failed asset leaves part of the page broken, usually right after the
    // person navigated: it waits only for work in flight, not for a pause.
    const assetAutomatic = this.assetFailed && this.reachable && this.assetReloadAllowed();
    const suppressed = this.suppressed !== null && this.target === this.suppressed.target && this.clock.now() < this.suppressed.until;
    const versionAutomatic = this.changed && !suppressed;
    const kind = assetAutomatic ? "asset" : "version";
    const automatic = assetAutomatic || versionAutomatic;
    const blockedBy = this.blockers(kind === "version");
    this.publish({ status: "available", revision: this.observed, restored: this.restored, automatic, blockedBy });
    if (!automatic) return;
    if (blockedBy.length === 0) return this.performReload(kind);
    this.recheckTimer = this.clock.setTimeout(() => this.evaluate(), this.timings.recheckMs);
  }

  private performReload(kind: "version" | "asset") {
    if (this.reloading) return;
    this.reloading = true;
    this.clock.clearTimeout(this.pollTimer);
    this.clock.clearTimeout(this.recheckTimer);
    const at = this.clock.now();
    if (kind === "version" && this.changed && this.target !== null) writeRecord(this.options.storage, VERSION_RELOAD_KEY, { from: this.identity, to: this.target, at });
    if (kind === "asset") writeRecord(this.options.storage, ASSET_RELOAD_KEY, { revision: this.options.compiledRevision, at });
    try {
      this.options.beforeReload?.();
    } finally {
      this.options.reload();
    }
    // Still here: the person stayed at a "Leave site?" prompt. Keep watching,
    // but do not ask again by itself before the loop guard expires; the notice
    // still offers the reload.
    this.recheckTimer = this.clock.setTimeout(() => {
      this.reloading = false;
      if (this.changed && this.target !== null) this.suppressed = { target: this.target, until: at + this.timings.loopGuardMs };
      this.evaluate();
      this.schedulePoll();
    }, RELOAD_CANCELLED_AFTER_MS);
  }

  private schedulePoll() {
    if (!this.started || this.reloading) return;
    this.clock.clearTimeout(this.pollTimer);
    this.pollTimer = this.clock.setTimeout(() => void this.check(), this.timings.pollMs);
  }

  private publish(next: FrontendReleaseState) {
    if (JSON.stringify(next) === JSON.stringify(this.state)) return;
    this.state = next;
    for (const listener of this.listeners) listener(next);
  }
}

const DYNAMIC_IMPORT_FAILURE =
  /Failed to fetch dynamically imported module|error loading dynamically imported module|Importing a module script failed|Unable to preload CSS|Loading (?:CSS )?chunk \S+ failed/i;

function sameOrigin(url: string) {
  try {
    return new URL(url, location.href).origin === location.origin;
  } catch {
    return false;
  }
}

/** A same-origin script or stylesheet element whose load failed. */
function isFailedAssetElement(target: unknown) {
  if (typeof HTMLScriptElement !== "undefined" && target instanceof HTMLScriptElement) return !!target.src && sameOrigin(target.src);
  if (typeof HTMLLinkElement !== "undefined" && target instanceof HTMLLinkElement)
    return /(?:^|\s)(?:stylesheet|modulepreload)(?:\s|$)/i.test(target.rel) && sameOrigin(target.href);
  return false;
}

/** Whether an error says that part of this bundle could not be loaded. */
export function isAssetLoadError(error: unknown): boolean {
  if (error instanceof Error) return error.name === "ChunkLoadError" || DYNAMIC_IMPORT_FAILURE.test(error.message);
  // Script loaders reject with the element's error event.
  if (typeof Event !== "undefined" && error instanceof Event) return isFailedAssetElement(error.target);
  return false;
}

function isEditableElement(element: Element | null): boolean {
  if (!element) return false;
  if (element instanceof HTMLTextAreaElement) return !element.readOnly && !element.disabled;
  if (element instanceof HTMLInputElement)
    return !element.readOnly && !element.disabled && !["button", "checkbox", "radio", "submit", "reset", "range", "color", "file", "image", "hidden"].includes(element.type);
  return element instanceof HTMLElement && element.isContentEditable;
}

const POPUP = '[role="dialog"], [role="alertdialog"], [role="menu"], [role="listbox"]';

/** Page facts that make now a bad moment for an automatic reload. */
export function documentReloadBlocker(): ReloadBlocker | null {
  if (typeof navigator !== "undefined" && navigator.onLine === false) return "offline";
  // Editors keep hidden popups in the DOM; only a rendered one is open.
  for (const popup of document.querySelectorAll(POPUP)) if (popup.getClientRects().length > 0) return "dialog";
  const focused = document.activeElement;
  if (isEditableElement(focused) && !focused!.closest("[data-reload-safe]")) return "editing";
  return null;
}

async function fetchLiveRevision(): Promise<{ revision: string; restore?: string | null } | null> {
  try {
    const response = await fetch(FRONTEND_REVISION_PATH, { cache: "no-store", credentials: "same-origin" });
    if (!response.ok) return null;
    const body = (await response.json()) as Partial<FrontendRevisionAnswer>;
    if (typeof body.revision !== "string" || !body.revision) return null;
    return { revision: body.revision, ...(typeof body.restore === "string" || body.restore === null ? { restore: body.restore } : {}) };
  } catch {
    return null;
  }
}

/** The restore label this document was served with; null before any restore, and in a document without one. */
function documentRestore(): string | null {
  if (typeof document === "undefined") return null;
  return document.querySelector(`meta[name="${RESTORE_META_NAME}"]`)?.getAttribute("content") || null;
}

const compiledRevision = typeof __R5D_BUILD_LABEL__ === "string" ? __R5D_BUILD_LABEL__ : null;
let instance: FrontendRelease | null = null;

/** This page's release watch; null in development builds, which carry no revision. */
export function frontendRelease(): FrontendRelease | null {
  return instance;
}

/**
 * Start watching for a new release in this tab. Idempotent. Production builds
 * only: a build without a compiled revision (development, most test fixtures)
 * never polls and never reloads.
 */
export function startFrontendRelease(
  options: Partial<FrontendReleaseTimings> & { beforeReload?: () => void } = {},
): FrontendRelease | null {
  if (instance || !compiledRevision || typeof window === "undefined") return instance;
  const release = new FrontendRelease({
    ...options,
    compiledRevision,
    documentRestore: documentRestore(),
    fetchRevision: fetchLiveRevision,
    reload: () => location.reload(),
    storage: typeof sessionStorage === "undefined" ? undefined : sessionStorage,
    pageBlocker: documentReloadBlocker,
  });
  instance = release;
  const input = () => reloadGuard.noteInput();
  for (const type of ["keydown", "pointerdown", "wheel", "touchstart", "paste", "input", "compositionstart"])
    window.addEventListener(type, input, { capture: true, passive: true });
  window.addEventListener("focus", () => release.checkSoon());
  window.addEventListener("online", () => release.checkSoon());
  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState === "visible") release.checkSoon();
  });
  window.addEventListener("unhandledrejection", (event) => {
    if (isAssetLoadError(event.reason)) release.assetLoadFailed();
  });
  // Resource errors do not bubble; the capture phase sees them.
  window.addEventListener(
    "error",
    (event) => {
      if (isAssetLoadError(event.error) || (event.target !== window && isFailedAssetElement(event.target))) release.assetLoadFailed();
    },
    true,
  );
  release.start();
  return release;
}

/** For React error callbacks: a failed asset load reloads the tab once. Returns whether it was one. */
export function recoverFromAssetLoadError(error: unknown): boolean {
  if (!instance || !isAssetLoadError(error)) return false;
  instance.assetLoadFailed();
  return true;
}
