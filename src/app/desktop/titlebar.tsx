/**
 * The window's title bar inside the desktop app. On macOS the app hides its title bar: the traffic lights sit over the
 * page, 16 px from the left and centred in its 48 px headers, and the page's header strips move the window.
 * titlebar.css leaves the traffic lights room and marks those strips, on the elements the top bar (ProductNavbar)
 * and the sidebar mark (Sidebar.tsx): the open sidebar has a strip above it, with the button that hides it; hidden, it
 * is a rail as wide as the traffic lights need; a phone's layout starts its head after them. Everywhere else (a browser,
 * Windows, Linux) nothing changes: the attributes are left out and the rules apply only under `html.otti-desktop-darwin`.
 */
import "./titlebar.css";
import { inDesktop } from "./bridge";
import { useDesktopInfo } from "./state";

/** Whether the window has macOS's hidden title bar: the app's platform, or the user agent's until the app answers. */
export function useMacTitlebar(): boolean {
  const info = useDesktopInfo();
  if (!inDesktop) return false;
  return info ? info.platform === "darwin" : /Macintosh|Mac OS X/.test(navigator.userAgent);
}
