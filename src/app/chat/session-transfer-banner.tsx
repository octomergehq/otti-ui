import { Loader2 } from "lucide-react";
import type { SessionTransfer } from "../../../shared/session-transfer";
import { sessionTransferMessage } from "../../../shared/session-transfer";
import { ChatBanner } from "./chat-banner";

/** A move of this chat to another worker, in progress (plan 7.4). The move
 * runs to its end by itself, and the chat's next read settles one whose
 * process stopped, so the banner shows where it is and offers nothing to
 * retry. */
export function SessionTransferBanner({ transfer }: { transfer?: SessionTransfer | null }) {
  if (!transfer) return null;
  return (
    <ChatBanner
      type="info"
      message={
        <span role="status" className="inline-flex items-center gap-1.5">
          <Loader2 className="h-3.5 w-3.5 shrink-0 animate-spin motion-reduce:animate-none" aria-hidden="true" />
          {sessionTransferMessage(transfer)}
        </span>
      }
    />
  );
}
