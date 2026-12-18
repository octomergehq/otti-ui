/**
 * Shared sidebar tab & open controls for the signed-in shell (`RootLayout`).
 * Lets in-app links and buttons (for example "Create a team" in ShareDialog or Billing,
 * leaving/deleting a team, `/teams` redirects, or the phone Back-to-Settings button)
 * switch to a sidebar tab and reveal the sidebar without needing standalone index pages.
 */
import { createContext, useContext } from "react";
import type { SidebarTab } from "@/app/components/SidebarTabs";

export interface OpenSidebarTabOptions {
  /** Preserve the phone sidebar open across an immediate route navigation (such as `/teams` → `/chat/new`). */
  keepPhoneOpen?: boolean;
}

export interface SidebarControls {
  tab: SidebarTab;
  setTab: (tab: SidebarTab) => void;
  /** Switch to `tab` and ensure the sidebar is visible (expanded on desktop, open on phone). */
  openTab: (tab: SidebarTab, options?: OpenSidebarTabOptions) => void;
}

const SidebarControlsContext = createContext<SidebarControls | null>(null);

export const SidebarControlsProvider = SidebarControlsContext.Provider;

export function useSidebarControls(): SidebarControls | null {
  return useContext(SidebarControlsContext);
}
