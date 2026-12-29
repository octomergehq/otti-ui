import { useEffect, type RefObject } from "react";
import { movePage } from "./move-page";
import { pageCoverEdges } from "./page-covers";

/** Clear of the arrow to the latest messages too, which floats over the chat's message box. */
const CLEAR_OF_BOX_PX = 60;
const CLEAR_OF_TOP_PX = 8;
/** The transcript gives an opened editor its room, and the editor its last height, within a few frames. */
const SETTLES_MS = 500;
const OWN_MOVES = ["wheel", "touchstart", "pointerdown", "keydown"] as const;

/** Where the line with the caret in `element` is; null without one. */
function writtenLine(element: HTMLElement): DOMRect | null {
  const selection = document.getSelection();
  const node = selection?.focusNode;
  if (!selection || !node || !element.contains(node)) return null;
  const caret = document.createRange();
  caret.setStart(node, selection.focusOffset);
  // An empty line has a break in the place of a box.
  const at = node.childNodes[selection.focusOffset] ?? node.lastChild;
  return [caret.getBoundingClientRect(), at instanceof Element ? at.getBoundingClientRect() : null].find((rect) => rect?.height) ?? null;
}

/**
 * An editor that opens in the transcript, where its message stands, may open under the chat's message box, with its Send
 * out of reach, or under the page's header, with the start of its text. The page moves until it shows whole, or as much
 * of it as fits from its top, unless the person moves the page or types first. Later, as its row or the message box grows
 * (lines are added, a banner comes), the page keeps its end in view if it was; and a key pressed in it brings the line
 * with the caret into view, and its end if both fit. On a phone the message box gives way to it instead (composer.css),
 * and nothing moves.
 */
export function useShownWhole(box: RefObject<HTMLElement | null>, enabled: boolean) {
  useEffect(() => {
    const element = box.current;
    if (!enabled || !element) return;
    // Where it starts and ends, and what shows of the page between the header and the message box. `textTop`: the line
    // about a text that is too long stays over the text's start (text-file.tsx).
    const place = () => {
      const rect = element.getBoundingClientRect();
      const covers = pageCoverEdges(element, rect);
      const notice = element.querySelector("[data-covers-text]");
      const top = Math.max(covers.top, 0) + CLEAR_OF_TOP_PX;
      return { start: rect.top, end: rect.bottom, top, bottom: covers.bottom, textTop: notice ? Math.max(top, notice.getBoundingClientRect().bottom + CLEAR_OF_TOP_PX) : top };
    };
    const move = (by: number) => {
      if (Math.abs(by) >= 1) movePage(window.scrollY + by);
    };

    const started = performance.now();
    let frame = 0;
    const show = () => {
      const { start, end, top, bottom } = place();
      if (bottom === Infinity) return;
      move(start < top ? start - top : Math.max(0, Math.min(end + CLEAR_OF_BOX_PX - bottom, start - top)));
      if (performance.now() - started < SETTLES_MS) frame = requestAnimationFrame(show);
    };
    const stop = () => {
      cancelAnimationFrame(frame);
      for (const event of OWN_MOVES) window.removeEventListener(event, stop, { capture: true });
    };
    for (const event of OWN_MOVES) window.addEventListener(event, stop, { capture: true, passive: true });
    frame = requestAnimationFrame(show);

    /** How far its end was above the message box when it was last looked at; below zero: under it. */
    let above = 0;
    const look = () => {
      const { end, bottom } = place();
      above = bottom - end;
    };
    look();
    // Before the paint of the frame that shows the change.
    const observer = new ResizeObserver(() => {
      const { start, end, top, bottom, textTop } = place();
      if (above >= 0 && above !== Infinity) {
        // It keeps the distance it had, or the one it opens at, as long as the line being written shows.
        const by = end + Math.min(above, CLEAR_OF_BOX_PX) - bottom;
        const line = writtenLine(element);
        if (by > 0) move(Math.max(0, Math.min(by, line ? line.top - textTop : start - top)));
      }
      look();
    });
    // Its row, which also grows above it: ‹ 1/2 › once somebody else has edited the same message.
    observer.observe(element.closest("[data-row-key]") ?? element);
    const messageBox = document.querySelector("[data-page-cover='bottom']");
    if (messageBox) observer.observe(messageBox);
    window.addEventListener("scroll", look, { passive: true });

    let key = 0;
    const showLine = () => {
      const line = element.isConnected ? writtenLine(element) : null;
      const { end, bottom, textTop } = place();
      if (!line || bottom === Infinity) return;
      if (line.top < textTop) move(line.top - textTop);
      else if (line.bottom > bottom) move(Math.min(end + CLEAR_OF_BOX_PX - bottom, line.top - textTop));
    };
    const onKeyDown = () => {
      cancelAnimationFrame(key);
      key = requestAnimationFrame(showLine);
    };
    element.addEventListener("keydown", onKeyDown);
    return () => {
      stop();
      observer.disconnect();
      window.removeEventListener("scroll", look);
      cancelAnimationFrame(key);
      element.removeEventListener("keydown", onKeyDown);
    };
  }, [box, enabled]);
}
