/**
 * A session chip in a prompt editor opens the session it mentions in the
 * preview's dialog (`SessionMentionPreviewProvider`), over the page and
 * its composer, which keep their text, caret and chips. This module is the
 * chip's side alone, so that the editors don't import the preview (whose
 * transcript renders message editors in turn).
 */
import { createContext, useContext } from "react";
import type { SessionMention } from "./session-mention-data";

/** A mentioned session the preview shows: one of the reader's own, with its project. */
export type PreviewableSessionMention = SessionMention & { own: true; projectId: string; branchName: string };

/**
 * Open the preview of `session`. `restoreFocus` runs when it closes, unless
 * it opened a chat (Go to session), whose page takes the focus.
 */
export type OpenSessionMentionPreview = (session: PreviewableSessionMention, restoreFocus: () => void) => void;

export const SessionMentionPreviewContext = createContext<OpenSessionMentionPreview | null>(null);

/** How a chip opens its session's preview; null where nothing shows one. */
export function useSessionMentionPreview(): OpenSessionMentionPreview | null {
  return useContext(SessionMentionPreviewContext);
}

/**
 * Whether a chip opens its session's preview: the reader's own sessions, the
 * preview being the owner's view (Latest's, on the owner's routes). A
 * teammate's session, which the reader reads on its team's page, and a
 * session the reader can't read, open none.
 */
export function isPreviewableSessionMention(session: SessionMention | null): session is PreviewableSessionMention {
  return !!session?.own && !!session.projectId && !!session.branchName;
}
