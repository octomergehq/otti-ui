/**
 * Changing the address of the page shown without a history entry: a chat's side panel (`?view=`) and the Code page's
 * open file (`?path=`) keep their place in it, so that Back and a reload come back to it, while choosing does not
 * add to the history. A page reads a link in its address only while the address is its own (`usePageLocation`).
 */
import { useLocation, useMatches } from "@richie-router/react";
import { rewriteAddress } from "@/app/navigation/app-history";

/**
 * The router's location while it is the page's own, else null. Following a link names the next location at once and
 * changes the page only once the router has resolved its route, so meanwhile the page being left reads the next
 * page's address, as `useActiveRoute` (routes/-pages.tsx) says of the layout. A link that address carries is the next
 * page's to apply and take out of the address: read there, the page being left would take it for its own and strip it
 * before the next page opens.
 */
export function usePageLocation() {
  const location = useLocation();
  const pagePath = useMatches().at(-1)?.pathname ?? location.pathname;
  return pagePath === location.pathname ? location : null;
}

/** A query string that keeps a path's slashes readable (`?path=src/app.ts`), as a query may. */
export function readableQuery(params: URLSearchParams): string {
  const parts = [...params].map(([key, value]) =>
    [key, value].map((part) => encodeURIComponent(part).replace(/%2F/gi, "/").replace(/%24/g, "$").replace(/%3A/gi, ":").replace(/%40/g, "@")).join("="),
  );
  return parts.length ? `?${parts.join("&")}` : "";
}

/** The current address with `values` set in its query (a null value removes its key), the rest kept. */
export function addressWith(values: Readonly<Record<string, string | null>>, location: { pathname: string; search: string; hash: string } = window.location): string {
  const params = new URLSearchParams(location.search);
  for (const [key, value] of Object.entries(values)) {
    if (value === null) params.delete(key);
    else params.set(key, value);
  }
  return `${location.pathname}${readableQuery(params)}${location.hash}`;
}

/** Puts `href` in place of the current history entry and lets the router follow, as `AppLink` does for a push. */
export function replaceAddress(href: string) {
  const { pathname, search, hash } = window.location;
  if (href === `${pathname}${search}${hash}`) return;
  rewriteAddress(href);
  window.dispatchEvent(new PopStateEvent("popstate"));
}
