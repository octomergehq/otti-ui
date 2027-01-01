/**
 * The coding agents on this computer, in the setup inside the desktop app: one button has the app install and start the
 * connector, which downloads the agents it finds in use here, asks for an approval unless the app's own sign-in covered
 * it, and then says which of them are signed in. An agent that isn't is signed in with its own command, in a terminal
 * here: nothing else may sign it in. One that wasn't found here is downloaded when the person asks.
 */
import { useEffect, useRef, useState } from "react";
import { Check, ExternalLink, Loader2, Plug, ShieldCheck } from "lucide-react";
import { Button } from "@/components/ui/button";
import { ModelMakerMark } from "@/app/components/ModelMakerMark";
import { openInBrowser } from "@/app/desktop/browser-only";
import type { DesktopPlatform } from "@/app/desktop/bridge";
import { ClientPlaceSelect, commandInWsl } from "@/app/desktop/client-place";
import { PRODUCT_NAME } from "@/app/product-name";
import { deviceAuthorizationPath } from "@/app/device-authorization-code";
import { APP_ROUTE_PATHS } from "@/app/route-paths";
import { AGENT_MAKERS, agentLabel, agentModelName, agentsDownloadHere, byAgentOrder } from "@/app/settings/agents/agent-names";
import { SIGN_IN_CHECK_MS, useAgentChecks } from "@/app/settings/agents/agent-hosts-api";
import { absentText, AgentDownloadButton } from "@/app/settings/agents/AgentDownload";
import { CopyCommand } from "@/app/settings/settings-ui";
import { AGENT_KINDS, agentSignInCommand, type AgentHostView, type AgentKind, type AgentReport } from "../../../../shared/agent-hosts";
import { Callout, STEP_BUTTON } from "../onboarding-ui";
import { connectProgress, type AgentDownload, type ConnectProgress } from "./client-log";
import { Tasks, Trouble, TryAgain, useFollowed } from "./parts";
import type { SetupHere } from "./setup-here";

const NONE_SIGNED_IN = "None of them is signed in yet. Sign in to the one you use, and it shows here within seconds.";

/** Whether chats can run on an agent: it is there, and nothing says that it is signed out. */
export const agentUsable = (agent: AgentReport): boolean => agent.installed && agent.signedIn !== false;

export type AgentsState = {
  progress: ConnectProgress;
  /** This computer as the server lists it among those that run agents, once it is connected. */
  host: AgentHostView | null;
  /** This computer's agents that chats can run on. */
  usable: AgentReport[];
  /** Started here and on its way. */
  underWay: boolean;
  /** The code of the sign-in that waits for the person: as they start, or while they run, once theirs has ended. */
  code: string | null;
  /** They run, but the app may not read which of them are signed in: that takes Full access. */
  unread: boolean;
};

/**
 * Whether a computer that runs agents is this PC, where the app doesn't run the connector itself: until 0.1.18 the person
 * started it, in PowerShell, and may still do so. The app knows the PC by the name it connects under, which gets `-windows`
 * after it where the Linux in it (WSL) had the name first.
 */
export const isThisPc = (here: SetupHere, host: AgentHostView): boolean =>
  here.platform === "win32" && /^win/i.test(host.platform) && (host.label === here.name || host.label === `${here.name}-windows`);

export function agentsState(here: SetupHere, hosts: readonly AgentHostView[]): AgentsState {
  const { phase, run } = here.connect;
  const progress = connectProgress(run);
  const connected = hosts.filter((host) => host.connected);
  // By the name it connected under; else, when it was renamed since, the only one there is.
  const host =
    phase === "running"
      ? (connected.find((candidate) => candidate.label === progress.label) ?? (connected.length === 1 ? connected[0]! : null))
      : (connected.find((candidate) => isThisPc(here, candidate)) ?? null);
  const starting = phase === "asking" || phase === "installing" || phase === "starting";
  return {
    progress,
    host,
    usable: host?.agents.filter(agentUsable) ?? [],
    underWay: starting || (phase === "running" && !host && here.fullAccess),
    code: starting || phase === "running" ? progress.code : null,
    unread: phase === "running" && !here.fullAccess,
  };
}

/** The page leads back to the app once it is approved (`from`). */
export const openApproval = (code: string) => void openInBrowser(deviceAuthorizationPath(code, { fromApp: true }));

/**
 * Opens the approval page once its code is there, for someone who started the agents in this window and waits in it, as
 * the app's own sign-in does; whoever is elsewhere meanwhile finds the button (`ApproveAgents`), and so does whoever
 * ended the sign-in of agents that run. Returns the code whose page it opened. The page that holds the setup calls it,
 * whichever step is open.
 */
export function useApprovalPage(here: SetupHere | null, code: string | null): string | null {
  const [opened, setOpened] = useState<string | null>(null);
  const started = !!here?.connect.startedHere && here.connect.phase !== "running";
  const seen = useRef<string | null>(null);
  useEffect(() => {
    if (!code || seen.current === code) return;
    seen.current = code;
    if (!started || !document.hasFocus()) return;
    setOpened(code);
    openApproval(code);
  }, [code, started]);
  return opened;
}

/** The sign-in of this computer's agents waits for an approval, which is done in the browser. `opened`: its page was. */
export function ApproveAgents({ code, opened: byItself = false }: { code: string; opened?: boolean }) {
  const [clicked, setClicked] = useState(false);
  const opened = byItself || clicked;
  return (
    <Callout
      tone="info"
      role="status"
      icon={ShieldCheck}
      title="Approve your agents on this computer"
      actions={
        <Button
          type="button"
          size="sm"
          variant={opened ? "outline" : "default"}
          className={STEP_BUTTON}
          onClick={() => {
            setClicked(true);
            openApproval(code);
          }}
        >
          {opened ? "Open the page again" : "Approve in your browser"}
          <ExternalLink aria-hidden />
        </Button>
      }
    >
      <p>
        Your browser shows the same code: <span className="font-mono font-medium text-foreground">{code}</span>
      </p>
    </Callout>
  );
}

export function AgentsHere({ here, hosts, approvalOpened }: { here: SetupHere; hosts: readonly AgentHostView[]; approvalOpened: string | null }) {
  const { phase, status, problem, start } = here.connect;
  const agents = agentsState(here, hosts);
  // The first time: one agent alone, or all three where it finds none here.
  const download = agentsDownloadHere(!!status?.place?.wsl);
  const reported = agents.host?.agents ?? null;
  const followed = useFollowed(phase);
  // Whoever signs an agent in, in a terminal, sees it here within moments.
  useAgentChecks(hosts, { every: SIGN_IN_CHECK_MS });

  return (
    <div className="min-w-0 max-w-xl space-y-3">
      <ul aria-label="Agents on this computer" className="min-w-0 divide-y rounded-lg border bg-card">
        {(reported ? byAgentOrder(reported).map((agent) => agent.kind) : AGENT_KINDS).map((kind) => (
          <AgentRow
            key={kind}
            kind={kind}
            download={agents.underWay ? (agents.progress.agents[kind] ?? null) : null}
            megabytes={agents.progress.megabytes[kind] ?? null}
            host={agents.host}
            report={reported?.find((agent) => agent.kind === kind) ?? null}
            platform={here.platform}
            wsl={status?.place?.wsl ?? null}
          />
        ))}
      </ul>
      {agents.code ? (
        <ApproveAgents key={agents.code} code={agents.code} opened={approvalOpened === agents.code} />
      ) : agents.underWay ? (
        <Tasks label="Connecting your agents" tasks={[{ state: "now", text: here.connect.coming ? "Connecting" : workingText(phase, agents.progress) }]} />
      ) : phase === "failed" && !agents.host ? (
        <Trouble title="Your agents didn't connect" actions={<TryAgain onClick={start} />}>
          <p className="select-text break-words">{problem}</p>
          <ClientPlaceSelect kinds={["connect"]} status={status} label="Where your agents run" className="mt-2" />
        </Trouble>
      ) : agents.unread ? (
        <Callout
          tone="ok"
          role="status"
          title="Your agents are connected"
          actions={
            <Button type="button" variant="outline" size="sm" className={STEP_BUTTON} onClick={() => void openInBrowser(APP_ROUTE_PATHS.settingsAgents)}>
              See them in your browser
              <ExternalLink aria-hidden />
            </Button>
          }
        >
          <p>The app may not see which of them are signed in: you gave its sign-in less than Full access.</p>
        </Callout>
      ) : agents.host && followed ? (
        <Tasks label="Connecting your agents" tasks={[{ state: "done", text: agents.usable.length ? "Your agents are connected" : `Connected. ${NONE_SIGNED_IN}` }]} />
      ) : agents.host ? (
        agents.usable.length === 0 ? (
          <p role="status" className="text-sm text-muted-foreground">
            {NONE_SIGNED_IN}
          </p>
        ) : null
      ) : (
        <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
          <Button type="button" size="lg" disabled={phase !== "off"} className={STEP_BUTTON} onClick={start}>
            <Plug aria-hidden />
            Connect your agents
          </Button>
          {status?.version ? null : (
            <p
              className="text-sm text-muted-foreground"
              title={`${PRODUCT_NAME} runs copies of its own, which it downloads once, and leaves yours as they are: of the agents you use on this computer, or of all three when it finds none.`}
            >
              Downloads {download.least} to {download.most} MB
            </p>
          )}
          {status?.version ? null : <ClientPlaceSelect kinds={["connect"]} status={status} label="Where your agents run" />}
        </div>
      )}
    </div>
  );
}

/** The agents of a computer that is connected, each with its sign-in. */
export function ConnectedAgents({ host, platform }: { host: AgentHostView; platform: DesktopPlatform }) {
  // Whoever signs an agent in, in a terminal, sees it here within moments.
  useAgentChecks([host], { every: SIGN_IN_CHECK_MS });
  return (
    <ul aria-label="Agents on this computer" className="min-w-0 max-w-xl divide-y rounded-lg border bg-card">
      {byAgentOrder(host.agents).map((agent) => (
        <AgentRow key={agent.kind} kind={agent.kind} download={null} megabytes={null} host={host} report={agent} platform={platform} />
      ))}
    </ul>
  );
}

function workingText(phase: SetupHere["connect"]["phase"], progress: ConnectProgress): string {
  if (phase === "asking") return "Choose Allow in the question on your screen";
  const loading = Object.values(progress.agents).some((state) => state === "downloading");
  if (loading) return "Downloading, which can take a few minutes";
  return phase === "installing" ? "Installing" : "Connecting";
}

function AgentRow({
  kind,
  download,
  megabytes,
  host,
  report,
  platform,
  wsl = null,
}: {
  kind: AgentKind;
  download: AgentDownload | null;
  megabytes: number | null;
  host: AgentHostView | null;
  report: AgentReport | null;
  platform: DesktopPlatform;
  /** The WSL distribution that the app runs them in. */
  wsl?: string | null;
}) {
  const [showing, setShowing] = useState(false);
  const signIn = report?.installed && report.signedIn === false ? agentSignInCommand(report) : undefined;
  const command = signIn && wsl !== null ? commandInWsl(wsl, signIn) : signIn;
  const models = report?.installed && report.signedIn !== false ? (report.models ?? []).map(agentModelName).join(", ") : "";
  return (
    <li className="min-w-0 px-4 py-3">
      <div className="flex min-h-8 min-w-0 flex-wrap items-center gap-x-3 gap-y-1">
        <ModelMakerMark maker={AGENT_MAKERS[kind]} reserve className="size-[18px]" />
        <span className="text-sm font-medium">{agentLabel(kind)}</span>
        {models ? <span className="min-w-0 text-xs text-muted-foreground [overflow-wrap:anywhere]">{models}</span> : null}
        <span className="ml-auto flex items-center gap-2 text-sm">
          <AgentMark download={download} megabytes={megabytes} report={report} />
          {host && report ? <AgentDownloadButton host={host} agent={report} /> : null}
          {command ? (
            <Button type="button" variant="outline" size="sm" aria-expanded={showing} className={STEP_BUTTON} onClick={() => setShowing(!showing)}>
              Sign in
            </Button>
          ) : null}
        </span>
      </div>
      {command && showing ? (
        <div className="mt-2 min-w-0 space-y-1.5 text-sm text-muted-foreground">
          <p>
            Run this in {platform === "darwin" ? "Terminal" : platform === "win32" ? "PowerShell" : "a terminal"} on this computer.{" "}
            {kind === "antigravity"
              ? "Open the link it shows, and paste the code from that page there."
              : kind === "claude-code" && wsl !== null
                ? "If your browser doesn't open, open the link it shows, and paste the code from that page there."
                : "It opens your browser."}
          </p>
          <CopyCommand command={command} label="sign-in command" />
        </div>
      ) : null}
      {report && !report.installed && report.detail && (!report.download || report.download.failed) ? (
        <p className="mt-1 text-xs text-muted-foreground [overflow-wrap:anywhere]">{report.detail}</p>
      ) : null}
    </li>
  );
}

function AgentMark({ download, megabytes, report }: { download: AgentDownload | null; megabytes: number | null; report: AgentReport | null }) {
  const done = (text: string) => (
    <span className="inline-flex items-center gap-1.5 text-emerald-700 dark:text-emerald-400">
      <Check aria-hidden className="size-4" />
      {text}
    </span>
  );
  const quiet = (text: string) => <span className="text-muted-foreground">{text}</span>;
  if (report) {
    if (!report.installed) return report.download?.running ? null : quiet(report.download ? absentText(report) : "Not installed");
    if (report.signedIn === true) return done("Signed in");
    return quiet(report.signedIn === false ? "Not signed in" : "Sign-in not checked");
  }
  if (download === "downloading")
    return (
      <span className="inline-flex items-center gap-1.5">
        <Loader2 aria-hidden className="size-4 animate-spin text-cyan-700 dark:text-cyan-400" />
        Downloading{megabytes ? ` ${megabytes} MB` : ""}
      </span>
    );
  if (download === "installed") return done("Downloaded");
  if (download === "failed") return quiet("Didn't download");
  if (download === "absent") return quiet("Not found on this computer");
  return download === "waiting" ? quiet("Waiting") : null;
}
