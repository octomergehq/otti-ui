/**
 * What only a browser session may use, inside the desktop app. The app's window has no browser session: the app signs
 * the page's requests in with its own sign-in, and the server keeps some things to the person's browser. Inside the
 * desktop app their pages, or the parts of a page, say what they are for and open in the system browser instead of
 * failing:
 *
 * - whole Settings pages (`DesktopSettingsOutlet`): Sign-in sessions (logging browsers out) and Delete account. Your
 *   agents has a page of its own there: the app connects this computer's, and only a browser session changes the rest;
 * - parts of other pages (`BrowserOnlyNote`), such as enrollment tokens on Settings → Workers;
 * - every page about a team's own project (`TeamInBrowser`): its chats, its files and shell, and its settings.
 *
 * In a browser nothing here renders.
 */
import type { ReactNode } from "react";
import { Link, Outlet, useLocation } from "@richie-router/react";
import { ExternalLink, Globe } from "lucide-react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { APP_ROUTE_PATHS } from "@/app/route-paths";
import { YourAgentsHere } from "@/app/onboarding/desktop/YourAgentsHere";
import { SettingsCard, SettingsPage, TOUCH_BUTTON } from "@/app/settings/settings-ui";
import { openInBrowser } from "./browser-only";

type BrowserOnlyPage = {
  title: string;
  description: string;
  /** What is done there, as the start of a sentence: "Logging your browsers out". */
  what: string;
  /** What the app offers in its place, if anything. */
  instead?: ReactNode;
};

const THIS_COMPUTER_LINK = (
  <Link to={APP_ROUTE_PATHS.settingsThisComputer} className="font-medium text-primary underline-offset-4 hover:underline">
    Settings → This computer
  </Link>
);

const BROWSER_ONLY_PAGES: Partial<Record<string, BrowserOnlyPage>> = {
  [APP_ROUTE_PATHS.settingsSessions]: {
    title: "Sign-in sessions",
    description: "Browsers and devices signed in to your account.",
    what: "Logging your browsers out, one of them or all at once,",
    instead: <>The desktop app has a sign-in of its own: to sign this computer out, use Sign out in {THIS_COMPUTER_LINK}.</>,
  },
  [APP_ROUTE_PATHS.settingsDeleteAccount]: {
    title: "Delete account",
    description: "Delete your account and everything in it, at once. This can't be undone.",
    what: "Deleting your account",
  },
};

/** The page of `pathname` if only a browser session can use it, inside the desktop app; null otherwise. */
export function browserOnlySettingsPage(pathname: string): BrowserOnlyPage | null {
  return BROWSER_ONLY_PAGES[pathname.replace(/\/+$/, "")] ?? null;
}

/** Settings' outlet inside the desktop app: a page only a browser session can use says so, with Open in browser,
 * in its place. SettingsLayout renders it inside the desktop app only. */
export function DesktopSettingsOutlet() {
  const location = useLocation();
  if (location.pathname.replace(/\/+$/, "") === APP_ROUTE_PATHS.settingsAgents)
    return (
      <YourAgentsHere>
        <BrowserOnlyNote>Rename a computer, change which one is tried first, or forget one in your browser.</BrowserOnlyNote>
      </YourAgentsHere>
    );
  const page = browserOnlySettingsPage(location.pathname);
  if (!page) return <Outlet />;
  return (
    <SettingsPage title={page.title} description={page.description}>
      <SettingsCard className="space-y-4">
        <BrowserOnlyText what={page.what} />
        <Button type="button" className={TOUCH_BUTTON} onClick={() => void openInBrowser(location.pathname)}>
          <ExternalLink aria-hidden />
          Open in browser
        </Button>
        {page.instead ? <p className="text-sm text-muted-foreground">{page.instead}</p> : null}
      </SettingsCard>
    </SettingsPage>
  );
}

function BrowserOnlyText({ what }: { what: string }) {
  return (
    <div className="flex items-start gap-3">
      <span aria-hidden className="flex size-9 shrink-0 items-center justify-center rounded-lg bg-muted text-foreground">
        <Globe className="size-4" />
      </span>
      <div className="min-w-0 space-y-1">
        <p className="text-sm font-medium">This is done in your browser</p>
        <p className="text-sm text-muted-foreground">{what} needs your browser session, which the desktop app doesn't use. Open this page in your browser to do it there.</p>
      </div>
    </div>
  );
}

/**
 * A part of a page that only a browser session can use, inside the desktop app: `children` say what it is and that
 * it's done in the browser; Open in browser opens `path` (the page on screen by default) there.
 */
export function BrowserOnlyNote({ children, path, className }: { children: ReactNode; path?: string; className?: string }) {
  return (
    <div className={cn("flex min-w-0 flex-wrap items-center justify-between gap-3 rounded-lg border bg-card p-4", className)}>
      <div className="flex min-w-0 flex-1 basis-64 items-start gap-3">
        <Globe aria-hidden className="mt-0.5 size-4 shrink-0 text-muted-foreground" />
        <p className="min-w-0 text-sm text-muted-foreground">{children}</p>
      </div>
      <Button type="button" variant="outline" size="sm" className={TOUCH_BUTTON} onClick={() => void openInBrowser(path)}>
        <ExternalLink aria-hidden />
        Open in browser
      </Button>
    </div>
  );
}

/** In place of a page about a team's own project: what everyone in the team works on together opens in the browser alone. */
export function TeamInBrowser({ name }: { name: string }) {
  return (
    <main className="mx-auto w-full max-w-2xl p-4 sm:p-8">
      <BrowserOnlyNote>{name}&apos;s chats and projects open in your browser.</BrowserOnlyNote>
    </main>
  );
}
