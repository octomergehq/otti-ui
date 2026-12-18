/**
 * A session's tags on one line, in the room their place leaves them: the All sessions page's Tags column (the Table),
 * its Tree's rows and its phone rows (sessions/SessionTableRow.tsx, sessions/TreeView.tsx).
 *
 * Tags keep their order and show as many as fit (`max` at most), then "+n" for the rest. A short tag never shortens
 * (were every badge to shrink, 1 px too little would turn "bug" into "b…"): only a long one does, to no less than its
 * first 13 characters and the ellipsis (`SHORTEST_CHARACTERS`), so that the tags after it still fit beside it whole.
 * The room left is shared out so that the shorter tags stay whole and the longest shorten alike (`fitTags`). The
 * badges are measured in the page's fonts, by a hidden ruler (again when fonts arrive), and their room as it resizes.
 *
 * Where some don't show whole (`reveal`), pointing at them, or keyboard focus resting on their row, shows a card under
 * them with every tag whole. The tags' box can be the row's own link (`box`), so that a click on them opens the
 * session as the rest of the row does.
 */
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, useSyncExternalStore, type CSSProperties, type PointerEvent, type ReactNode } from "react";
import { Popover, PopoverAnchor, PopoverContent } from "@/components/ui/popover";
import { cn } from "@/lib/utils";
import { CHAT_TAG_BADGE_CLASS, ChatTagBadge } from "./chat-tags";
import type { ChatTag } from "../../../shared/chat-tags";

/** A badge as wide as its whole name, beyond the badges' 9rem: whether a badge at its widest shows its name whole. */
const UNCAPPED_BADGE_CLASS = cn(CHAT_TAG_BADGE_CLASS, "max-w-none");
/** "+2": how many tags don't show. */
const MORE_CLASS = "shrink-0 text-[10px] font-medium leading-none tabular-nums";
/** The room between two badges, and before "+n" (px): `gap-1`. */
const GAP = 4;
/** A long tag shortens to no less than this many characters, the ellipsis one of them; a shorter one never shortens.
 * Counted in characters rather than pixels, as each platform draws them at its own width. */
export const SHORTEST_CHARACTERS = 14;
/** How long the pointer rests on the tags, and keyboard focus on their row, before the card shows; how long it stays
 * after the pointer leaves, on its way to the card (ms). */
const HOVER_DELAY = 300;
const FOCUS_DELAY = 600;
const LEAVE_DELAY = 120;

let ruler: HTMLSpanElement | null = null;
const widths = new Map<string, number>();

/** The width (px) of a box of `className` holding `text`, in the page's fonts as they are now; an estimate without a
 * page. */
function measured(className: string, text: string): number {
  const key = `${className}\n${text}`;
  const known = widths.get(key);
  if (known !== undefined) return known;
  if (typeof document === "undefined") return text.length * 5 + 8;
  if (!ruler) {
    ruler = document.createElement("span");
    ruler.setAttribute("aria-hidden", "true");
    // Out of sight and out of the page's flow, the name on one line, as a badge keeps it.
    ruler.style.cssText = "position:fixed;top:0;left:0;visibility:hidden;pointer-events:none;white-space:nowrap;contain:layout style";
    document.body.append(ruler);
  }
  ruler.className = className;
  ruler.textContent = text;
  const width = ruler.getBoundingClientRect().width;
  widths.set(key, width);
  return width;
}

// Fonts that arrive after the badges were measured (the app's Inter swaps in) change their widths: the measures are
// dropped, and the badges on the page measure again. Listened to from the start, so that a font arriving between a
// row's first measure and its subscription isn't missed (`useSyncExternalStore` compares the version as it subscribes).
let fonts = 0;
const fontListeners = new Set<() => void>();
function fontsArrived() {
  widths.clear();
  fonts++;
  for (const listener of fontListeners) listener();
}
if (typeof document !== "undefined") document.fonts?.addEventListener("loadingdone", fontsArrived);
function subscribeFonts(listener: () => void) {
  fontListeners.add(listener);
  return () => {
    fontListeners.delete(listener);
  };
}
const fontsVersion = () => fonts;

// One observer for every row's tags (the table shows up to 1,000 rows).
const watched = new Map<Element, (width: number) => void>();
let resizes: ResizeObserver | null = null;
function watchWidth(element: Element, onWidth: (width: number) => void) {
  resizes ??= new ResizeObserver((entries) => {
    for (const entry of entries) watched.get(entry.target)?.(entry.contentRect.width);
  });
  watched.set(element, onWidth);
  resizes.observe(element);
  return () => {
    watched.delete(element);
    resizes?.unobserve(element);
  };
}

/** Which of the tags show, and how wide: `shown` of them, each whole (null) or shortened to its width (px). */
export type TagsFit = { shown: number; widths: Array<number | null> };

/**
 * The tags that show in `room` px (badges `natural` px wide each, each no narrower than `shortest`, "+n" `more(n)` px):
 * in their order, as many as fit, `max` at most, each at least its `shortest` (a short tag's whole width, a long one's
 * first characters); "+n" after them for the rest. The first tag always shows, shortened to the room if it must be.
 */
export function fitTags(natural: readonly number[], shortest: readonly number[], room: number, more: (rest: number) => number, max: number): TagsFit {
  const roomFor = (shown: number) => {
    const rest = natural.length - shown;
    return room - (shown - 1) * GAP - (rest ? GAP + more(rest) : 0);
  };
  for (let shown = Math.min(natural.length, max); shown > 1; shown--) {
    const space = roomFor(shown);
    const least = shortest.slice(0, shown).reduce((sum, width) => sum + width, 0);
    if (least <= space + 0.5) return { shown, widths: shareOut(natural.slice(0, shown), shortest.slice(0, shown), space) };
  }
  if (!natural.length) return { shown: 0, widths: [] };
  const space = roomFor(1);
  return { shown: 1, widths: shareOut(natural.slice(0, 1), [Math.max(0, Math.min(shortest[0]!, space))], space) };
}

/** `space` px shared out among badges `natural` px wide, each at least its `shortest`: up to one width for all (a level
 * the narrower ones stay whole under), so that the shorter ones stay whole and the longest shorten alike. A whole
 * badge's width is null. */
function shareOut(natural: readonly number[], shortest: readonly number[], space: number): Array<number | null> {
  if (natural.reduce((sum, width) => sum + width, 0) <= space + 0.5) return natural.map(() => null);
  const shareAt = (level: number, index: number) => Math.max(shortest[index]!, Math.min(natural[index]!, level));
  const total = (level: number) => natural.reduce((sum, _, index) => sum + shareAt(level, index), 0);
  // The highest level whose shares fit.
  let low = 0;
  let high = Math.max(...natural);
  for (let step = 0; step < 24; step++) {
    const middle = (low + high) / 2;
    if (total(middle) > space) high = middle;
    else low = middle;
  }
  return natural.map((width, index) => {
    const share = shareAt(low, index);
    return share >= width - 0.5 ? null : Math.floor(share);
  });
}

/** A session's tags in its row's label, which screen readers read: "tagged bug, ui and docs"; null without tags. */
export function taggedWords(tags: readonly ChatTag[]): string | null {
  const names = tags.map((tag) => tag.name);
  if (!names.length) return null;
  return `tagged ${names.length === 1 ? names[0] : `${names.slice(0, -1).join(", ")} and ${names.at(-1)}`}`;
}

/** What the tags' box is given (`box`): the ref their room is measured by, its classes and size, the pointer's
 * handlers that show the card, and the badges. */
export type ChatTagsBoxProps = {
  ref: (element: HTMLElement | null) => void;
  className: string;
  style: CSSProperties;
  onPointerEnter: (event: PointerEvent<HTMLElement>) => void;
  onPointerLeave: (event: PointerEvent<HTMLElement>) => void;
  children: ReactNode;
};

const spanBox = (props: ChatTagsBoxProps) => <span {...props} />;

/** A session's tags on one line in the room their place leaves them, "+n" for the rest (see the file's comment). */
export function ChatTagBadges({
  tags,
  max = Number.POSITIVE_INFINITY,
  reveal = false,
  box = spanBox,
  className,
}: {
  tags: readonly ChatTag[];
  /** At most this many show; the room decides how many fit. */
  max?: number;
  /** Pointing at the tags, or keyboard focus resting on their row (`[data-list-row]`), shows them all in a card where
   * some don't show whole. */
  reveal?: boolean;
  /** The element the tags are in, such as their row's link; a span by default. */
  box?: (props: ChatTagsBoxProps) => ReactNode;
  className?: string;
}) {
  useSyncExternalStore(subscribeFonts, fontsVersion, fontsVersion);
  const [element, setElement] = useState<HTMLElement | null>(null);
  const [room, setRoom] = useState<number | null>(null);
  const [open, setOpen] = useState(false);
  const timer = useRef<number | undefined>(undefined);
  const later = useCallback((next: boolean, delay: number) => {
    window.clearTimeout(timer.current);
    timer.current = window.setTimeout(() => setOpen(next), delay);
  }, []);
  useEffect(() => () => window.clearTimeout(timer.current), []);

  // The room is measured before the tags paint, and again as it changes.
  useLayoutEffect(() => {
    if (!element) return;
    setRoom(element.getBoundingClientRect().width);
    return watchWidth(element, setRoom);
  }, [element]);

  const names = tags.map((tag) => tag.name);
  const natural = names.map((name) => measured(CHAT_TAG_BADGE_CLASS, name));
  // A tag at its shortest: whole, or a long one's first characters and the ellipsis (whole pixels, which its width keeps).
  const shortest = names.map((name, index) => Math.min(natural[index]!, Math.ceil(measured(CHAT_TAG_BADGE_CLASS, `${name.slice(0, SHORTEST_CHARACTERS - 1)}…`))));
  const more = (rest: number) => measured(MORE_CLASS, `+${rest}`);
  const most = Math.min(tags.length, max);
  // The box is as wide as its tags, `max` of them whole, and shrinks with its place to no less than the first tag (a
  // long one shortened) and "+n".
  const full = natural.slice(0, most).reduce((sum, width) => sum + width, 0) + Math.max(0, most - 1) * GAP + (tags.length > most ? GAP + more(tags.length - most) : 0);
  const least = tags.length ? shortest[0]! + (tags.length > 1 ? GAP + more(tags.length - 1) : 0) : 0;
  const fit = fitTags(natural, shortest, room ?? full, more, max);
  const hidden = tags.length - fit.shown;
  // Something doesn't show whole: a tag behind "+n", one shortened to fit, or one longer than a badge's 9rem.
  const partial = hidden > 0 || fit.widths.some((width, index) => width !== null || measured(UNCAPPED_BADGE_CLASS, names[index]!) > natural[index]! + 0.5);

  const partialRef = useRef(partial);
  useLayoutEffect(() => {
    partialRef.current = partial;
  });
  // Keyboard focus resting on the row shows the card too (a click's focus doesn't).
  useEffect(() => {
    if (!reveal || !element) return;
    const row = element.closest<HTMLElement>("[data-list-row]");
    if (!row) return;
    const onFocus = (event: FocusEvent) => {
      if (event.target === row && partialRef.current && row.matches(":focus-visible")) later(true, FOCUS_DELAY);
    };
    const onBlur = (event: FocusEvent) => {
      if (event.target === row) later(false, 0);
    };
    row.addEventListener("focus", onFocus);
    row.addEventListener("blur", onBlur);
    return () => {
      row.removeEventListener("focus", onFocus);
      row.removeEventListener("blur", onBlur);
    };
  }, [reveal, element, later]);

  if (!tags.length) return null;
  const label = `Tags: ${names.join(", ")}`;
  const onPointerEnter = (event: PointerEvent<HTMLElement>) => {
    if (reveal && partial && event.pointerType !== "touch") later(true, HOVER_DELAY);
  };
  const onPointerLeave = (event: PointerEvent<HTMLElement>) => {
    if (event.pointerType !== "touch") later(false, LEAVE_DELAY);
  };
  return (
    <>
      {box({
        ref: setElement,
        className: cn("flex h-4 max-w-full items-center overflow-hidden", className),
        style: { width: Math.ceil(full), minWidth: Math.ceil(Math.min(least, full)) },
        onPointerEnter,
        onPointerLeave,
        children: (
          <span role="img" aria-label={label} className="flex min-w-0 items-center gap-1">
            {tags.slice(0, fit.shown).map((tag, index) => {
              const width = fit.widths[index];
              return <ChatTagBadge key={tag.id} tag={tag} className="shrink-0" style={width == null ? undefined : { width }} />;
            })}
            {hidden > 0 ? <span className={cn(MORE_CLASS, "text-muted-foreground")}>+{hidden}</span> : null}
          </span>
        ),
      })}
      {reveal && open && partial && element ? (
        <TagsCard tags={tags} anchor={element} onPointerEnter={() => later(true, 0)} onPointerLeave={() => later(false, LEAVE_DELAY)} onClose={() => later(false, 0)} />
      ) : null}
    </>
  );
}

/** Every tag of a session whole, in a card under its badges. It repeats what the row's label says, so screen readers
 * skip it; it takes no focus, and the pointer can rest on it. */
function TagsCard({ tags, anchor, onPointerEnter, onPointerLeave, onClose }: { tags: readonly ChatTag[]; anchor: HTMLElement; onPointerEnter: () => void; onPointerLeave: () => void; onClose: () => void }) {
  const anchorRef = useMemo(() => ({ current: anchor }), [anchor]);
  return (
    <Popover open onOpenChange={(next) => !next && onClose()}>
      <PopoverAnchor virtualRef={anchorRef} />
      <PopoverContent
        side="bottom"
        align="start"
        sideOffset={4}
        collisionPadding={8}
        aria-hidden="true"
        onOpenAutoFocus={(event) => event.preventDefault()}
        onCloseAutoFocus={(event) => event.preventDefault()}
        onPointerEnter={onPointerEnter}
        onPointerLeave={onPointerLeave}
        className="flex w-auto max-w-[min(18rem,calc(100vw-1rem))] flex-wrap gap-1 p-1.5"
      >
        {tags.map((tag) => (
          <ChatTagBadge key={tag.id} tag={tag} className="max-w-none" />
        ))}
      </PopoverContent>
    </Popover>
  );
}
