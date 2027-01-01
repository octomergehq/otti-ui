/**
 * What the app's top bars share: a chat's display name, the phone's way back
 * and the shapes the branch header (`src/app/branch/BranchHeader.tsx`)
 * draws from. The header itself grew out of this file's former phone and
 * desktop chat bars.
 */
import { ChevronLeft } from "lucide-react";
import { goBack, pageLeadsToSidebar } from "@/app/navigation/app-history";
import { useEntryMark } from "@/app/navigation/use-app-history";
import { countChats } from "@/app/chat-counts";
import { shownCount } from "@/app/sidebar/NeedsYou";
import { SidebarIcon } from "./SidebarIcon";
import { useSidebarLayout } from "./use-sidebar-layout";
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

/** The round icon buttons at the ends of the top bar, such as the preview's close button. */
export const TOP_BAR_ICON_BUTTON =
  "relative flex size-9 shrink-0 cursor-pointer items-center justify-center rounded-full transition-colors hover:bg-muted/80 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/50";

/**
 * The way back, at the start of every page's top bar on a phone: one step back, to the page before, and from the first
 * page to the sidebar (navigation/app-history.ts), which has an icon of its own. It counts the other chats that need the user.
 */
export function BackButton({ onBack, needsYou = 0, className }: { onBack?: () => void; /** How many other chats need the user. */ needsYou?: number; className?: string }) {
  const toSidebar = pageLeadsToSidebar(useEntryMark());
  const name = toSidebar ? "Open the sidebar" : "Back";
  return (
    <button
      type="button"
      onClick={() => onBack?.()}
      className={cn(
        "-ml-1.5 flex h-9 min-w-9 shrink-0 cursor-pointer items-center justify-center rounded-full text-foreground transition-colors hover:bg-muted/80 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/50",
        // At the same place in every top bar, as in the iPhone app's sidebar over it (`PhoneSidebarHead`).
        toSidebar ? "justify-self-start gap-1.5 px-1.5" : "pr-1",
        needsYou ? "pr-2.5" : null,
        className,
      )}
      aria-label={needsYou ? `${name}, ${countChats(needsYou)} ${needsYou === 1 ? "needs" : "need"} you` : name}
    >
      {toSidebar ? <SidebarIcon className="size-6" /> : <ChevronLeft className="size-6" aria-hidden="true" />}
      {needsYou ? (
        <span aria-hidden="true" className="text-sm font-semibold tabular-nums">
          {shownCount(needsYou)}
        </span>
      ) : null}
    </button>
  );
}

/** The way back on a page without the app's top bar (a chat's file), on a phone where it lies over another page. */
export function PageBackButton({ className }: { className?: string }) {
  const phone = useSidebarLayout() === "phone";
  const { step } = useEntryMark();
  return phone && step > 0 ? <BackButton onBack={() => goBack()} className={className} /> : null;
}
