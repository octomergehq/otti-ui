import { useCallback, useEffect, useLayoutEffect, useMemo, useReducer, useRef } from "react";
import { flushSync } from "react-dom";
import { defaultRangeExtractor, measureElement, useWindowVirtualizer, type Range, type Virtualizer } from "@tanstack/react-virtual";
import { getDocumentScrollPosition, isElasticScroll, maxScrollTop, shouldSuspendAutoScroll } from "./auto-scroll-state";
import { movePage } from "./move-page";
import type { LiveEnd } from "./use-chat-auto-scroll";

/** Rows rendered beyond each end of the view. */
const OVERSCAN = 8;
/** Rows are laid out for a paint in a few renders, each showing rows the one before made room for. More than this never
 * settles, and is left to the frames after it. */
const MAX_LAYOUT_RENDERS = 20;
/** How long the reader's place is kept while the page is too short for it. */
const LOST_PLACE_MS = 1000;

/**
 * A row's place in the list, as its `top`. Not a transform: Safari gives a transformed row a layer of its own as soon as
 * something in it has one (a spinner, code that scrolls sideways), and on iOS it draws that late (move-page.ts), the
 * whole message with it. And what sticks in a row (a code block's buttons) is placed without regard to a transform.
 */
export const rowTop = (row: { start: number }, scrollMargin: number) => `${row.start - scrollMargin}px`;

/** Moves the rendered rows to their places, without a render. */
function placeRows(virtualizer: Virtualizer<Window, Element>) {
  virtualizer.getTotalSize(); // Computes the places anew if a size changed.
  for (const [key, element] of virtualizer.elementsCache) {
    const row = element.isConnected ? virtualizer.measurementsCache[virtualizer.indexFromElement(element)] : undefined;
    if (row?.key === key) (element as HTMLElement).style.top = rowTop(row, virtualizer.options.scrollMargin);
  }
}

/**
 * A row held in place (a navigation's target, or a row the reader opened or
 * closed) is released once it and the rendered rows have stayed still this
 * long, and after the maximum at the latest.
 */
export const ANCHOR_SETTLE_MS = 400;
export const ANCHOR_MAX_MS = 8000;

/** Input that releases a held row: the reader scrolls, types or clicks. */
export const ANCHOR_CANCEL_EVENTS = ["wheel", "touchstart", "keydown", "pointerdown"] as const;

/** What says that the scroll bar was let go. Its release can be missed outside of the window: then the pointer's next move says so. */
const LET_GO_EVENTS = ["pointerup", "pointercancel", "pointermove", "wheel", "touchstart", "keydown"] as const;

/**
 * Whether rendered rows (the view and the virtualizer's overscan) may still
 * change size: a row shows a placeholder for an item that is loading, an open
 * one shows a preview until its complete output is loaded, or the
 * virtualizer has not measured a row at its current height yet (it changed on
 * its own, and a long task can hold the browser's report back past the settle
 * time). A held row stays held until neither is the case.
 */
export function renderedRowsChanging(virtualizer: Virtualizer<Window, Element>): boolean {
  for (const [key, element] of virtualizer.elementsCache) {
    if (!element.isConnected) continue;
    if (element.querySelector("[data-loading], [data-loading-bodies]")) return true;
    const measured = virtualizer.itemSizeCache.get(key);
    if (measured === undefined || Math.abs(measured - (element as HTMLElement).offsetHeight) > 1) return true;
  }
  return false;
}

/**
 * Whether a row measured for the first time sits above a row already measured
 * in view. To a reader who came from below, such a row appeared above what they
 * see, for example an older item replacing its placeholder: its size is
 * compensated like a row above the viewport, so the measured rows below it stay
 * still.
 */
function precedesMeasuredRowInView(index: number, instance: Virtualizer<Window, Element>, offset: number): boolean {
  const end = offset + (instance.scrollRect?.height ?? window.innerHeight);
  const measurements = instance.measurementsCache;
  for (let next = index + 1; next < measurements.length; next++) {
    const row = measurements[next]!;
    if (row.start >= end) break;
    if (row.start >= offset && instance.itemSizeCache.has(row.key)) return true;
  }
  return false;
}

/** The top of the page's view that its header covers. */
const COVERED_TOP = 96;

/** What the rows stand for on the path, for the place of a reader whose rows are replaced. */
export type RowPlaces = {
  /** The gaps among the rows: another value when a section took one's place, or a gap a section's. */
  gaps: string;
  /** The depths of the path the row at an index stands for; null for one between items. */
  depthsOf: (index: number) => readonly [from: number, to: number] | null;
  /** What the row at an index shows, where its key doesn't say it: a row of tool work is named after its place in its fold.
   * Null for the others, and while its item isn't loaded. */
  shows: (index: number) => string | null;
};
const NO_PLACES: RowPlaces = { gaps: "", depthsOf: () => null, shows: () => null };

/** The depth a gap from `from` to `to` has at `fraction` of its height. */
export function depthInGap(from: number, to: number, fraction: number): number {
  return Math.min(to, from + Math.max(0, Math.floor(fraction * (to - from + 1))));
}

/** The place in a gap where a reader starts to read: its start when the page shows it, else what the header leaves free. */
export function readingFraction(gap: { start: number; size: number }): number {
  return gap.start >= window.scrollY ? 0 : Math.min(1, (window.scrollY + COVERED_TOP - gap.start) / gap.size);
}

/** Where the row at an index before is now, by what it shows, else by its key. Undefined for one that went. */
function rowsByContent(keysBefore: readonly string[], before: RowPlaces, keys: readonly string[], after: RowPlaces): (index: number) => number | undefined {
  const byKey = new Map(keys.map((key, index) => [key, index]));
  const byContent = new Map<string, number>();
  for (let index = 0; index < keys.length; index++) {
    const shown = after.shows(index);
    if (shown !== null) byContent.set(shown, index);
  }
  return (index) => {
    const shown = before.shows(index);
    const now = shown === null ? undefined : byContent.get(shown);
    if (now !== undefined) return now;
    const named = byKey.get(keysBefore[index]!);
    // Another item under its key: the row went, and the next one took over its place in the fold.
    return named !== undefined && shown !== null && after.shows(named) !== null ? undefined : named;
  };
}

/** Rows whose keys changed, or went to others, keep the heights they were measured with. */
function keepHeights(sizes: Map<string | number | bigint, number>, keysBefore: readonly string[], before: RowPlaces, keys: readonly string[], after: RowPlaces): void {
  const measured = new Map<string, number>();
  keysBefore.forEach((key, index) => {
    const shown = before.shows(index);
    const size = shown === null ? undefined : sizes.get(key);
    if (size !== undefined) measured.set(shown!, size);
  });
  const heights = keys.flatMap((key, index): Array<[string, number | undefined]> => {
    const shown = after.shows(index);
    return shown === null || measured.get(shown) === sizes.get(key) ? [] : [[key, measured.get(shown)]];
  });
  for (const [key, size] of heights) {
    if (size === undefined) sizes.delete(key);
    else sizes.set(key, size);
  }
}

/** The first row in view that is still there, by its index before: where a reader's place is held as other rows change. */
function firstRowThatStays(instance: Virtualizer<Window, Element>, stays: (index: number) => boolean): number {
  const rows = instance.measurementsCache;
  const top = window.scrollY;
  for (let index = rows.findIndex((row) => row.end > top); index >= 0 && index < rows.length && rows[index]!.start < top + window.innerHeight; index++)
    if (stays(index)) return index;
  return -1;
}

/**
 * How far the reader's place moves in the list as sections take the place of gaps, or gaps that of sections: the place
 * is the held row, else the first row in view that is still there, else the depth of the path at the top of the view.
 * `instance` still has the rows as they were; `now`, `sizeOf` and `after` say where and what they are now.
 */
function movedPlace(instance: Virtualizer<Window, Element>, held: number, before: RowPlaces, after: RowPlaces, keys: readonly string[], now: (index: number) => number | undefined, sizeOf: (index: number) => number): number {
  const rows = instance.measurementsCache;
  const margin = instance.options.scrollMargin;
  const starts: number[] = [];
  let end = instance.options.paddingStart;
  for (let index = 0; index < keys.length; index++) {
    starts.push(end);
    end += sizeOf(index);
  }
  const moved = (index: number) => {
    const at = index < 0 ? undefined : now(index);
    return at === undefined ? null : starts[at]! - (rows[index]!.start - margin);
  };
  const byHeld = moved(held);
  if (byHeld !== null) return byHeld;
  const top = window.scrollY;
  let first = rows.findIndex((row) => row.end > top);
  if (first < 0) first = rows.length;
  const kept = moved(firstRowThatStays(instance, (index) => now(index) !== undefined));
  if (kept !== null) return kept;
  for (let index = first; index < rows.length; index++) {
    const depths = before.depthsOf(index);
    if (!depths) continue;
    const row = rows[index]!;
    const fraction = depths[1] > depths[0] ? readingFraction(row) : 0;
    const depth = depthInGap(depths[0], depths[1], fraction);
    const at = keys.findLastIndex((_, candidate) => (after.depthsOf(candidate)?.[0] ?? Infinity) <= depth);
    if (at < 0) return 0;
    const [from, to] = after.depthsOf(at)!;
    return starts[at]! + (Math.min(depth, to) - from) / (to - from + 1) * sizeOf(at) - (row.start - margin + fraction * row.size);
  }
  return 0;
}

/**
 * Keep estimate corrections out of the scroll position during touch momentum.
 * `estimate` sizes rows before they are measured.
 *
 * A held row is the virtualizer's anchor: while it is set, rows above it that
 * change size are compensated, and it and the rows after it grow downward,
 * wherever the view is. A navigation to a row (search, the rail, Alt+arrow
 * keys) holds its target with `anchorTo`: the virtualizer renders and
 * measures a scroll target before the scroll reaches it, so a test against
 * the view would count the target as above the reader and push it out of
 * view. `holdPlace(key)` holds a row the reader opened or closed, so the
 * clicked line stays where it is while the rows it shows load, until
 * the rendered rows are loaded and measured (`renderedRowsChanging`) for
 * `ANCHOR_SETTLE_MS`, or the reader scrolls, types or clicks.
 *
 * The virtualizer records a row as measured only when its measurement
 * differs from its estimate, and measurements are whole pixels: estimates
 * get half a pixel, so every row's first measurement is recorded. Otherwise
 * a row measured at exactly its estimate (a 28 px tool row) would later grow
 * as if measured for the first time, and be compensated like content loading
 * above the reader.
 *
 * No frame shows rows on their way to their places (`liveEnd`: the page's
 * end, which the reader may follow). After each render, before the browser
 * paints it, every rendered row is measured, the page goes along with its end,
 * and the rows that this moves or brings into view are rendered, until nothing
 * changes. A chat opens this way too: its first render has the rows at its
 * end, and its first paint shows them measured, at the page's end. One that
 * opens at its first message (`opensAtStart`) has its first rows, and holds
 * the first one in place while those under it load. What the browser reports
 * by itself (`ResizeObserver`: a font or a picture arrived, a row changed on
 * its own) comes between a frame's layout and its paint. The rows are moved to
 * their places in that frame, ahead of the render that says the same: at the
 * chat's end those above the changed row move up, so the page keeps its height
 * and its place. Nothing is rendered in between: that may change a height,
 * which the browser would report as an error.
 *
 * `isPlaceholder` says which rows show a placeholder for an item that is not
 * loaded yet. A row keeps its key while its item loads, so every size
 * change goes through the compensation above; content replacing a placeholder
 * counts as the row's first measurement.
 *
 * A section of the chat that loads takes the place of a row as tall as its
 * rows are estimated (`places`), above the reader or around them. What they
 * see stays where it is then too: the difference goes into the list's origin
 * (`movedPlace`), like a measurement above the view.
 *
 * `height` is the list's. It stays as it was while the reader drags the page's
 * scroll bar, whatever the rows they pass measure: each time the page's height
 * changes, Chromium skips a part of the pointer's way, and the drag would end
 * far from where they let go. At the page's top the list begins with its first
 * row then, and at the list's end it ends with its last.
 *
 * The row with key `keep` stays rendered wherever the view is: it holds state
 * that must outlive scrolling away from it (the message being edited, whose
 * editor would start over from the message's text). `view` is the range of
 * rows rendered for the view, with the overscan and without that row: the
 * rows whose items load as they come near.
 */
export function useChatHistoryVirtualizer(
  keys: string[],
  scrollMargin: number,
  estimate: (index: number) => number = () => 120,
  isPlaceholder: (index: number) => boolean = () => false,
  keep: string | null = null,
  liveEnd: LiveEnd | null = null,
  places: RowPlaces = NO_PLACES,
) {
  const origin = useRef(0);
  /** The chat opens: until its first paint, nothing it shows has to stay in place. */
  const opening = useRef(true);
  /** The browser reports sizes by itself: while it does, and whether one of them changed a row's. */
  const reporting = useRef<{ changed: boolean } | null>(null);
  /** Rows were moved ahead of a render. */
  const movedAhead = useRef(false);
  const layoutRenders = useRef(0);
  /** The reader's place, where the page got too short for it: the browser moves the page into its range at once, also
   * when a finished reply's streamed text only goes a render before its row comes. */
  const lost = useRef<{ top: number; at: number; before: number; after: number } | null>(null);
  const pageHeight = useRef(0);
  /** Rows that came at the chat's end, until they are laid out. */
  const arrived = useRef(new Set<string | number | bigint>());
  const touching = useRef(false);
  /** The reader went to the chat's beginning by a key, and nowhere else since: they want to see it. Rows measured above
   * what is in view don't move it out of view. */
  const toBeginning = useRef(false);
  /** The reader drags the page's scroll bar. */
  const dragging = useRef(false);
  /** Which way the reader goes through the chat, and how far they got that way: what loads in view grows away from the
   * rows they come from. A small move back doesn't turn it. */
  const reading = useRef({ down: false, reached: 0 });
  const noteReading = useCallback(() => {
    const { down, reached } = reading.current;
    const top = window.scrollY;
    if (down ? top >= reached : top <= reached) reading.current.reached = top;
    else if (Math.abs(top - reached) > window.innerHeight / 4) reading.current = { down: !down, reached: top };
  }, []);
  const height = useRef(0);
  const anchor = useRef<(() => number) | null>(null);
  /** Counts holds and navigations: a hold whose number is no longer current has been replaced. */
  const holds = useRef(0);
  /** Whether a `holdPlace` hold is running (its row may have disappeared, so the anchor is unset). */
  const holding = useRef(false);
  /** The row a render started to hold, until its effects do. */
  const toHold = useRef<string | null>(null);
  const keysRef = useRef(keys);
  const placesRef = useRef(places);
  const instance = useRef<Virtualizer<Window, Element> | null>(null);
  if (keysRef.current !== keys && keysRef.current.length > 0) {
    const known = new Set(keysRef.current);
    let last = keys.length - 1;
    for (; last >= 0 && !known.has(keys[last]!); last--) arrived.current.add(keys[last]!);
    const rows = instance.current;
    const present = new Set(keys);
    const went = keysRef.current.some((key) => !present.has(key));
    const came = keys.some((key, index) => index < last && !known.has(key));
    // Rows went, or came between others while one is held, such as those of the folds above it.
    if (rows && !opening.current && (went || (came && anchor.current !== null))) {
      rows.getTotalSize(); // Computes the places anew if a size changed.
      const now = rowsByContent(keysRef.current, placesRef.current, keys, places);
      keepHeights(rows.itemSizeCache, keysRef.current, placesRef.current, keys, places);
      const atEnd = liveEnd?.isShown();
      if (!atEnd || placesRef.current.gaps !== places.gaps)
        origin.current -= movedPlace(rows, anchor.current?.() ?? -1, placesRef.current, places, keys, now, (index) => rows.itemSizeCache.get(keys[index]!) ?? estimate(index) + 0.5);
      // Rows went, such as what somebody deleted, and rows behind them can be measured anew: the first one in view that
      // stays is held meanwhile, unless another row is. A page that follows the chat's end stays there.
      const stays = atEnd || anchor.current !== null ? -1 : firstRowThatStays(rows, (index) => now(index) !== undefined);
      if (stays >= 0) {
        const key = keys[now(stays)!]!;
        anchor.current = () => keysRef.current.indexOf(key);
        holding.current = true;
        toHold.current = key;
      }
    } else if (rows && !opening.current && !came && !liveEnd?.isShown()) {
      // The same rows: some above the reader's place that were never measured are estimated anew, now that their items are
      // loaded.
      rows.getTotalSize();
      const before = rows.measurementsCache;
      const held = anchor.current?.() ?? -1;
      const place = held >= 0 ? held : before.findIndex((row) => row.end > window.scrollY);
      for (let index = 0; index < place; index++) if (!rows.itemSizeCache.has(before[index]!.key)) origin.current -= estimate(index) + 0.5 - before[index]!.size;
    }
  }
  keysRef.current = keys;
  placesRef.current = places;
  const placeholderRef = useRef(isPlaceholder);
  placeholderRef.current = isPlaceholder;
  /** Rows last measured while showing a placeholder. */
  const measuredPlaceholders = useRef(new Set<string | number | bigint>());
  const settleTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [, render] = useReducer((value: number) => value + 1, 0);
  const keepIndex = useMemo(() => (keep === null ? -1 : keys.indexOf(keep)), [keep, keys]);
  // Rendered in index order like the others, so it paints and tabs in its place.
  const rangeExtractor = useCallback(
    (range: Range) => {
      const indexes = defaultRangeExtractor(range);
      if (keepIndex < 0 || keepIndex >= range.count) return indexes;
      const first = indexes[0];
      const last = indexes.at(-1);
      if (first === undefined || last === undefined) return [keepIndex];
      if (keepIndex < first) return [keepIndex, ...indexes];
      if (keepIndex > last) return [...indexes, keepIndex];
      return indexes;
    },
    [keepIndex],
  );
  const virtualizer = useWindowVirtualizer({
    count: keys.length,
    getItemKey: (index) => keys[index]!,
    estimateSize: (index) => estimate(index) + 0.5,
    overscan: OVERSCAN,
    scrollMargin,
    paddingStart: origin.current,
    rangeExtractor,
    // The first render shows the rows at the chat's end, by their estimates, or at its start.
    initialRect: { width: window.innerWidth, height: window.innerHeight },
    ...(liveEnd && !liveEnd.opensAtStart ? { initialOffset: () => Math.max(0, keys.reduce((height, _key, index) => height + estimate(index), 0) - window.innerHeight) } : {}),
    measureElement: (element, entry, instance) => {
      if (entry && !reporting.current) {
        const report = { changed: false };
        reporting.current = report;
        // Once the frame's reports are all in, and before its paint.
        queueMicrotask(() => {
          reporting.current = null;
          if (!report.changed) return;
          placeRows(instance);
          movedAhead.current = true;
        });
        // What is below the rows may have changed in this frame too: they are looked at from the page's end.
        liveEnd?.follow();
      }
      return measureElement(element, entry, instance);
    },
    onChange: () => {
      if (reporting.current) reporting.current.changed = true;
    },
  });
  instance.current = virtualizer;
  const setOrigin = (value: number) => {
    virtualizer.options.paddingStart = origin.current = value;
  };
  const top = virtualizer.scrollOffset ?? 0;
  if (top <= 0 && (toBeginning.current || dragging.current)) setOrigin(0);
  const total = virtualizer.getTotalSize();
  if (!dragging.current) height.current = total;
  else if (top > 0 && top - scrollMargin + window.innerHeight >= Math.min(height.current, total)) setOrigin(origin.current + height.current - total);
  // The view's rows with the overscan: the rendered rows but a kept row outside them.
  const range = virtualizer.calculateRange();
  const view = range ? { first: Math.max(0, range.startIndex - OVERSCAN), last: Math.min(keys.length - 1, range.endIndex + OVERSCAN) } : null;

  // Apply the inverse size delta to the list origin, keeping the visible rows
  // and the live content below them stationary. Unlike a scrollTo write, this
  // does not cancel WebKit's touch momentum. Update the option immediately so
  // subsequent measurements in this same batch use the corrected coordinates.
  // The scroll position is read live: the virtualizer's `scrollOffset` follows
  // scroll events, so it can lag a programmatic scroll.
  virtualizer.shouldAdjustScrollPositionOnItemSizeChange = (item, delta, instance) => {
    const placeholder = placeholderRef.current(item.index);
    const loaded = measuredPlaceholders.current.has(item.key) && !placeholder;
    if (placeholder) measuredPlaceholders.current.add(item.key);
    else measuredPlaceholders.current.delete(item.key);
    if (opening.current) return false;
    const firstMeasurement = !instance.itemSizeCache.has(item.key) || loaded;
    const anchorIndex = anchor.current?.() ?? -1;
    let aboveViewport: boolean;
    if (anchorIndex >= 0) {
      aboveViewport = item.index < anchorIndex;
    } else if (arrived.current.has(item.key)) {
      // A finished reply's row takes the place of its streamed text, which the reader may be in the middle of: it stays
      // where it starts.
      aboveViewport = false;
    } else if (reporting.current && liveEnd?.isShown()) {
      // The end stays where it is: the row grows upward.
      aboveViewport = true;
    } else {
      const offset = typeof window === "undefined" ? (instance.scrollOffset ?? 0) : window.scrollY;
      // The virtualizer hears of a scroll first, and measures the rows it brings.
      noteReading();
      aboveViewport = firstMeasurement
        ? item.start < offset || (!holding.current && !reading.current.down && precedesMeasuredRowInView(item.index, instance, offset))
        : item.end <= offset;
    }
    if (!aboveViewport) return false;
    origin.current -= delta;
    instance.options.paddingStart = origin.current;
    return false;
  };

  /** Keep a row in place while a navigation brings it into view: `index` reads its current index; null ends it. */
  const anchorTo = useCallback((index: (() => number) | null) => {
    holds.current++;
    holding.current = false;
    anchor.current = index;
  }, []);

  /** Keep the row with `key` in place while the rows around it change: the reader opened or closed it. */
  const holdPlace = useCallback(
    (key: string) => {
      const hold = ++holds.current;
      const index = () => keysRef.current.indexOf(key);
      anchor.current = index;
      holding.current = true;
      const started = performance.now();
      let quiet = started;
      let frame = 0;
      const release = () => {
        cancelAnimationFrame(frame);
        for (const event of ANCHOR_CANCEL_EVENTS) window.removeEventListener(event, release, { capture: true });
        if (holds.current !== hold) return;
        anchor.current = null;
        holding.current = false;
      };
      const check = () => {
        if (holds.current !== hold) return release();
        const now = performance.now();
        if (renderedRowsChanging(virtualizer)) quiet = now;
        if (now - quiet >= ANCHOR_SETTLE_MS || now - started > ANCHOR_MAX_MS) return release();
        frame = requestAnimationFrame(check);
      };
      frame = requestAnimationFrame(check);
      // On the way down: the key press that chose this in a menu is still on its way up, and must not end it.
      for (const event of ANCHOR_CANCEL_EVENTS) window.addEventListener(event, release, { capture: true, passive: true });
    },
    [virtualizer],
  );
  useLayoutEffect(() => {
    const first = keysRef.current[0];
    if (liveEnd?.opensAtStart && first !== undefined) holdPlace(first);
  }, [holdPlace, liveEnd]);
  useLayoutEffect(() => {
    const key = toHold.current;
    toHold.current = null;
    if (key !== null) holdPlace(key);
  });

  const settle = useCallback(() => {
    if (settleTimer.current !== null) clearTimeout(settleTimer.current);
    settleTimer.current = setTimeout(() => {
      settleTimer.current = null;
      if (touching.current || dragging.current || shouldSuspendAutoScroll()) return;
      const correction = origin.current;
      if (correction === 0) return;
      const position = getDocumentScrollPosition();
      const offset = position.top;
      // Let Safari finish its elastic overscroll before changing coordinates.
      if (isElasticScroll(position)) return;
      const nextOffset = Math.max(0, offset - correction);
      // Commit the new row positions and scroll offset in one task, before
      // paint. The old origin has already compensated the entire size change.
      flushSync(() => {
        origin.current = 0;
        // Select the range for the corrected viewport in the same render,
        // including when a large disclosure exceeds the overscan distance.
        virtualizer.scrollOffset = nextOffset;
        render();
      });
      // A reader who follows the chat's end went along with it in that render.
      if (!liveEnd?.isShown()) movePage(nextOffset);
      reading.current.reached += window.scrollY - offset;
    }, 200);
  }, [liveEnd, virtualizer]);

  useEffect(() => {
    const start = () => {
      touching.current = true;
    };
    const end = () => {
      touching.current = false;
      settle();
    };
    window.addEventListener("scroll", noteReading, { passive: true });
    window.addEventListener("touchstart", start, { passive: true });
    window.addEventListener("touchend", end, { passive: true });
    window.addEventListener("touchcancel", end, { passive: true });
    window.addEventListener("scroll", settle, { passive: true });
    document.addEventListener("focusout", settle);
    const forget = (event: Event) => {
      lost.current = null;
      toBeginning.current = event instanceof KeyboardEvent && (event.key === "Home" || (event.key === "ArrowUp" && event.metaKey));
    };
    for (const event of ANCHOR_CANCEL_EVENTS) window.addEventListener(event, forget, { passive: true });
    const letGo = (event: Event) => {
      if (event instanceof PointerEvent && event.type === "pointermove" && event.buttons !== 0) return;
      for (const name of LET_GO_EVENTS) window.removeEventListener(name, letGo);
      dragging.current = false;
      render();
      settle();
    };
    // A press on the page's own scroll bar is one on the document, beside its content.
    const grab = (event: PointerEvent) => {
      if (event.button !== 0 || event.target !== document.documentElement) return;
      dragging.current = true;
      for (const name of LET_GO_EVENTS) window.addEventListener(name, letGo, { passive: true });
    };
    window.addEventListener("pointerdown", grab, { passive: true });
    return () => {
      window.removeEventListener("scroll", noteReading);
      window.removeEventListener("pointerdown", grab);
      for (const name of LET_GO_EVENTS) window.removeEventListener(name, letGo);
      for (const event of ANCHOR_CANCEL_EVENTS) window.removeEventListener(event, forget);
      window.removeEventListener("touchstart", start);
      window.removeEventListener("touchend", end);
      window.removeEventListener("touchcancel", end);
      window.removeEventListener("scroll", settle);
      document.removeEventListener("focusout", settle);
      if (settleTimer.current !== null) clearTimeout(settleTimer.current);
    };
  }, [noteReading, settle]);

  // Measurements can also change while idle (disclosures, fonts, or resizing).
  useEffect(() => {
    if (origin.current !== 0) settle();
  });

  // Every render, before the browser paints it.
  useLayoutEffect(() => {
    // A render sets only what differs from the one before it, not from where the rows were moved to meanwhile.
    if (movedAhead.current) placeRows(virtualizer);
    movedAhead.current = false;
    const page = getDocumentScrollPosition();
    const place = virtualizer.scrollOffset ?? 0;
    // Only a place the page had: Safari's rubber band goes past it.
    if (page.height < pageHeight.current && place > maxScrollTop(page) + 1 && place <= pageHeight.current - page.viewport + 1)
      lost.current ??= { top: place, at: performance.now(), before: pageHeight.current, after: page.height };
    pageHeight.current = page.height;
    let changed = false;
    for (const [key, element] of virtualizer.elementsCache) {
      if (!element.isConnected) continue;
      const height = (element as HTMLElement).offsetHeight;
      if (virtualizer.itemSizeCache.get(key) === height) continue;
      virtualizer.resizeItem(virtualizer.indexFromElement(element), height);
      changed = true;
    }
    const moved = liveEnd?.follow();
    if (moved || (opening.current && virtualizer.scrollOffset !== window.scrollY)) {
      virtualizer.scrollOffset = window.scrollY; // Its scroll event says so only in the next frame.
      changed = true;
    }
    if (changed && layoutRenders.current < MAX_LAYOUT_RENDERS) {
      layoutRenders.current += 1;
      render();
    } else {
      layoutRenders.current = 0;
      if (opening.current) reading.current = { down: liveEnd?.opensAtStart === true, reached: window.scrollY };
      opening.current = false;
      arrived.current.clear();
      const laidOut = getDocumentScrollPosition();
      pageHeight.current = laidOut.height;
      const left = lost.current;
      if (left && (liveEnd?.isShown() || performance.now() - left.at > LOST_PLACE_MS)) lost.current = null;
      // Long enough for the place again, or for its end: a finished reply can be a little shorter than what streamed.
      else if (left && (left.top <= maxScrollTop(laidOut) || laidOut.height > (left.before + left.after) / 2)) {
        lost.current = null;
        if (movePage(left.top)) virtualizer.scrollOffset = window.scrollY;
      }
    }
  });
  /** Renders the rows where the page is, which its scroll event would name only in the next frame. */
  const renderHere = useCallback(() => {
    virtualizer.scrollOffset = window.scrollY;
    flushSync(render);
  }, [virtualizer]);
  useLayoutEffect(() => {
    if (!liveEnd) return;
    liveEnd.render = renderHere;
    return () => {
      liveEnd.render = null;
    };
  }, [liveEnd, renderHere]);

  /** Moves the page to `top` (a navigation to a row), with the rows there. Returns whether it moved. */
  const moveTo = useCallback(
    (top: number) => {
      const moved = movePage(top);
      // Before the paint, and outside of the effect that may have called this.
      if (moved) queueMicrotask(renderHere);
      return moved;
    },
    [renderHere],
  );

  return { virtualizer, view, height: height.current, holdPlace, anchorTo, moveTo };
}

/** The transcript's rows, as a navigation to one of them uses them. */
export type TranscriptRows = Pick<ReturnType<typeof useChatHistoryVirtualizer>, "virtualizer" | "anchorTo" | "moveTo">;
