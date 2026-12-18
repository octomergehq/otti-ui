/**
 * A link into a chat's transcript: one of its items (a message, an answer, a notice, an agent's step: its ID), a tool
 * call (its ID) or a search match by its conversation node (its ID), as `?item=<id>`, `?call=<toolCallId>` or
 * `?match=<nodeId>` in the chat's address (not `node`, which a file's place in the side panel takes). The chat brings
 * it to the top of the view with the rail's pulse, the work that folds it opened (src/app/chat/transcript-link.ts); a
 * match is first looked up as the item that shows its node (`GET .../nodes/:nodeId`). The session table's timeline
 * links what started a run there, and a wait's call ("The Timeline"); the search page its
 * matches, by node where only the node is known (a history in cold
 * storage when it was searched); a message's Copy reference copies its item's link (src/app/chat/transcript-link.ts),
 * which otti's conversation commands that take a node read alone (packages/r5d-api/src/session-links.ts).
 */
export const TRANSCRIPT_LINK_KINDS = ["item", "call", "match"] as const;
export type TranscriptLinkKind = (typeof TRANSCRIPT_LINK_KINDS)[number];
export type TranscriptLink = { kind: TranscriptLinkKind; id: string };

/** Longer than any item or call ID the runtime makes; a longer value is no link. */
export const TRANSCRIPT_LINK_ID_MAX_LENGTH = 300;

/** The link an address's query (`?item=…`, `?call=…`, `?match=…`) names; null for none. */
export function readTranscriptLink(search: string): TranscriptLink | null {
  const params = new URLSearchParams(search);
  for (const kind of TRANSCRIPT_LINK_KINDS) {
    const id = params.get(kind)?.trim();
    if (id && id.length <= TRANSCRIPT_LINK_ID_MAX_LENGTH) return { kind, id };
  }
  return null;
}

/** A link's parameter, as a route's `search` takes it. */
export function transcriptLinkSearch(link: TranscriptLink): Record<string, string> {
  return { [link.kind]: link.id };
}
