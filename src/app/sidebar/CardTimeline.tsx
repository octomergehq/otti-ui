/**
 * The card's timeline: on the card of a session with sub-agents, below its facts, the session and its 5 latest
 * sub-agents (subagent-tree.ts's order: the latest activity in their subtree first) as the session table's Timeline
 * draws them (`TimelineBar`: runs solid, waits amber, colour strongest on what goes on now, a dashed now), over the
 * last 24 h, 2 d or 7 d, or Fit (the default: from the earliest of them to now, as the Timeline's Fit), remembered on
 * the device; and, where All sessions can show the session (the user's own, or a teammate's on a repository the user
 * has a project for), Open in Timeline: All sessions in the Timeline view with the session's "Session and sub-agents"
 * chip.
 *
 * Its runs are read when the card opens (the card mounts while it shows): the Timeline's endpoint for the sessions it
 * draws (`useCardRuns`), a teammate's through the team that reads them, keyed under the list's family, so the change
 * feed refreshes them while the card shows and nothing polls. A session the answer doesn't hold (none of its runs can be
 * read, or it never ran) has no bar: a bar without runs would read as a session that only waited. A phone has no
 * card, so no timeline.
 */
import { useEffect, useMemo, useState } from "react";
import { ArrowRight, Bot, ChartGantt, MessageSquare } from "lucide-react";
import { cn } from "@/lib/utils";
import { SessionStatusIcon } from "@/app/components/SessionExecutionIndicator";
import type { SessionFamilies } from "@/app/components/session-family";
import { useCardRuns } from "@/app/sessions/table-data";
import { RangeSwitch } from "@/app/sessions/table-controls";
import { sessionFamilyHref } from "@/app/sessions/table-link";
import { liveStateOf, useRowStatus } from "@/app/sessions/table-row-parts";
import { TimelineAxis, TimelineBar, TimelineGrid, timelineWindow, useTimelineScale, type SessionRuns } from "@/app/sessions/TimelineView";
import { AppLink } from "@/app/teams/team-ui";
import { sessionActiveAt, sessionDisplayName, type ListSession } from "./list-data";
import { familyFacts, SUBAGENTS_FIRST } from "./subagent-tree";
import { TONE } from "./tones";

const RANGES = ["24h", "2d", "7d", "fit"] as const;
type CardRange = (typeof RANGES)[number];
const RANGE_WORDS: Record<Exclude<CardRange, "fit">, string> = { "24h": "24 hours", "2d": "2 days", "7d": "7 days" };
const STORAGE_KEY = "r5d:card-timeline";

/** The range remembered on the device, Fit at first. */
function readRange(): CardRange {
  try {
    const stored = JSON.parse(localStorage.getItem(STORAGE_KEY) ?? "null") as { range?: unknown } | null;
    return RANGES.includes(stored?.range as CardRange) ? (stored!.range as CardRange) : "fit";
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

/** Now, to the half minute: the axis and the bars of live sessions move on while the card shows. */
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

/**
 * `team`: the team a teammate's sessions are read through (the one that reads them); `openInTable`: whether All
 * sessions can show the session, which Open in Timeline opens.
 */
export function CardTimeline({ session, families, onOpen, team, openInTable }: { session: ListSession; families: SessionFamilies<ListSession>; onOpen?: () => void; team?: string; openInTable: boolean }) {
  const [range, setRange] = useState<CardRange>(readRange);
  const choose = (next: CardRange) => {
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
  const query = useCardRuns(drawn.map((entry) => `${entry.kind}:${entry.id}`), range, earliest, team);
  const runs = useMemo(() => new Map<string, SessionRuns & { lastAt?: number | null }>((query.data?.sessions ?? []).map((entry) => [entry.id, entry])), [query.data]);
  // Until an answer is there, no bars: they'd draw every session as if it only waited. (Another range's answer, kept
  // while this one loads, holds the same runs.)
  const known = query.data !== undefined;
  const now = useNow();
  const { from, to } = timelineWindow(range, now, earliest);
  const scale = useTimelineScale(from, to, now, true);
  const span = range === "fit" ? `Last ${fitWords(now - Math.min(earliest, now - 3_600_000))}` : `Last ${RANGE_WORDS[range]}`;
  return (
    <div className="flex flex-col gap-1.5" aria-busy={query.isPending || undefined}>
      <div className="h-px bg-border" />
      <div className="flex items-center justify-between gap-2">
        <span className="text-[10px] font-semibold uppercase tracking-[0.07em] text-muted-foreground">{span}</span>
        <RangeSwitch value={range} onChange={choose} ranges={RANGES} compact />
      </div>
      <div className="relative" role="group" aria-label={`${sessionDisplayName(session)} and its latest sub-agents, ${span.toLowerCase()}`}>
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
            <CardRow key={entry.id} session={entry} depth={index ? 1 : 0} known={known} runs={runs.get(entry.id)} from={from} to={to} now={now} />
          ))}
        </div>
      </div>
      {openInTable ? (
        <AppLink href={sessionFamilyHref(session.id, "timeline")} onClick={() => onOpen?.()} className="inline-flex items-center gap-1 self-start whitespace-nowrap font-medium text-foreground hover:underline">
          <ChartGantt className={cn("size-3", TONE.dim)} aria-hidden="true" />
          Open in Timeline
          <ArrowRight className="size-3" aria-hidden="true" />
        </AppLink>
      ) : null}
    </div>
  );
}

/** A session's line of the card's timeline: its status icon and name, and its bar where its runs are known. */
function CardRow({ session, depth, known, runs, from, to, now }: { session: ListSession; depth: number; known: boolean; runs: (SessionRuns & { lastAt?: number | null }) | undefined; from: number; to: number; now: number }) {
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
