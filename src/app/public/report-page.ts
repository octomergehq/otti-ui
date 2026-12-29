import { publicSessionPath } from "../../../shared/public-sessions";

/** A mail to `address` about a published chat, in the person's own mail app: its page's link, and room for `ask`. Nothing
 * about them is sent before they send it. */
function pageMail(address: string, sessionId: string, subject: string, ask: string): string {
  const page = `${window.location.origin}${publicSessionPath(sessionId)}`;
  const query = [
    ["subject", subject],
    ["body", `${page}\n\n${ask}\n`],
  ].map(([name, value]) => `${name}=${encodeURIComponent(value!)}`);
  return `mailto:${address}?${query.join("&")}`;
}

/** A reader says what is wrong with a published page. */
export const reportPageHref = (address: string, sessionId: string) => pageMail(address, sessionId, "Report a published page", "What is wrong with this page:");

/** Its owner says why it shouldn't have been taken off the web. */
export const objectToRemovalHref = (address: string, sessionId: string) => pageMail(address, sessionId, "My published page was taken off the web", "Why it should be allowed again:");
