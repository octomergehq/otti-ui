/** The nearest ancestor that scrolls `element` up and down. */
function scrollerOf(element: HTMLElement): HTMLElement | null {
  let scroller = element.parentElement;
  while (scroller && !/(auto|scroll)/.test(getComputedStyle(scroller).overflowY)) scroller = scroller.parentElement;
  return scroller;
}

/**
 * The boxes whose scrolling can move `element` on the screen: it and its ancestors, up to the page, or to a panel that
 * stays on screen (fixed or sticky), such as the one beside a chat, whose page behind doesn't move what is in it.
 */
export function scrollBoxesOf(element: Element): Element[] {
  const boxes: Element[] = [];
  for (let box: Element | null = element; box; box = box.parentElement) {
    boxes.push(box);
    if (/^(fixed|sticky)$/.test(getComputedStyle(box).position)) break;
  }
  return boxes;
}

/** Where what `scroller` scrolls shows on the screen. */
function viewOf(scroller: HTMLElement) {
  const top = scroller.getBoundingClientRect().top + scroller.clientTop;
  return { top, bottom: top + scroller.clientHeight };
}

/**
 * Scrolls `element` into view inside its nearest scrolling ancestor only. `Element.scrollIntoView` scrolls every
 * ancestor that can scroll, also one whose overflow is hidden: on a page that fits the window, it moved the app's own
 * frame and left a strip under the sidebar. `start` brings the element's top to the scroller's top and `center` its
 * middle to the scroller's middle, as far as the scroller can scroll; `nearest` scrolls only as much as it takes to show
 * the element.
 */
export function scrollIntoScroller(element: HTMLElement, block: "start" | "center" | "nearest" = "nearest") {
  const scroller = scrollerOf(element);
  if (!scroller) return;
  const box = element.getBoundingClientRect();
  const { top, bottom } = viewOf(scroller);
  let delta = 0;
  if (block === "start") delta = box.top - top;
  else if (block === "center") delta = (box.top + box.bottom - top - bottom) / 2;
  else if (box.top < top) delta = box.top - top;
  else if (box.bottom > bottom) delta = Math.min(box.bottom - bottom, box.top - top);
  if (delta) scroller.scrollTop += delta;
}

/** Scrolls `element` into its nearest scrolling ancestor's view with `over` and `under` of room around it, and no further
 * than that takes; to the middle where there isn't room for both. */
export function showInScroller(element: HTMLElement, { over, under }: { over: number; under: number }) {
  const scroller = scrollerOf(element);
  if (!scroller) return;
  const box = element.getBoundingClientRect();
  const { top, bottom } = viewOf(scroller);
  if (bottom - top < over + box.height + under) return scrollIntoScroller(element, "center");
  const delta = box.bottom + under > bottom ? box.bottom + under - bottom : Math.min(0, box.top - over - top);
  if (delta) scroller.scrollTop += delta;
}

/** How much of its nearest scrolling ancestor's view lies under `element`: less than nothing where its end is out of
 * view, and no end to it where nothing scrolls it. */
export function roomUnder(element: HTMLElement): number {
  const scroller = scrollerOf(element);
  return scroller ? viewOf(scroller).bottom - element.getBoundingClientRect().bottom : Infinity;
}
