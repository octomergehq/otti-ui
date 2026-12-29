import { Component, useEffect, useState, type ReactNode } from "react";
import { useNavigate } from "@richie-router/react";
import { MessageSquareOff, Plus, RefreshCw } from "lucide-react";
import { queryClient } from "@/api/client";
import { Button } from "@/components/ui/button";
import { useAccount } from "@/app/account-scope";
import { APP_ROUTE_PATHS } from "@/app/route-paths";
import { useDocumentTitle } from "@/app/document-title";
import { HISTORY_UNAVAILABLE_MESSAGE } from "../../../shared/history-archive";
import { chatSessionQueryKey, isChatNotFoundError, isHistoryMissingError, isHistoryUnavailableError } from "./chat-session-registry";
import { subscribeListedChats, useChatGone } from "./deleted-chats";

type ChatSessionBoundaryProps = { sessionId: string; children: ReactNode };
/** Why the chat could not be shown: deleted while it was open (in this tab or elsewhere), gone, its archived history
 * unreadable for now or its stored copy missing or damaged (cold history), or another failure. */
export type ChatUnavailableReason = "deleted" | "not_found" | "history_unavailable" | "history_missing" | "failed";

/**
 * The chat's page, or what stands in its place. A chat this tab knows is gone (deleted-chats.ts: it deleted the chat,
 * or the chat's transport was answered that it doesn't exist) says it was deleted, and nothing of its page stays
 * mounted to ask for it again: its transport, its file transfers, its composer's checks, its sidebar's tabs. The route
 * keys it by session, so opening another chat starts afresh. A team's own chat is also gone for whoever left the team, for
 * whom its project isn't the team's any more by then: the team's name is kept from before.
 */
export function ChatSessionBoundary({ sessionId, children }: ChatSessionBoundaryProps) {
  const gone = useChatGone(sessionId);
  const teamName = useAccount().team?.name;
  const [ofTeam, setOfTeam] = useState(teamName);
  useEffect(() => {
    if (teamName) setOfTeam(teamName);
  }, [teamName]);
  if (gone) return <ChatUnavailable reason="deleted" ofTeam={ofTeam} />;
  return <ChatLoadBoundary sessionId={sessionId}>{children}</ChatLoadBoundary>;
}

/**
 * Keeps a chat that cannot be loaded inside the normal layout. Without it the
 * chat query's error unmounts the whole app, sidebar included, for any stale
 * link such as one to a deleted chat or `/b/<project>/<branch>/chat/new`.
 */
class ChatLoadBoundary extends Component<ChatSessionBoundaryProps, { failure: { error: unknown } | null }> {
  override state: { failure: { error: unknown } | null } = { failure: null };

  static getDerivedStateFromError(error: unknown) {
    return { failure: { error } };
  }

  private readonly forget = () => queryClient.removeQueries({ queryKey: chatSessionQueryKey(this.props.sessionId), exact: true });
  private readonly retry = () => {
    this.forget();
    this.setState({ failure: null });
  };

  // A chat that wasn't found is there for whoever was added to its team since: it is asked for once more when a list
  // names it, and again whenever it is opened again.
  private stopListening: (() => void) | undefined;
  override componentDidCatch(error: unknown) {
    if (this.stopListening || !isChatNotFoundError(error)) return;
    const stop = subscribeListedChats((sessionIds) => {
      if (!sessionIds.includes(this.props.sessionId)) return;
      stop();
      this.retry();
    });
    this.stopListening = stop;
  }
  override componentWillUnmount() {
    this.stopListening?.();
    if (this.state.failure) this.forget();
  }

  override render() {
    if (!this.state.failure) return this.props.children;
    const { error } = this.state.failure;
    const reason: ChatUnavailableReason = isChatNotFoundError(error) ? "not_found"
      : isHistoryUnavailableError(error) ? (isHistoryMissingError(error) ? "history_missing" : "history_unavailable")
      : "failed";
    return <ChatUnavailable reason={reason} onRetry={this.retry} />;
  }
}

const COPY: Record<ChatUnavailableReason, { title: string; detail: string }> = {
  deleted: { title: "This chat was deleted", detail: "Choose a chat in the sidebar or start a new one." },
  not_found: { title: "Chat not found", detail: "It may have been deleted, or you can't open it any more. Choose a chat in the sidebar or start a new one." },
  // An archived conversation whose file storage could not read just now.
  history_unavailable: {
    title: HISTORY_UNAVAILABLE_MESSAGE,
    detail: "It has not been opened for a while, so its history was moved to slower storage, which could not be read just now. Try again in a few minutes.",
  },
  // Its file is missing or damaged: not temporary.
  history_missing: {
    title: "This chat's history is unavailable",
    detail: "It had not been opened for a while, so its history was moved to slower storage, and that copy is missing or damaged, so it cannot be shown.",
  },
  failed: { title: "This chat could not be loaded", detail: "The server could not be reached or had a problem. Try again in a moment." },
};

/** `onRetry`: Try again, for a reason that asking again can change; a deleted or missing chat has none. `ofTeam`: the
 * team whose own chat it was. */
export function ChatUnavailable({ reason, onRetry, ofTeam }: { reason: ChatUnavailableReason; onRetry?: () => void; ofTeam?: string }) {
  const navigate = useNavigate();
  const copy = reason === "deleted" && ofTeam ? { title: "You can't open this chat any more", detail: `It was deleted, or you're no longer in ${ofTeam}.` } : COPY[reason];
  // It replaces the chat: the tab names what it says.
  useDocumentTitle(copy.title);
  return (
    <section aria-labelledby="chat-unavailable-title" className="flex flex-1 items-center justify-center px-6 py-16">
      <div className="flex max-w-md flex-col items-center gap-3 text-center">
        <MessageSquareOff aria-hidden="true" className="h-8 w-8 text-muted-foreground" />
        <h1 id="chat-unavailable-title" className="text-lg font-semibold">
          {copy.title}
        </h1>
        <p className="text-sm text-muted-foreground">{copy.detail}</p>
        <div className="flex flex-wrap justify-center gap-2">
          {reason === "not_found" || reason === "deleted" || !onRetry ? null : (
            <Button type="button" variant="outline" onClick={onRetry}>
              <RefreshCw className="h-4 w-4" />
              Try again
            </Button>
          )}
          <Button type="button" onClick={() => void navigate({ to: APP_ROUTE_PATHS.newChat })}>
            <Plus className="h-4 w-4" />
            New chat
          </Button>
        </div>
      </div>
    </section>
  );
}
