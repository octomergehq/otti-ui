/**
 * The sidebar in the iPhone app, since its bridge's version 5 (bridge.ts, `view`). The app shows this web app in two views:
 * the page, without a sidebar, and over it the sidebar, without a page. The sidebar's view is see-through. The app moves it
 * with the finger and blurs the page under it, so neither waits for what the page is doing.
 *
 * In the sidebar the router's history is the page's (`pageHistory`). Its address is the one the page shows, which the page
 * tells it, so the lists mark that page as they do beside it. What is opened in the sidebar opens in the page: another page
 * closes the sidebar, and one in the place of the page shown (whose chat was deleted, say) leaves it open.
 *
 * What the two tell each other goes through the app, which passes it on unread (`tell`). A change here needs no new app.
 */
import type { RouterHistory } from "@richie-router/react";
import { isAppSidebar, phone, tellApp } from "./bridge";

/** What the page tells the sidebar: the address it shows, and the tab to show. */
export type PageMessage = { page: string } | { tab: string };
/** What the sidebar tells the page: that it has started, and wants to know the page's address; where New chat starts the next
 * chat; a chat to load, which is likely to open next (chat-prefetch.ts); and what its list knows of one it is about to open. */
export type SidebarMessage = { started: true } | { newChat: unknown } | { load: unknown } | { opening: unknown };

export const tellPage = (message: SidebarMessage) => tellApp(phone?.tell?.(message));
export const tellSidebar = (message: PageMessage) => tellApp(phone?.tell?.(message));

/** One of the other view's messages: what it says of `key`, undefined where it says something else. */
export function said<Key extends string>(message: unknown, key: Key): unknown {
  return typeof message === "object" && message !== null && key in message ? (message as Record<Key, unknown>)[key] : undefined;
}

function locationOf(href: string, state: unknown = null) {
  const { pathname, search, hash } = new URL(href, window.location.origin);
  return { href: `${pathname}${search}${hash}`, pathname, search, hash, state };
}

/** The page's address, as the sidebar last heard or changed it. */
let shown = isAppSidebar ? locationOf("/") : null;
const followers = new Set<() => void>();
const openers = new Set<(path: string) => void>();

function tellRouter() {
  for (const follower of [...followers]) follower();
}

function open(href: string, state: unknown, replace: boolean) {
  const next = locationOf(href, state);
  for (const opener of openers) opener(next.pathname);
  shown = next;
  tellApp(phone?.openPage?.(next.href, { state, ...(replace ? { replace, stay: true } : {}) }));
}

/** The router's history in the sidebar's view. */
export const pageHistory: RouterHistory = {
  get location() {
    return shown ?? locationOf("/");
  },
  listen(follower) {
    followers.add(follower);
    return () => void followers.delete(follower);
  },
  push: (href, state) => open(href, state, false),
  replace: (href, state) => open(href, state, true),
};

// The app's own event, after it changed the address: for the router to follow (app-history.ts has the page's).
if (isAppSidebar) window.addEventListener("popstate", tellRouter);

/** The page shows another address. */
export function pageMoved(href: string) {
  const next = locationOf(href);
  if (next.href === shown?.href) return;
  shown = next;
  tellRouter();
}

/** Calls `opener` with the path of each page the sidebar is about to open. Returns what ends it. */
export function beforeOpening(opener: (path: string) => void): () => void {
  openers.add(opener);
  return () => void openers.delete(opener);
}
