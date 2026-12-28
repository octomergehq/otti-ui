/**
 * Holding a queued message while its editor is open (shared/queued-message-hold.ts). Opening the editor holds the
 * message on the server: the agent receives neither it nor the Queue and Steer messages queued after it until the
 * edit is saved or cancelled. The hold follows activity in the editor's box:
 * - The editor shows at once and takes the hold in the background. When that first hold fails (the message went
 *   meanwhile), the error banner says why, and the editor closes unless something was written already.
 * - Activity (keys, input, paste, drop, pointer, wheel, focus, composition: capture handlers on the editor's root,
 *   which also hear its model and worker menus, whose portals React events bubble through) renews the hold at most
 *   every `QUEUED_EDIT_RENEW_MS`, and once more after the last activity. So the last renewal is at or after the last
 *   activity, and the server's lapse, `QUEUED_EDIT_HOLD_MS` after it, always comes after the editor's own deadline.
 * - After `QUEUED_EDIT_IDLE_MS` without activity the edit is cancelled, as Cancel cancels it, unless a save is in
 *   flight. Once the box has been idle a few seconds, a countdown left of Cancel shows when.
 * - Closing the editor without a successful save releases the hold, after any hold request still in flight so that
 *   the release can't overtake it; leaving the page releases it with a keepalive request. A saved edit replaces the
 *   message, and its hold with it: nothing to release. A message has one hold, whoever edits it: an editor that opened on
 *   a message held already leaves the hold to the other, and one whose hold somebody released takes it again at once.
 * - The message can leave the queue while it is edited (sent, changed or removed by somebody else or on another
 *   device): nothing is held any more, and no deadline cancels what was written (queued-messages.tsx). One that only
 *   got a new key, as when somebody chose Queue or Steer for it, is held again under that.
 */
import { useEffect, useState, type DOMAttributes } from "react";
import { cn } from "@/lib/utils";
import { QUEUED_EDIT_IDLE_MS, QUEUED_EDIT_RENEW_MS } from "../../../shared/queued-message-hold";

/** The countdown shows once the box has been idle this long: never while someone types. */
const COUNTDOWN_AFTER_MS = 5_000;
/** A screen reader hears one warning this many seconds before the edit is cancelled. */
const WARNING_SECONDS = 30;
/** Pointer movement counts as activity at most this often. */
const POINTER_MOVE_EVERY_MS = 250;

/** What the editor of a queued message does with its hold (MessageEditor's `hold`). */
export type QueuedEditHold = {
  /** Activity in the editor's box: restarts the countdown and renews the hold. */
  activity(): void;
  /** When the box last had activity (epoch milliseconds). */
  lastActivity(): number;
  /** A save is in flight, uploads included: the countdown doesn't cancel the edit meanwhile. */
  setBusy(busy: boolean): void;
  /** The message isn't held any more, though it is still edited: it has another key now, or another editor of it closed. */
  again(): void;
  /** Nothing is held any more, so closing releases nothing and no deadline cancels the edit: it was saved (the server
   * replaced the message, and its hold with it), or the message left the queue. */
  over(): void;
  /** Told when activity resumes after a pause long enough to show the countdown. */
  subscribe(listener: () => void): () => void;
};

type HoldOptions = {
  /** Take or renew the hold. `report`: the first hold, whose failure the error banner shows. */
  hold: (options: { report: boolean }) => Promise<unknown>;
  /** Release the hold. `keepalive`: the page is going away. */
  release: (options: { keepalive: boolean }) => Promise<unknown>;
  /** The first hold failed: the message isn't held. */
  refused: () => void;
  /** Cancel the edit, as Cancel does: the box was idle until the deadline. */
  cancel: () => void;
};

class QueuedEditHoldController implements QueuedEditHold {
  options: HoldOptions;
  private last = Date.now();
  /** When the last hold request was sent. */
  private renewedAt = 0;
  private renewTimer?: ReturnType<typeof setTimeout>;
  private expiryTimer?: ReturnType<typeof setTimeout>;
  private releaseTimer?: ReturnType<typeof setTimeout>;
  /** Settles once every hold request sent so far has: a release goes after it. */
  private requests: Promise<unknown> = Promise.resolve();
  private busy = false;
  private state: "new" | "open" | "over" | "closed" = "new";
  private listeners = new Set<() => void>();

  constructor(options: HoldOptions) {
    this.options = options;
  }

  /** The editor opened: take the hold. */
  open() {
    if (this.releaseTimer !== undefined) {
      // React's development re-mount opened it again at once: the hold taken a moment ago stands.
      clearTimeout(this.releaseTimer);
      this.releaseTimer = undefined;
    } else {
      this.last = Date.now();
      // Only the first hold reports its failure: shown again later, the editor's queue shows what became of it.
      this.request(this.state === "new");
    }
    this.state = "open";
    this.armExpiry();
    document.addEventListener("visibilitychange", this.onVisibility);
    window.addEventListener("pagehide", this.onPageHide);
    window.addEventListener("pageshow", this.onPageShow);
  }

  /** The editor closed (Cancel, Escape, the deadline, a save, the chat left): release unless nothing is held any more. */
  close() {
    clearTimeout(this.renewTimer);
    this.renewTimer = undefined;
    clearTimeout(this.expiryTimer);
    this.expiryTimer = undefined;
    document.removeEventListener("visibilitychange", this.onVisibility);
    window.removeEventListener("pagehide", this.onPageHide);
    window.removeEventListener("pageshow", this.onPageShow);
    if (this.state !== "open") return;
    this.state = "closed";
    // A moment later, so that React's development re-mount, which opens the editor again at once, keeps the hold.
    this.releaseTimer = setTimeout(() => {
      this.releaseTimer = undefined;
      void this.requests.then(() => this.options.release({ keepalive: false })).catch(() => undefined);
    }, 0);
  }

  activity = () => {
    if (this.state !== "open") return;
    const now = Date.now();
    const resumed = now - this.last >= COUNTDOWN_AFTER_MS;
    this.last = now;
    if (resumed) for (const listener of this.listeners) listener();
    this.renew(now);
  };

  lastActivity = () => this.last;

  setBusy = (busy: boolean) => {
    if (this.busy === busy) return;
    this.busy = busy;
    // A save that ended without closing the editor failed: its end counts as activity, so the user has the whole
    // countdown to read its error and act on it.
    if (!busy && this.state === "open") {
      this.activity();
      this.armExpiry();
    }
  };

  again = () => {
    // Not past the deadline, which cancels the edit.
    if (this.state === "open" && Date.now() < this.last + QUEUED_EDIT_IDLE_MS) this.request(false);
  };

  over = () => {
    if (this.state === "open") this.state = "over";
  };

  subscribe = (listener: () => void) => {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  };

  /** Renew for the activity since the last renewal: now when the interval has passed, else once it has. */
  private renew(now: number) {
    const due = this.renewedAt + QUEUED_EDIT_RENEW_MS;
    if (now >= due) {
      this.request(false);
      return;
    }
    this.renewTimer ??= setTimeout(() => {
      this.renewTimer = undefined;
      if (this.state === "open" && this.last > this.renewedAt) this.request(false);
    }, due - now);
  }

  private request(first: boolean) {
    this.renewedAt = Date.now();
    const sent = this.options.hold({ report: first });
    this.requests = Promise.allSettled([this.requests, sent]);
    sent.catch(() => {
      // The first hold failed: the message went before the edit could hold it, which the error banner says. A
      // renewal's failure is silent: the queue shows when the message went, and the editor what was written.
      if (first && this.state === "open") this.options.refused();
    });
  }

  private armExpiry() {
    clearTimeout(this.expiryTimer);
    this.expiryTimer = setTimeout(this.expire, Math.max(0, this.last + QUEUED_EDIT_IDLE_MS - Date.now()));
  }

  /** The deadline came: cancel the edit, unless there was activity since (then wait for the new deadline) or a save is in flight. */
  private expire = () => {
    this.expiryTimer = undefined;
    if (this.state !== "open") return;
    if (Date.now() < this.last + QUEUED_EDIT_IDLE_MS) {
      this.armExpiry();
      return;
    }
    // The save's end counts as activity and arms the deadline again (`setBusy`).
    if (this.busy) return;
    this.options.cancel();
  };

  /** The page shows again: cancel at once when the deadline passed meanwhile, else renew (a hidden tab's timers run late). */
  private resume() {
    if (this.state !== "open") return;
    if (!this.busy && Date.now() >= this.last + QUEUED_EDIT_IDLE_MS) {
      this.options.cancel();
      return;
    }
    this.request(false);
  }

  private onVisibility = () => {
    if (document.visibilityState === "visible") this.resume();
  };

  /** Leaving the page (closing the tab, reloading, navigating away): release with a request that outlives the page. */
  private onPageHide = () => {
    if (this.state === "open") void this.options.release({ keepalive: true }).catch(() => undefined);
  };

  /** Back from the back-forward cache, which kept the editor open: take the hold again. */
  private onPageShow = (event: PageTransitionEvent) => {
    if (event.persisted) this.resume();
  };
}

/**
 * The hold of the queued message an editor edits, from the editor's mount to its unmount. `options` may change
 * between renders: the latest is used.
 */
export function useQueuedEditHold(options: HoldOptions): QueuedEditHold {
  const [controller] = useState(() => new QueuedEditHoldController(options));
  controller.options = options;
  useEffect(() => {
    controller.open();
    return () => controller.close();
  }, [controller]);
  return controller;
}

/**
 * Capture handlers for the editor's root: every key, input, paste, drop, pointer, wheel, focus and composition event
 * inside the box is activity, those of its menus included (React events bubble through their portals). Choosing
 * files, a model or a worker counts: those are clicks in the box.
 */
export function queuedEditActivityHandlers(hold: QueuedEditHold): DOMAttributes<HTMLDivElement> {
  const note = () => hold.activity();
  let lastMove = 0;
  return {
    onKeyDownCapture: note,
    onBeforeInputCapture: note,
    onInputCapture: note,
    onChangeCapture: note,
    onPasteCapture: note,
    onDropCapture: note,
    onPointerDownCapture: note,
    onPointerMoveCapture: () => {
      const now = Date.now();
      if (now - lastMove < POINTER_MOVE_EVERY_MS) return;
      lastMove = now;
      note();
    },
    onWheelCapture: note,
    onFocusCapture: note,
    onCompositionStartCapture: note,
    onCompositionUpdateCapture: note,
    onCompositionEndCapture: note,
  };
}

function clockTime(seconds: number): string {
  return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, "0")}`;
}

function spokenTime(seconds: number): string {
  const minutes = Math.floor(seconds / 60);
  const rest = seconds % 60;
  return [minutes ? `${minutes} minute${minutes === 1 ? "" : "s"}` : "", rest || !minutes ? `${rest} second${rest === 1 ? "" : "s"}` : ""]
    .filter(Boolean)
    .join(" ");
}

/**
 * When the edit is cancelled without activity, left of the queued editor's Cancel: once the box has been idle a few
 * seconds, a thin bar drains to zero beside the time left (m:ss), amber in its last 30 seconds. Small enough for a
 * phone. A screen reader reads its text where it is, never every second, and hears one polite warning 30 seconds
 * before the edit is cancelled.
 */
export function QueuedEditCountdown({ hold }: { hold: QueuedEditHold }) {
  // Whole seconds left; null while the box had activity a moment ago.
  const [left, setLeft] = useState<number | null>(null);
  useEffect(() => {
    let timer: ReturnType<typeof setTimeout> | undefined;
    const update = () => {
      clearTimeout(timer);
      const now = Date.now();
      const last = hold.lastActivity();
      if (now - last < COUNTDOWN_AFTER_MS) {
        setLeft(null);
        // Activity since moves this: the timer then checks again.
        timer = setTimeout(update, last + COUNTDOWN_AFTER_MS - now);
        return;
      }
      const remaining = Math.max(0, last + QUEUED_EDIT_IDLE_MS - now);
      setLeft(Math.ceil(remaining / 1000));
      // On the deadline's whole seconds, so that the time never skips one.
      if (remaining > 0) timer = setTimeout(update, remaining % 1000 || 1000);
    };
    update();
    const unsubscribe = hold.subscribe(update);
    return () => {
      clearTimeout(timer);
      unsubscribe();
    };
  }, [hold]);
  const urgent = left !== null && left <= WARNING_SECONDS;
  const describe = (time: string) => `Held while you edit. Without activity, the edit is cancelled in ${time} and the message is sent as it was.`;
  return (
    <>
      {left !== null ? (
        <span
          role="timer"
          aria-label={describe(spokenTime(left))}
          title={describe(clockTime(left))}
          className={cn(
            "inline-flex h-7 shrink-0 items-center gap-1.5 px-1 text-[11px] tabular-nums",
            urgent ? "text-amber-700 dark:text-amber-400" : "text-muted-foreground",
          )}
        >
          <span aria-hidden="true" className="relative h-1 w-10 overflow-hidden rounded-full bg-muted-foreground/20">
            <span
              className={cn(
                "absolute inset-0 origin-left rounded-full transition-transform duration-1000 ease-linear motion-reduce:transition-none",
                urgent ? "bg-amber-500" : "bg-muted-foreground/70",
              )}
              style={{ transform: `scaleX(${(left * 1000) / QUEUED_EDIT_IDLE_MS})` }}
            />
          </span>
          <span aria-hidden="true">{clockTime(left)}</span>
        </span>
      ) : null}
      <span className="sr-only" aria-live="polite">
        {urgent ? `Without activity, the edit is cancelled in ${WARNING_SECONDS} seconds.` : ""}
      </span>
    </>
  );
}
