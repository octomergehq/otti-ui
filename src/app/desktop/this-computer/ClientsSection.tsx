/**
 * This computer's worker, remote, browser and Octomerge Connect, one card each: what each is doing, its version against the
 * server's release, Start or Stop (which asks first while agents work on the worker), whether it starts with the app,
 * and its log. The worker card is the app's own worker: workers started with otti-worker are separate. While another
 * process holds the app's worker's state ("external"), its card says so and has no Start or Stop. A client that can't run
 * on this computer only says why, and Octomerge Connect in an app for Windows until 0.1.18 how it is started. Under them,
 * whether this computer is kept awake while agents work on it, which is one setting for all of them.
 */
import { useEffect, useRef, useState, type ReactNode } from "react";
import { Chromium, Loader2, Monitor, Play, Plug, RefreshCw, ScrollText, Server, Square, type LucideIcon } from "lucide-react";
import { Button } from "@/components/ui/button";
import { CopyButton } from "@/components/ui/copy-button";
import { cn } from "@/lib/utils";
import { agentsState, ApproveAgents } from "@/app/onboarding/desktop/AgentsHere";
import { useSetupHere } from "@/app/onboarding/desktop/setup-here";
import { useAgentHosts } from "@/app/settings/agents/agent-hosts-api";
import { connectCommandHere } from "@/app/settings/agents/agent-names";
import { CopyCommand, DocsLink, ResponsiveSheet, SettingsSection, StatusBadge, TOUCH_BUTTON, type StatusTone } from "@/app/settings/settings-ui";
import { shortVersion } from "@/app/settings/machines/client-info";
import { KeepAwakeField } from "@/app/components/KeepAwakeField";
import { desktop, desktopErrorText, type LocalClientKind, type LocalClientStatus } from "../bridge";
import {
  clientBusy,
  clientCanStart,
  clientName,
  clientOutside,
  clientRunningLine,
  clientRuns,
  clientStartProblem,
  clientStateLabel,
  clientStoppedNote,
  clientUnavailable,
  isWorkerClient,
  readClientLog,
  runsRemote,
  setClientAutoStart,
  startClient,
  stopClient,
  workerIsRemote,
} from "../clients";
import { StopQuestion, useOwnStop, useOwnStopNote } from "../menus/this-computers-worker";
import { desktopState, setDesktopState, useDesktopCapability, useDesktopClients, useDesktopState } from "../state";
import { ClientPlaceSelect } from "../client-place";
import { useChooseWorkerFolder } from "../worker-folder";
import { Row, Rows, SwitchRow } from "./parts";

const KINDS: LocalClientKind[] = ["worker", "remote", "browser", "connect"];

const ICONS: Record<LocalClientKind, LucideIcon> = { worker: Monitor, remote: Server, browser: Chromium, connect: Plug };

/** What a client is for. */
function about(kind: LocalClientKind, chromeWhenNeeded: boolean): ReactNode {
  if (kind === "browser") return `Google Chrome on this computer, with its own profile, for agents to use.${chromeWhenNeeded ? " It opens when an agent needs it." : ""}`;
  if (kind === "connect") return "Runs your own coding agents, such as Claude Code, Codex or Antigravity, for this server.";
  if (kind === "remote") return "For chats that run on another worker: their agents can run commands on this computer too. It keeps no copy of your workspace.";
  if (!workerIsRemote()) return "Your chats run here, and your projects are kept here.";
  return (
    <>
      Agents can run commands on this computer. For chats to run here, <DocsLink page="get-started/windows-worker">run a worker</DocsLink>.
    </>
  );
}

function stateTone(status: LocalClientStatus): StatusTone {
  if (clientRuns(status)) return "ok";
  if (clientBusy(status)) return "info";
  if (status.state === "failed" && !clientUnavailable(status)) return "error";
  return "muted";
}

/** The installed version against the server's release. */
function versionText(status: LocalClientStatus): string {
  const version = status.version ? shortVersion(status.version) : null;
  const target = status.targetVersion ? shortVersion(status.targetVersion) : null;
  if (version) return target && target !== version ? `${version} · the server's release is ${target}` : `${version} · up to date`;
  if (target) return `Installs ${target} when it starts`;
  return clientOutside(status) ? "Started outside the app" : "Not installed yet";
}

export function ClientsSection() {
  const capable = useDesktopCapability("local-clients");
  const clients = useDesktopClients();
  const [log, setLog] = useState<LocalClientKind | null>(null);
  return (
    <SettingsSection id="clients" title={`${clientName("worker")}, ${runsRemote() ? "remote, " : ""}browser and ${clientName("connect")}`}>
      {!capable ? (
        <p className="rounded-lg border bg-card p-4 text-sm text-muted-foreground">This version of the app can't run clients on this computer.</p>
      ) : (
        KINDS.filter((kind) => kind !== "remote" || runsRemote()).map((kind) => <ClientCard key={kind} kind={kind} status={clients.find((client) => client.kind === kind) ?? null} onLog={() => setLog(kind)} />)
      )}
      <KeepAwakeCard />
      <ClientLog kind={log} onClose={() => setLog(null)} />
    </SettingsSection>
  );
}

/** The computer's switch; nothing on one that doesn't go to sleep by itself, or in an app from before it. */
function KeepAwakeCard() {
  const keepAwake = useDesktopState((state) => state.keepAwake);
  if (!keepAwake || !desktop) return null;
  const bridge = desktop;
  return (
    <div className="min-w-0 rounded-lg border bg-card px-4 py-3">
      <KeepAwakeField
        keepAwake={keepAwake}
        labelClassName="text-sm font-medium"
        save={async (on) => {
          try {
            setDesktopState({ keepAwake: await bridge.setKeepAwake(on) });
          } catch (error) {
            throw new Error(desktopErrorText(error));
          }
        }}
      />
    </div>
  );
}

function ClientCard({ kind, status, onLog }: { kind: LocalClientKind; status: LocalClientStatus | null; onLog: () => void }) {
  const Icon = kind === "worker" && workerIsRemote() ? Server : ICONS[kind];
  const name = clientName(kind);
  const chromeWhenNeeded = useDesktopCapability("chrome-when-needed");
  const [pending, setPending] = useState<"start" | "stop" | null>(null);
  const run = async (action: "start" | "stop") => {
    setPending(action);
    try {
      if (action === "start") await startClient(kind);
      else await stopClient(kind);
    } finally {
      setPending(null);
    }
  };
  // The worker's Stop asks first while agents work on it, as in the worker menus.
  const stopNote = useOwnStopNote(kind, status?.state === "running");
  const stopping = useOwnStop(() => void run("stop"));
  const asking = stopping.asked === kind && stopNote !== null;
  const unavailable = clientUnavailable(status);
  const connectOnWindows = kind === "connect" && desktopState().info?.platform === "win32";
  // An app until 0.1.18 doesn't start it on Windows, but the person can.
  const inPowerShell = connectOnWindows && unavailable;
  const outside = clientOutside(status);
  const busy = clientBusy(status) || pending !== null;
  const problem = pending ? null : clientStartProblem(status);
  const stoppedNote = pending ? null : clientStoppedNote(status);
  const runningLine = clientRunningLine(status);

  let action: ReactNode = null;
  if (status && !unavailable && !outside && !asking) {
    action =
      status.state === "running" ? (
        <Button type="button" variant="outline" size="sm" className={TOUCH_BUTTON} disabled={busy} autoFocus={stopping.returnFocus === kind} onClick={() => stopping.stop(kind, stopNote)}>
          {pending === "stop" ? <Loader2 aria-hidden className="animate-spin" /> : <Square aria-hidden />}
          Stop
        </Button>
      ) : (
        <Button type="button" size="sm" className={TOUCH_BUTTON} disabled={busy || !clientCanStart(status)} onClick={() => void run("start")}>
          {busy ? <Loader2 aria-hidden className="animate-spin" /> : <Play aria-hidden />}
          {clientBusy(status) ? clientStateLabel(status.state) : "Start"}
        </Button>
      );
  }

  return (
    <section aria-label={name} className="min-w-0 overflow-hidden rounded-lg border bg-card">
      <div className="flex min-w-0 flex-wrap items-start gap-3 p-4">
        <span aria-hidden className="flex size-9 shrink-0 items-center justify-center rounded-lg bg-muted text-foreground">
          <Icon className="size-4" />
        </span>
        <div className="min-w-0 flex-1 basis-52 space-y-0.5">
          <div className="flex min-w-0 flex-wrap items-center gap-2">
            <h3 className="text-sm font-semibold">{name}</h3>
            {inPowerShell ? null : status ? (
              <StatusBadge tone={stateTone(status)}>{clientStateLabel(status.state)}</StatusBadge>
            ) : (
              <StatusBadge>
                <Loader2 aria-hidden className="mr-1 size-3 animate-spin" />
                Reading
              </StatusBadge>
            )}
          </div>
          <p className="text-sm text-muted-foreground">{about(kind, chromeWhenNeeded)}</p>
          {status && runningLine ? (
            <p className="break-words text-sm">{runningLine}</p>
          ) : status?.label && isWorkerClient(kind) ? (
            <p className="break-words text-sm text-muted-foreground">
              Label: <span className="font-medium text-foreground">{status.label}</span>
            </p>
          ) : null}
        </div>
        {action ? <div className="flex shrink-0 items-center gap-2">{action}</div> : null}
      </div>
      {asking ? <StopQuestion large note={stopNote} noun={name.toLowerCase()} onStop={() => stopping.agree(kind)} onCancel={() => stopping.cancel(kind)} className="border-t px-4 py-3" /> : null}
      {status ? (
        <>
          {connectOnWindows && !busy && !clientRuns(status) && !problem ? <ConnectInPowerShell appStartsIt={!unavailable} /> : null}
          {inPowerShell ? null : unavailable ? (
            <Notice>{status.lastError ?? `${name} can't run on this computer.`}</Notice>
          ) : problem ? (
            <Notice tone="error">{problem}</Notice>
          ) : stoppedNote ? (
            <Notice>{stoppedNote}</Notice>
          ) : status.lastError && (outside || clientRuns(status)) ? (
            <Notice>{status.lastError}</Notice>
          ) : null}
          {kind === "connect" ? <AgentsApproval /> : null}
          {unavailable ? null : (
            <Rows className="rounded-none border-x-0 border-b-0">
              <Row label="Version" note={versionText(status)} />
              <SwitchRow
                label="Start with the app"
                note={`Starts ${kind === "connect" ? name : `the ${name.toLowerCase()}`} whenever the app starts.`}
                checked={status.autoStart}
                onChange={(value) => void setClientAutoStart(kind, value)}
              />
              {status.place ? <PlaceRow status={status} name={name} inUse={busy || outside || clientRuns(status)} /> : null}
              {status.folder ? <FolderRow folder={status.folder.path} inWsl={!!status.place?.wsl} inUse={busy || outside || clientRuns(status)} /> : null}
              <Row
                label="Log"
                note="Its latest output."
                control={
                  <Button type="button" variant="outline" size="sm" className={TOUCH_BUTTON} onClick={onLog}>
                    <ScrollText aria-hidden />
                    Show log
                  </Button>
                }
              />
            </Rows>
          )}
        </>
      ) : null}
    </section>
  );
}

/** Where it runs on a Windows computer with WSL: somewhere else only while it is stopped. */
function PlaceRow({ status, name, inUse }: { status: LocalClientStatus; name: string; inUse: boolean }) {
  return (
    <Row
      label="Runs in"
      title={inUse ? `Stop ${status.kind === "connect" ? name : `the ${name.toLowerCase()}`} to change it` : undefined}
      control={<ClientPlaceSelect kinds={[status.kind]} status={status} disabled={inUse} label={`${name} runs in`} />}
    />
  );
}

/** Where the worker keeps the projects, in an app that lets the person choose: another folder only while it is stopped. In
 * WSL it is always the app's. */
function FolderRow({ folder, inWsl, inUse }: { folder: string; inWsl: boolean; inUse: boolean }) {
  const { choosing, choose } = useChooseWorkerFolder();
  return (
    <Row
      label="Folder for your projects"
      title={inUse && !inWsl ? "Stop the worker to change it" : undefined}
      note={<span className="select-text break-all font-mono text-xs">{folder}</span>}
      control={
        inWsl ? null : (
          <Button type="button" variant="outline" size="sm" className={TOUCH_BUTTON} disabled={choosing || inUse} onClick={() => void choose()}>
            {choosing ? <Loader2 aria-hidden className="animate-spin" /> : null}
            Change…
          </Button>
        )
      }
    />
  );
}

/** The sign-in of this computer's agents while it waits for the person. It rarely does: the app's own covers them. */
function AgentsApproval() {
  const here = useSetupHere();
  const code = here ? agentsState(here, []).code : null;
  return code ? (
    <div className="border-t p-4">
      <ApproveAgents key={code} code={code} />
    </div>
  ) : null;
}

/** How often the card reads whether Octomerge Connect was started in PowerShell. */
const CONNECT_POLL_MS = 5_000;

/** Octomerge Connect on Windows while the app doesn't run it: that the person started it in PowerShell, or, in an app that
 * doesn't start it there (until 0.1.18), how they do. */
function ConnectInPowerShell({ appStartsIt }: { appStartsIt: boolean }) {
  const here = useSetupHere();
  const [since] = useState(() => Date.now());
  const { data, dataUpdatedAt } = useAgentHosts({ refetchInterval: CONNECT_POLL_MS });
  // What was read before may still name the one that the app has just stopped.
  const known = !appStartsIt || dataUpdatedAt >= since;
  if (known && here && agentsState(here, data?.hosts ?? []).host) return <Notice>It runs on this computer, started in PowerShell.{appStartsIt ? " Stop it there to start it here." : ""}</Notice>;
  if (appStartsIt) return null;
  return (
    <div className="min-w-0 space-y-2 border-t bg-muted/40 px-4 py-3 text-sm text-muted-foreground">
      <p>Start it in PowerShell:</p>
      {data?.connectCommand ? <CopyCommand command={connectCommandHere(data.connectCommand)} label="connect command" className="text-foreground" /> : null}
      <p className="text-xs">It needs Node.js 18 or newer.</p>
    </div>
  );
}

/** Why a client can't run, didn't start or is stopped, under its card's head. */
function Notice({ tone = "muted", children }: { tone?: "muted" | "error"; children: ReactNode }) {
  return (
    <p
      className={cn(
        "select-text break-words border-t px-4 py-2.5 text-sm",
        tone === "error" ? "bg-destructive/10 text-destructive" : "bg-muted/40 text-muted-foreground",
      )}
    >
      {children}
    </p>
  );
}

/** A client's latest output, read when the dialog opens and again on Refresh. */
function ClientLog({ kind, onClose }: { kind: LocalClientKind | null; onClose: () => void }) {
  return (
    <ResponsiveSheet open={kind !== null} onOpenChange={(open) => (open ? undefined : onClose())} title={kind ? `${clientName(kind)} log` : "Log"} description="Its latest output on this computer." wide>
      {kind ? <LogText key={kind} kind={kind} /> : null}
    </ResponsiveSheet>
  );
}

function LogText({ kind }: { kind: LocalClientKind }) {
  const [text, setText] = useState<string | null>(null);
  const [reading, setReading] = useState(true);
  const [reads, setReads] = useState(0);
  const pre = useRef<HTMLPreElement>(null);
  // Read when the dialog opens, and again on Refresh.
  useEffect(() => {
    let current = true;
    setReading(true);
    void readClientLog(kind)
      .then((value) => {
        if (current) setText(value);
      })
      .finally(() => {
        if (current) setReading(false);
      });
    return () => {
      current = false;
    };
  }, [kind, reads]);
  // The latest lines are at the end.
  useEffect(() => {
    if (pre.current) pre.current.scrollTop = pre.current.scrollHeight;
  }, [text]);
  return (
    <div className="min-w-0 space-y-3">
      <div className="flex flex-wrap items-center gap-2">
        <Button type="button" variant="outline" size="sm" className={TOUCH_BUTTON} disabled={reading} onClick={() => setReads((value) => value + 1)}>
          <RefreshCw aria-hidden className={cn(reading && "animate-spin")} />
          Refresh
        </Button>
        {text ? <CopyButton text={text} variant="outline" size="sm" className={TOUCH_BUTTON} label="Copy" copiedLabel="Copied" title="Copy the log" copiedTitle="Copied the log" /> : null}
      </div>
      {text === null ? (
        <p role="status" className="flex items-center gap-2 text-sm text-muted-foreground">
          <Loader2 aria-hidden className="size-4 animate-spin" />
          Reading the log…
        </p>
      ) : (
        <pre ref={pre} className="max-h-[60dvh] min-h-24 overflow-auto whitespace-pre-wrap break-words rounded-md border bg-muted/40 p-3 font-mono text-xs leading-5 select-text">{text}</pre>
      )}
    </div>
  );
}
