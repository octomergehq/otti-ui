/**
 * Signed out on a page that needs an account: the page leads to the sign-in, which comes back to exactly that page, its
 * query and fragment included. So a chat's link in an email opens the chat in a browser that isn't signed in yet, and
 * so does a tab whose sign-in ended while it was open.
 *
 * The return address is this page's own, a path of this origin. The sign-in page checks what it is given, and so does the
 * server when the sign-in starts.
 *
 * In a browser only: the desktop app and the iPhone app show a sign-in of their own on the page, which stays where it is.
 */
import { APP_ROUTE_PATHS } from "@/app/route-paths";
import { isWorkerFilePagePath } from "@/lib/worker-file";
import { COMPUTER_SCREEN_PATH } from "../../shared/computer-screen-link";
import { isPublicSessionPagePath } from "../../shared/public-sessions";
import { signInChooserUrl } from "../../shared/signup";
import { isWrappedPagePath } from "../../shared/wrapped";

/** Home, and the pages of signing in and up. A sign-in leads on from them by itself, so it never comes back to one. */
const SIGN_IN_PAGES: ReadonlySet<string> = new Set([
  APP_ROUTE_PATHS.home,
  APP_ROUTE_PATHS.signIn,
  APP_ROUTE_PATHS.welcome,
  APP_ROUTE_PATHS.waitlist,
  APP_ROUTE_PATHS.accountDeleted,
]);
/** Pages that ask for the sign-in themselves, and say what for. */
const ASKING_PAGES: ReadonlySet<string> = new Set([APP_ROUTE_PATHS.deviceAuthorization, APP_ROUTE_PATHS.launch, APP_ROUTE_PATHS.plans, APP_ROUTE_PATHS.billingReturn]);
const ASKING_PATHS = /^\/(?:auth\/connect|browser\/tabs)\/./;

/** Whether the page at `pathname` shows something to a person who is signed out: what anyone may see, or its own sign-in. */
export function showsSignedOut(pathname: string): boolean {
  return (
    SIGN_IN_PAGES.has(pathname) ||
    ASKING_PAGES.has(pathname) ||
    ASKING_PATHS.test(pathname) ||
    pathname.startsWith(COMPUTER_SCREEN_PATH) ||
    isWorkerFilePagePath(pathname) ||
    isPublicSessionPagePath(pathname) ||
    isWrappedPagePath(pathname)
  );
}

type Address = Pick<Location, "pathname" | "search" | "hash">;

/** Where a sign-in started on this page comes back to: the page itself, or home. */
export function signInReturn({ pathname, search, hash }: Address = window.location): string {
  return SIGN_IN_PAGES.has(pathname) ? APP_ROUTE_PATHS.home : `${pathname}${search}${hash}`;
}

/** The page someone who turns out to be signed out goes to from `address`. */
export function signedOutDestination(address: Address = window.location): string {
  const { pathname, search } = address;
  // The sign-in page keeps the return address it has. Home shows the landing page, where there is one.
  if (pathname === APP_ROUTE_PATHS.signIn) return `${pathname}${search}`;
  return SIGN_IN_PAGES.has(pathname) ? APP_ROUTE_PATHS.home : signInChooserUrl(signInReturn(address));
}

/** Leaves this page for the sign-in, by loading that page: nothing of a session that ended stays in this one's memory. */
export function leaveForSignIn(): void {
  window.location.replace(signedOutDestination());
}
