/** A mention starts at a text boundary, never inside an email address. */
export function projectMentionAtCursor(value: string, start: number, end = start) {
  if (start !== end) return null;
  const match = /(?:^|[\s(])@([^\s@]*)$/.exec(value.slice(0, start));
  return match ? { start: start - match[1]!.length - 1, end: start, query: match[1]! } : null;
}

export function replaceProjectMention(value: string, range: { start: number; end: number }, reference: string, complete: boolean) {
  // Replace the rest of the token when completing from its middle as well.
  const tail = value.slice(range.end).match(/^[^\s)]*/)?.[0].length ?? 0;
  const text = `@${reference}${complete ? " " : ""}`;
  return { value: value.slice(0, range.start) + text + value.slice(range.end + tail), cursor: range.start + text.length };
}

const NOT_WORD = /[^\p{L}\p{M}\p{N}]+/gu;
/** Words as search reads them (`normalizeSearchText`): lowercased, every run of other characters one space. */
const words = (text: string) => text.normalize("NFKC").toLowerCase().replace(NOT_WORD, " ").trim().split(" ").filter(Boolean);

/**
 * Whether a session answers `@query`, as the server matches it
 * (`searchSessionMentions`): its name holds every word of the query, or its
 * ID starts with it (six or more hex digits) or is it. An empty query
 * matches every session.
 */
export function sessionMatchesMentionQuery(session: { id: string; name: string | null }, query: string): boolean {
  const trimmed = query.trim();
  if (!trimmed) return true;
  const wanted = words(trimmed);
  const name = session.name ? words(session.name).join(" ") : "";
  if (wanted.length && wanted.every((word) => name.includes(word))) return true;
  return /^[0-9a-f][0-9a-f-]{5,}$/i.test(trimmed) ? session.id.toLowerCase().startsWith(trimmed.toLowerCase()) : session.id === trimmed;
}
