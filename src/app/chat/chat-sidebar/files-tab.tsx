/**
 * Files: the conversation's files (what its messages linked, its attachments, downloads and artifacts), then the
 * images its model saw: today's Files view (conversation-files.tsx), kept open in the sidebar.
 * Its head counts the files and reads both lists again; its rows keep the view's behaviour, the owner's sharing marks
 * and choices included, and a teammate's list holds what they may open.
 *
 * A file opens where a click on its link in the chat opens it (design, "Files and commands opened from the chat"):
 * inside the chat, in the chat's own file viewer, which shows it in the sidebar's File tab. Rendered outside a chat's
 * viewer, the tab brings one of its own, as the Files dialog does.
 */
import { RefreshCw } from "lucide-react";
import { Button } from "@/components/ui/button";
import { PANEL_HEAD_BUTTON } from "@/app/chat/panel-head";
import { ConversationFilesPanelBody, ConversationFilesViewer, useConversationFilesPanel, type FilesReader } from "../conversation-files";
import { useRecordedFilePreview } from "../worker-file-viewer";
import { ChatSidebarBody, ChatSidebarHead } from "./chat-sidebar-head";

export type FilesTabProps = {
  sessionId: string;
  displayName: string;
  /** The owner (with the chat's address) or a teammate reading through a team, as today's Files view takes it. */
  reader: FilesReader;
};

export function FilesTab(props: FilesTabProps) {
  // The chat's file viewer, when the tab is rendered inside the chat: its files open there, in the File tab.
  const inViewer = useRecordedFilePreview() !== null;
  if (inViewer) return <FilesTabContent {...props} />;
  return (
    <ConversationFilesViewer sessionId={props.sessionId} reader={props.reader}>
      <FilesTabContent {...props} />
    </ConversationFilesViewer>
  );
}

function FilesTabContent({ sessionId, displayName, reader }: FilesTabProps) {
  const panel = useConversationFilesPanel(sessionId, reader);
  return (
    <>
      <ChatSidebarHead
        title="Files"
        meta={
          panel.count ? (
            <>
              <span aria-hidden="true">{panel.count.text}</span>
              <span className="sr-only">{panel.count.label}</span>
            </>
          ) : null
        }
        actions={
          <Button
            variant="ghost"
            size="icon"
            className={PANEL_HEAD_BUTTON}
            disabled={panel.refreshing}
            onClick={panel.refresh}
            aria-label={`Refresh the files of ${displayName}`}
            title="Refresh"
          >
            <RefreshCw className={panel.refreshing ? "animate-spin motion-reduce:animate-none" : undefined} aria-hidden="true" />
          </Button>
        }
      />
      <ChatSidebarBody>
        <ConversationFilesPanelBody panel={panel} reader={reader} />
      </ChatSidebarBody>
    </>
  );
}
