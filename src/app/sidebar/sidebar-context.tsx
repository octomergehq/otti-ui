/**
 * Shared sidebar tab & open controls for the signed-in shell (`RootLayout`).
 * Lets in-app links and buttons (for example "Create a team" in ShareDialog or Billing,
 * leaving/deleting a team, or `/teams` redirects)
 * switch to a sidebar tab and reveal the sidebar without needing standalone index pages.
 */
import { createContext, useContext } from "react";
import type { SidebarTab } from "@/app/components/SidebarTabs";

export interface OpenSidebarTabOptions {
  /** The page shown is no page to stay on (`/teams`, a team that was left): a wide window goes to New chat beside the tab.
   * On a phone the sidebar is a screen of its own, and takes its place. */
  leave?: boolean;
}

export interface SidebarControls {
  tab: SidebarTab;
  setTab: (tab: SidebarTab) => void;
  /** Switch to `tab` and ensure the sidebar is visible (expanded on desktop, the screen on a phone). */
  openTab: (tab: SidebarTab, options?: OpenSidebarTabOptions) => void;
}

const SidebarControlsContext = createContext<SidebarControls | null>(null);

export const SidebarControlsProvider = SidebarControlsContext.Provider;

export function useSidebarControls(): SidebarControls | null {
  return useContext(SidebarControlsContext);
}
