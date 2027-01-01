import { api, client, signOutExpected } from "@/api/client";
import { useSyncAccountTheme } from "@/platform-hooks/use-theme";
import { Outlet, useLocation, useMatches, useNavigate, useParams } from "@richie-router/react";
import { Loader2 } from "lucide-react";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Logo } from "@/bin-components/logo";
import "../fonts";
import "../index.css";
import { isRoutePathActive, APP_ROUTE_PATHS } from "@/app/route-paths";
import { Chat } from "@/app/chat/chat";
import { Onboarding } from "@/app/chat/onboarding";
import { ProductNavbar } from "@/app/components/ProductNavbar";
import { ProjectCreationProvider, ProjectCreationStatus } from "@/app/project-creation";
import { Sidebar } from "@/app/sidebar/Sidebar";
import { SidebarControlsProvider, type SidebarControls } from "@/app/sidebar/sidebar-context";
import { isSidebarTab, useSidebarTab, type SidebarTab } from "@/app/components/SidebarTabs";
import { useSidebarShown, useSidebarWidth } from "@/app/components/use-sidebar-width";
import { useSidebarLayout } from "@/app/components/use-sidebar-layout";
import { entryMark, goBack, showSidebar } from "@/app/navigation/app-history";
import { useAppSidebarCovers, useSidebarScreen } from "@/app/navigation/use-app-history";
import { usePageLinks } from "@/app/navigation/use-page-links";
import { letEdgeGestureThrough } from "@/app/navigation/edge-gesture";
import { fitDialogsToKeyboard } from "@/app/navigation/dialog-keyboard";
import { SidebarPinsProvider } from "@/app/components/sidebar-pins";
import { OwnSharesProvider } from "@/app/teams/share-indicators";
import { TeamProjectDialogHost } from "@/app/teams/team-project-dialog";
import { FolderDialogHost } from "@/app/folders/folder-dialogs";
import { ChatSeenProvider, usePageVisible } from "@/app/components/chat-seen";
import { ProjectSettingsPage as ProjectSettingsView } from "@/app/components/ProjectSettingsPage";
import { ProjectAccount } from "@/app/project/ProjectAccount";
import { useProjectTeam } from "@/app/project/project-team";
import { Toaster } from "@/components/ui/toast";
import { cn } from "@/lib/utils";
import { authClient } from "@/platform-lib/auth-client";
import { leaveForSignIn, showsSignedOut } from "@/app/sign-in-return";
import { SignInPage } from "@/app/signup/SignInPage";
import { ACCOUNT_DELETED_PATH, isAccountDeletedReturn } from "../../shared/account-deletion";
import { isPublicSessionPagePath } from "../../shared/public-sessions";
import { WorkspaceRemediationBanner, WorkspaceRemediationProvider } from "@/app/workspace-remediation";
import { MaintenanceBanner } from "@/app/maintenance-banner";
import { OwnerNotices } from "@/app/approvals/OwnerNotices";
import { ApprovalDialog } from "@/app/approvals/ApprovalDialog";
import { ConfirmDialog } from "@/app/confirmation/ConfirmDialog";
import { BillingBanners } from "@/app/billing/BillingBanners";
import { navigateToChatSession, searchRecord } from "@/app/chat/session-navigation";
import { resumeNewChatQueue } from "@/app/chat/new-chat-queue";
import { chatSessionQueryOptions } from "@/app/chat/chat-session-registry";
import { ChatPanelRoom, ChatSidePanelProvider, isBranchPanelView, useChatSidePanel } from "@/app/chat/chat-side-panel";
import { ChatFilePanelAside, ChatSidePanelAside } from "@/app/chat/chat-side-panel-aside";
import { ChatSidebar } from "@/app/chat/chat-sidebar/chat-sidebar";
import { ChatSidebarModal } from "@/app/chat/chat-sidebar/chat-sidebar-modal";
import { BranchViewPanel } from "@/app/chat/branch-view-panel";
import { ChatSearchProvider } from "@/app/chat/chat-search-state";
import { BRANCH_VIEW_NAMES } from "@/app/branch/branch-views";
import { NewProjectPage } from "@/app/new-project/NewProjectPage";
import { PageTools, WebMCPAccountContext } from "@/app/webmcp/page-tools";
import { useOnboardingLanding } from "@/app/onboarding/onboarding-state";
import { isBrowserTakeoverPath } from "../../shared/browser-tab-link";
import { COMPUTER_SCREEN_PATH } from "../../shared/computer-screen-link";
import { isWorkerFilePagePath } from "@/lib/worker-file";
import { isWrappedPagePath } from "../../shared/wrapped";
import { ArchiveDialogsProvider } from "@/app/archive/archive-dialogs";
import { SessionMentionPreviewProvider } from "@/app/components/session-mention-preview";
import { PRODUCT_NAME } from "@/app/product-name";
import { OwnChatTitle } from "@/app/chat/chat-tab-title";
import { inDesktop } from "@/app/desktop/bridge";
import { TeamInBrowser } from "@/app/desktop/browser-only-pages";
import { DesktopIntegration } from "@/app/desktop/integration";
import { chatAccessRefusal } from "@/app/desktop/session";
import { DesktopSignIn } from "@/app/desktop/sign-in";
import { appHasSidebar, inPhoneApp, isAppSidebar } from "@/app/phone/bridge";
import { PhoneIntegration } from "@/app/phone/integration";
import { tellSidebar } from "@/app/phone/sidebar-view";
import { AiPermission } from "@/app/phone/ai-permission";
import { RecentSignInDialog } from "@/app/recent-sign-in";
import { PhoneSignIn } from "@/app/phone/sign-in";
import { AccountDeletedPage } from "@/app/signup/AccountDeletedPage";
import { useSearchShortcut } from "@/app/search/search-shortcut";
import { useUserEvents } from "@/platform-hooks/use-user-events";

/** Whether the server's edition has legal pages, which the server's build compiles in. A
 * build without the constant shows no footer rather than links to pages that may answer 404. Read where it's used
 * (RootLayout's footer): there the build folds it, and leaves the footer out of an edition without legal pages. */
declare const __R5D_LEGAL_PAGES__: boolean | undefined;

/** Where the product is built, the place the server's edition names, which the server's build compiles in the same
 * way: the footer names it after the copyright ("Built in Stockholm"). An edition that names no place, and a build
 * without the constant, say the copyright alone. */
declare const __R5D_BUILT_IN__: string | null | undefined;

/**
 * The route on screen, its params and its path, both from the router's matches. A navigation names its location at
 * once (`useLocation`) and its matches only once it has resolved them, so for a render the location is the next
 * route's while the params are still the previous one's (another chat's path with this chat's ID): read together,
 * they made the layout take the chat for some other page and mount the chat again in that page's frame.
 */
function useActiveRoute<T extends Record<string, string | undefined>>() {
  const location = useLocation();
  const match = useMatches().at(-1);
  return { params: (match?.params ?? {}) as T, pathname: match?.pathname ?? location.pathname };
}

/** The user's change feed on a page that hasn't the sidebar, which follows it otherwise. */
function FollowUserEvents() {
  useUserEvents();
  return null;
}

// ============================================================================
// Route Components
// ============================================================================

export function RootLayout() {
  const session = authClient.useSession();
  const currentUserQuery = api.getCurrentUser.useQuery({
    queryKey: ["getCurrentUser"],
    queryData: {},
    enabled: Boolean(session.data),
  });
  const navigate = useNavigate();
  const sidebarWidth = useSidebarWidth();
  // One sidebar for the current layout. On a phone it is a screen of its own, one step back from the first page
  // (navigation/app-history.ts): what is opened from it is a page over it. On wide windows it is a column.
  const phone = useSidebarLayout() === "phone";
  const sidebarScreen = useSidebarScreen() && phone;
  // In the iPhone app the phone's sidebar is a view of its own over this one (phone/sidebar-view.ts).
  const sidebarElsewhere = appHasSidebar && phone;
  const appSidebarCovers = useAppSidebarCovers();
  const [sidebarTab, chooseSidebarTab] = useSidebarTab();
  const setSidebarTab = useCallback(
    (tab: SidebarTab) => {
      chooseSidebarTab(tab);
      if (appHasSidebar) tellSidebar({ tab });
    },
    [chooseSidebarTab],
  );
  const [sidebarShown, toggleSidebar] = useSidebarShown();
  const sidebarExpanded = phone ? sidebarScreen : sidebarShown;
  const sidebarControls = useMemo<SidebarControls>(() => {
    const openPhoneTab: SidebarControls["openPhoneTab"] = (tab, options) => {
      setSidebarTab(tab);
      showSidebar({ gone: options?.leave });
    };
    return {
      openPhoneTab,
      openTeams: (options) => (phone ? openPhoneTab("teams", options) : void navigate({ to: APP_ROUTE_PATHS.teams, replace: options?.leave })),
    };
  }, [navigate, phone, setSidebarTab]);
  const pageVisible = usePageVisible();

  const currentUser = currentUserQuery.data?.status === 200 ? currentUserQuery.data.payload : null;
  const isLoggedIn = Boolean(session.data && currentUser);
  useSyncAccountTheme({ enabled: isLoggedIn, signedOut: !session.isPending && !session.isError && session.data === null });

  // Get params if we're on a project route (will be undefined on home/settings)
  const { params, pathname } = useActiveRoute<{ projectId?: string; sessionId?: string; branchName?: string; team?: string; requestId?: string }>();
  const projectId = params.projectId;
  const sessionId = params.sessionId;
  const projectTeam = useProjectTeam(isLoggedIn ? projectId : null);
  // The desktop app's window shows nothing of a team's own project: it opens in the browser.
  const inBrowserOnly = inDesktop ? projectTeam : null;

  const isWorkspaceChatRoute = isRoutePathActive(pathname, APP_ROUTE_PATHS.workspaceChat, {
    sessionId,
  });

  // Signed out in a browser, a page that needs an account leads to the sign-in, which comes back to it. Not while the
  // page signs out on purpose: it goes where it decides.
  const signInFirst = !inDesktop && !inPhoneApp && session.data === null && !showsSignedOut(pathname) && !signOutExpected();
  useEffect(() => {
    if (signInFirst) leaveForSignIn();
  }, [signInFirst]);

  // Track if we have an active conversation for layout purposes
  const hasActiveConversation = Boolean((projectId && (sessionId || params.branchName)) || isWorkspaceChatRoute);

  // Detect branch routes so chat can keep body scrolling while code/shell stay fixed.
  const isBranchRoute = isRoutePathActive(
    pathname,
    APP_ROUTE_PATHS.branchRoot,
    { projectId, branchName: params.branchName },
    { fuzzy: true },
  );
  const isBranchChatRoute = isRoutePathActive(pathname, APP_ROUTE_PATHS.branchChat, {
    projectId,
    branchName: params.branchName,
    sessionId: params.sessionId,
  });
  const isChatRoute = isBranchChatRoute || isWorkspaceChatRoute;
  // Teams: team pages scroll in place; a shared session reads like a chat.
  const isTeamRoute = pathname === APP_ROUTE_PATHS.teams || pathname.startsWith("/t/");
  const isSharedChatRoute = /^\/t\/[^/]+\/s\/[^/]+\/?$/.test(pathname);
  // A conversation published to the web: anyone's, signed in or not, read like a chat.
  const isPublicChatRoute = isPublicSessionPagePath(pathname);
  const isChatLayout = isChatRoute || isSharedChatRoute || isPublicChatRoute;
  // A project's pages, Branches and Settings, scroll in place under the project's
  // header, as Archived does: in the page's own scroller, never the window, so that the Branches page's #put-away (its
  // Archived part) moves nothing else.
  const isProjectRoute = isRoutePathActive(pathname, APP_ROUTE_PATHS.project, { projectId }, { fuzzy: true });

  const isSettingsRoute = pathname === APP_ROUTE_PATHS.settings || pathname.startsWith(`${APP_ROUTE_PATHS.settings}/`);

  // A settings page opened first on a phone (a link, an email) has the sidebar's Settings behind it; from any other page
  // the way back leads where the person was. Beside a wide window's settings pages the sidebar shows their list by itself.
  const wasSettingsRouteRef = useRef<boolean | null>(null);
  useEffect(() => {
    if (!isLoggedIn) {
      wasSettingsRouteRef.current = null;
      return;
    }
    const previous = wasSettingsRouteRef.current;
    wasSettingsRouteRef.current = isSettingsRoute;
    const { step, fromSidebar } = entryMark();
    if (phone && isSettingsRoute && previous !== true && step === 0 && !fromSidebar && !isAppSidebar) {
      setSidebarTab("settings");
    }
  }, [isLoggedIn, isSettingsRoute, phone, setSidebarTab]);

  // New Chat's queued first messages continue wherever the app is open:
  // after a reload, and ones a closed tab left behind.
  useEffect(() => {
    if (!isLoggedIn || isAppSidebar) return;
    resumeNewChatQueue();
    const timer = window.setInterval(resumeNewChatQueue, 15_000);
    return () => window.clearInterval(timer);
  }, [isLoggedIn]);

  const handleOpenUsage = () => void navigate({ to: APP_ROUTE_PATHS.usage });

  // Global shortcut: ⌘U / Ctrl+U opens /usage when focus is outside inputs and terminals.
  useEffect(() => {
    if (!isLoggedIn) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (!(event.metaKey || event.ctrlKey) || event.altKey || event.shiftKey) return;
      if (event.key.toLowerCase() !== "u") return;
      const target = event.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === "INPUT" ||
          target.tagName === "TEXTAREA" ||
          target.tagName === "SELECT" ||
          target.isContentEditable ||
          target.closest('[contenteditable="true"], .xterm, [data-terminal]'))
      ) {
        return;
      }
      event.preventDefault();
      navigate({ to: APP_ROUTE_PATHS.usage });
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [isLoggedIn, navigate]);

  // Global shortcut: ⌘K / Ctrl+K opens Search.
  useSearchShortcut(isLoggedIn);
  usePageLinks();
  useEffect(letEdgeGestureThrough, []);
  useEffect(fitDialogsToKeyboard, []);

  // The app's sidebar shows nothing until it has its lists, and nothing of a person who is signed out.
  if (isAppSidebar && !isLoggedIn) return <PhoneIntegration />;

  if (session.isPending || (session.data && currentUserQuery.isLoading) || signInFirst) {
    return (
      <div className="flex min-h-[100dvh] items-center justify-center bg-background text-foreground">
        <Loader2 className="h-8 w-8 animate-spin text-muted-foreground" />
      </div>
    );
  }

  // Inside the desktop app, signed out: the app's own sign-in (authorized in the browser), on every page;
  // never the web sign-in or the landing page. So with a sign-in that can't show the chats: the app's session leaves
  // out one whose access says so (src/app/desktop/session.ts), and the server refuses the others.
  const desktopRefusal = inDesktop && session.data ? chatAccessRefusal(currentUserQuery.error) : null;
  if (inDesktop && (!session.data || desktopRefusal))
    return (
      <>
        <DesktopIntegration />
        <DesktopSignIn refusal={desktopRefusal} />
        <Toaster />
      </>
    );

  // Inside the iPhone app, signed out: the app's own sign-in (approved in the system's sign-in sheet), on every page;
  // never the web sign-in, which sign-in providers refuse inside an app's web view, or the landing page. Only the page
  // that an account's deletion leads to says what happened first; its button goes back to the sign-in.
  if (inPhoneApp && !session.data)
    return (
      <>
        <PhoneIntegration />
        {pathname === ACCOUNT_DELETED_PATH ? (
          <main className="min-h-[100dvh] bg-background px-4 py-6 text-foreground">
            <AccountDeletedPage />
          </main>
        ) : (
          <PhoneSignIn />
        )}
        <Toaster />
      </>
    );

  // What asks the person before something risky: "Confirm it's you" in a browser, on the page or by signing in again, and
  // inside the desktop app the approval of the account's owner.
  const questions = !isLoggedIn ? null : inDesktop ? (
    <ApprovalDialog />
  ) : (
    <>
      <ConfirmDialog />
      <RecentSignInDialog />
    </>
  );

  // The page that authorizes the desktop app is one question on its own.
  if (!isAppSidebar && isRoutePathActive(pathname, APP_ROUTE_PATHS.desktopAuthorization, params))
    return (
      <>
        <Outlet />
        {questions}
        <Toaster />
      </>
    );

  // A remote takeover fills its window, a phone's included: no navigation,
  // sidebar or app-wide keyboard shortcuts around the picture of a tab or of a
  // computer's screen. So does a
  // chat's file in a tab of its own, and Wrapped's story, the owner's and
  // a shared one.
  if (!isAppSidebar && (isBrowserTakeoverPath(pathname) || pathname.startsWith(COMPUTER_SCREEN_PATH) || isWorkerFilePagePath(pathname) || isWrappedPagePath(pathname)))
    return (
      <>
        {inDesktop ? <DesktopIntegration /> : null}
        {inPhoneApp ? <PhoneIntegration signedIn={isLoggedIn} /> : null}
        <Outlet />
        <Toaster />
      </>
    );

  // The sidebar of a signed-in user stays mounted, hidden too.
  const sidebar =
    isLoggedIn && !sidebarElsewhere ? (
      <Sidebar
        isExpanded={sidebarExpanded}
        layout={phone ? "phone" : "desktop"}
        tab={sidebarTab}
        onTabChange={setSidebarTab}
        width={sidebarWidth.width}
        maxWidth={sidebarWidth.maxWidth}
        onWidthChange={sidebarWidth.setWidth}
        onToggleExpanded={toggleSidebar}
        onOpenUsage={handleOpenUsage}
      />
    ) : null;

  return (
    <WebMCPAccountContext.Provider value={isLoggedIn ? currentUser!.id : null}>
    {isLoggedIn && !isAppSidebar && <PageTools key={currentUser!.id} />}
    <WorkspaceRemediationProvider enabled={isLoggedIn}>
      <ProjectCreationProvider key={currentUser?.id ?? "signed-out"}>
      <ChatSearchProvider scopeKey={pathname}>
      {/* A chat's side panel, kept in its address (`?view=`), and the room the page beside the sidebar has for it; on a
          large desktop an owner's chat and a teammate's shared session have its sidebar instead. */}
      {/* A published chat's page is a teammate's shared session's, read through its public routes. */}
      <ChatSidePanelProvider enabled={isChatLayout && !isAppSidebar} sidebar={isAppSidebar ? null : isBranchChatRoute ? (projectTeam ? "team" : "branch") : isWorkspaceChatRoute ? "workspace" : isSharedChatRoute ? "shared" : isPublicChatRoute ? "published" : null}>
      <SidebarPinsProvider enabled={isLoggedIn}>
      {/* Who reads what of the user's: the sidebar's rows and chips and the branch pages read one query. */}
      <OwnSharesProvider enabled={isLoggedIn}>
      {/* The archive dialogs, opened from the sidebar, the branch pages and the Archived view. */}
      <ArchiveDialogsProvider>
      {/* The user's open chat is seen while it is on screen, not while the phone's sidebar covers it. Where that is a view of its
          own, the page says so, not the sidebar. */}
      <ChatSeenProvider
        enabled={isLoggedIn}
        openChatId={isChatRoute ? sessionId : undefined}
        chatOnScreen={pageVisible && !sidebarScreen && !appSidebarCovers && !isAppSidebar}
      >
      {/* A click on a session chip in a prompt editor previews that session over the page. */}
      <SessionMentionPreviewProvider activeSessionId={isChatRoute ? sessionId : undefined}>
      <SidebarControlsProvider value={sidebarControls}>
        {isAppSidebar ? (
          sidebar
        ) : (
          <div
            className={cn("bg-background text-foreground flex items-stretch", isChatLayout ? "min-h-[100dvh]" : "h-[100dvh]")}
            style={
              {
                "--app-sidebar-width": isLoggedIn && !phone ? (sidebarExpanded ? `${sidebarWidth.width}px` : "3rem") : "0rem",
              } as React.CSSProperties
            }
          >
            {/* Top Navigation - lifted to root level for proper fixed positioning. Out of reach, as the page is, while the
                phone's sidebar covers it. */}
            <div inert={sidebarScreen} className="contents">
              <ProjectAccount projectId={projectId} chatId={isWorkspaceChatRoute ? sessionId : undefined} enabled={isLoggedIn}>
                <ProductNavbar
                  isLoggedIn={isLoggedIn}
                  isLoading={session.isPending}
                  projectId={inBrowserOnly ? undefined : projectId}
                  branchName={params.branchName}
                  sessionId={isChatRoute && !inBrowserOnly ? sessionId : undefined}
                  sharedSession={isSharedChatRoute && params.team && sessionId ? { team: params.team, sessionId } : undefined}
                  publicSessionId={isPublicChatRoute && sessionId ? sessionId : undefined}
                  showAppContextHeader={(Boolean(projectId) && !inBrowserOnly) || isWorkspaceChatRoute}
                  onBack={goBack}
                  // The waitlist offers signing in itself where it leads somewhere: not while the person waits. The sign-in
                  // page (/signin, and / signed out) is where the button leads, so it has none either. Choosing a handle
                  // comes right after a sign-in, and offers the way to an account the person already has itself.
                  showSignIn={pathname !== APP_ROUTE_PATHS.waitlist && pathname !== APP_ROUTE_PATHS.welcome && pathname !== APP_ROUTE_PATHS.signIn && pathname !== APP_ROUTE_PATHS.home}
                />
              </ProjectAccount>
            </div>

            {sidebar}

            {/* Main content area: the page beside the sidebar, whose width says whether a chat's side panel has room. */}
            <ChatPanelRoom inert={sidebarScreen} className={cn("flex min-w-0 flex-1 flex-col", isChatLayout ? "min-h-[100dvh]" : "min-h-0")}>
              {/* Room for the header, which is fixed over the page: over every page on phones and in the desktop app, over a
                  chat's, a branch's and a project's on wide screens. It comes before the banners, which the header would cover
                  otherwise. */}
              <div className={cn("h-12 shrink-0", !(inDesktop || isChatLayout || isBranchRoute || isProjectRoute) && "md:hidden")} aria-hidden="true" />
              {/* A chat's page scrolls: there the maintenance notice sticks under the header. */}
              <MaintenanceBanner enabled={isLoggedIn} page={pathname} sticky={isChatLayout} mobileHeaderOffsetReserved />
              {/* Not over the remediation task's own chat, whose one action would open the page on screen. */}
              <WorkspaceRemediationBanner openChatId={isChatRoute ? sessionId : undefined} mobileHeaderOffsetReserved />
              {/* What only the account's owner settles: a request of an agent, an API key or a program, and lost passkeys. On a
                  chat it sticks under the header, as the maintenance notice does. */}
              <OwnerNotices enabled={isLoggedIn} sticky={isChatLayout} />
              {/* Billing: a failed payment, a plan ending, a seat held; only where billing is on. */}
              <BillingBanners enabled={isLoggedIn} mobileHeaderOffsetReserved />
              {isLoggedIn && (pathname === APP_ROUTE_PATHS.newProject || pathname === APP_ROUTE_PATHS.onboarding) ? (
                <main className="relative min-h-0 flex-1 overflow-y-auto overscroll-contain">
                  <Outlet />
                </main>
              ) : isBranchRoute || isWorkspaceChatRoute || isTeamRoute || isPublicChatRoute || isProjectRoute || pathname === APP_ROUTE_PATHS.newChat || pathname === APP_ROUTE_PATHS.schedules || pathname === APP_ROUTE_PATHS.queues || pathname === APP_ROUTE_PATHS.archived || pathname === APP_ROUTE_PATHS.sessions || pathname === APP_ROUTE_PATHS.projects || pathname === APP_ROUTE_PATHS.search || pathname === APP_ROUTE_PATHS.branches || pathname === APP_ROUTE_PATHS.usage ? (
                /* A chat scrolls the window, for phones. The other pages fill the window and scroll inside it, so the document
                   must never be taller than the window: iOS scrolls the window to show a field above its keyboard, and once the
                   keyboard closes it leaves a taller document where it is, the page cut off at the top. What is positioned in a
                   page outside of a positioned scroller, such as the words only screen readers get, would make the document
                   taller. So this frame is `relative`, and clips it. */
                <div className={isChatLayout ? "flex h-full flex-1 flex-col" : "relative flex min-h-0 flex-1 flex-col overflow-clip"}>
                  <ProjectAccount projectId={projectId} chatId={isWorkspaceChatRoute ? sessionId : undefined} enabled={isLoggedIn}>
                    {inBrowserOnly ? <TeamInBrowser name={inBrowserOnly.name} /> : <Outlet />}
                  </ProjectAccount>
                </div>
              ) : (
                <>
                  {/* Hero Fold - first viewport */}
                  <div
                    className={`bg-background text-foreground relative z-1 flex flex-col ${
                      isLoggedIn ? "h-full min-h-0 flex-1" : "min-h-[calc(100dvh-3rem)] shrink-0 md:min-h-[100dvh]"
                    }`}
                  >
                    <div className={`flex-1 relative flex flex-col ${isLoggedIn || hasActiveConversation ? "" : "pb-16"}`}>
                      <div
                        className={`container mx-auto px-4 sm:px-8 py-6 sm:py-8 relative z-1 flex flex-col ${hasActiveConversation ? "flex-1 max-w-full p-0!" : "max-w-6xl"}`}
                      >
                        {/* Route content */}
                        <Outlet />
                      </div>
                    </div>
                  </div>

                  {/* Below the fold - hidden when logged in or has active conversation, and in an edition without
                      legal pages, whose /terms, /privacy and /cookies answer 404 */}
                  {(typeof __R5D_LEGAL_PAGES__ === "boolean" ? __R5D_LEGAL_PAGES__ : false) && !isLoggedIn && !hasActiveConversation && (
                    <div className="relative z-10 bg-background pt-24">
                      <div className="container mx-auto max-w-6xl px-4 sm:px-8">
                        {/* Footer */}
                        <footer className="border-t border-border pt-12 pb-8">
                          <div className="flex flex-col md:flex-row items-center justify-between gap-4">
                            <div className="flex items-center gap-3">
                              <Logo className="h-6 w-auto" />
                              <p className="text-sm text-muted-foreground">
                                &copy; 2026 {PRODUCT_NAME}
                                {typeof __R5D_BUILT_IN__ === "string" ? ` · Built in ${__R5D_BUILT_IN__}` : null}
                              </p>
                            </div>
                            <div className="flex items-center gap-6">
                              <div className="flex gap-4 text-sm text-muted-foreground">
                                <a href="/terms" className="hover:text-foreground transition-colors">
                                  Terms
                                </a>
                                <a href="/privacy" className="hover:text-foreground transition-colors">
                                  Privacy
                                </a>
                                <a href="/cookies" className="hover:text-foreground transition-colors">
                                  Cookies
                                </a>
                              </div>
                            </div>
                          </div>
                        </footer>
                      </div>
                    </div>
                  )}
                </>
              )}
            </ChatPanelRoom>
          </div>
        )}
        {isLoggedIn && pathname !== APP_ROUTE_PATHS.newProject && pathname !== APP_ROUTE_PATHS.onboarding && <ProjectCreationStatus />}
        {/* A team project's New chat (its `+`), which outlasts its row: the row leaves the list once the project is added. */}
        {isLoggedIn && <TeamProjectDialogHost />}
        {/* The dialogs of the sidebar's folders, which any menu opens. */}
        {isLoggedIn && <FolderDialogHost />}
        {inDesktop ? <DesktopIntegration /> : null}
        {isLoggedIn && sidebarElsewhere ? <FollowUserEvents /> : null}
        {inPhoneApp ? <PhoneIntegration signedIn={isLoggedIn} sidebar={isLoggedIn} onSidebarTab={(tab) => isSidebarTab(tab) && setSidebarTab(tab)} /> : null}
        {inPhoneApp && isLoggedIn && !isAppSidebar ? <AiPermission key={currentUser!.id} userId={currentUser!.id} /> : null}
        {questions}
        <Toaster />
      </SidebarControlsProvider>
      </SessionMentionPreviewProvider>
      </ChatSeenProvider>
      </ArchiveDialogsProvider>
      </OwnSharesProvider>
      </SidebarPinsProvider>
      </ChatSidePanelProvider>
      </ChatSearchProvider>
      </ProjectCreationProvider>
    </WorkspaceRemediationProvider>
    </WebMCPAccountContext.Provider>
  );
}

export function ProjectCreationPage() {
  const session = authClient.useSession();
  return session.data ? <NewProjectPage /> : <HomePage />;
}

export function HomePage() {
  const navigate = useNavigate();
  const session = authClient.useSession();
  // On a phone home is the sidebar's place too: while it shows, nothing else opens there.
  const sidebarScreen = useSidebarScreen();
  const atSidebar = useSidebarLayout() === "phone" && sidebarScreen;
  // Sign-in returns here. The setup checklist opens while a step that chats
  // need isn't done and it hasn't been closed; otherwise New chat.
  const landing = useOnboardingLanding(!session.isPending && !!session.data);

  useEffect(() => {
    if (session.isPending || !session.data || landing === "pending" || atSidebar) return;
    // The browser went on to another page already (Forward from the sidebar), which the router is about to show.
    if (window.location.pathname !== APP_ROUTE_PATHS.home) return;
    navigate({ to: landing === "onboarding" ? APP_ROUTE_PATHS.onboarding : APP_ROUTE_PATHS.newChat, replace: true });
  }, [session.isPending, session.data, landing, navigate, atSidebar]);
  // A browser whose account deleted itself, back from its provider's sign-out. With a landing page the
  // server sends it on instead.
  const deletedReturn = !session.isPending && !session.data && isAccountDeletedReturn(window.location.href);
  useEffect(() => {
    if (deletedReturn) navigate({ to: APP_ROUTE_PATHS.accountDeleted, replace: true });
  }, [deletedReturn, navigate]);

  if (session.data && atSidebar) return null;
  if (session.isPending || session.data || deletedReturn) {
    return (
      <section className="flex-1 flex flex-col items-center justify-center">
        <div className="flex items-center justify-center py-12 mx-auto">
          <Loader2 className="h-8 w-8 animate-spin text-muted-foreground" />
        </div>
      </section>
    );
  }

  // Signed out, `/` is the sign-in page. With a landing page the server
  // sends that for `/` to visitors without a session instead: links to `/`
  // are full page loads.
  return <SignInPage />;
}

export function ProjectSettingsPage() {
  const params = useParams() as { projectId: string; section?: string };
  return <ProjectSettingsView projectId={params.projectId} section={params.section} />;
}

// Chat-only project layout (simplified - no view switching)
export function ProjectSessionPage() {
  const params = useParams() as { projectId: string; branchName: string; sessionId: string };
  const { projectId, branchName, sessionId } = params;
  const navigate = useNavigate();
  const { searchStr } = useLocation();
  const { activePanel, sidebar, modal } = useChatSidePanel();
  const getCurrentUserQuery = api.getCurrentUser.useQuery({ queryKey: ["getCurrentUser"], queryData: {} });
  const isLoggedIn = getCurrentUserQuery.data?.status === 200;

  const sessionQuery = api.getChatSession.useSuspenseQuery(chatSessionQueryOptions(sessionId));
  const session = sessionQuery.data.status === 200 ? sessionQuery.data.payload : undefined;
  const routeMatchesSession =
    session?.target.type === "project" && session.target.projectId === projectId && session.target.branchName === branchName;
  // The tab names the chat as its header does, and says when it needs you or its agent works.
  const tabTitle = <OwnChatTitle sessionId={sessionId} />;

  useEffect(() => {
    if (session && !routeMatchesSession) {
      navigateToChatSession(navigate, session.target, sessionId, { replace: true, search: searchRecord(searchStr) });
    }
  }, [navigate, routeMatchesSession, searchStr, session, sessionId]);

  const [optimisticUserMessage, setOptimisticUserMessage] = useState<{ prompt: string; optimisticResponseId: string } | undefined>(
    undefined,
  );

  if (!isLoggedIn || !session) {
    return (
      <div className="w-full h-[100dvh] flex flex-col pt-16">
        <Onboarding
          prompt=""
          onSuccess={() => {
            getCurrentUserQuery.refetch();
          }}
        />
      </div>
    );
  }

  if (!routeMatchesSession) {
    return (
      <section className="flex min-h-[100dvh] flex-1 items-center justify-center px-6">
        {tabTitle}
        <div className="flex items-center gap-2 text-sm text-muted-foreground">
          <Loader2 className="h-4 w-4 animate-spin" />
          Opening chat…
        </div>
      </section>
    );
  }

  return (
    <section className="relative flex h-full flex-1 items-stretch">
      {tabTitle}
      <div className="flex min-h-full min-w-0 flex-1 flex-col">
        <div className="flex min-h-full w-full flex-1 flex-col">
          <Chat key={sessionId} sessionId={sessionId} session={session} optimisticUserMessage={optimisticUserMessage} />
        </div>
      </div>
      {sidebar ? (
        // On a large desktop, the chat's sidebar: the branch's views are its tabs, unchanged.
        <ChatSidebar
          branchView={(view) => (
            <BranchViewPanel key={view} view={view} projectId={projectId} branchName={branchName} sessionId={sessionId} workerLabel={session.workerLabel ?? null} placement="sidebar" />
          )}
        />
      ) : modal ? (
        // On a phone, the same tabs in a modal over the chat.
        <ChatSidebarModal
          branchView={(view) => (
            <BranchViewPanel key={view} view={view} projectId={projectId} branchName={branchName} sessionId={sessionId} workerLabel={session.workerLabel ?? null} placement="modal" />
          )}
        />
      ) : activePanel === "file" ? (
        // The chat's file viewer renders the previewed file here.
        <ChatFilePanelAside />
      ) : activePanel ? (
        // A view of the branch from the header: its head with Expand and Close, then the view.
        <ChatSidePanelAside panel={activePanel} label={`${BRANCH_VIEW_NAMES[activePanel]} panel`}>
          <BranchViewPanel view={activePanel} projectId={projectId} branchName={branchName} sessionId={sessionId} workerLabel={session.workerLabel ?? null} />
        </ChatSidePanelAside>
      ) : null}
    </section>
  );
}

export function WorkspaceSessionPage() {
  const { sessionId } = useParams() as { sessionId: string };
  const navigate = useNavigate();
  const { searchStr } = useLocation();
  const { activePanel, sidebar, modal, request, closePanel } = useChatSidePanel();
  const getCurrentUserQuery = api.getCurrentUser.useQuery({ queryKey: ["getCurrentUser"], queryData: {} });
  const sessionQuery = api.getChatSession.useSuspenseQuery(chatSessionQueryOptions(sessionId));
  const session = sessionQuery.data.status === 200 ? sessionQuery.data.payload : undefined;
  const routeMatchesSession = session?.target.type === "workspace";
  // The tab names the chat as its header does, and says when it needs you or its agent works.
  const tabTitle = <OwnChatTitle sessionId={sessionId} />;

  useEffect(() => {
    if (session && !routeMatchesSession) {
      navigateToChatSession(navigate, session.target, sessionId, { replace: true, search: searchRecord(searchStr) });
    }
  }, [navigate, routeMatchesSession, searchStr, session, sessionId]);
  // An account chat has no branch, so none of the branch's views: an address that names one opens nothing.
  useEffect(() => {
    if (routeMatchesSession && request && isBranchPanelView(request.view)) closePanel();
  }, [closePanel, request, routeMatchesSession]);

  if (getCurrentUserQuery.data?.status !== 200 || !session) {
    return (
      <div className="w-full h-[100dvh] flex flex-col pt-16">
        <Onboarding prompt="" onSuccess={() => void getCurrentUserQuery.refetch()} />
      </div>
    );
  }

  if (!routeMatchesSession) {
    return (
      <section className="flex min-h-[100dvh] flex-1 items-center justify-center px-6">
        {tabTitle}
        <div className="flex items-center gap-2 text-sm text-muted-foreground">
          <Loader2 className="h-4 w-4 animate-spin" />
          Opening chat…
        </div>
      </section>
    );
  }

  return (
    <section className="relative flex h-full flex-1 items-stretch">
      {tabTitle}
      <div className="flex min-h-full min-w-0 flex-1 flex-col">
        <div className="flex min-h-full w-full flex-1 flex-col">
          <Chat key={sessionId} sessionId={sessionId} session={session} />
        </div>
      </div>
      {/* An account chat has no branch, so none of the branch's views: only its previewed files; on a large
          desktop its sidebar, and on a phone its modal, without the branch's tabs. */}
      {sidebar ? <ChatSidebar /> : modal ? <ChatSidebarModal /> : activePanel === "file" ? <ChatFilePanelAside /> : null}
    </section>
  );
}
