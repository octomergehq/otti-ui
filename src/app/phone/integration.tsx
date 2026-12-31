/**
 * The web app's side of the iPhone app: what it starts with, what it does when the app asks (a tapped notification opens
 * its conversation), and whose the swipe from the screen's edge is.
 */
import { useEffect } from "react";
import { useRouter } from "@richie-router/react";
import { useEntryMark, usePullsSidebar } from "@/app/navigation/use-app-history";
import { phone, type PhoneEvent } from "./bridge";

/** Before the first render, inside the iPhone app only: marks the page for the app's web view. */
export function startPhoneIntegration(): void {
  if (!phone) return;
  document.documentElement.classList.add("otti-phone");
}

/** A path of this server that a notification names, else null: the app sends only its own server's paths, and a
 * path that leaves it (`//host`, a scheme) is ignored. */
function serverPath(path: string): string | null {
  try {
    const url = new URL(path, window.location.origin);
    return url.origin === window.location.origin ? `${url.pathname}${url.search}${url.hash}` : null;
  } catch {
    return null;
  }
}

/** Follows the app's events while the web app runs inside it, and keeps the swipe from the screen's edge where it leads to
 * the sidebar. `sidebar`: the page has the sidebar. Renders nothing. */
export function PhoneIntegration({ sidebar = false }: { sidebar?: boolean }) {
  const router = useRouter();
  useEffect(() => {
    if (!phone) return;
    return phone.on((event: PhoneEvent) => {
      if (event.type !== "navigate") return;
      const path = serverPath(event.path);
      if (!path) return;
      router.history.push(path);
      window.dispatchEvent(new PopStateEvent("popstate"));
    });
  }, [router]);
  // Where the swipe leads to the sidebar the page follows it (sidebar/sidebar-edge.tsx). From the first page the web view
  // would take it to an earlier document, such as the sign-in's, on any width.
  const first = useEntryMark().step === 0;
  const pulls = usePullsSidebar();
  const keeps = sidebar && (first || pulls);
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
  return null;
}
