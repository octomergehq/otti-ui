/**
 * Details' timeline: in the details of a session with sub-agents (SessionDetails.tsx), below its facts, the session and
 * its 5 latest sub-agents (subagent-tree.ts's order: the latest activity in their subtree first) as the session table's
 * Timeline draws them (`TimelineBar`: runs solid, waits amber, colour strongest on what goes on now, a dashed now), over
 * the last 24 h, 2 d or 7 d, or Fit (the default: from the earliest of them to now, as the Timeline's Fit), remembered on
 * the device.
 *
 * Its runs are read when the details open (they mount while they show): the Timeline's endpoint for the sessions it
 * draws (`useDetailsRuns`), a teammate's through the team that reads them, keyed under the list's family, so the change
 * feed refreshes them while the details show and nothing polls. A session the answer doesn't hold (none of its runs can
 * be read, or it never ran) has no bar: a bar without runs would read as a session that only waited.
 */
import { useEffect, useMemo, useState } from "react";
import { Bot, MessageSquare } from "lucide-react";
import { cn } from "@/lib/utils";
import { SessionStatusIcon } from "@/app/components/SessionExecutionIndicator";
import type { SessionFamilies } from "@/app/components/session-family";
import { useDetailsRuns } from "@/app/sessions/table-data";
import { TIMELINE_RANGES } from "@/app/sessions/table-controls";
import { liveStateOf, useRowStatus } from "@/app/sessions/table-row-parts";
import { TimelineAxis, TimelineBar, TimelineGrid, timelineWindow, useTimelineScale, type SessionRuns } from "@/app/sessions/TimelineView";
import type { SessionTimelineRange } from "../../../shared/session-table";
import { sessionActiveAt, sessionDisplayName, type ListSession } from "./list-data";
import { MenuSegments, MenuSeparator } from "./menu";
import { familyFacts, SUBAGENTS_FIRST } from "./subagent-tree";
import { TONE } from "./tones";

const RANGE_WORDS: Record<Exclude<SessionTimelineRange, "fit">, string> = { "24h": "24 hours", "2d": "2 days", "7d": "7 days" };
/** The key devices remember it under since the timeline was on a row's card. */
const STORAGE_KEY = "r5d:card-timeline";

/** The range remembered on the device, Fit at first. */
function readRange(): SessionTimelineRange {
  try {
    const stored = JSON.parse(localStorage.getItem(STORAGE_KEY) ?? "null") as { range?: unknown } | null;
    return TIMELINE_RANGES.find((range) => range.id === stored?.range)?.id ?? "fit";
  } catch {
    return "fit";
  }
}

/** Fit's span in the words of the other ranges': 45 minutes, 30 hours (to 2 days), 6 days. */
function fitWords(ms: number): string {
  const minutes = Math.round(ms / 60_000);
  const [count, unit] = minutes < 60 ? [Math.max(1, minutes), "minute"] : minutes < 47.5 * 60 ? [Math.round(minutes / 60), "hour"] : [Math.round(minutes / (24 * 60)), "day"];
  return `${count} ${unit}${count === 1 ? "" : "s"}`;
}

/** Now, to the half minute: the axis and the bars of live sessions move on while the details show. */
function useNow(): number {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), 30_000);
    return () => window.clearInterval(timer);
  }, []);
  return now;
}

/** The names' column, the gap after it, and the lanes' inset (the bars' room for a dot at now). */
const NAMES = "w-[112px]";
const LANE_START = "left-[118px]";
const LANE_INSET = "mx-2";

const createdOf = (session: ListSession) => Date.parse(session.createdAt ?? "") || Date.parse(session.updatedAt);

/** `team`: the team a teammate's sessions are read through (the one that reads them). */
export function DetailsTimeline({ session, families, team }: { session: ListSession; families: SessionFamilies<ListSession>; team?: string }) {
  const [range, setRange] = useState<SessionTimelineRange>(readRange);
  const choose = (next: SessionTimelineRange) => {
    setRange(next);
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify({ range: next }));
    } catch {
      /* Storage may be unavailable. */
    }
  };
  const facts = useMemo(() => familyFacts(families, session), [families, session]);
  const shown = useMemo(() => (facts.children.get(session.id) ?? []).slice(0, SUBAGENTS_FIRST), [facts, session.id]);
  const drawn = useMemo(() => [session, ...shown], [session, shown]);
  const earliest = useMemo(() => Math.min(...drawn.map(createdOf)), [drawn]);
  const query = useDetailsRuns(drawn.map((entry) => `${entry.kind}:${entry.id}`), range, earliest, team);
  const runs = useMemo(() => new Map<string, SessionRuns & { lastAt?: number | null }>((query.data?.sessions ?? []).map((entry) => [entry.id, entry])), [query.data]);
  // Until an answer is there, no bars: they'd draw every session as if it only waited. (Another range's answer, kept
  // while this one loads, holds the same runs.)
  const known = query.data !== undefined;
  const now = useNow();
  const { from, to } = timelineWindow(range, now, earliest);
  const scale = useTimelineScale(from, to, now, true);
  const span = range === "fit" ? `Last ${fitWords(now - Math.min(earliest, now - 3_600_000))}` : `Last ${RANGE_WORDS[range]}`;
  return (
    <div aria-busy={query.isPending || undefined}>
      <MenuSeparator />
      <div className="flex items-center justify-between gap-2 px-2 pt-1 pb-1.5">
        <span className="text-[11px] font-medium text-muted-foreground touch:text-xs">{span}</span>
        <MenuSegments label="Time range" value={range} onChange={choose} options={TIMELINE_RANGES} />
      </div>
      <div className="relative mx-2 mb-1" role="group" aria-label={`${sessionDisplayName(session)} and its latest sub-agents, ${span.toLowerCase()}`}>
        <div className="flex h-3.5">
          <span className={cn(NAMES, "shrink-0")} />
          <span className="relative ml-1.5 min-w-0 flex-1">
            <TimelineAxis scale={scale} className={LANE_INSET} />
          </span>
        </div>
        <div className="relative">
          <div className={cn("pointer-events-none absolute inset-y-0 right-0", LANE_START)}>
            <TimelineGrid scale={scale} className={LANE_INSET} />
          </div>
          {drawn.map((entry, index) => (
            <TimelineLine key={entry.id} session={entry} depth={index ? 1 : 0} known={known} runs={runs.get(entry.id)} from={from} to={to} now={now} />
          ))}
        </div>
      </div>
    </div>
  );
}

/** A session's line of the timeline: its status icon and name, and its bar where its runs are known. */
function TimelineLine({ session, depth, known, runs, from, to, now }: { session: ListSession; depth: number; known: boolean; runs: (SessionRuns & { lastAt?: number | null }) | undefined; from: number; to: number; now: number }) {
  const status = useRowStatus(session);
  const live = liveStateOf(status.indicator.kind);
  const name = sessionDisplayName(session);
  const created = createdOf(session);
  // Its own last activity: when its latest run started or ended, else what the list says of it.
  const end = live ? now : Math.max(created, runs?.lastAt ?? (Date.parse(sessionActiveAt(session)) || created));
  return (
    <div className="flex h-5 items-center gap-1.5">
      <span className={cn(NAMES, "flex shrink-0 items-center gap-1")} style={{ paddingLeft: depth * 10 }}>
        <SessionStatusIcon
          indicator={status.indicator}
          palette="list"
          grey={session.kind !== "own"}
          fallback={session.parentSessionId ? <Bot className={cn("size-3", TONE.dim)} aria-label="Sub-agent" /> : <MessageSquare className={cn("size-3", TONE.dim)} aria-label="Idle" />}
        />
        <span className={cn("min-w-0 truncate text-[11px] leading-4", depth ? TONE.t2 : "font-medium text-foreground")} title={`${name}: ${status.words}`}>
          {name}
        </span>
      </span>
      <span className="relative h-full min-w-0 flex-1">
        {known && runs ? (
          <span className={cn("pointer-events-none absolute inset-0", LANE_INSET)}>
            <TimelineBar created={created} end={end} live={live} runs={runs} from={from} to={to} now={now} span={false} />
          </span>
        ) : null}
      </span>
    </div>
  );
}
