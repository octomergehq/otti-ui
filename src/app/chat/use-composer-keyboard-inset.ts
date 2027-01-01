import { useEffect, type RefObject } from "react";
import { createPageLength } from "./page-length";

/** A keyboard or its shortcut bar covers at least this much; less is rounding or browser chrome. */
const MIN_KEYBOARD_HEIGHT = 40;

/** Safari on iOS, and the web views of its apps: there client coordinates follow the visual viewport. */
const IOS = typeof CSS !== "undefined" && CSS.supports("-webkit-touch-callout", "none");

/**
 * Keep the docked composer above a phone's software keyboard while the reader
 * scrolls, and the page in its place while they write.
 *
 * The keyboard shrinks only the visual viewport. The layout viewport, whose
 * bottom the sticky composer sticks to, keeps its height and reaches behind
 * the keyboard. Safari reveals the focused composer by moving the visual
 * viewport down inside the layout viewport; scrolling the transcript first
 * moves it back up, which would slide the composer behind the keyboard and
 * keep it there.
 *
 * While focus is in the composer and a keyboard covers the bottom of the
 * layout viewport, the composer sticks that far above the layout viewport's
 * bottom: at the visual viewport's bottom, right above the keyboard. The inset
 * changes only while the visual viewport moves inside the layout viewport;
 * while the document itself scrolls, the browser keeps the stuck composer in
 * place. The composer keeps its containing block and Safari keeps its focus
 * scrolling: switching the composer between fixed and absolute positioning
 * competes with that scrolling, which moves the focused editor and misplaces
 * its caret.
 *
 * Safari on iOS also moves the page while the keyboard is up, whenever the page
 * gets shorter. So it keeps its length then (page-length.ts).
 */
export function useComposerKeyboardInset(composerRef: RefObject<HTMLElement | null>) {
  useEffect(() => {
    const composer = composerRef.current;
    const viewport = window.visualViewport;
    if (!composer || !viewport) return;
    // The layout viewport, where `bottom: 0` boxes stick. A child of the body:
    // a containing ancestor would be measured instead.
    const layoutViewport = document.createElement("div");
    layoutViewport.setAttribute("aria-hidden", "true");
    layoutViewport.style.cssText = "position: fixed; top: 0; bottom: 0; left: 0; width: 0; visibility: hidden; pointer-events: none;";
    document.body.append(layoutViewport);
    const pageLength = IOS ? createPageLength(() => update()) : null;

    /** The layout viewport's height while a keyboard covers a part of it, else 0. */
    const coveredHeight = () => {
      // Pinch zoom shrinks the visual viewport too, and other fields' keyboards leave the composer be.
      if (!composer.contains(document.activeElement) || Math.abs(viewport.scale - 1) > 0.01) return 0;
      const { height } = layoutViewport.getBoundingClientRect();
      return height - viewport.height < MIN_KEYBOARD_HEIGHT ? 0 : height;
    };
    let inset = 0;
    const update = () => {
      const height = coveredHeight();
      let next = 0;
      if (height) {
        pageLength?.keep(viewport.height, height);
        // How far down the layout viewport the visual one starts. Safari moves client coordinates with the page a frame
        // before `offsetTop` follows; in Chromium they don't move with the visual viewport.
        const offset = Math.max(0, IOS ? -layoutViewport.getBoundingClientRect().top : viewport.offsetTop);
        next = Math.max(0, Math.round(height - offset - viewport.height));
      } else {
        pageLength?.release();
      }
      if (next === inset) return;
      inset = next;
      // An inline, non-inherited property: nothing but the composer's position changes.
      composer.style.bottom = next ? `${next}px` : "";
    };
    // Focus settles after focusout: the next element may not have it yet.
    let frame = 0;
    const scheduleUpdate = () => {
      if (frame) return;
      frame = window.requestAnimationFrame(() => {
        frame = 0;
        update();
      });
    };

    // Told of the page's new height before the frame that shows it is painted.
    const observer = new ResizeObserver(update);

    update();
    viewport.addEventListener("resize", update);
    viewport.addEventListener("scroll", update);
    document.addEventListener("focusin", scheduleUpdate);
    document.addEventListener("focusout", scheduleUpdate);
    if (IOS) {
      observer.observe(document.body);
      window.addEventListener("scroll", update, { passive: true });
    }
    return () => {
      if (frame) window.cancelAnimationFrame(frame);
      observer.disconnect();
      viewport.removeEventListener("resize", update);
      viewport.removeEventListener("scroll", update);
      document.removeEventListener("focusin", scheduleUpdate);
      document.removeEventListener("focusout", scheduleUpdate);
      window.removeEventListener("scroll", update);
      layoutViewport.remove();
      pageLength?.remove();
      composer.style.bottom = "";
    };
  }, [composerRef]);
}

/** Wider than this, a phone's full-screen dialog is a centred one that keeps its own size (Tailwind's `sm`). */
const PHONE_QUERY = "(max-width: 639px)";
/** A tap's mouse events follow its touchend within this long. */
const TAP_MOUSE_EVENTS_MS = 800;
/** Room kept between a revealed caret and the edge of what scrolls it. */
const REVEAL_MARGIN = 12;
/** A field without a caret to reveal shows this much of its top. */
const REVEAL_FIELD_HEIGHT = 64;

/** The editable root `target` is in (a prompt editor's), or null outside editable text. */
function editableRoot(target: EventTarget | null): HTMLElement | null {
  if (!(target instanceof HTMLElement) || !target.isContentEditable) return null;
  let root = target;
  while (root.parentElement?.isContentEditable) root = root.parentElement;
  return root;
}

/** How long `element`'s transitions take, the longest with its delay, in milliseconds. */
function transitionMs(element: HTMLElement): number {
  const style = getComputedStyle(element);
  const delays = style.transitionDelay.split(",").map(parseFloat);
  const durations = style.transitionDuration.split(",").map(parseFloat);
  return Math.max(0, ...durations.map((duration, index) => ((duration || 0) + (delays[index % delays.length] || 0)) * 1000));
}

/** Scroll what scrolls the focused field inside `container`, so that its caret, or else the top of the field, shows.
 * At once: in Safari a smooth programmatic scroll of a scrolling box keeps a hold on it, and the box then ignores, or
 * undoes, the scrolls that follow (the editor's own, which keep the caret in view while typing). */
function revealFocusedField(container: HTMLElement) {
  const field = document.activeElement;
  if (!(field instanceof HTMLElement) || !container.contains(field)) return;
  const selection = window.getSelection();
  const caret = selection && selection.rangeCount > 0 && field.contains(selection.focusNode) ? selection.getRangeAt(0).getBoundingClientRect() : null;
  const box = caret && caret.height > 0 ? caret : field.getBoundingClientRect();
  let top = box.top;
  let bottom = box.top + Math.min(box.height, REVEAL_FIELD_HEIGHT);
  for (let element = field.parentElement; element && element !== container; element = element.parentElement) {
    if (element.scrollHeight <= element.clientHeight || !/(auto|scroll)/.test(getComputedStyle(element).overflowY)) continue;
    const frame = element.getBoundingClientRect();
    const delta =
      bottom > frame.bottom - REVEAL_MARGIN ? bottom - frame.bottom + REVEAL_MARGIN : top < frame.top + REVEAL_MARGIN ? top - frame.top - REVEAL_MARGIN : 0;
    if (!delta) continue;
    const before = element.scrollTop;
    element.scrollTop += delta;
    top -= element.scrollTop - before;
    bottom -= element.scrollTop - before;
  }
}

/**
 * Keep a dialog that fills a phone's screen (the agent's questions, questions-dialog.tsx) steady above its software
 * keyboard while `active`.
 *
 * The dialog fills the layout viewport, which keeps its height when a keyboard comes up: the keyboard shrinks only the
 * visual viewport. While focus is in the dialog and a keyboard covers the bottom of the layout viewport, the dialog
 * keeps its box, and its background behind the keyboard, and gives its content the part the keyboard leaves: its bottom
 * padding is the part the keyboard covers (the dialog may let it follow the keyboard in a transition). Its head, the
 * question and the reply with its buttons stay in view, and its body, which scrolls, gives up the room; while it does,
 * frame by frame, the focused field is kept in view inside it.
 *
 * Safari centres a field that takes the focus in what the keyboard leaves visible, moving the visual viewport down
 * inside the layout viewport, which slides the whole dialog up, its head out of view and the page into view under its
 * foot, for as long as the keyboard takes to show. So a tap on one of the dialog's text fields focuses it first, from
 * the tap's mousedown, without scrolling, and puts the caret where the finger was; Safari's own focus then has nothing
 * to do. Should the visual viewport move anyway (the keyboard's arrows move the focus, the keyboard comes back by
 * itself, Safari keeps a caret in view), the dialog follows it down, every frame while the keyboard is up.
 * Wider than a phone the dialog is centred and keeps its own size.
 */
export function useDialogKeyboardFit(dialogRef: RefObject<HTMLElement | null>, active: boolean) {
  useEffect(() => {
    const dialog = dialogRef.current;
    const viewport = window.visualViewport;
    if (!active || !dialog || !viewport) return;
    const phone = window.matchMedia(PHONE_QUERY);
    // The layout viewport, where fixed boxes are placed. A child of the body: a containing ancestor would be measured instead.
    const layoutViewport = document.createElement("div");
    layoutViewport.setAttribute("aria-hidden", "true");
    layoutViewport.style.cssText = "position: fixed; top: 0; bottom: 0; left: 0; width: 0; visibility: hidden; pointer-events: none;";
    document.body.append(layoutViewport);

    // While the dialog's padding settles (it may follow the keyboard in a transition), and right after the focus moved,
    // the focused field is kept in view frame by frame, so it rises with the room it has.
    let followFrame = 0;
    let revealUntil = 0;
    const scheduleReveal = () => {
      revealUntil = performance.now() + transitionMs(dialog) + 50;
      if (!followFrame) followFrame = window.requestAnimationFrame(follow);
    };

    let fitted = "";
    let fittedInset = 0;
    const update = () => {
      const layout = layoutViewport.getBoundingClientRect();
      const keyboard =
        phone.matches && Math.abs(viewport.scale - 1) <= 0.01 && dialog.contains(document.activeElement) && layout.height - viewport.height >= MIN_KEYBOARD_HEIGHT;
      // How far down the layout viewport the visual one starts: client coordinates follow the visual viewport in Safari,
      // which moves them before it updates `offsetTop`, and the layout viewport in Chromium.
      const offset = keyboard ? Math.max(0, Math.round(layout.top < 0 ? -layout.top : viewport.offsetTop)) : 0;
      // The part of the dialog, as tall as the layout viewport, that the keyboard covers.
      const inset = keyboard ? Math.max(0, Math.round(layout.height - viewport.height)) : 0;
      if (keyboard && !followFrame) followFrame = window.requestAnimationFrame(follow);
      const next = keyboard ? `${offset}:${inset}` : "";
      if (next === fitted) return;
      fitted = next;
      dialog.style.transform = offset ? `translateY(${offset}px)` : "";
      // The keyboard covers the home indicator too: the padding replaces the safe area's.
      dialog.style.paddingBottom = keyboard ? `${inset}px` : "";
      if (keyboard && inset !== fittedInset) scheduleReveal();
      fittedInset = inset;
    };
    // While a keyboard is up, Safari may still move the visual viewport (to keep a caret in view, or as the keyboard
    // comes back by itself) and reports it some frames later: the dialog follows it every frame.
    const follow = () => {
      followFrame = 0;
      update();
      if (performance.now() >= revealUntil) return;
      revealFocusedField(dialog);
      if (!followFrame) followFrame = window.requestAnimationFrame(follow);
    };
    let frame = 0;
    const scheduleUpdate = () => {
      if (frame) return;
      frame = window.requestAnimationFrame(() => {
        frame = 0;
        update();
      });
    };
    // Focus settles after focusout: the next element may not have it yet. A field focused while the keyboard is up
    // shows inside the dialog too.
    const onFocusChange = () => {
      scheduleUpdate();
      if (fitted) scheduleReveal();
    };

    // A tap on a text field of the dialog that doesn't have the focus: its mousedown, which comes before the tap's own
    // focus, focuses it without scrolling.
    let touchEnded = Number.NEGATIVE_INFINITY;
    const onTouchEnd = () => {
      touchEnded = performance.now();
    };
    const onMouseDown = (event: MouseEvent) => {
      if (!phone.matches || event.button !== 0 || performance.now() - touchEnded > TAP_MOUSE_EVENTS_MS) return;
      const field = editableRoot(event.target);
      if (!field || !dialog.contains(field) || field.contains(document.activeElement)) return;
      // Where the finger is in the text, before the focus changes the layout (a folded reply unfolds).
      const caret = document.caretRangeFromPoint?.(event.clientX, event.clientY) ?? null;
      field.focus({ preventScroll: true });
      if (!caret || document.activeElement !== field || !field.contains(caret.startContainer)) return;
      const selection = window.getSelection();
      selection?.removeAllRanges();
      selection?.addRange(caret);
    };

    update();
    viewport.addEventListener("resize", update);
    viewport.addEventListener("scroll", update);
    // Safari moves client coordinates, and scrolls the window, before the visual viewport reports its move.
    window.addEventListener("scroll", update, { passive: true });
    phone.addEventListener("change", update);
    document.addEventListener("focusin", onFocusChange);
    document.addEventListener("focusout", onFocusChange);
    dialog.addEventListener("touchend", onTouchEnd, { capture: true, passive: true });
    dialog.addEventListener("mousedown", onMouseDown, true);
    return () => {
      if (frame) window.cancelAnimationFrame(frame);
      if (followFrame) window.cancelAnimationFrame(followFrame);
      viewport.removeEventListener("resize", update);
      viewport.removeEventListener("scroll", update);
      window.removeEventListener("scroll", update);
      phone.removeEventListener("change", update);
      document.removeEventListener("focusin", onFocusChange);
      document.removeEventListener("focusout", onFocusChange);
      dialog.removeEventListener("touchend", onTouchEnd, { capture: true });
      dialog.removeEventListener("mousedown", onMouseDown, true);
      layoutViewport.remove();
      dialog.style.transform = "";
      dialog.style.paddingBottom = "";
    };
  }, [active, dialogRef]);
}
