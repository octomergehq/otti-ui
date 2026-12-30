/**
 * This computer in the browser menu, inside the desktop app: Start browser on this computer while the app's own
 * doesn't run, what the app does while it installs, starts or stops it, and why a start didn't go through. Starting selects
 * nothing: once the browser connects, the menu lists it, marked "this computer". One that its settings shut down (or
 * removed) says so under its Start. In the worker menus this computer has a row of its own instead
 * (this-computers-worker.tsx); what both menus share is here.
 *
 * Outside the desktop app the hook returns nothing and the parts aren't rendered (their callers check `inDesktop`).
 */
import { useEffect, useRef, useState } from "react";
import { Loader2, Play } from "lucide-react";
import { queryClient } from "@/api/client";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { DocsLink } from "@/app/settings/settings-ui";
import type { LocalClientStatus } from "../bridge";
import {
  clientBusy,
  clientCanStart,
  clientRunningLine,
  clientStartProblem,
  clientStateLabel,
  clientStoppedNote,
  clientUnavailable,
  refreshClients,
  startClient,
  thisComputerLabel,
  thisComputerLabels,
} from "../clients";
import { useDesktopCapability, useLocalClient } from "../state";

/** The clients of this computer that the composer's menus show. */
export type MenuClientKind = "worker" | "remote" | "browser";

/** What a menu's row of a worker or browser on this computer says after its label. */
export const THIS_COMPUTER_NOTE = "· this computer";

/** The queries that list the client once it connects. */
const LIST_QUERIES: Record<MenuClientKind, string[][]> = {
  worker: [["getUserWorkers"]],
  remote: [["getUserWorkers"]],
  browser: [["getUserBrowsers"], ["getUserBrowser"], ["getChatSessionBrowser"]],
};

const BROWSER_HINT = "It drives Google Chrome on this computer, with its own profile.";

/**
 * This computer's worker or browser as a menu uses it: its status (null in a browser, in an app that runs no clients,
 * or before the app answered), the label of the app's own client while it runs, whether a row's label is marked
 * "this computer" (the app's own, and for workers the account's other workers on this computer), and whether the menu
 * offers its Start (or shows it starting).
 */
export function useThisComputer(kind: MenuClientKind): {
  status: LocalClientStatus | null;
  label: string | null;
  marked: (label: string | null | undefined) => boolean;
  offersStart: boolean;
} {
  const capable = useDesktopCapability("local-clients");
  const local = useLocalClient(kind);
  const status = capable ? local : null;
  const labels = thisComputerLabels(status);
  return { status, label: thisComputerLabel(status), marked: (label) => !!label && labels.includes(label), offersStart: clientCanStart(status) || clientBusy(status) };
}

/** Reads the clients when the menu opens (`open`; the app also looks for a worker started outside it), and the menu's
 * list again once the client runs, so its row shows without waiting for the next poll. */
export function useMenuRefresh(kind: MenuClientKind, status: LocalClientStatus | null, open: boolean) {
  useEffect(() => {
    if (open) refreshClients();
  }, [open]);
  const previous = useRef(status?.state);
  useEffect(() => {
    const state = status?.state;
    if (state !== previous.current && (state === "running" || state === "external")) {
      for (const queryKey of LIST_QUERIES[kind]) void queryClient.invalidateQueries({ queryKey });
    }
    previous.current = state;
  }, [kind, status?.state]);
}

/** What the browser menu's parts show: Start, with why the last one didn't go through or why the browser is stopped, what
 * the app does with it now, or that it runs. Null where it can't run. */
function useStart() {
  const { status } = useThisComputer("browser");
  const [starting, setStarting] = useState(false);
  useMenuRefresh("browser", status, true);
  if (!status || clientUnavailable(status)) return null;
  const busy = clientBusy(status) || starting;
  const startable = clientCanStart(status);
  return {
    status,
    busy,
    startable,
    problem: startable && !busy ? clientStartProblem(status) : null,
    stoppedNote: startable && !busy ? clientStoppedNote(status) : null,
    start: async () => {
      setStarting(true);
      try {
        await startClient("browser");
      } finally {
        setStarting(false);
      }
    },
  };
}

/**
 * The browser menu's part for this computer, between its list and its footer: Start browser on this computer, the
 * app's progress while it installs or starts it, why a start didn't go through, or that it runs when the menu doesn't
 * list it. Nothing while the browser runs and the menu lists it, or where it can't run. `listed`: whether the menu
 * lists the browser's row.
 */
export function ThisComputerMenuSection({ listed }: { listed: boolean }) {
  const part = useStart();
  if (!part) return null;
  const { status, busy, startable, problem, stoppedNote, start } = part;
  const stateShown = clientBusy(status);
  if (!stateShown && !startable && listed) return null;
  return (
    <section aria-label="This computer" className="-mx-1 mt-1 border-t px-1 pt-1">
      {!stateShown && !startable ? (
        <RunningHere line={clientRunningLine(status)} />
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
            <span className="text-xs font-medium leading-4">{stateShown ? "Browser on this computer" : "Start browser on this computer"}</span>
            {stateShown ? (
              <span role="status" className="text-[11px] leading-[14px] text-muted-foreground">
                {clientStateLabel(status.state)}
              </span>
            ) : stoppedNote ? (
              <span className="line-clamp-3 break-words text-[11px] leading-[14px] text-muted-foreground">{stoppedNote}</span>
            ) : !problem ? (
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
 * This computer's Start where the browser menu has no browser to list (MachineMenuEmpty's children): a full-width button
 * above the menu's own action, with the app's progress or why a start didn't go through, or that it runs here.
 */
export function ThisComputerEmptyStart() {
  const part = useStart();
  if (!part) return null;
  const { status, busy, startable, problem, stoppedNote, start } = part;
  const stateShown = clientBusy(status);
  if (!stateShown && !startable)
    return (
      <div className="mt-2 w-full text-left">
        <RunningHere line={clientRunningLine(status)} />
      </div>
    );
  return (
    <div className="mt-2 w-full space-y-1.5">
      <Button type="button" size="sm" className="h-[30px] w-full text-[12.5px]" disabled={busy} onClick={() => void start()}>
        {busy ? <Loader2 aria-hidden className="animate-spin" /> : <Play aria-hidden />}
        {stateShown ? clientStateLabel(status.state) : "Start browser on this computer"}
      </Button>
      {stoppedNote ? <p className="break-words text-[11px] leading-[14px] text-muted-foreground">{stoppedNote}</p> : null}
      {!stateShown && !problem && !stoppedNote ? <p className="text-[11px] leading-[14px] text-muted-foreground">{BROWSER_HINT}</p> : null}
      {problem ? <p className="break-words text-[11px] leading-[14px] text-destructive">{problem}</p> : null}
    </div>
  );
}

/** Where a chat picks its worker and the account has none, in an app whose own is a remote (`workerIsRemote`): a chat
 * can't run on that, so this leads to how to run a worker on this computer. */
export function WindowsWorkerLink() {
  return (
    <p className="mt-0.5 text-xs">
      <DocsLink page="get-started/windows-worker">Run a worker on this computer</DocsLink>
    </p>
  );
}

/** That it runs here, in words: "Browser runs on this computer". */
function RunningHere({ line }: { line: string | null }) {
  return (
    <div className="flex min-w-0 items-start gap-2 px-2.5 py-[7px]">
      <span aria-hidden className="mt-1 size-2 shrink-0 rounded-full bg-emerald-500" />
      <span className="text-xs leading-4">{line}</span>
    </div>
  );
}
