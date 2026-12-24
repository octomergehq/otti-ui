import { getDocumentScrollPosition, isTextEntryFocused, maxScrollTop } from "./auto-scroll-state";

/**
 * Safari on iOS, and the web views of its apps. It shows a page that a script moved before it has drawn all that the
 * move brings into view: for a few frames, what has a layer of its own stays blank where it lands outside of what the
 * screen showed before the move. The chat's input is such a part, as it sticks to the screen's bottom, so it went for a
 * moment whenever the page moved further than the input is tall; and code or a table that scrolls in its own box, and
 * what turns or pulses.
 */
const DRAWS_LATE = typeof CSS !== "undefined" && CSS.supports("-webkit-touch-callout", "none");
/** After a shorter move, the input, folded on a phone, still stands partly where the screen showed it before. */
const SHORT_MOVE = 48;
/** The screen has caught up with a move this long after the frame that shows it. */
const CATCH_UP_MS = 150;

let letGo: (() => void) | null = null;

/**
 * Keeps the page drawn through a move, until the screen has caught up. Its content gives up its layers (move-page.css;
 * more of them after a move `far` from what the screen showed). The chat's input stays in its place: at the page's end
 * it is a part of the page like the messages before it (`relative`); elsewhere it is fixed where it sticks, and the page
 * keeps its room: a fixed box stays drawn.
 */
function keepDrawn(atEnd: boolean, far: boolean) {
  const composer = document.querySelector<HTMLElement>(".chat-page > .chat-composer");
  const page = composer?.parentElement;
  if (!composer || !page) return;
  // A chat that opens gets to its end in a few moves: the first says how far.
  const extent = far || page.dataset.catchingUp === "far" ? "far" : "near";
  letGo?.();
  page.dataset.catchingUp = extent;
  // While its field has the focus, Safari itself moves the page to keep the field and its caret in view.
  const itsOwn = isTextEntryFocused() && composer.contains(document.activeElement);
  if (!itsOwn && atEnd) {
    composer.style.position = "relative";
  } else if (!itsOwn) {
    const box = composer.getBoundingClientRect();
    page.style.paddingBottom = `${box.height}px`;
    composer.style.position = "fixed";
    composer.style.left = `${box.left}px`;
    composer.style.width = `${box.width}px`;
  }
  const release = () => letGo?.();
  // Counted from the frame after the one that shows the move: a long chat takes its time to be laid out and drawn.
  let timer = 0;
  let frame = requestAnimationFrame(() => {
    frame = requestAnimationFrame(() => {
      timer = window.setTimeout(release, CATCH_UP_MS);
    });
  });
  // The reader scrolls the page, or a box in it: from then on both have to.
  for (const event of ["touchstart", "wheel"]) window.addEventListener(event, release, { capture: true, passive: true });
  letGo = () => {
    letGo = null;
    cancelAnimationFrame(frame);
    window.clearTimeout(timer);
    for (const event of ["touchstart", "wheel"]) window.removeEventListener(event, release, { capture: true });
    delete page.dataset.catchingUp;
    page.style.paddingBottom = composer.style.position = composer.style.left = composer.style.width = "";
  };
}

/**
 * Moves the chat's page to `top`, at once: to its end, to a message, or along with a correction of the rows above the
 * reader. The page stays within its range: Safari on iOS would show what lies past its end, nothing, until the
 * screen puts it back. `opening`: the chat shows for the first time. Returns whether the page moved.
 */
export function movePage(top: number, { opening = false }: { opening?: boolean } = {}): boolean {
  const position = getDocumentScrollPosition();
  const range = maxScrollTop(position);
  const next = Math.max(0, Math.min(top, range));
  const distance = Math.abs(next - position.top);
  if (distance === 0) return false;
  if (DRAWS_LATE && distance > SHORT_MOVE) keepDrawn(range - next < 1, opening || distance >= position.viewport);
  window.scrollTo({ top: next, behavior: "instant" });
  return window.scrollY !== position.top;
}
