/**
 * An environment entry's lifetime in the web app: the
 * chip a list row shows, and the Lifetime field of Settings → Secrets, a
 * project's Environment variables and the chat's environment request. One
 * rule per entry: no limit; expires on a date (it is only marked: commands
 * still get it); delete on a date; or delete a while after each new value is
 * saved (ttl).
 */
import { useEffect, useId, useRef, useState, type ComponentProps } from "react";
import { CalendarClock, ChevronDown, Timer, Trash2, TriangleAlert } from "lucide-react";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { cn } from "@/lib/utils";
import { serverNow } from "@/platform-lib/server-clock";
import { StatusBadge } from "@/app/settings/settings-ui";
import { lifetimeFields, parseDuration, type EnvLifetimeState } from "@ricsam/r5d-api/env-lifetime";

export type LifetimeChoice = { kind: "none" } | { kind: "expires"; at: string } | { kind: "delete"; at: string } | { kind: "ttl"; seconds: number };
export const NO_LIFETIME: LifetimeChoice = { kind: "none" };
type LifetimeKeys = Partial<Pick<EnvLifetimeState, "expiresAt" | "deleteAfter" | "ttl">>;

/** The choice an entry's lifetime as read is: a ttl's `deleteAfter` is when its current value goes, not a rule of its own. */
export function lifetimeChoiceOf(state: LifetimeKeys | null | undefined): LifetimeChoice {
  if (state?.ttl) {
    const seconds = parseDuration(state.ttl);
    if (seconds) return { kind: "ttl", seconds };
  }
  if (state?.deleteAfter && !Number.isNaN(Date.parse(state.deleteAfter))) return { kind: "delete", at: state.deleteAfter };
  if (state?.expiresAt && !Number.isNaN(Date.parse(state.expiresAt))) return { kind: "expires", at: state.expiresAt };
  return NO_LIFETIME;
}

/** The keys a write sends to set `choice`: all three, null for the others. A date that doesn't parse goes as it is, for the server to refuse. */
export function lifetimeChoiceFields(choice: LifetimeChoice) {
  if (choice.kind === "none") return lifetimeFields(null);
  if (choice.kind === "ttl") return lifetimeFields(choice);
  return lifetimeFields({ kind: choice.kind, at: Number.isNaN(Date.parse(choice.at)) ? choice.at : new Date(choice.at).toISOString() });
}

export function sameLifetimeChoice(left: LifetimeChoice, right: LifetimeChoice): boolean {
  if (left.kind === "none" || right.kind === "none") return left.kind === right.kind;
  if (left.kind === "ttl" || right.kind === "ttl") return left.kind === right.kind && (left as { seconds: number }).seconds === (right as { seconds: number }).seconds;
  return left.kind === right.kind && Date.parse(left.at) === Date.parse(right.at);
}

/** What keeps a choice from being saved now: a date that is missing, or a deletion date that passed. */
export function lifetimeChoiceProblem(choice: LifetimeChoice, now = serverNow()): string | null {
  if (choice.kind !== "expires" && choice.kind !== "delete") return null;
  const at = Date.parse(choice.at);
  if (Number.isNaN(at)) return "Choose a date and time.";
  if (choice.kind === "delete" && at <= now) return "Choose a time in the future to delete it.";
  return null;
}

/** "10 minutes", "1 hour", "7 days"; short: "10 min", "1 h", "7 d". */
export function durationText(seconds: number, short = false): string {
  const [size, unit, shortUnit] =
    seconds % 86_400 === 0 ? [86_400, "day", "d"] : seconds % 3_600 === 0 ? [3_600, "hour", "h"] : seconds % 60 === 0 ? [60, "minute", "min"] : [1, "second", "s"];
  const count = seconds / size;
  return short ? `${count} ${shortUnit}` : `${count} ${unit}${count === 1 ? "" : "s"}`;
}

/** "Dec 1", with the year when it isn't this year's. */
function shortDate(time: number, now: number): string {
  const date = new Date(time);
  return date.toLocaleDateString(undefined, { month: "short", day: "numeric", ...(date.getFullYear() === new Date(now).getFullYear() ? {} : { year: "numeric" }) });
}
const fullDate = (time: number) => new Date(time).toLocaleString(undefined, { dateStyle: "medium", timeStyle: "short" });

/** "9 min" or "5 h" for a time less than a day away; null from a day on. */
function shortlyText(ms: number): string | null {
  if (ms < 60_000) return "<1 min";
  if (ms < 3_600_000) return `${Math.floor(ms / 60_000)} min`;
  if (ms < 86_400_000) return `${Math.floor(ms / 3_600_000)} h`;
  return null;
}

/** "in 9 minutes" or "in 5 hours" for a time less than a day away, else "on <date and time>". */
function whenText(time: number, now: number): string {
  const ms = time - now;
  if (ms < 60_000) return "in less than a minute";
  if (ms < 3_600_000) return `in ${durationText(Math.floor(ms / 60_000) * 60)}`;
  if (ms < 86_400_000) return `in ${durationText(Math.floor(ms / 3_600_000) * 3_600)}`;
  return `on ${fullDate(time)}`;
}

/** The server's time now, renewed every half minute while `active`, so a near time counts down. */
function useNow(active: boolean): number {
  const [now, setNow] = useState(() => serverNow());
  useEffect(() => {
    if (!active) return;
    setNow(serverNow());
    const timer = window.setInterval(() => setNow(serverNow()), 30_000);
    return () => window.clearInterval(timer);
  }, [active]);
  return now;
}

/** Whether an entry's lifetime ended: its `deleteAfter` came, so it is deleted (the server leaves it out from then). */
export const lifetimeEnded = (state: { deleteAfter?: string | null }, now = serverNow()) => Boolean(state.deleteAfter && Date.parse(state.deleteAfter) <= now);

/**
 * Calls `onPassed` when the earliest of `deadlines` still ahead passes, so a page that is open drops an entry whose
 * lifetime ended without a reload; the page then renders the next one.
 */
export function useLifetimeDeadline(deadlines: Array<string | null | undefined>, onPassed: () => void) {
  const now = serverNow();
  const next = deadlines
    .map((deadline) => (deadline ? Date.parse(deadline) : NaN))
    .filter((time) => Number.isFinite(time) && time > now)
    .sort((left, right) => left - right)[0];
  const callback = useRef(onPassed);
  callback.current = onPassed;
  useEffect(() => {
    if (next === undefined) return;
    const timer = window.setTimeout(() => callback.current(), Math.min(next - serverNow() + 500, 2_147_483_647));
    return () => window.clearTimeout(timer);
  }, [next]);
}

/** What a chip says of an entry's lifetime: its tone, icon, text and the exact time for its title; null without one. */
export function lifetimeChipFacts(state: LifetimeKeys, now = serverNow()) {
  const expiresAt = state.expiresAt ? Date.parse(state.expiresAt) : NaN;
  const deleteAfter = state.deleteAfter ? Date.parse(state.deleteAfter) : NaN;
  const ttl = state.ttl ? parseDuration(state.ttl) : null;
  if (!Number.isNaN(deleteAfter)) {
    // Shown only until the page drops the entry.
    if (deleteAfter <= now) return { tone: "warn" as const, icon: Trash2, text: "Deleted", title: `Deleted on ${fullDate(deleteAfter)}: its lifetime ended.` };
    const soon = shortlyText(deleteAfter - now);
    return {
      tone: "muted" as const,
      icon: Timer,
      text: soon ? `${soon} left` : `Until ${shortDate(deleteAfter, now)}`,
      title: ttl ? `Deleted ${durationText(ttl)} after each new value is saved: on ${fullDate(deleteAfter)}.` : `Deleted on ${fullDate(deleteAfter)}.`,
    };
  }
  if (ttl) return { tone: "muted" as const, icon: Timer, text: `TTL ${durationText(ttl, true)}`, title: `Deleted ${durationText(ttl)} after its next value is saved.` };
  if (Number.isNaN(expiresAt)) return null;
  if (expiresAt <= now) return { tone: "warn" as const, icon: TriangleAlert, text: "Expired", title: `Expired on ${fullDate(expiresAt)}. Commands still receive it.` };
  const soon = shortlyText(expiresAt - now);
  return {
    tone: "muted" as const,
    icon: CalendarClock,
    text: soon ? `Expires in ${soon}` : `Expires ${shortDate(expiresAt, now)}`,
    title: `Listed as expired from ${fullDate(expiresAt)}. Commands still receive it.`,
  };
}

/** The one chip a row gains, only for an entry with a lifetime. Expired is the only warning. */
export function LifetimeChip({ state }: { state: LifetimeKeys }) {
  const now = useNow(Boolean(state.deleteAfter || state.expiresAt));
  const facts = lifetimeChipFacts(state, now);
  if (!facts) return null;
  const Icon = facts.icon;
  return (
    <StatusBadge tone={facts.tone} title={facts.title} className="gap-1">
      <Icon aria-hidden className="size-3" />
      {facts.text}
      <span className="sr-only">. {facts.title}</span>
    </StatusBadge>
  );
}

/** The durations the field offers for a ttl; another one (set with otti) is offered too while it is chosen. */
export const TTL_PRESETS = [300, 600, 1_800, 3_600, 86_400, 7 * 86_400, 30 * 86_400];

/** A date-time input's value (local time, to the minute) for an ISO time. */
export function localInputValue(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return "";
  const pad = (value: number) => String(value).padStart(2, "0");
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(date.getHours())}:${pad(date.getMinutes())}`;
}
const isoOfLocalInput = (value: string) => {
  const time = Date.parse(value);
  return Number.isNaN(time) ? "" : new Date(time).toISOString();
};

/** A new date for a choice that needs one, on the hour: a day ahead to delete, thirty days to expire. */
function defaultDate(kind: "expires" | "delete", now = serverNow()): string {
  const date = new Date(now + (kind === "delete" ? 1 : 30) * 86_400_000);
  date.setMinutes(0, 0, 0);
  date.setHours(date.getHours() + 1);
  return date.toISOString();
}

/** The choice a kind picked in the select starts as, keeping a date already chosen. */
export function choiceOfKind(kind: LifetimeChoice["kind"], current: LifetimeChoice, now = serverNow()): LifetimeChoice {
  if (kind === current.kind) return current;
  if (kind === "none") return NO_LIFETIME;
  if (kind === "ttl") return { kind, seconds: 600 };
  const kept = current.kind === "expires" || current.kind === "delete" ? current.at : null;
  return { kind, at: kept && !(kind === "delete" && Date.parse(kept) <= now) ? kept : defaultDate(kind, now) };
}

const FIELD = "h-11 md:h-9";
const SELECT = `block min-w-0 rounded-md border bg-background px-3 text-sm ${FIELD}`;

/**
 * The Lifetime field: one select, and one more control only for a choice that
 * needs a date or a duration, with one line saying what happens. `deadline`:
 * when the current value goes, for a ttl that runs.
 */
export function LifetimeField({
  value,
  onChange,
  disabled = false,
  deadline,
  className,
}: {
  value: LifetimeChoice;
  onChange: (choice: LifetimeChoice) => void;
  disabled?: boolean;
  deadline?: string | null;
  className?: string;
}) {
  const id = useId();
  const now = useNow(value.kind !== "none");
  const problem = lifetimeChoiceProblem(value, now);
  const presets = value.kind === "ttl" && !TTL_PRESETS.includes(value.seconds) ? [...TTL_PRESETS, value.seconds].sort((a, b) => a - b) : TTL_PRESETS;
  const at = value.kind === "expires" || value.kind === "delete" ? Date.parse(value.at) : NaN;
  const deadlineTime = deadline ? Date.parse(deadline) : NaN;
  const hint =
    value.kind === "expires"
      ? `Listed as expired ${at <= now ? "from now on" : `from ${fullDate(at)}`}. Commands still receive it, and agents are told it expired.`
      : value.kind === "delete"
        ? `Deleted ${whenText(at, now)}, with its name and description.`
        : value.kind === "ttl"
          ? `Deleted ${durationText(value.seconds)} after each new value is saved${deadlineTime > now ? `: ${whenText(deadlineTime, now)}` : ""}.`
          : null;
  return (
    <div className={cn("min-w-0 space-y-2", className)}>
      <Label htmlFor={id}>Lifetime</Label>
      <div className="flex min-w-0 flex-wrap gap-2">
        <select
          id={id}
          className={cn(SELECT, value.kind === "none" ? "w-full" : "min-w-44 flex-1")}
          value={value.kind}
          disabled={disabled}
          onChange={(event) => onChange(choiceOfKind(event.target.value as LifetimeChoice["kind"], value))}
        >
          <option value="none">No limit</option>
          <option value="expires">Expires on a date</option>
          <option value="delete">Delete on a date</option>
          <option value="ttl">Delete after it's saved</option>
        </select>
        {value.kind === "expires" || value.kind === "delete" ? (
          <Input
            type="datetime-local"
            aria-label={value.kind === "expires" ? "When it expires" : "When it is deleted"}
            className={cn(FIELD, "w-auto min-w-0 flex-1 basis-48")}
            value={localInputValue(value.at)}
            disabled={disabled}
            onChange={(event) => onChange({ kind: value.kind, at: isoOfLocalInput(event.target.value) })}
          />
        ) : null}
        {value.kind === "ttl" ? (
          <select
            aria-label="How long after it's saved"
            className={cn(SELECT, "w-36")}
            value={value.seconds}
            disabled={disabled}
            onChange={(event) => onChange({ kind: "ttl", seconds: Number(event.target.value) })}
          >
            {presets.map((seconds) => (
              <option key={seconds} value={seconds}>
                {durationText(seconds)}
              </option>
            ))}
          </select>
        ) : null}
      </div>
      {problem ? (
        <p role="alert" className="text-xs text-destructive">
          {problem}
        </p>
      ) : hint ? (
        <p className="text-xs text-muted-foreground">{hint}</p>
      ) : null}
    </div>
  );
}

/** What an answered request's card says of the lifetime a value got: "deleted 10 minutes after it was saved". */
export function replyLifetimeText(lifetime: { ttl: string } | { deleteAfter: string } | { expiresAt: string }): string {
  if ("ttl" in lifetime) {
    const seconds = parseDuration(lifetime.ttl);
    return seconds ? `deleted ${durationText(seconds)} after it was saved` : `ttl ${lifetime.ttl}`;
  }
  if ("deleteAfter" in lifetime) return `deleted on ${fullDate(Date.parse(lifetime.deleteAfter))}`;
  return `expires on ${fullDate(Date.parse(lifetime.expiresAt))}`;
}

/** The short label of a choice on the chat form's chip: "10 min", "Until 2:04 PM" (today or within a day), "Until Dec 1", "Expires Jan 31". */
export function lifetimeChoiceLabel(choice: LifetimeChoice, now = serverNow()): string | null {
  if (choice.kind === "none") return null;
  if (choice.kind === "ttl") return durationText(choice.seconds, true);
  const at = Date.parse(choice.at);
  if (Number.isNaN(at)) return choice.kind === "expires" ? "Expires…" : "Delete…";
  if (choice.kind === "expires" && at <= now) return "Expired";
  const when = at - now < 86_400_000 ? new Date(at).toLocaleTimeString(undefined, { hour: "numeric", minute: "2-digit" }) : shortDate(at, now);
  return choice.kind === "expires" ? `Expires ${when}` : `Until ${when}`;
}

/** The chat form's chip-button for a variable's lifetime, or a faint timer without one; the caller's menu opens from it. */
export function LifetimeChipButton({ choice, suggested, className, ...props }: { choice: LifetimeChoice; suggested: boolean } & ComponentProps<"button">) {
  const label = lifetimeChoiceLabel(choice);
  if (!label)
    return (
      <button type="button" title="Lifetime: no limit" {...props} className={cn("rounded p-1 text-muted-foreground/70 hover:text-foreground disabled:opacity-50", className)}>
        <Timer aria-hidden className="h-3.5 w-3.5" />
        <span className="sr-only">Lifetime: no limit</span>
      </button>
    );
  const Icon = choice.kind === "expires" ? CalendarClock : Timer;
  return (
    <button
      type="button"
      title={suggested ? "The lifetime the agent suggests: you can change it before you continue" : "Lifetime"}
      {...props}
      className={cn(
        "inline-flex h-6 items-center gap-1 rounded-md border bg-background px-1.5 text-[11px] font-medium text-foreground hover:bg-accent disabled:opacity-50",
        className,
      )}
    >
      <Icon aria-hidden className="size-3" />
      <span>{label}</span>
      <span className="sr-only">{choice.kind === "ttl" ? " after it is saved" : ""}: lifetime</span>
      <ChevronDown aria-hidden className="size-3 text-muted-foreground" />
    </button>
  );
}
