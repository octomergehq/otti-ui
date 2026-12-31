/**
 * The page the sidebar marks as the one that is open: its session, project, team, settings page or workspace page.
 *
 * Beside the page, on a wide window, that is the page shown. On a phone the sidebar is a screen of its own, and the page
 * shown under it is no page at all (navigation/app-history.ts): there it stays the one the person came from, as they left it.
 */
import { createContext, useContext, useEffect, useRef, type ReactNode } from "react";
import { useLocation, useMatches } from "@richie-router/react";
import { useSidebarLayout } from "@/app/components/use-sidebar-layout";
import { useSidebarScreen } from "@/app/navigation/use-app-history";
import { APP_ROUTE_PATHS } from "@/app/route-paths";

export type SidebarPage = {
  readonly pathname: string;
  readonly params: Readonly<Record<string, string | undefined>>;
  /** The sidebar is the phone's screen, and the page it came over has gone. */
  readonly left: boolean;
};

const SidebarPageContext = createContext<SidebarPage | null>(null);

let markedChat: string | undefined;
/** The user's own chat that the list marks, and keeps in its place when it is done: the open one, and on a phone's sidebar the
 * one the person came from. For what runs outside a component. */
export const markedChatNow = () => markedChat;

/** The route on screen, its path and its params, both from the router's matches: a navigation names its location before
 * it has resolved them. */
function useRoutePage(): SidebarPage {
  const location = useLocation();
  const match = useMatches().at(-1);
  return { pathname: match?.pathname ?? location.pathname, params: (match?.params ?? {}) as SidebarPage["params"], left: false };
}

export function SidebarPageProvider({ children }: { children: ReactNode }) {
  const route = useRoutePage();
  const phone = useSidebarLayout() === "phone";
  const left = useSidebarScreen() && phone && route.pathname === APP_ROUTE_PATHS.home;
  const last = useRef(route);
  if (!left) last.current = route;
  const page = left ? { ...last.current, left } : route;
  const chat = page.params.team ? undefined : page.params.sessionId;
  useEffect(() => {
    markedChat = chat;
    return () => {
      markedChat = undefined;
    };
  }, [chat]);
  return <SidebarPageContext.Provider value={page}>{children}</SidebarPageContext.Provider>;
}

/** The page the sidebar marks; outside of it, the page shown. */
export function useSidebarPage(): SidebarPage {
  const route = useRoutePage();
  return useContext(SidebarPageContext) ?? route;
}
