/**
 * What stands around the list in the desktop's sidebar, in words:
 *
 * - **Over it** (`SidebarNav`): New chat, with the button that hides the sidebar beside it; Search; and Needs you, how
 *   many chats ask something or have a result not seen yet, which narrows the list to them.
 * - **Under it** (`SidebarFoot`): the account, whose menu leads to every page that isn't a chat, and Settings.
 * - **While a settings page shows**, Settings' pages take the list's place, and the way back to the chats stands over them
 *   (`SettingsNav`).
 * - **Hidden** (`SidebarRail`), the same as a narrow column of icons, each named by its tooltip.
 */
import { useState, type ReactNode } from "react";
import { Link } from "@richie-router/react";
import { ArrowLeft, Bug, ChevronUp, CircleHelp, ExternalLink, FolderGit2, Gift, Inbox, LifeBuoy, ListChecks, LogOut, PanelLeftClose, PanelLeftOpen, Search, Settings, ShieldCheck, SquarePen, Users, type LucideIcon } from "lucide-react";
import { cn } from "@/lib/utils";
import { APP_ROUTE_PATHS } from "@/app/route-paths";
import { COMMUNITY_PATH } from "@/app/community";
import { DiscordMark } from "@/app/components/DiscordMark";
import { AccountAvatar, accountName, SIDEBAR_PAGE_LINKS, useTeamInvitationCount, wrappedYear, type SidebarUser } from "@/app/components/SidebarTabs";
import { inDesktop } from "@/app/desktop/bridge";
import { openInBrowser } from "@/app/desktop/browser-only";
import { ISSUES_URL } from "@/app/issues";
import { useLogOut } from "@/app/log-out";
import { useOnboardingEnabled } from "@/app/onboarding/onboarding-state";
import { searchShortcut } from "@/app/search/search-shortcut";
import { AppLink } from "@/app/teams/team-ui";
import { userDocsUrl } from "@/app/user-docs";
import { MenuItem, MenuSeparator, MenuSub, RowMenu } from "./menu";
import { NEEDS_YOU_TITLE, NeedsYouBadge, NeedsYouCount, needsYouLabel, useNeedsYou } from "./NeedsYou";
import { useSidebarPage } from "./sidebar-page";
import { SELECTED_ROW } from "./tones";

const FOCUS_RING = "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/60";
const NAV_ROW = cn("flex h-8 w-full min-w-0 cursor-pointer items-center gap-2.5 rounded-md px-2 text-[13px] font-medium text-foreground transition-colors hover:bg-muted", FOCUS_RING);
const ICON_BUTTON = cn("flex size-8 shrink-0 cursor-pointer items-center justify-center rounded-md text-muted-foreground transition-colors hover:bg-muted hover:text-foreground", FOCUS_RING);

function NavIcon({ icon: Icon }: { icon: LucideIcon }) {
  return <Icon className="size-4 shrink-0 text-muted-foreground" aria-hidden="true" />;
}

/** The button that hides the sidebar: beside New chat, or beside the window's buttons in Otti Desktop on a Mac. */
export function HideSidebarButton({ onHide }: { onHide: () => void }) {
  return (
    <button type="button" onClick={onHide} aria-label="Hide sidebar" title="Hide sidebar" className={ICON_BUTTON}>
      <PanelLeftClose className="size-4" aria-hidden="true" />
    </button>
  );
}

/** `onHide` is null where the button that hides the sidebar stands above it, in the window's title bar. */
export function SidebarNav({ onlyNeedsYou, onNeedsYou, onHide }: { /** The list shows only what needs the user. */ onlyNeedsYou: boolean; onNeedsYou: () => void; onHide: (() => void) | null }) {
  const { pathname } = useSidebarPage();
  const { count } = useNeedsYou();
  const newChat = pathname === APP_ROUTE_PATHS.newChat;
  const search = pathname === APP_ROUTE_PATHS.search;
  return (
    <nav aria-label="Main" className={cn("shrink-0 space-y-px border-b border-border px-2 pb-2", onHide && "pt-2")}>
      <div className="flex items-center gap-1">
        <Link to={APP_ROUTE_PATHS.newChat} aria-current={newChat ? "page" : undefined} className={cn(NAV_ROW, "flex-1", newChat && SELECTED_ROW)}>
          <NavIcon icon={SquarePen} />
          <span className="min-w-0 flex-1 truncate">New chat</span>
        </Link>
        {onHide ? <HideSidebarButton onHide={onHide} /> : null}
      </div>
      <Link to={APP_ROUTE_PATHS.search} aria-current={search ? "page" : undefined} aria-keyshortcuts={searchShortcut().aria} className={cn(NAV_ROW, search && SELECTED_ROW)}>
        <NavIcon icon={Search} />
        <span className="min-w-0 flex-1 truncate">Search</span>
        <kbd aria-hidden="true" className="shrink-0 font-sans text-[11px] font-normal text-muted-foreground">
          {searchShortcut().label}
        </kbd>
      </Link>
      <button type="button" onClick={onNeedsYou} aria-pressed={onlyNeedsYou} aria-label={needsYouLabel(count)} title={NEEDS_YOU_TITLE} className={cn(NAV_ROW, "text-left", onlyNeedsYou && SELECTED_ROW)}>
        <NavIcon icon={Inbox} />
        <span className="min-w-0 flex-1 truncate">Needs you</span>
        <NeedsYouCount count={count} />
      </button>
    </nav>
  );
}

/** Over Settings' pages, while they stand in the chats' place: `back` is the page Settings was opened from. */
export function SettingsNav({ back, onHide }: { back: string; onHide: (() => void) | null }) {
  return (
    <div className={cn("flex shrink-0 items-center gap-1 px-2", onHide && "pt-2")}>
      <AppLink href={back} className={cn(NAV_ROW, "flex-1")}>
        <NavIcon icon={ArrowLeft} />
        <span className="min-w-0 flex-1 truncate">Back to chats</span>
      </AppLink>
      {onHide ? <HideSidebarButton onHide={onHide} /> : null}
    </div>
  );
}

/** The account's menu: every page that isn't a chat, by its name, and logging out. */
function AccountMenu({ user, trigger, open, onOpenChange, side, align }: { user: SidebarUser; trigger: ReactNode; open: boolean; onOpenChange: (open: boolean) => void; side: "top" | "right"; align: "start" | "end" }) {
  const invitations = useTeamInvitationCount();
  const onboarding = useOnboardingEnabled(true);
  const { logOut } = useLogOut();
  const page = (id: (typeof SIDEBAR_PAGE_LINKS)[number]["id"]) => {
    const { icon: Icon, label, to } = SIDEBAR_PAGE_LINKS.find((link) => link.id === id)!;
    return (
      <MenuItem key={id} icon={<Icon />} href={to}>
        {label}
      </MenuItem>
    );
  };
  return (
    <RowMenu open={open} onOpenChange={onOpenChange} label={`Pages and account of ${accountName(user)}`} trigger={trigger} side={side} align={align} contentClassName="w-60" focusBack="keyboard">
      {page("usage")}
      <MenuItem icon={<Users />} href={APP_ROUTE_PATHS.teams}>
        <span className="flex items-center gap-2">
          <span className="flex-1">Teams</span>
          {invitations > 0 ? (
            <span className="rounded-full bg-primary px-1.5 text-[11px] font-semibold text-primary-foreground tabular-nums" aria-label={`${invitations} ${invitations === 1 ? "invitation" : "invitations"}`}>
              {invitations}
            </span>
          ) : null}
        </span>
      </MenuItem>
      <MenuSeparator />
      <MenuItem icon={<FolderGit2 />} href={APP_ROUTE_PATHS.projects}>
        All projects
      </MenuItem>
      {page("sessions")}
      {page("branches")}
      {page("archived")}
      <MenuSeparator />
      {page("schedules")}
      {page("queues")}
      {page("skills")}
      <MenuSeparator />
      {onboarding ? (
        <MenuItem icon={<ListChecks />} href={APP_ROUTE_PATHS.onboarding}>
          Set up your workspace
        </MenuItem>
      ) : null}
      <MenuItem icon={<Gift />} href={APP_ROUTE_PATHS.wrapped}>
        Your {wrappedYear()} Wrapped
      </MenuItem>
      <MenuSub icon={<CircleHelp />} label="Help" contentClassName="w-56">
        <MenuItem icon={<LifeBuoy />} href={userDocsUrl("index")} external>
          Manual
        </MenuItem>
        {COMMUNITY_PATH ? (
          <MenuItem icon={<DiscordMark />} href={COMMUNITY_PATH} external>
            Community on Discord
          </MenuItem>
        ) : null}
        {ISSUES_URL ? (
          <MenuItem icon={<Bug />} href={ISSUES_URL} external>
            Report a problem
          </MenuItem>
        ) : null}
      </MenuSub>
      <MenuSeparator />
      {user.isAdmin ? (
        // The installation's settings are another document: a full load, or the browser from inside Otti Desktop,
        // since administration takes a browser session.
        <MenuItem icon={inDesktop ? <ExternalLink /> : <ShieldCheck />} onSelect={() => (inDesktop ? void openInBrowser("/admin/settings") : window.location.assign("/admin/settings"))}>
          Admin settings
        </MenuItem>
      ) : null}
      {/* Inside Otti Desktop it signs this computer out of the app, which asks first. */}
      <MenuItem icon={<LogOut />} onSelect={() => void logOut()}>
        {inDesktop ? "Sign out" : "Log out"}
      </MenuItem>
    </RowMenu>
  );
}

/** A team's invitation waits for an answer: a dot on the account, whose menu says where. */
function InvitationDot() {
  return useTeamInvitationCount() > 0 ? <span aria-hidden="true" className="pointer-events-none absolute -right-0.5 -top-0.5 size-2 rounded-full bg-primary ring-2 ring-background" /> : null;
}

export function SidebarFoot({ user }: { user: SidebarUser | null }) {
  const [open, setOpen] = useState(false);
  const { pathname } = useSidebarPage();
  if (!user) return null;
  const name = accountName(user);
  return (
    <div className="flex h-12 shrink-0 items-center gap-1 border-t border-border px-2">
      <AccountMenu
        user={user}
        open={open}
        onOpenChange={setOpen}
        side="top"
        align="start"
        trigger={
          <button type="button" aria-label={`${name}: pages and account`} className={cn("flex h-8 min-w-0 flex-1 cursor-pointer items-center gap-2 rounded-md px-1.5 text-left text-[13px] font-medium transition-colors hover:bg-muted data-[state=open]:bg-muted", FOCUS_RING)}>
            <span className="relative shrink-0">
              <AccountAvatar name={name} avatarUrl={user.avatarUrl} className="size-6" />
              <InvitationDot />
            </span>
            <span className="min-w-0 truncate">{name}</span>
            <ChevronUp className="size-3.5 shrink-0 text-muted-foreground" aria-hidden="true" />
          </button>
        }
      />
      <Link
        to={APP_ROUTE_PATHS.settings}
        aria-current={pathname.startsWith(APP_ROUTE_PATHS.settings) ? "page" : undefined}
        className={cn("flex h-8 shrink-0 cursor-pointer items-center gap-2 rounded-md px-2 text-[13px] font-medium text-foreground transition-colors hover:bg-muted", FOCUS_RING)}
      >
        <NavIcon icon={Settings} />
        Settings
      </Link>
    </div>
  );
}

/** The hidden sidebar: what stands around the list, as icons. Needs you opens the sidebar at the chats it counts. */
export function SidebarRail({ user, onShow }: { user: SidebarUser | null; onShow: (at?: "needs-you") => void }) {
  const [open, setOpen] = useState(false);
  const { count } = useNeedsYou();
  const { pathname } = useSidebarPage();
  const button = "flex size-9 shrink-0 cursor-pointer items-center justify-center rounded-lg text-muted-foreground transition-colors hover:bg-muted hover:text-foreground";
  const link = (to: typeof APP_ROUTE_PATHS.newChat | typeof APP_ROUTE_PATHS.search | typeof APP_ROUTE_PATHS.settings, label: string, Icon: LucideIcon, title = label) => {
    const active = to === APP_ROUTE_PATHS.settings ? pathname.startsWith(to) : pathname === to;
    return (
      <Link to={to} aria-label={label} title={title} aria-current={active ? "page" : undefined} className={cn(button, FOCUS_RING, active && cn(SELECTED_ROW, "text-foreground"))}>
        <Icon className="size-5" aria-hidden="true" />
      </Link>
    );
  };
  return (
    // Fixed to the window, its room kept in the page's row, as the column is (ResizableDesktopSidebar).
    <div className="w-12 shrink-0">
      <nav aria-label="Sidebar" className="fixed inset-y-0 left-0 z-40 flex w-12 flex-col items-center gap-1.5 overflow-y-auto border-r border-border bg-background py-3">
        <button type="button" onClick={() => onShow()} aria-label="Show sidebar" title="Show sidebar" className={cn(button, FOCUS_RING)}>
          <PanelLeftOpen className="size-5" aria-hidden="true" />
        </button>
        {link(APP_ROUTE_PATHS.newChat, "New chat", SquarePen)}
        {link(APP_ROUTE_PATHS.search, "Search", Search, `Search (${searchShortcut().label})`)}
        <button type="button" onClick={() => onShow("needs-you")} aria-label={needsYouLabel(count)} title="Needs you" className={cn(button, FOCUS_RING, "relative")}>
          <Inbox className="size-5" aria-hidden="true" />
          <NeedsYouBadge count={count} className="-right-0.5 -top-0.5" />
        </button>
        <span className="flex-1" />
        {user ? (
          <AccountMenu
            user={user}
            open={open}
            onOpenChange={setOpen}
            side="right"
            align="end"
            trigger={
              <button type="button" aria-label={`${accountName(user)}: pages and account`} title="Pages and account" className={cn(button, FOCUS_RING, "relative data-[state=open]:bg-muted")}>
                <span className="relative">
                  <AccountAvatar name={accountName(user)} avatarUrl={user.avatarUrl} className="size-6" />
                  <InvitationDot />
                </span>
              </button>
            }
          />
        ) : null}
        {link(APP_ROUTE_PATHS.settings, "Settings", Settings)}
      </nav>
    </div>
  );
}
