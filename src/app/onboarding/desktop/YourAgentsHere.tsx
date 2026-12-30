/**
 * Settings → Your agents inside the desktop app: the agents on this computer, connected with the same button as in the
 * setup, and the account's other computers that run agents. Renaming a computer, the order they are tried in and
 * forgetting one are a browser session's: `children` leads there.
 */
import type { ReactNode } from "react";
import { HostStatusBadge } from "@/app/settings/agents/AgentHostCard";
import { useAgentHosts } from "@/app/settings/agents/agent-hosts-api";
import { agentLabel, ALL_AGENTS_TEXT, byAgentOrder, listText, YOUR_AGENTS_DOCS } from "@/app/settings/agents/agent-names";
import { LoadingState, SettingsPage, SettingsSection } from "@/app/settings/settings-ui";
import type { AgentHostView } from "../../../../shared/agent-hosts";
import { AgentsHere, agentsState, agentUsable, isThisPc, useApprovalPage } from "./AgentsHere";
import { useSetupHere } from "./setup-here";
import { WindowsAgents } from "./Windows";

/** How often the page reads which agents are signed in. */
const POLL_MS = 5_000;

export function YourAgentsHere({ children }: { children: ReactNode }) {
  const here = useSetupHere();
  const { data } = useAgentHosts({ refetchInterval: POLL_MS });
  const hosts = data?.hosts ?? [];
  const agents = here ? agentsState(here, hosts) : null;
  const approvalOpened = useApprovalPage(here, agents?.code ?? null);
  // Windows and the Linux in it (WSL) can have the same name, and are two computers.
  const thisOne = (host: AgentHostView) => host === agents?.host || (!!here && (here.platform === "win32" ? isThisPc(here, host) : host.label === here.name));
  const others = hosts.filter((host) => !thisOne(host));
  return (
    <SettingsPage title="Your agents" description={`The coding agents you already have, with their sign-ins on your own computers: ${ALL_AGENTS_TEXT}.`} docs={YOUR_AGENTS_DOCS.page}>
      <SettingsSection id="this-computer" title="This computer">
        {!here ? (
          <LoadingState label="Looking at this computer…" />
        ) : here.platform === "win32" ? (
          <WindowsAgents host={agents?.host ?? null} command={data?.connectCommand ?? null} />
        ) : (
          <AgentsHere here={here} hosts={hosts} approvalOpened={approvalOpened} />
        )}
      </SettingsSection>
      {others.length ? (
        <SettingsSection id="hosts" title="Your other computers">
          <ul className="min-w-0 divide-y rounded-lg border bg-card">
            {others.map((host) => (
              <li key={host.id} className="flex min-w-0 flex-wrap items-center gap-x-3 gap-y-1 px-4 py-3 text-sm">
                <span className="font-mono font-medium">{host.label}</span>
                <HostStatusBadge connected={host.connected} />
                <span className="ml-auto text-muted-foreground">{signedInText(host)}</span>
              </li>
            ))}
          </ul>
        </SettingsSection>
      ) : null}
      {children}
    </SettingsPage>
  );
}

function signedInText(host: AgentHostView): string {
  const signedIn = byAgentOrder(host.agents).filter(agentUsable);
  return signedIn.length ? listText(signedIn.map((agent) => agentLabel(agent.kind))) : "No agent signed in";
}
