/**
 * The browser's gesture for Back, a swipe from the screen's left edge, over a dialog. WebKit starts it only while the page
 * leaves the touch alone, and what keeps the page under a dialog from scrolling (react-remove-scroll, which the dialogs
 * and drawers are made with) cancels every touch that has nothing to scroll that way, a swipe across the dialog too. So on
 * a phone, where each of them is a step that Back takes (app-history.ts), a finger that starts at the edge and moves
 * inwards is out of reach of whatever on the page would cancel it, an editor or a terminal included.
 *
 * The first page, which pulls the sidebar in with such a finger (sidebar-edge.tsx), listens on the window as well, so it
 * still hears it.
 */

/** The gesture starts within this many pixels of the edge. */
const EDGE_PX = 32;
/** The phone's layout (use-sidebar-layout.ts). */
const PHONE_QUERY = "(max-width: 767px)";

export function letEdgeGestureThrough(): () => void {
  let from: { x: number; y: number } | null = null;
  const start = (event: TouchEvent) => {
    const touch = event.touches[0];
    from = touch && event.touches.length === 1 && touch.clientX <= EDGE_PX && window.matchMedia(PHONE_QUERY).matches ? { x: touch.clientX, y: touch.clientY } : null;
  };
  const move = (event: TouchEvent) => {
    const touch = event.touches[0];
    if (from && touch && touch.clientX - from.x > Math.abs(touch.clientY - from.y)) event.stopPropagation();
  };
  // Before anything on the page sees them.
  const options = { capture: true, passive: true } as const;
  window.addEventListener("touchstart", start, options);
  window.addEventListener("touchmove", move, options);
  return () => {
    window.removeEventListener("touchstart", start, options);
    window.removeEventListener("touchmove", move, options);
  };
}
