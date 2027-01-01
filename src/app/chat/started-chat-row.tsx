/**
 * A chat the user started, as a row: its message's first line, its project and how long ago that was. The row opens the
 * chat, and × beside it dismisses it. New Chat's list has one for each chat (started-chats-view.tsx), and so has a message
 * of its queue once it is sent (new-chat-queue-view.tsx).
 */
import type { ReactNode } from "react";
import { Link } from "@richie-router/react";
import { Check, CircleAlert, CircleArrowUp, FilePen, FolderOpen, MessageSquareDashed, X, type LucideIcon } from "lucide-react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import type { Icon } from "@/app/sidebar/project-icons";
import { NoProjectTile, ProjectTile } from "@/app/sidebar/ProjectTile";
import { rowAge, rowAgeWords } from "@/app/sidebar/row-age";
import { showWholeName } from "@/app/sidebar/row-parts";
import type { StartedChat } from "../../../contract";
import { APP_ROUTE_PATHS } from "../route-paths";
import { withReferenceNames } from "./artifact-reference";
import { useChatGone } from "./deleted-chats";

export type StartedChatView = Omit<StartedChat, "dismissed">;

/** What the chat holds, by its row's mark, and what its row says when nothing in it says more. */
const KINDS: Record<StartedChat["kind"], { icon: LucideIcon; label: string; untitled: string }> = {
  sent: { icon: Check, label: "Sent", untitled: "New Chat" },
  draft: { icon: FilePen, label: "Draft", untitled: "Not sent yet" },
  empty: { icon: MessageSquareDashed, label: "Not started", untitled: "Empty chat" },
};
/** A first message that New Chat still brings, from another browser: how far it is. */
const ARRIVING: Record<NonNullable<StartedChat["arriving"]>, { icon: LucideIcon; label: string; untitled: string }> = {
  sending: { icon: CircleArrowUp, label: "Sending", untitled: "New Chat" },
  stopped: { icon: CircleAlert, label: "Not sent", untitled: "New Chat" },
};

/** The longest title a tooltip repeats. */
const TOOLTIP_MAX = 300;

function ChatLink({ chat, className, title, children }: { chat: StartedChatView; className: string; title: string; children: ReactNode }) {
  const whole = title.length > TOOLTIP_MAX ? `${title.slice(0, TOOLTIP_MAX).trimEnd()}…` : title;
  const shared = { className, onPointerEnter: (event: { currentTarget: HTMLElement }) => showWholeName(event.currentTarget, event.currentTarget, whole), children };
  return chat.project ? (
    <Link to={APP_ROUTE_PATHS.branchChat} params={{ projectId: chat.project.id, branchName: chat.branchName ?? "", sessionId: chat.id }} {...shared} />
  ) : (
    <Link to={APP_ROUTE_PATHS.workspaceChat} params={{ sessionId: chat.id }} {...shared} />
  );
}

/** `icon`: its project's. */
export function StartedChatRow({ chat, icon, now, onDismiss }: { chat: StartedChatView; icon?: Icon; now: Date; onDismiss?: () => void }) {
  const { icon: Mark, label, untitled } = chat.arriving ? ARRIVING[chat.arriving] : KINDS[chat.kind];
  const title = withReferenceNames(chat.title, chat.id).trim();
  // Deleted in this tab: at once, before the list is read again.
  if (useChatGone(chat.id)) return null;
  return (
    <li className="flex items-center rounded-xl border border-border/70 bg-background text-sm" data-started-chat={chat.id} data-started-kind={chat.kind}>
      <ChatLink
        chat={chat}
        title={title}
        className={cn("group/chat flex min-w-0 flex-1 items-center gap-2 rounded-xl py-2.5 pl-3 outline-none focus-visible:ring-2 focus-visible:ring-ring/50", !onDismiss && "pr-3")}
      >
        <Mark
          className={cn(
            "size-4 shrink-0",
            chat.arriving === "sending" ? "text-cyan-600 motion-safe:animate-pulse dark:text-cyan-400" : chat.arriving ? "text-amber-700 dark:text-amber-400" : chat.kind === "sent" ? "text-emerald-600 dark:text-emerald-400" : "text-muted-foreground",
          )}
          aria-hidden="true"
        />
        {/* The mark alone says that a message was sent; a draft and an empty chat say so. */}
        <span className={chat.kind === "draft" ? "shrink-0 text-muted-foreground" : "sr-only"}>{label}</span>
        {/* On a phone, where a line holds a few words, two lines of it. */}
        <span data-row-name="" className={cn("min-w-0 flex-1 truncate group-hover/chat:underline @max-[480px]/chats:line-clamp-2 @max-[480px]/chats:whitespace-normal", !title && "text-muted-foreground")}>
          {title || untitled}
        </span>
        <span className="flex shrink-0 items-center gap-1.5 pl-1 text-xs text-muted-foreground" title={chat.project ? `${chat.project.slug} / ${chat.branchName}` : "No project"}>
          {icon ? <ProjectTile icon={icon} size={14} /> : chat.project ? <FolderOpen className="size-3.5" aria-hidden="true" /> : <NoProjectTile />}
          <span className="max-w-40 truncate @max-[480px]/chats:sr-only">{chat.project?.slug ?? "No project"}</span>
        </span>
        <time dateTime={chat.createdAt} title={new Date(chat.createdAt).toLocaleString()} className="w-8 shrink-0 text-right text-xs tabular-nums text-muted-foreground">
          <span aria-hidden="true">{rowAge(chat.createdAt, now)}</span>
          <span className="sr-only">{rowAgeWords(chat.createdAt, now, "created")}</span>
        </time>
      </ChatLink>
      {onDismiss ? (
        <Button
          type="button"
          variant="ghost"
          size="icon"
          // On a phone a finger may miss it by 8px.
          className="relative mx-1.5 size-7 shrink-0 cursor-pointer text-muted-foreground after:absolute after:-inset-2 after:content-[''] md:after:hidden"
          aria-label="Dismiss"
          title="Dismiss"
          onClick={onDismiss}
        >
          <X className="size-3.5" />
        </Button>
      ) : null}
    </li>
  );
}
