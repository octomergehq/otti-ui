/**
 * Changing the address of the page shown without a history entry: a chat's side panel (`?view=`) and the Code page's
 * open file (`?path=`) keep their place in it, so that Back and a reload come back to it, while choosing does not
 * add to the history.
 */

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
  window.history.replaceState(window.history.state, "", href);
  window.dispatchEvent(new PopStateEvent("popstate"));
}
