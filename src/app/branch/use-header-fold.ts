import { useCallback, useLayoutEffect, useRef, useState } from "react";
import { flushSync } from "react-dom";

/**
 * How far the branch header has folded to fit its width: each level keeps what the one
 * before it took away, so secondary chips shorten and then move to the menu before the views give way:
 *
 * 0. Everything with its words.
 * 1. The views show their icons only; Git keeps its marks and numbers.
 * 2. Multiple links fold into one chip.
 * 3. Shared, New chat and Read-only lose their words.
 * 4. The review and link chips become icon-only (links keep their count when more than one).
 * 5. The review, link and Shared chips move into the header's menu; the views stay in the bar.
 * 6. The compact bar: the title, its context and the menu, which holds the marks and the views, as on a phone.
 */
export const HEADER_FOLD = { viewIcons: 1, linksChip: 2, wordsShort: 3, marksIcons: 4, chipsInMenu: 5, compact: 6 } as const;
const MAX_LEVEL = HEADER_FOLD.compact;

/** The room the title keeps before anything folds (about 30 characters: a session's name is what tells work apart);
 * it shrinks below it only when everything has folded. */
export const HEADER_TITLE_MIN = 240;

/** One title or context line's unwrapped width: a flex row sums its children's natural widths and gaps (so truncated
 * flex items still report their full text width), a group of places in it (`data-header-group`, `HeaderPlaces`) as
 * the row it is, else the element's own scrollWidth. */
function lineWidth(line: HTMLElement): number {
  const style = getComputedStyle(line);
  if (style.display !== "flex" && style.display !== "inline-flex") return line.scrollWidth;
  const children = [...line.children].filter((child): child is HTMLElement => child instanceof HTMLElement && getComputedStyle(child).display !== "none");
  const gap = Number.parseFloat(style.columnGap) || 0;
  let total = gap * Math.max(0, children.length - 1);
  for (const child of children) {
    if (child.hasAttribute("data-header-group")) {
      total += lineWidth(child);
      continue;
    }
    const sizer = child.querySelector<HTMLElement>("[data-header-sizer]");
    total += sizer ? sizer.scrollWidth : Math.max(child.scrollWidth, child.getBoundingClientRect().width);
  }
  return total;
}

/** The title's own width: the widest of its lines (`data-header-line`, which truncate), or the part's. */
function titleWidth(part: HTMLElement): number {
  const lines = [...part.querySelectorAll<HTMLElement>("[data-header-line]")];
  return lines.length ? Math.max(...lines.map(lineWidth)) : part.scrollWidth;
}

/**
 * The width the bar's parts need at the level shown: every part's own width
 * (`data-header-part="fixed"`), the title up to HEADER_TITLE_MIN
 * (`data-header-part="title"`), the gaps and the padding. Margins (the right
 * group's `ml-auto`) are free room.
 */
function requiredWidth(bar: HTMLElement): number {
  const style = getComputedStyle(bar);
  const parts = [...bar.children].filter((child): child is HTMLElement => child instanceof HTMLElement && getComputedStyle(child).display !== "none");
  const gap = Number.parseFloat(style.columnGap) || 0;
  let total = (Number.parseFloat(style.paddingLeft) || 0) + (Number.parseFloat(style.paddingRight) || 0) + gap * Math.max(0, parts.length - 1);
  for (const part of parts) {
    if (part.dataset.headerPart === "title") total += Math.min(HEADER_TITLE_MIN, titleWidth(part));
    else total += part.getBoundingClientRect().width;
  }
  return total;
}

/**
 * Folds the header (`HEADER_FOLD`) to the bar's width: one level more while
 * its parts don't fit, and back to the widest form, folding again as needed,
 * when the bar grows or its content changes (`content`, a signature of what
 * it shows). Layout effects and `flushSync` do this before the browser
 * paints, so no intermediate level shows.
 */
export function useHeaderFold(content: string) {
  const [level, setLevel] = useState(0);
  // Asks for another look without a change of level or content: once the fonts have loaded.
  const [look, setLook] = useState(0);
  const barRef = useRef<HTMLElement | null>(null);
  const width = useRef(0);
  const shownContent = useRef(content);

  // After a render with another level, other content or another look: start from the widest form when the content
  // changed, else fold one more level while the parts don't fit.
  useLayoutEffect(() => {
    if (shownContent.current !== content) {
      shownContent.current = content;
      if (level !== 0) {
        setLevel(0);
        return;
      }
    }
    const bar = barRef.current;
    if (!bar || level >= MAX_LEVEL || bar.clientWidth === 0) return;
    if (requiredWidth(bar) > bar.clientWidth + 0.5) setLevel(level + 1);
  }, [level, content, look]);

  useLayoutEffect(() => {
    let active = true;
    void document.fonts?.ready.then(() => {
      if (active) setLook((value) => value + 1);
    });
    return () => {
      active = false;
    };
  }, []);

  const ref = useCallback((bar: HTMLElement | null) => {
    barRef.current = bar;
    if (!bar) return;
    width.current = bar.clientWidth;
    const observer = new ResizeObserver(() => {
      const prev = width.current;
      const next = bar.clientWidth;
      const grew = prev > 0 && next > prev;
      width.current = next;
      if (next === 0) return;
      // Wider: unfold, and fold again as far as needed. Narrower (or newly visible): fold further while it doesn't fit.
      flushSync(() => setLevel((current) => (grew ? 0 : current < MAX_LEVEL && requiredWidth(bar) > next + 0.5 ? current + 1 : current)));
    });
    observer.observe(bar);
    return () => observer.disconnect();
  }, []);

  return { ref, level };
}
