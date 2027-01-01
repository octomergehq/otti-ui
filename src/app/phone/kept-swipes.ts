/**
 * In the iPhone app a swipe to the right opens the app's sidebar, wherever it starts on the page. Some things on a page take a
 * finger's sideways moves themselves: a chart that shows the value under it, a handle, an app embedded in a chat. So the app
 * tells the page where a finger comes down (`touch`), and the page keeps one that comes down on such a thing (`keepSwipes`).
 * They say so to the browser with their `touch-action`; a frame's document can't be asked, so a frame keeps all. What scrolls
 * sideways needs none of this: the app sees how far it can still scroll.
 */
import { isAppSidebar, phone, tellApp } from "./bridge";

/** A swipe to the left that starts this close to the screen's right edge closes the app's sidebar, also on a chat, which keeps any
 * other for what it uncovers. */
export const CLOSING_EDGE_PX = 24;
/** Whether a swipe that starts here is not the chat's under it, but closes the app's sidebar. */
export const startsAtClosingEdge = (x: number) => isAppSidebar && x >= window.innerWidth - CLOSING_EDGE_PX;

/** Whether the browser leaves sideways moves that start here to the page. */
function takesSideways(target: Element | null): boolean {
  if (target instanceof HTMLIFrameElement) return true;
  for (let element = target; element; element = element.parentElement) {
    const allowed = getComputedStyle(element).touchAction;
    if (allowed !== "auto" && allowed !== "manipulation" && !/pan-(x|right)/.test(allowed)) return true;
  }
  return false;
}

/** A finger came down at this place of the screen's page. */
export function keepSwipeAt(x: number, y: number) {
  const { offsetLeft = 0, offsetTop = 0, scale = 1 } = window.visualViewport ?? {};
  if (takesSideways(document.elementFromPoint(x / scale + offsetLeft, y / scale + offsetTop))) tellApp(phone?.keepSwipes?.("all"));
}
