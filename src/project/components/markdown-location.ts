import { useEffect, useRef } from "react";
import { createMarkdownSlugger, matchMarkdownAnchor } from "../../../shared/markdown-anchors";
import type { WorkerFileLines } from "../../../shared/worker-file-reference";

type Point = { line: number; column: number; offset?: number };
type HastNode = {
  type: string;
  tagName?: string;
  value?: string;
  properties?: Record<string, unknown>;
  children?: HastNode[];
  position?: { start: Point; end: Point };
};

const HEADING_TAGS = new Set(["h1", "h2", "h3", "h4", "h5", "h6"]);
const SOURCE_LINE_TAGS = new Set([
  "h1", "h2", "h3", "h4", "h5", "h6",
  "p", "li", "blockquote", "pre", "table", "tr", "hr",
  "details", "summary", "section", "ul", "ol", "dl", "dt", "dd", "div", "img",
]);
const SANITIZE_ID_PREFIX = "user-content-";

/** Plain text of a HAST node, used to compute GitHub-compatible heading slugs. */
function hastNodeText(node: HastNode): string {
  if (typeof node.value === "string") return node.value;
  return (node.children ?? []).map(hastNodeText).join("");
}

/**
 * Rehype plugin (run after `rehype-sanitize`, before `rehypeContentPositions`)
 * that annotates rendered Markdown elements with:
 * - `data-md-slug` on headings (`h1`–`h6`), matching GitHub heading slugs;
 * - `data-md-anchor` on elements with explicit HTML `id` or `name` attributes
 *   (unwrapping `rehype-sanitize`'s `user-content-` prefix without emitting
 *   unscoped DOM `id`s that could collide with the app shell);
 * - `data-source-line` / `data-source-end-line` on block elements from their
 *   1-based source positions in the Markdown document.
 */
export function rehypeMarkdownLocations() {
  return (tree: HastNode) => {
    const slugger = createMarkdownSlugger();
    const visit = (node: HastNode) => {
      if (node.type === "element" && node.tagName) {
        const tag = node.tagName.toLowerCase();
        const props = (node.properties ??= {});

        if (HEADING_TAGS.has(tag)) {
          const slug = slugger.slug(hastNodeText(node));
          if (slug) props["data-md-slug"] = slug;
        }

        const rawId = typeof props.id === "string" ? props.id : typeof props.name === "string" ? props.name : null;
        if (rawId) {
          const unwrapped = rawId.startsWith(SANITIZE_ID_PREFIX) ? rawId.slice(SANITIZE_ID_PREFIX.length) : rawId;
          if (unwrapped) props["data-md-anchor"] = unwrapped;
        }

        const startLine = node.position?.start?.line;
        if (SOURCE_LINE_TAGS.has(tag) && typeof startLine === "number" && startLine >= 1) {
          const endLine = node.position?.end?.line;
          props["data-source-line"] = String(startLine);
          props["data-source-end-line"] = String(typeof endLine === "number" && endLine >= startLine ? endLine : startLine);
        }
      }
      for (const child of node.children ?? []) visit(child);
    };
    visit(tree);
  };
}

export type MarkdownLocationTarget = {
  anchor?: string | null;
  lines?: WorkerFileLines | null;
};

type LocatedElement = {
  element: HTMLElement;
  start: number;
  end: number;
  index: number;
};

/**
 * Find the rendered Markdown element(s) inside `container` matching a section
 * `anchor` (`#heading-slug` or explicit HTML anchor) or source `lines`
 * (`#L42`, `#L42-L55`). Returns elements in scroll-first order.
 */
export function findMarkdownTargetElements(container: HTMLElement, target: MarkdownLocationTarget): HTMLElement[] {
  if (target.anchor) {
    const candidates = [...container.querySelectorAll<HTMLElement>("[data-md-slug], [data-md-anchor]")];
    const matched = matchMarkdownAnchor(candidates, target.anchor, (element) => ({
      slug: element.getAttribute("data-md-slug"),
      explicitAnchor: element.getAttribute("data-md-anchor"),
    }));
    if (!matched) return [];
    // An empty inline HTML anchor (`<a id="custom-anchor"></a>`) renders as an empty `<span>` inside a `<p>`.
    // Target the following block (when the `<p>` holds nothing else) or the enclosing block so it scrolls reliably
    // and receives a visible highlight.
    if (!matched.textContent?.trim() && matched.children.length === 0) {
      const parent = matched.parentElement;
      if (parent && parent !== container && container.contains(parent)) {
        if (!parent.textContent?.trim() && parent.nextElementSibling instanceof HTMLElement && container.contains(parent.nextElementSibling)) {
          return [parent.nextElementSibling];
        }
        return [parent];
      }
      if (matched.nextElementSibling instanceof HTMLElement && container.contains(matched.nextElementSibling)) {
        return [matched.nextElementSibling];
      }
    }
    return [matched];
  }

  if (!target.lines) return [];
  const { start: targetStart, end: targetEnd } = target.lines;
  const located: LocatedElement[] = [];
  let index = 0;
  for (const element of container.querySelectorAll<HTMLElement>("[data-source-line]")) {
    const start = Number(element.getAttribute("data-source-line"));
    const end = Number(element.getAttribute("data-source-end-line") ?? start);
    if (Number.isInteger(start) && start >= 1) {
      located.push({ element, start, end: Number.isInteger(end) && end >= start ? end : start, index: index++ });
    }
  }
  if (located.length === 0) return [];

  // Primary element for `targetStart`: narrowest containing block (preferring deeper/more specific elements on ties),
  // else the first block at or after `targetStart` (e.g. when linking to a blank line above a heading), else the last block.
  const containing = located.filter((item) => item.start <= targetStart && targetStart <= item.end);
  let primary: LocatedElement;
  if (containing.length > 0) {
    primary = containing.reduce((best, item) => {
      const bestSpan = best.end - best.start;
      const itemSpan = item.end - item.start;
      if (itemSpan < bestSpan) return item;
      if (itemSpan === bestSpan && item.index > best.index) return item;
      return best;
    });
  } else {
    const after = located.filter((item) => item.start >= targetStart);
    if (after.length > 0) {
      primary = after.reduce((best, item) => {
        if (item.start < best.start) return item;
        if (item.start === best.start) {
          const bestSpan = best.end - best.start;
          const itemSpan = item.end - item.start;
          if (itemSpan < bestSpan) return item;
          if (itemSpan === bestSpan && item.index > best.index) return item;
        }
        return best;
      });
    } else {
      primary = located.reduce((best, item) => {
        if (item.start > best.start) return item;
        if (item.start === best.start && item.end - item.start <= best.end - best.start) return item;
        return best;
      });
    }
  }

  if (targetStart === targetEnd) return [primary.element];

  // For a multi-line range, highlight leaf overlapping blocks so nested containers (ul/table/blockquote) are not double-tinted.
  const overlapping = located.filter((item) => item.start <= targetEnd && item.end >= targetStart);
  if (overlapping.length <= 1) return [primary.element];
  const leaves = overlapping.filter((item) => !overlapping.some((other) => other !== item && item.element.contains(other.element)));
  if (leaves.length === 0) return [primary.element];
  // Keep scroll target first.
  const ordered = leaves.map((item) => item.element);
  if (!ordered.includes(primary.element)) return [primary.element, ...ordered];
  return [primary.element, ...ordered.filter((el) => el !== primary.element)];
}

/** Mark the active linked Markdown target(s) in `container`, clearing any previous mark. */
export function applyMarkdownHighlight(container: HTMLElement, elements: readonly HTMLElement[]) {
  const next = new Set(elements);
  for (const existing of container.querySelectorAll<HTMLElement>('[data-linked-target="true"]')) {
    if (!next.has(existing)) existing.removeAttribute("data-linked-target");
  }
  for (const element of elements) {
    if (element.getAttribute("data-linked-target") !== "true") {
      element.setAttribute("data-linked-target", "true");
    }
  }
}

/**
 * Scroll `container` (and ONLY `container`, never outer page/chat scrollers) so
 * `target` sits near the top with breathing room. Returns false if layout is
 * not measurable yet (height 0).
 */
export function scrollContainerToElement(container: HTMLElement, target: HTMLElement, topOffset = 20): boolean {
  const containerRect = container.getBoundingClientRect();
  if (containerRect.height <= 0) return false;
  let targetRect = target.getBoundingClientRect();
  if (targetRect.height <= 0 && targetRect.width <= 0) {
    const fallback =
      (target.nextElementSibling instanceof HTMLElement ? target.nextElementSibling : null) ??
      (target.parentElement && target.parentElement !== container ? target.parentElement : null);
    if (fallback) targetRect = fallback.getBoundingClientRect();
    if (targetRect.height <= 0 && targetRect.width <= 0 && targetRect.top === 0) return false;
  }
  const desired = container.scrollTop + (targetRect.top - containerRect.top) - topOffset;
  const maxScroll = Math.max(0, container.scrollHeight - container.clientHeight);
  container.scrollTop = Math.max(0, Math.min(desired, maxScroll));
  return true;
}

const SETTLE_HOLD_MS = 1_800;
const READER_INPUT = ["wheel", "touchstart", "pointerdown", "keydown"] as const;

/**
 * Keep a rendered Markdown preview scrolled to and highlighting `anchor` or
 * `lines`. Holds the scroll position while async content (images, lazy code
 * blocks) settles, releasing immediately on user input or after `SETTLE_HOLD_MS`.
 * Content updates alone never re-scroll once `shouldScroll()` returns false.
 */
export function useMarkdownLocationScroll({
  container,
  anchor,
  lines,
  revealNonce,
  contentKey,
  shouldScroll,
  onScrolled,
}: {
  container: HTMLElement | null;
  anchor: string | null | undefined;
  lines: WorkerFileLines | null | undefined;
  revealNonce: number;
  contentKey: string;
  shouldScroll: () => boolean;
  onScrolled: () => void;
}) {
  const shouldScrollRef = useRef(shouldScroll);
  shouldScrollRef.current = shouldScroll;
  const onScrolledRef = useRef(onScrolled);
  onScrolledRef.current = onScrolled;

  const lineStart = lines?.start ?? null;
  const lineEnd = lines?.end ?? null;

  useEffect(() => {
    if (!container) return;
    const hasTarget = !!anchor || lineStart !== null;
    if (!hasTarget) {
      applyMarkdownHighlight(container, []);
      return;
    }

    const target: MarkdownLocationTarget = {
      anchor: anchor ?? null,
      lines: lineStart !== null ? { start: lineStart, end: lineEnd ?? lineStart } : null,
    };
    const targets = findMarkdownTargetElements(container, target);
    applyMarkdownHighlight(container, targets);
    if (targets.length === 0) return;
    if (!shouldScrollRef.current()) return;

    const primary = targets[0]!;
    let active = true;
    let marked = false;
    let rafId: number | null = null;

    const align = () => {
      if (!active || !primary.isConnected) return;
      if (scrollContainerToElement(container, primary) && !marked) {
        marked = true;
        onScrolledRef.current();
      }
    };

    const observer = new ResizeObserver(align);
    const release = () => {
      active = false;
      observer.disconnect();
      container.removeEventListener("load", align, true);
      if (rafId !== null) {
        window.cancelAnimationFrame(rafId);
        rafId = null;
      }
    };

    align();
    rafId = window.requestAnimationFrame(align);
    observer.observe(container);
    if (container.firstElementChild) observer.observe(container.firstElementChild);
    observer.observe(primary);
    container.addEventListener("load", align, true);
    for (const type of READER_INPUT) container.addEventListener(type, release, { passive: true });
    const timer = window.setTimeout(release, SETTLE_HOLD_MS);

    return () => {
      window.clearTimeout(timer);
      release();
      for (const type of READER_INPUT) container.removeEventListener(type, release);
    };
  }, [anchor, container, contentKey, lineEnd, lineStart, revealNonce]);
}
