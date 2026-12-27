/**
 * What the chat renders into its sidebar on a large desktop: the strip's tabs with their badges
 * (`ChatSidebarStrip`), and the open tab when it is one of the conversation's (Plan, Commands, Agents, Files, Usage,
 * Pinned) or a command's, with what they need from the chat: the plan it shows and whether its agent works, the composer's context
 * meter (`SessionContextMeterContext`, around this in `Chat`: the Usage tab's context and its badge read it) and its file
 * viewer (around this too, outside the composer's links: a file the Files tab opens shows in the File tab, as a link in a
 * message does). The Questions tab is the chat's open questions' own (open-questions.tsx), which keep its panel
 * mounted while another tab shows; the strip shows its count (`questions`). The page renders the sidebar itself and the
 * branch's tabs (`ChatSidebar`); this renders nothing below a large desktop, but on a phone, where the same tabs show in
 * the chat's modal while it is open (`ChatSidebarModal`). Agents opens a sub-agent's chat itself, in the app. A pinned
 * message shows in the transcript: beside the sidebar at once, and on a phone once the modal has gone from over it.
 *
 * A teammate's shared session (`reader`) renders the same tabs, read through the team: its page provides the meter
 * and the file viewer as the chat does.
 */
import { useCallback, useEffect, useMemo, useRef, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { api } from "@/api/client";
import type { GitButtonState } from "@/app/branch/branch-git";
import { getMobileChatHeaderSessionName } from "@/app/components/MobileChatHeader";
import type { SessionTarget } from "../../../../shared/session-target";
import { useChatAccess } from "../chat-access";
import { useChatModal, useChatTabs, useOptionalChatSidePanel } from "../chat-side-panel";
import { getChatSessionHref } from "../session-navigation";
import { showTranscriptItem, transcriptItemHref } from "../transcript-link";
import { AgentsTab } from "./agents-tab";
import { ChatSidebarDialogContext } from "./chat-sidebar-head";
import { ChatSidebarStrip } from "./chat-sidebar-strip";
import { CommandTab } from "./command-tab";
import { CommandsTab } from "./commands-tab";
import { FilesTab } from "./files-tab";
import { PinnedTab } from "./pinned-tab";
import { PlanTab } from "./plan-tab";
import { UsageTab } from "./usage-tab";
import type { QuestionsBadge } from "./types";
import { readerFileSource } from "@/lib/worker-file-cache";

/** The chat's name as its header shows it, from the same lists (one of its own, its recent conversations). */
function useChatName(sessionId: string, target: SessionTarget, enabled: boolean) {
  const projectId = target.type === "project" ? target.projectId : undefined;
  const projectChats = api.getProjectChats.useQuery({
    queryKey: ["getProjectChats", projectId ?? ""],
    queryData: { params: { id: projectId ?? "" } },
    enabled: enabled && !!projectId,
  });
  const workspaceChats = api.getWorkspaceSessions.useQuery({ queryKey: ["getWorkspaceSessions"], queryData: {}, enabled: enabled && !projectId });
  const recentChats = api.getRecentChats.useQuery({ queryKey: ["getRecentChats", 50], queryData: { query: { limit: 50 } }, enabled });
  const listed = projectId ? projectChats.data?.payload : workspaceChats.data?.payload;
  const recent = recentChats.data?.payload;
  return useMemo(() => {
    const row = [...(listed ?? []), ...(recent ?? [])].find((candidate) => candidate.id === sessionId);
    return { name: row?.name ?? null, displayName: getMobileChatHeaderSessionName(row) };
  }, [listed, recent, sessionId]);
}

/** A teammate reading a shared session through its team: the chat's name as the team reads it, and the owner's name
 * (null when the owner reads their own session through the team), for the Files tab; the Git badge's state. */
export type ChatSidebarReader = { team: string; displayName: string; ownerName: string | null; git: GitButtonState | null };

export function ChatSidebarTabs({
  sessionId,
  target,
  planPath,
  agentRunning,
  questions = null,
  reader = null,
}: {
  sessionId: string;
  target: SessionTarget;
  planPath: string | null;
  agentRunning: boolean;
  /** The agent's open questions, for Questions in the strip; null while it asks nothing. */
  questions?: QuestionsBadge;
  reader?: ChatSidebarReader | null;
}) {
  const openPanel = useOptionalChatSidePanel()?.openPanel;
  const sidebar = useChatTabs();
  const modal = useChatModal();
  // In the modal a tab's head has Close and the way back, as the modal has no head of its own.
  const frame = useMemo(() => (modal ? { close: modal.close, back: modal.back, untitled: true } : null), [modal]);
  const team = reader?.team ?? null;
  const own = useChatName(sessionId, target, sidebar !== null && !(modal && !modal.open) && team === null);
  const displayName = reader?.displayName ?? own.displayName;
  const name = own.name;
  const ownerName = reader?.ownerName ?? null;
  const projectId = target.type === "project" ? target.projectId : undefined;
  const branchName = target.type === "project" ? target.branchName : undefined;
  const openCommand = useCallback((runId: string) => openPanel?.("command", { run: runId }), [openPanel]);
  const access = useChatAccess();
  const pinnedHref = useCallback((itemId: string) => transcriptItemHref(window.location.origin, access, { sessionId, projectId, branchName }, itemId), [access, branchName, projectId, sessionId]);
  // On a phone the message shows once the modal is closed: it would come into view, and pulse, under it.
  const shownAfterModal = useRef<string | null>(null);
  const modalOpen = modal?.open ?? false;
  const closeModal = modal?.close;
  const showPinned = useCallback(
    (itemId: string) => {
      if (!modalOpen) return showTranscriptItem(itemId);
      shownAfterModal.current = itemId;
      closeModal?.();
    },
    [closeModal, modalOpen],
  );
  useEffect(() => {
    if (modalOpen || !shownAfterModal.current) return;
    showTranscriptItem(shownAfterModal.current);
    shownAfterModal.current = null;
  }, [modalOpen]);
  const closeCommand = sidebar?.closeTab;
  const onCloseCommand = useCallback(() => closeCommand?.("command"), [closeCommand]);
  const files = useMemo(
    () =>
      team !== null
        ? readerFileSource(team, ownerName)
        : {
            kind: "owner" as const,
            chatHref: getChatSessionHref(target, sessionId),
            share: { kind: "session" as const, sessionId, projectId: target.type === "project" ? target.projectId : null, branchName: target.type === "project" ? target.branchName : null, name },
          },
    [name, ownerName, sessionId, target, team],
  );
  if (!sidebar) return null;

  let content: ReactNode = null;
  if (!sidebar.folded && sidebar.tabPanel) {
    switch (sidebar.tab) {
      case "plan":
        content = <PlanTab sessionId={sessionId} team={team} planPath={planPath} agentRunning={agentRunning} />;
        break;
      case "commands":
        content = <CommandsTab sessionId={sessionId} team={team} onOpenCommand={openCommand} />;
        break;
      case "agents":
        content = <AgentsTab sessionId={sessionId} team={team} />;
        break;
      case "files":
        content = <FilesTab sessionId={sessionId} displayName={displayName} reader={files} />;
        break;
      case "usage":
        content = <UsageTab sessionId={sessionId} displayName={displayName} team={team} />;
        break;
      case "pinned":
        content = <PinnedTab sessionId={sessionId} pins={sidebar.pins} hrefOf={pinnedHref} onShow={showPinned} />;
        break;
      case "command":
        content = sidebar.command ? <CommandTab key={sidebar.command} sessionId={sessionId} team={team} runId={sidebar.command} onClose={onCloseCommand} /> : null;
        break;
    }
  }

  return (
    <>
      {sidebar.strip
        ? createPortal(
            <ChatSidebarStrip
              sidebar={sidebar}
              bar={modal !== null}
              sessionId={sessionId}
              team={team}
              teamGit={reader?.git ?? null}
              projectId={projectId}
              branchName={branchName}
              planPath={planPath}
              agentRunning={agentRunning}
              questions={questions}
            />,
            sidebar.strip,
          )
        : null}
      {content && sidebar.tabPanel ? createPortal(<ChatSidebarDialogContext.Provider value={frame}>{content}</ChatSidebarDialogContext.Provider>, sidebar.tabPanel) : null}
    </>
  );
}
