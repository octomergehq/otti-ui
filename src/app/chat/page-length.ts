/** A finger's scrolling is over once it is up and the page has stood still for this long. */
const REST_MS = 200;
const TOUCH_EVENTS = ["touchmove", "touchend", "touchcancel"] as const;

let room: (() => number) | null = null;
/** How much room the kept length leaves below the page's own end: no part of the chat. 0 without a keyboard. */
export const keptRoom = () => room?.() ?? 0;

/**
 * Keeps the page as long as it is, and so what it shows in its place, while a phone's keyboard is up for the chat's
 * composer. For Safari on iOS and the web views of its apps.
 *
 * There the page scrolls up by as much as it gets shorter: when the banner of a command goes, a line of the draft is
 * deleted or the agent's work folds. Safari keeps the page within its range by the height that shows (`innerHeight`),
 * which it counts down to the page's end, behind the keyboard too, and that count is still the one from before. With
 * every command more of the chat's end went behind the composer. And Safari says where the visual viewport is only a
 * frame later, so the composer, which is placed by it, stood too low for that frame.
 *
 * So an empty box reaches down to where the page ended. Nothing moves, and what a banner covered shows again once it
 * goes. The page scrolls up only if the chat would end above the composer otherwise. Below the chat's end there is room
 * meanwhile, at most as much as the keyboard covers; a finger can scroll into it, and the page glides back.
 *
 * `onRest`: a finger's scrolling is over, and the page's place is ours again.
 */
export function createPageLength(onRest: () => void) {
  const box = document.createElement("div");
  box.setAttribute("aria-hidden", "true");
  box.style.cssText = "position: absolute; top: 0; left: 0; width: 1px; visibility: hidden; pointer-events: none;";
  document.body.append(box);
  /** How far down the box reaches; 0 without a keyboard. */
  let held = 0;
  /** The height that the keyboard leaves. */
  let visible = 0;

  /** Where the page would end without the box. */
  const ownEnd = () => Math.round(document.body.getBoundingClientRect().bottom + window.scrollY);
  room = () => held && Math.max(0, held - ownEnd());
  /** Brings the page's own end down to the keyboard if it stands above it. Returns whether it did. */
  const bringDown = (behavior: ScrollBehavior) => {
    const top = ownEnd() - visible;
    if (window.scrollY - top < 1) return false;
    window.scrollTo({ top, behavior });
    return true;
  };

  // A finger that moves scrolls the page, and then its momentum does. Until both are over, the page's place is theirs.
  // (The first scroll event can come after a quick finger has left.)
  let touching = false;
  let scrolling = false;
  let gliding = false;
  let lastTop = 0;
  let timer = 0;
  /** Back from the room below the page's own end, at most once for a finger. Returns whether it began. */
  const glideBack = () => {
    // Without that room the page only bounces at its end, which is Safari's.
    if (gliding || held <= ownEnd()) return false;
    return (gliding = bringDown(window.matchMedia("(prefers-reduced-motion: reduce)").matches ? "instant" : "smooth"));
  };
  const rest = () => {
    if (touching || !scrolling) return;
    if (glideBack()) return restLater();
    gliding = scrolling = false;
    onRest();
  };
  const restLater = () => {
    window.clearTimeout(timer);
    timer = window.setTimeout(rest, REST_MS);
  };
  const onTouch = (event: TouchEvent) => {
    touching = event.touches.length > 0;
    if (event.type === "touchmove") {
      scrolling = true;
      gliding = false;
    }
    if (scrolling) restLater();
  };
  const onScroll = () => {
    const down = window.scrollY > lastTop;
    lastTop = window.scrollY;
    if (!scrolling) return;
    // Momentum doesn't carry the page any further down there.
    if (down && !touching) glideBack();
    restLater();
  };
  for (const type of TOUCH_EVENTS) window.addEventListener(type, onTouch, { passive: true });
  window.addEventListener("scroll", onScroll, { passive: true });
  window.addEventListener("scrollend", rest);

  return {
    /** The keyboard leaves `left` of the `whole` height. To be called before the frame that shows a change is painted. */
    keep(left: number, whole: number) {
      visible = left;
      let next = Math.max(held, ownEnd());
      if (!scrolling) {
        bringDown("instant");
        // The keyboard covers nothing further down than that.
        next = Math.min(next, Math.round(window.scrollY + whole));
      }
      if (next === held) return;
      held = next;
      box.style.height = `${held}px`;
    },
    /** The keyboard goes, and the box with it. */
    release() {
      held = 0;
      box.style.height = "";
    },
    remove() {
      room = null;
      window.clearTimeout(timer);
      for (const type of TOUCH_EVENTS) window.removeEventListener(type, onTouch);
      window.removeEventListener("scroll", onScroll);
      window.removeEventListener("scrollend", rest);
      box.remove();
    },
  };
}
