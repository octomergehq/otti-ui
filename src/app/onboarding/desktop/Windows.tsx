/**
 * The setup inside an earlier desktop app on Windows, where one click isn't enough: an app until 0.1.18 doesn't start the
 * agents' connector there, and one until 0.1.17 connects the computer as one that runs agents' commands and holds no
 * projects. So the steps say what a chat needs, and lead to the ways that give it: the connector in PowerShell, and a worker
 * that is started in a terminal, on this computer or on a server.
 */
import { connectCommandHere } from "@/app/settings/agents/agent-names";
import { DocsLink, CopyCommand } from "@/app/settings/settings-ui";
import type { AgentHostView } from "../../../../shared/agent-hosts";
import { StepLead } from "../onboarding-ui";
import { ConnectedAgents } from "./AgentsHere";

/** Which computers a chat can use, above the commands that connect one. */
export function WindowsComputers() {
  return (
    <>
      <StepLead>
        Your agents need a computer that keeps your projects: this one, or a server with Linux.
      </StepLead>
      <ul className="min-w-0 space-y-1.5 text-sm">
        <li>
          <DocsLink page="get-started/windows-worker">Set up this computer</DocsLink>
        </li>
        <li>
          <DocsLink page="get-started/cloud-server">Set up a server</DocsLink>
        </li>
      </ul>
      <p className="text-sm text-muted-foreground">Then run these in its terminal:</p>
    </>
  );
}

/** The agents on this PC, once their connector runs (`host`); `command` starts it, in PowerShell. */
export function WindowsAgents({ host, command }: { host: AgentHostView | null; command: string | null }) {
  if (host) return <ConnectedAgents host={host} platform="win32" />;
  return (
    <div className="min-w-0 max-w-xl space-y-2 rounded-lg border bg-card p-4 text-sm">
      <p>To connect Claude Code, Codex and Antigravity, run this in PowerShell:</p>
      {command ? <CopyCommand command={connectCommandHere(command)} label="connect command" /> : null}
      <p className="text-xs text-muted-foreground">It needs Node.js 18 or newer.</p>
    </div>
  );
}
