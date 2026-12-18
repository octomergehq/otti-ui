/**
 * A browser's open tabs: collapsed until asked for, because the list
 * names every personal tab and can be tens of KB. Only while it is shown does
 * the page read `getUserBrowserTabs`, every 5 s. Settings → Browser shows one
 * browser's at a time, and shows them at once when it
 * is opened at `#open-tabs`, as the composer's browser menu links them. A tab
 * opens the menu of a tab link: Take over remotely, and Bring to front
 * on the computer running otti-browser.
 */
import { useEffect, useId, useMemo, useState } from "react";
import { Link } from "@richie-router/react";
import { ChevronDown, ChevronRight, Filter, Loader2 } from "lucide-react";
import { api, type client } from "@/api/client";
import { apiErrorMessage } from "@/api/api-error";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { APP_ROUTE_PATHS } from "@/app/route-paths";
import { BrowserTabMenu, useBrowserTabMenu } from "@/app/browser/browser-tab-link";
import { CompactList, EmptyState, ErrorState, formatDateTime, formatRelativeTime, ListRow, LoadingState, SettingsSection, StatusBadge, TOUCH_BUTTON } from "../settings-ui";

type BrowserTab = Awaited<ReturnType<typeof client.getUserBrowserTabs>>["payload"]["tabs"][number];

export const BROWSER_TABS_QUERY_KEY = ["getUserBrowserTabs"] as const;

const NOT_RESPONDING_TITLE =
  "This page is not responding, for example because a script is stuck in a loop. Close the tab in Chrome or ask an agent to close it; other tabs keep working.";

/** Tabs an agent used or holds now. */
const usedByAgent = (tab: BrowserTab) => tab.chat !== null || tab.locked;

/** A chat of the account, linked to its conversation. */
export function ChatLink({ chat }: { chat: NonNullable<BrowserTab["chat"]> }) {
  const name = chat.name?.trim() || "Untitled chat";
  const className = "font-medium text-foreground underline-offset-2 hover:underline";
  return chat.projectId && chat.branchName ? (
    <Link to={APP_ROUTE_PATHS.branchChat} params={{ projectId: chat.projectId, branchName: chat.branchName, sessionId: chat.sessionId }} className={className}>
      {name}
    </Link>
  ) : (
    <Link to={APP_ROUTE_PATHS.workspaceChat} params={{ sessionId: chat.sessionId }} className={className}>
      {name}
    </Link>
  );
}

function TabRow({ tab, showWindow }: { tab: BrowserTab; showWindow: boolean }) {
  const usedAgo = formatRelativeTime(tab.usedAt);
  // Tabs of an isolated session say which: they are signed in as another account.
  const session = tab.browserSession && tab.browserSession.id !== "default" ? tab.browserSession : null;
  // Tapping the tab offers its link's two ways to it.
  const menu = useBrowserTabMenu(tab.tabId);
  return (
    <ListRow
      title={
        // Struck through once it is known to be gone, until the next read leaves it out.
        <span title={tab.title || undefined} className={cn(menu.closed && "text-muted-foreground line-through")}>
          {tab.title || "Untitled tab"}
        </span>
      }
      wrapOpen={(button) => (
        <BrowserTabMenu menu={menu} side="bottom">
          {button}
        </BrowserTabMenu>
      )}
      badges={
        <>
          {menu.pending ? <Loader2 aria-hidden className="size-3.5 shrink-0 animate-spin text-muted-foreground" /> : null}
          {session ? (
            <StatusBadge tone="info" title={`In the browser session ${session.name}, with its own sign-ins and site data`}>
              {session.name}
            </StatusBadge>
          ) : null}
          {tab.locked ? (
            <StatusBadge tone="warn" title={tab.chat ? `${tab.chat.name?.trim() || "Untitled chat"} is running and holds this tab` : "A running chat holds this tab"}>
              Locked
            </StatusBadge>
          ) : null}
          {tab.unresponsive ? (
            <StatusBadge tone="error" title={NOT_RESPONDING_TITLE}>
              Not responding
            </StatusBadge>
          ) : null}
          {showWindow ? <StatusBadge className="font-mono">window {tab.windowId}</StatusBadge> : null}
        </>
      }
      subtitle={
        <span className="font-mono" title={tab.url}>
          {tab.url}
        </span>
      }
    >
      {tab.chat ? (
        <p className="-mt-2 truncate pl-0.5 text-xs text-muted-foreground">
          {tab.locked ? "In use by" : "Used by"} <ChatLink chat={tab.chat} />
          {usedAgo ? <span title={formatDateTime(tab.usedAt)}> · {usedAgo}</span> : null}
        </p>
      ) : null}
    </ListRow>
  );
}

/** `count` is the browser's tab count from its status, shown while the list is collapsed; `browserName` names the browser in the title when the account has several; `defaultExpanded` shows the list at once; `onShown` runs once the shown list has been read (or failed to be), as the page scrolls to it then. */
export function BrowserTabs({
  browserId,
  browserName = null,
  count,
  defaultExpanded = false,
  onShown,
}: {
  browserId: string;
  browserName?: string | null;
  count: number;
  defaultExpanded?: boolean;
  onShown?: () => void;
}) {
  const [expanded, setExpanded] = useState(defaultExpanded);
  const [agentsOnly, setAgentsOnly] = useState(false);
  const listId = useId();
  const tabsQuery = api.getUserBrowserTabs.useQuery({
    queryKey: [...BROWSER_TABS_QUERY_KEY, browserId],
    queryData: { query: { browserId } },
    // Never read while collapsed; collapsing stops the polling.
    enabled: expanded,
    refetchInterval: expanded ? 5000 : false,
    // Read anew whenever it is shown: the app's default staleTime would show an earlier visit's list until the next poll.
    staleTime: 0,
  });
  const tabs = useMemo(() => (tabsQuery.data?.status === 200 ? tabsQuery.data.payload.tabs : null), [tabsQuery.data]);
  // Window IDs are per Chrome, and each browser session runs its own.
  const showWindow = useMemo(() => new Set((tabs ?? []).map((tab) => `${tab.browserSession?.id ?? ""}:${tab.windowId}`)).size > 1, [tabs]);
  const agentTabs = useMemo(() => (tabs ?? []).filter(usedByAgent), [tabs]);
  const shown = agentsOnly ? agentTabs : (tabs ?? []);
  // Read anew since it was shown (or failed to be), not only taken from the cache: the page scrolls to it then.
  const listShown = expanded && tabsQuery.isFetchedAfterMount;
  useEffect(() => {
    if (listShown) onShown?.();
  }, [listShown, onShown]);

  return (
    <SettingsSection
      id="open-tabs"
      title={`Open tabs${browserName ? ` of ${browserName}` : ""} (${expanded && tabs ? tabs.length : count})`}
      description="Its tabs, including those agents use or lock. Open one to take it over remotely or bring it to the front."
      actions={
        <Button
          type="button"
          variant="outline"
          size="sm"
          className={TOUCH_BUTTON}
          aria-expanded={expanded}
          aria-controls={listId}
          onClick={() => setExpanded((value) => !value)}
        >
          {expanded ? <ChevronDown aria-hidden className="size-4" /> : <ChevronRight aria-hidden className="size-4" />}
          {expanded ? "Hide tabs" : "Show tabs"}
        </Button>
      }
    >
      <div id={listId} hidden={!expanded} className="min-w-0 space-y-2">
        {!expanded ? null : tabsQuery.error && !tabs ? (
          <ErrorState message={apiErrorMessage(tabsQuery.error, "Failed to load open tabs")} onRetry={() => void tabsQuery.refetch()} />
        ) : !tabs ? (
          <LoadingState label="Loading open tabs…" />
        ) : (
          <CompactList
            items={shown}
            label="Open tabs"
            getKey={(tab) => tab.tabId}
            search={{ placeholder: "Search titles, addresses and sessions", text: (tab) => `${tab.title} ${tab.url} ${tab.browserSession?.name ?? ""}` }}
            renderItem={(tab) => <TabRow tab={tab} showWindow={showWindow} />}
            toolbar={
              tabs.length ? (
                <Button
                  type="button"
                  variant={agentsOnly ? "secondary" : "outline"}
                  size="sm"
                  className={cn(TOUCH_BUTTON, "h-11 md:h-9")}
                  aria-pressed={agentsOnly}
                  onClick={() => setAgentsOnly((value) => !value)}
                >
                  <Filter aria-hidden className="size-4" />
                  Used by agents ({agentTabs.length})
                </Button>
              ) : null
            }
            empty={<EmptyState>{agentsOnly && tabs.length ? "No agent used or locked these tabs." : "No open tabs reported."}</EmptyState>}
          />
        )}
      </div>
      <p className="text-xs text-muted-foreground">Settings shows tab titles and addresses only; screenshots are saved only as chat artifacts.</p>
    </SettingsSection>
  );
}
