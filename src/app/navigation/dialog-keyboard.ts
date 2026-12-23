/**
 * A dialog above a software keyboard.
 *
 * A phone's keyboard covers the bottom of the window without making the window any shorter. Browsers show the field being
 * written in by moving all of the page up under it, the dialog too: the title leaves the screen at the top, or the buttons
 * stay under the keyboard, and nothing brings them back while it is up, since the page under a dialog doesn't scroll. So
 * while a field in it is written in, a dialog takes the place the keyboard leaves and is no taller than that: what doesn't
 * fit scrolls in it, as in any short window (`DialogContent`), and the field stays in view. It stays in view as well where a
 * browser makes the window itself shorter for its keyboard, and as the phone is turned.
 *
 * The dialogs it moves are the shared ones (src/components/ui) and those of their own making that say `data-fits-keyboard`.
 * The chat's modal and the questions' dialog, which fill a phone's screen and stay where they are, make room in themselves
 * (`useDialogKeyboardFit`); a sheet made with `Drawer` is moved by its library, and only its field is brought into view.
 *
 * A dialog that keeps its head and its foot in place has little left for what is between them in a very short room, a
 * phone's held sideways: there all of it scrolls, and it says `data-cramped`, for what is in it to take the height it needs
 * (`DIALOG_BODY` in src/components/ui/dialog.tsx).
 */
import { showInScroller } from "@/lib/scroll";

const DRAWER = "[data-slot='drawer-content']";
const DIALOGS = `[data-slot='dialog-content'], [data-slot='alert-dialog-content'], [data-fits-keyboard], ${DRAWER}`;
/** What a keyboard comes up for. */
const FIELDS =
  "textarea, [contenteditable='true'], input:not([type='button'], [type='checkbox'], [type='color'], [type='file'], [type='hidden'], [type='radio'], [type='range'], [type='reset'], [type='submit'])";
/** An editor and a terminal keep their cursor in view themselves: they are shown whole. */
const KEEPS_ITS_OWN = ".monaco-editor, .xterm";

/** A keyboard, or the bar of shortcuts in its place, covers at least this much; less is rounding or the browser's bars. */
const KEYBOARD_PX = 40;
/** The keyboard is there once nothing has moved for this long: the browser first says how little shows, and moves the
 * page a few frames later. */
const STEADY_MS = 60;
/** Between the dialog and the edges of its room, as in a short window; less where there is little. */
const GAP_PX = 16;
/** A room shorter than this is too short for a dialog's head and foot to keep their place. */
const CRAMPED_PX = 280;
/** Room that belongs to a field: its label over it, and what goes with it under it. */
const FIELD_ROOM = { over: 40, under: 96 };
const NO_ROOM = { over: 0, under: 0 };
const MOVE_MS = 250;
const MOVE = ["top", "bottom", "max-height"].map((property) => `${property} ${MOVE_MS}ms cubic-bezier(0.32, 0.72, 0, 1)`).join(", ");

/** What the keyboard leaves of the window, in the window's own coordinates, where a fixed box is placed. */
type Room = { top: number; height: number; under: number };

/** Where a dialog rests: in the middle, at the bottom, over all of the window, or where its library puts it. */
type Place = "middle" | "bottom" | "whole" | "elsewhere";

function placeOf(dialog: HTMLElement): Place {
  if (dialog.matches(DRAWER)) return "elsewhere";
  const style = getComputedStyle(dialog);
  if (style.translate.split(" ").at(-1) === "-50%") return "middle";
  return style.bottom === "0px" && style.top !== "0px" ? "bottom" : "whole";
}

function writtenIn(): HTMLElement | null {
  const field = document.activeElement;
  return field instanceof HTMLElement && field.matches(FIELDS) ? field : null;
}

/** Keeps the dialog a field is written in above the keyboard, until the returned function is called. */
export function fitDialogsToKeyboard(): () => void {
  const viewport = window.visualViewport;
  if (!viewport) return () => undefined;
  // The window as fixed boxes are placed in it. A child of the body: a containing ancestor would be measured instead.
  const page = document.createElement("div");
  page.setAttribute("aria-hidden", "true");
  page.style.cssText = "position: fixed; top: 0; bottom: 0; left: 0; width: 0; visibility: hidden; pointer-events: none;";
  document.body.append(page);

  /** Null without a keyboard: a page zoomed by two fingers shows less of itself too. */
  const roomLeft = (): Room | null => {
    const { top: shift, height: whole } = page.getBoundingClientRect();
    const height = Math.round(viewport.height);
    if (Math.abs(viewport.scale - 1) > 0.01 || whole - height < KEYBOARD_PX) return null;
    // How far down the window what shows of it starts: Safari moves the client coordinates by it, Chromium says it.
    const top = Math.max(0, Math.round(shift < 0 ? -shift : viewport.offsetTop));
    return { top, height, under: Math.max(0, Math.round(whole - top - height)) };
  };

  let fitted: { dialog: HTMLElement; place: Place; room: string } | null = null;
  const fit = (dialog: HTMLElement, { top, height, under }: Room, room: string) => {
    const place = fitted?.dialog === dialog ? fitted.place : placeOf(dialog);
    const cramped = height < CRAMPED_PX;
    dialog.toggleAttribute("data-cramped", cramped);
    fitted = { dialog, place, room };
    if (place === "elsewhere") return;
    const gap = place === "whole" ? 0 : Math.min(GAP_PX, Math.round(height / 20));
    dialog.style.transition = window.matchMedia("(prefers-reduced-motion: reduce)").matches ? "none" : MOVE;
    if (place === "bottom") dialog.style.bottom = `${under}px`;
    else dialog.style.top = `${place === "middle" ? top + height / 2 : top}px`;
    dialog.style.maxHeight = `${height - (place === "middle" ? 2 * gap : gap)}px`;
    dialog.style.overflowY = cramped ? "auto" : "";
  };
  const release = () => {
    const left = fitted;
    fitted = null;
    // A dialog that closes leaves from where it is.
    if (!left || left.dialog.dataset.state === "closed") return;
    const { dialog, place } = left;
    dialog.removeAttribute("data-cramped");
    if (place === "elsewhere") return;
    for (const property of ["top", "bottom", "max-height", "overflow-y"]) dialog.style.removeProperty(property);
    window.setTimeout(() => {
      if (fitted?.dialog !== dialog) dialog.style.removeProperty("transition");
    }, MOVE_MS + 50);
  };

  let frame = 0;
  let seen = { room: "", at: 0 };
  let lastField: HTMLElement | null = null;
  let lastHeight = window.innerHeight;
  /** Until then the dialog moves, or the window did, and the field is kept in view. */
  let showUntil = 0;
  const update = (now: number) => {
    frame = 0;
    const field = writtenIn();
    const dialog = field?.closest<HTMLElement>(DIALOGS) ?? null;
    const left = dialog && roomLeft();
    const room = left ? `${left.top} ${left.height} ${left.under}` : "";
    if (room !== seen.room) seen = { room, at: now };
    if (fitted && (fitted.dialog !== dialog || !left)) release();
    const moving = !!left && fitted?.room !== room;
    if (dialog && left && moving && now - seen.at >= STEADY_MS) {
      fit(dialog, left, room);
      showUntil = now + MOVE_MS + 50;
    }
    if (window.innerHeight < lastHeight || (fitted && field !== lastField)) showUntil = Math.max(showUntil, now + 50);
    lastHeight = window.innerHeight;
    lastField = field;
    const showing = !!field && !!dialog && now < showUntil;
    if (showing) {
      const own = field.closest<HTMLElement>(KEEPS_ITS_OWN);
      showInScroller(own ?? field, own ? NO_ROOM : FIELD_ROOM);
    }
    if (moving || showing) schedule();
  };
  /** With the next frame: a tap that takes the focus from the field still lands on what it was for. */
  const schedule = () => {
    if (!frame) frame = window.requestAnimationFrame(update);
  };
  /** A finger scrolls: the field goes where the person takes it. */
  const leaveIt = () => {
    showUntil = 0;
  };

  viewport.addEventListener("resize", schedule);
  viewport.addEventListener("scroll", schedule);
  window.addEventListener("resize", schedule);
  document.addEventListener("focusin", schedule);
  document.addEventListener("focusout", schedule);
  document.addEventListener("touchmove", leaveIt, { capture: true, passive: true });
  return () => {
    window.cancelAnimationFrame(frame);
    viewport.removeEventListener("resize", schedule);
    viewport.removeEventListener("scroll", schedule);
    window.removeEventListener("resize", schedule);
    document.removeEventListener("focusin", schedule);
    document.removeEventListener("focusout", schedule);
    document.removeEventListener("touchmove", leaveIt, { capture: true });
    release();
    page.remove();
  };
}
