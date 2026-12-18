/**
 * What the app's top bars share: a chat's display name, the phone's sidebar
 * button and the shapes the branch header (`src/app/branch/BranchHeader.tsx`)
 * draws from. The header itself grew out of this file's former phone and
 * desktop chat bars.
 */
import { Menu } from "lucide-react";
import { cn } from "@/lib/utils";
import { getDisplayChatSessionName, type ChatSessionDisplayInput } from "../../../shared/chat-session-display";
import type { SessionExecutionRow } from "./SessionExecutionIndicator";
import type { SubagentLocation } from "./session-family";

/** Another chat of this conversation: the parent of a subagent, or one of its subagents. */
export type ChatHeaderSessionLink = SessionExecutionRow & {
  id: string;
  name: string;
  href: string;
  /** Set when the chat works in another checkout than this one: its branch, and its project where that is another. */
  location?: SubagentLocation;
};

export interface ChatHeaderRepositoryState {
  additions: number;
  deletions: number;
  filesChanged: number;
  remoteBehind: number | null;
  remoteAhead: number | null;
  remoteExists: boolean | null;
  remoteError?: string | null;
  isLoading?: boolean;
  isStale?: boolean;
  /** Why a successful response is still stale; shown when no request error explains the staleness. */
  staleReason?: string | null;
  error?: string | null;
}

export function getMobileChatHeaderSessionName(session: ChatSessionDisplayInput | null | undefined): string {
  if (!session) return "Chat";
  if (!session.name?.trim() && !session.fixedMode) return "New Chat";
  return getDisplayChatSessionName(session);
}

/** The round icon buttons at the ends of the top bar: the sidebar's, and the preview's close button. */
export const TOP_BAR_ICON_BUTTON =
  "relative flex size-9 shrink-0 cursor-pointer items-center justify-center rounded-full transition-colors hover:bg-muted/80 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/50";

/** The phone's sidebar button, with a dot while another chat is unseen. */
export function SidebarToggleButton({ onToggle, unseen, className }: { onToggle?: () => void; unseen?: boolean; className?: string }) {
  return (
    <button
      type="button"
      onClick={onToggle}
      className={cn(TOP_BAR_ICON_BUTTON, className)}
      aria-label={unseen ? "Open sidebar, unseen chats" : "Open sidebar"}
    >
      <Menu className="size-5" />
      {unseen ? <span aria-hidden="true" className="absolute right-1.5 top-1.5 size-2 rounded-full bg-sky-500 ring-2 ring-background dark:bg-sky-400" /> : null}
    </button>
  );
}
