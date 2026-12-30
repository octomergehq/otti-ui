/**
 * Room for the menus of the composer's chips: the model picker, the
 * worker and browser menus, the delivery choice and Stop's choice, also where
 * those chips sit elsewhere (a message's editor, the resume banner, the
 * questions panel, onboarding's first task, project settings, the Shell
 * page). Each is a Radix popover, fixed in a portal. It opens on its own side
 * of the chip (above the composer) when its full height fits there, else on
 * the other side when it fits there, else on the side with more room: Radix's
 * flip, which measures the menu before anything caps it. On either side it is
 * never taller than the room between the chip and the edge of what the page
 * shows, so none of it goes out of view past the window's edge or under the
 * app's header (it used to run off the top of a short window on New Chat):
 * each menu caps its content at Radix's
 * `--radix-popover-content-available-height`, its list scrolls and gives way
 * first, and the whole menu scrolls once even the list's minimum doesn't fit.
 *
 * That room is the visual viewport (a phone's keyboard covers the rest) less
 * 8px at each edge and the bars over the page's top and bottom, such as the
 * app's header and, below a message's editor, the chat's composer
 * (`data-page-cover`, page-covers.ts), which Radix doesn't know otherwise: they
 * are its collision padding, measured from the chip as the menu opens and
 * again while it is open whenever the window or the visual viewport changes,
 * before the frame that shows the change is painted.
 */
import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import { flushSync } from "react-dom";
import { pageCoverEdges } from "./page-covers";

export interface PopoverPadding {
  top: number;
  right: number;
  bottom: number;
  left: number;
}

/** Room a menu keeps from the edge of what the page shows, as the `@` list does. */
const EDGE_GAP_PX = 8;
const EDGE_PADDING: PopoverPadding = { top: EDGE_GAP_PX, right: EDGE_GAP_PX, bottom: EDGE_GAP_PX, left: EDGE_GAP_PX };

/**
 * The collision padding of a popover anchored at `anchor`: 8px, and on top of
 * that at the top and the bottom the part of the visual viewport that the bars
 * over the page's edges cover where they span the anchor.
 */
export function popoverCollisionPadding(anchor: HTMLElement | null): PopoverPadding {
  if (!anchor?.isConnected) return EDGE_PADDING;
  // Radix keeps a fixed popover inside the visual viewport, whose top it takes
  // at `offsetTop` in client coordinates (floating-ui's viewport rect).
  const viewport = window.visualViewport;
  const viewTop = viewport?.offsetTop ?? 0;
  const viewBottom = viewTop + (viewport?.height ?? document.documentElement.clientHeight);
  const covers = pageCoverEdges(anchor, anchor.getBoundingClientRect());
  return {
    ...EDGE_PADDING,
    top: EDGE_GAP_PX + Math.max(0, Math.ceil(covers.top - viewTop)),
    bottom: EDGE_GAP_PX + Math.max(0, Math.ceil(viewBottom - covers.bottom)),
  };
}

/**
 * A chip's menu room: put `anchorRef` on the popover's trigger and pass
 * `collisionPadding` to its content, which caps itself at
 * `--radix-popover-content-available-height`. The padding is measured as the
 * menu opens, before Radix first places it, and again while it is `open` when
 * the window or the visual viewport changes: a phone's keyboard going away
 * after the chip took focus, a resize across a breakpoint of the header.
 */
export function usePopoverRoom(open: boolean) {
  const anchorRef = useRef<HTMLButtonElement>(null);
  const [collisionPadding, setCollisionPadding] = useState<PopoverPadding>(EDGE_PADDING);
  const measure = useCallback(() => {
    const next = popoverCollisionPadding(anchorRef.current);
    setCollisionPadding((current) => (current.top === next.top && current.bottom === next.bottom ? current : next));
  }, []);
  // Radix places the content only once it has mounted, a render after this.
  useLayoutEffect(() => {
    if (open) measure();
  }, [open, measure]);
  useEffect(() => {
    if (!open) return;
    let frame = 0;
    const schedule = () => {
      if (frame) return;
      frame = requestAnimationFrame(() => {
        frame = 0;
        // Rendered at once: Radix has just placed the menu by the room it had, and this frame would show it there.
        flushSync(measure);
      });
    };
    const viewport = window.visualViewport;
    window.addEventListener("resize", schedule);
    viewport?.addEventListener("resize", schedule);
    viewport?.addEventListener("scroll", schedule);
    return () => {
      cancelAnimationFrame(frame);
      window.removeEventListener("resize", schedule);
      viewport?.removeEventListener("resize", schedule);
      viewport?.removeEventListener("scroll", schedule);
    };
  }, [open, measure]);
  return { anchorRef, collisionPadding };
}
