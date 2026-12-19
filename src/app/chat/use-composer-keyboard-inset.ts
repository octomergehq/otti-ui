import { useEffect, type RefObject } from "react";

/** A keyboard or its shortcut bar covers at least this much; less is rounding or browser chrome. */
const MIN_KEYBOARD_HEIGHT = 40;

/**
 * Keep the docked composer above a phone's software keyboard while the reader
 * scrolls.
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

    let inset = 0;
    const keyboardInset = () => {
      // Pinch zoom shrinks the visual viewport too, and other fields' keyboards leave the composer be.
      if (!composer.contains(document.activeElement) || Math.abs(viewport.scale - 1) > 0.01) return 0;
      const layout = layoutViewport.getBoundingClientRect();
      if (layout.height - viewport.height < MIN_KEYBOARD_HEIGHT) return 0;
      // In document coordinates: client coordinates follow the visual viewport
      // in Safari and the layout viewport in Chromium.
      return Math.max(0, Math.round(layout.bottom + window.scrollY - viewport.pageTop - viewport.height));
    };
    const update = () => {
      const next = keyboardInset();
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

    update();
    viewport.addEventListener("resize", update);
    viewport.addEventListener("scroll", update);
    document.addEventListener("focusin", scheduleUpdate);
    document.addEventListener("focusout", scheduleUpdate);
    return () => {
      if (frame) window.cancelAnimationFrame(frame);
      viewport.removeEventListener("resize", update);
      viewport.removeEventListener("scroll", update);
      document.removeEventListener("focusin", scheduleUpdate);
      document.removeEventListener("focusout", scheduleUpdate);
      layoutViewport.remove();
      composer.style.bottom = "";
    };
  }, [composerRef]);
}

/**
 * Keep a dialog that fills a phone's screen (the agent's questions, questions-dialog.tsx) above its software keyboard
 * while `active`.
 *
 * The keyboard shrinks only the visual viewport, and a fixed box the height of the layout viewport reaches behind it:
 * the reply and the buttons at the dialog's bottom would be under the keyboard, and Safari would move the visual viewport
 * down to the focused field, taking the dialog's head out of view. While focus is in the dialog and a keyboard covers
 * the bottom of the layout viewport, the dialog takes the visual viewport's place instead: its top at the visual
 * viewport's top and its height the visual viewport's, so its head, the question and the reply all stay in view and its
 * body, which scrolls, gives up the room. Wider than a phone the dialog is centred and keeps its own size.
 */
export function useDialogKeyboardFit(dialogRef: RefObject<HTMLElement | null>, active: boolean) {
  useEffect(() => {
    const dialog = dialogRef.current;
    const viewport = window.visualViewport;
    if (!active || !dialog || !viewport) return;
    const phone = window.matchMedia("(max-width: 639px)");
    const layoutViewport = document.createElement("div");
    layoutViewport.setAttribute("aria-hidden", "true");
    layoutViewport.style.cssText = "position: fixed; top: 0; bottom: 0; left: 0; width: 0; visibility: hidden; pointer-events: none;";
    document.body.append(layoutViewport);

    let fitted = "";
    const update = () => {
      const layout = layoutViewport.getBoundingClientRect();
      const keyboard =
        phone.matches && Math.abs(viewport.scale - 1) <= 0.01 && dialog.contains(document.activeElement) && layout.height - viewport.height >= MIN_KEYBOARD_HEIGHT;
      // Fixed boxes are placed in the layout viewport, where the visual one starts `offsetTop` down.
      const next = keyboard ? `${Math.round(viewport.offsetTop)}:${Math.round(viewport.height)}` : "";
      if (next === fitted) return;
      fitted = next;
      dialog.style.top = keyboard ? `${Math.round(viewport.offsetTop)}px` : "";
      dialog.style.height = keyboard ? `${Math.round(viewport.height)}px` : "";
      // The keyboard covers the home indicator: no room for it under the buttons.
      dialog.style.paddingBottom = keyboard ? "0px" : "";
    };
    let frame = 0;
    const scheduleUpdate = () => {
      if (frame) return;
      frame = window.requestAnimationFrame(() => {
        frame = 0;
        update();
      });
    };

    update();
    viewport.addEventListener("resize", update);
    viewport.addEventListener("scroll", update);
    phone.addEventListener("change", update);
    document.addEventListener("focusin", scheduleUpdate);
    document.addEventListener("focusout", scheduleUpdate);
    return () => {
      if (frame) window.cancelAnimationFrame(frame);
      viewport.removeEventListener("resize", update);
      viewport.removeEventListener("scroll", update);
      phone.removeEventListener("change", update);
      document.removeEventListener("focusin", scheduleUpdate);
      document.removeEventListener("focusout", scheduleUpdate);
      layoutViewport.remove();
      dialog.style.top = "";
      dialog.style.height = "";
      dialog.style.paddingBottom = "";
    };
  }, [active, dialogRef]);
}
