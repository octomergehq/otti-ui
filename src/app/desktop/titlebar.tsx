/**
 * The window's title bar inside Otti Desktop. On macOS the app hides its title bar: the traffic lights sit over the
 * page, 16 px from the left and centred in its 48 px headers, and the page's header strips move the window.
 * titlebar.css leaves the traffic lights room and marks those strips, on the elements the top bar (ProductNavbar)
 * and the sidebar mark with the attributes below. Everywhere else (a browser, Windows, Linux) nothing changes: the
 * attributes are left out and the rules apply only under `html.otti-desktop-darwin`.
 */
import "./titlebar.css";
import { MIN_SIDEBAR_WIDTH } from "@/app/components/sidebar-width";
import { inDesktop } from "./bridge";
import { useDesktopInfo } from "./state";

/** Where a header's content starts on macOS, after the traffic lights: titlebar.css's `--desktop-traffic-lights`. */
export const TRAFFIC_LIGHTS_INSET = 80;

/** The sidebar's tab bar pads its start by 6 px; beside the traffic lights it pads this much more. */
const SIDEBAR_BAR_EXTRA = TRAFFIC_LIGHTS_INSET - 6;

/** Whether the window has macOS's hidden title bar: the app's platform, or the user agent's until the app answers. */
export function useMacTitlebar(): boolean {
  const info = useDesktopInfo();
  if (!inDesktop) return false;
  return info ? info.platform === "darwin" : /Macintosh|Mac OS X/.test(navigator.userAgent);
}

/**
 * How the open sidebar leaves the traffic lights room: its tab bar starts after them ("inline") where the column has
 * room for all of the bar's buttons beside them (a phone's layout always has), else a strip of its own above the bar
 * holds them ("strip"); null outside the desktop app on macOS. `barRoom`: what the bar takes besides it, the promoted
 * page links' room.
 */
export function sidebarTitlebar(mac: boolean, phone: boolean, width: number): { mode: "inline" | "strip"; barRoom: number } | null {
  if (!mac) return null;
  // At MIN_SIDEBAR_WIDTH the bar's buttons just fit with its usual padding.
  if (phone || width >= MIN_SIDEBAR_WIDTH + SIDEBAR_BAR_EXTRA) return { mode: "inline", barRoom: SIDEBAR_BAR_EXTRA };
  return { mode: "strip", barRoom: 0 };
}
