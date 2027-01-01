import { ChevronDown, ChevronRight, CloudOff, ShieldAlert } from "lucide-react";
import type { ModelProviderFailureNotice, ModelProviderUnavailableNotice } from "../../../shared/model-provider-unavailable";
import {
  isAgentRefusalNotice,
  isSafetyRefusalNotice,
  modelProviderFailureDetail,
  modelProviderFailureTitle,
  modelProviderUnavailableDetail,
  modelProviderUnavailableTitle,
  safetyRefusalAction,
  safetyRefusalSummary,
} from "../../../shared/model-provider-unavailable";
import { withoutWorkerNames } from "../../../shared/message-origin";
import { AgentNote } from "../settings/agents/agent-parts";
import { useNamesWorkers } from "./chat-access";
import { useChatExpansion } from "./chat-expansion-state";

/** A provider's plain text with its web addresses as links: an explanation of a refusal often names a page about it. */
function TextWithLinks({ text }: { text: string }) {
  return (
    <>
      {text.split(/(https?:\/\/[^\s<>"“”]*[^\s<>"“”.,;:!?)\]}'’])/).map((part, index) =>
        // The capture group puts every address at an odd index.
        index % 2 ? (
          <a key={index} href={part} target="_blank" rel="noreferrer noopener" className="underline underline-offset-2 hover:text-foreground">
            {part}
          </a>
        ) : (
          part
        ),
      )}
    </>
  );
}

/** Immutable failure history; the session's Resume button continues it, and after a safety refusal a message does too. */
export function ModelFailureCard({ notice }: { notice: ModelProviderFailureNotice }) {
  const namesWorkers = useNamesWorkers();
  const title = modelProviderFailureTitle(notice);
  // The provider answered: what it said of its refusal, then what the user can do.
  const refusal = isSafetyRefusalNotice(notice) ? (notice.safetyRefusal ?? {}) : null;
  const paragraphs = refusal ? [safetyRefusalSummary(refusal), safetyRefusalAction(refusal)] : [modelProviderFailureDetail(notice)];
  const Icon = refusal ? ShieldAlert : CloudOff;
  return <div className="flex justify-start">
    <div className="w-full chat-max-width rounded-lg border border-destructive/30 bg-background px-3 py-3 text-sm" role="status" aria-label={title}>
      <div className="flex items-start gap-3">
        <div className="rounded-md bg-destructive/10 p-2 text-destructive"><Icon className="h-4 w-4" /></div>
        <div className="min-w-0 flex-1 space-y-1.5">
          <p className="font-medium text-foreground">{title}</p>
          {/* Why an agent of Your agents couldn't take the turn is the server's own text: a command in it stands in backticks,
              and a teammate's read names no computer in it. */}
          {isAgentRefusalNotice(notice) ? <AgentNote text={namesWorkers ? notice.error : withoutWorkerNames(notice.error)} /> : paragraphs.map((paragraph) => (
            <p key={paragraph} className="whitespace-pre-wrap break-words text-xs text-muted-foreground"><TextWithLinks text={paragraph} /></p>
          ))}
          {notice.modelId && <p className="break-words font-mono text-xs text-muted-foreground">Model: {notice.modelId}</p>}
        </div>
      </div>
    </div>
  </div>;
}

/** Platform-originated notice rendered in place of the user bubble that carries it:
 * the provider refused a model step and the platform retries it at `retryAt`. */
export function ProviderUnavailableCard({ notice, content }: { notice: ModelProviderUnavailableNotice; content: string }) {
  const [expanded, setExpanded] = useChatExpansion(`provider-unavailable:${notice.retryAt}:${notice.consecutive}`);
  const title = modelProviderUnavailableTitle(notice);
  const retryAt = new Date(notice.retryAt);
  return (
    <div className="flex justify-start">
      <div className="w-full chat-max-width rounded-lg border border-border bg-background px-3 py-3 text-sm" role="status" aria-label={title}>
        <div className="flex items-start gap-3">
          <div className="rounded-md bg-destructive/10 p-2 text-destructive">
            <CloudOff className="h-4 w-4" />
          </div>
          <div className="min-w-0 flex-1 space-y-1.5">
            <p className="font-medium text-foreground">{title}</p>
            <p className="break-words font-mono text-xs text-muted-foreground">{modelProviderUnavailableDetail(notice)}</p>
            <p className="text-xs text-muted-foreground">
              {notice.attempts} attempt{notice.attempts === 1 ? "" : "s"} failed
              {notice.consecutive > 1 ? ` (${notice.consecutive} steps in a row)` : ""}. Retrying automatically at{" "}
              <time dateTime={notice.retryAt}>{Number.isNaN(retryAt.getTime()) ? notice.retryAt : retryAt.toLocaleString()}</time>.
            </p>
            <button
              type="button"
              onClick={() => setExpanded((value) => !value)}
              className="inline-flex items-center gap-1 text-xs text-muted-foreground transition-colors hover:text-foreground"
            >
              {expanded ? <ChevronDown className="h-3 w-3" /> : <ChevronRight className="h-3 w-3" />}
              {expanded ? "Hide notice" : "Show notice"}
            </button>
            {expanded && (
              <pre className="max-h-80 overflow-auto whitespace-pre-wrap break-words rounded-md bg-muted/40 p-2 text-xs text-foreground">{content}</pre>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
