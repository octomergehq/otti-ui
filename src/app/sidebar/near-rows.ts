/**
 * The rows in the list's view, and those next to it, stay rendered wherever the list itself is.
 *
 * Rows off screen skip their style, layout and paint (`content-visibility: auto`, list.css), and the browser looks at
 * where they are on the screen, a frame late. On a phone the whole sidebar is off the screen while a page shows, so all
 * of its rows were skipped, and it came back empty: for a frame after the browser's gesture, and while it slid in, since
 * Safari looks at them again only once the slide is over. So the rows near the list's own view are marked (`data-near`)
 * and never skipped: some forty rows on a phone, however long the list.
 */
import { useEffect, useRef, type RefObject } from "react";

/** How far beyond the list's view its rows stay rendered: half of it on each side. */
const NEAR = "50% 0px";

/** `rows`: what changes when the list's rows do. */
export function useNearRows(list: RefObject<HTMLElement | null>, rows: unknown) {
  const observer = useRef<IntersectionObserver | null>(null);
  const observed = useRef(new Set<Element>());
  useEffect(() => {
    const seen = observed.current;
    observer.current = new IntersectionObserver(
      (entries) => {
        for (const { target, isIntersecting } of entries) target.toggleAttribute("data-near", isIntersecting);
      },
      { root: list.current, rootMargin: NEAR },
    );
    return () => {
      observer.current?.disconnect();
      observer.current = null;
      seen.clear();
    };
  }, [list]);
  useEffect(() => {
    const near = observer.current;
    const element = list.current;
    if (!near || !element) return;
    for (const row of observed.current) {
      if (row.isConnected) continue;
      near.unobserve(row);
      observed.current.delete(row);
    }
    for (const row of element.querySelectorAll("[data-list-row]")) {
      if (observed.current.has(row)) continue;
      near.observe(row);
      observed.current.add(row);
    }
  }, [list, rows]);
}
