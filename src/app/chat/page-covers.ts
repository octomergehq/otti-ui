/**
 * Bars over an edge of the page: the app's fixed header
 * (`data-page-cover="top"`, ProductNavbar.tsx), the notices stuck under it on a
 * chat (maintenance-banner.tsx, OwnerNotices.tsx) and a chat's sticky composer
 * (`data-page-cover="bottom"`, chat.tsx). What opens beside a field or a chip
 * keeps clear of them, since they hide what passes under them: the `@` list
 * (mention-list-placement.ts) and the menus of the composer's chips
 * (popover-room.ts). The transcript's jumps bring their row in below the top
 * ones (use-transcript-jump.ts), and the forms in it (an MCP server's, and the
 * one for environment variables) keep what has the focus clear of them
 * (`keepFocusClear`).
 */

/**
 * The inner edges, in client coordinates, of the bars over the page's top and
 * bottom where they span `rect` horizontally: the lowest bottom of the top
 * bars (-Infinity without one) and the highest top of the bottom bars
 * (Infinity without one). A hidden bar, and one that holds `element` (the
 * composer around its own controls), doesn't count; nor do the page's bars
 * for what is in a modal dialog over the page (the agent's questions,
 * questions-dialog.tsx), which covers them.
 */
export function pageCoverEdges(element: HTMLElement, rect: DOMRect): { top: number; bottom: number } {
  let top = -Infinity;
  let bottom = Infinity;
  const modal = element.closest("[aria-modal='true']");
  for (const cover of document.querySelectorAll<HTMLElement>("[data-page-cover]")) {
    const box = cover.getBoundingClientRect();
    if (cover.contains(element) || (modal && !modal.contains(cover)) || !box.height || box.right <= rect.left || box.left >= rect.right) continue;
    if (getComputedStyle(cover).visibility === "hidden") continue;
    if (cover.dataset.pageCover === "top") top = Math.max(top, box.bottom);
    else if (cover.dataset.pageCover === "bottom") bottom = Math.min(bottom, box.top);
  }
  return { top, bottom };
}

/** The room `keepFocusClear` leaves between a bar and what has the focus. */
const COVER_GAP = 16;

/**
 * For the `ref` of a form in the page. While the focus is in it, the page has scroll padding for its bars, so the browser
 * itself keeps clear of them: the field that Tab reaches, the caret in a long value and what the space bar scrolls to.
 * Without it, it counts what a bar hides as in view.
 */
export function keepFocusClear(form: HTMLElement | null) {
  if (!form) return;
  const page = document.documentElement.style;
  let inside = false;
  const enter = (event: FocusEvent) => {
    inside = true;
    const { top, bottom } = pageCoverEdges(form, form.getBoundingClientRect());
    page.scrollPaddingTop = top > 0 ? `${top + COVER_GAP}px` : "";
    page.scrollPaddingBottom = bottom < window.innerHeight ? `${window.innerHeight - bottom + COVER_GAP}px` : "";
    // The browser went to the first one before the padding was there. What a pointer presses stays under the pointer.
    const target = event.target as Element;
    if (target !== form && target.matches(":focus-visible:not(:active)")) target.scrollIntoView({ block: "nearest" });
  };
  const leave = (event?: FocusEvent) => {
    if (!inside || (event && form.contains(event.relatedTarget as Node | null))) return;
    inside = false;
    page.scrollPaddingTop = page.scrollPaddingBottom = "";
  };
  form.addEventListener("focusin", enter);
  form.addEventListener("focusout", leave);
  return () => {
    form.removeEventListener("focusin", enter);
    form.removeEventListener("focusout", leave);
    leave();
  };
}
