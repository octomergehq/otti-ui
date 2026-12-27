import { ExternalLink, GitBranch } from "lucide-react";
import { Button } from "@/components/ui/button";
import type { SubagentFinishedSignal } from "../../../shared/conversation";
import { CodeBox, DetailList, PartNote, ToolDisclosureRow } from "./tool-code-box";
import { useSessionHref } from "./chat-access";

export function subagentFinishedTitle(status: SubagentFinishedSignal["status"], ordinal?: number): string {
  const subject = ordinal === undefined ? "Sub-agent" : `Sub-agent ${ordinal}`;
  if (status === "completed") return `${subject} finished`;
  if (status === "failed") return `${subject} failed`;
  return `${subject} stopped`;
}

export function subagentSessionPath(projectId: string, subagent: Pick<SubagentFinishedSignal, "sessionId" | "branchName">): string {
  return `/b/${encodeURIComponent(projectId)}/${encodeURIComponent(subagent.branchName)}/chat/${encodeURIComponent(subagent.sessionId)}`;
}

/** Platform-originated notice rendered in place of the user bubble that carries it. `projectId`
 * is this conversation's project; a child in another project links to its own project. */
export function SubagentFinishedCard({
  subagent,
  ordinal,
  content,
  projectId,
}: {
  subagent: SubagentFinishedSignal;
  ordinal?: number;
  content: string;
  projectId?: string;
}) {
  const sessionHref = useSessionHref();
  const title = subagentFinishedTitle(subagent.status, ordinal);
  const childProjectId = subagent.projectId ?? projectId;
  const otherProject = subagent.projectId && subagent.projectId !== projectId ? (subagent.projectPath ?? null) : null;
  // The user's reason for stopping this subagent from its chat. The
  // notice is recorded display data, so only a string is shown.
  const stopReason = typeof subagent.stopReason === "string" && subagent.stopReason.trim() ? subagent.stopReason : null;
  return (
    <div className="w-full chat-max-width" role="status" aria-label={title}>
      <ToolDisclosureRow
        label={title}
        icon={<GitBranch aria-hidden className="size-3.5 shrink-0" />}
        summary={<span title={subagent.branchName}>· {subagent.branchName}</span>}
        expansionKey={`subagent-finished:${subagent.sessionId}`}
        action={childProjectId ? (
          <Button asChild variant="ghost" size="sm" className="h-7 shrink-0 gap-1.5 px-2 text-xs">
            <a
              href={sessionHref(subagent.sessionId, subagentSessionPath(childProjectId, subagent))}
              aria-label={otherProject ? `Open sub-agent in ${otherProject} on ${subagent.branchName}` : `Open sub-agent on ${subagent.branchName}`}
            >
              <ExternalLink aria-hidden className="h-3 w-3" />
              Open
            </a>
          </Button>
        ) : null}
      >
        <DetailList
          items={[
            ["status", subagent.status],
            ["reason", stopReason ? <span className="whitespace-pre-wrap font-sans">{stopReason}</span> : null],
            ["project", otherProject],
            ["branch", subagent.branchName],
          ]}
        />
        <PartNote className="mt-1.5">The agent was notified automatically and decides whether to merge or discard the branch.</PartNote>
        <CodeBox className="mt-1.5" text={content} expansionKey="notification" />
      </ToolDisclosureRow>
    </div>
  );
}
