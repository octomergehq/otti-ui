/**
 * The width of a classic scrollbar, for the page's scrollbar compensation
 * (index.css).
 *
 * The page reserves no gutter for its scrollbar. While the scrollbar is away
 * (the page fits the window, or a dialog locks scrolling), body pads its right
 * side by the scrollbar's width instead, so nothing moves sideways when the
 * scrollbar comes and goes. CSS cannot measure a scrollbar, so an invisible box
 * that always shows one does, and its width is published as `--scrollbar-width`
 * on the document's root. Overlay scrollbars (phones, macOS by default) take no
 * width, which leaves the compensation at 0. Browser zoom and a change of the
 * system's scrollbar setting resize the box's content, and the width follows.
 */

const PROBE = "data-scrollbar-probe";

export function trackScrollbarWidth(root: HTMLElement = document.documentElement) {
  // Hot reloads run the entry module again; the first probe keeps working.
  if (root.querySelector(`:scope > [${PROBE}]`)) return;
  const probe = document.createElement("div");
  probe.setAttribute(PROBE, "");
  probe.setAttribute("aria-hidden", "true");
  // A child of the root, not of body, so body's children (portals, saved
  // scroll paths) stay the application's own.
  probe.style.cssText =
    "position:fixed;top:0;left:0;width:100px;height:100px;overflow-y:scroll;visibility:hidden;pointer-events:none;contain:strict";
  const content = probe.appendChild(document.createElement("div"));
  root.append(probe);
  const publish = () => {
    // Fractional at browser zoom, as the page's own scrollbar is.
    const width = probe.getBoundingClientRect().width - content.getBoundingClientRect().width;
    root.style.setProperty("--scrollbar-width", `${Math.max(0, width)}px`);
  };
  publish();
  new ResizeObserver(publish).observe(content);
}
