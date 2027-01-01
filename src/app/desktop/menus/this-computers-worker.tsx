/**
 * This computer in the worker menus, inside the desktop app: a section of its own at the menu's top, whose row is there
 * whether the app's own worker runs or not, with Start or Stop at its end. While the worker runs it is a row like any
 * other, which a chat picks. While it doesn't, the row keeps its place and says so, or why.
 *
 * The app runs a remote too, beside the worker or without it: a second row, once it is of use, which says that it is a
 * remote, since a chat can't run on it.
 *
 * What the app says of its worker counts before what the server lists: the server takes a stopped worker for connected
 * until its lease runs out, and doesn't know one that never started. Stop ends the commands and terminals the worker
 * runs, so while there are any it asks first, in the row, and in Settings → This computer.
 *
 * The account's other workers on this computer, started outside the app, stay in the lists below, marked "this
 * computer": the app neither starts nor stops them.
 */
import { useEffect, useState, type ReactNode } from "react";
import { Link } from "@richie-router/react";
import { Loader2, Play, Square } from "lucide-react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { APP_ROUTE_PATHS } from "@/app/route-paths";
import { api } from "@/api/client";
import { MachineKindMark, WorkerOrRemoteInfo, type OwnRow } from "@/app/chat/worker-row";
import { runningAgentsOn } from "@/app/chat/worker-capacity-text";
import { promptWorkers, type PromptWorker } from "@/app/chat/worker-selection";
import type { LocalClientKind, LocalClientStatus } from "../bridge";
import { clientBusy, clientOutside, clientRuns, clientStartProblem, clientStateLabel, clientStoppedNote, clientUnavailable, startClient, workerIsRemote } from "../clients";
import { useDesktopAccount, useDesktopCapability, useDesktopInfo, useDesktopState, useLocalClient } from "../state";
import { FirstPlaceSelect, placeToChoose } from "../client-place";
import { folderToChoose, WorkerFolderLine } from "../worker-folder";
import { useMenuRefresh } from "./this-computer";

/** How long the server may take a worker for connected that stopped here: its lease, and a poll of the list. */
const LEASE_MS = 60_000;

/** The label the app gives its own worker: this computer's name followed by `-desktop`, in the characters a label may
 * have. Apps before bridge 11 say it only once the worker started; until then it is worked out here, as the app does. */
function defaultLabel(hostname: string | null | undefined): string {
  const host = (hostname ?? "")
    .replace(/\.local$/i, "")
    .replace(/[^A-Za-z0-9_.-]+/g, "-")
    .replace(/^[^A-Za-z0-9]+/, "")
    .slice(0, 63 - "-desktop".length)
    .replace(/[^A-Za-z0-9]+$/, "");
  return host ? `${host}-desktop` : "desktop";
}

/** The app's own that run agents' commands: its worker, and its remote. */
export type OwnKind = "worker" | "remote";

/** The app's own worker, or its remote, as the menus show it. */
export interface OwnWorker {
  kind: OwnKind;
  status: LocalClientStatus;
  label: string;
  /** Whether it is a remote, which holds no workspace. */
  remote: boolean;
  /** The app would refuse to start it: its sign-in lacks Full access. */
  needsFullAccess: boolean;
  /** Since when it doesn't run, as far as this page saw it; null while it runs, starts or stops. */
  quietSince: number | null;
}

/** The app's own worker, and then its remote where the app has one, whether they run or not. None in a browser, in an app
 * that runs none, and until the app answered. `open`: the menu shows, so the app looks again. */
export function useOwnWorkers(open: boolean): OwnWorker[] {
  const capable = useDesktopCapability("local-clients");
  const worker = useLocalClient("worker");
  const remote = useLocalClient("remote");
  const hostname = useDesktopInfo()?.hostname;
  const account = useDesktopAccount();
  const quietSince = useDesktopState((state) => state.quietSince);
  useMenuRefresh("worker", worker, open && capable);
  useMenuRefresh("remote", remote, false);
  if (!capable) return [];
  return ([["worker", worker], ["remote", remote]] as const).flatMap(([kind, status]) =>
    status
      ? {
          kind,
          status,
          label: status.label ?? defaultLabel(hostname),
          remote: kind === "remote" || workerIsRemote(),
          needsFullAccess: !!account?.signedIn && !account.canRunWorker,
          quietSince: quietSince[kind] ?? null,
        }
      : [],
  );
}

/**
 * Those the menu shows: the worker always, and beside it the remote once it is of use, or was started here before. What
 * a remote is for: chats that run on a worker elsewhere have commands run on this computer. An account whose only
 * worker is this computer's has none, and its agents run commands here already. `marked`: a machine's label is one of
 * this computer's others.
 */
export function shownOwn(own: readonly OwnWorker[], machines: readonly PromptWorker[], marked: (label: string) => boolean): OwnWorker[] {
  const elsewhere = machines.some((machine) => !machine.remote && !marked(machine.label) && !own.some((one) => isOwn(one, machine)));
  return own.filter((one) => one.kind === "worker" || one.status.state !== "not-installed" || elsewhere || machines.some((machine) => isOwn(one, machine)));
}

/** Whether the server's row of that label is this computer's worker. One that is still connected long after ours stopped
 * is another computer's of the same name: it stays in the list, where a chat can pick it. */
function isOwn(own: OwnWorker, listed: PromptWorker, now = Date.now()): boolean {
  return listed.label === own.label && !(own.quietSince !== null && now - own.quietSince > LEASE_MS && listed.live && listed.liveness === "connected");
}

/** What the app says of a worker that doesn't simply run; null while it runs and the server lists it, which then says
 * how it is. */
function appSays(own: OwnWorker, listed: PromptWorker | undefined): OwnRow["says"] {
  const { status } = own;
  const says = (text: string, title?: string | null) => ({ text, tone: "muted" as const, busy: false, title: title ?? undefined });
  if (clientRuns(status)) return listed?.live || listed?.socketConnected ? null : { ...says("Connecting…"), busy: true };
  if (clientBusy(status)) return { ...says(clientStateLabel(status.state)), busy: true };
  if (clientUnavailable(status)) return says(status.lastError ?? "It can't run on this computer.", status.lastError);
  const problem = clientStartProblem(status);
  if (problem) return { ...says(problem, problem), tone: "error" };
  if (own.needsFullAccess) return says("Needs full access to your account");
  if (status.stoppedFromAccount === "shutdown") return says("Shut down from its settings", clientStoppedNote(status));
  if (status.stoppedFromAccount === "removal") return says("Removed from your account. Start adds it again.", clientStoppedNote(status));
  return says("Stopped");
}

/** This computer's worker as its row shows it, from the machines the server lists: the row's worker, whether the server
 * lists it, and what the app says of it. */
export function ownWorkerRow(own: OwnWorker, machines: readonly PromptWorker[]): { worker: PromptWorker; listed: boolean; says: OwnRow["says"] } {
  const listed = machines.find((machine) => isOwn(own, machine));
  const says = appSays(own, listed);
  const worker: PromptWorker = listed ?? { id: `this-computer:${own.label}`, label: own.label, live: false, activity: null, aheadOfOriginBranches: [], remote: own.remote };
  // Not running here, whatever the server's list still says: a chat can't pick it.
  return { worker: says ? { ...worker, live: false, socketConnected: false } : worker, listed: !!listed, says };
}

/** The machines the lists below show: all but this computer's own. */
export const othersThan = (own: readonly OwnWorker[], machines: readonly PromptWorker[]): PromptWorker[] => machines.filter((machine) => !own.some((one) => isOwn(one, machine)));

const plural = (count: number, one: string, many: string) => `${count} ${count === 1 ? one : many}`;

/** What runs on this computer's worker now, and what Stop does to it; null while nothing runs. `agents`: the account's
 * agents running there (null on a remote, where none does, and while unknown). */
export function stopNote(worker: PromptWorker, agents: number | null): string | null {
  const commands = worker.capacity?.commands?.used ?? 0;
  const terminals = worker.capacity?.terminals?.used ?? 0;
  const work = agents ? `${plural(agents, "agent is", "agents are")} working` : commands ? `${plural(commands, "command is", "commands are")} running` : null;
  const open = terminals ? `${plural(terminals, "terminal is", "terminals are")} open` : null;
  if (!work && !open) return null;
  const ended = agents ? (terminals ? "the commands and terminals" : agents === 1 ? "its commands" : "their commands") : commands + terminals === 1 ? "it" : "them";
  const chats = agents ? `, and the ${agents === 1 ? "chat continues" : "chats continue"} once the worker runs again` : "";
  return `${[work, open].filter(Boolean).join(" and ")} here. Stopping ends ${ended}${chats}.`;
}

/** Stop (`run`) as a row or a card runs it: at once, or once the person agreed to end what runs there (`note`). `open`:
 * the menu shows; a question left open is gone when it opens again. */
export function useOwnStop<Kind extends LocalClientKind>(run: (kind: Kind) => void, open = true) {
  const [asked, setAsked] = useState<Kind | null>(null);
  const [returnFocus, setReturnFocus] = useState<Kind | null>(null);
  useEffect(() => {
    if (open) return;
    setAsked(null);
    setReturnFocus(null);
  }, [open]);
  return {
    /** Whose Stop asks now. */
    asked,
    /** Whose Stop takes the keyboard's focus back, from the question that was cancelled. */
    returnFocus,
    stop: (kind: Kind, note: string | null) => {
      setReturnFocus(null);
      setAsked(note ? kind : null);
      if (!note) run(kind);
    },
    agree: (kind: Kind) => {
      setAsked(null);
      run(kind);
    },
    cancel: (kind: Kind) => {
      setAsked(null);
      setReturnFocus(kind);
    },
  };
}

/** The question before Stop ends what runs there: in a menu's row, or on a page (`large`). */
export function StopQuestion({ note, noun, large = false, onStop, onCancel, className }: { note: string; noun: string; large?: boolean; onStop: () => void; onCancel: () => void; className?: string }) {
  const size = large ? "sm" : "xs";
  return (
    <div role="group" aria-label={`Stop this ${noun}?`} className={cn(large ? "space-y-2.5" : "space-y-1.5", className)}>
      <p role="alert" className={large ? "text-sm" : "text-[11px] leading-[15px]"}>
        {note}
      </p>
      <div className="flex gap-1.5">
        <Button type="button" size={size} variant="destructive" onClick={onStop}>
          Stop {noun}
        </Button>
        <Button type="button" size={size} variant="ghost" autoFocus onClick={onCancel}>
          Cancel
        </Button>
      </div>
    </div>
  );
}

/** What Stop would end on this computer's worker or remote now (`stopNote`), for a page that reads no workers itself.
 * `running`: whether it is one of them (`kind`), and runs. */
export function useOwnStopNote(kind: LocalClientKind, running: boolean): string | null {
  const own = useOwnWorkers(false).find((one) => one.kind === kind);
  const enabled = !!own && running;
  const workers = api.getUserWorkers.useQuery({ queryKey: ["getUserWorkers"], queryData: {}, enabled, refetchInterval: 5_000 });
  const agents = api.getAgentCapacity.useQuery({ queryKey: ["getAgentCapacity"], queryData: {}, enabled, refetchInterval: 5_000, retry: false });
  if (!enabled || workers.data?.status !== 200) return null;
  const { worker, says } = ownWorkerRow(own, promptWorkers(workers.data.payload, workers, { remotes: true }));
  return says ? null : stopNote(worker, own.remote || agents.data?.status !== 200 ? null : runningAgentsOn(agents.data.payload, own.label));
}

/** Start, Stop or the way to Full access, for the end of the row. */
function Control({ own, onStop, focusStop, onNavigate }: { own: OwnWorker; onStop: () => void; focusStop: boolean; onNavigate: () => void }) {
  const { status, label } = own;
  if (status.state === "running" || clientBusy(status))
    return (
      // Also while it installs or starts: a start that takes too long can be called off.
      <Button type="button" size="xs" variant="outline" aria-label={`Stop ${label}`} disabled={status.state === "stopping"} autoFocus={focusStop} onClick={onStop}>
        {status.state === "stopping" ? <Loader2 aria-hidden className="animate-spin" /> : <Square aria-hidden />}
        Stop
      </Button>
    );
  if (own.needsFullAccess)
    return (
      <Button asChild size="xs">
        <Link to={APP_ROUTE_PATHS.settingsThisComputer} hash="sign-in" onClick={onNavigate}>
          Allow…
        </Link>
      </Button>
    );
  return (
    <Button type="button" size="xs" aria-label={`Start ${label}`} onClick={() => void startClient(own.kind)}>
      <Play aria-hidden />
      Start
    </Button>
  );
}

/** Says what this computer's own is: a remote always, and a worker where the remote is shown too (`both`), which then also
 * explains the two. */
function kindMark(remote: boolean, both: boolean): ReactNode {
  if (!remote) return both ? <MachineKindMark>Worker</MachineKindMark> : null;
  if (!both) return <MachineKindMark title="Agents can run commands on it. It keeps no projects, so a chat can't run on it.">Remote</MachineKindMark>;
  return (
    <span className="inline-flex items-center gap-0.5">
      <MachineKindMark>Remote</MachineKindMark>
      <WorkerOrRemoteInfo />
    </span>
  );
}

/** What the row says after the label of a worker that runs outside the app. */
export const outsideNote = (own: OwnWorker): ReactNode => (clientOutside(own.status) ? <span title={own.status.lastError ?? undefined}>Started outside the app</span> : undefined);

/** Lines up with the row's label. */
const UNDER_ROW = "mb-2 ml-7 mr-2.5";

/** What the row adds to a machine's (`WorkerRow`'s `own`): what the app says, Start or Stop, and Stop's question. `both`:
 * the menu shows this computer's worker and its remote, and nothing picks the remote's row. */
export function ownRowOf(own: OwnWorker, row: ReturnType<typeof ownWorkerRow>, stopping: ReturnType<typeof useOwnStop<OwnKind>>, agents: number | null, both: boolean, onNavigate: () => void): OwnRow {
  const note = row.says ? null : stopNote(row.worker, own.remote ? null : agents);
  const asking = stopping.asked === own.kind && note !== null;
  const first = !own.needsFullAccess && !own.remote && (folderToChoose(own.status) || placeToChoose(own.status));
  // None for one the app neither starts nor stops (another process runs it, or it can't run here), so that the row lays
  // out its check and actions as any other row does.
  const controlled = !clientOutside(own.status) && !clientUnavailable(own.status);
  return {
    says: row.says,
    mark: kindMark(own.remote, both),
    control: asking || !controlled ? null : <Control own={own} onStop={() => stopping.stop(own.kind, note)} focusStop={stopping.returnFocus === own.kind} onNavigate={onNavigate} />,
    under: asking ? (
      <StopQuestion note={note} noun={own.remote ? "remote" : "worker"} onStop={() => stopping.agree(own.kind)} onCancel={() => stopping.cancel(own.kind)} className={UNDER_ROW} />
    ) : first ? (
      <div className={cn("grid min-w-0 justify-items-start gap-0.5", UNDER_ROW)}>
        <FirstPlaceSelect small />
        <WorkerFolderLine small status={own.status} />
      </div>
    ) : null,
  };
}

/** The section's frame: its title, and a rule that sets it off from the list below, if there is one. */
export function ThisComputerSection({ children, last }: { children: ReactNode; last: boolean }) {
  return (
    <section aria-label="This computer" className={cn("flex min-w-0 shrink-0 flex-col gap-px", !last && "-mx-1 mb-1 border-b px-1 pb-1")}>
      <h3 className="px-2.5 pb-0.5 pt-1.5 text-[11px] font-medium leading-4 text-muted-foreground">This computer</h3>
      {children}
    </section>
  );
}
