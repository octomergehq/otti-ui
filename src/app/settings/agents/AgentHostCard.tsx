/**
 * One agent host in Settings → Your agents: the computer (its label, whether
 * it is connected, its system, its connector, when it was last seen) with
 * Rename and Forget in its menu, then a row per agent it reported: the
 * agent's maker's mark, name and version, and its sign-in status; last,
 * whether the computer is kept awake while they work, when the agents were
 * checked, and Check again, which has the computer's connector check them now.
 *
 * Which models appear in the composer and which is the default is chosen in
 * Settings → Models, alongside other AI providers.
 *
 * An agent that isn't on the computer has Download there, where its
 * connector takes that (AgentDownload.tsx).
 *
 * An agent that isn't signed in says which command signs it in, run by the
 * person in a terminal on that computer: the one its connector names (Octomerge
 * Connect's own copy when the agent isn't on the PATH), never a sign-in of
 * the page's own. A host whose Octomerge Connect is neither the release this
 * server targets nor the one the connect command
 * installs (`connectorCurrent` false) says an update is available, and how to
 * update it.
 */
import { useId, useState, type ReactNode } from "react";
import { ArrowUpCircle, Check, CircleAlert, Loader2, RefreshCw, TextCursorInput, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { toast } from "@/components/ui/toast";
import { ModelMakerMark } from "@/app/components/ModelMakerMark";
import { KeepAwakeField } from "@/app/components/KeepAwakeField";
import { cn } from "@/lib/utils";
import { AGENT_ACCOUNTS, agentSignInCommand, terminalOf, type AgentHostView, type AgentReport } from "../../../../shared/agent-hosts";
import { CopyCommand, DocsLink, formatDateTime, formatRelativeTime, RowMenu, StatusBadge, TOUCH_BUTTON } from "../settings-ui";
import { shortVersion } from "../machines/client-info";
import { agentHostsErrorMessage, checkAgentHosts, keepAgentHostAwake } from "./agent-hosts-api";
import { AGENT_MAKERS, agentLabel, agentModelName, byAgentOrder, connectorText, connectorTitle, OTTI_CONNECT, platformText, runsOttiConnect, YOUR_AGENTS_DOCS } from "./agent-names";
import { absentText, AgentDownloadButton } from "./AgentDownload";
import { AgentNote, ConnectionDot, HostIcon, InlineCommand, isLongCommand } from "./agent-parts";

/** A dot between the parts of a line. `wide`: only where the next part shares the line, from the `sm` breakpoint. */
export function Sep({ wide = false }: { wide?: boolean }) {
  return (
    <span aria-hidden className={cn("text-muted-foreground/60", wide && "hidden sm:inline")}>
      ·
    </span>
  );
}

/** On phones a line of its own, after a dot from `sm` on (`<Sep wide />` before it). */
export const OWN_LINE_ON_PHONES = "basis-full sm:basis-auto";

/** Connected or Offline, with its dot. */
export function HostStatusBadge({ connected }: { connected: boolean }) {
  return (
    <StatusBadge tone={connected ? "ok" : "muted"} className="gap-1">
      <ConnectionDot connected={connected} className="size-1.5" />
      {connected ? "Connected" : "Offline"}
    </StatusBadge>
  );
}

/** The models the agent offers, as it names them, for reading. */
const modelsText = (agent: AgentReport) => (agent.models ?? []).map(agentModelName).join(", ");

/** What an agent's sign-in is: signed in (with its models), not signed in (with the command that signs it in), not checked, or not installed. */
function AgentState({ host, agent }: { host: AgentHostView; agent: AgentReport }) {
  const models = modelsText(agent);
  const withModels = (state: ReactNode) => (
    <p className="mt-0.5 flex min-w-0 flex-wrap items-center gap-x-1.5 gap-y-0.5 text-xs text-muted-foreground">
      {state}
      {models ? (
        <>
          <Sep wide />
          <span className={cn("min-w-0 [overflow-wrap:anywhere]", OWN_LINE_ON_PHONES)}>{models}</span>
        </>
      ) : null}
    </p>
  );
  if (!agent.installed) return <p className="mt-0.5 text-xs text-muted-foreground">{agent.download ? absentText(agent) : "Not installed"}</p>;
  if (agent.signedIn === true) {
    return withModels(
      <span className="inline-flex items-center gap-1 text-emerald-700 dark:text-emerald-400">
        <Check aria-hidden className="size-3.5 shrink-0" />
        Signed in with {AGENT_ACCOUNTS[agent.kind] ?? agentLabel(agent.kind)}
      </span>,
    );
  }
  if (agent.signedIn === false) {
    const command = agentSignInCommand(agent);
    const long = !!command && isLongCommand(command);
    return (
      <div className="mt-0.5 min-w-0 text-xs leading-5 text-muted-foreground">
        <p>
          <span className="font-medium text-amber-700 dark:text-amber-300">
            <CircleAlert aria-hidden className="mr-1 inline size-3.5 -translate-y-px align-middle" />
            Not signed in.
          </span>{" "}
          {command ? (
            <>
              In {terminalOf(host.platform)} on <span className="font-mono">{host.label}</span>, run
              {long ? null : (
                <>
                  {" "}
                  <InlineCommand>{command}</InlineCommand>.
                </>
              )}
            </>
          ) : (
            <>
              Sign it in with its own command, in {terminalOf(host.platform)} on <span className="font-mono">{host.label}</span>.
            </>
          )}
        </p>
        {long ? <CopyCommand command={command} label="sign-in command" className="mt-1 text-foreground" /> : null}
      </div>
    );
  }
  return withModels(<span>Sign-in not checked</span>);
}

function AgentRow({ host, agent }: { host: AgentHostView; agent: AgentReport }) {
  const name = agentLabel(agent.kind);
  // Not signed in: its note names the command the line above shows. Not found there: Download says the rest.
  const note = agent.detail && !(agent.installed && agent.signedIn === false) && !(agent.download && !agent.download.failed) ? agent.detail : null;
  return (
    <li className={cn("flex min-w-0 items-center gap-3 px-4 py-3", !agent.installed && "bg-muted/20")}>
      <ModelMakerMark maker={AGENT_MAKERS[agent.kind]} reserve className={cn("mt-0.5 size-[18px] self-start", !agent.installed && "opacity-60")} />
      <div className="min-w-0 flex-1">
        <p className="flex min-w-0 flex-wrap items-baseline gap-x-2">
          <span className={cn("text-sm font-medium", !agent.installed && "text-muted-foreground")}>{name}</span>
          {agent.version ? <span className="font-mono text-[11.5px] text-muted-foreground">{agent.version}</span> : null}
        </p>
        <AgentState host={host} agent={agent} />
        {note ? <AgentNote text={note} className="mt-0.5" /> : null}
      </div>
      <AgentDownloadButton host={host} agent={agent} />
    </li>
  );
}

/**
 * When the computer's agents were last checked, and Check again: its connector checks them now, and the rows above
 * follow within moments (the page reads the hosts every second while a check is under way). A connector that doesn't
 * take checks checks them by itself, which the row says instead. Nothing for a computer that isn't connected.
 */
function CheckRow({ host, now }: { host: AgentHostView; now: number }) {
  const [asking, setAsking] = useState(false);
  if (!host.connected) return null;
  if (!host.checksAgents) {
    return (
      <p className="border-t px-4 py-2.5 text-xs text-muted-foreground">
        {runsOttiConnect(host.connector)
          ? `This ${OTTI_CONNECT.name} checks the agents every few minutes. Update it to check them from here.`
          : "Its connector checks the agents by itself."}
      </p>
    );
  }
  const checking = asking || host.agentsChecking;
  const checked = formatRelativeTime(host.agentsCheckedAt, now);
  const check = async () => {
    setAsking(true);
    try {
      await checkAgentHosts([host.id]);
    } catch (error) {
      toast.error(`Could not check the agents on ${host.label}`, agentHostsErrorMessage(error, "Try again in a moment."));
    } finally {
      setAsking(false);
    }
  };
  return (
    <div className="flex min-w-0 items-center gap-3 border-t py-1 pl-4 pr-2">
      <p className="min-w-0 flex-1 text-xs text-muted-foreground">
        {checking ? (
          <span role="status" className="inline-flex items-center gap-1.5">
            <Loader2 aria-hidden className="size-3.5 shrink-0 animate-spin" />
            Checking the agents…
          </span>
        ) : checked ? (
          <span title={formatDateTime(host.agentsCheckedAt)}>Checked {checked}</span>
        ) : null}
      </p>
      <Button
        type="button"
        variant="ghost"
        size="sm"
        disabled={checking}
        onClick={() => void check()}
        aria-label={`Check the agents on ${host.label} again`}
        className={cn(TOUCH_BUTTON, "shrink-0 select-none text-xs text-muted-foreground")}
      >
        <RefreshCw aria-hidden className="size-3.5" />
        Check again
      </Button>
    </div>
  );
}

/** An older Octomerge Connect than the one the connect command installs: how to update it. */
function UpdateNotice({ host, version }: { host: AgentHostView; version: string | null }) {
  // Shortened as the page shows versions; two builds of one release shorten alike, and then the notice names none.
  const next = version ? shortVersion(version) : null;
  const running = host.connector.version ? shortVersion(host.connector.version) : null;
  return (
    <div role="note" className="flex min-w-0 gap-2.5 border-t border-amber-500/30 bg-amber-500/5 px-4 py-2.5 text-xs leading-5">
      <ArrowUpCircle aria-hidden className="mt-0.5 size-4 shrink-0 text-amber-700 dark:text-amber-300" />
      <p className="min-w-0 text-muted-foreground">
        <span className="font-medium text-foreground" title={version ?? undefined}>
          {next && next !== running ? `${OTTI_CONNECT.name} ${next} is available.` : `A newer ${OTTI_CONNECT.name} is available.`}
        </span>{" "}
        {OTTI_CONNECT.name} updates itself when idle unless automatic updates are off. To update by hand, stop it on <span className="font-mono">{host.label}</span> and
        run the command under Connect a computer again; in Docker, pull the image and start a new container on the same volume.{" "}
        <DocsLink {...YOUR_AGENTS_DOCS.updates} topic={`updating ${OTTI_CONNECT.name}`} />
      </p>
    </div>
  );
}

export function AgentHostCard({
  host,
  testedConnector,
  now,
  onRename,
  onForget,
}: {
  host: AgentHostView;
  /** The Octomerge Connect version the connect command installs, for the update notice. */
  testedConnector: string | null;
  now: number;
  onRename: () => void;
  onForget: () => void;
}) {
  const id = useId();
  const agents = byAgentOrder(host.agents);
  const lastSeen = host.connected ? null : formatRelativeTime(host.lastSeenAt, now);
  const update = host.connectorCurrent === false;
  return (
    <article aria-labelledby={`${id}-label`} className="min-w-0 overflow-hidden rounded-lg border bg-card">
      <div className="flex min-w-0 items-start gap-3 py-3 pl-4 pr-1.5">
        <span aria-hidden className="mt-0.5 flex size-9 shrink-0 items-center justify-center rounded-lg bg-muted text-foreground">
          <HostIcon platform={host.platform} />
        </span>
        <div className="min-w-0 flex-1 py-0.5">
          <div className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1">
            <h3 id={`${id}-label`} className="min-w-0 max-w-full truncate font-mono text-sm font-semibold">
              {host.label}
            </h3>
            <HostStatusBadge connected={host.connected} />
            {update ? <StatusBadge tone="warn">Update available</StatusBadge> : null}
          </div>
          <p className="mt-0.5 flex min-w-0 flex-wrap items-center gap-x-1.5 gap-y-0.5 text-xs text-muted-foreground">
            {host.platform ? (
              <>
                <span>{platformText(host.platform)}</span>
                <Sep />
              </>
            ) : null}
            <span title={connectorTitle(host.connector)} className="min-w-0 max-w-full truncate">
              {connectorText(host.connector) || "Unknown connector"}
            </span>
            {lastSeen ? (
              <>
                <Sep wide />
                <span title={formatDateTime(host.lastSeenAt)} className={OWN_LINE_ON_PHONES}>
                  Last seen {lastSeen}
                </span>
              </>
            ) : null}
          </p>
        </div>
        <RowMenu
          label={`Actions for ${host.label}`}
          items={[
            { label: "Rename", icon: TextCursorInput, onSelect: onRename },
            { label: "Forget", icon: Trash2, destructive: true, separated: true, onSelect: onForget },
          ]}
        />
      </div>
      {update ? <UpdateNotice host={host} version={testedConnector} /> : null}
      {agents.length ? (
        <ul aria-label={`Agents on ${host.label}`} className="min-w-0 divide-y border-t">
          {agents.map((agent) => (
            <AgentRow key={agent.kind} host={host} agent={agent} />
          ))}
        </ul>
      ) : (
        <p className="border-t px-4 py-3 text-sm text-muted-foreground">
          {host.connected ? `${runsOttiConnect(host.connector) ? OTTI_CONNECT.name : "Its connector"} found no agents on this computer.` : "No agents reported yet."}
        </p>
      )}
      {host.keepAwake ? (
        <div className="border-t px-4 py-3">
          <KeepAwakeField keepAwake={host.keepAwake} save={(on) => keepAgentHostAwake(host.id, on)} labelClassName="text-sm font-medium" />
        </div>
      ) : null}
      <CheckRow host={host} now={now} />
    </article>
  );
}
