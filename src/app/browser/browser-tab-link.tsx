/**
 * Tab links: an agent links an otti-browser tab in its message as
 * https://<r5d origin>/browser/tabs/<tabId>. A click in the chat offers two
 * ways to the tab: bring it to the front on the Mac or Windows PC running
 * otti-browser (its window un-minimized and raised, the tab selected), or take it over
 * remotely: its live picture in a window of its
 * own, clicked and typed in from this device, a phone included. Inside an
 * opened tool row, the tab a browser call or its result names offers the same
 * (src/app/chat/tool-tab-link.tsx), and so does each open tab Settings →
 * Browser lists (`BrowserTabMenu`, src/app/settings/machines/BrowserTabs.tsx).
 * Opened anywhere else, the address is `BrowserTabPage`, with both for the
 * signed-in owner. In a read-only transcript, such as one a team reads, the
 * link does nothing.
 */
import { useState, type ReactElement, type ReactNode } from "react";
import { AppWindowMac, Loader2, MonitorSmartphone } from "lucide-react";
import { api, client, queryClient } from "@/api/client";
import { apiErrorCode, apiErrorMessage } from "@/api/api-error";
import { Button } from "@/components/ui/button";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { toast } from "@/components/ui/toast";
import type { BrowserTabLinkProps } from "@/components/ui/chat-links-context";
import { cn } from "@/lib/utils";
import { shortAddress } from "@/lib/endless-words";
import { useChatAccess } from "@/app/chat/chat-access";
import { QUIET_LINK_CLASS } from "@/app/chat/tool-file-link";
import { APP_ROUTE_PATHS } from "@/app/route-paths";
import { onlySignInChoice, signInLabel, useSignIn, useSignInProviders } from "@/app/sign-in";
import { authClient } from "@/platform-lib/auth-client";
import { browserComputer, browserTakeoverPath } from "../../../shared/browser-tab-link";
import { useDocumentTitle } from "@/app/document-title";
import { inDesktop } from "@/app/desktop/bridge";
import { openInBrowser } from "@/app/desktop/browser-only";
import { titleOf } from "./takeover-windows";

type BrowserTab = Awaited<ReturnType<typeof client.getUserBrowserTab>>["payload"];

const tabQueryKey = (tabId: string) => ["getUserBrowserTab", tabId] as const;
const GONE = "This tab is gone: it was closed, or Chrome restarted and gave its tabs new IDs.";

/** Why the tab cannot come to the front now, or null when it can. */
function unavailableReason(tab: BrowserTab): string | null {
  const label = tab.browser?.label ?? "Your browser";
  switch (tab.status) {
    case "open":
      return null;
    case "closed":
      return GONE;
    case "disconnected":
      return `${label} isn't connected. Start it again on its computer.`;
    case "no_browser":
      return "No browser is connected to your account.";
  }
}

/** The tab as the account's browsers last reported it, read only when asked for. */
function useBrowserTab(tabId: string, enabled: boolean) {
  const query = api.getUserBrowserTab.useQuery({ queryKey: [...tabQueryKey(tabId)], queryData: { params: { tabId } }, enabled, staleTime: 5_000 });
  return { tab: query.data?.status === 200 ? query.data.payload : null, loading: query.isLoading && enabled, error: query.error };
}

/** The click: the user's own action, whichever chat holds the tab. `platform`
 * is the tab's browser's system, for what the toast names. */
function usePresentBrowserTab(tabId: string, platform: string | null | undefined) {
  const present = api.presentUserBrowserTab.useMutation();
  const [gone, setGone] = useState(false);
  const bringToFront = async () => {
    if (present.isPending) return;
    try {
      const { payload } = await present.mutateAsync({ params: { tabId }, body: {} });
      setGone(false);
      if (payload.foreground === false)
        toast.info(
          "Chrome didn't come to the front",
          platform === "win32"
            ? "The tab is selected and its window shown, but Windows kept another app in front, as it does while the PC is locked. Switch to Chrome to see it."
            : "The tab is selected and its window shown, but macOS kept another app in front. Switch to Chrome to see it.",
        );
      else toast("Brought the tab to the front", { description: titleOf(payload.title, payload.url) || shortAddress(payload.url) || undefined });
    } catch (error) {
      if (apiErrorCode(error) === "browser_tab_not_found") setGone(true);
      toast.error(apiErrorMessage(error, "Couldn't bring the tab to the front."));
    } finally {
      void queryClient.invalidateQueries({ queryKey: [...tabQueryKey(tabId)] });
    }
  };
  return { bringToFront, pending: present.isPending, gone };
}

/** Which tab it is: its title, unless that is only its address, and three lines of its address, which can be pages long.
 * The address's tooltip has a few more. */
function TabSummary({ tab, loading, failed }: { tab: BrowserTab | null; loading: boolean; failed: boolean }) {
  if (loading) return <p>Looking up this tab…</p>;
  if (!tab) return <p>{failed ? "Couldn't look up this tab." : "A browser tab."}</p>;
  const reason = unavailableReason(tab);
  const title = titleOf(tab.title, tab.url ?? "");
  const address = shortAddress(tab.url ?? "");
  return (
    <div className="space-y-1">
      {title ? (
        <p className="line-clamp-2 font-medium break-words" title={title}>
          {title}
        </p>
      ) : null}
      {address ? (
        <p className="line-clamp-3 font-mono break-all opacity-80" title={address}>
          {address}
        </p>
      ) : null}
      {tab.unresponsive ? <p>Its page isn't responding; its window can still come to the front.</p> : null}
      {reason ? <p>{reason}</p> : null}
      {tab.status === "open" && !tab.takeover ? <p>Its browser is too old for remote takeover; it updates itself.</p> : null}
    </div>
  );
}

/** Takes the tab over in a window of its own (a phone's new tab); Done there
 * closes it and the chat is back. Where windows cannot open, this page goes there.
 * Inside the desktop app it opens in the browser: a takeover needs the browser session. */
function openTakeover(tabId: string) {
  const url = browserTakeoverPath(tabId, `${window.location.pathname}${window.location.search}`);
  if (inDesktop) {
    void openInBrowser(url);
    return;
  }
  const opened = window.open(url, `r5d-takeover-${tabId}`);
  if (!opened) window.location.assign(url);
}

const prefersTakeover = () => typeof matchMedia !== "undefined" && matchMedia("(pointer: coarse)").matches;

/** Whether the tab's browser brings it to the front, as the server says
 * (`front`): a Mac's or a Windows PC's. A tab of a browser on Linux, such as
 * one in a server's container, is reached by a remote takeover. Unknown,
 * while it is looked up, counts as one. */
const bringsToFront = (tab: BrowserTab | null) => tab?.browser?.front ?? true;

/** Where Bring to front brings the tab: "on your Mac", "on your PC", or
 * nothing while the browser's system is unknown. */
const frontPlace = (tab: BrowserTab | null) => (tab?.browser?.platform ? ` on your ${browserComputer(tab.browser.platform)}` : "");

/** Why a tab link offers no Bring to front, for its note. */
const noFrontReason = (tab: BrowserTab | null) =>
  tab?.browser?.platform === "linux"
    ? "Its browser runs on Linux, which has no Bring to front."
    : "Its browser is too old to bring tabs to the front; it updates itself.";

/** A tab link in a chat: in a message (`link`) or a tool part (`quiet`). */
export function BrowserTabLink({ tabId, appearance = "link", children }: BrowserTabLinkProps) {
  const access = useChatAccess();
  // A tool part's tab ID stays the text it was for a reader.
  if (access.readOnly) return appearance === "quiet" ? <>{children}</> : <ReadOnlyTabLink>{children}</ReadOnlyTabLink>;
  return (
    <OwnerTabLink tabId={tabId} appearance={appearance}>
      {children}
    </OwnerTabLink>
  );
}

const LINK = "wrap-anywhere text-left font-medium";
const ICON = "mr-1 inline size-[1.05em] -translate-y-px align-middle";
const QUIET_TITLE = "Take over this tab remotely, or bring it to the front";

/** Only the browser's owner brings it forward or takes it over: a reader sees the link, without effect. */
function ReadOnlyTabLink({ children }: { children: ReactNode }) {
  return (
    <span className={cn(LINK, "text-muted-foreground")} title="A tab in the chat owner's browser. Only the owner can bring it to the front or take it over.">
      <AppWindowMac aria-hidden className={ICON} />
      {children}
    </span>
  );
}

/**
 * A tab's menu: whether it is open, the tab as looked up while it is, and
 * Bring to front's click, which outlives the menu (the menu closes as the click
 * starts). What opens it reads `pending` and `closed` (the tab is known to be
 * gone) to show them.
 */
export function useBrowserTabMenu(tabId: string) {
  const [open, setOpen] = useState(false);
  const { tab, loading, error } = useBrowserTab(tabId, open);
  const { bringToFront, pending, gone } = usePresentBrowserTab(tabId, tab?.browser?.platform);
  return {
    tabId,
    open,
    setOpen,
    tab: gone && tab ? { ...tab, status: "closed" as const } : tab,
    loading,
    failed: !!error,
    bringToFront,
    pending,
    closed: gone || tab?.status === "closed",
  };
}

export type BrowserTabMenuState = ReturnType<typeof useBrowserTabMenu>;

/**
 * The menu that offers both ways to a tab: here (a remote takeover) or on its
 * computer (bring to front). `children` opens it: one element that takes a ref
 * and props (`PopoverTrigger asChild`), such as a tab link or a row's button.
 */
export function BrowserTabMenu({
  menu,
  side = "top",
  align = "start",
  children,
}: {
  menu: BrowserTabMenuState;
  side?: "top" | "bottom";
  align?: "start" | "end";
  children: ReactElement;
}) {
  const { tabId, tab: shown, pending, setOpen } = menu;
  // Unknown while it is looked up: the choice is offered, and refused where it is made if it must be.
  const reachable = !shown || shown.status === "open";
  const frontable = bringsToFront(shown);
  const takeoverFirst = prefersTakeover() || !frontable;
  const takeover = (
    <Button
      key="takeover"
      type="button"
      size="sm"
      variant={takeoverFirst ? "default" : "outline"}
      className="justify-start"
      disabled={!reachable || shown?.takeover === false}
      onClick={() => {
        setOpen(false);
        openTakeover(tabId);
      }}
    >
      <MonitorSmartphone aria-hidden />
      Take over remotely
    </Button>
  );
  const front = (
    <Button
      key="front"
      type="button"
      size="sm"
      variant={takeoverFirst ? "outline" : "default"}
      className="justify-start"
      disabled={!reachable || pending}
      onClick={() => {
        setOpen(false);
        void menu.bringToFront();
      }}
    >
      {pending ? <Loader2 aria-hidden className="animate-spin" /> : <AppWindowMac aria-hidden />}
      Bring to front{frontPlace(shown)}
    </Button>
  );
  return (
    <Popover open={menu.open} onOpenChange={setOpen}>
      {/* Busy while Bring to front's click waits for the browser, after the menu closed. */}
      <PopoverTrigger asChild aria-busy={pending || undefined}>
        {children}
      </PopoverTrigger>
      <PopoverContent side={side} align={align} className="w-80 max-w-[calc(100vw-1rem)] space-y-3 text-sm">
        <div className="text-muted-foreground">
          <TabSummary tab={shown} loading={menu.loading} failed={menu.failed} />
        </div>
        <div className="flex flex-col gap-2">{!frontable ? [takeover] : takeoverFirst ? [takeover, front] : [front, takeover]}</div>
        <p className="text-xs text-muted-foreground">
          {frontable
            ? `Take over shows the tab's live picture here, from any device, for you to click and type in; Done gives it back. Bring to front raises it on the ${browserComputer(shown?.browser?.platform)} your browser runs on.`
            : `Take over shows the tab's live picture here, from any device, for you to click and type in; Done gives it back. ${noFrontReason(shown)}`}
        </p>
      </PopoverContent>
    </Popover>
  );
}

/** A click offers both ways to the tab (`BrowserTabMenu`). */
function OwnerTabLink({ tabId, appearance, children }: { tabId: string; appearance: NonNullable<BrowserTabLinkProps["appearance"]>; children: ReactNode }) {
  const menu = useBrowserTabMenu(tabId);
  const { pending, closed } = menu;
  return (
    <BrowserTabMenu menu={menu}>
      {appearance === "quiet" ? (
        // A tool part's tab ID: its text keeps its colour and font, as a file's link there.
        <button
          type="button"
          title={QUIET_TITLE}
          className={cn(QUIET_LINK_CLASS, "inline text-left", closed && "text-muted-foreground line-through decoration-current")}
        >
          {children}
          {pending ? <Loader2 aria-hidden className={cn(ICON, "ml-1 mr-0 animate-spin")} /> : null}
        </button>
      ) : (
        <button type="button" className={cn(LINK, "cursor-pointer text-primary underline", closed && "text-muted-foreground line-through")}>
          {pending ? <Loader2 aria-hidden className={cn(ICON, "animate-spin")} /> : <AppWindowMac aria-hidden className={ICON} />}
          {children}
        </button>
      )}
    </BrowserTabMenu>
  );
}

/** The tab link opened outside a chat: an email, a notification, another app. */
export function BrowserTabPage({ tabId }: { tabId: string }) {
  useDocumentTitle("Browser tab");
  const session = authClient.useSession();
  const signedIn = !!session.data;
  const { tab, loading, error } = useBrowserTab(tabId, signedIn);
  const { bringToFront, pending, gone } = usePresentBrowserTab(tabId, tab?.browser?.platform);
  const { signIn, pending: signingIn, error: signInError } = useSignIn(
    typeof window === "undefined" ? `/browser/tabs/${encodeURIComponent(tabId)}` : `${window.location.pathname}${window.location.search}`,
  );
  const providers = useSignInProviders(!session.isPending && !signedIn);
  const shown = gone && tab ? { ...tab, status: "closed" as const } : tab;
  return (
    <div className="mx-auto w-full max-w-lg py-10">
      <div className="rounded-xl border bg-card p-6 shadow-sm">
        <h1 className="flex items-center gap-2 text-lg font-semibold">
          <AppWindowMac aria-hidden className="size-5" />
          Browser tab
        </h1>
        {session.isPending ? (
          <p className="mt-3 text-sm text-muted-foreground">Loading…</p>
        ) : !signedIn ? (
          <div className="mt-3 space-y-3 text-sm">
            <p className="text-muted-foreground">An agent linked a tab in its owner's browser. Sign in as the browser's owner to take it over from here or bring it to the front on the computer running it.</p>
            <Button type="button" onClick={() => signIn(onlySignInChoice(providers.data))} disabled={signingIn}>
              {signingIn ? <Loader2 aria-hidden className="size-4 animate-spin" /> : null}
              {signInLabel(providers.data)}
            </Button>
            {signInError ? <p className="text-destructive">{signInError}</p> : null}
          </div>
        ) : (
          <div className="mt-3 space-y-4 text-sm">
            <div className="text-muted-foreground">
              <TabSummary tab={shown} loading={loading} failed={!!error} />
            </div>
            <div className="flex flex-wrap items-center gap-3">
              {shown && shown.status === "open" && shown.takeover ? (
                <Button asChild>
                  <a href={browserTakeoverPath(tabId)}>
                    <MonitorSmartphone aria-hidden className="size-4" />
                    Take over remotely
                  </a>
                </Button>
              ) : (
                <Button type="button" disabled>
                  <MonitorSmartphone aria-hidden className="size-4" />
                  Take over remotely
                </Button>
              )}
              {bringsToFront(shown) ? (
                <Button type="button" variant="outline" onClick={() => void bringToFront()} disabled={pending}>
                  {pending ? <Loader2 aria-hidden className="size-4 animate-spin" /> : <AppWindowMac aria-hidden className="size-4" />}
                  Bring to front
                </Button>
              ) : null}
              <a href={APP_ROUTE_PATHS.settingsBrowser} className="text-muted-foreground underline-offset-2 hover:underline">
                Browser settings
              </a>
            </div>
            <p className="text-xs text-muted-foreground">
              Take over shows the tab's live picture on this device for you to click and type in, a phone included; Done gives it back.{" "}
              {bringsToFront(shown)
                ? `Bring to front raises the tab's window on the ${browserComputer(shown?.browser?.platform)} your browser runs on and selects the tab.`
                : noFrontReason(shown)}{" "}
              A tab of another account's browser is not found here.
            </p>
          </div>
        )}
      </div>
    </div>
  );
}
