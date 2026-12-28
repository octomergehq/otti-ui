/**
 * Bars over an edge of the page: the app's fixed header
 * (`data-page-cover="top"`, ProductNavbar.tsx), the notices stuck under it on a
 * chat (maintenance-banner.tsx, ApprovalBanner.tsx) and a chat's sticky composer
 * (`data-page-cover="bottom"`, chat.tsx). What opens beside a field or a chip
 * keeps clear of them, since they hide what passes under them: the `@` list
 * (mention-list-placement.ts) and the menus of the composer's chips
 * (popover-room.ts). The transcript's jumps bring their row in below the top
 * ones (use-transcript-jump.ts).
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
