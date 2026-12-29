/**
 * A fixed-spacing outline at the chat pane's left edge. Marks represent messages,
 * final answers and questions, not their pixel positions: expanding tool work
 * never stretches the rail. Visible messages darken; only the current mark grows.
 * Centered in the viewport, independent of transcript/composer height. Long
 * outlines scroll within the rail. From 1280 px wide; phones have no rail.
 * A long chat has thousands of marks, each with a card of its own: only those in
 * and near the rail's view are drawn, and none while there is no room for it.
 * The marks of a section that isn't loaded are there too, as the outline counts
 * them; what they mark is known once the section loads, as the pointer gets there.
 */
import { memo, useEffect, useMemo, useRef, useState, type Dispatch, type RefObject, type SetStateAction } from "react";
import type { Virtualizer } from "@tanstack/react-virtual";
import { HoverCard, HoverCardContent, HoverCardTrigger } from "@/components/ui/hover-card";
import { cn } from "@/lib/utils";
import type { ResponseNode } from "../../../shared/conversation";
import { describeMessageOrigin, type MessageOrigin } from "../../../shared/message-origin";
import { readJsonResponse } from "../../../shared/http-response";
import { NO_REPLY_NOTE } from "../../../shared/chat-outline";
import type { ChatItemBody } from "../../../shared/chat-window";
import { isToolRecord, toolEntries } from "../../../shared/tool-display-data";
import { useChatAccess, type ChatAccess } from "./chat-access";
import { AGENT_LABEL, agentMessageText, messageSenderLabel, sentMessageText } from "./message-preview";
import { formatConversationTimestamp } from "./utils";
import { transcriptTopInset } from "./use-transcript-jump";

export type RailMark = {
  /** The mark's transcript row. */
  index: number;
  /** Its number among all of the chat's marks. */
  at: number;
  key: string;
  /** The item it previews. */
  id: string;
  kind: "user" | "answer" | "question";
  time: string;
  sender?: string;
  origin?: MessageOrigin;
};

/** The marks of a section that isn't loaded: the first one's number and how many there are, and where the section is. */
export type RailGap = { index: number; at: number; count: number; from: number; to: number };

/** The chat's marks: how many, and those that are known, in order. */
export type RailMarks = { count: number; loaded: RailMark[]; gaps: RailGap[] };

/** The number of the mark a reader is at who is at `top` in a section that isn't loaded, whose row is `row`. */
export function markInGap(gap: RailGap, row: { start: number; size: number }, top: number): number {
  return gap.at + Math.max(0, Math.min(gap.count - 1, Math.floor(((top - row.start) / row.size) * gap.count)));
}

const KIND_LABEL: Record<RailMark["kind"], string> = { user: "Message", answer: "Final answer", question: "Question" };

/**
 * An item's text for the preview, and who sent it (message-preview.ts): the
 * text's paragraphs and list items each start a line of the card's four.
 */
function preview(node: ResponseNode | undefined, kind: RailMark["kind"], access: ChatAccess, sessionId: string | undefined): { sender: string; text: string } | null {
  if (!node) return null;
  if (node.type === "user_message") return { sender: messageSenderLabel(node, access), text: typeof node.content === "string" ? sentMessageText(node.content, sessionId) : "" };
  if (node.type === "assistant_message") {
    const question = toolEntries(node.toolCalls).find((call) => isToolRecord(call) && call.name === "ask_user_questions");
    const questions = isToolRecord(question) && isToolRecord(question.input) && Array.isArray(question.input.questions) ? question.input.questions : [];
    const asked = questions.flatMap((entry) => (isToolRecord(entry) && typeof entry.question === "string" ? [entry.question] : []));
    const content = typeof node.content === "string" ? node.content.trim() : "";
    // A question's mark previews what it asks, each question from a line of its own; an answer's its text, or that there is none.
    const markdown = kind === "question" && asked.length ? asked : content ? [content] : node.noReply ? [NO_REPLY_NOTE] : asked;
    return { sender: AGENT_LABEL, text: markdown.map(agentMessageText).filter(Boolean).join("\n") };
  }
  return { sender: kind === "user" ? messageSenderLabel({}, access) : AGENT_LABEL, text: "" };
}

/** The card's sender and text. Made only while the card shows, and once each time it opens: reading Markdown takes a moment. */
function RailPreview({ mark, node, sessionId, stamp }: { mark: RailMark; node: ResponseNode | undefined; sessionId?: string; stamp: string | null }) {
  const access = useChatAccess();
  const content = useMemo(() => preview(node, mark.kind, access, sessionId), [node, mark.kind, access, sessionId]);
  return (
    <>
      <div className="mb-1.5 flex items-center justify-between gap-3 text-[11px] leading-4 text-muted-foreground">
        <span className="min-w-0 truncate">{content?.sender ?? (mark.kind === "user" ? describeMessageOrigin(mark, { workers: !access.readOnly }).label : AGENT_LABEL)}</span>
        {stamp ? <span className="shrink-0 tabular-nums">{stamp}</span> : null}
      </div>
      <p className="line-clamp-4 whitespace-pre-line text-[13px] leading-[21px] text-foreground/90 [overflow-wrap:anywhere]">{content?.text || (node ? KIND_LABEL[mark.kind] : "Loading…")}</p>
    </>
  );
}

const bodies = new Map<string, Promise<ResponseNode | null>>();

function useItemPreview(id: string | undefined, open: boolean, loaded: ResponseNode | undefined, sessionId: string | undefined, basePath: string) {
  const [fetched, setFetched] = useState<{ id: string; node: ResponseNode } | null>(null);
  useEffect(() => {
    if (loaded || !open || !sessionId || !id) return;
    // Loaded on demand: the window holds only part of the path.
    const key = `${basePath}:${sessionId}:${id}`;
    let request = bodies.get(key);
    if (!request) {
      request = fetch(`${basePath}/${encodeURIComponent(sessionId)}/items/${encodeURIComponent(id)}`, { credentials: "same-origin" })
        .then((response) => (response.ok ? readJsonResponse<ChatItemBody>(response) : null))
        .then((body) => body?.item ?? null)
        .catch(() => null);
      bodies.set(key, request);
    }
    let cancelled = false;
    void request.then((item) => {
      if (!cancelled && item) setFetched({ id, node: item });
    });
    return () => {
      cancelled = true;
    };
  }, [basePath, id, loaded, open, sessionId]);
  return loaded ?? (fetched?.id === id ? fetched?.node : undefined);
}

/** A mark's height (`h-2.5`), and the rail's padding above the first one (`py-2`). */
const MARK_HEIGHT = 10;
const RAIL_PADDING = 8;
/** The rail's height at most. */
const RAIL_HEIGHT = 400;
/** The marks drawn: the 40 the rail shows at most, and 20 past either end, where a scroll goes next. */
const MARKS_DRAWN = 80;
const MARKS_BEYOND = 20;

/** The first mark drawn for a rail scrolled to `top`. It moves ten marks at a time: a scroll draws anew only then. */
const firstDrawn = (top: number) => Math.max(0, Math.floor((top - RAIL_PADDING) / MARK_HEIGHT / 10) * 10 - MARKS_BEYOND);

/** A mark changes only when its active state or preview changes. `mark` is null while its section isn't loaded. */
const RailMarkLink = memo(function RailMarkLink({
  at,
  mark,
  active,
  visible,
  proximity,
  onHover,
  loaded,
  sessionId,
  basePath,
  onJump,
}: {
  at: number;
  mark: RailMark | null;
  active: boolean;
  visible: boolean;
  proximity: number;
  onHover: Dispatch<SetStateAction<number | null>>;
  loaded: ResponseNode | undefined;
  sessionId?: string;
  basePath: string;
  onJump: (at: number) => void;
}) {
  const [open, setOpen] = useState(false);
  const node = useItemPreview(mark?.id, open, loaded, sessionId, basePath);
  const stamp = mark ? formatConversationTimestamp(mark.time) : null;
  const width = proximity === 0 ? 24 : proximity === 1 ? 18 : proximity === 2 ? 12 : proximity === 3 ? 8 : active ? 14 : 6;
  return (
    <HoverCard open={open} onOpenChange={setOpen} openDelay={80} closeDelay={80}>
      <HoverCardTrigger asChild>
        <a
          href={`#${mark?.id ?? ""}`}
          aria-label={`${mark ? KIND_LABEL[mark.kind] : "Earlier message"}${stamp ? `, ${stamp}` : ""}`}
          aria-current={active ? "location" : undefined}
          data-in-view={visible ? "true" : undefined}
          onClick={(event) => {
            event.preventDefault();
            setOpen(false);
            onJump(at);
          }}
          onPointerEnter={() => onHover(at)}
          onFocus={(event) => {
            if (event.currentTarget.matches(":focus-visible")) {
              onHover(at);
              setOpen(true);
            }
          }}
          onBlur={() => {
            // Another mark pressed takes the focus from this one: the pointer is still on that one, so the rail keeps still.
            onHover((current) => (current === at ? null : current));
            setOpen(false);
          }}
          className="group/mark relative flex h-2.5 w-8 shrink-0 items-center pl-1 outline-none focus-visible:rounded-sm focus-visible:ring-1 focus-visible:ring-inset focus-visible:ring-ring/40"
        >
          <span
            aria-hidden
            className={cn(
              "rounded-full transition-[width,height,background-color] duration-200 ease-[cubic-bezier(0.22,1,0.36,1)] motion-reduce:transition-none",
              active ? "h-[3px]" : "h-[1.5px]",
              visible || active ? "bg-foreground/65" : mark?.kind === "question" ? "bg-amber-600/45 dark:bg-amber-400/45" : "bg-muted-foreground/30",
              (proximity === 0 || open) && "bg-foreground",
            )}
            style={{ width }}
          />
        </a>
      </HoverCardTrigger>
      <HoverCardContent
        side="right"
        align="center"
        sideOffset={12}
        collisionPadding={16}
        className="w-80 rounded-xl border-border/60 bg-popover/95 px-3.5 py-3 shadow-[0_4px_20px_-4px_rgb(0_0_0/0.14)] backdrop-blur-sm duration-150 motion-reduce:animate-none"
      >
        {mark ? <RailPreview mark={mark} node={node} sessionId={sessionId} stamp={stamp} /> : <p className="text-[13px] leading-[21px] text-foreground/90">Loading…</p>}
      </HoverCardContent>
    </HoverCard>
  );
});

export function ChatRail({
  marks,
  virtualizer,
  container,
  selectedKey,
  sessionId,
  basePath,
  responses,
  onJump,
  onNeed,
}: {
  marks: RailMarks;
  virtualizer: Virtualizer<Window, Element>;
  container: RefObject<HTMLDivElement | null>;
  selectedKey: string | null;
  sessionId?: string;
  basePath: string;
  responses: Record<string, ResponseNode>;
  /** Go to the mark with this number. */
  onJump: (at: number) => void;
  /** Load the section of the mark with this number. */
  onNeed: (at: number) => void;
}) {
  const railRef = useRef<HTMLDivElement>(null);
  const navRef = useRef<HTMLElement>(null);
  const [view, setView] = useState({ left: 0, fits: false, active: -1, firstVisible: -1, lastVisible: -1 });
  const [hovered, setHovered] = useState<number | null>(null);
  const byNumber = useMemo(() => new Map(marks.loaded.map((mark) => [mark.at, mark])), [marks]);
  useEffect(() => {
    if (hovered !== null && !byNumber.has(hovered)) onNeed(hovered);
  }, [byNumber, hovered, onNeed]);
  const [drawnFrom, setDrawnFrom] = useState(0);
  // Whether the rail has shown: it first draws the marks around the active one, which it then scrolls to.
  const shown = useRef(false);
  const scheduleRef = useRef(() => {});
  useEffect(() => {
    let frame = 0;
    const update = () => {
      frame = 0;
      // Hug the pane, not the centered text column; hide if there is no gutter.
      const column = railRef.current?.closest("[data-transcript-column]")?.getBoundingClientRect();
      const area = railRef.current?.closest(".chat-transcript")?.getBoundingClientRect();
      const left = (area?.left ?? 0) + 8;
      const fits = !!column && !!area && left + 40 <= column.left;
      const readingTop = window.scrollY + transcriptTopInset(container.current);
      // The jump leaves 16px of breathing room; that gap is still visible.
      const top = readingTop - 16;
      const composer = container.current?.closest(".chat-page")?.querySelector(".chat-composer")?.getBoundingClientRect();
      const bottom = window.scrollY + Math.min(window.innerHeight, composer?.top ?? window.innerHeight);
      let firstVisible = -1;
      let lastVisible = -1;
      let reading = -1;
      for (const mark of marks.loaded) {
        const row = virtualizer.measurementsCache[mark.index];
        if (!row) continue;
        if (row.start <= readingTop + 8) reading = mark.at;
        if (row.end > top && row.start < bottom) {
          if (firstVisible < 0) firstVisible = mark.at;
          lastVisible = mark.at;
        }
      }
      for (const gap of marks.gaps) {
        const row = virtualizer.measurementsCache[gap.index];
        if (row && row.start <= readingTop + 8 && gap.at > reading) reading = markInGap(gap, row, readingTop);
      }
      const selected = marks.loaded.find((mark) => mark.key === selectedKey)?.at ?? -1;
      const inView = (index: number) => firstVisible >= 0 && index >= firstVisible && index <= lastVisible;
      const active = inView(selected) ? selected : inView(reading) ? reading : firstVisible >= 0 ? firstVisible : Math.max(0, reading);
      if (fits && !shown.current) {
        shown.current = true;
        setDrawnFrom(firstDrawn(RAIL_PADDING + active * MARK_HEIGHT - RAIL_HEIGHT / 2));
      }
      setView((current) => current.left === left && current.fits === fits && current.active === active && current.firstVisible === firstVisible && current.lastVisible === lastVisible
        ? current : { left, fits, active, firstVisible, lastVisible });
    };
    const schedule = () => {
      if (!frame) frame = requestAnimationFrame(update);
    };
    scheduleRef.current = schedule;
    update();
    const observer = new ResizeObserver(schedule);
    const area = railRef.current?.closest(".chat-transcript");
    const composer = container.current?.closest(".chat-page")?.querySelector(".chat-composer");
    if (area) observer.observe(area);
    if (container.current) observer.observe(container.current);
    if (composer) observer.observe(composer);
    window.addEventListener("scroll", schedule, { passive: true });
    window.addEventListener("resize", schedule);
    return () => {
      if (frame) cancelAnimationFrame(frame);
      scheduleRef.current = () => {};
      observer.disconnect();
      window.removeEventListener("scroll", schedule);
      window.removeEventListener("resize", schedule);
    };
  }, [container, virtualizer, marks, selectedKey]);
  // Virtual rows can finish loading/measuring without a scroll or pane resize.
  useEffect(() => { scheduleRef.current(); });
  useEffect(() => {
    const nav = navRef.current;
    // Do not move a mark out from under a pointer browsing the outline.
    if (!nav || !view.fits || view.active < 0 || hovered !== null) return;
    const top = RAIL_PADDING + view.active * MARK_HEIGHT;
    if (top < nav.scrollTop || top + MARK_HEIGHT > nav.scrollTop + nav.clientHeight) nav.scrollTo({ top: Math.max(0, top - nav.clientHeight / 2), behavior: "instant" });
    setDrawnFrom(firstDrawn(nav.scrollTop));
  }, [hovered, view.active, view.fits]);
  if (marks.count === 0) return <div ref={railRef} hidden />;

  const from = Math.min(drawnFrom, Math.max(0, marks.count - MARKS_DRAWN));
  const drawn = view.fits ? Math.min(MARKS_DRAWN, marks.count - from) : 0;
  return (
    <div ref={railRef} className={cn("pointer-events-none absolute inset-y-0 hidden w-8", view.fits && "xl:block")}>
      <nav
        ref={navRef}
        aria-label="Chat outline"
        aria-description="Hover to preview a message. Click to jump. Alt+Up and Alt+Down move between marks."
        onPointerLeave={() => setHovered(null)}
        onScroll={(event) => setDrawnFrom(firstDrawn(event.currentTarget.scrollTop))}
        // The browser must not follow the spacers, which change as other marks are drawn.
        className="pointer-events-auto fixed top-1/2 z-20 flex w-8 -translate-y-1/2 flex-col overflow-y-auto overscroll-contain py-2 [overflow-anchor:none] [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
        // Centered, it keeps clear of the header and of a notice stuck under it (index.css) at both ends.
        style={{ left: view.left, maxHeight: `min(${RAIL_HEIGHT}px, calc(100dvh - 128px - 2 * var(--sticky-notice-height)))` }}
      >
        <span aria-hidden="true" className="shrink-0" style={{ height: from * MARK_HEIGHT }} />
        {Array.from({ length: drawn }, (_, offset) => {
          const at = from + offset;
          const mark = byNumber.get(at) ?? null;
          return (
            <RailMarkLink
              key={at}
              at={at}
              mark={mark}
              active={at === view.active}
              visible={view.firstVisible >= 0 && at >= view.firstVisible && at <= view.lastVisible}
              proximity={hovered === null ? Infinity : Math.abs(at - hovered)}
              onHover={setHovered}
              loaded={mark ? responses[mark.id] : undefined}
              sessionId={sessionId}
              basePath={basePath}
              onJump={onJump}
            />
          );
        })}
        <span aria-hidden="true" className="shrink-0" style={{ height: (marks.count - from - drawn) * MARK_HEIGHT }} />
      </nav>
    </div>
  );
}
