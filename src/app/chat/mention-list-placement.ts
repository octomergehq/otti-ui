/**
 * Where a prompt editor's `@` and `/` lists open (prompt-editor.tsx), one at a time. It opens above
 * the field, as it always did, unless its full height doesn't fit between the
 * field and the top of what the page shows and there is more room below: a
 * field near the top, such as New Chat's composer in a short window or a
 * message editor at the top of the transcript, opens it below. On either side
 * it is never taller than the room there, so none of it goes out of view past
 * the window's edge, a phone's keyboard, a scroll container around the field
 * or a bar over the page's edge, such as the app's header (they used to cut
 * off its top). When neither side has room for even its heading and one
 * session (a short window, a tall field), it moves down over the top of the
 * field instead of losing its first options.
 *
 * The side follows the room around the field, not the options, so the list
 * stays on its side while typing changes them. The list stays inside the
 * field's box, its containing block, without a portal or fixed position: it
 * moves with the field, also with a phone's keyboard up (composer.css), and it
 * works inside a dialog. While it is open it is placed again whenever the field
 * resizes or moves: typing a new line, scrolling, resizing, the keyboard.
 */
import { useLayoutEffect, type RefObject } from "react";
import { pageCoverEdges } from "./page-covers";

type MentionListSide = "above" | "below";

interface MentionListPlacement {
  side: MentionListSide;
  /** In CSS pixels. */
  maxHeight: number;
  /** How far a list above the field moves down over it, in CSS pixels: only when neither side has room for the list's minimum. */
  overlap: number;
}

/** Room the list keeps from the edge of what the page shows. */
const EDGE_GAP_PX = 8;
/** However cramped the page, the list keeps room for its heading and one session. */
const MIN_LIST_HEIGHT_PX = 84;

/**
 * The vertical extent, in client coordinates, where the absolutely positioned
 * children of `field` (at `rect`) show: the visual viewport (a phone's keyboard
 * covers the rest of the layout viewport), narrowed by every ancestor that
 * clips its overflow, such as a scroll container, and by the bars over the
 * page's edges.
 */
function visibleExtent(field: HTMLElement, rect: DOMRect): { top: number; bottom: number } {
  const root = document.documentElement;
  // Client coordinates follow the layout viewport in Chromium and the visual
  // viewport in Safari (use-composer-keyboard-inset.ts); the root's top
  // places either in the document. Pinch zoom keeps the layout viewport: the
  // reader pans the zoomed page.
  const rootTop = root.getBoundingClientRect().top;
  const viewport = window.visualViewport;
  const visual = viewport && Math.abs(viewport.scale - 1) <= 0.01 ? viewport : null;
  let top = rootTop + (visual ? visual.pageTop : window.scrollY);
  let bottom = top + (visual ? visual.height : root.clientHeight);
  // The body's and the root's overflow is the viewport's.
  for (let node: HTMLElement | null = field; node && node !== document.body && node !== root; node = node.parentElement) {
    const style = getComputedStyle(node);
    if (style.overflowY !== "visible") {
      const clipTop = node.getBoundingClientRect().top + node.clientTop;
      top = Math.max(top, clipTop);
      bottom = Math.min(bottom, clipTop + node.clientHeight);
    }
    // No ancestor further out clips a fixed box or what it holds.
    if (style.position === "fixed") break;
  }
  // A bar fixed or stuck over an edge of the page, such as the app's header or
  // the chat's composer, hides what passes under it where it spans the field.
  const covers = pageCoverEdges(field, rect);
  return { top: Math.max(top, covers.top), bottom: Math.min(bottom, covers.bottom) };
}

/** The side of `field` the `@` list opens on, and its height limit there. */
function mentionListPlacement(field: HTMLElement): MentionListPlacement {
  const rem = Number.parseFloat(getComputedStyle(document.documentElement).fontSize) || 16;
  // Its full height: 20rem, and at most 45% of the window's height, so a
  // phone keeps some of the conversation in view.
  const full = Math.min(20 * rem, 0.45 * window.innerHeight);
  // Its distance from the field (the list's margin, composer.css).
  const gap = 0.25 * rem;
  const rect = field.getBoundingClientRect();
  const extent = visibleExtent(field, rect);
  const above = rect.top - gap - EDGE_GAP_PX - extent.top;
  const below = extent.bottom - EDGE_GAP_PX - gap - rect.bottom;
  if (above >= full || (above >= MIN_LIST_HEIGHT_PX && above >= below)) return { side: "above", maxHeight: Math.floor(Math.min(full, above)), overlap: 0 };
  if (below >= MIN_LIST_HEIGHT_PX) return { side: "below", maxHeight: Math.floor(Math.min(full, below)), overlap: 0 };
  // Neither side has room for the minimum (a short window, a tall field): the
  // list keeps it and moves down over the top of the field, so that its
  // heading and first options show, not pass out of view past the edge.
  return { side: "above", maxHeight: MIN_LIST_HEIGHT_PX, overlap: Math.ceil(MIN_LIST_HEIGHT_PX - above) };
}

/**
 * Places the open list (`open`: which one, null for none), a child of the field's box: its side as
 * `data-side`, its height limit as its `max-height` and a move over the field
 * as its `translate`, on opening and again whenever the field resizes or
 * moves. They are set on the element, not rendered, so placing never renders
 * the editor again and a move is placed before the frame paints.
 */
export function useMentionListPlacement(listRef: RefObject<HTMLElement | null>, open: "@" | "/" | null): void {
  useLayoutEffect(() => {
    const list = listRef.current;
    const field = list?.parentElement;
    if (!open || !list || !field) return;
    const place = () => {
      const { side, maxHeight, overlap } = mentionListPlacement(field);
      list.dataset.side = side;
      list.style.maxHeight = `${maxHeight}px`;
      list.style.translate = overlap ? `0 ${overlap}px` : "";
    };
    let frame = 0;
    const schedule = (event: Event) => {
      // The list scrolling through its own options moves nothing.
      if (event.target === list || frame) return;
      frame = requestAnimationFrame(() => {
        frame = 0;
        place();
      });
    };
    place();
    // A field that grows or shrinks moves its edges: typing a line, the composer's text growing upward.
    const resize = new ResizeObserver(place);
    resize.observe(field);
    const viewport = window.visualViewport;
    window.addEventListener("resize", schedule);
    viewport?.addEventListener("resize", schedule);
    viewport?.addEventListener("scroll", schedule);
    // Any scroll container around the field, and the page: scroll events don't bubble, but the document captures them.
    document.addEventListener("scroll", schedule, { capture: true, passive: true });
    return () => {
      cancelAnimationFrame(frame);
      resize.disconnect();
      window.removeEventListener("resize", schedule);
      viewport?.removeEventListener("resize", schedule);
      viewport?.removeEventListener("scroll", schedule);
      document.removeEventListener("scroll", schedule, { capture: true });
    };
  }, [listRef, open]);
}
