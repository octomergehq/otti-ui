import { useEffect, type RefObject } from "react";
import { movePage } from "./move-page";
import { pageCoverEdges } from "./page-covers";

/** Clear of the arrow to the latest messages too, which floats over the chat's message box. */
const CLEAR_OF_BOX_PX = 60;
const CLEAR_OF_TOP_PX = 8;
/** The transcript gives an opened editor its room, and the editor its last height, within a few frames. */
const SETTLES_MS = 500;
const OWN_MOVES = ["wheel", "touchstart", "pointerdown", "keydown"] as const;

/**
 * An editor that opens in the transcript, where its message stands, may open under the chat's message box, with its Send
 * out of reach. The page moves until it shows whole, or as much of it as fits below the page's top, unless the person
 * moves the page or types first. On a phone the message box gives way to it instead (composer.css), and nothing moves.
 */
export function useShownWhole(box: RefObject<HTMLElement | null>, enabled: boolean) {
  useEffect(() => {
    const element = box.current;
    if (!enabled || !element) return;
    const started = performance.now();
    let frame = 0;
    const show = () => {
      const rect = element.getBoundingClientRect();
      const covers = pageCoverEdges(element, rect);
      if (covers.bottom === Infinity) return;
      const by = Math.min(rect.bottom + CLEAR_OF_BOX_PX - covers.bottom, rect.top - Math.max(covers.top, 0) - CLEAR_OF_TOP_PX);
      if (by > 0) movePage(window.scrollY + by);
      if (performance.now() - started < SETTLES_MS) frame = requestAnimationFrame(show);
    };
    const stop = () => {
      cancelAnimationFrame(frame);
      for (const event of OWN_MOVES) window.removeEventListener(event, stop, { capture: true });
    };
    for (const event of OWN_MOVES) window.addEventListener(event, stop, { capture: true, passive: true });
    frame = requestAnimationFrame(show);
    return stop;
  }, [box, enabled]);
}
