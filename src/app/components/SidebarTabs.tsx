/**
 * The pages the sidebar leads to, and the phone's sidebar's tabs.
 *
 * On a phone, where the sidebar is a screen of its own, the tabs are a labelled bar along its bottom
 * (`PhoneSidebarTabs`): Chats, with how many need the user, Projects, Teams, with a dot while an invitation waits, Settings,
 * and More, with every other page. New chat is a button over it (`PhoneNewChat`). Each tab starts with a title bar of its
 * own (`PhoneSidebarHead`), at whose end an icon opens the field that finds something in the tab. A wide window has no tabs:
 * its sidebar is the list, with words around it (`SidebarFrame.tsx`). The bar under it looks like the tabs, but leads to pages
 * beside the list: Usage, Teams and Settings, and More to the rest (`SIDEBAR_PAGE_LINKS`).
 */
import { useCallback, useState, type KeyboardEvent, type ReactNode } from "react";
import { Link } from "@richie-router/react";
import {
  Archive,
  BarChart3,
  BookOpen,
  Bug,
  CalendarClock,
  ExternalLink,
  FolderGit2,
  Gift,
  GitBranch,
  LifeBuoy,
  ListChecks,
  ListOrdered,
  ListTree,
  Loader2,
  LogOut,
  MessagesSquare,
  MoreHorizontal,
  Plus,
  Search,
  Settings,
  ShieldCheck,
  Users,
  type LucideIcon,
} from "lucide-react";
import { api } from "@/api/client";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { cn } from "@/lib/utils";
import { APP_ROUTE_PATHS } from "@/app/route-paths";
import { COMMUNITY_PATH } from "@/app/community";
import { ISSUES_URL } from "@/app/issues";
import { useLogOut } from "@/app/log-out";
import { useOnboardingEnabled } from "@/app/onboarding/onboarding-state";
import { userDocsUrl } from "@/app/user-docs";
import { inDesktop } from "@/app/desktop/bridge";
import { openInBrowser } from "@/app/desktop/browser-only";
import { leaveSidebar } from "@/app/navigation/app-history";
import { isAppSidebar } from "@/app/phone/bridge";
import { NeedsYouBadge, useNeedsYou } from "@/app/sidebar/NeedsYou";
import { toastsAbove } from "@/components/ui/toast";
import { useSidebarPage } from "@/app/sidebar/sidebar-page";
import { DiscordMark } from "./DiscordMark";
import { SidebarIcon } from "./SidebarIcon";

const SIDEBAR_TABS = ["list", "projects", "teams", "settings", "more"] as const;
export type SidebarTab = (typeof SIDEBAR_TABS)[number];
export const isSidebarTab = (tab: string | null): tab is SidebarTab => SIDEBAR_TABS.some((known) => known === tab);
export const SIDEBAR_TAB_STORAGE_KEY = "r5d:sidebar-view";

function readSidebarTab(): SidebarTab {
  try {
    const stored = localStorage.getItem(SIDEBAR_TAB_STORAGE_KEY);
    return isSidebarTab(stored) ? stored : "list";
  } catch {
    return "list";
  }
}

export function useSidebarTab() {
  const [tab, setTabState] = useState<SidebarTab>(readSidebarTab);
  const setTab = useCallback((next: SidebarTab) => {
    setTabState(next);
    try {
      localStorage.setItem(SIDEBAR_TAB_STORAGE_KEY, next);
    } catch {
      /* Storage may be unavailable. */
    }
  }, []);
  return [tab, setTab] as const;
}

/** Team invitations waiting for the user; the Teams sidebar tab shows a dot while any are pending. The change feed's `teams` family refreshes them, so an idle sidebar asks for nothing. */
export function useTeamInvitationCount(enabled = true) {
  const teamsQuery = api.listTeams.useQuery({ queryKey: ["listTeams"], queryData: {}, enabled });
  return teamsQuery.data?.status === 200 ? teamsQuery.data.payload.invitations.length : 0;
}

const TABS: Array<{ id: SidebarTab; label: string; icon: LucideIcon }> = [
  { id: "list", label: "Chats", icon: MessagesSquare },
  { id: "projects", label: "Projects", icon: FolderGit2 },
  { id: "teams", label: "Teams", icon: Users },
  { id: "settings", label: "Settings", icon: Settings },
  { id: "more", label: "More", icon: MoreHorizontal },
];

export type SidebarPageId = "search" | "branches" | "sessions" | "usage" | "skills" | "schedules" | "queues" | "archived";

type PageDestination =
  | typeof APP_ROUTE_PATHS.search
  | typeof APP_ROUTE_PATHS.branches
  | typeof APP_ROUTE_PATHS.sessions
  | typeof APP_ROUTE_PATHS.usage
  | typeof APP_ROUTE_PATHS.skills
  | typeof APP_ROUTE_PATHS.schedules
  | typeof APP_ROUTE_PATHS.queues
  | typeof APP_ROUTE_PATHS.archived;

type MoreDestination = PageDestination | typeof APP_ROUTE_PATHS.onboarding | typeof APP_ROUTE_PATHS.wrapped;

interface SidebarPageLink {
  id: SidebarPageId;
  to: PageDestination;
  label: string;
  title?: string;
  icon: LucideIcon;
  isActive: (pathname: string) => boolean;
}

/** The pages that aren't a chat's, a project's, a team's or a setting's, as the phone's More lists them. */
export const SIDEBAR_PAGE_LINKS: readonly SidebarPageLink[] = [
  {
    id: "search",
    to: APP_ROUTE_PATHS.search,
    label: "Search",
    icon: Search,
    isActive: (pathname) => pathname === APP_ROUTE_PATHS.search,
  },
  {
    id: "branches",
    to: APP_ROUTE_PATHS.branches,
    label: "Branches",
    icon: GitBranch,
    isActive: (pathname) => pathname === APP_ROUTE_PATHS.branches,
  },
  {
    id: "sessions",
    to: APP_ROUTE_PATHS.sessions,
    label: "All chats",
    icon: ListTree,
    isActive: (pathname) => pathname === APP_ROUTE_PATHS.sessions,
  },
  {
    id: "usage",
    to: APP_ROUTE_PATHS.usage,
    label: "Usage",
    title: "Usage (⌘U)",
    icon: BarChart3,
    isActive: (pathname) => pathname === APP_ROUTE_PATHS.usage,
  },
  {
    id: "skills",
    to: APP_ROUTE_PATHS.skills,
    label: "Skills",
    icon: BookOpen,
    isActive: (pathname) => pathname === APP_ROUTE_PATHS.skills,
  },
  {
    id: "schedules",
    to: APP_ROUTE_PATHS.schedules,
    label: "Scheduled jobs",
    icon: CalendarClock,
    isActive: (pathname) => pathname === APP_ROUTE_PATHS.schedules,
  },
  {
    id: "queues",
    to: APP_ROUTE_PATHS.queues,
    label: "Queued jobs",
    icon: ListOrdered,
    isActive: (pathname) => pathname === APP_ROUTE_PATHS.queues,
  },
  {
    id: "archived",
    to: APP_ROUTE_PATHS.archived,
    label: "Archived",
    icon: Archive,
    isActive: (pathname) => pathname === APP_ROUTE_PATHS.archived,
  },
];

export const sidebarTabId = (tab: SidebarTab) => `sidebar-tab-${tab}`;
export const sidebarPanelId = (tab: SidebarTab) => `sidebar-panel-${tab}`;

function InvitationDot({ className }: { className?: string }) {
  return <span aria-hidden="true" className={cn("pointer-events-none absolute right-0.5 top-0.5 size-2 rounded-full bg-primary ring-2 ring-background", className)} />;
}

/** The marks on a tab's icon: on Chats how many need the user, on Teams a dot while an invitation waits.
 * The count stays inside the icon's box at the top, so its ring doesn't paint over the bar's border, and is placed by
 * its left edge, so a wider number grows away from the icon. */
function TabMark({ tab, needsYou, invitations }: { tab: SidebarTab; needsYou: number; invitations: number }) {
  if (tab === "list") return <NeedsYouBadge count={needsYou} className="left-[18px] top-0" />;
  if (tab === "teams" && invitations > 0) return <InvitationDot />;
  return null;
}

function tabLabel(tab: SidebarTab, label: string, needsYou: number, invitations: number) {
  if (tab === "list" && needsYou > 0) return `${label}, ${needsYou} ${needsYou === 1 ? "needs" : "need"} you`;
  if (tab === "teams" && invitations > 0) return `${label}, ${invitations} team invitation${invitations === 1 ? "" : "s"}`;
  return label;
}

/** The arrow keys, Home and End move between the sidebar's tabs and open the one they reach. */
function moveTab(event: KeyboardEvent<HTMLButtonElement>, id: SidebarTab, onTabChange: (tab: SidebarTab) => void) {
  const index = TABS.findIndex((item) => item.id === id);
  const next =
    event.key === "ArrowRight" ? (index + 1) % TABS.length : event.key === "ArrowLeft" ? (index + TABS.length - 1) % TABS.length : event.key === "Home" ? 0 : event.key === "End" ? TABS.length - 1 : null;
  if (next === null) return;
  event.preventDefault();
  const nextTab = TABS[next]!;
  onTabChange(nextTab.id);
  event.currentTarget.parentElement?.querySelector<HTMLButtonElement>(`#${sidebarTabId(nextTab.id)}`)?.focus();
}

/** What the open field of a title bar lies over: it goes as the field opens, and comes back as it folds. Its visibility has a
 * transition only while the field is open. It inherits its tab's visibility too, and with a transition at all times it would
 * follow that a frame late: Safari doesn't draw clipped text that turns visible after what is around it, so the tab's name
 * would be missing. */
const UNDER_FIND =
  "transition-opacity duration-150 group-has-[[data-find=open]]/head:invisible group-has-[[data-find=open]]/head:opacity-0 group-has-[[data-find=open]]/head:transition-[opacity,visibility]";

/** The title bar of a tab of the phone's sidebar: the tab's name, what the tab has beside it, and last the field that finds
 * something in its list, folded into its icon (`FindField`'s `folds`), which opens over all of it. In the iPhone app's own sidebar
 * the button that opened it stands before them, where it stands on the page, and closes it. In the desktop app on a
 * Mac a window this narrow is moved by the bar, and its content starts after the window's buttons (titlebar.css). */
export function PhoneSidebarHead({ tab, find, children }: { tab: SidebarTab; find?: ReactNode; children?: ReactNode }) {
  return (
    <div data-phone-sidebar-head="" className={cn("flex h-12 shrink-0 pr-2", isAppSidebar ? "items-stretch gap-1 pl-1.5" : "pl-4")}>
      {isAppSidebar ? (
        <button
          type="button"
          aria-label="Close the sidebar"
          onClick={leaveSidebar}
          className="flex size-9 shrink-0 cursor-pointer items-center justify-center self-center rounded-full transition-colors hover:bg-muted/80 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/50"
        >
          <SidebarIcon className="size-6" />
        </button>
      ) : null}
      <div className="group/head @container/head relative flex min-w-0 flex-1 items-center gap-0.5">
        <h1 className={cn("min-w-0 flex-1 truncate text-[22px] font-bold tracking-tight", UNDER_FIND)}>{TABS.find((item) => item.id === tab)?.label}</h1>
        {children ? <div className={cn("flex shrink-0 items-center gap-0.5", UNDER_FIND)}>{children}</div> : null}
        {/* Its place while it is folded. */}
        {find ? <div className="size-10 shrink-0">{find}</div> : null}
      </div>
    </div>
  );
}

/** The phone's sidebar's tabs, along the bottom of its screen: each its icon, with its mark, over its name. */
export function PhoneSidebarTabs({ tab, shown, onTabChange }: { tab: SidebarTab; /** The sidebar is on the screen: toasts stand above the tabs. */ shown: boolean; onTabChange: (tab: SidebarTab) => void }) {
  const needsYou = useNeedsYou().count ?? 0;
  const invitations = useTeamInvitationCount();
  return (
    <div ref={shown ? toastsAbove : undefined} role="tablist" aria-label="Sidebar" className="flex shrink-0 border-t border-border bg-background pb-[env(safe-area-inset-bottom)] in-[.otti-sidebar]:border-transparent in-[.otti-sidebar]:bg-transparent">
      {TABS.map(({ id, label, icon: Icon }) => {
        const selected = tab === id;
        return (
          <button
            key={id}
            id={sidebarTabId(id)}
            type="button"
            role="tab"
            aria-selected={selected}
            aria-controls={sidebarPanelId(id)}
            aria-label={tabLabel(id, label, needsYou, invitations)}
            tabIndex={selected ? 0 : -1}
            onClick={() => onTabChange(id)}
            onKeyDown={(event) => moveTab(event, id, onTabChange)}
            className={cn(
              "flex h-14 min-w-0 flex-1 cursor-pointer flex-col items-center justify-center gap-0.5 text-[10.5px] font-medium text-muted-foreground transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring/50",
              selected && "font-semibold text-foreground",
            )}
          >
            <span className="relative flex size-7 items-center justify-center">
              <Icon className="size-[22px]" aria-hidden="true" />
              <TabMark tab={id} needsYou={needsYou} invitations={invitations} />
            </span>
            {label}
          </button>
        );
      })}
    </div>
  );
}

/** New chat on a phone: a button over the sidebar's end, within the thumb's reach whichever tab shows. It makes room for the
 * buttons of a chat that is swiped under it (`data-aside`, row-swipe.tsx). */
export function PhoneNewChat({ shown, onNewChat }: { shown: boolean; onNewChat: () => void }) {
  return (
    <button
      ref={shown ? toastsAbove : undefined}
      type="button"
      data-over-list=""
      onClick={onNewChat}
      className="absolute bottom-4 right-4 z-10 flex h-12 cursor-pointer items-center gap-1.5 rounded-full bg-primary pl-4 pr-5 text-[15px] font-semibold text-primary-foreground shadow-lg shadow-black/20 transition-[background-color,opacity] hover:bg-primary/90 data-[aside]:pointer-events-none data-[aside]:opacity-0 focus-visible:outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50"
    >
      <Plus className="size-5" aria-hidden="true" />
      New chat
    </button>
  );
}

function MoreLink({
  to,
  icon,
  active,
  onClickOverride,
  children,
  badge,
}: {
  to: MoreDestination;
  icon: ReactNode;
  active: boolean;
  onClickOverride?: () => void;
  children: ReactNode;
  badge?: ReactNode;
}) {
  const classes = cn(
    "flex w-full cursor-pointer items-center gap-2 rounded-lg px-2 py-2.5 text-left text-sm transition-colors",
    active
      ? "bg-cyan-600/[0.08] font-medium text-foreground ring-1 ring-inset ring-cyan-600/30 dark:bg-cyan-400/[0.08] dark:ring-cyan-400/30"
      : "text-foreground/90 hover:bg-muted/70",
  );
  const content = (
    <>
      <span className={active ? "text-cyan-600 dark:text-cyan-400" : "text-muted-foreground"}>{icon}</span>
      <span className="min-w-0 flex-1 truncate">{children}</span>
      {badge}
    </>
  );

  if (onClickOverride) {
    return (
      <button type="button" aria-current={active ? "page" : undefined} onClick={onClickOverride} className={classes}>
        {content}
      </button>
    );
  }
  return (
    <Link to={to} aria-current={active ? "page" : undefined} className={classes}>
      {content}
    </Link>
  );
}

/** A link out of the app, to the manual, the community or the issue tracker: it opens in a new tab, so the conversation
 * stays open. Another site gets no referrer; /discord, this site's own address, gets it, so its open counts as one from
 * this site, and it passes none on to Discord. */
function HelpLink({ href, icon, children }: { href: string; icon: ReactNode; children: ReactNode }) {
  return (
    <a
      href={href}
      target="_blank"
      rel={href.startsWith("/") && !href.startsWith("//") ? "noopener" : "noopener noreferrer"}
      className="flex items-center gap-2 rounded-lg px-2 py-2.5 text-sm text-foreground/90 transition-colors hover:bg-muted/70"
    >
      <span className="text-muted-foreground">{icon}</span>
      <span className="min-w-0 flex-1 truncate">{children}</span>
      <ExternalLink aria-hidden className="size-3.5 text-muted-foreground" />
      <span className="sr-only"> (opens in a new tab)</span>
    </a>
  );
}

/** The signed-in account, as the sidebar shows it. */
export type SidebarUser = { name?: string | null; handle?: string | null; email?: string | null; avatarUrl?: string | null; isAdmin?: boolean };

/** What the sidebar calls the account: its name, else its handle or its email address. */
export function accountName(user: SidebarUser): string {
  const handle = user.handle?.trim();
  return user.name?.trim() || (handle ? `@${handle}` : "") || user.email?.trim() || "Account";
}

/** The year Wrapped opens at: last year's in January, this year's otherwise. */
export function wrappedYear(): number {
  const today = new Date();
  return today.getMonth() === 0 ? today.getFullYear() - 1 : today.getFullYear();
}

/** Account avatar with clean monogram fallback when there is no image URL or the image fails to load. */
export function AccountAvatar({ name, avatarUrl, className }: { name: string; avatarUrl?: string | null; className?: string }) {
  const src = avatarUrl?.trim() || undefined;
  const initial = name.trim().replace(/^@/, "").slice(0, 1).toUpperCase() || "A";
  return (
    <Avatar className={cn("size-8 shrink-0", className)}>
      {src ? <AvatarImage src={src} alt="" className="object-cover" /> : null}
      <AvatarFallback className="text-xs font-semibold uppercase text-muted-foreground ring-1 ring-inset ring-border/70">
        {initial}
      </AvatarFallback>
    </Avatar>
  );
}

/**
 * The phone's More tab: the pages without a tab of their own, followed by the signed-in account card (avatar, name,
 * handle/email and Log out), Admin settings for an administrator, the setup checklist, and Help (the manual and, where
 * the server's edition has them, Community on Discord and Report a problem).
 */
export function SidebarMoreTab({
  user,
  onOpenUsage,
}: {
  user: SidebarUser | null;
  onOpenUsage?: () => void;
}) {
  const { pathname } = useSidebarPage();
  const { logOut, pending: loggingOut } = useLogOut();
  // The setup checklist reopens here, where the installation offers it.
  const onboarding = useOnboardingEnabled(!!user);
  const handle = user?.handle?.trim() ? `@${user.handle.trim()}` : null;
  const email = user?.email?.trim() || null;
  const userDisplayName = user ? accountName(user) : "Account";
  const userSubtitle = handle && handle !== userDisplayName ? handle : email && email !== userDisplayName ? email : null;

  return (
    <div className="space-y-4 p-2">
      <nav aria-label="More" className="space-y-0.5">
        {SIDEBAR_PAGE_LINKS.map((item) => {
          const Icon = item.icon;
          return (
            <MoreLink
              key={item.id}
              to={item.to}
              icon={<Icon className="size-4" />}
              active={item.isActive(pathname)}
              onClickOverride={item.id === "usage" ? onOpenUsage : undefined}
            >
              {item.label}
            </MoreLink>
          );
        })}
      </nav>

      {user ? (
        <div className="space-y-2">
          <div className="mx-2 flex items-stretch gap-2">
            <div className="flex min-w-0 flex-1 items-center gap-3 rounded-lg border border-border px-3 py-2.5">
              <AccountAvatar name={userDisplayName} avatarUrl={user.avatarUrl} />
              <div className="min-w-0 flex-1">
                <span className="block truncate text-sm font-medium">{userDisplayName}</span>
                {userSubtitle ? <span className="block truncate text-xs text-muted-foreground">{userSubtitle}</span> : null}
              </div>
            </div>
            {/* Inside the desktop app it signs this computer out of the app, which asks first. */}
            <button
              type="button"
              onClick={() => void logOut()}
              disabled={loggingOut}
              aria-label={inDesktop ? "Sign out" : "Log out"}
              title={inDesktop ? "Sign this computer out of the app" : "Log out of this browser"}
              className="flex w-12 shrink-0 cursor-pointer flex-col items-center justify-center gap-0.5 rounded-lg border border-border text-[10px] text-muted-foreground transition-colors hover:bg-muted hover:text-foreground disabled:cursor-not-allowed disabled:opacity-60"
            >
              {loggingOut ? <Loader2 aria-hidden className="size-4 animate-spin" /> : <LogOut aria-hidden className="size-4" />}
              {inDesktop ? "Sign out" : "Log out"}
            </button>
          </div>
          {user.isAdmin ? (
            // The installation's settings: the admin app is a separate document, so a plain link. Inside the
            // desktop app it opens in the browser: administration takes a browser session.
            <a
              href="/admin/settings"
              onClick={
                inDesktop
                  ? (event) => {
                      event.preventDefault();
                      void openInBrowser("/admin/settings");
                    }
                  : undefined
              }
              className="flex items-center gap-2 rounded-lg px-2 py-2.5 text-sm text-foreground/90 transition-colors hover:bg-muted/70"
            >
              <span className="text-muted-foreground">
                <ShieldCheck className="size-4" />
              </span>
              <span className="min-w-0 flex-1 truncate">Admin settings</span>
              {inDesktop ? <ExternalLink aria-hidden className="size-3.5 text-muted-foreground" /> : null}
            </a>
          ) : null}
          {/* Octomerge Wrapped: the year as a story, found here and at /wrapped only. */}
          <MoreLink
            to={APP_ROUTE_PATHS.wrapped}
            icon={<Gift className="size-4" />}
            active={pathname === APP_ROUTE_PATHS.wrapped}
          >
            Your {wrappedYear()} Wrapped
          </MoreLink>
          {onboarding ? (
            <MoreLink
              to={APP_ROUTE_PATHS.onboarding}
              icon={<ListChecks className="size-4" />}
              active={pathname === APP_ROUTE_PATHS.onboarding}
            >
              Set up your workspace
            </MoreLink>
          ) : null}
        </div>
      ) : null}
      <nav aria-label="Help" className="space-y-0.5">
        <HelpLink href={userDocsUrl("index")} icon={<LifeBuoy className="size-4" />}>
          Manual
        </HelpLink>
        {COMMUNITY_PATH ? (
          <HelpLink href={COMMUNITY_PATH} icon={<DiscordMark />}>
            Community on Discord
          </HelpLink>
        ) : null}
        {ISSUES_URL ? (
          <HelpLink href={ISSUES_URL} icon={<Bug className="size-4" />}>
            Report a problem
          </HelpLink>
        ) : null}
      </nav>
    </div>
  );
}
