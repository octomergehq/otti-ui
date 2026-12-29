/**
 * The card of the event the pointer rests on in the session table's Timeline (TimelineView.tsx):
 *
 * - a run's: when it ran, what started it (the prompt, another agent's message, an answer, or the activity: a
 *   sub-agent's end or question, a shell command's end, a notice, a Resume, the end of a wait), and what reached it
 *   while it ran (`getSessionTableRunEvents`). A segment that merges nearby runs lists each of them with what started
 *   it.
 * - a wait's: when it waited, what for (the agent's reason, and until when at the latest), and what ended it: what
 *   started the run after it (`getSessionTableWait`). A wait no run's end recorded, and the question a session asks,
 *   say what the session does now.
 *
 * A card ends with what a click on its event does: show it in the session's chat (where the event links there), or
 * open the chat.
 *
 * The table shows one card at a time (`useTimelineEventHost`): after the pointer rests on an event for a moment, at
 * once when it moves to another event while a card shows, gone when it leaves the events or the page scrolls. The card
 * is over the page under the event's row (over it near the window's foot) and takes no pointer, so the row stays
 * clickable.
 */
import { useCallback, useEffect, useRef, useState, type CSSProperties, type ReactNode } from "react";
import {
  Bot,
  CircleCheck,
  CircleStop,
  FileDown,
  Globe,
  ListChecks,
  ListOrdered,
  LockOpen,
  MessageCircleQuestion,
  MessageSquare,
  MousePointerClick,
  Play,
  Plug,
  RotateCw,
  Server,
  ShieldCheck,
  SquareTerminal,
  Timer,
  Unlink,
  Unplug,
  Wrench,
  type LucideIcon,
} from "lucide-react";
import { cn } from "@/lib/utils";
import { PRODUCT_NAME } from "@/app/product-name";
import { TONE } from "@/app/sidebar/tones";
import { useViewerId } from "@/app/teams/team-ui";
import { AGENT_MESSAGE_KIND_LABELS } from "@ricsam/r5d-api/message-kind";
import type { SessionTableRunEvent } from "../../../contract";
import { useRunEvents, useWait, type SessionTableRunEventsResponse } from "./table-data";
import { useRowStatus } from "./table-row-parts";
import type { TableRow } from "./table-tree";
import { timelineEventId, workWords, type TimelinePoint } from "./TimelineView";

/** How long the pointer rests on an event before its card shows; moving to another event while one shows switches
 * sooner; leaving the events closes it after a moment, so that a gap between two of them doesn't close it. */
const OPEN_DELAY = 250;
const SWITCH_DELAY = 60;
const CLOSE_DELAY = 120;
const CARD_WIDTH = 340;

/** The table's one event card: `show` and `hide` for the rows (`onPoint`, `onPointEnd`), and the event it shows. */
export function useTimelineEventHost() {
  const [shown, setShown] = useState<TimelinePoint | null>(null);
  const current = useRef<TimelinePoint | null>(null);
  current.current = shown;
  const timer = useRef<number | null>(null);
  const clear = () => {
    if (timer.current !== null) window.clearTimeout(timer.current);
    timer.current = null;
  };
  const show = useCallback((point: TimelinePoint) => {
    clear();
    const open = current.current;
    if (open?.key === point.key && timelineEventId(open.event) === timelineEventId(point.event)) return;
    timer.current = window.setTimeout(() => {
      timer.current = null;
      setShown(point);
    }, open ? SWITCH_DELAY : OPEN_DELAY);
  }, []);
  const hide = useCallback(() => {
    clear();
    if (!current.current) return;
    timer.current = window.setTimeout(() => {
      timer.current = null;
      setShown(null);
    }, CLOSE_DELAY);
  }, []);
  useEffect(() => () => clear(), []);
  // The card stays where the event was: a scroll that moves its row (the page's, or a box around the row) takes it away.
  useEffect(() => {
    if (!shown) return;
    const close = (event: Event) => {
      if (event.target instanceof Node && event.target !== document && !event.target.contains(shown.element)) return;
      clear();
      setShown(null);
    };
    window.addEventListener("scroll", close, { capture: true, passive: true });
    return () => window.removeEventListener("scroll", close, { capture: true });
  }, [shown]);
  return { shown, show, hide };
}

const TIME: Intl.DateTimeFormatOptions = { hour: "2-digit", minute: "2-digit" };
const DAY_TIME: Intl.DateTimeFormatOptions = { weekday: "short", day: "numeric", hour: "2-digit", minute: "2-digit" };
const sameDay = (left: number, right: number) => new Date(left).toDateString() === new Date(right).toDateString();

/** When a stretch ran: "Mon 23, 10:51 – 11:07", the day again where it ended on another, "– now" while it runs. */
function stretchWords(start: number, end: number | null): string {
  const from = new Date(start).toLocaleString(undefined, DAY_TIME);
  if (end === null) return `${from} – now`;
  return `${from} – ${new Date(end).toLocaleString(undefined, sameDay(start, end) ? TIME : DAY_TIME)}`;
}

/** A time of the card: its hour and minute, the day too where it isn't `reference`'s. */
const timeWords = (time: number, reference: number) => new Date(time).toLocaleString(undefined, sameDay(time, reference) ? TIME : DAY_TIME);

/** How a run ended, where it says something: a run that goes on, was stopped, or was cut off. */
const STATE_WORDS: Partial<Record<SessionTableRunEventsResponse["runs"][number]["state"], { words: string; tone: string }>> = {
  running: { words: "running", tone: TONE.liveText },
  cancelled: { words: "stopped", tone: TONE.t3 },
  unknown: { words: "interrupted", tone: TONE.warn },
};

/** What an event says: its icon (and its tone), its title, who or what it is about, and its words. */
type EventView = { icon: LucideIcon; tone?: string; title: string; subject?: string | null; text: string };

const NOTICE_VIEWS: Record<NonNullable<SessionTableRunEvent["notice"]>, { icon: LucideIcon; title: string; tone?: string }> = {
  subagent_finished: { icon: Bot, title: "Sub-agent finished" },
  subagent_needs_input: { icon: MessageCircleQuestion, title: "Sub-agent asks for input", tone: TONE.ask },
  subagent_detached: { icon: Unlink, title: "Sub-agent detached" },
  transfer_completed: { icon: FileDown, title: "File transfer finished" },
  shell_finished: { icon: SquareTerminal, title: "Shell command finished" },
  shell_output: { icon: SquareTerminal, title: "Shell command printed output" },
  browser_event: { icon: Globe, title: "Browser event" },
  worker_disconnected: { icon: Unplug, title: "Worker disconnected", tone: TONE.warn },
  worker_reconnected: { icon: Plug, title: "Worker reconnected" },
  claim_released: { icon: LockOpen, title: "Claim released" },
  computer_returned: { icon: MousePointerClick, title: "Screen given back" },
  remediation_completed: { icon: Wrench, title: "Workspace remediation" },
  operation_completed: { icon: CircleCheck, title: "Operation completed" },
  queue_turn: { icon: ListOrdered, title: "Its turn in a queue" },
  queue_job: { icon: ListOrdered, title: "Queued job" },
  approval_decided: { icon: ShieldCheck, title: "Your decision on its request" },
};

/** Whose a session is, as its cards name who writes in it, and who reads them. */
type Reader = { owner: string; viewerId: string | null };

/** An event as the card says it. A person's message is the owner's ("You", or the teammate) unless it names its writer:
 * a teammate with prompt access, or a member in a team's own chat. */
function eventView(event: SessionTableRunEvent, { owner, viewerId }: Reader): EventView {
  const named = (fallback: string) => event.session?.name ?? fallback;
  const writer = event.sentBy ? (event.sentBy.id === viewerId ? "You" : event.sentBy.name) : owner;
  const attached = event.attachments ? `${event.attachments === 1 ? "A file" : `${event.attachments} files`} attached` : "";
  switch (event.kind) {
    case "notice": {
      const view = event.notice ? NOTICE_VIEWS[event.notice] : { icon: CircleCheck, title: "Notice" };
      const title = event.notice === "subagent_finished" && event.outcome && event.outcome !== "completed" ? `Sub-agent ${event.outcome}` : view.title;
      const tone = event.outcome === "failed" ? TONE.bad : view.tone;
      return { icon: view.icon, tone, title, subject: event.session ? named("a sub-agent") : null, text: event.text };
    }
    case "answer":
      return { icon: ListChecks, title: `${event.from === "agent" ? named("Another agent") : event.from === "user" ? writer : PRODUCT_NAME} answered`, text: event.text };
    case "resume":
      return { icon: Play, title: "Continued", text: event.text };
    case "stop":
      return { icon: CircleStop, title: "Stopped", subject: event.session ? `with ${named("another chat")}` : null, text: event.text };
    case "message":
    default: {
      const text = event.text || attached;
      if (event.from === "agent") return { icon: Bot, title: named("Another agent"), subject: event.messageKind ? AGENT_MESSAGE_KIND_LABELS[event.messageKind] : null, text };
      if (event.from === "worker") return { icon: Server, title: "A worker", text };
      if (event.from === "platform") return { icon: MessageSquare, title: PRODUCT_NAME, text };
      return { icon: MessageSquare, title: writer, subject: event.delivery === "force" ? "interrupted it" : null, text };
    }
  }
}

/** A line of the card: an icon in a 14 px column, the title and its subject on one line, then the words (`lines` at
 * most). */
function EventLine({ view, lines, aside }: { view: EventView; lines: 2 | 4; aside?: ReactNode }) {
  const Icon = view.icon;
  return (
    <div className="flex gap-2">
      <Icon className={cn("mt-px size-3.5 shrink-0", view.tone ?? TONE.dim)} aria-hidden="true" />
      <div className="min-w-0 flex-1">
        <div className="flex min-w-0 items-baseline gap-1.5">
          <span className="shrink-0 font-semibold text-foreground">{view.title}</span>
          {view.subject ? <span className={cn("min-w-0 truncate", TONE.t3)}>{view.subject}</span> : null}
          {aside ? <span className={cn("ml-auto shrink-0 pl-1 tabular-nums", TONE.t3)}>{aside}</span> : null}
        </div>
        {view.text ? <p className={cn("whitespace-pre-line break-words [overflow-wrap:anywhere]", lines === 2 ? "line-clamp-2" : "line-clamp-4")}>{view.text}</p> : null}
      </div>
    </div>
  );
}

type RunView = SessionTableRunEventsResponse["runs"][number];

/** What started a run that took no input before it started: the end of its wait, or nothing it took. */
function startView(run: RunView): EventView | null {
  if (run.start === "wait") return { icon: Timer, title: "Its wait ended", text: "" };
  if (run.start === "continued") return { icon: RotateCw, title: "Continued by itself", text: "" };
  return null;
}

/** One run: what started it, then what reached it while it ran. */
function RunDetails({ run, reader }: { run: RunView; reader: Reader }) {
  const start = startView(run);
  const started = run.events.filter((event) => !event.during);
  const during = run.events.filter((event) => event.during);
  return (
    <div className="space-y-2">
      {start ? <EventLine view={start} lines={4} /> : null}
      {started.map((event, index) => (
        <EventLine key={`start-${index}`} view={eventView(event, reader)} lines={4} />
      ))}
      {during.length ? <div className={cn("border-t border-border pt-1.5 text-[10.5px] font-medium tracking-[0.02em] uppercase", TONE.t3)}>While it ran</div> : null}
      {during.map((event, index) => (
        <EventLine key={`during-${index}`} view={eventView(event, reader)} lines={2} aside={new Date(event.at).toLocaleTimeString(undefined, TIME)} />
      ))}
      {run.moreEvents ? <div className={TONE.t3}>{run.moreEvents.toLocaleString()} more while it ran</div> : null}
    </div>
  );
}

/** What started a run in one line: its first input, else how it went on by itself. */
function firstView(run: RunView, reader: Reader): EventView {
  const first = run.events.find((event) => !event.during);
  return startView(run) ?? (first ? eventView(first, reader) : { icon: RotateCw, title: "Continued by itself", text: "" });
}

/** Each run of a merged segment, with its time and what started it. */
function RunsList({ data, reader }: { data: SessionTableRunEventsResponse; reader: Reader }) {
  return (
    <div className="space-y-2">
      {data.runs.map((run, index) => {
        const first = run.events.find((event) => !event.during);
        const more = run.events.filter((event) => event !== first).length + run.moreEvents;
        return <EventLine key={`${run.startedAt}:${index}`} view={firstView(run, reader)} lines={2} aside={`${new Date(run.startedAt).toLocaleTimeString(undefined, TIME)}${more ? ` · +${more}` : ""}`} />;
      })}
      {data.moreRuns ? <div className={TONE.t3}>{data.moreRuns.toLocaleString()} more {data.moreRuns === 1 ? "run" : "runs"}</div> : null}
    </div>
  );
}

/** The card's box at `point`, under its row (over it near the window's foot), within the window, its scrollbar left
 * out: a head (when, how long, and how it ended), a body, and what a click does (`click`, once it is known). */
function EventCard({ point, head, click, children }: { point: TimelinePoint; head: ReactNode; click?: string | null; children: ReactNode }) {
  const below = point.bottom + 240 < window.innerHeight;
  const style: CSSProperties = {
    left: Math.max(8, Math.min(point.x - CARD_WIDTH / 2, document.documentElement.clientWidth - CARD_WIDTH - 8)),
    width: CARD_WIDTH,
    ...(below ? { top: point.bottom + 4 } : { bottom: window.innerHeight - point.top + 4 }),
  };
  return (
    <div role="tooltip" className="pointer-events-none fixed z-50 max-w-[calc(100vw-1rem)] rounded-lg border border-border bg-popover px-3 py-2.5 text-[11.5px] leading-[1.45] text-slate-600 shadow-lg dark:text-slate-300" style={style}>
      <div className={cn("mb-2 flex flex-wrap items-baseline gap-x-1.5 tabular-nums", TONE.t3)}>{head}</div>
      {children}
      {click ? (
        <div className={cn("mt-2 flex items-center gap-1 border-t border-border pt-1.5 text-[10.5px]", TONE.t3)}>
          <MousePointerClick className="size-3 shrink-0" aria-hidden="true" />
          {click}
        </div>
      ) : null}
    </div>
  );
}

/** The card's body while what it shows loads. */
function Loading() {
  return (
    <div aria-label="Loading" className="space-y-1.5 py-0.5">
      <div className="h-2.5 w-2/5 rounded-full bg-muted motion-safe:animate-pulse" />
      <div className="h-2.5 w-full rounded-full bg-muted motion-safe:animate-pulse" />
      <div className="h-2.5 w-3/4 rounded-full bg-muted motion-safe:animate-pulse" />
    </div>
  );
}

/** What a click on an event does, once known: show it in the chat (`linked`), else open the chat. */
const clickWords = (linked: boolean) => (linked ? "Click to show it in the chat" : "Click to open the chat");

/** Whose a session is, as its cards say it: "You", or the teammate; a team's own chat is the team's. */
function useReader({ session }: TableRow): Reader {
  const viewerId = useViewerId();
  return { owner: session.kind === "teammate" ? session.owner.name : (session.teamChat?.team.name ?? "You"), viewerId };
}

/**
 * A run's card (the run `point` names, of the row `row`, at `now`). Its head says when the stretch ran and for how
 * long (a merged stretch: how many runs, and how long they worked); a run that goes on, was stopped or was cut off
 * says so.
 */
function RunCard({ row, point, segment, now }: { row: TableRow; point: TimelinePoint; segment: readonly [number, number | null, number]; now: number }) {
  const [start, stop, busy] = segment;
  const query = useRunEvents(row.key, start, stop);
  const data = query.data;
  const reader = useReader(row);
  const single = data && data.runs.length === 1 && !data.moreRuns ? data.runs[0]! : null;
  const count = data ? data.runs.length + data.moreRuns : 0;
  const state = single ? STATE_WORDS[single.state] : stop === null ? STATE_WORDS.running : undefined;
  const head = (
    <>
      <span>{stretchWords(start, stop)}</span>
      <span aria-hidden="true">·</span>
      <span>{count > 1 ? `${count.toLocaleString()} runs, ${workWords(busy)} at work` : workWords((stop ?? now) - start)}</span>
      {state ? <span className={cn("font-medium", state.tone)}>· {state.words}</span> : null}
    </>
  );
  return (
    <EventCard point={point} head={head} click={data ? clickWords(data.runs.some((run) => run.link)) : null}>
      {query.isError ? (
        <p className={TONE.t3}>Could not read what happened in this run.</p>
      ) : !data ? (
        <Loading />
      ) : !data.runs.length ? (
        <p className={TONE.t3}>Nothing was recorded for this run.</p>
      ) : single ? (
        <RunDetails run={single} reader={reader} />
      ) : (
        <RunsList data={data} reader={reader} />
      )}
    </EventCard>
  );
}

/** What ended a wait: what started the run after it, its timer running out where nothing did. */
function endView(run: RunView, reader: Reader): EventView {
  if (run.start === "wait") return { icon: Timer, title: "Its timer ran out", text: "" };
  return firstView(run, reader);
}

/**
 * A wait's card (the wait `point` names, from `start` to `end`, null while it waits on): what it waited for (the agent's
 * reason, and its deadline), then what ended it, when.
 */
function WaitCard({ row, point, start, end, now }: { row: TableRow; point: TimelinePoint; start: number; end: number | null; now: number }) {
  const query = useWait(row.key, start);
  const wait = query.data?.wait;
  const reader = useReader(row);
  const head = (
    <>
      <span>{stretchWords(start, end)}</span>
      <span aria-hidden="true">·</span>
      <span>{workWords((end ?? now) - start)}</span>
      {end === null ? <span className={cn("font-medium", TONE.warn)}>· waiting</span> : null}
    </>
  );
  return (
    <EventCard point={point} head={head} click={query.data ? clickWords(!!wait?.link) : null}>
      {query.isError ? (
        <p className={TONE.t3}>Could not read this wait.</p>
      ) : !query.data ? (
        <Loading />
      ) : (
        <div className="space-y-2">
          <EventLine
            view={{ icon: Timer, tone: TONE.warn, title: end === null ? "Waits" : "Waited", text: wait?.reason || (wait ? "" : "Nothing was recorded for this wait.") }}
            lines={4}
            aside={wait?.until ? `until ${timeWords(wait.until, start)}` : undefined}
          />
          {wait?.next ? (
            <div className="border-t border-border pt-2">
              <EventLine view={endView(wait.next, reader)} lines={2} aside={timeWords(wait.next.startedAt, start)} />
            </div>
          ) : null}
        </div>
      )}
    </EventCard>
  );
}

/** The card of what a session does now where no run's end recorded it: the question it asks, a wait it is in (for its
 * model provider, a pause). */
function NowCard({ row, point, start, asking, now }: { row: TableRow; point: TimelinePoint; start: number; asking: boolean; now: number }) {
  const status = useRowStatus(row.session);
  const words = status.words.charAt(0).toUpperCase() + status.words.slice(1);
  const head = (
    <>
      <span>{stretchWords(start, null)}</span>
      <span aria-hidden="true">·</span>
      <span>{workWords(now - start)}</span>
    </>
  );
  return (
    <EventCard point={point} head={head} click={clickWords(false)}>
      <EventLine view={{ icon: asking ? MessageCircleQuestion : Timer, tone: asking ? TONE.ask : TONE.warn, title: words, text: "" }} lines={2} />
    </EventCard>
  );
}

/** The card of the event `point` names, of the row `row`, at `now`. */
export function TimelineEventCard({ row, point, now }: { row: TableRow; point: TimelinePoint; now: number }) {
  const { event } = point;
  if (event.kind === "run") return <RunCard row={row} point={point} segment={event.segment} now={now} />;
  if (event.kind === "wait" && event.recorded) return <WaitCard row={row} point={point} start={event.start} end={event.end} now={now} />;
  return <NowCard row={row} point={point} start={event.start} asking={event.kind === "ask"} now={now} />;
}
