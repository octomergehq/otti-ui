/**
 * Conversations published to the web (https://docs.octomerge.dev/platform/publish-chats): the paths the server, the
 * web app and otti share.
 *
 * A published conversation's page is `/p/<sessionId>`, which anyone with the link reads without signing in; its reads
 * are under `/api/public/sessions/<sessionId>`, and its transcript as text, for another agent to read, is
 * `/p/<sessionId>.txt`.
 */

import { teamSessionPath } from "./teams";

/** The page of a published conversation (or of a subagent its publication covers). */
export function publicSessionPath(sessionId: string): string {
  return `/p/${encodeURIComponent(sessionId)}`;
}

/** A published conversation's transcript as text, which anyone with the link reads: what another agent reads of it,
 * with curl or its web fetch. The page answers it too, to a request that prefers Markdown or plain text to HTML. */
export function publicSessionTextPath(sessionId: string): string {
  return `${publicSessionPath(sessionId)}.txt`;
}

const decodedSegment = (segment: string | undefined): string | null => {
  if (!segment) return null;
  try {
    return decodeURIComponent(segment);
  } catch {
    return null;
  }
};

/** The session a published conversation's text path names (`/p/<id>.txt`), or null for any other path. */
export function publicSessionTextId(pathname: string): string | null {
  return decodedSegment(/^\/p\/([^/]+)\.txt$/.exec(pathname)?.[1]);
}

/** The base path of a published conversation's reads, as the chat's transport takes a base path. */
export const PUBLIC_SESSIONS_BASE_PATH = "/api/public/sessions";

/**
 * The team a published conversation is read "through" in the web app. A publication shows what a team member sees, except
 * its owner's instructions (the system prompt, which the server leaves out), so the published chat's page is drawn by the
 * same components as a teammate's shared session, which read it by a team:
 * they read it by this one, and each read and link of theirs maps it to the public routes (`/api/public/sessions/…`,
 * the twins of a team's `/api/teams/<team>/sessions/…`) and pages (`/p/<id>`). No team's slug can be it: a slug is
 * lowercase letters, digits and hyphens (TEAM_SLUG_PATTERN).
 */
export const PUBLIC_READ_TEAM = "~public";
/** Whether a reader's team is a published conversation's (`PUBLIC_READ_TEAM`). */
export const isPublicReadTeam = (team: string | null | undefined): boolean => team === PUBLIC_READ_TEAM;
/** A session's page for its reader: its team page (`/t/<team>/s/<id>`), or its public page for `PUBLIC_READ_TEAM`. */
export function readerSessionPath(team: string, sessionId: string): string {
  return isPublicReadTeam(team) ? publicSessionPath(sessionId) : teamSessionPath(team, sessionId);
}

/** Whether a path is a published conversation's page: the web app shows it to anyone, signed in or not. */
export const PUBLIC_SESSION_PAGE_PATTERN = /^\/p\/[^/]+\/?$/;
export function isPublicSessionPagePath(pathname: string): boolean {
  return PUBLIC_SESSION_PAGE_PATTERN.test(pathname);
}

/** The session a published conversation's page names (`/p/<id>`), or null for any other path. */
export function publicSessionPageId(pathname: string): string | null {
  return isPublicSessionPagePath(pathname) ? decodedSegment(pathname.split("/")[2]) : null;
}

/** The session ID a link names, of any of the forms a conversation's link takes on a server (otti reads any of
 * them): a published conversation's page (`/p/<id>`), a team's page of a shared session
 * (`/t/<team>/s/<id>`, with the team), the owner's chat (`/b/<project>/<branch>/chat/<id>`, `/workspace/chat/<id>`),
 * and a file's page after one of them (`…/file`). Null for anything else. A bare ID is returned as it is. */
export { sessionLinkTarget } from "@ricsam/r5d-api/session-links";
