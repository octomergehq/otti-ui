/**
 * Scrolls `element` into view inside its nearest scrolling ancestor only. `Element.scrollIntoView` scrolls every
 * ancestor that can scroll, also one whose overflow is hidden: on a page that fits the window, it moved the app's own
 * frame and left a strip under the sidebar. `start` brings the element's top to the scroller's top, as far as the
 * scroller can scroll; `nearest` scrolls only as much as it takes to show the element.
 */
export function scrollIntoScroller(element: HTMLElement, block: "start" | "nearest" = "nearest") {
  let scroller = element.parentElement;
  while (scroller && !/(auto|scroll)/.test(getComputedStyle(scroller).overflowY)) scroller = scroller.parentElement;
  if (!scroller) return;
  const box = element.getBoundingClientRect();
  const view = scroller.getBoundingClientRect();
  const top = view.top + scroller.clientTop;
  const bottom = top + scroller.clientHeight;
  let delta = 0;
  if (block === "start") delta = box.top - top;
  else if (box.top < top) delta = box.top - top;
  else if (box.bottom > bottom) delta = Math.min(box.bottom - bottom, box.top - top);
  if (delta) scroller.scrollTop += delta;
}
