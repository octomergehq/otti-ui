import { useState, useEffect, type ReactNode } from "react";
import { Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { BackButton } from "@/app/components/MobileChatHeader";
import { BackForward, BackForwardRoom } from "@/app/desktop/back-forward";
import { SessionChatHeader } from "@/app/components/SessionChatHeader";
import { onlySignInChoice, signInLabel, SignInMark, useSignIn, useSignInProviders } from "@/app/sign-in";
import { signInReturn } from "@/app/sign-in-return";
import { useChatJob } from "@/app/chat/chat-job";
import { useNeedsYou } from "@/app/sidebar/NeedsYou";
import logoPath from "../../../styles/logos/logo.svg";
import { SharedSessionHeader } from "@/app/teams/shared-session-header";
import { AppLink } from "@/app/teams/team-ui";
import { PUBLIC_READ_TEAM } from "../../../shared/public-sessions";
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

function HomeLink({ inApp, children }: { inApp: boolean; children: ReactNode }) {
  const className = "flex items-center gap-1.5";
  return inApp ? (
    <AppLink href="/" aria-label={HOME_LABEL} className={className}>
      {children}
    </AppLink>
  ) : (
    <a href="/" aria-label={HOME_LABEL} className={className}>
      {children}
    </a>
  );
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
  /** The phone's way back (`BackButton`). */
  onBack?: () => void;
  /** Whether it offers signing in while signed out: not on /waitlist,
   * whose page offers it itself wherever signing in leads somewhere, nor on the
   * sign-in page, where the button would lead to the page it stands on. */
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
  onBack,
  showSignIn = true,
}: ProductNavbarProps) {
  // A sub-agent's page is one of its chat's, which is what counts.
  const job = useChatJob(sessionId ?? "", isLoggedIn);
  const { others } = useNeedsYou({ openChatId: job?.rootSessionId ?? sessionId, enabled: isLoggedIn });
  const [isScrolled, setIsScrolled] = useState(false);
  const showChatHeader = showAppContextHeader && Boolean(sessionId);
  // Every page of a branch has the branch header: a chat's, or the branch's own on
  // Code, Git, Shell, Settings and the branch page.
  const showBranchHeader = showAppContextHeader && !sessionId && Boolean(projectId && branchName);
  // A project's own pages, Sessions, Branches and Settings, have the project's header.
  const showProjectHeader = showAppContextHeader && !sessionId && !branchName && Boolean(projectId);
  const hasPageHeader = showChatHeader || showBranchHeader || showProjectHeader || Boolean(sharedSession || publicSessionId);
  // Signing in comes back to the page on screen, a published chat's for example.
  const { signIn, pending: signInPending } = useSignIn(signInReturn());
  const signInShown = !isLoading && !isLoggedIn && showSignIn;
  // The installation's sign-in: its only way to sign in names the
  // button; several (Google, Apple and GitHub on r5d.dev) open the /signin chooser.
  const providers = useSignInProviders(signInShown);
  const onlyChoice = onlySignInChoice(providers.data);
  // The phone's way back counts the other chats that need the user.
  const needsYou = isLoggedIn ? others : 0;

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
    // mention-list-placement.ts). Inside the desktop app its bars are the window's
    // title bar on macOS (src/app/desktop/titlebar.css).
    <header data-page-cover="top" data-desktop-titlebar={inDesktop ? "navbar" : undefined} className="fixed top-0 z-40 left-0 right-0 h-12 flex items-center pointer-events-none">
      {/* Over the bar of the page shown, and before it for the Tab key. */}
      {inDesktop && isLoggedIn ? <BackForward /> : null}

      {/* Opaque, with no blur: what blurs is a layer of its own, which Safari on iOS leaves blank for a moment when a
          chat's page jumps, with the bar over it (BranchHeader). */}
      <div className="absolute inset-0 border-b border-border/60 bg-background shadow-xs md:hidden" aria-hidden="true" />

      {!projectId && !isLoggedIn && (
        <div
          className={cn(
            "hidden md:block absolute inset-x-0 top-0 h-12 border-b transition-all duration-300 ease-out pointer-events-none",
            isScrolled ? "bg-background/95 backdrop-blur-xl border-border/60" : "bg-transparent backdrop-blur-none border-transparent",
          )}
        />
      )}

      {isLoggedIn && sharedSession ? (
        <SharedSessionHeader key={`${sharedSession.team}:${sharedSession.sessionId}`} {...sharedSession} onBack={onBack} needsYou={needsYou} />
      ) : null}

      {/* A published chat's header: anyone's page, signed in or not, read as a teammate reads a
          shared session's. */}
      {publicSessionId && !isLoading ? (
        <SharedSessionHeader
          key={publicSessionId}
          team={PUBLIC_READ_TEAM}
          sessionId={publicSessionId}
          onBack={onBack}
          needsYou={needsYou}
          leading={
            isLoggedIn ? (
              <BackButton onBack={onBack} needsYou={needsYou} />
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
          leading={<BackButton onBack={onBack} needsYou={needsYou} />}
        />
      ) : null}

      {/* THE BRANCH'S OWN PAGES: Code, Git, Shell, Settings and the branch page */}
      {isLoggedIn && showBranchHeader && projectId && branchName ? (
        <BranchPageHeader
          key={`${projectId}:${branchName}`}
          projectId={projectId}
          branchName={branchName}
          leading={<BackButton onBack={onBack} needsYou={needsYou} />}
        />
      ) : null}

      {/* A PROJECT'S OWN PAGES: Sessions, Branches and Settings */}
      {isLoggedIn && showProjectHeader && projectId ? (
        <ProjectPageHeader key={projectId} projectId={projectId} leading={<BackButton onBack={onBack} needsYou={needsYou} />} />
      ) : null}

      {/* THE DESKTOP APP'S BAR on a page without one of these: for Back and Forward and, on a Mac, to move the window by.
          A page that scrolls the window, such as Settings, goes under it. */}
      {inDesktop && isLoggedIn && !hasPageHeader ? (
        <div
          className={cn(
            "pointer-events-auto absolute right-0 top-0 hidden h-12 items-center border-b bg-background px-4 md:left-[var(--app-sidebar-width)] md:flex",
            isScrolled ? "border-border/60" : "border-transparent",
          )}
        >
          <BackForwardRoom />
        </div>
      ) : null}

      {/* MOBILE PROJECT HEADER - shown on a project's pages while signed out */}
      {showAppContextHeader && !showChatHeader && !(isLoggedIn && (showBranchHeader || showProjectHeader)) && (
        <div className="md:hidden absolute inset-x-0 top-0 h-12 flex items-center justify-between px-3 pointer-events-auto">
          {/* Left: the way back + Logo */}
          <div className="flex items-center gap-1">
            <BackButton onBack={onBack} needsYou={needsYou} className="bg-background/80 backdrop-blur-sm" />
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
          {/* Left: the way back (logged-in only) + Logo */}
          <div className="flex items-center gap-2">
            {isLoggedIn && <BackButton onBack={onBack} needsYou={needsYou} />}
            {/* Signed in, home is the app's own: a page in place, which Back takes back. */}
            <HomeLink inApp={isLoggedIn}>
              <img src={logoPath} alt={PRODUCT_NAME} className="h-5 w-auto" />
              <Wordmark />
            </HomeLink>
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
