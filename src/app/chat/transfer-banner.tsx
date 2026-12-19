/**
 * Running transfers above the composer, in the running-processes
 * banner's style: "1 transfer running in this chat", then one line per
 * transfer (at most 3, then "N more") with its file name, bytes, time left
 * and Cancel. Like the composer's other banners it has the page's background
 * and a grey border, so it follows the theme. A transfer runs while the agent
 * continues, so its row may be folded away by then; the file name reveals the
 * row that started it.
 */
import { ArrowLeftRight } from "lucide-react";
import type { TransferProgress } from "../../../shared/artifact-transfer-progress";
import { Button } from "@/components/ui/button";
import { formatTimeLeft, formatTransferAmount } from "./transfer-display";
import { useTransferCancel, useTransfers } from "./transfer-progress";

export function TransfersBanner({ onReveal }: { /** Scroll to the call that started the transfer and open its segment. */ onReveal?: (toolCallId: string) => void }) {
  const running = useTransfers().filter((transfer) => transfer.state === "running");
  if (!running.length) return null;
  return (
    <div className="rounded-lg border border-border bg-background px-3 py-2 text-xs text-foreground">
      <div className="flex min-w-0 items-start gap-2">
        <ArrowLeftRight aria-hidden className="mt-0.5 h-4 w-4 shrink-0" />
        <div className="min-w-0 flex-1 space-y-1">
          <div className="font-medium">
            {running.length} transfer{running.length === 1 ? "" : "s"} running in this chat
          </div>
          {running.slice(0, 3).map((transfer) => (
            <TransferBannerLine key={transfer.operationId} transfer={transfer} onReveal={onReveal} />
          ))}
          {running.length > 3 ? <div className="text-muted-foreground">{running.length - 3} more</div> : null}
        </div>
      </div>
    </div>
  );
}

function TransferBannerLine({ transfer, onReveal }: { transfer: TransferProgress; onReveal?: (toolCallId: string) => void }) {
  const cancel = useTransferCancel(transfer);
  const toolCallId = transfer.toolCallId;
  const facts = [formatTransferAmount(transfer.acknowledged, transfer.total), transfer.etaSeconds !== null ? formatTimeLeft(transfer.etaSeconds) : undefined]
    .filter(Boolean)
    .join(" · ");
  return (
    <div className="flex min-w-0 items-center gap-2">
      <div className="flex min-w-0 flex-1 items-baseline gap-2">
        {toolCallId && onReveal ? (
          <button
            type="button"
            onClick={() => onReveal(toolCallId)}
            title={`Show the call that started ${transfer.filename}`}
            className="min-w-0 cursor-pointer truncate rounded-sm font-mono text-xs text-foreground underline-offset-2 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/50"
          >
            {transfer.filename}
          </button>
        ) : (
          <span className="min-w-0 truncate font-mono text-xs text-foreground">{transfer.filename}</span>
        )}
        <span className="shrink-0 tabular-nums text-muted-foreground">{facts}</span>
      </div>
      {cancel.available ? (
        <Button
          type="button"
          variant="ghost"
          size="sm"
          className="h-6 shrink-0 px-2 text-xs"
          disabled={cancel.requested && !cancel.error}
          title={cancel.error}
          onClick={() => void cancel.request()}
        >
          {cancel.error ? "Cancellation unconfirmed" : cancel.requested ? "Cancelling" : "Cancel"}
        </Button>
      ) : null}
    </div>
  );
}
