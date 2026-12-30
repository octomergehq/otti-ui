/**
 * Rearranging a list of cards or rows by hand: a chat's queued messages (chat/queued-messages.tsx), the sections of the
 * user's own sidebar (sidebar-sections/SidebarPage.tsx). Each has a drag handle, which mouse, pen and touch drag with
 * pointer events (HTML5 drag and drop doesn't work on touch screens) and ArrowUp / ArrowDown move by one place.
 *
 * A drag captures the pointer on the handle, whose `touch-action: none` keeps the page from scrolling under the
 * finger. It starts once the pointer has moved a few pixels, so a tap or a click stays one, which a handle may give a
 * meaning of its own (`onClick`, such as a menu's); the click that ends a drag doesn't reach it. The card
 * follows the pointer vertically, lifted above the others, and the cards it passes slide aside to open the gap where
 * it would land; the list's scroll area scrolls while the pointer is near its top or bottom edge. Dropping it
 * elsewhere moves it (`onMove`: right before the card it lands above, or last); dropping it in place, Escape or a
 * cancelled pointer leaves it.
 *
 * The geometry is the cards' layout boxes (`offsetTop` and `offsetHeight` in the list, which the transforms of the
 * drag don't change), read at every pointer move, so a list that changes during a drag (a queued message delivered,
 * another queued) stays right; a drag whose card leaves the list ends. The transforms are set on the cards directly,
 * not rendered, so that a drag doesn't render the list (an open editor included) at every pointer move.
 */
import { useLayoutEffect, useRef, useState, type KeyboardEvent, type MouseEvent, type PointerEvent, type RefObject } from "react";

/** The pointer moves this far before a press on the handle becomes a drag. */
const DRAG_THRESHOLD_PX = 4;
/** The band at the scroll area's top and bottom where a drag scrolls it. */
const SCROLL_EDGE_PX = 32;
/** The fastest scroll, per animation frame, with the pointer at or past the edge. */
const SCROLL_STEP_PX = 8;
/** How the passed cards slide aside. */
const MAKE_ROOM_TRANSITION = "transform 150ms ease";

/** The drag handle's props (a button): the pointer drag, without the click that ends it, and the arrow keys. */
export type ListReorderHandleProps = {
  onPointerDown: (event: PointerEvent<HTMLButtonElement>) => void;
  onPointerMove: (event: PointerEvent<HTMLButtonElement>) => void;
  onPointerUp: (event: PointerEvent<HTMLButtonElement>) => void;
  onPointerCancel: (event: PointerEvent<HTMLButtonElement>) => void;
  onLostPointerCapture: (event: PointerEvent<HTMLButtonElement>) => void;
  onClickCapture: (event: MouseEvent<HTMLButtonElement>) => void;
  onKeyDown: (event: KeyboardEvent<HTMLButtonElement>) => void;
};

type Drag = {
  key: string;
  pointerId: number;
  handle: HTMLElement;
  /** The card (`li[data-reorder-key]`), a child of the list. */
  card: HTMLElement;
  startY: number;
  /** The pointer's latest viewport y. */
  y: number;
  /** The pointer's distance from the card's top when it was grabbed. */
  grab: number;
  started: boolean;
  /** Where a drop puts the card: right before this card, last (null), or where it is (undefined). */
  before: string | null | undefined;
  /** The passed cards slide aside (not with reduced motion). */
  smooth: boolean;
  frame?: number;
};

/** What scrolls the list: the nearest box around it that does, else the page. */
function scrollerOf(element: HTMLElement): Element | null {
  for (let box = element.parentElement; box && box !== document.body; box = box.parentElement) if (box.scrollHeight > box.clientHeight && /auto|scroll/.test(getComputedStyle(box).overflowY)) return box;
  return document.scrollingElement;
}
/** Its edges on the screen: the page's are the window's, under the bar that covers its top. */
function edgesOf(scroller: Element): { top: number; bottom: number; height: number } {
  if (scroller !== document.scrollingElement) return scroller.getBoundingClientRect();
  const top = document.querySelector('[data-page-cover="top"]')?.getBoundingClientRect().bottom ?? 0;
  return { top, bottom: window.innerHeight, height: window.innerHeight - top };
}

type Latest = { keys: readonly string[]; disabled: boolean; onMove: (key: string, before: string | null) => Promise<void> };

export function useListReorder(options: {
  /** The cards' keys, in the list's order. */
  keys: readonly string[];
  /** The list of cards (`li[data-reorder-key]` children); positioned, so that its cards' `offsetTop` is in it. */
  listRef: RefObject<HTMLElement | null>;
  /** The scroll area a drag near its edges scrolls; without one, the nearest around the list, or the page. */
  scrollRef?: RefObject<HTMLElement | null>;
  /** A move is in flight (or nothing may move): drags and moves wait. */
  disabled: boolean;
  /** Move `key` right before `before`, or last (null). Rejects when refused, which the caller says. */
  onMove: (key: string, before: string | null) => Promise<void>;
}) {
  const { keys, listRef, scrollRef } = options;
  const [dragging, setDragging] = useState<string | null>(null);
  // Where the last move put a card, for screen readers.
  const [announcement, setAnnouncement] = useState("");
  const latest = useRef<Latest>({ keys: options.keys, disabled: options.disabled, onMove: options.onMove });
  latest.current = { keys: options.keys, disabled: options.disabled, onMove: options.onMove };
  const drag = useRef<Drag | null>(null);
  // The card whose handle a keyboard move came from: its handle keeps the focus where the card goes.
  const refocus = useRef<string | null>(null);

  const [controls] = useState(() => {
    /** The latest press on a handle became a drag: the click its release makes isn't one. */
    let dragged = false;

    const cards = () =>
      Array.from(listRef.current?.children ?? []).filter((child): child is HTMLElement => child instanceof HTMLElement && child.dataset.reorderKey !== undefined);

    const move = (key: string, before: string | null) => {
      const { keys, onMove } = latest.current;
      const rest = keys.filter((candidate) => candidate !== key);
      const place = before === null ? rest.length : rest.indexOf(before);
      setAnnouncement(place < 0 ? "" : `Moved to place ${place + 1} of ${keys.length}.`);
      // Refused: the move is undone, and the caller says why.
      void onMove(key, before).catch(() => setAnnouncement(""));
    };

    /** Follow the pointer: the card's offset, the cards it passes making room for it, and where a drop would put it. */
    const follow = (current: Drag) => {
      const list = listRef.current;
      if (!list) return;
      const all = cards();
      const from = all.indexOf(current.card);
      const others = all.filter((card) => card !== current.card);
      const height = current.card.offsetHeight;
      const top = current.y - list.getBoundingClientRect().top - current.grab;
      const center = top + height / 2;
      // Where it would land among the others: before the first whose middle is below its middle, or last.
      let to = others.findIndex((card) => center < card.offsetTop + card.offsetHeight / 2);
      if (to < 0) to = others.length;
      current.before = to === from ? undefined : (others[to]?.dataset.reorderKey ?? null);
      // The cards between its place and where it would land move by its height and the gap between cards.
      const room = height + (all.length > 1 ? all[1]!.offsetTop - all[0]!.offsetTop - all[0]!.offsetHeight : 0);
      others.forEach((card, index) => {
        const shift = to > from && index >= from && index < to ? -room : to < from && index >= to && index < from ? room : 0;
        card.style.transition = current.smooth ? MAKE_ROOM_TRANSITION : "";
        card.style.transform = shift ? `translateY(${shift}px)` : "";
      });
      current.card.style.transform = `translateY(${top - current.card.offsetTop}px)`;
    };

    /** Scroll the list while the pointer is near its top or bottom edge, following the pointer as it does. */
    const autoScroll = (current: Drag) => {
      const scroller = scrollRef ? scrollRef.current : scrollerOf(current.card);
      if (!scroller || current.frame !== undefined) return;
      const step = () => {
        current.frame = undefined;
        if (drag.current !== current) return;
        const rect = edgesOf(scroller);
        const edge = Math.min(SCROLL_EDGE_PX, rect.height / 4);
        const depth = current.y < rect.top + edge ? current.y - (rect.top + edge) : current.y > rect.bottom - edge ? current.y - (rect.bottom - edge) : 0;
        if (!depth || edge <= 0) return;
        const from = scroller.scrollTop;
        scroller.scrollTop += Math.max(-SCROLL_STEP_PX, Math.min(SCROLL_STEP_PX, (depth / edge) * SCROLL_STEP_PX));
        if (scroller.scrollTop === from) return;
        follow(current);
        current.frame = requestAnimationFrame(step);
      };
      step();
    };

    const escape = (event: globalThis.KeyboardEvent) => {
      const current = drag.current;
      if (event.key !== "Escape" || !current?.started) return;
      event.preventDefault();
      event.stopPropagation();
      end(current, false);
    };

    const end = (current: Drag, drop: boolean) => {
      if (drag.current !== current) return;
      drag.current = null;
      if (current.frame !== undefined) cancelAnimationFrame(current.frame);
      window.removeEventListener("keydown", escape, true);
      if (current.handle.hasPointerCapture(current.pointerId)) current.handle.releasePointerCapture(current.pointerId);
      // Without their transition, so that the cards are where they belong at once: in the new order a drop renders in
      // this same event, or back in place.
      for (const card of [current.card, ...cards()]) {
        card.style.transition = "";
        card.style.transform = "";
      }
      setDragging(null);
      if (drop && current.started && current.before !== undefined && !latest.current.disabled) move(current.key, current.before);
    };

    /** Move a card one place up or down (the menu's Move up / Move down, the handle's arrow keys). */
    const moveBy = (key: string, delta: -1 | 1, fromHandle = false) => {
      const { keys, disabled } = latest.current;
      const index = keys.indexOf(key);
      const to = index + delta;
      if (disabled || drag.current || index < 0 || to < 0 || to >= keys.length) return;
      if (fromHandle) refocus.current = key;
      // Up: right before the card above it. Down: right before the card after the one below it, or last.
      move(key, delta < 0 ? keys[to]! : (keys[to + 1] ?? null));
    };

    const handleProps = (key: string): ListReorderHandleProps => ({
      onPointerDown: (event) => {
        dragged = false;
        if (drag.current || latest.current.disabled || event.button !== 0 || !event.isPrimary) return;
        const handle = event.currentTarget;
        const card = handle.closest<HTMLElement>("[data-reorder-key]");
        const list = listRef.current;
        if (!card || !list || card.parentElement !== list) return;
        handle.setPointerCapture(event.pointerId);
        drag.current = {
          key,
          pointerId: event.pointerId,
          handle,
          card,
          startY: event.clientY,
          y: event.clientY,
          grab: event.clientY - list.getBoundingClientRect().top - card.offsetTop,
          started: false,
          before: undefined,
          smooth: !window.matchMedia("(prefers-reduced-motion: reduce)").matches,
        };
      },
      onPointerMove: (event) => {
        const current = drag.current;
        if (!current || event.pointerId !== current.pointerId) return;
        current.y = event.clientY;
        if (!current.started) {
          if (Math.abs(current.y - current.startY) < DRAG_THRESHOLD_PX) return;
          current.started = true;
          dragged = true;
          setDragging(current.key);
          window.addEventListener("keydown", escape, true);
        }
        event.preventDefault();
        follow(current);
        autoScroll(current);
      },
      onPointerUp: (event) => {
        if (drag.current?.pointerId === event.pointerId) end(drag.current, true);
      },
      onPointerCancel: (event) => {
        if (drag.current?.pointerId === event.pointerId) end(drag.current, false);
      },
      onLostPointerCapture: (event) => {
        if (drag.current?.pointerId === event.pointerId) end(drag.current, false);
      },
      onClickCapture: (event) => {
        // A click without a pointer, as with Enter, ends no drag.
        if (!dragged || event.detail === 0) return;
        dragged = false;
        event.preventDefault();
        event.stopPropagation();
      },
      onKeyDown: (event) => {
        if (event.key !== "ArrowUp" && event.key !== "ArrowDown") return;
        event.preventDefault();
        moveBy(key, event.key === "ArrowUp" ? -1 : 1, true);
      },
    });

    /** The list changed: a drag follows it (or ends with its card), and a keyboard move's handle keeps the focus. */
    const sync = () => {
      const current = drag.current;
      if (current) {
        if (!current.card.isConnected || !latest.current.keys.includes(current.key)) end(current, false);
        else if (current.started) follow(current);
      }
      const key = refocus.current;
      refocus.current = null;
      if (!key) return;
      // Moving a focused element in the document blurs it: give the focus back unless it went somewhere else.
      const handle = cards()
        .find((card) => card.dataset.reorderKey === key)
        ?.querySelector<HTMLElement>("[data-reorder-handle]");
      const focused = document.activeElement;
      if (handle && focused !== handle && (!focused || focused === document.body)) handle.focus();
    };

    return { handleProps, moveBy, sync, cancel: () => drag.current && end(drag.current, false) };
  });

  const order = keys.join("\n");
  useLayoutEffect(() => controls.sync(), [controls, order]);
  // A drag doesn't outlive the list.
  useLayoutEffect(() => () => void controls.cancel(), [controls]);

  return { dragging, announcement, handleProps: controls.handleProps, moveBy: controls.moveBy };
}
