/**
 * The sidebar: one copy for the current layout. On a phone it is a screen of its own, one step back from the first page
 * (navigation/app-history.ts): what is opened from it is a page over it, whose way back leads there, and a swipe from the
 * left edge pulls it in (sidebar-edge.tsx). Its tabs are along its bottom, New chat over them. It
 * stays mounted while a page shows (hidden and inert), so its tab, scroll position and pages survive leaving it and
 * coming back, and it still marks the page the person came from (sidebar-page.tsx). On desktop it is the resizable
 * column (240 to 480 px), or the collapsed rail.
 *
 * - The list: the user's sessions and their teammates' shared ones in one list (SessionList). Its tab uses
 *   `MessagesSquare` with the number of unseen sessions.
 * - Projects: every project, one line each (ProjectsTab), which opens the project's page.
 * - Teams: pending team invitations, the user's teams, and Create team (TeamsTab).
 * - Settings: account Settings navigation (SettingsTab), so Settings has no second sidebar of its own on desktop.
 * - More: workspace page destinations that overflowed the top bar at the current sidebar width, plus the account
 *   card, Help links, and the user's tags.
 */
import { useEffect, useRef, useState, type ReactNode } from "react";
import { useNavigate } from "@richie-router/react";
import { api } from "@/api/client";
import { cn } from "@/lib/utils";
import { APP_ROUTE_PATHS } from "@/app/route-paths";
import { useUserEvents } from "@/platform-hooks/use-user-events";
import { SidebarOrderingProvider } from "@/app/components/SidebarOrdering";
import { ResizableDesktopSidebar, type SidebarWidthProps } from "@/app/components/ResizableDesktopSidebar";
import {
  PHONE_PAGE_COUNT,
  PhoneNewChat,
  PhoneSidebarHead,
  PhoneSidebarTabs,
  SidebarMoreTab,
  SidebarRail,
  SidebarTabBar,
  computeVisiblePageCount,
  sidebarPanelId,
  sidebarTabId,
  useSidebarTab,
  type SidebarTab,
} from "@/app/components/SidebarTabs";
import type { SidebarLayout } from "@/app/components/use-sidebar-layout";
import { leaveSidebar } from "@/app/navigation/app-history";
import { SessionList } from "./SessionList";
import { ProjectsTab } from "./ProjectsTab";
import { TeamsTab } from "./TeamsTab";
import { SettingsTab } from "./SettingsTab";
import { SidebarEdge } from "./sidebar-edge";
import { SidebarPageProvider, useSidebarPage } from "./sidebar-page";
import { sidebarTitlebar, useMacTitlebar } from "@/app/desktop/titlebar";

/** How long the phone's sidebar has stood alone on the screen before its lists scroll: Safari has drawn it there by then. */
const STANDS_MS = 100;

interface SidebarProps extends SidebarWidthProps {
  /** Phones: the sidebar is the screen. Desktop: the column is expanded, not the rail. */
  isExpanded: boolean;
  layout: SidebarLayout;
  /** Controlled active tab when lifted to RootLayout; falls back to local `useSidebarTab()` in standalone fixtures. */
  tab?: SidebarTab;
  onTabChange?: (tab: SidebarTab) => void;
  /** Desktop: collapses the column, or expands the rail. */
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

/** One tab's content. The inactive tabs stay mounted, invisible and inert, so each keeps its scroll position; they are
 * also transparent, since a row's buttons that always show on a phone (`max-md:visible`) would show through
 * `invisible` alone. */
function SidebarTabPanel({ tab, active, children }: { tab: SidebarTab; active: boolean; children: ReactNode }) {
  return (
    <div id={sidebarPanelId(tab)} role="tabpanel" aria-labelledby={sidebarTabId(tab)} inert={!active} className={cn("absolute inset-0 flex flex-col", !active && "invisible pointer-events-none opacity-0")}>
      {children}
    </div>
  );
}

function SidebarContent({ isExpanded, layout, tab: controlledTab, onTabChange, onToggleExpanded, onOpenUsage, width, maxWidth, onWidthChange }: SidebarProps) {
  const navigate = useNavigate();
  const [localTab, setLocalTab] = useSidebarTab();
  const tab = controlledTab ?? localTab;
  const setTab = onTabChange ?? setLocalTab;
  const phone = layout === "phone";
  const userQuery = api.getCurrentUser.useQuery({ queryKey: ["getCurrentUser"], queryData: {} });
  const user = userQuery.data?.payload ?? null;
  // The user's change feed: the list and everything else the sidebar shows follow it.
  useUserEvents();
  // The page it marks: on a phone the one it was left from stays marked, so the list comes back as it was.
  const { params, left } = useSidebarPage();
  // A teammate's session open on its team page is selected in the list too.
  const activeSessionId = params.team ? undefined : params.sessionId;
  const activeTeamSessionId = params.team ? params.sessionId : undefined;

  const newChat = () => void navigate({ to: APP_ROUTE_PATHS.newChat });
  const openUsage = onOpenUsage ?? (() => void navigate({ to: APP_ROUTE_PATHS.usage }));

  // Coming to the phone's sidebar moves the focus into it, onto the selected tab; leaving it returns the focus to
  // what led there, unless the focus moved elsewhere. Under a finger the sidebar itself takes it: after a swipe the tab
  // would show a keyboard's ring.
  const phoneSidebarRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const sidebar = phoneSidebarRef.current;
    if (!phone || !isExpanded || !sidebar) return;
    const active = document.activeElement;
    const opener = active instanceof HTMLElement && active !== document.body && !sidebar.contains(active) ? active : null;
    const target = window.matchMedia("(pointer: coarse)").matches ? sidebar : sidebar.querySelector<HTMLElement>('[role="tab"][aria-selected="true"]');
    target?.focus({ preventScroll: true });
    return () => {
      const current = document.activeElement;
      if (opener?.isConnected && (!current || current === document.body || sidebar.contains(current))) opener.focus({ preventScroll: true });
    };
  }, [phone, isExpanded]);
  // It is the whole screen, so Escape goes back to the page wherever the focus is, unless the Escape closed a menu, a
  // dialog or an edit in it, or cleared the selection.
  useEffect(() => {
    if (!phone || !isExpanded) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape" && !event.defaultPrevented) leaveSidebar();
    };
    document.addEventListener("keydown", onKeyDown);
    return () => document.removeEventListener("keydown", onKeyDown);
  }, [phone, isExpanded]);

  // On a phone its lists scroll by themselves once it stands alone on the screen: not while it slides over a page or off
  // it, nor as the page under it goes, which Safari on iOS would show with an empty list (`data-still`, list.css).
  const [stands, setStands] = useState(false);
  useEffect(() => {
    if (!left) return setStands(false);
    const timer = window.setTimeout(() => setStands(true), STANDS_MS);
    return () => window.clearTimeout(timer);
  }, [left]);
  const still = phone && !(left && stands);

  // Inside Otti Desktop on macOS, the window's traffic lights sit at the sidebar's top left: its tab bar starts after
  // them, or a strip above it holds them, and the collapsed rail makes room (src/app/desktop/titlebar.tsx).
  const macTitlebar = useMacTitlebar();
  const titlebar = sidebarTitlebar(macTitlebar, phone, width);
  // The column's exact width is `width`, minus its 1 px right border.
  const visiblePageCount = phone ? PHONE_PAGE_COUNT : computeVisiblePageCount(Math.max(0, width - 1 - (titlebar?.barRoom ?? 0)));

  const content = (
    <div data-desktop-sidebar={titlebar?.mode} className="flex h-full w-full min-w-0 flex-shrink-0 flex-col border-border bg-background md:border-r">
      {titlebar?.mode === "strip" ? <div data-desktop-titlebar-strip="" aria-hidden className="hidden h-12 shrink-0" /> : null}
      {phone ? (
        <PhoneSidebarHead tab={tab} onOpenUsage={openUsage} />
      ) : (
        <SidebarTabBar tab={tab} onTabChange={setTab} onClose={onToggleExpanded} onNewChat={newChat} onOpenUsage={openUsage} visiblePageCount={visiblePageCount} />
      )}
      <div className="relative min-h-0 flex-1">
        <SidebarTabPanel tab="list" active={tab === "list"}>
          <SessionList activeSessionId={activeSessionId} activeTeamSession={params.team && activeTeamSessionId ? { team: params.team, sessionId: activeTeamSessionId } : undefined} />
        </SidebarTabPanel>
        <SidebarTabPanel tab="projects" active={tab === "projects"}>
          <ProjectsTab active={tab === "projects" && isExpanded} />
        </SidebarTabPanel>
        <SidebarTabPanel tab="teams" active={tab === "teams"}>
          <TeamsTab active={tab === "teams" && isExpanded} />
        </SidebarTabPanel>
        <SidebarTabPanel tab="settings" active={tab === "settings"}>
          <SettingsTab active={tab === "settings" && isExpanded} />
        </SidebarTabPanel>
        <SidebarTabPanel tab="more" active={tab === "more"}>
          <div className="h-full overflow-y-auto overscroll-contain max-md:pb-20">
            <SidebarMoreTab user={user} visiblePageCount={visiblePageCount} onOpenUsage={openUsage} />
          </div>
        </SidebarTabPanel>
        {phone ? <PhoneNewChat onNewChat={newChat} /> : null}
      </div>
      {phone ? <PhoneSidebarTabs tab={tab} onTabChange={setTab} /> : null}
    </div>
  );

  const rail = (
    <SidebarRail
      activeTab={tab}
      onExpand={(next) => {
        if (next) setTab(next);
        onToggleExpanded();
      }}
      onNewChat={newChat}
      onOpenUsage={openUsage}
    />
  );

  // The user's shares, which the cards and chips read, come from the root layout (`OwnSharesProvider`).
  return (
    <>
      {phone ? (
        <>
          {/* The whole screen, safe areas included; while a page shows, it stays mounted but hidden and inert. Its content
              keeps beside the page's scrollbar place, as the page does. */}
          <div
            ref={phoneSidebarRef}
            role="region"
            aria-label="Sidebar"
            tabIndex={-1}
            inert={!isExpanded}
            data-still={still ? "" : undefined}
            className={cn(
              "fixed inset-0 z-50 flex flex-col bg-background outline-none pt-[env(safe-area-inset-top)] pl-[env(safe-area-inset-left)] pr-[calc(env(safe-area-inset-right)+var(--scrollbar-compensation))] duration-200 ease-out motion-reduce:transition-none",
              // Its edge while it slides over the page, off the screen once it is there.
              "shadow-[0_0_2rem_rgb(0_0_0/0.16)] after:absolute after:inset-y-0 after:left-full after:w-px after:bg-border",
              // It slides in already visible, so the focus can move into it at once, and stays visible until it has slid out.
              isExpanded ? "visible translate-x-0 transition-[translate]" : "invisible -translate-x-full transition-[translate,visibility]",
            )}
          >
            {content}
          </div>
          <SidebarEdge sidebar={phoneSidebarRef} shown={isExpanded} />
        </>
      ) : (
        <>
          {!isExpanded ? (
            macTitlebar ? (
              <div className="contents" data-desktop-rail="">
                {rail}
                <div data-desktop-titlebar-strip="rail" aria-hidden className="hidden" />
              </div>
            ) : (
              rail
            )
          ) : null}
          {/* Collapsed, the column stays mounted, so its tabs keep their state. */}
          <ResizableDesktopSidebar width={width} maxWidth={maxWidth} onWidthChange={onWidthChange} hidden={!isExpanded}>
            {content}
          </ResizableDesktopSidebar>
        </>
      )}
    </>
  );
}
