import { useLayoutEffect, useState, type RefCallback } from "react";

/** How long a restored position is held while the content settles, unless the reader scrolls first. */
const HOLD_MS = 3_000;
const READER_INPUT = ["wheel", "touchstart", "pointerdown", "keydown"] as const;

/**
 * Keeps a scroller where the reader left it. Attach the returned ref:
 * the element starts at `memory[slot]` and holds that offset while its
 * content settles (images load, code is highlighted), until the reader
 * scrolls or a few seconds pass; then `memory[slot]` follows the reader. The
 * memory is a plain object its owner keeps, such as a preview's history entry,
 * so the position outlives the element.
 */
export function useScrollMemory<Slot extends string>(memory: Record<Slot, number> | undefined, slot: Slot): RefCallback<HTMLElement> {
  const [element, setElement] = useState<HTMLElement | null>(null);
  useLayoutEffect(() => {
    if (!element || !memory) return;
    const target = memory[slot] ?? 0;
    let holding = target > 0;
    const hold = () => {
      if (holding) element.scrollTop = target;
    };
    const observer = new ResizeObserver(hold);
    const release = () => {
      holding = false;
      observer.disconnect();
    };
    // Scrolling the element to the offset fires scroll events too: only the reader's scrolling moves the memory.
    const remember = () => {
      if (!holding) memory[slot] = element.scrollTop;
    };
    hold();
    if (holding) for (const child of element.children) observer.observe(child);
    const timer = window.setTimeout(release, HOLD_MS);
    for (const type of READER_INPUT) element.addEventListener(type, release, { passive: true });
    element.addEventListener("scroll", remember, { passive: true });
    return () => {
      window.clearTimeout(timer);
      observer.disconnect();
      for (const type of READER_INPUT) element.removeEventListener(type, release);
      element.removeEventListener("scroll", remember);
    };
  }, [element, memory, slot]);
  return setElement;
}
