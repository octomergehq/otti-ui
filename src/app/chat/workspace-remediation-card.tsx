import { CirclePause, CirclePlay, CircleSlash, ExternalLink, MessageSquareText, ShieldCheck } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  workspaceIncidentKindProse,
  workspaceRemediationAgentLabel,
  workspaceRemediationChatPath,
  type RemediationWorkerGone,
  type WorkspaceRemediationNoticeRef,
} from "../../../shared/workspace-remediation";
import { CodeBox, DetailList, ToolDisclosureRow } from "./tool-code-box";
import { withoutWorkerNames } from "../../../shared/message-origin";
import { useWorkspaceRemediations } from "@/app/workspace-remediation";
import { useNamesWorkers, useSessionHref } from "./chat-access";

/** How each kind of remediation notice shows: the pause and the Resumed
 * marker are for the user only, the remediation agent's message (and, in
 * older transcripts, the outcome every paused session received)
 * is what the agent read. */
const CARDS: Record<WorkspaceRemediationNoticeRef["state"], { title: string; Icon: typeof CirclePause; status: string; lines: number }> = {
  paused: { title: "Paused for workspace remediation", Icon: CirclePause, status: "continues by itself", lines: 6 },
  resumed: { title: "Resumed after workspace remediation", Icon: CirclePlay, status: "continues where it stopped", lines: 6 },
  message: { title: "Message from the workspace remediation", Icon: MessageSquareText, status: "the agent read this", lines: 24 },
  outcome: { title: "Workspace remediation finished", Icon: ShieldCheck, status: "resumed", lines: 24 },
};

/** The Resumed marker of a remediation that nobody finished, since its worker
 * is gone: the task goes on where another installation runs under the worker's
 * name, and needs another worker otherwise. */
const endedCard = (ended: RemediationWorkerGone) => ({
  title: "Workspace remediation ended",
  Icon: CircleSlash,
  status: ended === "replaced" ? "continues where it stopped" : "needs another worker",
  lines: 6,
});

/** A platform notice about the workspace remediation of this conversation's
 * worker: its run paused for it, the remediation's end resumed it, or the
 * remediation agent told it what changed. A card of its own
 * in the conversation, never folded into the tool work around it, with the
 * remediation chat a click away. */
export function WorkspaceRemediationCard({ remediation, content }: { remediation: WorkspaceRemediationNoticeRef; content: string }) {
  const sessionHref = useSessionHref();
  // A teammate's read names no worker, in the card or in the platform's notice.
  const namesWorkers = useNamesWorkers();
  const workerLabel = namesWorkers ? remediation.workerLabel : undefined;
  const text = namesWorkers ? content : withoutWorkerNames(content, [remediation.workerLabel]);
  const card = remediation.state === "resumed" && remediation.ended ? endedCard(remediation.ended) : (CARDS[remediation.state] ?? CARDS.paused);
  // The owner's own remediations: the one a pause names, while no agent works on it.
  const { incidents } = useWorkspaceRemediations();
  const needsYou = remediation.state === "paused" && incidents.some((incident) => incident.id === remediation.incidentId && incident.needsUser);
  const { Icon } = card;
  const kind = workspaceIncidentKindProse(remediation.kind);
  return (
    <div className="w-full chat-max-width" role="status" aria-label={card.title}>
      <ToolDisclosureRow
        label={card.title}
        icon={<Icon aria-hidden className="size-3.5 shrink-0" />}
        summary={
          <span>
            {workerLabel ? `· worker ${workerLabel} ` : ""}· {kind} · {needsYou ? "needs you" : card.status}
          </span>
        }
        expansionKey={`workspace-remediation:${remediation.state}:${remediation.incidentId}`}
        action={
          <Button asChild variant="ghost" size="sm" className="h-7 shrink-0 gap-1.5 px-2 text-xs">
            <a
              href={sessionHref(remediation.remediationSessionId, workspaceRemediationChatPath(remediation))}
              aria-label={`Open the remediation chat (${workspaceRemediationAgentLabel(remediation.kind)})`}
            >
              <ExternalLink aria-hidden className="h-3 w-3" />
              Remediation chat
            </a>
          </Button>
        }
      >
        <DetailList items={[["worker", workerLabel], ["incident", remediation.incidentId], ["kind", kind]]} />
        <CodeBox className="mt-1.5" text={text} expansionKey="notice" lines={card.lines} />
      </ToolDisclosureRow>
    </div>
  );
}
