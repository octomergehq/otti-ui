/**
 * Where a search result opens: the user's own chat (in its project's branch, or Chats), or a teammate's session on its
 * team's page; at a match where the result names its place in the transcript (`?item=`/`?call=`, shared/transcript-link.ts),
 * which the chat brings to the top of the view.
 */
import { APP_ROUTE_PATHS } from "@/app/route-paths";
import { transcriptLinkSearch, type TranscriptLink } from "../../../shared/transcript-link";

/** A session as the search page links it: a teammate's has its team, the user's own its project and branch (none in Chats). */
export type SearchSessionPlace = {
  id: string;
  projectId: string | null;
  branchName: string | null;
  shared: { teamSlug: string } | null;
};

/** The `Link` that opens a session, at `link` in its transcript when there is one. */
export function sessionLinkProps(place: SearchSessionPlace, link: TranscriptLink | null = null) {
  const search = link ? transcriptLinkSearch(link) : undefined;
  if (place.shared) return { to: APP_ROUTE_PATHS.teamSession, params: { team: place.shared.teamSlug, sessionId: place.id }, search } as const;
  if (place.projectId && place.branchName)
    return { to: APP_ROUTE_PATHS.branchChat, params: { projectId: place.projectId, branchName: place.branchName, sessionId: place.id }, search } as const;
  return { to: APP_ROUTE_PATHS.workspaceChat, params: { sessionId: place.id }, search } as const;
}
