/**
 * What a Shell says while there is no shell to type in (shell-status.ts), in one of two places. While the terminal is
 * empty, in its middle, on its surface. Once it shows something, that stays readable, and the same words stand in a bar
 * under it.
 */
import { useEffect, useState, type ReactNode } from "react";
import { Link } from "@richie-router/react";
import { Loader2, Monitor, MonitorOff, ServerOff, SquareTerminal, TriangleAlert, type LucideIcon } from "lucide-react";
import { Button } from "@/components/ui/button";
import { useAccount } from "@/app/account-scope";
import { APP_ROUTE_PATHS } from "@/app/route-paths";
import { AppLink } from "@/app/teams/team-ui";
import { cn } from "@/lib/utils";
import { teamWorkersPath } from "../../../shared/teams";
import type { ShellAction, ShellStatus } from "./shell-status";

/** The terminal's background: the notice, and what loads before it, stand on the same surface. */
export const TERMINAL_BACKGROUND = "#0a0a0a";
/** The terminal is dark in either theme, and so is what stands on it. */
const SURFACE = "dark bg-[#0a0a0a] text-foreground";

const ICONS: Record<ShellStatus["tone"], LucideIcon> = { working: Loader2, choose: Monitor, away: MonitorOff, ended: SquareTerminal, problem: TriangleAlert };
const iconOf = (tone: ShellStatus["tone"], remote: boolean): LucideIcon => (remote && tone === "away" ? ServerOff : ICONS[tone]);

const ACTION_LABELS: Record<ShellAction, string> = {
  open: "Open new shell",
  retry: "Try again",
  reconnect: "Show reconnect command",
  settings: "Open worker settings",
};

function ActionButton({ action, onAction, className }: { action: ShellAction; onAction?: (action: ShellAction) => void; className?: string }) {
  const { team } = useAccount();
  // A page of its own: how a worker is connected, and updated. A team's own workers have theirs in the team.
  if (action === "settings")
    return (
      <Button asChild variant="outline" size="sm" className={className}>
        {team ? <AppLink href={teamWorkersPath(team.slug)}>Open {team.name}'s workers</AppLink> : <Link to={APP_ROUTE_PATHS.settingsWorkers}>{ACTION_LABELS[action]}</Link>}
      </Button>
    );
  return (
    <Button type="button" variant="outline" size="sm" className={className} onClick={() => onAction?.(action)}>
      {ACTION_LABELS[action]}
    </Button>
  );
}

/** Why there is no shell is read out too; how long ago a worker was last seen, which changes all the time, isn't. */
const spokenDetail = (tone: ShellStatus["tone"]) => (tone === "ended" || tone === "problem" ? "status" : undefined);

/** The notice's lines. What stands under the title keeps its room whether or not there is something, so that from one
 * state to the next the icon and the title stay where they are. */
function NoticeLines({ tone, remote = false, title, detail, action, className }: { tone: ShellStatus["tone"]; remote?: boolean; title: ReactNode; detail?: ReactNode; action?: ReactNode; className?: string }) {
  const Icon = iconOf(tone, remote);
  const working = tone === "working";
  return (
    <div className={cn("m-auto flex max-w-sm animate-in flex-col items-center text-center duration-300 fade-in-0 fill-mode-both", className)}>
      <span className="flex size-7 items-center justify-center text-muted-foreground">
        <Icon aria-hidden className={working ? "size-5 animate-spin" : "size-7 opacity-70"} strokeWidth={working ? 2 : 1.5} />
      </span>
      <p role="status" className="mt-3.5 min-h-5 text-sm font-medium [overflow-wrap:anywhere]">
        {title}
      </p>
      <div className="min-h-18">
        {detail ? (
          <p role={spokenDetail(tone)} className="mt-1 text-[13px] leading-5 text-muted-foreground [overflow-wrap:anywhere]">
            {detail}
          </p>
        ) : null}
        {action ? <div className="mt-4">{action}</div> : null}
      </div>
    </div>
  );
}

/** How long a notice takes to give way to the shell (its `duration-200`). */
const LEAVE_MS = 200;

/** The notice in the middle of an empty terminal: nothing without a `status`, once the last one faded out. `children`:
 * what follows its detail. */
export function ShellNotice({
  status,
  remote = false,
  onAction,
  children,
}: {
  status: ShellStatus | null;
  remote?: boolean;
  onAction?: (action: ShellAction) => void;
  children?: ReactNode;
}) {
  const [last, setLast] = useState(status);
  if (status && (status.tone !== last?.tone || status.title !== last.title || status.detail !== last.detail || status.action !== last.action)) setLast(status);
  const over = status === null;
  useEffect(() => {
    if (!over) return;
    const timer = setTimeout(() => setLast(null), LEAVE_MS);
    return () => clearTimeout(timer);
  }, [over]);
  const shown = status ?? last;
  if (!shown) return null;
  return (
    <div
      data-shell-notice=""
      aria-hidden={over || undefined}
      className={cn(
        SURFACE,
        "absolute inset-0 z-10 flex overflow-y-auto p-6 transition-opacity duration-200",
        // What hadn't shown yet doesn't come up on the way out.
        over && "pointer-events-none opacity-0 *:paused",
      )}
    >
      <NoticeLines
        // Another state fades in. A running shell is found again in half a second, which shows no spinner.
        key={shown.tone}
        tone={shown.tone}
        remote={remote}
        title={shown.title}
        detail={
          shown.detail || children ? (
            <>
              {shown.detail}
              {children}
            </>
          ) : null
        }
        action={shown.action ? <ActionButton action={shown.action} onAction={onAction} /> : null}
        className={shown.tone === "working" ? "delay-500" : undefined}
      />
    </div>
  );
}

/** The terminal's surface while what decides on its shell loads: a spinner where the notice has its own, once that takes
 * long. */
export function ShellLoading() {
  return (
    <div className={cn(SURFACE, "flex min-h-0 flex-1 p-6")}>
      <NoticeLines tone="working" title={<span className="sr-only">Loading</span>} className="delay-500" />
    </div>
  );
}

/** The notice under a terminal that shows something. */
export function ShellBar({ status, remote = false, onAction }: { status: ShellStatus; remote?: boolean; onAction: (action: ShellAction) => void }) {
  const Icon = iconOf(status.tone, remote);
  return (
    // Where both don't fit side by side, the button goes under the words.
    <div data-shell-notice="" className="flex min-h-11 shrink-0 flex-wrap items-center gap-x-4 gap-y-1.5 border-t border-border bg-background px-3.5 py-2 text-[13px] leading-5">
      <div className="flex min-w-0 flex-auto items-start gap-2.5">
        <Icon aria-hidden className={cn("mt-0.5 size-4 shrink-0 text-muted-foreground", status.tone === "working" && "animate-spin")} />
        <p className="flex min-w-0 flex-wrap gap-x-2 [overflow-wrap:anywhere]">
          <span role="status" className="min-w-0">
            {status.title}
          </span>
          {status.detail ? (
            <span role={spokenDetail(status.tone)} className="min-w-0 text-muted-foreground">
              {status.detail}
            </span>
          ) : null}
        </p>
      </div>
      {status.action ? <ActionButton action={status.action} onAction={onAction} className="h-7 px-2.5 text-xs" /> : null}
    </div>
  );
}
