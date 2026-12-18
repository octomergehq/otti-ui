import { useEffect, useRef, type RefObject } from "react";
import type { Virtualizer } from "@tanstack/react-virtual";
import type { ChatSearchSelection } from "./chat-search";
import { ANCHOR_CANCEL_EVENTS, ANCHOR_MAX_MS, ANCHOR_SETTLE_MS, renderedRowsChanging } from "./use-chat-history-virtualizer";
import { scrollRowIntoView } from "./use-transcript-jump";

/**
 * Render the target first, then correct estimated row heights and the sticky
 * search overlay. While it corrects, the target is the virtualizer's anchor
 * (`anchorTo`): rows above it that change size are compensated, and it
 * and the rows after it grow downward. In a folded transcript the rows
 * around a match hold items far from it, which load after the navigation:
 * it ends once the match has stayed in place, and the rendered rows have
 * loaded and been measured, for a moment. Wheel, touch, key or pointer input
 * ends it: user navigation wins. Only a new selection (or its row appearing)
 * moves the view: the match's row index changes when the reader opens or
 * closes tool work above it, and that must not scroll back to the match.
 */
export function useChatSearchNavigation(
  selection: ChatSearchSelection | null,
  index: number,
  virtualizer: Virtualizer<Window, Element>,
  container: RefObject<HTMLDivElement | null>,
  anchorTo?: (index: (() => number) | null) => void,
) {
  const indexRef = useRef(index);
  indexRef.current = index;
  const present = !!selection && index >= 0;
  useEffect(() => {
    if (!selection || !present) return;
    const indexOf = () => indexRef.current;
    const started = performance.now();
    let corrected = started;
    let frame = 0;
    let done = false;
    const finish = () => {
      if (done) return;
      done = true;
      cancelAnimationFrame(frame);
      anchorTo?.(null);
      for (const event of ANCHOR_CANCEL_EVENTS) window.removeEventListener(event, finish);
    };
    // Just below the search panel.
    const top = () => (container.current?.querySelector('[aria-label="Conversation search"]')?.getBoundingClientRect().bottom ?? 64) + 12;
    const align = () => {
      if (done) return;
      const now = performance.now();
      const row = container.current?.querySelector<HTMLElement>('[data-search-match="true"]');
      const placed = row?.dataset.itemId === selection.id;
      if (placed) {
        const delta = row.getBoundingClientRect().top - top();
        if (Math.abs(delta) > 2) {
          window.scrollBy({ top: delta, behavior: "instant" });
          corrected = now;
        }
      } else {
        scrollRowIntoView(virtualizer, indexOf(), top());
        corrected = now;
      }
      if (renderedRowsChanging(virtualizer)) corrected = now;
      const settled = placed && now - corrected >= ANCHOR_SETTLE_MS;
      if (settled || now - started > ANCHOR_MAX_MS) return finish();
      frame = requestAnimationFrame(align);
    };
    anchorTo?.(indexOf);
    scrollRowIntoView(virtualizer, indexOf(), top());
    frame = requestAnimationFrame(align);
    for (const event of ANCHOR_CANCEL_EVENTS) window.addEventListener(event, finish, { passive: true });
    return finish;
    // Later row changes don't restart a navigation (see above).
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selection, present]);
}
