/**
 * Mentioning a session (https://docs.octomerge.dev/platform/teams#mention-a-session):
 * a message names another conversation by its link on this r5d, which the
 * prompt editors and the transcript show as a chip (the owner's initial and
 * the session's name) and which the agent reads with r5dctl.
 *
 * - A teammate's session: `<origin>/t/<team>/s/<session>` (`teamSessionPath`),
 *   what the share dialog's Copy link gives.
 * - One of the user's own: `<origin>/b/<project>/<branch>/chat/<session>`, the
 *   chat's own address.
 * - In the transcript, also a session's ID on its own, as agents name
 *   the sessions they work with: its full ID, or its short ID, the first
 *   eight hex digits agents shorten it to (`d5b47412`). A chip once the
 *   reader's browser finds that it names a session they read, its text
 *   otherwise.
 *
 * The link carries no name or owner. Each reader's browser asks the server
 * what it may read of the session (`resolveSessionMentions`), so a chip shows
 * them only to someone who reads that session.
 */

const escape = (value: string) => value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/** A session ID as links carry it: a UUID for every session r5d creates. */
const SESSION_ID = "[A-Za-z0-9][A-Za-z0-9_-]{0,127}";
/** A team's URL segment (`TEAM_SLUG_PATTERN`). */
const TEAM_SLUG = "[a-z0-9](?:[a-z0-9-]{0,38}[a-z0-9])?";
/** One encoded path segment: a project ID, or a branch name with its slashes
 * as %2F. `encodeURIComponent` leaves `( ) ' ! * ~` of a name (`fix(ui)`), so
 * they belong to the segment; the `/chat/` after it ends the branch, and
 * whatever follows the session ID (a Markdown link's `)`) stays outside. */
const SEGMENT = "[^/\\s?#<>\\[\\]\"`]+";
/** Not followed by more of the URL (a longer path, a query or a fragment), nor by more of the ID. */
const END = "(?![A-Za-z0-9_\\-/?#])";

/** Links to sessions on `origin`, as matches of: team slug and session ID of a
 * team link (groups 1 and 2), or project, branch and session ID of a chat link
 * (groups 3, 4 and 5). */
export function sessionMentionPattern(origin: string): RegExp {
  return new RegExp(`${escape(origin)}(?:/t/(${TEAM_SLUG})/s/(${SESSION_ID})|/b/(${SEGMENT})/(${SEGMENT})/chat/(${SESSION_ID}))${END}`, "g");
}

export type SessionMentionLink = {
  /** The link as the text holds it. */
  text: string;
  index: number;
  sessionId: string;
  /** The team a team link names; null for a chat link. */
  teamSlug: string | null;
};

/**
 * The session links in `text`, in order. A link that is a Markdown link's
 * destination (`](…`), an autolink (`<…`) or part of a longer word is not a
 * mention: it stays an ordinary link.
 */
export function sessionMentionLinks(text: string, origin: string | null | undefined): SessionMentionLink[] {
  if (!origin || !text.includes(origin)) return [];
  const links: SessionMentionLink[] = [];
  for (const match of text.matchAll(sessionMentionPattern(origin))) {
    const index = match.index ?? 0;
    const before = text.slice(Math.max(0, index - 2), index);
    if (before.endsWith("](") || before.endsWith("<") || /[\p{L}\p{N}_/]$/u.test(before)) continue;
    const sessionId = match[2] ?? match[5];
    if (!sessionId) continue;
    links.push({ text: match[0], index, sessionId, teamSlug: match[1] ?? null });
  }
  return links;
}

/** A session's ID as r5d creates it, a lowercase UUID, or its short ID: the UUID's first eight hex digits. */
const SESSION_UUID_OR_SHORT = /[0-9a-f]{8}(?:-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})?/g;
const SHORT_SESSION_ID = /^[0-9a-f]{8}$/;

/**
 * Whether `id` is a session's short ID (`d5b47412`): the first eight hex
 * digits of its UUID, as agents shorten the IDs of the sessions they name.
 * It names the session whose ID starts with it and a hyphen.
 */
export function isShortSessionId(id: string): boolean {
  return SHORT_SESSION_ID.test(id);
}

/** Before an ID that is part of something longer: a word, a path, an address, a key or a scheme (`/<id>`, `id=<id>`, `urn:uuid:<id>`). */
const JOINED_BEFORE = /[\p{L}\p{N}_\-/\\.:=#?&%+~@$]/u;
/** After one: more of a word or a path, a fragment, or an extension, a port or a query (`<id>.md`, `<id>:3`, `<id>?x=1`),
 * and after a short ID the rest of a UUID or of a longer run of hex digits. A sentence's `.`, `:` or `?` after an ID ends
 * the sentence, not the ID. */
const JOINED_AFTER = /^(?:[\p{L}\p{N}_\-/\\#=&%+~@$]|[.:?][\p{L}\p{N}_])/u;

export type SessionIdMention = {
  /** The ID as the text holds it: a full ID, or a short one (`isShortSessionId`). */
  text: string;
  index: number;
};

/**
 * The session IDs `text` names on their own, in order, as agents name
 * the sessions they work with: full UUIDs (`4261d23f-c0e5-4f66-8682-1f71aca2cc59`)
 * and short IDs, their first eight hex digits (`4261d23f`). An ID that is part
 * of something longer, such as a link, a path, a file name, a key or a longer
 * run of hex digits (`…/chat/<id>`, `<id>.md`, `id=<id>`, a commit's
 * `4261d23f9`), is not one, and neither is a UUID's first group. Only the
 * server knows whether an ID names a session the reader reads: any other ID,
 * such as a project's or a commit's, stays text.
 */
export function sessionIdMentions(text: string): SessionIdMention[] {
  const mentions: SessionIdMention[] = [];
  for (const match of text.matchAll(SESSION_UUID_OR_SHORT)) {
    const index = match.index ?? 0;
    const end = index + match[0].length;
    if (JOINED_BEFORE.test(text.slice(Math.max(0, index - 1), index)) || JOINED_AFTER.test(text.slice(end, end + 2))) continue;
    mentions.push({ text: match[0], index });
  }
  return mentions;
}

/** The mention one link is, when the whole of `text` is one. */
export function parseSessionMentionLink(text: string, origin: string | null | undefined): SessionMentionLink | null {
  const [link] = sessionMentionLinks(text, origin);
  return link && link.index === 0 && link.text.length === text.length ? link : null;
}

export type SessionMentionSegment = { kind: "text"; text: string } | { kind: "session"; link: SessionMentionLink };

/** `text` as text and session links, in order; joining every segment's text gives `text` back. */
export function splitSessionMentions(text: string, origin: string | null | undefined): SessionMentionSegment[] {
  const segments: SessionMentionSegment[] = [];
  let last = 0;
  for (const link of sessionMentionLinks(text, origin)) {
    if (link.index > last) segments.push({ kind: "text", text: text.slice(last, link.index) });
    segments.push({ kind: "session", link });
    last = link.index + link.text.length;
  }
  if (last < text.length) segments.push({ kind: "text", text: text.slice(last) });
  return segments;
}

export type TranscriptMentionSegment = SessionMentionSegment | { kind: "sessionId"; mention: SessionIdMention };

/**
 * `text` as the transcript reads it: text, session links and the
 * session IDs it names on their own, in order; joining every segment's text
 * gives `text` back. The prompt editors make chips of links only
 * (`splitSessionMentions`), since an ID's chip waits for the server.
 */
export function splitTranscriptMentions(text: string, origin: string | null | undefined): TranscriptMentionSegment[] {
  const mentions: { index: number; length: number; segment: Exclude<TranscriptMentionSegment, { kind: "text" }> }[] = [
    ...sessionMentionLinks(text, origin).map((link) => ({ index: link.index, length: link.text.length, segment: { kind: "session" as const, link } })),
    ...sessionIdMentions(text).map((mention) => ({ index: mention.index, length: mention.text.length, segment: { kind: "sessionId" as const, mention } })),
  ].sort((left, right) => left.index - right.index);
  const segments: TranscriptMentionSegment[] = [];
  let last = 0;
  for (const { index, length, segment } of mentions) {
    if (index < last) continue;
    if (index > last) segments.push({ kind: "text", text: text.slice(last, index) });
    segments.push(segment);
    last = index + length;
  }
  if (last < text.length) segments.push({ kind: "text", text: text.slice(last) });
  return segments;
}

/** A chat's own address, where its owner opens it (`productChatSessionPath`). */
export function ownSessionPath(projectId: string, branchName: string, sessionId: string): string {
  return `/b/${encodeURIComponent(projectId)}/${encodeURIComponent(branchName)}/chat/${encodeURIComponent(sessionId)}`;
}
