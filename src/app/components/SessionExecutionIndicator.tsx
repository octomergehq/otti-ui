import type { ReactNode } from "react";
import { Circle, CircleAlert, CircleArrowUp, CircleCheck, CircleStop, Clock, FilePen, Loader2, MessageCircleQuestion, PauseCircle, RefreshCw, Watch, type LucideIcon } from "lucide-react";
import { cn } from "@/lib/utils";
import {
  groupStatusIndicator,
  sessionExecutionOf,
  sessionStatusIndicator,
  type IndicatorOptions,
  type SessionExecutionWire,
  type SessionIndicatorIcon,
  type SessionIndicatorTone,
  type SessionStatusIndicator,
} from "../../../shared/session-execution";

/** A catalog row as every server version returns it: `execution` from servers
 * with the unified status, the legacy booleans from all of them. The
 * owner's lists add `execution.draft`. */
export type SessionExecutionRow = { execution?: SessionExecutionWire | null; agentRunning?: boolean; agentWaiting?: boolean };

const ICONS: Record<Exclude<SessionIndicatorIcon, "none">, LucideIcon> = {
  spinner: Loader2,
  recovering: RefreshCw,
  pause: PauseCircle,
  wait: Watch,
  question: MessageCircleQuestion,
  // The icon of drafts wherever the app shows them: Save draft, the draft's Edit.
  draft: FilePen,
  // A new chat's first message: it is being sent, or that stopped.
  sending: CircleArrowUp,
  unsent: CircleAlert,
  // What the user has to do in the chat, and when that is snoozed.
  todo: Circle,
  snoozed: Clock,
  stop: CircleStop,
  // A finished task, where a list marks one.
  done: CircleCheck,
};
const TONES: Record<SessionIndicatorTone, string> = {
  active: "text-cyan-500",
  attention: "text-amber-500",
  input: "text-violet-500",
  // As New Chat's queue marks a saved draft.
  draft: "text-emerald-600 dark:text-emerald-400",
  done: "text-green-600 dark:text-green-500",
  muted: "text-muted-foreground",
  none: "",
};
/**
 * The sidebar list's tones (src/app/sidebar/tones.ts): the landing page's roles, at
 * shades that reach 3:1 on the list, a hovered row and the selected row in both themes. A draft is grey there:
 * emerald is done and an open review.
 */
const LIST_TONES: Record<SessionIndicatorTone, string> = {
  active: "text-cyan-600 dark:text-cyan-400",
  attention: "text-amber-700 dark:text-amber-400",
  input: "text-violet-600 dark:text-violet-400",
  draft: "text-muted-foreground",
  done: "text-emerald-600 dark:text-emerald-400",
  muted: "text-muted-foreground/85",
  none: "",
};
/** A teammate's session in the list: every status in grey; colour is for the user's own sessions. */
const GREY = "text-muted-foreground/85";

/**
 * The pulsing dot in the running colour at an icon's corner: an agent works on while it asks something or
 * while its chat holds the user's draft, or, on the sub-agents' mark, one of them works while one asks.
 * It goes in a `relative` box around the icon. `palette` and `grey` are `SessionStatusIcon`'s. A highlighted row whose
 * background would hide its colour recolours it by `data-working-badge` (the composer's mention list).
 */
export function WorkingBadge({ palette = "default", grey = false }: { palette?: "default" | "list"; grey?: boolean }) {
  return (
    <span
      aria-hidden="true"
      data-working-badge=""
      className={cn(
        "pointer-events-none absolute -bottom-px -right-px size-[40%] min-h-1 min-w-1 rounded-full ring-1 ring-background motion-safe:animate-pulse",
        grey ? "bg-muted-foreground" : palette === "list" ? "bg-cyan-600 dark:bg-cyan-400" : "bg-cyan-500",
      )}
    />
  );
}

/** Renders one indicator of shared/session-execution.ts, or `fallback` when
 * there is nothing to show (idle, completed, or an empty group). An agent that
 * asked something and goes on working, or works while its chat has the
 * user's draft, shows the question or draft icon with a pulsing dot in
 * the running colour at its corner. `palette` "list" takes the sidebar list's
 * tones, and `grey` draws it in grey (a teammate's session). */
export function SessionStatusIcon({
  indicator,
  className,
  fallback = null,
  palette = "default",
  grey = false,
}: {
  indicator: SessionStatusIndicator | null;
  className?: string;
  fallback?: ReactNode;
  palette?: "default" | "list";
  grey?: boolean;
}) {
  if (!indicator || indicator.icon === "none") return <>{fallback}</>;
  const Icon = ICONS[indicator.icon];
  const tone = grey ? GREY : (palette === "list" ? LIST_TONES : TONES)[indicator.tone];
  return (
    <span title={indicator.description} data-session-indicator={indicator.kind} className={cn("relative flex flex-shrink-0", tone)}>
      <Icon className={cn(className ?? "h-3 w-3", indicator.animated && (indicator.icon === "sending" ? "motion-safe:animate-pulse" : "animate-spin"))} aria-label={indicator.label} />
      {indicator.badge === "working" ? <WorkingBadge palette={palette} grey={grey} /> : null}
    </span>
  );
}

/** One session row: sidebar chats, recent chats, workspace chats and team
 * lists. `options` words it for a reader who isn't its owner and marks a
 * finished task. */
export function SessionExecutionIcon({ session, className, fallback, options }: { session: SessionExecutionRow; className?: string; fallback?: ReactNode; options?: IndicatorOptions }) {
  return <SessionStatusIcon indicator={sessionStatusIndicator(sessionExecutionOf(session), options)} className={className} fallback={fallback} />;
}

/** A group row (project, branch, workspace section): its most significant session. */
export function SessionGroupExecutionIcon({ sessions, className, fallback }: { sessions: readonly SessionExecutionRow[]; className?: string; fallback?: ReactNode }) {
  return <SessionStatusIcon indicator={groupStatusIndicator(sessions.map(sessionExecutionOf))} className={className} fallback={fallback} />;
}
