/**
 * What the signed-in shell (`RootLayout`) lets pages do with the sidebar: lead to the user's teams (Create a team in the
 * share dialog or Billing, a team left or deleted), and, on a phone, open one of the sidebar's tabs.
 */
import { createContext, useContext } from "react";
import type { SidebarTab } from "@/app/components/SidebarTabs";

export interface OpenSidebarOptions {
  /** The page shown is no page to stay on (`/teams` on a phone, a team that was left): what opens takes its place. */
  leave?: boolean;
}

export interface SidebarControls {
  /** The user's teams: their page beside the chats, or the sidebar's Teams tab on a phone. */
  openTeams: (options?: OpenSidebarOptions) => void;
  /** A phone: the sidebar's screen, at `tab`. */
  openPhoneTab: (tab: SidebarTab, options?: OpenSidebarOptions) => void;
}

const SidebarControlsContext = createContext<SidebarControls | null>(null);

export const SidebarControlsProvider = SidebarControlsContext.Provider;

export function useSidebarControls(): SidebarControls | null {
  return useContext(SidebarControlsContext);
}
