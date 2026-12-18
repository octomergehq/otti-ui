import { useCallback, useEffect, useMemo, useReducer, useRef } from "react";
import { flushSync } from "react-dom";
import { defaultRangeExtractor, useWindowVirtualizer, type Range, type Virtualizer } from "@tanstack/react-virtual";
import { getDocumentScrollPosition, isElasticScroll, shouldSuspendAutoScroll } from "./auto-scroll-state";

/** Rows rendered beyond each end of the view. */
const OVERSCAN = 8;

/**
 * A row held in place (a navigation's target, or a row the reader opened or
 * closed) is released once it and the rendered rows have stayed still this
 * long, and after the maximum at the latest.
 */
export const ANCHOR_SETTLE_MS = 400;
export const ANCHOR_MAX_MS = 8000;

/** Input that releases a held row: the reader scrolls, types or clicks. */
export const ANCHOR_CANCEL_EVENTS = ["wheel", "touchstart", "keydown", "pointerdown"] as const;

/**
 * Whether rendered rows (the view and the virtualizer's overscan) may still
 * change size: a row shows a placeholder for an item that is loading, or the
 * virtualizer has not measured a row at its current height yet. Rows show
 * their content before the virtualizer measures them (after layout), and a
 * long task can hold that measurement back past the settle time. A held row
 * stays held until neither is the case.
 */
export function renderedRowsChanging(virtualizer: Virtualizer<Window, Element>): boolean {
  for (const [key, element] of virtualizer.elementsCache) {
    if (!element.isConnected) continue;
    if (element.querySelector("[data-loading]")) return true;
    const measured = virtualizer.itemSizeCache.get(key);
    if (measured === undefined || Math.abs(measured - (element as HTMLElement).offsetHeight) > 1) return true;
  }
  return false;
}

/**
 * Whether a row measured for the first time sits above a row already measured
 * in view. Such a row appeared above what the reader sees, for example an older
 * item replacing its placeholder: its size is compensated like a row
 * above the viewport, so the measured rows below it stay still.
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
 * `isPlaceholder` says which rows show a placeholder for an item that is not
 * loaded yet. A row keeps its key while its item loads, so every size
 * change goes through the compensation above; content replacing a placeholder
 * counts as the row's first measurement.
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
) {
  const origin = useRef(0);
  const touching = useRef(false);
  const anchor = useRef<(() => number) | null>(null);
  /** Counts holds and navigations: a hold whose number is no longer current has been replaced. */
  const holds = useRef(0);
  /** Whether a `holdPlace` hold is running (its row may have disappeared, so the anchor is unset). */
  const holding = useRef(false);
  const keysRef = useRef(keys);
  keysRef.current = keys;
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
  });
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
    const firstMeasurement = !instance.itemSizeCache.has(item.key) || loaded;
    const anchorIndex = anchor.current?.() ?? -1;
    let aboveViewport: boolean;
    if (anchorIndex >= 0) {
      aboveViewport = item.index < anchorIndex;
    } else {
      const offset = typeof window === "undefined" ? (instance.scrollOffset ?? 0) : window.scrollY;
      aboveViewport = firstMeasurement
        ? item.start < offset || (!holding.current && precedesMeasuredRowInView(item.index, instance, offset))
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
        for (const event of ANCHOR_CANCEL_EVENTS) window.removeEventListener(event, release);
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
      for (const event of ANCHOR_CANCEL_EVENTS) window.addEventListener(event, release, { passive: true });
    },
    [virtualizer],
  );

  const settle = useCallback(() => {
    if (settleTimer.current !== null) clearTimeout(settleTimer.current);
    settleTimer.current = setTimeout(() => {
      settleTimer.current = null;
      if (touching.current || shouldSuspendAutoScroll()) return;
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
      window.scrollTo({ top: nextOffset, behavior: "instant" });
    }, 200);
  }, [virtualizer]);

  useEffect(() => {
    const start = () => {
      touching.current = true;
    };
    const end = () => {
      touching.current = false;
      settle();
    };
    window.addEventListener("touchstart", start, { passive: true });
    window.addEventListener("touchend", end, { passive: true });
    window.addEventListener("touchcancel", end, { passive: true });
    window.addEventListener("scroll", settle, { passive: true });
    document.addEventListener("focusout", settle);
    return () => {
      window.removeEventListener("touchstart", start);
      window.removeEventListener("touchend", end);
      window.removeEventListener("touchcancel", end);
      window.removeEventListener("scroll", settle);
      document.removeEventListener("focusout", settle);
      if (settleTimer.current !== null) clearTimeout(settleTimer.current);
    };
  }, [settle]);

  // Measurements can also change while idle (disclosures, fonts, or resizing).
  useEffect(() => {
    if (origin.current !== 0) settle();
  });

  return { virtualizer, view, holdPlace, anchorTo };
}
