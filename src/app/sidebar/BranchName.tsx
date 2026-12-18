/**
 * A branch's name where it may not fit: in a row's card, the menu's branch caption, the
 * headings of the grouping by branch and the branch header. Its namespace gives way first: `issue/alices-workspace/`
 * becomes `…/` and the last segment stays (`…/checkout-totals`). A namespace of two or three letters (`ft/`) is not
 * shortened, as `…/` is no shorter. A last segment that doesn't fit either keeps its `…/` and is cut at its end.
 */
import { useLayoutEffect, useRef, useState } from "react";
import { flushSync } from "react-dom";
import { cn } from "@/lib/utils";
import { TONE } from "./tones";

/** A branch's name as its namespace, with its slash, and its last segment: `issue/acme/` and `checkout-totals`. */
export function splitBranchName(name: string): { namespace: string; last: string } {
  const slash = name.lastIndexOf("/");
  return slash < 0 || slash === name.length - 1 ? { namespace: "", last: name } : { namespace: name.slice(0, slash + 1), last: name.slice(slash + 1) };
}

/** Whether a namespace gives way to `…/`: not one of two or three letters, whose `…/` would be no shorter. */
export function namespaceGivesWay(namespace: string): boolean {
  return namespace.length > 4;
}

/** The name with its namespace given way, or the name itself where it has none that would. */
export function shortBranchName(name: string): string {
  const { namespace, last } = splitBranchName(name);
  return namespaceGivesWay(namespace) ? `…/${last}` : name;
}

/** Whether the unseen copy is cut at its box's width. */
function cut(copy: HTMLElement): boolean {
  return copy.clientWidth > 0 && copy.scrollWidth > copy.clientWidth + 0.5;
}

/**
 * Where a hugging name (`BranchName`'s `hug`) may get room for its whole name: its box's ancestors up to the nearest
 * positioned one, such as the header's bar. One of them widens when the room grows: its line, or what holds the line.
 */
function roomAround(box: HTMLElement): HTMLElement[] {
  const around: HTMLElement[] = [];
  for (let element = box.parentElement; element; element = element.parentElement) {
    around.push(element);
    if (element === document.body || getComputedStyle(element).position !== "static") break;
  }
  return around;
}

/**
 * The name in the room it has: whole when it fits, else namespace first, and cut at its end when even that doesn't
 * fit. An unseen copy of the whole name, in the flow, sizes the box, so the name knows when it fits again in a box
 * that gets its width from outside (a list's row, a table cell) as in one sized by its content (the branch header's
 * title): the copy clips at the box's width, and its `scrollWidth` says how wide the whole name is. The shown name
 * is drawn over it. `title` is the whole name, the tooltip; assistive technology reads the whole name. The namespace
 * takes the lighter `namespaceClassName` (the list's lightest tone unless given), the last segment the box's own
 * colour. `data-*` attributes go on the unseen copy, whose `scrollWidth` is the whole name's width for a header that
 * measures its parts.
 *
 * A name that more of its line follows (`hug`: the header's context line, where the owner's name follows a shared
 * session's branch) keeps its box as wide as the name it shows, never wider, so what follows stays beside it and the
 * line has no link where it shows none: while the short name shows, the copy holds it. That copy can't tell
 * when the whole name fits again, so the whole name shows again, and measures itself, whenever something around the
 * box widens (`roomAround`) or the fonts arrive: at the start of the next frame, before it paints.
 */
export function BranchName({
  name,
  className,
  namespaceClassName = TONE.t3,
  mono = true,
  title = name,
  hug = false,
  ...rest
}: { name: string; className?: string; namespaceClassName?: string; mono?: boolean; title?: string; hug?: boolean } & Record<`data-${string}`, string | undefined>) {
  const sizer = useRef<HTMLSpanElement>(null);
  const [short, setShort] = useState(false);
  const { namespace, last } = splitBranchName(name);
  const gives = namespaceGivesWay(namespace);
  useLayoutEffect(() => {
    const element = sizer.current;
    if (!element || !gives) {
      setShort(false);
      return;
    }
    let live = true;
    if (!hug) {
      const measure = () => live && setShort(cut(element));
      measure();
      const observer = new ResizeObserver(measure);
      observer.observe(element);
      // A web font that arrives later changes the name's width.
      void document.fonts?.ready.then(measure);
      return () => {
        live = false;
        observer.disconnect();
      };
    }
    // Hugging (above): a new name starts whole; the effect below measures it.
    setShort(false);
    const widths = new Map<Element, number>();
    let widened = false;
    let frame = 0;
    const look = () => {
      frame = 0;
      if (!live) return;
      if (widened) flushSync(() => setShort(false));
      widened = false;
      if (cut(element)) flushSync(() => setShort(true));
    };
    // Changes to the layout wait for the next frame, before it paints: made inside the observer's callback, in a frame
    // where another observer changes the layout too (the header's fold), they made the browser report a
    // ResizeObserver loop.
    const soon = () => {
      frame ||= requestAnimationFrame(look);
    };
    const observer = new ResizeObserver((entries) => {
      for (const entry of entries) {
        if (entry.target === element) continue;
        const before = widths.get(entry.target);
        widths.set(entry.target, entry.contentRect.width);
        if (before !== undefined && entry.contentRect.width > before + 0.5) widened = true;
      }
      soon();
    });
    observer.observe(element);
    if (element.parentElement) for (const ancestor of roomAround(element.parentElement)) observer.observe(ancestor);
    void document.fonts?.ready.then(() => {
      widened = true;
      soon();
    });
    return () => {
      live = false;
      cancelAnimationFrame(frame);
      observer.disconnect();
    };
  }, [name, gives, hug]);
  // A hugging name shown whole measures itself: cut at its box, it shows short.
  useLayoutEffect(() => {
    const element = sizer.current;
    if (hug && gives && !short && element && cut(element)) setShort(true);
  }, [hug, gives, short, name]);
  return (
    <span title={title} className={cn("relative block min-w-0", mono && "font-mono", className)}>
      <span {...rest} ref={sizer} data-header-sizer="" aria-hidden="true" className="invisible block overflow-hidden whitespace-nowrap">
        {hug && short ? `…/${last}` : name}
      </span>
      <span aria-hidden="true" className="absolute inset-0 truncate">
        {namespace ? <span className={namespaceClassName}>{short ? "…/" : namespace}</span> : null}
        {last}
      </span>
      <span className="sr-only">{name}</span>
    </span>
  );
}
