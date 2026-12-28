/**
 * The setup inside the desktop app on Windows, where one click isn't enough: the app connects the computer as one that
 * runs agents' commands and holds no projects, and the agents' connector runs in WSL only. So the steps say what a chat
 * needs, and lead to the ways that give it: WSL on the same computer, or a server.
 */
import { DocsLink, CopyCommand } from "@/app/settings/settings-ui";
import { StepLead } from "../onboarding-ui";

/** Which computers a chat can use, above the commands that connect one. */
export function WindowsComputers() {
  return (
    <>
      <StepLead>
        Your agents need a computer that keeps your projects, and Windows can't do that by itself. Two can: WSL, which is Linux inside this computer, or a server with Linux.
      </StepLead>
      <ul className="min-w-0 space-y-1.5 text-sm">
        <li>
          <DocsLink page="get-started/windows-worker">Set up WSL on this computer</DocsLink>
        </li>
        <li>
          <DocsLink page="get-started/cloud-server">Set up a server</DocsLink>
        </li>
      </ul>
      <p className="text-sm text-muted-foreground">Then run these in its terminal:</p>
    </>
  );
}

/** How the agents connect from WSL: `command` starts their connector there. */
export function WindowsAgents({ command }: { command: string | null }) {
  return (
    <div className="min-w-0 max-w-xl space-y-2 rounded-lg border bg-card p-4 text-sm">
      <p>
        On Windows, Claude Code, Codex and Antigravity connect from <DocsLink page="get-started/windows-worker">WSL</DocsLink>. Run this there:
      </p>
      {command ? <CopyCommand command={command} label="connect command" /> : null}
    </div>
  );
}
