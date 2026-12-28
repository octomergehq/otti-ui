/**
 * The session table's Timeline view (desktop only): the Tree's rows on the left (their lines,
 * chevrons, names and counts, no more) and a time axis on the right, each row's bar on its line.
 *
 * - A bar is a session's life, from its creation to its last activity (to now while it works, waits or asks), a thin
 *   slate track with its events on it (`timelineLane`): its runs (`getSessionTableRuns`: started to finished, a
 *   running one to now) solid slate, and its waits amber, from the end of a run that ended waiting (the agent's
 *   `wait`, or a run parked for its worker) to the start of the run after it. Colour says what each is, and is
 *   strongest on what goes on now: the run that goes on (cyan, pulsing at now; amber while it is held up, violet while
 *   it asks too), the wait it is in, the question it waits on (violet, from its last run to now). The rest of the bar
 *   keeps its colours whatever goes on now (a live state doesn't colour the whole bar).
 * - A closed row with sub-agents shows its family's span (the earliest creation under it to the latest activity in
 *   it) as a faint band behind its own bar, so a closed conversation shows its whole extent.
 * - The range: 24 h, 2 d (the default), 7 d, or Fit (the rows shown). A bar that started before the range fades in
 *   at its edge with its age; one that ended before it says when. A dashed line is now.
 * - Pointing at an event (a run, a wait or the question; within a few px of a thin one) lifts it and shows its card
 *   (TimelineEvents.tsx): a run's says what started it and what reached it while it ran, a wait's what it waited for
 *   and what ended it. A click on it opens the session's chat at it, as the chat's rail does (shared/transcript-link.ts):
 *   at the message, answer or notice that started the run (the first of a stretch's runs), at the `wait` call of the
 *   wait; at its end, where the question is, for the question. Pointing at the rest of a row shows nothing; a click
 *   there opens the session, as in the other views.
 */
import { memo, useLayoutEffect, useMemo, useRef, useState, type KeyboardEvent, type MouseEvent, type PointerEvent } from "react";
import { useNavigate } from "@richie-router/react";
import { useQueryClient } from "@tanstack/react-query";
import { ChevronLeft } from "lucide-react";
import { Checkbox } from "@/components/ui/checkbox";
import { cn } from "@/lib/utils";
import { useChatAttention } from "@/app/components/chat-attention";
import { sessionDisplayName } from "@/app/sidebar/list-data";
import { openCloseKeys } from "@/app/sidebar/tree-keyboard";
import { QUIET_TEXT, TONE } from "@/app/sidebar/tones";
import { SESSION_TIMELINE_RANGE_MS, type SessionTimelineRange } from "../../../shared/session-table";
import { fetchTimelineLink, useTimelineLink, type TimelineLinkSource } from "./table-data";
import { Chevron, familyWords, Highlighted, liveStateOf, openSession, RowLink, RowMenu, RowStatusIcon, SubagentsCount, TO_ROW_LINK, TreeLines, useRowElement, useRowFacts, useRowStatus, type LiveState } from "./table-row-parts";
import type { TableLine, TableRow } from "./table-tree";
import { TREE_STEP, TreeMoreLine, TreeSkeletonLine } from "./TreeView";

const NO_WORDS: readonly string[] = [];

/** A session's runs as the timeline draws them (`getSessionTableRuns`): its runs' segments `[start, end, busy]`, the
 * waits between them `[start, end]` (null: it waits on), and when its latest run started or ended. */
export type SessionRuns = {
  runs: ReadonlyArray<readonly [number, number | null, number]>;
  waits?: ReadonlyArray<readonly [number, number | null]>;
  count: number;
  workMs: number;
  lastAt?: number | null;
};

const HOUR = 3_600_000;
const DAY = 24 * HOUR;

/** The axis: from `from` to `to`, epoch milliseconds. Fit takes the rows shown, else the range up to now. */
export function timelineWindow(range: SessionTimelineRange, now: number, earliest: number | null): { from: number; to: number } {
  if (range === "fit") {
    const start = Math.min(earliest ?? now - DAY, now - HOUR);
    const span = now - start;
    return { from: start - span * 0.02, to: now + span * 0.03 };
  }
  const span = SESSION_TIMELINE_RANGE_MS[range];
  return { from: now - span, to: now + span * 0.025 };
}

/** How long, in the timeline's words: 36 min, 13 h, 3 d. */
export function spanWords(ms: number): string {
  const minutes = Math.round(ms / 60_000);
  if (minutes < 60) return `${Math.max(1, minutes)} min`;
  const hours = ms / HOUR;
  if (hours < 24) return `${Math.round(hours)} h`;
  return `${Math.round(hours / 24)} d`;
}

/** Time at work, in words: 1 h 50 min. */
export function workWords(ms: number): string {
  const minutes = Math.round(ms / 60_000);
  if (minutes < 60) return `${Math.max(minutes, ms > 0 ? 1 : 0)} min`;
  const hours = Math.floor(minutes / 60);
  const rest = minutes % 60;
  return rest ? `${hours} h ${rest} min` : `${hours} h`;
}

/** The axis's steps, shortest first: hours, days, every other day, weeks, fortnights, months, quarters and years. */
const MONTH = 30 * DAY;
const YEAR = 12 * MONTH;
const STEPS = [HOUR, 3 * HOUR, 6 * HOUR, 12 * HOUR, DAY, 2 * DAY, 7 * DAY, 14 * DAY, MONTH, 3 * MONTH, YEAR];

/** A tick of the axis: its line, and its label where it has room. `day`: a day's start, in bold (by its weekday, by
 * its date where the steps are a week or more, by its month where they are months or quarters, January by its year,
 * and by its year where they are years), else an hour's. */
export type AxisTick = { at: number; label: string; day: boolean };

/** A local date's day, counted from 1970-01-01. */
const dayNumber = (date: Date) => Math.round(Date.UTC(date.getFullYear(), date.getMonth(), date.getDate()) / DAY);

/** The ticks every `step` from `from` to `to`: hours counted from midnight, so that the days' starts are among them;
 * steps of days on the days `phase` days after a whole number of steps from 1970-01-01 (`axisLayout` chooses it), so
 * that a tick keeps its day as the axis moves on; months, quarters and years on their first days, as the calendar has
 * them. */
function axisTicks(from: number, to: number, step: number, phase = 0): AxisTick[] {
  const months = step >= MONTH ? Math.round(step / MONTH) : 0;
  const days = step >= DAY && !months ? step / DAY : 0;
  const date = new Date(from);
  date.setHours(0, 0, 0, 0);
  if (months) {
    date.setDate(1);
    date.setMonth(date.getMonth() - (date.getMonth() % months));
  } else if (days > 1) {
    const past = (((dayNumber(date) - phase) % days) + days) % days;
    if (past) date.setDate(date.getDate() + days - past);
  }
  const ticks: AxisTick[] = [];
  while (date.getTime() <= to) {
    const at = date.getTime();
    const day = step >= DAY || date.getHours() === 0;
    if (at >= from)
      ticks.push({
        at,
        day,
        label: !day
          ? String(date.getHours()).padStart(2, "0")
          : date.toLocaleDateString(undefined, months && (months >= 12 || !date.getMonth()) ? { year: "numeric" } : months ? { month: "short" } : days >= 7 ? { month: "short", day: "numeric" } : { weekday: "short", day: "numeric" }),
      });
    // Steps of hours stay on the clock's hours across a change of time; days on midnights.
    if (months) date.setMonth(date.getMonth() + months);
    else if (days) date.setDate(date.getDate() + days);
    else date.setHours(date.getHours() + step / HOUR);
  }
  return ticks;
}

/** How the axis draws its labels, with the size (px) and weight they are measured in: the days' (the compact axis's
 * smaller), the hours' and now's (the full axis's a tag: `extra`, its padding and border). */
const LABEL_TYPE = {
  day: { className: "top-2 text-[11px] font-semibold text-foreground", size: 11, weight: 600, tracking: 0, extra: 0 },
  compactDay: { className: "top-0 text-[10px] font-medium text-muted-foreground", size: 10, weight: 500, tracking: 0, extra: 0 },
  hour: { className: "bottom-1.5 -translate-x-1/2 text-[9.5px] text-muted-foreground", size: 9.5, weight: 400, tracking: 0, extra: 0 },
  now: { className: "top-1.5 rounded border border-cyan-600/35 bg-cyan-50 px-1 text-[9.5px] dark:bg-cyan-950", size: 9.5, weight: 600, tracking: 0.02, extra: 10 },
  compactNow: { className: "top-0 text-[10px]", size: 10, weight: 600, tracking: 0.02, extra: 0 },
};
type LabelType = (typeof LABEL_TYPE)[keyof typeof LABEL_TYPE];

/** The room a label leaves before the next one on its row, and before now's (px). */
const LABEL_GAP = 10;
const COMPACT_LABEL_GAP = 6;

let ruler: CanvasRenderingContext2D | null | undefined;

/** A label's width (px) in the axis's fonts (`family`), its digits as wide as the tabular figures it is drawn in; an
 * estimate where there is no canvas to measure it on. */
function labelWidth(text: string, type: LabelType, family: string): number {
  const shown = text.replace(/\d/g, "0");
  if (ruler === undefined) ruler = typeof document === "undefined" ? null : document.createElement("canvas").getContext("2d");
  let width = shown.length * type.size * 0.62;
  if (ruler && family) {
    ruler.font = `${type.weight} ${type.size}px ${family}`;
    width = ruler.measureText(shown).width;
  }
  return width + shown.length * type.tracking * type.size + type.extra;
}

/**
 * The labels of `ticks` that show, placed by `x` (px from the axis's start) and measured by `width`: a day's starts at
 * its line (the top row), an hour's is centred on its line (the row under it); a day's that would run into now's label
 * (`nowStart`, where it starts, less the gap), or that comes after now, is left out. Null where two labels of a row
 * would come closer than `gap`, or, with `squeeze`, the labels without those that would.
 */
function labelsWithRoom(ticks: AxisTick[], x: (time: number) => number, width: (tick: AxisTick) => number, now: number, nowStart: number, gap: number, squeeze: boolean): AxisTick[] | null {
  const labels: AxisTick[] = [];
  const ends = { day: -Infinity, hour: -Infinity };
  for (const tick of ticks) {
    const size = width(tick);
    const left = tick.day ? x(tick.at) : x(tick.at) - size / 2;
    if (tick.day && (tick.at > now || left + size > nowStart)) continue;
    const row = tick.day ? "day" : "hour";
    if (left < ends[row] + gap) {
      if (squeeze) continue;
      return null;
    }
    ends[row] = left + size;
    labels.push(tick);
  }
  return labels;
}

/**
 * What an axis `width` px wide draws (its lines, `ticks`, and the ones it labels, `labels`): the ticks of the shortest
 * step, at most 12 over the axis, whose labels all have room (`labelsWithRoom`); the compact axis has the days' alone.
 * A step of several days starts where it labels the most days (the latest where two starts label as many), so a day
 * left out before now's label doesn't leave the axis bare. Past 12 years, years, without the labels that would run
 * into the one before. Before the axis is measured (`width` 0), no labels.
 */
function axisLayout(from: number, to: number, now: number, width: number, compact: boolean, family: string): { ticks: AxisTick[]; labels: AxisTick[] } {
  const ticksEvery = (step: number, phase = 0) => axisTicks(from, to, step, phase).filter((tick) => !compact || tick.day);
  const steps = STEPS.filter((step) => (to - from) / step <= 12);
  if (!width) return { ticks: ticksEvery(steps[0] ?? YEAR), labels: [] };
  const x = (time: number) => ((time - from) / (to - from)) * width;
  const gap = compact ? COMPACT_LABEL_GAP : LABEL_GAP;
  const nowStart = x(now) - labelWidth("now", compact ? LABEL_TYPE.compactNow : LABEL_TYPE.now, family) / 2 - gap;
  const widths = new Map<string, number>();
  const measure = (tick: AxisTick) => {
    const key = `${tick.day ? "day" : "hour"}:${tick.label}`;
    let size = widths.get(key);
    if (size === undefined) widths.set(key, (size = labelWidth(tick.label, tick.day ? (compact ? LABEL_TYPE.compactDay : LABEL_TYPE.day) : LABEL_TYPE.hour, family)));
    return size;
  };
  for (const step of steps) {
    let best: { ticks: AxisTick[]; labels: AxisTick[] } | null = null;
    for (let phase = 0; phase < (step > DAY && step < MONTH ? step / DAY : 1); phase++) {
      const ticks = ticksEvery(step, phase);
      const labels = labelsWithRoom(ticks, x, measure, now, nowStart, gap, false);
      if (labels && (!best || labels.length > best.labels.length || (labels.length === best.labels.length && (labels.at(-1)?.at ?? 0) > (best.labels.at(-1)?.at ?? 0)))) best = { ticks, labels };
    }
    if (best) return best;
  }
  const ticks = ticksEvery(YEAR);
  return { ticks, labels: labelsWithRoom(ticks, x, measure, now, nowStart, gap, true) ?? [] };
}

/** An axis's scale, which its `TimelineAxis` and `TimelineGrid` draw: from `from` to `to` at `now`, its lines
 * (`ticks`), the ones it labels (`labels`), and `ref`, for the axis it measures. */
export type TimelineScale = { from: number; to: number; now: number; compact: boolean; ticks: AxisTick[]; labels: AxisTick[]; ref: (element: HTMLDivElement | null) => void };

/**
 * The scale of an axis from `from` to `to` at `now` (`axisLayout`), at the width of the axis it is given (`ref`, which
 * `TimelineAxis` takes) and in its fonts: measured before the axis paints, again as it resizes and when the fonts
 * arrive. The axis's lines behind the rows (`TimelineGrid`) take the same scale, so they stay on the labels' ticks.
 */
export function useTimelineScale(from: number, to: number, now: number, compact = false): TimelineScale {
  const [element, setElement] = useState<HTMLDivElement | null>(null);
  const [box, setBox] = useState({ width: 0, family: "", fonts: 0 });
  useLayoutEffect(() => {
    if (!element) return;
    let live = true;
    const read = () => {
      if (!live) return;
      const width = element.clientWidth;
      const family = getComputedStyle(element).fontFamily;
      setBox((current) => (current.width === width && current.family === family ? current : { ...current, width, family }));
    };
    read();
    const observer = new ResizeObserver(read);
    observer.observe(element);
    // A web font that arrives later changes the labels' widths.
    void document.fonts?.ready.then(() => live && setBox((current) => ({ ...current, fonts: current.fonts + 1 })));
    return () => {
      live = false;
      observer.disconnect();
    };
  }, [element]);
  const layout = useMemo(() => axisLayout(from, to, now, box.width, compact, box.family), [from, to, now, compact, box]);
  return { from, to, now, compact, ticks: layout.ticks, labels: layout.labels, ref: setElement };
}

/** The colours of a bar's parts: its track, its runs and its waits, whatever goes on now. */
const LANE_TONE = {
  track: "bg-slate-200 dark:bg-slate-700",
  run: "bg-slate-500/80 dark:bg-slate-400/80",
  wait: "bg-amber-500/45 dark:bg-amber-400/40",
};
/** What goes on now, in its live state's colour: the run that goes on, the wait it is in, the question it waits on. */
const NOW_TONE: Record<NonNullable<LiveState>, string> = {
  running: "bg-cyan-600 dark:bg-cyan-400",
  waiting: "bg-amber-600 dark:bg-amber-400",
  asking: "bg-violet-600 dark:bg-violet-400",
};
/** The outline of the event the pointer rests on, in its colour. */
const LIFTED: Record<TimelineEventRef["kind"], string> = {
  run: "outline-slate-500/55 dark:outline-slate-300/55",
  wait: "outline-amber-600/55 dark:outline-amber-300/55",
  ask: "outline-violet-600/55 dark:outline-violet-300/55",
};

/** The left column's width: the Tree's rows, as much as the table leaves them. */
export const TIMELINE_LEFT = "w-[clamp(240px,34%,440px)]";

/** A percent of the axis. */
const at = (time: number, from: number, to: number) => ((time - from) / (to - from)) * 100;

/** An event of a bar, from `start` to `end` as it is drawn (epoch milliseconds); `open`: it goes on (no run's start
 * or end recorded its end). */
type LaneEvent = { start: number; end: number; open: boolean };

/**
 * What a session's bar draws, and what can be pointed at on it: its runs (`SessionRuns.runs`, in their order; `busy`
 * how long a merged segment's runs ran), its waits (`SessionRuns.waits`, `index` among them; -1: the wait it is in now
 * that no run's end recorded, as one parked for a provider), and the question it waits on now (`asking`).
 */
export type TimelineLane = { runs: Array<LaneEvent & { busy: number }>; waits: Array<LaneEvent & { index: number }>; asking: LaneEvent | null };

/**
 * A session's bar (`runs`, its `live` state, the bar's `end`, at `now`): a run that goes on to now; a wait that goes on
 * to now while the session waits, else to the bar's end (its last activity); and from its last run to now, what it does
 * there where no run or wait says so: the question it asks, the wait it is in.
 */
export function timelineLane(runs: SessionRuns | undefined, live: LiveState, end: number, now: number): TimelineLane {
  const lane: TimelineLane = { runs: [], waits: [], asking: null };
  for (const [start, stop, busy] of runs?.runs ?? []) lane.runs.push({ start, end: stop ?? now, busy, open: stop === null });
  (runs?.waits ?? []).forEach(([start, stop], index) => {
    const until = stop ?? (live === "waiting" ? now : end);
    if (until > start) lane.waits.push({ start, end: until, open: stop === null, index });
  });
  const last = runs?.lastAt ?? lane.runs.at(-1)?.end ?? null;
  if (last !== null && last < now && !lane.runs.some((run) => run.open)) {
    if (live === "asking") lane.asking = { start: last, end: now, open: true };
    else if (live === "waiting" && !lane.waits.some((wait) => wait.open)) lane.waits.push({ start: last, end: now, open: true, index: -1 });
  }
  return lane;
}

/** An event of a bar: a run (an index of `TimelineLane.runs`), a wait (of its waits) or the question it waits on. */
export type TimelineEventRef = { kind: "run" | "wait" | "ask"; index: number };
/** The event a bar lifts: its kind and its start, which stay while the bar's runs are read again. */
export type TimelineLifted = { kind: TimelineEventRef["kind"]; start: number };

/**
 * The event the pointer rests on, as its card shows it: a run's segment (of `SessionRuns.runs`; its end null while it
 * runs), a wait from `start` to `end` (null while it waits on; `recorded`: a run's end recorded it, so its card reads
 * it), or the question it waits on since `start`.
 */
export type TimelineEvent =
  | { kind: "run"; segment: SessionRuns["runs"][number] }
  | { kind: "wait"; start: number; end: number | null; recorded: boolean }
  | { kind: "ask"; start: number };

/** An event's identity in its bar, as it stays while the bar moves on with now. */
export const timelineEventId = (event: TimelineEvent) => `${event.kind}:${event.kind === "run" ? event.segment[0] : event.start}`;

/** Where an event's chat shows it (table-data.ts): a run's stretch, a wait a run's end recorded; none for the rest. */
export function timelineLinkSource(event: TimelineEvent): TimelineLinkSource | null {
  if (event.kind === "run") return { kind: "run", from: event.segment[0], to: event.segment[1] };
  if (event.kind === "wait" && event.recorded) return { kind: "wait", from: event.start };
  return null;
}

/** The event the pointer rests on: its row (`key`, `element`), the event, the viewport x where the pointer came to it
 * and its row's top and bottom, where its card shows (TimelineEvents.tsx). */
export type TimelinePoint = { key: string; element: HTMLElement; event: TimelineEvent; x: number; top: number; bottom: number };

/** How far from an event's drawn extent, in px, the pointer still points at it: an event can be 3 px wide. */
const POINT_SLACK = 4;

/**
 * The event of `lane` drawn nearest `x`, px into a bar `width` px wide on the axis `from` to `to`, within POINT_SLACK
 * of its drawn extent (`TimelineBar`'s: at least 3 px), a run before a wait as near (runs are drawn over waits); its
 * left and right in px. Null where none is.
 */
export function eventAt(lane: TimelineLane, x: number, width: number, from: number, to: number) {
  let best: (TimelineEventRef & { left: number; right: number; distance: number }) | null = null;
  const consider = (kind: TimelineEventRef["kind"], index: number, event: LaneEvent) => {
    if (event.end < from || event.start > to) return;
    const left = (Math.max(0, at(event.start, from, to)) / 100) * width;
    const right = Math.max(left + 3, (Math.min(100, at(event.end, from, to)) / 100) * width);
    const distance = x < left ? left - x : x > right ? x - right : 0;
    if (distance <= POINT_SLACK && (!best || distance < best.distance)) best = { kind, index, left, right, distance };
  };
  lane.runs.forEach((run, index) => consider("run", index, run));
  lane.waits.forEach((wait, index) => consider("wait", index, wait));
  if (lane.asking) consider("ask", 0, lane.asking);
  return best as (TimelineEventRef & { left: number; right: number; distance: number }) | null;
}

/** The event `ref` of `lane` (from `runs`), as its card shows it, while the session's live state is `live`. */
function laneEvent(lane: TimelineLane, runs: SessionRuns | undefined, ref: TimelineEventRef, live: LiveState): TimelineEvent | null {
  if (ref.kind === "run") {
    const segment = runs?.runs[ref.index];
    return segment ? { kind: "run", segment } : null;
  }
  if (ref.kind === "wait") {
    const wait = lane.waits[ref.index];
    return wait ? { kind: "wait", start: wait.start, end: wait.open && live === "waiting" ? null : wait.end, recorded: wait.index >= 0 } : null;
  }
  return lane.asking ? { kind: "ask", start: lane.asking.start } : null;
}

type TimelineRowProps = {
  row: TableRow;
  /** The row it is under: its menu names it as the session that started this one. */
  parentRow: TableRow | null;
  depth: number;
  last: string;
  expandable: boolean;
  open: boolean;
  position: number;
  setSize: number;
  /** The search's words, marked in a matching row's name. */
  words: readonly string[];
  selected: boolean;
  selectMode: boolean;
  tabStop: boolean;
  from: number;
  to: number;
  now: number;
  runs: SessionRuns | undefined;
  onFocusRow: (key: string) => void;
  onToggle: (key: string, range: boolean) => void;
  onToggleGroup: (key: string, open: boolean, deep: boolean) => void;
  /** The pointer came to rest on an event of the row's bar, or left the events. */
  onPoint: (point: TimelinePoint) => void;
  onPointEnd: () => void;
};

/**
 * A session's bar on the axis (`from` to `to`, at `now`): its life from `created` to `end` as a thin track, its events
 * on it (`timelineLane`): its runs as solid segments (as solid as they were busy), its waits amber, and what goes on
 * now in its live state's colour (`live`), with a pulsing dot at now while it runs; its family's span (`family`,
 * percents of the axis) as a faint band behind it. A bar that started before the axis fades in at its edge with its
 * age, one that ended before it says when. `span` puts how long it lasted after a bar that ends early on the axis.
 * `pointed`: the event the pointer rests on, lifted and outlined. It fills its lane (centred in it): the timeline's
 * rows, and those of a chat's Details (DetailsTimeline.tsx).
 */
export function TimelineBar({
  created,
  end,
  live,
  runs,
  from,
  to,
  now,
  family = null,
  span = true,
  pointed = null,
}: {
  created: number;
  end: number;
  live: LiveState;
  runs: SessionRuns | undefined;
  from: number;
  to: number;
  now: number;
  family?: { left: number; right: number } | null;
  span?: boolean;
  pointed?: TimelineLifted | null;
}) {
  if (end < from)
    return (
      <span className={cn("absolute top-1/2 left-1 inline-flex h-3.5 -translate-y-1/2 items-center gap-px rounded border border-dashed border-border px-1 text-[9.5px] whitespace-nowrap tabular-nums", QUIET_TEXT)}>
        <ChevronLeft className="size-2.5" aria-hidden="true" />
        ended {spanWords(now - end)} ago
      </span>
    );
  if (created > to) return null;
  const lane = timelineLane(runs, live, end, now);
  const clipped = created < from;
  const left = Math.max(0, at(created, from, to));
  const right = Math.min(100, at(end, from, to));
  const isPointed = (kind: TimelineEventRef["kind"], event: LaneEvent) => pointed?.kind === kind && pointed.start === event.start;
  /** An event's place on the axis, or null where it is off it. */
  const place = (event: LaneEvent) => {
    if (event.end < from || event.start > to) return null;
    const a = Math.max(0, at(event.start, from, to));
    return { left: `${a}%`, width: `${Math.max(0, Math.min(100, at(event.end, from, to)) - a)}%` };
  };
  /** A wait, or the question: thinner than a run, thicker than the track. */
  const stretch = (key: string, event: LaneEvent, tone: string, lifted: boolean, kind: TimelineEventRef["kind"]) => {
    const style = place(event);
    return style ? (
      <span key={key} aria-hidden="true" className={cn("absolute top-1/2 min-w-[3px] -translate-y-1/2 rounded-full", tone, lifted ? cn("z-[1] h-2.5 outline-2 outline-offset-1", LIFTED[kind]) : "h-1.5")} style={style} />
    ) : null;
  };
  return (
    <>
      {family && family.right > family.left ? (
        <span aria-hidden="true" className="absolute top-1/2 h-[14px] -translate-y-1/2 rounded-[4px] bg-slate-500/[0.09] dark:bg-slate-300/[0.1]" style={{ left: `${family.left}%`, width: `${family.right - family.left}%` }} />
      ) : null}
      <span
        aria-hidden="true"
        className={cn("absolute top-1/2 h-1 min-w-[3px] -translate-y-1/2 rounded-full", LANE_TONE.track)}
        style={{
          left: `${left}%`,
          width: `${Math.max(0, right - left)}%`,
          ...(clipped ? { maskImage: "linear-gradient(90deg, transparent 0, #000 46px)", WebkitMaskImage: "linear-gradient(90deg, transparent 0, #000 46px)" } : {}),
        }}
      />
      {lane.waits.map((wait) => stretch(`wait:${wait.start}`, wait, wait.open && live === "waiting" ? NOW_TONE.waiting : LANE_TONE.wait, isPointed("wait", wait), "wait"))}
      {lane.asking ? stretch("ask", lane.asking, NOW_TONE.asking, isPointed("ask", lane.asking), "ask") : null}
      {lane.runs.map((run, index) => {
        const style = place(run);
        if (!style) return null;
        // A segment that merged runs is as solid as it was busy (a run alone is busy all along); the one pointed at, solid.
        const full = run.end > run.start ? Math.min(1, run.busy / (run.end - run.start)) : 1;
        const lifted = isPointed("run", run);
        return (
          <span
            key={index}
            aria-hidden="true"
            className={cn(
              "absolute top-1/2 min-w-[3px] -translate-y-1/2 rounded-[3px]",
              run.open && live ? NOW_TONE[live] : LANE_TONE.run,
              lifted ? cn("z-[1] h-3.5 outline-2 outline-offset-1", LIFTED.run) : "h-2.5",
            )}
            style={{ ...style, opacity: lifted ? 1 : Math.max(0.35, full) }}
          />
        );
      })}
      {live === "running" ? (
        <span aria-hidden="true" className="absolute top-1/2 size-2.5 -translate-x-1/2 -translate-y-1/2 rounded-full bg-cyan-600 shadow-[0_0_0_4px] shadow-cyan-600/20 motion-safe:animate-pulse dark:bg-cyan-400" style={{ left: `${at(now, from, to)}%` }} />
      ) : null}
      {clipped ? (
        <span className={cn("absolute top-1/2 left-1 z-[1] inline-flex h-3.5 -translate-y-1/2 items-center gap-px rounded border border-border bg-background px-1 text-[9.5px] tabular-nums", QUIET_TEXT)} title={`Started ${new Date(created).toLocaleString()}`}>
          <ChevronLeft className="size-2.5" aria-hidden="true" />
          {spanWords(now - created)}
        </span>
      ) : span && right < 92 ? (
        <span className={cn("absolute top-1/2 -translate-y-1/2 pl-1.5 text-[10px] tabular-nums whitespace-nowrap", QUIET_TEXT)} style={{ left: `${right}%` }}>
          {spanWords(end - created)}
        </span>
      ) : null}
    </>
  );
}

/** A row of the timeline: its tree row on the left, its bar on the right, whose event the pointer rests on it lifts and
 * reports (`onPoint`, `onPointEnd`), and opens in the session's chat when it is clicked. */
export const TimelineRow = memo(function TimelineRow({ row, parentRow, depth, last, expandable, open, position, setSize, words, selected, selectMode, tabStop, from, to, now, runs, onFocusRow, onToggle, onToggleGroup, onPoint, onPointEnd }: TimelineRowProps) {
  const attention = useChatAttention();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const { key, session, subagents } = row;
  const { element, link, menu } = useRowElement();
  const facts = useRowFacts(row, attention.isUnseen);
  const { own, name, owner, unseen } = facts;
  const status = useRowStatus(session);
  const live = liveStateOf(status.indicator.kind);
  const context = !row.match;
  const selectable = own && !context;
  const familyLabel = subagents && subagents.total > 0 ? familyWords(subagents, owner ? `${owner}'s answer` : undefined) : null;
  const toggleGroup = (deep: boolean) => onToggleGroup(key, !open, deep);

  const created = session.createdAt ? Date.parse(session.createdAt) : Date.parse(row.spanStart);
  const end = live ? now : Date.parse(row.ownActiveAt);
  const familyEnd = Date.parse(session.activeAt ?? row.ownActiveAt);
  const family = expandable && !open && subagents ? { left: Math.max(0, at(Date.parse(row.spanStart), from, to)), right: Math.min(100, at(familyEnd, from, to)) } : null;
  const summary = runs ? `${runs.count.toLocaleString()} ${runs.count === 1 ? "run" : "runs"}, ${workWords(runs.workMs)} at work` : null;
  const label = [name, owner ? `${owner}'s ${session.parentSessionId ? "sub-agent" : "chat"}` : session.parentSessionId ? "sub-agent" : null, context ? "shown as the way to matches under it" : null, status.words, `created ${new Date(created).toLocaleString()}`, summary, familyLabel]
    .filter(Boolean)
    .join(", ");

  const onKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    if (event.target !== event.currentTarget) return;
    if (expandable && openCloseKeys(event, open, () => toggleGroup(false))) return;
    if (event.key === "Enter") {
      event.preventDefault();
      link.current?.click();
    } else if (event.key === " " && selectable) {
      event.preventDefault();
      onToggle(key, event.shiftKey);
    } else if (event.key === "ContextMenu" || (event.key === "F10" && event.shiftKey)) {
      event.preventDefault();
      menu.onOpenChange(true);
    }
  };

  // The event the pointer rests on (`eventAt` on the bar's box, `lane`): lifted, and reported for its card.
  const lane = useRef<HTMLSpanElement>(null);
  const events = useMemo(() => timelineLane(runs, live, end, now), [runs, live, end, now]);
  const [pointed, setPointed] = useState<TimelineEvent | null>(null);
  const pointedNow = useRef<TimelineEvent | null>(null);
  const pointAt = (event: TimelineEvent | null, point?: TimelinePoint) => {
    if ((pointedNow.current && timelineEventId(pointedNow.current)) === (event && timelineEventId(event))) return;
    pointedNow.current = event;
    setPointed(event);
    if (point) onPoint(point);
    else onPointEnd();
  };
  const onPointerMove = (event: PointerEvent<HTMLDivElement>) => {
    // The mouse over the row itself: React also moves a row's pointer through its portaled menu.
    if (event.pointerType !== "mouse" || !(event.target instanceof Node) || !event.currentTarget.contains(event.target)) return pointAt(null);
    const box = lane.current?.getBoundingClientRect();
    const hit = box ? eventAt(events, event.clientX - box.left, box.width, from, to) : null;
    const found = hit ? laneEvent(events, runs, hit, live) : null;
    if (!box || !hit || !found) return pointAt(null);
    const bounds = event.currentTarget.getBoundingClientRect();
    // The card shows where the pointer came to the event, on the event.
    const x = Math.min(box.left + hit.right, Math.max(box.left + hit.left, event.clientX));
    pointAt(found, { key, element: event.currentTarget, event: found, x, top: bounds.top, bottom: bounds.bottom });
  };
  // Where the event pointed at opens the chat, once its card read it: the row's link then goes there, a click opening a
  // new tab too. A click before that reads it first.
  const source = pointed ? timelineLinkSource(pointed) : null;
  const eventLink = useTimelineLink(key, source);
  const onOpen = (event: MouseEvent<HTMLAnchorElement>) => {
    // The card goes once the link was followed: changing the row now would change the link's address under the click.
    window.setTimeout(() => pointAt(null));
    const clicked = pointedNow.current ? timelineLinkSource(pointedNow.current) : null;
    if (!clicked || eventLink !== undefined) return;
    if (event.defaultPrevented || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    event.preventDefault();
    void fetchTimelineLink(queryClient, key, clicked)
      .catch(() => null)
      .then((target) => openSession(navigate, session, target));
  };

  const bar = (
    <TimelineBar
      created={created}
      end={end}
      live={live}
      runs={runs}
      from={from}
      to={to}
      now={now}
      family={family}
      pointed={pointed ? { kind: pointed.kind, start: pointed.kind === "run" ? pointed.segment[0] : pointed.start } : null}
    />
  );

  return (
    <div
      ref={element}
      role="treeitem"
      aria-label={label}
      aria-level={depth + 1}
      aria-expanded={expandable ? open : undefined}
      aria-posinset={position}
      aria-setsize={setSize}
      aria-selected={selectable ? selected : undefined}
      tabIndex={tabStop ? 0 : -1}
      data-list-row=""
      data-row-key={key}
      data-parent-key={row.parentKey ?? undefined}
      data-selected={selected || undefined}
      data-menu={menu.open ? "open" : undefined}
      className={cn(
        "group/row relative flex h-[30px] min-w-0 select-none text-xs outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring/60",
        "[--row-bg:var(--background)] hover:[--row-bg:var(--muted)] data-[menu=open]:[--row-bg:var(--muted)] data-[selected=true]:[--row-bg:color-mix(in_oklab,var(--color-cyan-600)_6%,var(--background))]",
        "hover:bg-muted/60 data-[menu=open]:bg-muted/60 data-[selected=true]:bg-cyan-600/[0.06]",
      )}
      onFocus={() => onFocusRow(key)}
      onKeyDown={onKeyDown}
      onPointerMove={onPointerMove}
      onPointerLeave={() => pointAt(null)}
    >
      <RowLink session={session} linkRef={link} link={eventLink} onOpen={onOpen} />
      <div className={cn(TIMELINE_LEFT, "relative flex shrink-0 items-center gap-2 border-r border-border bg-(--row-bg) pr-1 pl-2.5", TO_ROW_LINK)}>
        {/* The checkbox's column takes its clicks, as the Tree's does. */}
        <span className={cn("pointer-events-auto relative z-[1] flex w-4 shrink-0 justify-center", !selectMode && !selected && "invisible group-hover/row:visible group-focus-visible/row:visible")}>
          {selectable ? (
            <Checkbox
              tabIndex={-1}
              checked={selected}
              aria-label={`Select ${name}`}
              onMouseDown={(event) => event.shiftKey && event.preventDefault()}
              onClick={(event) => {
                event.preventDefault();
                event.stopPropagation();
                onToggle(key, event.shiftKey);
              }}
              className="size-3.5 rounded-[3px] border-muted-foreground/50 shadow-none [&_svg]:size-3"
            />
          ) : null}
        </span>
        <span className="relative flex min-w-0 flex-1 items-center self-stretch" style={{ paddingLeft: depth * TREE_STEP }}>
          <TreeLines depth={depth} last={last} stem={open && row.children > 0} step={TREE_STEP} elbow="15px" />
          <Chevron expandable={expandable} open={open} onToggle={toggleGroup} label={`the sub-agents of ${name}`} size={TREE_STEP} masked />
          <RowStatusIcon row={row} unseen={unseen} className="relative z-[1] mr-1.5" />
          <span className={cn("min-w-0 shrink truncate pr-1 text-[12px] leading-[17px]", context ? QUIET_TEXT : depth === 0 && own ? cn("text-[12.5px] font-medium", TONE.t1) : TONE.t2)} title={name}>
            <Highlighted text={name} words={context ? NO_WORDS : words} />
          </span>
          {subagents && subagents.total > 0 && familyLabel ? <SubagentsCount family={subagents} label={familyLabel} expanded={open} onToggle={expandable ? toggleGroup : null} quiet={context || !own} /> : null}
        </span>
        <span className="relative flex w-5 shrink-0 items-center self-stretch">
          <RowMenu menu={menu} row={row} name={name} parentName={row.parent ? sessionDisplayName({ ...row.parent }) : parentRow ? sessionDisplayName(parentRow.session) : null} branch={facts.branch} facts={facts.facts} />
        </span>
      </div>
      {/* The bar takes no pointer: the row's link under it opens the session (at the event pointed at), and the row finds
          the event pointed at. */}
      <div className="pointer-events-none relative min-w-0 flex-1">
        <span ref={lane} className="absolute inset-0 mx-4">
          {bar}
        </span>
      </div>
    </div>
  );
});

/** The timeline's axis over its rows, at its scale (`useTimelineScale`, which measures this axis through `ref`): the
 * days in bold, the hours between them, now; each label where it has room, a day's before now's. Every tick keeps its
 * line (`TimelineGrid`). The compact axis (Details') names the days alone. */
export function TimelineAxis({ scale, className = "mx-4" }: { scale: TimelineScale; className?: string }) {
  const { from, to, now, compact } = scale;
  return (
    <div ref={scale.ref} className={cn("relative h-full", className)}>
      {scale.labels.map((tick) => (
        <span
          key={tick.at}
          className={cn("absolute whitespace-nowrap tabular-nums", (compact ? LABEL_TYPE.compactDay : tick.day ? LABEL_TYPE.day : LABEL_TYPE.hour).className)}
          style={{ left: `${at(tick.at, from, to)}%` }}
        >
          {tick.label}
        </span>
      ))}
      <span
        className={cn("absolute z-[2] -translate-x-1/2 font-semibold tracking-[0.02em] text-cyan-700 dark:text-cyan-300", (compact ? LABEL_TYPE.compactNow : LABEL_TYPE.now).className)}
        style={{ left: `${at(now, from, to)}%` }}
      >
        now
      </span>
    </div>
  );
}

/** The axis's lines behind the rows, at its scale: a line a tick, the days' darker, now dashed. The compact grid
 * (Details') has the days' lines alone. */
export function TimelineGrid({ scale, className = "mx-4" }: { scale: TimelineScale; className?: string }) {
  const { from, to, now, ticks } = scale;
  return (
    <div aria-hidden="true" className={cn("pointer-events-none absolute inset-y-0 right-0 left-0", className)}>
      {ticks.map((tick) => (
        <span key={tick.at} className={cn("absolute inset-y-0 border-l", tick.day ? "border-slate-200 dark:border-slate-700" : "border-slate-100 dark:border-slate-800")} style={{ left: `${at(tick.at, from, to)}%` }} />
      ))}
      <span className="absolute inset-y-0 border-l-[1.5px] border-dashed border-cyan-600/70 dark:border-cyan-400/70" style={{ left: `${at(now, from, to)}%` }} />
    </div>
  );
}

/** A group's "Show n more" and a row on its way, in the timeline's left column. */
export function TimelineQuietLine({ line, onMore }: { line: Extract<TableLine, { type: "more" | "skeleton" }>; onMore: (key: string) => void }) {
  return (
    <div className="flex h-[30px]">
      <div className={cn(TIMELINE_LEFT, "shrink-0 border-r border-border")}>
        {line.type === "more" ? <TreeMoreLine line={line} step={TREE_STEP} onMore={onMore} /> : <TreeSkeletonLine line={line} step={TREE_STEP} />}
      </div>
      <div className="flex-1" />
    </div>
  );
}
