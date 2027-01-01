/**
 * Over the message box of a flagged chat: Snooze, and Done, which takes the flag off. A flag says only that the user is to open the
 * chat, so nothing more stands there: what they have to do is in the agent's message. They stand at the chat's end: while the
 * reader is scrolled up (`away`) the text under them is theirs to read, and above a phone's keyboard there is no room
 * (composer.css). They keep their place meanwhile, so that nothing moves as they go and come.
 */
import { useState } from "react";
import { Clock } from "lucide-react";
import { cn } from "@/lib/utils";
import { SnoozeMenu } from "./SnoozeMenu";
import { snoozeChats, unflagChats, useNeedsYouChats, type MarkedChat } from "./needs-you";

const CHIP =
  "pointer-events-auto inline-flex h-8 cursor-pointer items-center gap-1.5 rounded-full border px-3.5 text-xs font-medium shadow-sm transition-colors focus-visible:outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50 touch:h-9 touch:px-4 touch:text-[13px]";

export function ChatFlag({ chat, away }: { chat: MarkedChat; away: boolean }) {
  const { chats } = useNeedsYouChats();
  const [snoozing, setSnoozing] = useState(false);
  if (!chats.get(chat.id)?.flagged) return null;
  // While the times show, a tap beside them only closes them: Done stands right under them.
  const chip = cn(CHIP, snoozing && "pointer-events-none");
  return (
    <div role="group" aria-label="This chat is flagged" className={cn("chat-flag pointer-events-none mb-2 flex justify-end gap-2", away && "invisible")}>
      <SnoozeMenu
        open={snoozing}
        onOpenChange={setSnoozing}
        onSnooze={(until) => void snoozeChats([chat], until)}
        side="top"
        // No sheet on a phone, as with every menu of a chat: in the iPhone app a sheet over a page that the window scrolls lets go of it
        // with each touch and holds it again, so the chat jumps, and the web view drops the tap.
        sheet={false}
        trigger={
          <button type="button" className={cn(chip, "border-border bg-background hover:bg-muted")}>
            <Clock aria-hidden="true" className="size-3.5" />
            Snooze
          </button>
        }
      />
      <button type="button" onClick={() => void unflagChats([chat])} className={cn(chip, "border-emerald-700 bg-emerald-700 text-white hover:bg-emerald-800")}>
        Done
      </button>
    </div>
  );
}
