import { Bot, ExternalLink, MessageSquare } from "lucide-react";
import type { MessageAttributionInput } from "../../../shared/message-origin";
import { describeMessageOrigin, describeMessageWorkerMove, formatMessageAttribution } from "../../../shared/message-origin";
import { AGENT_MESSAGE_KIND_LABELS, normalizeAgentMessageKind } from "@ricsam/r5d-api/message-kind";
import { ToolDisclosureRow } from "./tool-code-box";
import { useNamesWorkers, useSessionHref } from "./chat-access";
import { SessionMentionMarkdown } from "./user-message-content";

/** Peer reports are input to the agent, not words authored by the person.
 * A message that moved this chat to another worker says so, and one
 * its sender gave a kind is labelled by it, such as "Agent report".
 * Session links in it read as chips, as in the person's own messages. */
export function AgentMessageRow({ content, origin, sender, workerMove, messageKind }: MessageAttributionInput & { content: string }) {
  const sessionHref = useSessionHref();
  // A teammate's read names no worker.
  const naming = { workers: useNamesWorkers() };
  const attribution = describeMessageOrigin({ origin, sender }, naming);
  const move = describeMessageWorkerMove(workerMove, naming);
  const agent = origin?.kind === "agent" ? origin : null;
  const kind = normalizeAgentMessageKind(messageKind);
  const label = agent ? `Agent ${kind ?? "message"}` : kind ? AGENT_MESSAGE_KIND_LABELS[kind] : "Message";
  return (
    <div className="py-1" title={formatMessageAttribution({ origin, sender, workerMove, messageKind: kind }, naming)}>
      <ToolDisclosureRow
        label={label}
        icon={agent ? <Bot aria-hidden className="size-3.5 shrink-0" /> : <MessageSquare aria-hidden className="size-3.5 shrink-0" />}
        summary={move ? `${attribution.label} · ${move}` : attribution.label}
        expansionKey="peer-message"
        action={agent ? (
          <a
            href={sessionHref(agent.sessionId, `/workspace/chat/${encodeURIComponent(agent.sessionId)}`)}
            className="inline-flex h-7 shrink-0 items-center gap-1 rounded px-2 text-xs text-muted-foreground hover:bg-muted hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            aria-label={`Open the chat it came from: ${agent.sessionName ?? agent.sessionId}`}
          ><ExternalLink aria-hidden className="size-3" />Open</a>
        ) : undefined}
      >
        <SessionMentionMarkdown content={content} className="prose prose-sm max-w-none dark:prose-invert [&_p]:mb-2 [&_p:last-child]:mb-0 word-break-break-all" />
      </ToolDisclosureRow>
    </div>
  );
}
