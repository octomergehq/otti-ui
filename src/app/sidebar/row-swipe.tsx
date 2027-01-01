/**
 * A list's row swiped to the left on a phone: it goes along with the finger and uncovers at its end what can be done with its
 * chat (chat-swipe.tsx). Let go past half of its buttons, or after a flick, the row stays there until one is tapped or something
 * else is touched. Swiped on past `FAR_SHARE` of its width, its first button takes all the room and is
 * done as the finger lets go, where it is one that takes no tap (`far`).
 *
 * A finger that goes up or down scrolls the list, and one that rests on a chat takes it up (hold-drag.ts); to the right there is
 * nothing under a row. The browser leaves a finger that goes sideways on a row to the page (its `touch-action`), and the page
 * keeps its moves (`preventDefault`). Chromium would let a quick swipe glide on otherwise, unseen, for a second or two, in which
 * the next tap only stops it: no click comes of it, on a button or on Undo. Safari's own swipe between pages begins at the
 * screen's edges, beside the rows.
 *
 * The list renders nothing for any of it: the row is moved by a style of its own (`--swiped`, list.css), and its buttons are
 * rendered into it from here. Its rows are the elements with a `data-row-key`, and `group/row`.
 */
import { useEffect, useRef, useState, type MouseEvent, type ReactNode, type RefObject } from "react";
import { createPortal } from "react-dom";
import { startsAtClosingEdge } from "@/app/phone/kept-swipes";
import { cn } from "@/lib/utils";
import { ASKED_BEFOREHAND, keepClick, STILL_PX } from "./hold-drag";
import { useStableCallback } from "./list-stability";

/** A finger goes sideways where it goes this many times as far across as up or down. */
const ACROSS = 1.2;
/** Let go faster than this (px/ms) in its last `LATELY_MS`, it goes on the way it went. */
const FLICK = 0.3;
const LATELY_MS = 100;
/** Swiped on past this share of the row's width, what takes no tap is done. */
const FAR_SHARE = 0.6;
/** Past its buttons a row that has no such thing follows the finger by this much. */
const BEYOND = 0.2;
/** Between a row and its buttons, in px. */
const GAP = 4;
/** How long a row slides (list.css). */
const SLIDE_MS = 200;
/** The list follows a change within this; a row that is still there then goes back. */
const FOLLOWS_MS = 800;

/** `width`: of its button, in px, for the words in Inter at 13 px. `far`: swiped on, it is done without a tap. `tap`: the one on its
 * button. */
export type SwipeAction = { label: string; icon?: ReactNode; width: number; far: boolean; run: (tap?: MouseEvent) => unknown };
type Swiped = { row: HTMLElement; actions: readonly SwipeAction[]; /** One is being done. */ busy: boolean };
/** How far a row goes to show its buttons. */
const roomOf = (actions: readonly SwipeAction[]) => actions.reduce((sum, { width }) => sum + width, GAP);

/** What lies over the list's end, New chat, makes room while it would cover the buttons of this row. */
function makeRoom(row: HTMLElement | undefined) {
  const covers = (over: HTMLElement) => {
    if (!row) return false;
    const box = over.getBoundingClientRect(), its = row.getBoundingClientRect();
    return box.top < its.bottom && box.bottom > its.top;
  };
  for (const over of document.querySelectorAll<HTMLElement>("[data-over-list]")) over.toggleAttribute("data-aside", covers(over));
}

/** `list`: the element that scrolls. `actionsOf`: what the row of a key uncovers, nothing where it isn't swiped. `rows`: what the list
 * shows, another one whenever that changes. `label`: what a row's buttons are together. */
export function RowSwipe({ list, rows, actionsOf: actionsFor, label }: { list: RefObject<HTMLElement | null>; rows: unknown; actionsOf: (key: string, row: HTMLElement) => SwipeAction[]; label: string }) {
  /** The rows with buttons: the one that is open, and those that go back over theirs. */
  const [swiped, setSwiped] = useState<readonly Swiped[]>([]);
  /** The row that is open, or goes along with the finger. */
  const open = useRef<Swiped | null>(null);
  /** New chat makes room for a row of this list. Another list with swipes, such as the chats under Needs you, leaves it alone. */
  const makesRoom = useRef(false);
  const roomForOpen = useStableCallback(() => {
    const row = open.current?.row;
    if (row || makesRoom.current) makeRoom(row);
    makesRoom.current = !!row;
  });

  const actionsOf = useStableCallback((row: HTMLElement) => actionsFor(row.dataset.rowKey ?? "", row));

  /** Does one, from a button. */
  const act = useRef<(on: Swiped, action: SwipeAction, tap: MouseEvent) => void>(() => {});
  useEffect(() => {
    const element = list.current;
    if (!element) return;
    let release = () => {};
    const timers = new Set<number>(), moved = new Set<HTMLElement>();
    /** The rows something is being done with: until that shows, they take no finger. */
    const acting = new Set<HTMLElement>();
    const after = (ms: number, then: () => void) => {
      const timer = window.setTimeout(() => {
        timers.delete(timer);
        then();
      }, ms);
      timers.add(timer);
    };
    const put = (row: HTMLElement, px: number, follows = false) => {
      row.style.setProperty("--swiped", `${Math.round(px)}px`);
      row.toggleAttribute("data-swiping", follows);
    };
    const clear = (row: HTMLElement) => {
      moved.delete(row);
      row.style.removeProperty("--swiped");
      for (const name of ["data-swiped", "data-swiping"]) row.removeAttribute(name);
    };
    /** Puts a row back over its buttons, which go once it is there. */
    const cover = (row: HTMLElement) => {
      if (open.current?.row === row) open.current = null;
      row.setAttribute("data-swiped", "");
      put(row, 0);
      after(SLIDE_MS, () => {
        if (open.current?.row === row) return;
        clear(row);
        setSwiped((others) => others.filter((other) => other.row !== row));
      });
    };
    const run = async (on: Swiped, action: SwipeAction, tap?: MouseEvent) => {
      if (open.current?.row === on.row) open.current = null;
      acting.add(on.row);
      setSwiped((others) => others.map((other) => (other.row === on.row ? { ...other, busy: true } : other)));
      // Without a tap it slides all the way first.
      if (!tap) await new Promise<void>((there) => after(SLIDE_MS, there));
      try {
        // On what it is about as that is by now, a renamed chat for example.
        await (actionsOf(on.row).find(({ label }) => label === action.label) ?? action).run(tap);
      } finally {
        // The row leaves the list, or stays: a dialog asks first, for example.
        after(FOLLOWS_MS, () => {
          acting.delete(on.row);
          cover(on.row);
        });
      }
    };
    act.current = (on, action, tap) => void run(on, action, tap);

    const start = (event: TouchEvent) => {
      release();
      const finger = event.changedTouches[0], on = event.target as Element;
      if (open.current && !open.current.row.isConnected) open.current = null;
      const before = open.current;
      if (!finger || event.touches.length > 1) return before ? cover(before.row) : undefined;
      const inside = element.contains(on);
      // What is touched elsewhere closes the one that is open, and in the list does nothing else.
      if (before && !before.row.contains(on)) cover(before.row);
      const row = inside ? on.closest<HTMLElement>("[data-row-key]") : null;
      if (!inside) return;
      const wasOpen = before !== null && before.row === row, onButton = on.closest("[data-swipe-buttons]") !== null;
      const actions = !row || acting.has(row) ? [] : wasOpen ? before.actions : startsAtClosingEdge(finger.clientX) ? [] : actionsOf(row);
      const down = { x: finger.clientX, y: finger.clientY };
      const from = wasOpen ? roomOf(before.actions) : 0;
      /** What it uncovers, once it goes sideways. */
      let swipe: Swiped | null = null;
      let at = from, far = false;
      const moves = [{ x: down.x, time: event.timeStamp }];
      let seen: Event | null = null;
      const touching = new AbortController();
      release = () => {
        release = () => {};
        touching.abort();
      };
      const own = (touches: TouchEvent) => [...touches.changedTouches].find((touch) => touch.identifier === finger.identifier);
      /** Where it was `LATELY_MS` before a time: nothing says when it rests, so where its last move until then left it. */
      const lately = (time: number) => {
        while (moves.length > 1 && moves[1]!.time <= time - LATELY_MS) moves.shift();
        return moves[0]!;
      };

      const move = (event: TouchEvent) => {
        const touch = own(event);
        if (!touch || !row) return;
        const across = down.x - touch.clientX, along = touch.clientY - down.y;
        if (!swipe) {
          if (Math.hypot(across, along) <= STILL_PX) return;
          // Up or down it scrolls the list, and a row that was held is dragged.
          if (Math.abs(across) < Math.abs(along) * ACROSS || row.hasAttribute("data-dragging")) return release();
          if (!actions.length || (across < 0 && !wasOpen)) return release();
          // The row starts where it lies, not under the finger; what a quick finger went beyond that in one move counts.
          down.x -= Math.sign(across) * STILL_PX;
          const now: Swiped = (swipe = open.current = { row, actions, busy: false });
          setSwiped((others) => [...others.filter((other) => other.row !== row), now]);
          moved.add(row);
          row.setAttribute("data-swiped", "");
        }
        if (event.cancelable) event.preventDefault();
        lately(event.timeStamp);
        moves.push({ x: touch.clientX, time: event.timeStamp });
        const room = roomOf(actions), width = row.offsetWidth, goes = actions[0]!.far;
        const wants = Math.max(0, from + down.x - touch.clientX);
        at = Math.min(width, goes || wants < room ? wants : room + (wants - room) * BEYOND);
        if (far !== (goes && at > width * FAR_SHARE)) {
          far = !far;
          row.setAttribute("data-swiped", far ? "far" : "");
          if (far) navigator.vibrate?.(10);
        }
        put(row, at, true);
      };
      const up = (event: TouchEvent) => {
        if (!own(event)) return;
        release();
        if (!swipe) {
          // A tap: a button's is its own, and any other only closed the one that was open.
          if (!before || onButton) return;
          if (wasOpen) cover(before.row);
          return keepClick();
        }
        keepClick();
        const on = swipe, room = roomOf(on.actions);
        // The list may have dropped the row meanwhile.
        if (!on.row.isConnected) return;
        if (event.type === "touchcancel") return cover(on.row);
        const was = lately(event.timeStamp);
        const speed = (was.x - moves.at(-1)!.x) / Math.max(1, Math.min(LATELY_MS, event.timeStamp - was.time));
        if (far) {
          put(on.row, on.row.offsetWidth);
          return void run(on, on.actions[0]!);
        }
        if (speed > FLICK || (speed > -FLICK && at > room / 2)) return put(on.row, room);
        cover(on.row);
      };
      // A finger's events go to what it came down on, by way of the window. A list that changes meanwhile may have lost that, and
      // then they go to it alone.
      const once = (listener: (event: TouchEvent) => void) => (event: Event) => {
        if (event === seen) return;
        seen = event;
        listener(event as TouchEvent);
      };
      for (const target of [window, on]) {
        target.addEventListener("touchmove", once(move), { capture: true, passive: !actions.length, signal: touching.signal });
        for (const type of ["touchend", "touchcancel"]) target.addEventListener(type, once(up), { capture: true, passive: true, signal: touching.signal });
      }
    };
    const scrolls = () => open.current && !open.current.row.hasAttribute("data-swiping") && cover(open.current.row);

    const mayKeep = () => {};
    if (ASKED_BEFOREHAND) element.addEventListener("touchmove", mayKeep, { passive: false });
    window.addEventListener("touchstart", start, { capture: true, passive: true });
    element.addEventListener("scroll", scrolls, { passive: true });
    return () => {
      release();
      for (const timer of timers) window.clearTimeout(timer);
      for (const row of moved) clear(row);
      open.current = null;
      setSwiped([]);
      roomForOpen();
      element.removeEventListener("touchmove", mayKeep);
      window.removeEventListener("touchstart", start, { capture: true });
      element.removeEventListener("scroll", scrolls);
    };
  }, [list, actionsOf, roomForOpen]);

  // The list changes meanwhile: a row that leaves it takes its buttons along, and one that moves may come under New chat.
  useEffect(() => {
    if (open.current && !open.current.row.isConnected) open.current = null;
    roomForOpen();
    if (swiped.some(({ row }) => !row.isConnected)) setSwiped((others) => others.filter(({ row }) => row.isConnected));
  }, [swiped, rows, roomForOpen]);
  return swiped.map((on) => createPortal(<SwipeButtons on={on} label={label} onAct={(action, tap) => act.current(on, action, tap)} />, on.row, on.row.dataset.rowKey));
}

/** `GAP` past the row's end, outside its box: they come in with it, as wide as the row has gone, the first one with what is left over. */
function SwipeButtons({ on: { actions, busy }, label, onAct }: { on: Swiped; label: string; onAct: (action: SwipeAction, tap: MouseEvent) => void }) {
  return (
    <div role="group" aria-label={label} data-swipe-buttons="" className="absolute inset-y-0 left-full flex overflow-hidden rounded-md text-[13px] font-medium text-white" style={{ marginLeft: GAP, width: `calc(max(${roomOf(actions)}px, var(--swiped, 0px)) - ${GAP}px)` }}>
      {actions.map((action) => (
        <button
          key={action.label}
          type="button"
          tabIndex={-1}
          disabled={busy}
          onClick={(event) => onAct(action, event)}
          style={{ width: action.width }}
          className={cn(
            "flex shrink-0 cursor-pointer items-center justify-center gap-1.5 whitespace-nowrap first:grow active:brightness-90 [&_svg]:size-4",
            action.far ? "bg-emerald-700 group-data-[swiped=far]/row:justify-start group-data-[swiped=far]/row:pl-3.5" : "bg-slate-600 group-data-[swiped=far]/row:hidden",
          )}
        >
          {action.icon}
          {action.label}
        </button>
      ))}
    </div>
  );
}
