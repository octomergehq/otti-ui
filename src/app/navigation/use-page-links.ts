/**
 * On a phone a link to a page of the app opens there, as a page over this one that Back leaves again: another chat, a
 * project, a settings page. Elsewhere such a link in a message opens a tab beside the chat; a phone shows one page at a
 * time, and an app's web view has no other tab, where the whole app would load again in this one's place, without what
 * lay beneath it. Followed in a dialog, it closes the dialog: the page can be the one under it, at another place, as with
 * a link to a message of the chat shown.
 */
import { useEffect } from "react";
import { useRouter } from "@richie-router/react";
import { useSidebarLayout } from "@/app/components/use-sidebar-layout";
import { APP_ROUTE_PATHS } from "@/app/route-paths";
import { uncoverPage } from "./app-history";
import { BROWSER_TAB_LINK_PATH } from "../../../shared/browser-tab-link";
import { COMPUTER_SCREEN_PATH } from "../../../shared/computer-screen-link";
import { publicSessionTextId } from "../../../shared/public-sessions";

/** The first segments of the addresses the app shows itself: a chat's, a project's, a setting's, a browser tab's, a computer's screen's. The
 * rest of the site is the server's: signing in, its files, its own documents. */
const SIGN_IN_PAGES: readonly string[] = [APP_ROUTE_PATHS.signIn, APP_ROUTE_PATHS.welcome, APP_ROUTE_PATHS.waitlist, APP_ROUTE_PATHS.accountDeleted, APP_ROUTE_PATHS.deviceAuthorization, APP_ROUTE_PATHS.desktopAuthorization, APP_ROUTE_PATHS.mcpAuthorization];
const APP_SEGMENTS: ReadonlySet<string> = new Set(
  [...Object.values(APP_ROUTE_PATHS), BROWSER_TAB_LINK_PATH, COMPUTER_SCREEN_PATH]
    .filter((path) => !SIGN_IN_PAGES.includes(path))
    .map((path) => path.split("/")[1] ?? "")
    .filter(Boolean),
);
/** Chats' texts, which the server writes as plain text; a published chat's is `/p/<id>.txt`. */
const PLAIN_TEXT = /^\/(?:b\/[^/]+\/[^/]+|workspace)\/chat\/[^/]+\/text\/?$/;
const isPlainText = (pathname: string) => PLAIN_TEXT.test(pathname) || publicSessionTextId(pathname) !== null;

/** The page of the app an address names, as a path of this site; null for another site and for what the server answers. */
export function appPageOf(href: string): string | null {
  let url: URL;
  try {
    url = new URL(href, window.location.href);
  } catch {
    return null;
  }
  if (url.origin !== window.location.origin || isPlainText(url.pathname) || !APP_SEGMENTS.has(url.pathname.split("/")[1] ?? "")) return null;
  return `${url.pathname}${url.search}${url.hash}`;
}

export function usePageLinks() {
  const router = useRouter();
  const phone = useSidebarLayout() === "phone";
  useEffect(() => {
    if (!phone) return;
    const onClick = (event: MouseEvent) => {
      if (event.defaultPrevented || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
      const link = event.target instanceof Element ? event.target.closest<HTMLAnchorElement>("a[href]") : null;
      if (!link || link.hasAttribute("download") || !["", "_self", "_blank"].includes(link.target)) return;
      const page = appPageOf(link.href);
      // A place on the page shown is the browser's to scroll to.
      if (!page || (link.hash && link.pathname === window.location.pathname && link.search === window.location.search)) return;
      event.preventDefault();
      uncoverPage();
      router.history.push(page);
      window.dispatchEvent(new PopStateEvent("popstate"));
    };
    document.addEventListener("click", onClick);
    return () => document.removeEventListener("click", onClick);
  }, [phone, router]);
}
