/**
 * What a branch holds, in a table's Chats cell: how many chats are on it and, with the sub-agents' icon, how many
 * sub-agents work on it, which can be another branch's chat's. A branch with sub-agents alone shows just those.
 */
import type { ReactNode } from "react";
import { Bot } from "lucide-react";
import { cn } from "@/lib/utils";
import { DATA_TABLE_QUIET_TEXT_CLASS } from "@/components/ui/data-table";
import { countChatsAndSubagents } from "@/app/chat-counts";

/** `note`: what its tooltip says after the numbers. */
export function ChatCounts({ chats, subagents, note, children }: { chats: number; subagents: number; note?: string; children?: ReactNode }) {
  const words = [countChatsAndSubagents(chats, subagents), note].filter(Boolean).join(", ");
  return (
    <span className="flex items-center justify-end gap-1.5 text-xs tabular-nums">
      <span title={words} className="flex items-center gap-1.5">
        <span className="sr-only">{words}</span>
        {chats || !subagents ? (
          <span aria-hidden="true" className={chats ? "text-foreground" : DATA_TABLE_QUIET_TEXT_CLASS}>
            {chats.toLocaleString()}
          </span>
        ) : null}
        {/* Its place is kept without sub-agents, so that the chats' numbers stand under each other. */}
        <span aria-hidden="true" className={cn("inline-flex min-w-9 items-center gap-0.5 text-[11px]", DATA_TABLE_QUIET_TEXT_CLASS)}>
          {subagents ? (
            <>
              <Bot className="size-3" />
              {subagents.toLocaleString()}
            </>
          ) : null}
        </span>
      </span>
      {children}
    </span>
  );
}

/** The order of the Chats column: by chats, then by sub-agents. */
export const compareChatCounts = (left: { chats: number; subagents: number }, right: { chats: number; subagents: number }) => left.chats - right.chats || left.subagents - right.subagents;
