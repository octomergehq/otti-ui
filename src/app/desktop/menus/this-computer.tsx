/**
 * This computer in the worker and browser menus, inside Otti Desktop: Start worker (or browser) on this computer
 * while none runs here, what the app does while it installs, starts or stops it, and why a start didn't go through.
 * One worker per computer: a worker that runs here without the app (its state "external") is this computer's
 * worker, so the menu offers no Start then and says what runs. A worker needs a sign-in with Full access, which the
 * app refuses to start one without: the menu then leads to Settings → This computer, which asks for it. Starting
 * selects nothing: once the client connects, the menu lists it, marked "this computer".
 *
 * Outside the desktop app the hook returns nothing and the parts aren't rendered (their callers check `inDesktop`).
 */
import { useEffect, useRef, useState, type ReactNode } from "react";
import { Link } from "@richie-router/react";
import { KeyRound, Loader2, Play } from "lucide-react";
import { queryClient } from "@/api/client";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { APP_ROUTE_PATHS } from "@/app/route-paths";
import type { LocalClientStatus } from "../bridge";
import {
  CLIENT_NAMES,
  clientBusy,
  clientCanStart,
  clientOutside,
  clientRunningLine,
  clientStartProblem,
  clientStateLabel,
  clientUnavailable,
  refreshClients,
  startClient,
  thisComputerLabel,
} from "../clients";
import { useDesktopAccount, useDesktopCapability, useLocalClient } from "../state";

/** The clients the composer's menus offer to start here. */
export type MenuClientKind = "worker" | "browser";

/** What a menu's row of this computer's worker or browser says after its label. */
export const THIS_COMPUTER_NOTE = "· this computer";

/** The queries that list the client once it connects. */
const LIST_QUERIES: Record<MenuClientKind, string[][]> = {
  worker: [["getUserWorkers"]],
  browser: [["getUserBrowsers"], ["getUserBrowser"], ["getChatSessionBrowser"]],
};

const BROWSER_HINT = "It drives Google Chrome on this computer, with its own profile.";

/**
 * This computer's worker or browser as a menu uses it: its status (null in a browser, in an app that runs no clients,
 * or before the app answered), the label of the row to mark "this computer", and whether the menu offers its Start
 * (or shows it starting).
 */
export function useThisComputer(kind: MenuClientKind): { status: LocalClientStatus | null; label: string | null; offersStart: boolean } {
  const capable = useDesktopCapability("local-clients");
  const local = useLocalClient(kind);
  const status = capable ? local : null;
  return { status, label: thisComputerLabel(status), offersStart: clientCanStart(status) || clientBusy(status) };
}

/** What the part shows for a status: Start (with its progress or problem), the way to Full access, what runs here, or
 * nothing. */
type Shown = { kind: "start" } | { kind: "full-access" } | { kind: "busy" } | { kind: "running"; line: string; detail: string | null } | null;

function shown(status: LocalClientStatus | null, listed: boolean, needsFullAccess: boolean): Shown {
  if (!status || clientUnavailable(status)) return null;
  if (clientBusy(status)) return { kind: "busy" };
  if (clientCanStart(status)) return needsFullAccess ? { kind: "full-access" } : { kind: "start" };
  const line = clientRunningLine(status);
  if (!line) return null;
  // One the app started shows as its row once it connects; one started outside the app says why the app uses it.
  if (clientOutside(status)) return { kind: "running", line, detail: status.lastError };
  return listed ? null : { kind: "running", line, detail: null };
}

/** Reads the clients when the menu opens (the app also looks for a worker started outside it), and the menu's list
 * again once the client runs, so its row shows without waiting for the next poll. */
function useMenuRefresh(kind: MenuClientKind, status: LocalClientStatus | null) {
  useEffect(() => refreshClients(), []);
  const previous = useRef(status?.state);
  useEffect(() => {
    const state = status?.state;
    if (state !== previous.current && (state === "running" || state === "external")) {
      for (const queryKey of LIST_QUERIES[kind]) void queryClient.invalidateQueries({ queryKey });
    }
    previous.current = state;
  }, [kind, status?.state]);
}

/** Whether the app would refuse to start it: a worker needs a sign-in with Full access. */
function useNeedsFullAccess(kind: MenuClientKind): boolean {
  const account = useDesktopAccount();
  return kind === "worker" && !!account?.signedIn && !account.canRunWorker;
}

const FULL_ACCESS_NOTE = "Running a worker here needs Full access: allow it in Settings → This computer.";

function useStart(kind: MenuClientKind) {
  const [starting, setStarting] = useState(false);
  const start = async () => {
    setStarting(true);
    try {
      await startClient(kind);
    } finally {
      setStarting(false);
    }
  };
  return { starting, start };
}

/**
 * The menu's part for this computer, between its list and its footer: Start worker (or browser) on this computer, the
 * app's progress while it installs or starts it, why a start didn't go through, or what runs here when the menu
 * doesn't list it. Nothing while the client runs and the menu lists it, or where it can't run. `listed`: whether the
 * menu lists the client's row.
 */
export function ThisComputerMenuSection({ kind, listed }: { kind: MenuClientKind; listed: boolean }) {
  const { status } = useThisComputer(kind);
  const { starting, start } = useStart(kind);
  const needsFullAccess = useNeedsFullAccess(kind);
  useMenuRefresh(kind, status);
  const part = shown(status, listed, needsFullAccess);
  if (!part || !status) return null;
  const name = CLIENT_NAMES[kind].toLowerCase();
  const busy = part.kind === "busy" || starting;
  const problem = part.kind === "start" && !busy ? clientStartProblem(status) : null;
  return (
    <section aria-label="This computer" className="-mx-1 mt-1 border-t px-1 pt-1">
      {part.kind === "running" ? (
        <RunningHere line={part.line} detail={part.detail} />
      ) : part.kind === "full-access" ? (
        <Link
          to={APP_ROUTE_PATHS.settingsThisComputer}
          hash="sign-in"
          className="flex w-full min-w-0 items-start gap-2 rounded-md px-2.5 py-[7px] text-left outline-none transition-colors hover:bg-muted focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring/50"
        >
          <KeyRound aria-hidden className="mt-px size-3.5 shrink-0 text-muted-foreground" />
          <span className="flex min-w-0 flex-col gap-0.5">
            <span className="text-xs font-medium leading-4">Start {name} on this computer</span>
            <span className="text-[11px] leading-[14px] text-muted-foreground">{FULL_ACCESS_NOTE}</span>
          </span>
        </Link>
      ) : (
        <button
          type="button"
          disabled={busy}
          onClick={() => void start()}
          className={cn(
            "flex w-full min-w-0 items-start gap-2 rounded-md px-2.5 py-[7px] text-left outline-none transition-colors focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring/50",
            busy ? "cursor-default" : "hover:bg-muted",
          )}
        >
          {busy ? (
            <Loader2 aria-hidden className="mt-px size-3.5 shrink-0 animate-spin text-muted-foreground" />
          ) : (
            <Play aria-hidden className="mt-px size-3.5 shrink-0 text-muted-foreground" />
          )}
          <span className="flex min-w-0 flex-col gap-0.5">
            <span className="text-xs font-medium leading-4">{part.kind === "busy" ? `${CLIENT_NAMES[kind]} on this computer` : `Start ${name} on this computer`}</span>
            {part.kind === "busy" ? (
              <span role="status" className="text-[11px] leading-[14px] text-muted-foreground">
                {clientStateLabel(status.state)}
              </span>
            ) : kind === "browser" && !problem ? (
              <span className="text-[11px] leading-[14px] text-muted-foreground">{BROWSER_HINT}</span>
            ) : null}
            {problem ? <span className="line-clamp-3 break-words text-[11px] leading-[14px] text-destructive">{problem}</span> : null}
          </span>
        </button>
      )}
    </section>
  );
}

/**
 * This computer's Start where a menu has no machine to list (MachineMenuEmpty's children): a full-width button above
 * the menu's own action, with the app's progress or why a start didn't go through, or what runs here.
 */
export function ThisComputerEmptyStart({ kind }: { kind: MenuClientKind }) {
  const { status } = useThisComputer(kind);
  const { starting, start } = useStart(kind);
  const needsFullAccess = useNeedsFullAccess(kind);
  useMenuRefresh(kind, status);
  const part = shown(status, false, needsFullAccess);
  if (!part || !status) return null;
  if (part.kind === "running")
    return (
      <div className="mt-2 w-full text-left">
        <RunningHere line={part.line} detail={part.detail} />
      </div>
    );
  if (part.kind === "full-access")
    return (
      <div className="mt-2 w-full space-y-1.5">
        <Button asChild size="sm" className="h-[30px] w-full text-[12.5px]">
          <Link to={APP_ROUTE_PATHS.settingsThisComputer} hash="sign-in">
            <KeyRound aria-hidden />
            Start {CLIENT_NAMES[kind].toLowerCase()} on this computer
          </Link>
        </Button>
        <p className="text-[11px] leading-[14px] text-muted-foreground">{FULL_ACCESS_NOTE}</p>
      </div>
    );
  const busy = part.kind === "busy" || starting;
  const problem = part.kind === "start" && !busy ? clientStartProblem(status) : null;
  return (
    <div className="mt-2 w-full space-y-1.5">
      <Button type="button" size="sm" className="h-[30px] w-full text-[12.5px]" disabled={busy} onClick={() => void start()}>
        {busy ? <Loader2 aria-hidden className="animate-spin" /> : <Play aria-hidden />}
        {part.kind === "busy" ? clientStateLabel(status.state) : `Start ${CLIENT_NAMES[kind].toLowerCase()} on this computer`}
      </Button>
      {kind === "browser" && part.kind === "start" && !problem ? <p className="text-[11px] leading-[14px] text-muted-foreground">{BROWSER_HINT}</p> : null}
      {problem ? <p className="break-words text-[11px] leading-[14px] text-destructive">{problem}</p> : null}
    </div>
  );
}

/** What runs here, in words: "Worker studio-mac runs on this computer (started outside the app)", and why. */
function RunningHere({ line, detail }: { line: string; detail: ReactNode }) {
  return (
    <div className="flex min-w-0 items-start gap-2 px-2.5 py-[7px]">
      <span aria-hidden className="mt-1 size-2 shrink-0 rounded-full bg-emerald-500" />
      <span className="flex min-w-0 flex-col gap-0.5">
        <span className="text-xs leading-4">{line}</span>
        {detail ? <span className="line-clamp-3 break-words text-[11px] leading-[14px] text-muted-foreground">{detail}</span> : null}
      </span>
    </div>
  );
}
