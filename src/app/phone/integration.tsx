/**
 * The web app's side of the iPhone app: what it starts with, and what it does when the app asks (a tapped
 * notification opens its conversation).
 */
import { useEffect } from "react";
import { useRouter } from "@richie-router/react";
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

/** Follows the app's events while the web app runs inside it. Renders nothing. */
export function PhoneIntegration() {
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
  return null;
}
