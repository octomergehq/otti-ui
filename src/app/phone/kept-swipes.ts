/**
 * In the iPhone app a swipe to the right opens the app's sidebar, wherever it starts on the page. Some things on a page take a
 * finger's sideways moves themselves: a chart that shows the value under it, a handle, an app embedded in a chat. So the app
 * tells the page where a finger comes down (`touch`), and the page keeps one that comes down on such a thing (`keepSwipes`).
 * They say so to the browser with their `touch-action`; a frame's document can't be asked, so a frame keeps all. What scrolls
 * sideways needs none of this: the app sees how far it can still scroll.
 *
 * In the app's own sidebar a swipe to the left closes it. Its chats keep theirs, for what they uncover (sidebar/row-swipe.tsx), and a
 * row that is dragged keeps the finger. The sidebar says beforehand where its chats are (`keepChatSwipes`), so that a quick swipe
 * needs no answer.
 */
import { isAppSidebar, phone, tellApp, type PhoneArea } from "./bridge";

/** A swipe to the left that starts this close to the screen's right edge closes the app's sidebar, also on a chat. */
const CLOSING_EDGE_PX = 24;
/** Whether a swipe that starts here is not the chat's under it, but closes the app's sidebar. */
export const startsAtClosingEdge = (x: number) => isAppSidebar && x >= window.innerWidth - CLOSING_EDGE_PX;
/** A list that scrolled has stood still for this long as the app hears where its chats are now, or a finger comes down on it. */
const STANDS_MS = 100;

/** Where the chats of a list show, as wide as the list. */
function chatAreas(list: HTMLElement): PhoneArea[] {
  const view = list.getBoundingClientRect();
  const areas: PhoneArea[] = [];
  for (const row of list.querySelectorAll("[data-session-row]")) {
    const box = row.getBoundingClientRect();
    const y = Math.max(box.top, view.top), height = Math.min(box.bottom, view.bottom) - y;
    if (height <= 0) continue;
    const last = areas.at(-1);
    // Those that follow one another are one area.
    if (last && y - last.y - last.height < 2) last.height = y + height - last.y;
    else areas.push({ x: view.x, y, width: view.width - CLOSING_EDGE_PX, height });
  }
  return areas;
}

/** Keeps the swipes on the chats of the list that shows in the app's sidebar, until the returned function is called. */
export function keepChatSwipes(list: HTMLElement): () => void {
  let told = "", timer = 0, frame = 0;
  const tell = () => {
    const areas = list.querySelector("[data-dragging]") ? "all" : chatAreas(list);
    const words = JSON.stringify(areas);
    if (words === told) return;
    told = words;
    tellApp(phone?.keepSwipes?.(areas));
  };
  const scrolled = () => {
    window.clearTimeout(timer);
    timer = window.setTimeout(tell, STANDS_MS);
  };
  const sizes = new ResizeObserver(tell);
  const measure = () => {
    sizes.disconnect();
    for (const element of [list, ...list.children]) sizes.observe(element);
  };
  const changes = new MutationObserver((records) => {
    if (records.some(({ type }) => type === "attributes")) tell();
    if (records.some(({ target }) => target === list)) measure();
    // A row that came, went or moved.
    else if (records.some(({ type, target }) => type === "childList" && target.parentElement === list)) {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(tell);
    }
  });
  measure();
  changes.observe(list, { childList: true, subtree: true, attributeFilter: ["data-dragging"] });
  list.addEventListener("scroll", scrolled, { passive: true });
  list.addEventListener("touchstart", tell, { capture: true, passive: true });
  return () => {
    window.clearTimeout(timer);
    cancelAnimationFrame(frame);
    sizes.disconnect();
    changes.disconnect();
    list.removeEventListener("scroll", scrolled);
    list.removeEventListener("touchstart", tell, { capture: true });
  };
}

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
