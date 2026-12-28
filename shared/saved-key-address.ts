/**
 * A saved key or token is sent only to the origin it was saved for: the same scheme, host and port. Another path there
 * is fine. Whoever gives a model connection or an MCP server another address enters the key again. Otherwise a request
 * that may change the address, but is never shown the key, could have it sent to an address of its own.
 */

/** The origin of an address, or null for text that isn't one. */
export function addressOrigin(address: string | null | undefined): string | null {
  try {
    const { origin } = new URL(String(address ?? "").trim());
    return origin === "null" ? null : origin;
  } catch {
    return null;
  }
}

/** Null while a key saved for `saved` may go to `next`. Otherwise what the key stays with, as the texts below name it. */
export function savedKeyStaysWith(saved: string | null | undefined, next: string | null | undefined): string | null {
  const own = addressOrigin(saved);
  return own !== null && own === addressOrigin(next) ? null : (own ?? "the address it was saved for");
}

const listed = (names: readonly string[]) => (names.length < 2 ? names.join("") : `${names.slice(0, -1).join(", ")} and ${names.at(-1)}`);

/** Why saved headers have to be entered again. */
export const enterHeadersAgain = (names: readonly string[], staysWith: string) =>
  `Enter ${listed(names)} again: ${names.length === 1 ? "the saved value is" : "the saved values are"} only sent to ${staysWith}.`;

/** Why a saved bearer token has to be entered again. */
export const enterTokenAgain = (staysWith: string) => `Enter the token again: the saved one is only sent to ${staysWith}.`;
