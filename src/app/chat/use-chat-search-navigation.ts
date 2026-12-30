import { useEffect, useRef, type RefObject } from "react";
import type { ChatSearchSelection } from "./chat-search";
import { ANCHOR_CANCEL_EVENTS, ANCHOR_MAX_MS, ANCHOR_SETTLE_MS, renderedRowsChanging, type TranscriptRows } from "./use-chat-history-virtualizer";
import { scrollRowIntoView } from "./use-transcript-jump";

/**
 * Render the target first, then correct estimated row heights and the sticky
 * search overlay. While it corrects, the target is the virtualizer's anchor
 * (`anchorTo`): rows above it that change size are compensated, and it
 * and the rows after it grow downward. In a folded transcript the rows
 * around a match hold items far from it, which load after the navigation:
 * it ends once the match has stayed in place, and the rendered rows have
 * loaded and been measured, for a moment. Wheel, touch, key or pointer input
 * ends it: user navigation wins. Only a new selection (or its row appearing
 * for the first time) moves the view: the match's row index changes when the
 * reader opens or closes tool work above it, and its row leaves and comes back
 * when they look at another branch; neither must scroll back to the match.
 */
export function useChatSearchNavigation(
  selection: ChatSearchSelection | null,
  index: number,
  transcriptRows: TranscriptRows,
  container: RefObject<HTMLDivElement | null>,
) {
  const { virtualizer, anchorTo, moveTo } = transcriptRows;
  const indexRef = useRef(index);
  indexRef.current = index;
  const present = !!selection && index >= 0;
  /** The navigation that has arrived, or that the reader's input ended. */
  const over = useRef<ChatSearchSelection | null>(null);
  useEffect(() => {
    if (!selection || !present || over.current === selection) return;
    const indexOf = () => indexRef.current;
    const started = performance.now();
    let corrected = started;
    let frame = 0;
    let done = false;
    const finish = () => {
      if (done) return;
      done = true;
      cancelAnimationFrame(frame);
      anchorTo(null);
      for (const event of ANCHOR_CANCEL_EVENTS) window.removeEventListener(event, end);
    };
    const end = () => {
      over.current = selection;
      finish();
    };
    // Just below the search panel.
    const top = () => (container.current?.querySelector('[aria-label="Chat search"]')?.getBoundingClientRect().bottom ?? 64) + 12;
    const align = () => {
      if (done) return;
      const now = performance.now();
      const row = container.current?.querySelector<HTMLElement>('[data-search-match="true"]');
      const placed = row?.dataset.itemId === selection.id;
      if (placed) {
        const delta = row.getBoundingClientRect().top - top();
        if (Math.abs(delta) > 2) {
          // Near the end, the match cannot always reach the panel: a page that doesn't move has arrived.
          if (moveTo(window.scrollY + delta)) corrected = now;
        }
      } else {
        scrollRowIntoView(transcriptRows, indexOf(), top());
        corrected = now;
      }
      if (renderedRowsChanging(virtualizer)) corrected = now;
      const settled = placed && now - corrected >= ANCHOR_SETTLE_MS;
      if (settled || now - started > ANCHOR_MAX_MS) return end();
      frame = requestAnimationFrame(align);
    };
    anchorTo(indexOf);
    scrollRowIntoView(transcriptRows, indexOf(), top());
    frame = requestAnimationFrame(align);
    for (const event of ANCHOR_CANCEL_EVENTS) window.addEventListener(event, end, { passive: true });
    return finish;
    // Later row changes don't restart a navigation (see above).
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selection, present]);
}
