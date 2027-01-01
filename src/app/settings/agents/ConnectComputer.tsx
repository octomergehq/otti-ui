/**
 * How a computer becomes an agent host: the command that starts Octomerge Connect
 * against this server, then the code to approve, then each agent's own
 * sign-in on that computer. The page
 * shows the steps in place while there is no host, and in a sheet from
 * "Connect a computer" once there is one; the sheet says when a new computer
 * arrives. The manual covers the rest, such as running it in Docker on an
 * always-on computer.
 */
import { useState } from "react";
import { CircleCheck } from "lucide-react";
import { Button } from "@/components/ui/button";
import { ModelMakerMark } from "@/app/components/ModelMakerMark";
import { PRODUCT_NAME } from "@/app/product-name";
import { AGENT_KINDS, AGENT_SIGN_IN_COMMANDS, type AgentHostView } from "../../../../shared/agent-hosts";
import { CopyCommand, DocsLink, ResponsiveSheet, TOUCH_BUTTON } from "../settings-ui";
import { AGENT_MAKERS, agentLabel, agentsDownloadHere, connectCommandHere, OTTI_CONNECT, terminalHere, YOUR_AGENTS_DOCS } from "./agent-names";

/** The three steps: run the command, approve its code, sign in to the agents there. */
export function ConnectSteps({ connectCommand }: { connectCommand: string }) {
  // Octomerge Connect starts from npm: the computer needs Node.js (the manual's "What you need").
  const needsNode = /^npx\s/.test(connectCommand.trim());
  return (
    <ol className="min-w-0 space-y-4">
      <li className="min-w-0 space-y-1.5">
        <p className="text-sm font-medium">1. In {terminalHere()} on the computer, run</p>
        <CopyCommand command={connectCommandHere(connectCommand)} label="connect command" />
        <p className="text-xs text-muted-foreground">
          {needsNode ? "It needs Node.js 18 or newer. " : null}
          The first start downloads the agents you use, up to {agentsDownloadHere().most} MB; later starts reuse them.
        </p>
        <p className="text-xs text-muted-foreground">
          It keeps running: leave it open while chats use the computer&apos;s agents. On a computer that is always on, you can run it in Docker instead.{" "}
          <DocsLink {...YOUR_AGENTS_DOCS.docker}>Run it in Docker</DocsLink>
        </p>
      </li>
      <li className="min-w-0 space-y-1">
        <p className="text-sm font-medium">2. Approve the code it shows</p>
        <p className="text-xs text-muted-foreground">Open the link it prints and approve the code if it matches. The computer then appears on this page with its agents.</p>
      </li>
      <li className="min-w-0 space-y-1.5">
        <p className="text-sm font-medium">3. Sign in to each agent on that computer</p>
        <p className="text-xs text-muted-foreground">
          With the agent&apos;s own command, in {terminalHere()} there. Agents already signed in need nothing more; their sign-ins stay on the computer, and {PRODUCT_NAME} never
          sees them. For an agent that {OTTI_CONNECT.name} installed itself, this page shows the command to run once the computer is connected.
        </p>
        <ul className="min-w-0 space-y-1.5 pt-0.5 text-xs">
          {AGENT_KINDS.map((kind) => (
            <li key={kind} className="flex min-w-0 flex-wrap items-center gap-x-3 gap-y-1">
              <span className="flex w-28 shrink-0 items-center gap-2 font-medium">
                <ModelMakerMark maker={AGENT_MAKERS[kind]} />
                {agentLabel(kind)}
              </span>
              <code className="min-w-0 break-all rounded bg-muted px-1.5 py-0.5 font-mono text-foreground">{AGENT_SIGN_IN_COMMANDS[kind]}</code>
            </li>
          ))}
        </ul>
      </li>
    </ol>
  );
}

/**
 * "Connect a computer": the steps in a sheet. Mount it to open it: the
 * hosts there when it opened are the ones it doesn't announce.
 */
export function ConnectComputerSheet({ connectCommand, hosts, onClose }: { connectCommand: string; hosts: readonly AgentHostView[]; onClose: () => void }) {
  const [known] = useState(() => new Set(hosts.map((host) => host.id)));
  const arrived = hosts.filter((host) => !known.has(host.id));
  return (
    <ResponsiveSheet
      open
      wide
      onOpenChange={(open) => !open && onClose()}
      title="Connect a computer"
      description={`${OTTI_CONNECT.name} runs the agents signed in on your computer and brings them into your chats.`}
      footer={
        <Button type="button" className={TOUCH_BUTTON} onClick={onClose}>
          Done
        </Button>
      }
    >
      <div className="min-w-0 space-y-4">
        <ConnectSteps connectCommand={connectCommand} />
        {arrived.length ? (
          <div role="status" className="space-y-1 rounded-lg border border-emerald-500/40 bg-emerald-500/5 px-3 py-2.5 text-sm">
            {arrived.map((host) => (
              <p key={host.id} className="flex min-w-0 items-center gap-2 text-emerald-700 dark:text-emerald-400">
                <CircleCheck aria-hidden className="size-4 shrink-0" />
                <span className="min-w-0 [overflow-wrap:anywhere]">
                  <span className="font-mono font-medium">{host.label}</span> is connected.
                </span>
              </p>
            ))}
          </div>
        ) : null}
      </div>
    </ResponsiveSheet>
  );
}
