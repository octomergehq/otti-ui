/**
 * The sidebar: one copy for the current layout.
 *
 * - **A wide window** (`DesktopSidebar`) has it beside the page, a column of 240 to 480 px: New chat, Search and Needs you,
 *   the chats, and a bar with Usage, Teams, Settings and More, in words (SidebarFrame.tsx). The chats (SessionList) are never behind a
 *   tab: only while a settings page shows do Settings' pages stand in their place, with Back to chats over them. Hidden,
 *   it is a narrow column of icons (`SidebarRail`).
 * - **A phone** (`PhoneSidebar`) has it as a screen of its own, one step back from the first page
 *   (navigation/app-history.ts): what is opened from it is a page over it, whose way back leads there, and a swipe from
 *   the left edge pulls it in (sidebar-edge.tsx). Its tabs are along its bottom, in words: Chats (the same list),
 *   Projects, Teams, Settings and More, with New chat over them. In the iPhone app it is a view of its own, see-through,
 *   which the app moves over the blurred page (phone/sidebar-view.ts).
 *
 * Hidden, it stays mounted (on a phone inert, under the page), so its tab, scroll position and pages survive leaving it
 * and coming back, and it still marks the page the person came from (sidebar-page.tsx).
 */
import { useEffect, useMemo, useRef, useState, type ComponentProps, type ReactNode, type RefObject } from "react";
import { useNavigate } from "@richie-router/react";
import { api } from "@/api/client";
import { cn } from "@/lib/utils";
import { APP_ROUTE_PATHS } from "@/app/route-paths";
import { useOpenHref } from "@/app/archive/session-archive-model";
import { useUserEvents } from "@/platform-hooks/use-user-events";
import { SidebarOrderingProvider } from "@/app/components/SidebarOrdering";
import { ResizableDesktopSidebar, type SidebarWidthProps } from "@/app/components/ResizableDesktopSidebar";
import { PhoneNewChat, PhoneSidebarHead, PhoneSidebarTabs, SidebarMoreTab, sidebarPanelId, sidebarTabId, useSidebarTab, type SidebarTab, type SidebarUser } from "@/app/components/SidebarTabs";
import type { SidebarLayout } from "@/app/components/use-sidebar-layout";
import { useMacTitlebar } from "@/app/desktop/titlebar";
import { NeedsYouList } from "@/app/needs-you/NeedsYouList";
import { leaveSidebar } from "@/app/navigation/app-history";
import { usePageCovered } from "@/app/navigation/use-app-history";
import { isAppSidebar, phone as phoneApp, tellApp } from "@/app/phone/bridge";
import { CLOSING_EDGE_PX } from "@/app/phone/kept-swipes";
import { useHeadState } from "./head-state";
import { ProjectsTab } from "./ProjectsTab";
import { SessionList } from "./SessionList";
import { SettingsTab } from "./SettingsTab";
import { SidebarEdge } from "./sidebar-edge";
import { HideSidebarButton, SettingsNav, SidebarFoot, SidebarNav, SidebarRail } from "./SidebarFrame";
import { SidebarPageProvider, useSidebarPage } from "./sidebar-page";
import { TeamsTab } from "./TeamsTab";

/** How long the phone's sidebar has stood alone on the screen before its lists scroll: Safari has drawn it there by then. */
const STANDS_MS = 100;

interface SidebarProps extends SidebarWidthProps {
  /** Phones: the sidebar is the screen. Wide windows: the column shows, not the rail. */
  isExpanded: boolean;
  layout: SidebarLayout;
  /** The phone's tab when lifted to RootLayout; falls back to local `useSidebarTab()` in standalone fixtures. */
  tab?: SidebarTab;
  onTabChange?: (tab: SidebarTab) => void;
  /** Wide windows: hides the column, or shows it. */
  onToggleExpanded: () => void;
  onOpenUsage?: () => void;
}

export function Sidebar(props: SidebarProps) {
  return (
    <SidebarOrderingProvider>
      <SidebarPageProvider>
        <SidebarContent {...props} />
      </SidebarPageProvider>
    </SidebarOrderingProvider>
  );
}

function SidebarContent({ isExpanded, layout, tab: controlledTab, onTabChange, onToggleExpanded, onOpenUsage, width, maxWidth, onWidthChange }: SidebarProps) {
  const [localTab, setLocalTab] = useSidebarTab();
  const userQuery = api.getCurrentUser.useQuery({ queryKey: ["getCurrentUser"], queryData: {} });
  const user = userQuery.data?.payload ?? null;
  // The user's change feed: the list and everything else the sidebar shows follow it.
  useUserEvents();
  // The user's shares, which the rows' Details and the projects' chips read, come from the root layout (`OwnSharesProvider`).
  return layout === "phone" ? (
    <PhoneSidebar shown={isExpanded} tab={controlledTab ?? localTab} onTabChange={onTabChange ?? setLocalTab} user={user} onOpenUsage={onOpenUsage} />
  ) : (
    <DesktopSidebar shown={isExpanded} onToggle={onToggleExpanded} user={user} width={width} maxWidth={maxWidth} onWidthChange={onWidthChange} />
  );
}

/** The open session as the list selects it: the user's own, or a teammate's open on its team page. */
function useActiveSession() {
  const { team, sessionId } = useSidebarPage().params;
  return useMemo(() => ({ activeSessionId: team ? undefined : sessionId, activeTeamSession: team && sessionId ? { team, sessionId } : undefined }), [team, sessionId]);
}

const HIDDEN_PANEL = "invisible pointer-events-none opacity-0";

/** The user's chats or, while Needs you is on, those that need them in their place. The chats stay mounted under it, so that
 * they are as they were once it goes. */
function Chats({ phone, finds, ...list }: ComponentProps<typeof SessionList> & { phone: boolean }) {
  const { head, onHeadChange, activeSessionId } = list;
  return (
    <div className="relative min-h-0 flex-1">
      <div inert={head.needsYou} className={cn("absolute inset-0 flex flex-col", head.needsYou && HIDDEN_PANEL)}>
        <SessionList {...list} finds={finds && !head.needsYou} />
      </div>
      {head.needsYou ? (
        <div className="absolute inset-0 flex flex-col">
          <NeedsYouList phone={phone} finds={finds} activeSessionId={activeSessionId} onClose={() => onHeadChange({ needsYou: false })} />
        </div>
      ) : null}
    </div>
  );
}

// ---------------------------------------------------------------- beside the page

const isSettingsPath = (pathname: string) => pathname === APP_ROUTE_PATHS.settings || pathname.startsWith(`${APP_ROUTE_PATHS.settings}/`);

/** The last page outside Settings, where Back to chats leads: New chat while Settings was the first page opened. The
 * address counts, not the page still shown: a navigation names its address before its page has loaded. */
function usePageBeforeSettings(): string {
  const last = useRef<string>(APP_ROUTE_PATHS.newChat);
  useEffect(() => {
    const { pathname, search, hash } = window.location;
    if (!isSettingsPath(pathname)) last.current = `${pathname}${search}${hash}`;
  });
  return last.current;
}

function DesktopSidebar({ shown, onToggle, user, width, maxWidth, onWidthChange }: SidebarWidthProps & { shown: boolean; onToggle: () => void; user: SidebarUser | null }) {
  const { pathname } = useSidebarPage();
  const active = useActiveSession();
  const openHref = useOpenHref();
  const inSettings = isSettingsPath(pathname);
  const back = usePageBeforeSettings();
  const [head, setHead] = useHeadState();
  // Inside the desktop app on macOS the window's buttons stand over the sidebar's top left: a strip above it has the button
  // that hides it beside them, and the rail makes room (src/app/desktop/titlebar.tsx).
  const macTitlebar = useMacTitlebar();
  const onHide = macTitlebar ? null : onToggle;
  // `/` is the list's field's while the list shows, but on the pages that have such a field of their own.
  const finds = shown && !inSettings && pathname !== APP_ROUTE_PATHS.projects && pathname !== APP_ROUTE_PATHS.teams;
  const rail = (
    <SidebarRail
      user={user}
      onShow={(at) => {
        if (at === "needs-you") {
          setHead({ needsYou: true });
          // Settings' pages stand where the chats would.
          if (inSettings) openHref(back);
        }
        onToggle();
      }}
    />
  );
  return (
    <>
      {shown ? null : macTitlebar ? (
        <div className="contents" data-desktop-rail="">
          {rail}
          <div data-desktop-titlebar-strip="rail" aria-hidden className="hidden" />
        </div>
      ) : (
        rail
      )}
      {/* Hidden, the column stays mounted, so its list keeps its place. */}
      <ResizableDesktopSidebar width={width} maxWidth={maxWidth} onWidthChange={onWidthChange} hidden={!shown}>
        <div data-desktop-sidebar={macTitlebar ? "strip" : undefined} className="flex h-full w-full min-w-0 flex-shrink-0 flex-col border-r border-border bg-background">
          {macTitlebar ? (
            <div data-desktop-titlebar-strip="" className="flex h-12 shrink-0 items-center justify-end px-2">
              <HideSidebarButton onHide={onToggle} />
            </div>
          ) : null}
          <div className="relative min-h-0 flex-1">
            <div inert={inSettings} className={cn("absolute inset-0 flex flex-col", inSettings && HIDDEN_PANEL)}>
              <SidebarNav onlyNeedsYou={head.needsYou} onNeedsYou={() => setHead((state) => ({ needsYou: !state.needsYou }))} onHide={onHide} />
              <Chats {...active} phone={false} head={head} onHeadChange={setHead} finds={finds} />
            </div>
            {inSettings ? (
              <div className="absolute inset-0 flex flex-col">
                <SettingsNav back={back} onHide={onHide} />
                <SettingsTab active={shown} />
              </div>
            ) : null}
          </div>
          <SidebarFoot user={user} />
        </div>
      </ResizableDesktopSidebar>
    </>
  );
}

// ------------------------------------------------------------------ a phone's screen

/** One tab's content. The inactive tabs stay mounted, invisible and inert, so each keeps its scroll position; they are
 * also transparent, since a row's buttons that always show on a phone (`max-md:visible`) would show through
 * `invisible` alone. */
function SidebarTabPanel({ tab, active, children }: { tab: SidebarTab; active: boolean; children: ReactNode }) {
  return (
    <div id={sidebarPanelId(tab)} role="tabpanel" aria-labelledby={sidebarTabId(tab)} inert={!active} className={cn("absolute inset-0 flex flex-col", !active && HIDDEN_PANEL)}>
      {children}
    </div>
  );
}

/** In the iPhone app's own sidebar a swipe to the left closes it. Not on the rows of the Chats tab, where it uncovers what can be
 * done with one (row-swipe.tsx), unless it starts at the screen's edge, nor under a dialog or a sheet: the app is told where
 * (`keepSwipes`). `list`: what the tab shows while the sidebar does. */
function useKeepsSwipes(sidebar: RefObject<HTMLElement | null>, list: "chats" | "needs-you" | null) {
  const covered = usePageCovered();
  useEffect(() => {
    if (!isAppSidebar) return;
    const rows = list && !covered ? sidebar.current?.querySelector<HTMLElement>(`#${sidebarPanelId("list")} .overflow-y-auto:not([inert] *)`) : null;
    if (!rows) return tellApp(phoneApp?.keepSwipes?.(covered ? "all" : []));
    /** Down to the last of a short list's rows. */
    const sizes = new ResizeObserver(() => {
      const { x, y, width, height } = rows.getBoundingClientRect();
      const end = Math.max(0, ...[...rows.children].map((child) => child.getBoundingClientRect().bottom)) + rows.scrollTop - y;
      tellApp(phoneApp?.keepSwipes?.([{ x, y, width: width - CLOSING_EDGE_PX, height: Math.min(height, end) }]));
    });
    const observe = () => {
      sizes.disconnect();
      for (const element of [rows, ...rows.children]) sizes.observe(element);
    };
    observe();
    const changes = new MutationObserver(observe);
    changes.observe(rows, { childList: true });
    return () => {
      changes.disconnect();
      sizes.disconnect();
    };
  }, [sidebar, list, covered]);
}

function PhoneSidebar({ shown, tab, onTabChange, user, onOpenUsage }: { shown: boolean; tab: SidebarTab; onTabChange: (tab: SidebarTab) => void; user: SidebarUser | null; onOpenUsage?: () => void }) {
  const navigate = useNavigate();
  const [head, setHead] = useHeadState();
  const active = useActiveSession();
  // The page it marks: the one it was left from stays marked, so the list comes back as it was.
  const { left } = useSidebarPage();
  const openUsage = onOpenUsage ?? (() => void navigate({ to: APP_ROUTE_PATHS.usage }));
  /** Opens a tab. The one that is open already goes to the top of its list, as in a phone's own apps. */
  const openTab = (next: SidebarTab) => {
    if (next !== tab) return onTabChange(next);
    const still = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    // The chats lie unseen under those that need the user while Needs you is on.
    document.getElementById(sidebarPanelId(next))?.querySelector(".overflow-y-auto:not([inert] *)")?.scrollTo({ top: 0, behavior: still ? "instant" : "smooth" });
  };

  // Coming to it moves the focus into it, onto the selected tab; leaving it returns the focus to what led there, unless
  // the focus moved elsewhere. Under a finger the sidebar itself takes it: after a swipe the tab would show a keyboard's
  // ring.
  const element = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const sidebar = element.current;
    if (!shown || !sidebar) return;
    const focused = document.activeElement;
    const opener = focused instanceof HTMLElement && focused !== document.body && !sidebar.contains(focused) ? focused : null;
    const target = window.matchMedia("(pointer: coarse)").matches ? sidebar : sidebar.querySelector<HTMLElement>('[role="tab"][aria-selected="true"]');
    target?.focus({ preventScroll: true });
    return () => {
      const current = document.activeElement;
      if (opener?.isConnected && (!current || current === document.body || sidebar.contains(current))) opener.focus({ preventScroll: true });
    };
  }, [shown]);
  // It is the whole screen, so Escape goes back to the page wherever the focus is, unless the Escape closed a menu, a
  // dialog or an edit in it, or cleared the selection.
  useEffect(() => {
    if (!shown) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape" && !event.defaultPrevented) leaveSidebar();
    };
    document.addEventListener("keydown", onKeyDown);
    return () => document.removeEventListener("keydown", onKeyDown);
  }, [shown]);

  // Its lists scroll by themselves once it stands alone on the screen: not while it slides over a page or off it, nor as
  // the page under it goes, which Safari on iOS would show with an empty list (`data-still`, list.css).
  const [stands, setStands] = useState(false);
  useEffect(() => {
    if (!left) return setStands(false);
    const timer = window.setTimeout(() => setStands(true), STANDS_MS);
    return () => window.clearTimeout(timer);
  }, [left]);
  // (The iPhone app's own sidebar never moves over the page itself.)
  const still = !isAppSidebar && !(left && stands);
  // In a window of the desktop app this narrow on macOS, each tab's title bar starts after the window's buttons (titlebar.css).
  const macTitlebar = useMacTitlebar();

  const content = (
    <>
      <div className="relative min-h-0 flex-1">
        <SidebarTabPanel tab="list" active={tab === "list"}>
          <Chats {...active} phone head={head} onHeadChange={setHead} finds={tab === "list" && shown} />
        </SidebarTabPanel>
        <SidebarTabPanel tab="projects" active={tab === "projects"}>
          <ProjectsTab active={tab === "projects" && shown} />
        </SidebarTabPanel>
        <SidebarTabPanel tab="teams" active={tab === "teams"}>
          <TeamsTab active={tab === "teams" && shown} />
        </SidebarTabPanel>
        <SidebarTabPanel tab="settings" active={tab === "settings"}>
          <SettingsTab active={tab === "settings" && shown} />
        </SidebarTabPanel>
        <SidebarTabPanel tab="more" active={tab === "more"}>
          <PhoneSidebarHead tab="more" />
          <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain pb-20">
            <SidebarMoreTab user={user} onOpenUsage={openUsage} />
          </div>
        </SidebarTabPanel>
        <PhoneNewChat shown={shown} onNewChat={() => void navigate({ to: APP_ROUTE_PATHS.newChat })} />
      </div>
      <PhoneSidebarTabs tab={tab} shown={shown} onTabChange={openTab} />
    </>
  );
  useKeepsSwipes(element, !shown || tab !== "list" ? null : head.needsYou ? "needs-you" : "chats");
  // (As wide as the app's view of it, which keeps clear of the notch of a phone held sideways.)
  if (isAppSidebar)
    return (
      <div ref={element} role="region" aria-label="Sidebar" tabIndex={-1} inert={!shown} className="fixed inset-0 z-50 flex flex-col pt-[env(safe-area-inset-top)] outline-none">
        {content}
      </div>
    );

  return (
    <>
      {/* The whole screen, safe areas included; while a page shows, it stays mounted but hidden and inert. Its content
          keeps beside the page's scrollbar place, as the page does. */}
      <div
        ref={element}
        role="region"
        aria-label="Sidebar"
        tabIndex={-1}
        inert={!shown}
        data-still={still ? "" : undefined}
        className={cn(
          "fixed inset-0 z-50 flex flex-col bg-background outline-none pt-[env(safe-area-inset-top)] pl-[env(safe-area-inset-left)] pr-[calc(env(safe-area-inset-right)+var(--scrollbar-compensation))] duration-200 ease-out motion-reduce:transition-none",
          // Its edge while it slides over the page, off the screen once it is there.
          "shadow-[0_0_2rem_rgb(0_0_0/0.16)] after:absolute after:inset-y-0 after:left-full after:w-px after:bg-border",
          // It slides in already visible, so the focus can move into it at once, and stays visible until it has slid out.
          shown ? "visible translate-x-0 transition-[translate]" : "invisible -translate-x-full transition-[translate,visibility]",
        )}
      >
        <div data-desktop-sidebar={macTitlebar ? "inline" : undefined} className="flex h-full w-full min-w-0 flex-shrink-0 flex-col bg-background">
          {content}
        </div>
      </div>
      <SidebarEdge sidebar={element} shown={shown} />
    </>
  );
}
