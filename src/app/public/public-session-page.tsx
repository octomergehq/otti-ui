import { ArrowRight, Globe, Loader2 } from "lucide-react";
import { api } from "@/api/client";
import { Button } from "@/components/ui/button";
import { ModelChipLabel } from "@/app/chat/model-selector";
import { recordedModelChip } from "@/app/chat/model-selection";
import { getChatSessionHref } from "@/app/chat/session-navigation";
import { failedReadInterval, isChatNotFoundError, teamChatSessionQueryKey } from "@/app/chat/chat-session-registry";
import { ChatNotLoaded } from "@/app/teams/chat-not-loaded";
import { AppLink, PersonAvatar } from "@/app/teams/team-ui";
import { SharedChat } from "@/app/teams/shared-session-page";
import { useReaderSessionInfo, type ReaderSessionInfo } from "@/app/teams/shared-session-info";
import { useReaderChatTitle } from "@/app/chat/chat-tab-title";
import { useDocumentTitle } from "@/app/document-title";
import { apiErrorMessage } from "@/api/api-error";
import { usePublishedChatOpening } from "./published-chat-opening";
import { reportPageHref } from "./report-page";
import { useSignedInUserId } from "./signed-in-user";
import { DEFAULT_CHAT_WINDOW_SIZE } from "../../../shared/chat-window";
import { PUBLIC_READ_TEAM } from "../../../shared/public-sessions";
import type { ContextSelection } from "../../../shared/model-selection";
import { runOptionLabels } from "@ricsam/r5d-api/model-options";
import { MODEL_EFFORT_LABELS } from "@ricsam/r5d-api/model-efforts";
import type { ChatSession } from "../../../shared/chat-session";

/**
 * `/p/<session>`: a conversation published to the web, which anyone with its link reads,
 * signed in or not. A publication shows what a team member sees except its owner's instructions, which the server
 * leaves out, so the page is a teammate's shared session page
 * (`SharedChat`), read through the conversation's public
 * routes (`PUBLIC_READ_TEAM`): the transcript with its sub-agents, its plan and open questions (read-only), its queued
 * messages, its commands and their output, its files, its usage and context, and its branch's Git and Code where its
 * owner turned them on; on a large desktop the chat's sidebar. Nothing on it changes the conversation or reaches a worker but those reads. In the
 * composer's place a bar says whose it is and the model it runs on; for its owner, the way to their chat. It opens for someone who doesn't
 * know the chat: at its first message (`usePublishedChatOpening`).
 */
export function PublicSessionPage({ sessionId }: { sessionId: string }) {
  const infoQuery = useReaderSessionInfo(PUBLIC_READ_TEAM, sessionId);
  // The tab names the chat as its header does, and says when its agent works; the server
  // names it in the page it sends, for link previews.
  useReaderChatTitle(sessionId, infoQuery.info);
  const sessionQuery = api.getPublicChatSession.useQuery({
    queryKey: [...teamChatSessionQueryKey(PUBLIC_READ_TEAM, sessionId)],
    queryData: { params: { sessionId }, query: { window: DEFAULT_CHAT_WINDOW_SIZE } },
    retry: false,
    // The chat's own transport keeps it current once it shows.
    staleTime: Number.POSITIVE_INFINITY,
    refetchOnWindowFocus: false,
    refetchInterval: failedReadInterval(false),
  });
  const viewerId = useSignedInUserId();
  const info = infoQuery.info;
  const session = sessionQuery.data?.status === 200 ? (sessionQuery.data.payload as ChatSession) : null;
  const opening = usePublishedChatOpening(sessionId, session, info);
  const refusal = [infoQuery.error, sessionQuery.error].find(isChatNotFoundError);
  if (refusal) {
    const message = apiErrorMessage(refusal, NOT_PUBLISHED);
    return <PublicNotFound message={/not found/i.test(message) ? NOT_PUBLISHED : message} />;
  }
  const failure = infoQuery.error ?? sessionQuery.error;
  if (failure) return <ChatNotLoaded error={failure} />;
  if (!info || !session || !opening)
    return (
      <div role="status" className="flex flex-1 items-center justify-center gap-2 p-8 text-sm text-muted-foreground">
        <Loader2 className="h-4 w-4 animate-spin" />
        Opening the chat…
      </div>
    );
  // Its owner, signed in, reads their own messages unlabelled and has the way to their chat.
  const ownChatHref = viewerId !== null && viewerId === info.session.owner.id ? getChatSessionHref(session.target, sessionId) : null;
  return (
    <SharedChat
      key={sessionId}
      team={PUBLIC_READ_TEAM}
      sessionId={sessionId}
      session={opening.session}
      info={info}
      onUnavailable={() => void infoQuery.refetch()}
      ownChatHref={ownChatHref}
      opensAtStart={opening.atStart}
      defaultTab={opening.sidebarTab}
      bar={(selection) => <PublicSessionBar sessionId={sessionId} info={info} ownChatHref={ownChatHref} selection={selection} />}
    />
  );
}

const NOT_PUBLISHED = "This chat isn't published, or isn't any more.";

function PublicNotFound({ message }: { message: string }) {
  useDocumentTitle("Not found");
  return (
    <main className="flex h-full flex-1 items-center justify-center p-8">
      <div className="max-w-md space-y-3 text-center">
        <h1 className="text-xl font-semibold">Not found</h1>
        <p className="text-sm text-muted-foreground">{message}</p>
        <Button asChild variant="outline">
          <a href="/">Home</a>
        </Button>
      </div>
    </main>
  );
}

/**
 * What a published chat shows in its composer's place: whose it is and the model and effort it runs on (its latest
 * message's, named as its owner's catalog names it), that it is published and read-only; for its owner, the way to
 * their chat, and for anyone else a way to report the page.
 */
function PublicSessionBar({ sessionId, info, ownChatHref, selection }: {
  sessionId: string;
  info: ReaderSessionInfo;
  ownChatHref: string | null;
  selection: ContextSelection | null;
}) {
  const owner = info.session.owner;
  const modelId = selection?.model;
  const modelQuery = api.getPublicSessionModel.useQuery({
    queryKey: ["getPublicSessionModel", sessionId, modelId ?? null],
    queryData: { params: { sessionId }, query: { id: modelId ?? "" } },
    enabled: !!modelId,
    retry: false,
    refetchOnWindowFocus: false,
  });
  const named = modelQuery.data?.status === 200 ? (modelQuery.data.payload.model ?? null) : null;
  const model = selection ? recordedModelChip(null, selection, named) : null;
  const label = [
    `${ownChatHref ? "You published" : `${owner.name} published`} this chat, read-only`,
    model ? [`on ${model.name}`, ...(model.effort ? [`${MODEL_EFFORT_LABELS[model.effort]} effort`] : []), ...runOptionLabels(model)].join(", ") : null,
  ]
    .filter(Boolean)
    .join(", ");
  return (
    <div
      role="note"
      aria-label={label}
      className="flex min-h-10 items-center gap-2.5 rounded-xl border border-border bg-[color-mix(in_oklab,var(--muted)_40%,var(--background))] py-1.5 pr-1.5 pl-3 text-sm"
    >
      <PersonAvatar person={owner} />
      <span className="min-w-0 shrink truncate font-medium">{owner.name}</span>
      {model ? (
        <span className="flex min-w-0 shrink-[2] text-xs text-muted-foreground" title={model.title}>
          <ModelChipLabel maker={model.maker} name={model.name} efforts={model.efforts} effort={model.effort} speed={model.speed} daybreak={model.daybreak} />
        </span>
      ) : null}
      <span className="flex-1" aria-hidden="true" />
      <span className="flex shrink-0 items-center gap-1 text-xs text-muted-foreground" title="Anyone with the link reads this chat. Only its owner works in it.">
        <Globe className="size-3.5" aria-hidden="true" />
        <span className="max-sm:hidden">Published · read-only</span>
      </span>
      {ownChatHref ? (
        <Button asChild variant="outline" size="sm" className="h-7 shrink-0 gap-1.5 px-2.5 text-xs">
          <AppLink href={ownChatHref}>
            Open your chat
            <ArrowRight className="size-3.5" aria-hidden="true" />
          </AppLink>
        </Button>
      ) : info.reportTo ? (
        <Button asChild variant="ghost" size="sm" className="h-7 shrink-0 px-2 text-xs text-muted-foreground">
          <a href={reportPageHref(info.reportTo, sessionId)} aria-label="Report this page" title={`Write to ${info.reportTo} about this page`}>
            Report
          </a>
        </Button>
      ) : null}
    </div>
  );
}
