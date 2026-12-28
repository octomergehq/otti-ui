/**
 * An agent that isn't on a computer, and can be downloaded there: its connector downloads only the agents it finds in use
 * there, and any other when the person asks. Settings → Your agents and the setup inside the desktop app show it alike.
 */
import { useState } from "react";
import { Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { toast } from "@/components/ui/toast";
import { cn } from "@/lib/utils";
import type { AgentHostView, AgentReport } from "../../../../shared/agent-hosts";
import { TOUCH_BUTTON } from "../settings-ui";
import { agentHostsErrorMessage, downloadAgent } from "./agent-hosts-api";
import { agentLabel } from "./agent-names";

/** What an agent that isn't installed says of itself, where its computer can download it. */
export function absentText({ download }: Pick<AgentReport, "download">): string {
  return download?.failed ? "Didn't download" : "Not found on this computer";
}

/** Downloads an agent that isn't on a computer, where it can: about how much, and that it is on its way once asked. */
export function AgentDownloadButton({ host, agent, className }: { host: Pick<AgentHostView, "id" | "label">; agent: AgentReport; className?: string }) {
  const [asking, setAsking] = useState(false);
  const { download } = agent;
  if (!download) return null;
  if (download.running)
    return (
      <span role="status" className={cn("inline-flex items-center gap-1.5 text-sm", className)}>
        <Loader2 aria-hidden className="size-4 shrink-0 animate-spin text-cyan-700 dark:text-cyan-400" />
        Downloading {download.megabytes} MB
      </span>
    );
  const start = async () => {
    setAsking(true);
    try {
      await downloadAgent(host.id, agent.kind);
    } catch (error) {
      toast.error(`Could not download ${agentLabel(agent.kind)} on ${host.label}`, agentHostsErrorMessage(error, "Try again in a moment."));
    } finally {
      setAsking(false);
    }
  };
  return (
    <Button type="button" variant="outline" size="sm" disabled={asking} aria-label={`Download ${agentLabel(agent.kind)}, ${download.megabytes} MB`} className={cn(TOUCH_BUTTON, "shrink-0", className)} onClick={() => void start()}>
      Download {download.megabytes} MB
    </Button>
  );
}
