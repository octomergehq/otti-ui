/**
 * The web app's side of the iPhone app: what it starts with, what it does when the app asks (a tapped notification opens
 * its conversation), whose the swipe from the screen's edge is, and the talk between the page and the app's own sidebar
 * (sidebar-view.ts).
 */
import { useEffect, useRef } from "react";
import { useLocation, useRouter } from "@richie-router/react";
import { prefetchNamedChat } from "@/app/chat/chat-prefetch";
import { takeNewChatSelection } from "@/app/chat/new-chat-selection";
import { useSidebarLayout } from "@/app/components/use-sidebar-layout";
import { closeTopLayer, openFirstPage, setAppSidebarShown, uncoverPage } from "@/app/navigation/app-history";
import { useEntryMark, usePullsSidebar } from "@/app/navigation/use-app-history";
import { listedChat, takeListedChat } from "@/app/sidebar/list-cache";
import { appHasSidebar, isAppSidebar, phone, tellApp, type PhoneEvent } from "./bridge";
import { keepSwipeAt } from "./kept-swipes";
import { followKeyboard } from "./sidebar-keyboard";
import { beforeOpening, pageMoved, said, tellPage, tellSidebar } from "./sidebar-view";

/** Before the first render, inside the iPhone app only: marks the page for the app's web view. The app's sidebar is
 * see-through, and as large as the screen: it keeps clear of the screen's own parts itself. */
export function startPhoneIntegration(): void {
  if (!phone) return;
  document.documentElement.classList.add("otti-phone");
  if (!isAppSidebar) return;
  document.documentElement.classList.add("otti-sidebar");
  const viewport = document.querySelector<HTMLMetaElement>('meta[name="viewport"]');
  if (viewport) viewport.content += ", viewport-fit=cover";
  followKeyboard();
}

/** A path of this server that the app names, else null: the app sends only its own server's paths, and a
 * path that leaves it (`//host`, a scheme) is ignored. */
function serverPath(path: unknown): string | null {
  if (typeof path !== "string") return null;
  try {
    const url = new URL(path, window.location.origin);
    return url.origin === window.location.origin ? `${url.pathname}${url.search}${url.hash}` : null;
  } catch {
    return null;
  }
}

/** Once the router's page is on the screen, or the first of it: the app then closes its sidebar over it. */
function pageShown(router: ReturnType<typeof useRouter>): Promise<void> {
  return new Promise((shown) => {
    let unsubscribe = () => {};
    const look = () => {
      if (router.getSnapshot().status !== "idle") return;
      unsubscribe();
      unsubscribe = () => {};
      // The frame that draws it, and the next, once that has been shown.
      requestAnimationFrame(() => requestAnimationFrame(() => shown()));
    };
    unsubscribe = router.subscribe(look);
    look();
  });
}

/** Follows the app's events while the web app runs inside it, and says whose the swipe from the screen's edge is. `signedIn`:
 * there is a person. `sidebar`: this page of theirs has the sidebar, as all but a few have. `onSidebarTab`: the page asks for
 * one of the sidebar's tabs. Renders nothing. */
export function PhoneIntegration({ signedIn = false, sidebar = false, onSidebarTab }: { signedIn?: boolean; sidebar?: boolean; onSidebarTab?: (tab: string) => void }) {
  const router = useRouter();
  const { href } = useLocation();
  const latest = useRef({ href, onSidebarTab });
  latest.current = { href, onSidebarTab };
  useEffect(() => {
    if (!phone) return;
    /** What the other view tells this one. */
    const heard = (message: unknown) => {
      const page = serverPath(said(message, "page"));
      const tab = said(message, "tab");
      if (page) pageMoved(page);
      if (typeof tab === "string") latest.current.onSidebarTab?.(tab);
      if (said(message, "started") === true) tellSidebar({ page: latest.current.href });
      const [newChat, load, opening] = [said(message, "newChat"), said(message, "load"), said(message, "opening")];
      if (newChat !== undefined) takeNewChatSelection(newChat);
      if (load !== undefined) prefetchNamedChat(load);
      if (opening !== undefined) takeListedChat(opening);
    };
    const changeAddress = (change: "push" | "replace", path: string, state: unknown = null) => {
      router.history[change](path, state);
      window.dispatchEvent(new PopStateEvent("popstate"));
    };
    return phone.on((event: PhoneEvent) => {
      if (event.type === "message") return heard(event.message);
      if (event.type === "sidebar") return setAppSidebarShown(event.shown);
      if (event.type === "back") return closeTopLayer();
      if (event.type === "touch") return keepSwipeAt(event.x, event.y);
      if (event.type !== "navigate" && event.type !== "open") return;
      const path = serverPath(event.path);
      if (!path) return;
      // A notification's page comes from outside, as the sidebar's do: what was open before is no place to go back to, once
      // the sidebar is a swipe away from it.
      if (event.type === "navigate" && !appHasSidebar) return changeAddress("push", path);
      uncoverPage();
      if (event.type === "open" && event.replace) return changeAddress("replace", path, event.state);
      openFirstPage(path, event.type === "open" ? event.state : null);
      return pageShown(router);
    });
  }, [router]);

  // The page tells the app's sidebar its address. The sidebar asks for it as it starts, and hands on what its list knows of a
  // chat it opens, so that the chat's page has its name at once.
  useEffect(() => {
    if (appHasSidebar) tellSidebar({ page: href });
  }, [href]);
  useEffect(() => {
    if (!isAppSidebar) return;
    tellPage({ started: true });
    return beforeOpening((path) => {
      const opening = listedChat(path.match(/\/chat\/([^/]+)$/)?.[1] ?? "");
      if (opening) tellPage({ opening });
    });
  }, []);

  // Where the swipe leads to the sidebar the page follows it (sidebar/sidebar-edge.tsx), or the app, with a sidebar of its
  // own. From the first page the web view would take it to an earlier document, such as the sign-in's, on any width.
  const first = useEntryMark().step === 0;
  const pulls = usePullsSidebar();
  const keeps = sidebar && !isAppSidebar && (first || pulls);
  useEffect(() => {
    if (!keeps) return;
    const keep = (kept: boolean) => void (phone?.keepWholeEdge ?? phone?.keepEdge)?.(kept).catch(() => {});
    const keepIt = () => keep(true);
    keepIt();
    // The app forgets it with each document it shows, so one that it shows again says it again.
    window.addEventListener("pageshow", keepIt);
    return () => {
      window.removeEventListener("pageshow", keepIt);
      keep(false);
    };
  }, [keeps]);
  const layout = useSidebarLayout();
  const opens = !signedIn ? "none" : !sidebar || layout !== "phone" ? "beside" : first ? "swipe" : "button";
  useEffect(() => {
    if (!appHasSidebar) return;
    const say = () => tellApp(phone?.setSidebar?.(opens));
    say();
    window.addEventListener("pageshow", say);
    return () => window.removeEventListener("pageshow", say);
  }, [opens]);
  // A page that doesn't say anything of it has none.
  useEffect(() => () => void (appHasSidebar && tellApp(phone?.setSidebar?.("beside"))), []);
  return null;
}
