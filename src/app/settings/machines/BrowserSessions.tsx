/**
 * A browser's sessions: its default session, the browser's own
 * profile, and the isolated sessions agents created, each running a Chrome of
 * its own with separate sign-ins and site data. The user can end an isolated
 * session after confirming. Read every 5 s while the page shows. Settings →
 * Browser shows one browser's at a time.
 */
import { useEffect } from "react";
import { Loader2, Trash2 } from "lucide-react";
import { api, queryClient, type client } from "@/api/client";
import { apiErrorMessage } from "@/api/api-error";
import { Button } from "@/components/ui/button";
import { toast } from "@/components/ui/toast";
import { CompactList, EmptyState, ErrorState, formatDateTime, formatRelativeTime, ListRow, LoadingState, SettingsSection, StatusBadge, TOUCH_BUTTON, useConfirm } from "../settings-ui";
import { BROWSER_TABS_QUERY_KEY, ChatLink } from "./BrowserTabs";

type BrowserSession = Awaited<ReturnType<typeof client.getUserBrowserSessions>>["payload"]["sessions"][number];

export const BROWSER_SESSIONS_QUERY_KEY = ["getUserBrowserSessions"] as const;

function Usage({ verb, at, chat }: { verb: string; at: string | null; chat: BrowserSession["createdBy"] }) {
  const ago = formatRelativeTime(at);
  if (!ago && !chat) return null;
  return (
    <span>
      {verb}
      {ago ? <span title={formatDateTime(at)}> {ago}</span> : null}
      {chat ? (
        <>
          {" "}by <ChatLink chat={chat} />
        </>
      ) : null}
    </span>
  );
}

function SessionRow({ session, ending, onEnd }: { session: BrowserSession; ending: boolean; onEnd: (session: BrowserSession) => void }) {
  return (
    <ListRow
      leading={
        <span
          aria-hidden
          className="size-2.5 rounded-full border border-border"
          // Its Chrome's window color, so the user can tell its windows apart.
          style={session.color ? { backgroundColor: session.color, borderColor: session.color } : undefined}
        />
      }
      title={session.name}
      badges={
        <>
          {session.default ? (
            <StatusBadge tone="muted" title="This browser's own profile, which agents use unless they name a session">
              Default
            </StatusBadge>
          ) : null}
          {session.running ? (
            <StatusBadge tone="ok" title="Its Chrome is running">
              {session.tabCount === 1 ? "1 tab" : `${session.tabCount} tabs`}
            </StatusBadge>
          ) : (
            <StatusBadge tone="muted" title="Its Chrome is not running. It starts, still signed in, when an agent opens a tab in it">
              Stopped
            </StatusBadge>
          )}
        </>
      }
      subtitle={
        session.default ? (
          "Sign-ins you made in this browser"
        ) : (
          <span className="flex flex-wrap gap-x-2">
            <Usage verb="Created" at={session.createdAt} chat={session.createdBy} />
            <Usage verb="· Last used" at={session.lastUsedAt} chat={session.lastUsedBy} />
          </span>
        )
      }
      trailing={
        session.default ? null : (
          <Button
            type="button"
            variant="outline"
            size="sm"
            className={`${TOUCH_BUTTON} text-destructive hover:text-destructive`}
            disabled={ending}
            aria-label={`End the session ${session.name}`}
            onClick={() => onEnd(session)}
          >
            {ending ? <Loader2 aria-hidden className="size-4 animate-spin" /> : <Trash2 aria-hidden className="size-4" />}
            End
          </Button>
        )
      }
    />
  );
}

/** `browserId`: whose sessions; `browserName` names it in the section's title when the account has several browsers; `onShown` runs once the list has been read (or failed to be), as the page scrolls to it then. */
export function BrowserSessions({ browserId, browserName = null, onShown }: { browserId: string; browserName?: string | null; onShown?: () => void }) {
  const sessionsQuery = api.getUserBrowserSessions.useQuery({
    queryKey: [...BROWSER_SESSIONS_QUERY_KEY, browserId],
    queryData: { query: { browserId } },
    refetchInterval: 5000,
    // Read anew whenever it is shown: the app's default staleTime would show an earlier visit's list until the next poll.
    staleTime: 0,
  });
  const end = api.endUserBrowserSession.useMutation();
  const { confirm, dialog } = useConfirm();
  const payload = sessionsQuery.data?.status === 200 ? sessionsQuery.data.payload : null;
  const endingId = end.isPending ? (end.variables?.params?.browserSessionId ?? null) : null;
  const isolated = payload ? payload.sessions.filter((session) => !session.default).length : 0;
  // Read anew since it mounted (or failed to be), not only taken from the cache: the page scrolls to it then.
  const listShown = sessionsQuery.isFetchedAfterMount;
  useEffect(() => {
    if (listShown) onShown?.();
  }, [listShown, onShown]);

  const handleEnd = async (session: BrowserSession) => {
    const confirmed = await confirm({
      title: `End the session ${session.name}?`,
      description: (
        <>
          <p>Its Chrome closes, and its sign-ins, cookies, site data and history are deleted. This can't be undone.</p>
          <p>Chats using its tabs lose them: their next action on one is refused.</p>
        </>
      ),
      confirmLabel: "End session",
      destructive: true,
    });
    if (!confirmed) return;
    try {
      const result = await end.mutateAsync({ params: { browserSessionId: session.id }, body: {} });
      const closed = result.status === 200 ? result.payload.closedTabs : 0;
      toast(`Ended the session ${session.name}${closed ? ` and closed its ${closed === 1 ? "tab" : `${closed} tabs`}` : ""}`);
    } catch (error) {
      toast.error(`Could not end the session ${session.name}`, apiErrorMessage(error, "Failed to end the browser session."));
    } finally {
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: [...BROWSER_SESSIONS_QUERY_KEY] }),
        queryClient.invalidateQueries({ queryKey: [...BROWSER_TABS_QUERY_KEY] }),
        queryClient.invalidateQueries({ queryKey: ["getUserBrowser"] }),
      ]);
    }
  };

  return (
    <SettingsSection
      id="browser-sessions"
      title={`Sessions${browserName ? ` of ${browserName}` : ""}${payload ? ` (${payload.sessions.length})` : ""}`}
      description="Each session has its own Chrome, sign-ins and site data, so agents can use one site as several accounts at once."
      docs={{ page: "get-started/browser", anchor: "isolated-sessions" }}
    >
      {dialog}
      {sessionsQuery.error && !payload ? (
        <ErrorState message={apiErrorMessage(sessionsQuery.error, "Failed to load browser sessions")} onRetry={() => void sessionsQuery.refetch()} />
      ) : !payload ? (
        <LoadingState label="Loading browser sessions…" />
      ) : !payload.supported ? (
        <EmptyState>This browser runs an otti-browser release from before sessions. It updates itself; sessions appear here once it has.</EmptyState>
      ) : (
        <CompactList
          items={payload.sessions}
          label="Browser sessions"
          getKey={(session) => session.id}
          search={{ placeholder: "Search sessions", text: (session) => session.name }}
          renderItem={(session) => <SessionRow session={session} ending={endingId === session.id} onEnd={(target) => void handleEnd(target)} />}
          empty={<EmptyState>No sessions reported.</EmptyState>}
        />
      )}
      {payload?.supported && !isolated ? (
        <p className="text-xs text-muted-foreground">Agents create sessions when a task needs another account; they stay until an agent or you end them.</p>
      ) : null}
    </SettingsSection>
  );
}
