import { publicSessionPath } from "../../../shared/public-sessions";

/** A mail to `address` about a published chat, in the reader's own mail app: its page's link, and room to say what is
 * wrong. Nothing about the reader is sent before they send it. */
export function reportPageHref(address: string, sessionId: string): string {
  const page = `${window.location.origin}${publicSessionPath(sessionId)}`;
  const query = [
    ["subject", "Report a published page"],
    ["body", `${page}\n\nWhat is wrong with this page:\n`],
  ].map(([name, value]) => `${name}=${encodeURIComponent(value!)}`);
  return `mailto:${address}?${query.join("&")}`;
}
