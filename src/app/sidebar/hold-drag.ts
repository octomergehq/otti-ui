/**
 * Dragging with a finger, on a phone: a row held for a moment comes up and follows the finger, by the rules of any drag in
 * the list (list-drag.ts). A finger that moves before that scrolls the list, and one that lets go before it is a tap. Past
 * the list's top or end the list scrolls along. Let go where nothing takes it, the row is back where it was.
 *
 * What follows the finger stands above it, small: the row it would go to shows under the finger. The list renders nothing
 * for any of it.
 *
 * From the moment the row is up, the page keeps the finger's moves (`preventDefault`), else the browser would scroll with
 * them. Where a page may do that, a browser asks it before each scroll. Chromium asks when the finger first moves, so there
 * the listener comes with the row. Safari and Firefox look at what listens as the finger comes down (docs/phone-navigation.md),
 * so there the list says beforehand that it may.
 */
import { useEffect, type RefObject } from "react";
import { useStableCallback } from "./list-stability";

/** How long a finger holds a row before it comes up: a little less than the browsers' own long press. */
const HOLD_MS = 400;
/** A finger that goes further than this meanwhile scrolls, or swipes the row (row-swipe.tsx). */
export const STILL_PX = 8;
/** A drag scrolls the list from this close to its top or end, and faster the further beyond it is: at this distance by so
 * many pixels a frame. Rows are low, so within the list they stand still under the finger, else a drop lands one row off. */
const EDGE_PX = 10;
const BEYOND_PX = 60;
const EDGE_SPEED = 14;
/** How far above the finger the row's picture stands. */
const ABOVE_PX = 22;
/** A browser's click for the finger that let go comes within this. */
const CLICK_MS = 350;
export const ASKED_BEFOREHAND = typeof CSS !== "undefined" && (CSS.supports("-webkit-touch-callout", "none") || CSS.supports("-moz-appearance", "none"));

export type HoldDrag = {
  /** Whether a row may be moved at all. */
  takes: (row: HTMLElement) => boolean;
  /** Takes it up; false where it no longer can. */
  take: (row: HTMLElement) => boolean;
  /** The finger is at this height, and what lies there: marks where a drop would go. */
  over: (row: HTMLElement | null, y: number) => void;
  drop: () => void;
  /** Lets go of it, without a drop. */
  end: () => void;
};

/** What follows the finger: the row's icon and name. */
function pictureOf(row: HTMLElement): HTMLElement {
  const picture = document.createElement("div");
  picture.setAttribute("aria-hidden", "true");
  picture.className =
    "pointer-events-none fixed top-0 left-0 z-[60] flex h-10 max-w-[70vw] items-center rounded-lg border border-border bg-popover px-3 text-[13px] font-medium text-popover-foreground shadow-lg animate-in fade-in-0 zoom-in-95 duration-100 motion-reduce:animate-none";
  const icon = row.querySelector("[data-row-icon]")?.cloneNode(true) as HTMLElement | undefined;
  for (const arrow of icon?.querySelectorAll("button") ?? []) arrow.remove();
  if (icon?.childElementCount) picture.append(icon);
  const name = document.createElement("span");
  name.className = "min-w-0 truncate";
  name.textContent = row.querySelector("[data-row-name]")?.textContent ?? "";
  picture.append(name);
  return picture;
}

/** The list's row at a height of the screen; between two of them, the nearer one. */
function rowAt(list: HTMLElement, y: number): HTMLElement | null {
  const box = list.getBoundingClientRect();
  if (y < box.top || y >= box.bottom) return null;
  // Rows are as wide as the list, and what floats over them (New chat) lets a drop through.
  for (const height of [y, y - 5, y + 5])
    for (const element of document.elementsFromPoint(box.left + box.width / 2, height)) {
      const row = list.contains(element) ? element.closest<HTMLElement>("[data-row-key]") : null;
      if (row) return row;
    }
  return null;
}

/** The browser may take a finger that held for a tap, too: its click is dropped, and no later finger's. */
export function keepClick() {
  const kept = new AbortController();
  const drop = (event: Event) => {
    event.preventDefault();
    event.stopPropagation();
  };
  window.addEventListener("click", drop, { capture: true, signal: kept.signal });
  window.addEventListener("touchstart", () => kept.abort(), { capture: true, passive: true, signal: kept.signal });
  window.setTimeout(() => kept.abort(), CLICK_MS);
}

/** `list`: the element that scrolls. */
export function useHoldDrag(list: RefObject<HTMLElement | null>, enabled: boolean, drag: HoldDrag) {
  const takes = useStableCallback(drag.takes);
  const take = useStableCallback(drag.take);
  const over = useStableCallback(drag.over);
  const drop = useStableCallback(drag.drop);
  const end = useStableCallback(drag.end);
  useEffect(() => {
    const element = list.current;
    if (!element || !enabled) return;
    /** Ends the hold, or the drag it became. */
    let release = () => {};
    let dragging = false;

    const hold = (event: TouchEvent) => {
      if (dragging) return;
      // Another finger makes it a pinch.
      release();
      const finger = event.changedTouches[0], on = event.target as Element;
      const row = on.closest<HTMLElement>("[data-list-row]");
      if (!finger || event.touches.length > 1 || !row || on.closest("button") || !takes(row)) return;
      const from = { x: finger.clientX, y: finger.clientY };
      let at = from, moved = false, frame = 0, picture: HTMLElement | null = null;
      const own = (touches: TouchEvent) => [...touches.changedTouches].find((touch) => touch.identifier === finger.identifier);
      // A finger's events go to what it came down on, by way of the window. A list that changes meanwhile may have lost that,
      // and then they go to it alone.
      const listen = (type: string, listener: (event: TouchEvent) => void, passive: boolean, signal: AbortSignal) => {
        for (const target of [window, on]) target.addEventListener(type, listener as EventListener, { capture: true, passive, signal });
      };
      const holding = new AbortController(), whole = new AbortController();
      release = () => {
        release = () => {};
        window.clearTimeout(timer);
        cancelAnimationFrame(frame);
        holding.abort();
        whole.abort();
        picture?.remove();
        if (dragging) end();
        dragging = false;
      };

      const step = () => {
        if (moved) {
          const box = element.getBoundingClientRect();
          const past = (Math.min(0, at.y - box.top - EDGE_PX) + Math.max(0, at.y - box.bottom + EDGE_PX)) / (EDGE_PX + BEYOND_PX);
          if (past) element.scrollTop += Math.sign(past) * Math.max(1, Math.min(1, past * past) * EDGE_SPEED);
        }
        over(rowAt(element, at.y), at.y);
        if (picture) picture.style.translate = `${Math.max(8, Math.min(window.innerWidth - picture.offsetWidth - 8, at.x - picture.offsetWidth / 2))}px ${Math.max(8, at.y - picture.offsetHeight - ABOVE_PX)}px`;
        frame = requestAnimationFrame(step);
      };
      const timer = window.setTimeout(() => {
        holding.abort();
        if (!row.isConnected || !take(row)) return release();
        dragging = true;
        navigator.vibrate?.(15);
        picture = pictureOf(row);
        document.body.append(picture);
        step();
        listen("touchmove", (event) => {
          if (event.cancelable) event.preventDefault();
          const touch = own(event);
          if (!touch) return;
          at = { x: touch.clientX, y: touch.clientY };
          moved ||= Math.hypot(at.x - from.x, at.y - from.y) > STILL_PX;
        }, false, whole.signal);
        listen("touchend", (event) => {
          if (!own(event)) return;
          if (event.cancelable) event.preventDefault();
          keepClick();
          drop();
          release();
        }, false, whole.signal);
      }, HOLD_MS);

      listen("touchmove", (event) => {
        const touch = own(event);
        if (touch && Math.hypot(touch.clientX - from.x, touch.clientY - from.y) > STILL_PX) release();
      }, true, holding.signal);
      listen("touchend", (event) => own(event) && release(), true, holding.signal);
      element.addEventListener("scroll", () => release(), { passive: true, signal: holding.signal });
      listen("touchcancel", (event) => own(event) && release(), true, whole.signal);
      // The browser's own long press: a link's menu.
      window.addEventListener("contextmenu", (event) => event.preventDefault(), { capture: true, signal: whole.signal });
    };

    const mayKeep = () => {};
    if (ASKED_BEFOREHAND) element.addEventListener("touchmove", mayKeep, { passive: false });
    element.addEventListener("touchstart", hold, { passive: true });
    return () => {
      release();
      element.removeEventListener("touchmove", mayKeep);
      element.removeEventListener("touchstart", hold);
    };
  }, [list, enabled, takes, take, over, drop, end]);
}
