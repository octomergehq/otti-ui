/**
 * The preview of a session a chip in a prompt editor mentions: a click
 * on the chip of one of the user's own sessions, in the composer or any other
 * prompt editor, opens it in the preview's dialog (`SessionPreview`, Latest's
 * preview without its sequence) over the page. The editor keeps its text,
 * caret and chips, and gets the focus back when the preview closes; Go to
 * session opens the chat instead. One preview at a time, for the whole app,
 * outside the editors' React trees, so that nothing in the dialog bubbles
 * into an editor or the composer around it.
 */
import { useCallback, useMemo, useState, type ReactNode } from "react";
import { useNavigate } from "@richie-router/react";
import { navigateToChatSession } from "@/app/chat/session-navigation";
import { refreshSessionMention } from "@/app/chat/session-mention-data";
import { SessionMentionPreviewContext, type OpenSessionMentionPreview, type PreviewableSessionMention } from "@/app/chat/session-mention-preview-context";
import { SessionPreview, type LatestPreviewChat } from "./latest-preview";

type Shown = { session: PreviewableSessionMention; restoreFocus: () => void };

/** The mentioned session as the preview's header reads it until its own lists hold the chat. */
function previewChat(session: PreviewableSessionMention): LatestPreviewChat {
  return {
    id: session.id,
    name: session.name,
    fixedMode: session.fixedMode ?? null,
    target: { type: "project", projectId: session.projectId, branchName: session.branchName },
    parentSessionId: session.parentSessionId,
    execution: session.execution,
    agentRunning: session.agentRunning,
    agentWaiting: session.agentWaiting,
    workItems: session.workItems,
    createdAt: session.createdAt,
    updatedAt: session.updatedAt,
  };
}

export function SessionMentionPreviewProvider({ activeSessionId, children }: {
  /** The user's own chat open on the page, if any. */
  activeSessionId?: string;
  children: ReactNode;
}) {
  const navigate = useNavigate();
  const [shown, setShown] = useState<Shown | null>(null);
  const open = useCallback<OpenSessionMentionPreview>((session, restoreFocus) => setShown({ session, restoreFocus }), []);
  const close = useCallback(() => setShown(null), []);
  const chat = useMemo(() => (shown ? previewChat(shown.session) : null), [shown]);
  return (
    <SessionMentionPreviewContext.Provider value={open}>
      {children}
      {shown && chat ? (
        <SessionPreview
          key={chat.id}
          chat={chat}
          activeSessionId={activeSessionId}
          restoreFocus={shown.restoreFocus}
          onOpenChat={(target, sessionId) => {
            setShown(null);
            navigateToChatSession(navigate, target, sessionId);
          }}
          onClose={close}
          onDeleted={(chatId) => {
            setShown(null);
            // Its chips say it can't be opened any more.
            refreshSessionMention(chatId);
          }}
        />
      ) : null}
    </SessionMentionPreviewContext.Provider>
  );
}
