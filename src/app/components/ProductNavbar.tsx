import { useState, useEffect } from "react";
import { Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { SidebarToggleButton } from "@/app/components/MobileChatHeader";
import { SessionChatHeader } from "@/app/components/SessionChatHeader";
import { onlySignInChoice, signInLabel, SignInMark, useSignIn, useSignInProviders } from "@/app/sign-in";
import { useChatAttention } from "@/app/components/chat-attention";
import logoPath from "../../../styles/logos/logo.svg";
import { SharedSessionHeader } from "@/app/teams/shared-session-header";
import { PUBLIC_READ_TEAM, publicSessionPath } from "../../../shared/public-sessions";
import { BranchPageHeader } from "@/app/branch/BranchPageHeader";
import { ProjectPageHeader } from "@/app/project/ProjectHeader";
import { PRODUCT_NAME } from "@/app/product-name";
import { ProductWordmark } from "@/app/components/ProductWordmark";
import { inDesktop } from "@/app/desktop/bridge";

/** The product's name, which the server's edition sets: Octomerge, whose wordmark is "octo" with an accented "merge". */
const HOME_LABEL = `${PRODUCT_NAME} home`;

function Wordmark() {
  return <ProductWordmark className="text-xs" />;
}

interface ProductNavbarProps {
  isLoggedIn: boolean;
  isLoading?: boolean;
  projectId?: string;
  branchName?: string;
  sessionId?: string;
  showAppContextHeader?: boolean;
  sharedSession?: { team: string; sessionId: string };
  /** A conversation published to the web, whose header shows signed in or not. */
  publicSessionId?: string;
  onToggleSidebar?: () => void;
  /** Whether it offers signing in while signed out: not on /waitlist,
   * whose page offers it itself wherever signing in leads somewhere. */
  showSignIn?: boolean;
}

export function ProductNavbar({
  isLoggedIn,
  isLoading,
  projectId,
  branchName,
  sessionId,
  showAppContextHeader = Boolean(projectId),
  sharedSession,
  publicSessionId,
  onToggleSidebar,
  showSignIn = true,
}: ProductNavbarProps) {
  const attention = useChatAttention();
  const [isScrolled, setIsScrolled] = useState(false);
  const showChatHeader = showAppContextHeader && Boolean(sessionId);
  // Every page of a branch has the branch header: a chat's, or the branch's own on
  // Code, Git, Shell, Settings and the branch page.
  const showBranchHeader = showAppContextHeader && !sessionId && Boolean(projectId && branchName);
  // A project's own pages, Sessions, Branches and Settings, have the project's header.
  const showProjectHeader = showAppContextHeader && !sessionId && !branchName && Boolean(projectId);
  // Signing in from a published chat's page comes back to it.
  const { signIn, pending: signInPending } = useSignIn(publicSessionId ? publicSessionPath(publicSessionId) : undefined);
  const signInShown = !isLoading && !isLoggedIn && showSignIn;
  // The installation's sign-in: its only way to sign in names the
  // button; several (Google, Apple and GitHub on r5d.dev) open the /signin chooser.
  const providers = useSignInProviders(signInShown);
  const onlyChoice = onlySignInChoice(providers.data);
  // The phone's sidebar button shows a dot while another chat is unseen.
  const sidebarUnseen = isLoggedIn && attention.countOther(sessionId) > 0;

  useEffect(() => {
    const handleScroll = () => {
      setIsScrolled(window.scrollY > 10);
    };
    window.addEventListener("scroll", handleScroll, { passive: true });
    handleScroll();
    return () => window.removeEventListener("scroll", handleScroll);
  }, []);

  const desktopLogo = (
    <a
      href="/"
      aria-label={HOME_LABEL}
      className="hidden sm:flex items-center gap-1.5 px-2 py-1 rounded-lg hover:bg-muted/80 transition-colors bg-background border border-border/50"
    >
      <img src={logoPath} alt={PRODUCT_NAME} className="h-5 w-auto" />
      <Wordmark />
    </a>
  );

  return (
    // Full width: the bars' backgrounds reach the window's edge, and what sits
    // on their right keeps beside the page's scrollbar place. It covers
    // the page's top: the composer's `@` list keeps clear of it (data-page-cover,
    // mention-list-placement.ts). Inside Otti Desktop its bars are the window's
    // title bar on macOS (src/app/desktop/titlebar.css).
    <header data-page-cover="top" data-desktop-titlebar={inDesktop ? "navbar" : undefined} className="fixed top-0 z-40 left-0 right-0 h-12 flex items-center pointer-events-none">
      <div
        className="absolute inset-0 border-b border-border/60 bg-background/95 shadow-xs backdrop-blur-xl md:hidden"
        aria-hidden="true"
      />

      {!projectId && !isLoggedIn && (
        <div
          className={cn(
            "hidden md:block absolute inset-x-0 top-0 h-12 border-b transition-all duration-300 ease-out pointer-events-none",
            isScrolled ? "bg-background/95 backdrop-blur-xl border-border/60" : "bg-transparent backdrop-blur-none border-transparent",
          )}
        />
      )}

      {isLoggedIn && sharedSession ? (
        <SharedSessionHeader key={`${sharedSession.team}:${sharedSession.sessionId}`} {...sharedSession} onToggleSidebar={onToggleSidebar} sidebarUnseen={sidebarUnseen} />
      ) : null}

      {/* A published chat's header: anyone's page, signed in or not, read as a teammate reads a
          shared session's. */}
      {publicSessionId && !isLoading ? (
        <SharedSessionHeader
          key={publicSessionId}
          team={PUBLIC_READ_TEAM}
          sessionId={publicSessionId}
          onToggleSidebar={onToggleSidebar}
          sidebarUnseen={sidebarUnseen}
          leading={
            isLoggedIn ? (
              <SidebarToggleButton onToggle={onToggleSidebar} unseen={sidebarUnseen} />
            ) : (
              <a href="/" aria-label={HOME_LABEL} className="flex shrink-0 items-center gap-1.5 rounded-lg px-1.5 py-1 hover:bg-muted/80">
                <img src={logoPath} alt={PRODUCT_NAME} className="h-5 w-auto" />
              </a>
            )
          }
          actions={
            signInShown ? (
              <Button variant="outline" size="sm" onClick={() => signIn(onlyChoice)} disabled={signInPending} className="h-7 cursor-pointer gap-1.5 px-2.5 text-xs">
                {signInPending ? <Loader2 className="h-4 w-4 animate-spin" /> : <SignInMark mark={onlyChoice?.mark} />}
                Sign in
              </Button>
            ) : null
          }
        />
      ) : null}

      {/* RESPONSIVE CHAT HEADER */}
      {isLoggedIn && showChatHeader && sessionId ? (
        <SessionChatHeader
          key={sessionId}
          sessionId={sessionId}
          projectId={projectId}
          branchName={branchName}
          leading={<SidebarToggleButton onToggle={onToggleSidebar} unseen={sidebarUnseen} />}
        />
      ) : null}

      {/* THE BRANCH'S OWN PAGES: Code, Git, Shell, Settings and the branch page */}
      {isLoggedIn && showBranchHeader && projectId && branchName ? (
        <BranchPageHeader
          key={`${projectId}:${branchName}`}
          projectId={projectId}
          branchName={branchName}
          leading={<SidebarToggleButton onToggle={onToggleSidebar} unseen={sidebarUnseen} />}
        />
      ) : null}

      {/* A PROJECT'S OWN PAGES: Sessions, Branches and Settings */}
      {isLoggedIn && showProjectHeader && projectId ? (
        <ProjectPageHeader key={projectId} projectId={projectId} leading={<SidebarToggleButton onToggle={onToggleSidebar} unseen={sidebarUnseen} />} />
      ) : null}

      {/* MOBILE PROJECT HEADER - shown on a project's pages while signed out */}
      {showAppContextHeader && !showChatHeader && !(isLoggedIn && (showBranchHeader || showProjectHeader)) && (
        <div className="md:hidden absolute inset-x-0 top-0 h-12 flex items-center justify-between px-3 pointer-events-auto">
          {/* Left: Hamburger + Logo */}
          <div className="flex items-center gap-1">
            <SidebarToggleButton
              onToggle={onToggleSidebar}
              unseen={sidebarUnseen}
              className="bg-background/80 backdrop-blur-sm border border-border/50"
            />
            <div className="bg-background/80 backdrop-blur-sm border border-border/50 rounded-full p-2 flex items-center justify-center">
              <a href="/" aria-label={HOME_LABEL} className="flex items-center">
                <img src={logoPath} alt="Logo" className="h-5 w-auto" />
              </a>
            </div>
          </div>
        </div>
      )}

      {/* MOBILE APP HEADER - shown on non-project pages, including settings */}
      {!showAppContextHeader && !(isLoggedIn && sharedSession) && !publicSessionId && (
        <div className="pointer-events-auto absolute inset-x-0 top-0 flex h-12 items-center justify-between px-3 pr-[calc(0.75rem+var(--scrollbar-compensation))] md:hidden">
          {/* Left: Hamburger (logged-in only) + Logo */}
          <div className="flex items-center gap-2">
            {isLoggedIn && <SidebarToggleButton onToggle={onToggleSidebar} unseen={sidebarUnseen} className="-ml-2 bg-background/80 backdrop-blur-sm" />}
            <a href="/" aria-label={HOME_LABEL} className="flex items-center gap-1.5">
              <img src={logoPath} alt={PRODUCT_NAME} className="h-5 w-auto" />
              <Wordmark />
            </a>
          </div>

          {/* Right: Sign in */}
          <div className="flex items-center gap-2">
            {signInShown && (
              <Button
                variant="outline"
                size="sm"
                onClick={() => signIn(onlyChoice)}
                disabled={signInPending}
                className="cursor-pointer gap-1.5"
              >
                {signInPending ? <Loader2 className="h-4 w-4 animate-spin" /> : <SignInMark mark={onlyChoice?.mark} />}
                Sign in
              </Button>
            )}
          </div>
        </div>
      )}

      {/* NOT viewing a project (desktop only) */}
      {!showAppContextHeader && !publicSessionId && (
        <>
          {!isLoggedIn && (
            <div className="hidden md:flex absolute left-4 top-1/2 -translate-y-1/2 items-center gap-2 pointer-events-auto">
              {desktopLogo}
            </div>
          )}
          <div className="hidden md:flex absolute right-[calc(1rem+var(--scrollbar-compensation))] top-1/2 -translate-y-1/2 items-center gap-2 pointer-events-auto">
            {signInShown && (
              <Button
                variant="outline"
                size="sm"
                onClick={() => signIn(onlyChoice)}
                disabled={signInPending}
                className="cursor-pointer gap-1.5"
              >
                {signInPending ? <Loader2 className="h-4 w-4 animate-spin" /> : <SignInMark mark={onlyChoice?.mark} />}
                {signInLabel(providers.data)}
              </Button>
            )}
          </div>
        </>
      )}
    </header>
  );
}
