import { useEffect, useRef, type RefObject } from "react";
import { coarsePointer } from "@/app/takeover/device";
import { pageCoverEdges } from "./page-covers";
import { ANCHOR_CANCEL_EVENTS, ANCHOR_MAX_MS, ANCHOR_SETTLE_MS, renderedRowsChanging, type TranscriptRows } from "./use-chat-history-virtualizer";

/**
 * A row to bring into view; `navigation` changes with every request, so the same row can be requested again. `answer`:
 * the call whose request to the user the reader answers in the row: the request's card (`data-answers`) comes to the
 * top instead, once it shows, and takes the focus.
 */
export type TranscriptJump = { key: string; navigation: number; pulse?: boolean; answer?: string };

/** Puts the focus where a request's card is answered: its first field. The card itself takes it without a field, with
 * one that is out of view (a long text comes first, which the space bar scrolls), and on a touch screen, where a field's
 * keyboard would cover what the request says. */
function focusCard(card: HTMLElement) {
  const field = coarsePointer() ? null : card.querySelector<HTMLElement>("input:enabled, select:enabled, textarea:enabled");
  const bottom = Math.min(window.innerHeight, pageCoverEdges(card, card.getBoundingClientRect()).bottom);
  const shown = field && field.getBoundingClientRect().bottom <= bottom ? field : card;
  shown.focus({ preventScroll: true });
}

/**
 * Scroll so row `index` starts `inset` px below the top of the view, by the
 * virtualizer's measurements (estimates for rows not measured yet). This
 * does not use `virtualizer.scrollToIndex`: after it, the virtualizer
 * re-scrolls to its own target (the row at the very top) for up to five
 * seconds whenever measurements change, which would undo a navigation's
 * corrections below the header.
 */
export function scrollRowIntoView({ virtualizer, moveTo }: TranscriptRows, index: number, inset: number, onScrollWrite?: () => void) {
  const target = index >= 0 ? virtualizer.getOffsetForIndex(index, "start") : undefined;
  if (target) {
    moveTo(target[0] - inset);
    onScrollWrite?.();
  }
}

/**
 * The header, a notice stuck under it (the maintenance notice: the bars
 * over the page's top, page-covers.ts) and, when open, the search panel share
 * one navigation inset.
 */
export function transcriptTopInset(container: HTMLDivElement | null): number {
  const covers = container ? pageCoverEdges(container, container.getBoundingClientRect()).top : -Infinity;
  const search = container?.querySelector('[aria-label="Chat search"]')?.getBoundingClientRect().bottom ?? -Infinity;
  return Math.max(48, covers, search) + 16;
}

/**
 * Bring a transcript row to the top of the view (the rail, Alt+arrow
 * keys, a transfer's file name). Rows above it may still be estimates, so the
 * row is rendered first and its position corrected frame by frame, as the
 * search navigation does. Any wheel, touch, key or pointer input stops it.
 *
 * While the jump runs, the row is the virtualizer's anchor (`anchorTo`): rows
 * above it that change size are compensated, and it and the rows after it
 * grow downward. In a folded transcript the rows around a far message hold
 * items far from it, which load after the jump: the jump ends only once the
 * target has stayed in place, and the rendered rows have loaded and been
 * measured, for `ANCHOR_SETTLE_MS`. The row is found by its key on every
 * frame, since rows above it can change.
 */
export function useTranscriptJump(
  jump: TranscriptJump | null,
  keys: readonly string[],
  transcriptRows: TranscriptRows,
  container: RefObject<HTMLDivElement | null>,
  onScrollWrite?: () => void,
) {
  const { virtualizer, anchorTo, moveTo } = transcriptRows;
  const keysRef = useRef(keys);
  keysRef.current = keys;
  const onScrollWriteRef = useRef(onScrollWrite);
  onScrollWriteRef.current = onScrollWrite;
  const present = !!jump && keys.includes(jump.key);
  // The jump that has arrived, or that the reader's input stopped. Its row can leave the transcript and come back (a look
  // at another branch, a fold closed and opened) without taking the reader there again.
  const over = useRef<TranscriptJump | null>(null);
  useEffect(() => {
    if (!jump || !present || over.current === jump) return;
    const indexOf = () => keysRef.current.indexOf(jump.key);
    const started = performance.now();
    let corrected = started;
    let frame = 0;
    let done = false;
    let focused = false;
    let pulse: Animation | undefined;
    const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const finish = () => {
      if (done) return;
      done = true;
      cancelAnimationFrame(frame);
      anchorTo(null);
      for (const event of ANCHOR_CANCEL_EVENTS) window.removeEventListener(event, end);
    };
    const end = () => {
      over.current = jump;
      finish();
    };
    const top = () => transcriptTopInset(container.current);
    const scrollToRow = () => scrollRowIntoView(transcriptRows, indexOf(), top(), () => onScrollWriteRef.current?.());
    const align = () => {
      if (done) return;
      const now = performance.now();
      const row = container.current?.querySelector<HTMLElement>(`[data-row-key="${CSS.escape(jump.key)}"]`);
      const card = jump.answer === undefined ? null : row?.querySelector<HTMLElement>(`[data-answers="${CSS.escape(jump.answer)}"]`);
      if (row) {
        const delta = (card ?? row).getBoundingClientRect().top - top();
        let moved = false;
        if (Math.abs(delta) > 2) {
          moved = moveTo(window.scrollY + delta);
          onScrollWriteRef.current?.();
          // Near the end, the target cannot always reach the header. A clamped
          // scroll has already arrived; don't hold it for the full timeout.
          if (moved) corrected = now;
        }
        // Near the end the page grows a frame after the card loaded, and only then the card's field comes into view.
        if (card && !moved && (!focused || document.activeElement === card)) {
          focused = true;
          focusCard(card);
        }
        // The card loads after its row.
        if (jump.answer !== undefined && !card) corrected = now;
      } else {
        scrollToRow();
        corrected = now;
      }
      // Wait for the real message, not its loading placeholder. Rail navigation
      // and Answer (a request's form) pulse; scrolling and search retain
      // their own treatments.
      if (row && jump.pulse && !pulse && !reducedMotion && !row.querySelector("[data-loading]")) {
        pulse = row.animate([
          { backgroundColor: "transparent" },
          { backgroundColor: "color-mix(in oklab, var(--foreground) 7%, transparent)", offset: 0.2 },
          { backgroundColor: "transparent" },
        ], { duration: 1000, easing: "ease-out" });
      }
      if (renderedRowsChanging(virtualizer)) corrected = now;
      const settled = !!row && now - corrected >= ANCHOR_SETTLE_MS;
      if (settled || now - started > ANCHOR_MAX_MS) return end();
      frame = requestAnimationFrame(align);
    };
    anchorTo(indexOf);
    scrollToRow();
    frame = requestAnimationFrame(align);
    for (const event of ANCHOR_CANCEL_EVENTS) window.addEventListener(event, end, { passive: true });
    return () => {
      finish();
      pulse?.cancel();
    };
    // Only a new request (or its row appearing for the first time) moves the view; later row changes don't restart it.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [jump, present]);
}
