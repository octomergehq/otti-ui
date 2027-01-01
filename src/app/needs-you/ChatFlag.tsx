/**
 * Over the message box of a flagged chat: Snooze and Unflag. A flag says only that the user is to open the chat, so nothing more
 * stands there: what they have to do is in the agent's message. They stand at the chat's end: while the reader is scrolled up
 * (`away`) the text under them is theirs to read, and above a phone's keyboard there is no room (composer.css). They keep their
 * place meanwhile, so that nothing moves as they go and come.
 */
import { useState } from "react";
import { Clock } from "lucide-react";
import { cn } from "@/lib/utils";
import { SnoozeMenu } from "./SnoozeMenu";
import { snoozeChats, unflagChats, useNeedsYouChats, type NamedChat } from "./needs-you";

const CHIP =
  "pointer-events-auto inline-flex h-8 cursor-pointer items-center gap-1.5 rounded-full border px-3.5 text-xs font-medium shadow-sm transition-colors focus-visible:outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50 touch:h-9 touch:px-4 touch:text-[13px]";

export function ChatFlag({ chat, away }: { chat: NamedChat; away: boolean }) {
  const { chats } = useNeedsYouChats();
  const [snoozing, setSnoozing] = useState(false);
  if (!chats.get(chat.id)?.flagged) return null;
  return (
    <div role="group" aria-label="This chat is flagged" className={cn("chat-flag pointer-events-none mb-2 flex justify-end gap-2", away && "invisible")}>
      <SnoozeMenu
        open={snoozing}
        onOpenChange={setSnoozing}
        onSnooze={(until) => void snoozeChats([chat], until)}
        side="top"
        trigger={
          <button type="button" className={cn(CHIP, "border-border bg-background hover:bg-muted")}>
            <Clock aria-hidden="true" className="size-3.5" />
            Snooze
          </button>
        }
      />
      <button type="button" onClick={() => void unflagChats([chat])} className={cn(CHIP, "border-emerald-700 bg-emerald-700 text-white hover:bg-emerald-800")}>
        Unflag
      </button>
    </div>
  );
}
