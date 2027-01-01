/**
 * The one chat menu: on every session row of the sidebar's list, in the chat's
 * header and in Latest's preview. Rename, Pin, Mark as unread/read, Move to Done (D; Bring back for one that is there) and Archive chat
 * (E), a main session's with its sub-agents, Preview, Details (what a row leaves out of its session, on the rows of the sidebar, the branch
 * page and the team page: `SessionDetails.tsx`), Sub-agents (n) (a wide
 * submenu, on a phone the Agents dialog: `subagent-list.tsx`), Compact context…, Fork chat, New chat in same
 * branch (New Chat with the chat's project and branch chosen), Detach from parent… (subagents), Copy link (the chat's
 * own address), Commands… (the chat's commands, running and the last finished,
 * in the header and the preview), Usage & cost…, View
 * text, Files… (the conversation's files and the images its model saw) and Mute chat (a main session's, with its
 * sub-agents); on a row of the list also its branch's group (`useBranchMenu`:
 * Code, Git, Shell, Share…, Archive branch…, Delete branch…), then Delete chat…. A row's menu is a sheet on a phone
 * (`RowMenu`). A workspace chat has no branch, so no branch's group; its Share… shares the session alone. It acts on its one session:
 * several at once are the session table's (All chats). It is the menu of the user's own sessions: a teammate's
 * shared session has its own (`TeammateSessionMenu`), without what would prompt or change it.
 *
 * An archived session's menu has Unarchive chat in Archive chat's place, on the same key, and leaves
 * out what would change or prompt it: Pin, Mark as unread, Move to Done, Preview, Compact context…, New chat in same branch,
 * Detach from parent…, Share…, Mute chat and its branch's group. Fork chat stays: a fork is a
 * conversation of its own.
 *
 * A chat on a team's own workers has it for every member, without Share… and Mute chat, which is one
 * person's; Delete chat… is its starter's and the team's admins'.
 *
 * On a phone the top bar shows only the way back, the chat's name, project and branch, the button that opens the chat's
 * modal and this menu: its menu (`phone`) also holds the bar's details and says under Share… who can read the chat, and
 * leaves out what the modal's tabs hold (`modal`: Commands…, Usage & cost…, Files…, Sub-agents (n)).
 *
 * While the chat has pinned messages, its header's menu has Pinned messages… before Search chat (`pinned`): on a
 * phone too, where it opens the modal at them, and not beside the sidebar, whose Pinned they are.
 *
 * On a large desktop the header's menu (`sidebar`) keeps the verbs and
 * Mute chat: what is watched rather than done moves beside what it acts on, in the chat's sidebar (Usage &
 * cost… to Usage, Files… to Files, Commands… to Commands) and New chat in same branch is the header's New chat.
 * Compact context… is a verb and stays, though Usage has it too, as Compact now… beside the context it shrinks. Its
 * groups: the conversation (Rename to Archive chat, Detach from parent…, Copy link, Share…), Mute chat, the
 * transcript (Compact context…, Fork chat, Search chat, Expand all tool work, View text), the branch,
 * Delete chat….
 */
import { useEffect, useRef, useState, type ReactNode } from "react";
import { useNavigate } from "@richie-router/react";
import {
  Archive,
  ArchiveRestore,
  ArrowUpRight,
  Check,
  CheckCheck,
  EllipsisVertical,
  FileText,
  Files,
  GitBranch,
  Link as LinkIcon,
  ListChevronsUpDown,
  Loader2,
  Mail,
  MailOpen,
  MoreHorizontal,
  PenLine,
  Plus,
  Pin,
  PinOff,
  ScanEye,
  Search,
  Share2,
  Users,
  Trash2,
  Undo2,
  Unlink,
  X,
} from "lucide-react";
import { api, isErrorResponse, queryClient } from "@/api/client";
import { apiErrorMessage } from "@/api/api-error";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { cn } from "@/lib/utils";
import { APP_ROUTE_PATHS } from "@/app/route-paths";
import { getChatSessionHref, getChatSessionTextHref, navigateToChatSession } from "@/app/chat/session-navigation";
import { useOpenNewChat } from "@/app/chat/new-chat-selection";
import { chatSessionQueryKey } from "@/app/chat/chat-session-registry";
import { deleteChat } from "@/app/chat/deleted-chats";
import { useChatTeam } from "@/app/project/project-team";
import { accountOf, AccountScope, useAccount, type AccountTeam } from "@/app/account-scope";
import { ShareDialog, invalidateShares, listOf, useTargetShares } from "@/app/teams/share-dialog";
import { copySessionLink } from "@/app/teams/team-session-actions";
import { ConversationFilesDialog } from "@/app/chat/conversation-files";
import { SessionUsageDialog, SessionUsageMenuItem } from "@/app/usage/SessionUsageDialog";
import { AgentsDialog } from "@/app/chat/chat-sidebar/agents-tab";
import { ChatCommandsDialog, CommandsMenuItem } from "@/app/chat/running-processes-dialog";
import { PinnedDialog, PinnedMenuItem, type PinnedTabProps } from "@/app/chat/chat-sidebar/pinned-tab";
import { showTranscriptItem } from "@/app/chat/transcript-link";
import { CHAT_WINDOW_QUERY } from "../../../shared/chat-window";
import type { SessionTarget } from "../../../shared/session-target";
import { useChatAttention } from "./chat-attention";
import { useExpandAllToolWork } from "@/app/chat/chat-expansion-state";
import { useChatSearchControl } from "@/app/chat/chat-search-state";
import { ChatMuteMenuItem } from "./ChatMuteMenuItem";
import { useSidebarPins } from "./sidebar-pins";
import type { SessionExecutionRow } from "./SessionExecutionIndicator";
import { sessionExecutionOf, type SessionExecutionWire } from "../../../shared/session-execution";
import type { SubagentLocation } from "./session-family";
import { SubagentsMenuSub } from "./subagent-list";
import { sessionFamilyHref } from "@/app/sessions/table-link";
import { isWorkspaceRemediationMode, remediationChatDeletionRefusal } from "../../../shared/workspace-remediation";
import { useWorkspaceRemediations } from "@/app/workspace-remediation";
import { searchConversationShortcut } from "@/app/chat/chat-sidebar/shortcuts";
import { MenuItem, MenuSeparator, RowMenu } from "@/app/sidebar/menu";
import { leavePage } from "@/app/navigation/app-history";
import { useSidebarLayout } from "@/app/components/use-sidebar-layout";
import { useBranchMenu, type BranchMenuFacts, type BranchMenuTarget } from "@/app/sidebar/BranchMenu";
import { CompactContextDialog, CompactContextMenuItem } from "./compact-context";
import { UNKNOWN_BRANCH_ROW, type BranchRowState } from "@/app/sidebar/branch-state";
import { HOVER_BUTTON } from "@/app/sidebar/row-parts";
import { subagentsSummary } from "@/app/sidebar/subagent-tree";
import { PRODUCT_NAME } from "@/app/product-name";
import { useSessionArchive } from "@/app/archive/session-archive";
import { doneNow, folderOfChatNow } from "@/app/folders/folders";
import { bringChatsBack, moveChatsToDone } from "@/app/todos/done-chats";
import { ChatFolderMenu } from "@/app/folders/MoveToFolder";
import { coarsePointer } from "@/app/takeover/device";
import type { SessionArchiveView } from "@/app/archive/session-archive-model";
import { teamPath } from "../../../shared/teams";

export type ChatMenuChat = {
  id: string;
  name: string | null;
  fixedMode?: string | null;
  target: SessionTarget;
  parentSessionId?: string | null;
  /** The parent chat's name, when the caller knows it: Detach from parent… names it. */
  parentName?: string | null;
  /** Its conversation's archive: the menu offers Unarchive chat instead of Archive. */
  archive?: SessionArchiveView | null;
  /** One of a team's own: whether the user may delete it, as the one who started it or an admin of the team. */
  teamChat?: { deletable: boolean } | null;
  /** It is done, where the caller knows it: the menu offers Bring back. The sidebar's list is asked too. */
  done?: boolean;
  /** What its list says of it: a chat whose first message is on its way is neither deleted nor archived. */
  execution?: SessionExecutionWire | null;
};

/** The phone's top bar menu; MobileChatHeader builds it. */
export type PhoneChatMenu = {
  /** The parent chat, subagents, work items, Git and Shell, as menu items. */
  details?: ReactNode;
  /** Who can read the chat, shown under Share…. */
  sharing?: string;
};

/** A sub-agent of the session, as Sub-agents (n) lists it: every one at any depth, finished ones included, each
 * `depth` levels under the sessions the chat started itself (0), and where it works beyond the session's checkout
 * (`subagentLocation`). */
export type ChatMenuSubagent = SessionExecutionRow & { id: string; name: string; target: SessionTarget; depth: number; location?: SubagentLocation };

/** The branch's group of a row's menu: what the branch is, what the row knows of its sessions. */
/** The chat's branch, for the branch's group of its menu. `views: false` leaves out Code, Git, Shell and Branch
 * settings, where the branch header's switch has them. */
export type ChatMenuBranch = { target: BranchMenuTarget; state: BranchRowState; facts: BranchMenuFacts; views?: boolean };

/** The running processes a chat's deletion stops with it, listed in
 * its confirmation. Its worker not answering hides nothing: the deletion
 * itself is refused while a process cannot be stopped, and says why.
 * `team`: the team whose own chat it is. */
export function DeleteChatProcesses({ sessionId, team = null }: { sessionId: string; team?: AccountTeam | null }) {
  const account = accountOf(team);
  const query = account.api.getActiveProcessRuns.useQuery({
    queryKey: account.key(["getActiveProcessRuns", "delete", sessionId]),
    queryData: { query: { sessionId } },
    staleTime: 0,
  });
  const processes = query.data?.status === 200 ? query.data.payload.processes : [];
  if (!processes.length) return null;
  const one = processes.length === 1;
  return (
    <div className="min-w-0 text-sm">
      <p>
        {one ? "Its running process is" : `Its ${processes.length} running processes are`} stopped with it: {one ? "it gets" : "each gets"} 10 seconds to shut down before it is killed.
      </p>
      <ul className="mt-1 max-h-32 list-disc overflow-y-auto pl-5 text-muted-foreground">
        {processes.map((process) => (
          <li key={process.runId} className="truncate" title={process.shell ? undefined : process.command}>
            {process.description ?? process.command}
          </li>
        ))}
      </ul>
    </div>
  );
}

/** Every list that shows the chat, after it changed. */
export async function refreshChatLists(target: SessionTarget) {
  await Promise.all([
    target.type === "project"
      ? queryClient.invalidateQueries({ queryKey: ["getProjectChats", target.projectId] })
      : queryClient.invalidateQueries({ queryKey: ["getWorkspaceSessions"] }),
    queryClient.invalidateQueries({ queryKey: ["getRecentChats"] }),
    queryClient.invalidateQueries({ queryKey: ["getUnseenChats"] }),
  ]);
}

/** Saves a chat's new name; shared by the rows' inline editor and the top bar's dialog. */
export function useRenameChat(chat: Pick<ChatMenuChat, "id" | "target">) {
  const mutation = api.r5dctlSessionUpdate.useMutation();
  return {
    pending: mutation.isPending,
    rename: async (name: string) => {
      await mutation.mutateAsync({ params: { sessionId: chat.id }, body: { name } });
      await Promise.all([refreshChatLists(chat.target), queryClient.invalidateQueries({ queryKey: [...chatSessionQueryKey(chat.id)] })]);
    },
  };
}

export function ChatActionsMenu({
  chat,
  displayName,
  isOpenChat = false,
  onRename,
  onPreview,
  previewDisabled = false,
  onDeleted,
  onOpenChat,
  onNavigateToSession,
  variant = "row",
  phone,
  extraItems,
  className,
  branch,
  details,
  subagents,
  sidebar = false,
  modal = false,
  pinned,
  open: controlledOpen,
  onOpenChange,
  onActiveChange,
}: {
  chat: ChatMenuChat;
  displayName: string;
  /** The chat is open in the main area: deleting it navigates away. */
  isOpenChat?: boolean;
  /** Rows rename in place; without it (the top bar), and on a phone, Rename opens a dialog. */
  onRename?: () => void;
  /** Preview, which shows the chat in Latest's preview. `opener` is this menu's button: the list gives the
   * focus back to its row when the preview closes (to the button itself on a phone, where it always shows). */
  onPreview?: (opener: HTMLElement | null) => void;
  /** Preview shows but can't open yet: the list still shows the previous filter's chats. */
  previewDisabled?: boolean;
  /** After Delete removed the chat (Latest's preview leaves it out). */
  onDeleted?: () => void;
  /** Preview's Go to chat: closes the preview and opens this chat. */
  onOpenChat?: () => void;
  /** A preview closes its dialog and sidebar before opening a created/forked session. */
  onNavigateToSession?: (target: SessionTarget, sessionId: string) => void;
  /** `row`: a row of the sidebar's list, whose button shows on hover and whose menu is a sheet on a phone.
   * `header` and `preview`: the top bar, with Search chat and Expand all tool work for the transcript shown. */
  variant?: "row" | "header" | "preview";
  /** The phone's top bar. */
  phone?: PhoneChatMenu;
  /** A page's own items after the branch's group, before Delete chat… (the team page's "For everyone in
   * <team>" on the user's own session). */
  extraItems?: ReactNode;
  className?: string;
  /** The branch's group: the session's branch, its state and what the caller knows of its sessions. */
  branch?: ChatMenuBranch;
  /** Details (`DetailsMenuSub`), on a row that leaves them out. */
  details?: ReactNode;
  /** The session's sub-agents, all of them: Sub-agents (n). */
  subagents?: readonly ChatMenuSubagent[];
  /** The header's menu beside the chat's sidebar on a large desktop: without what the sidebar and the header hold. */
  sidebar?: boolean;
  /** The header's menu on a phone, where the chat's modal has the sidebar's tabs: without what the modal holds. */
  modal?: boolean;
  /** The chat's pinned messages, on its page's header. `open` shows them in the chat's modal on a phone; without it, the
   * menu's own dialog does. */
  pinned?: Pick<PinnedTabProps, "pins" | "hrefOf"> & { open?: () => void };
  /** Controlled: the list opens a row's menu with the menu key. */
  open?: boolean;
  onOpenChange?: (open: boolean) => void;
  /**
   * Whether the menu holds something open: itself, one of its dialogs, or work it started (a fork, a deletion). A row
   * that mounts its menu only while it shows keeps it mounted while this is true.
   */
  onActiveChange?: (active: boolean) => void;
}) {
  const navigate = useNavigate();
  const openNewChat = useOpenNewChat();
  const onPhone = useSidebarLayout() === "phone";
  const pins = useSidebarPins();
  const attention = useChatAttention();
  const [uncontrolledOpen, setUncontrolledOpen] = useState(false);
  const open = controlledOpen ?? uncontrolledOpen;
  const search = useChatSearchControl();
  const trigger = useRef<HTMLButtonElement>(null);
  const navigating = useRef(false);
  const [dialog, setDialogState] = useState<"rename" | "share" | "usage" | "commands" | "files" | "pinned" | "subagents" | "compact" | "detach" | "delete" | "error" | null>(null);
  // A dialog opened from an item takes the focus the closing menu would return to its trigger.
  const dialogOpening = useRef(false);
  const setDialog = (next: typeof dialog) => {
    dialogOpening.current = next !== null;
    setDialogState(next);
  };
  const [error, setError] = useState<string | null>(null);
  const [errorTitle, setErrorTitle] = useState("Could not fork chat");
  const forkMutation = api.forkChatSession.useMutation();
  const deleteMutation = api.deleteProjectSession.useMutation();
  // The open chat's menu: every tool segment and row opened, remembered per browser.
  const [expandAll, setExpandAll] = useExpandAllToolWork();
  const sessionArchive = useSessionArchive();
  // An archived conversation is read-only: its menu offers nothing that would change it.
  const archived = !!chat.archive;
  // A chat that repairs a worker stays until that is done: nothing else could finish it.
  const { incidents } = useWorkspaceRemediations();
  const repairs = incidents.find((incident) => incident.remediationSessionId === chat.id);

  const projectTarget = chat.target.type === "project" ? chat.target : null;
  const team = useChatTeam(chat.target);
  const pinTargets = projectTarget ? [{ sessionId: chat.id, projectId: projectTarget.projectId }] : [];
  const allPinned = pinTargets.length > 0 && pinTargets.every((item) => pins?.isSessionPinned(item.sessionId));
  const isMain = !chat.parentSessionId;
  // New Chat still uploads to it; whoever does not want it any more cancels that in the chat.
  const arrivingReason = sessionExecutionOf(chat).arriving === "sending" ? "Its first message is still being sent" : undefined;
  // A sub-agent is deleted alone: the chat that started it stays.
  const deleteWords = isMain ? "Delete chat" : "Delete sub-agent";
  // The chat that repairs a team's worker has no project, and no list has it: nothing to file, to mark or to archive.
  const listed = isMain && !(team && !projectTarget);
  // What Mark as read acts on: a main chat. Subagents are never unseen.
  const mainTargets = listed ? [chat.id] : [];
  const anyUnseen = mainTargets.some((sessionId) => attention.isUnseen(sessionId));
  const done = isMain && (chat.done || (open && doneNow(chat.id)));
  const forkDisabled = isWorkspaceRemediationMode(chat.fixedMode) || (chat.target.type === "workspace" && chat.target.rootProfile === "canonical_sync");
  // A workspace chat is shared by session alone, with no code or Git.
  const shareTarget = { kind: "session" as const, sessionId: chat.id, projectId: projectTarget?.projectId ?? null, branchName: projectTarget?.branchName ?? null, name: chat.name };
  const branchMenu = useBranchMenu({
    target: branch?.target ?? { projectId: "", projectSlug: "", branchName: "" },
    state: branch?.state ?? UNKNOWN_BRANCH_ROW,
    facts: branch?.facts ?? { sessions: null, busy: 0, processes: 0 },
    share: projectTarget ? shareTarget : undefined,
    // On a phone the menu says who reads the chat under Share… (the header has no Shared mark there).
    shareHint: phone?.sharing,
    views: branch?.views,
  });
  const withBranchGroup = !!branch && !!projectTarget && !archived;
  const active = open || dialog !== null || branchMenu.active || forkMutation.isPending || deleteMutation.isPending;
  useEffect(() => {
    onActiveChange?.(active);
  }, [active, onActiveChange]);
  useEffect(() => () => onActiveChange?.(false), [onActiveChange]);
  const setOpen = (next: boolean) => {
    if (next) navigating.current = false;
    setUncontrolledOpen(next);
    onOpenChange?.(next);
  };

  const openSession = (target: SessionTarget, sessionId: string) => {
    navigating.current = true;
    if (onNavigateToSession) onNavigateToSession(target, sessionId);
    else navigateToChatSession(navigate, target, sessionId);
  };

  // Sub-agents (n): each one a link to its chat in the wide submenu, which ends with Show details… (the Agents dialog)
  // and the session with them in All chats; on a phone it opens the Agents dialog itself.
  const subagentEntries = subagents?.length ? subagents.map((subagent) => ({ ...subagent, href: getChatSessionHref(subagent.target, subagent.id) })) : [];
  const subagentSummary = subagentEntries.length ? subagentsSummary(subagentEntries) : "";
  const subagentsTableHref = sessionFamilyHref(chat.id);

  // New chat in same branch: New Chat with the chat's project and branch chosen, as New chat on a branch, in the folder
  // the chat is in. Nothing else of this chat carries over (its worker, model, parent or conversation): the next chat is
  // chosen and written there.
  const newSessionInBranch = () => {
    if (!projectTarget) return;
    navigating.current = true;
    openNewChat({ projectId: projectTarget.projectId, branchName: projectTarget.branchName }, folderOfChatNow(chat.id));
  };

  const fork = async () => {
    try {
      const response = await forkMutation.mutateAsync({ params: { sessionId: chat.id }, query: CHAT_WINDOW_QUERY, body: {} });
      queryClient.setQueryData(chatSessionQueryKey(response.payload.sessionId), { status: 200, payload: response.payload.session });
      await refreshChatLists(response.payload.session.target);
      openSession(response.payload.session.target, response.payload.sessionId);
    } catch (cause) {
      setErrorTitle("Could not fork chat");
      setError(apiErrorMessage(cause, "This chat could not be forked."));
      setDialog("error");
    }
  };

  const remove = async () => {
    setError(null);
    try {
      // While it's deleted, nothing in this tab asks for the chat, and once it is, nothing ever does: a page or a
      // header that shows it says it was deleted (deleted-chats.ts). One deleted elsewhere meanwhile (404) is deleted
      // all the same.
      await deleteChat(chat.id, () => deleteMutation.mutateAsync({ params: { sessionId: chat.id } })).catch((cause: unknown) => {
        if (!isErrorResponse(cause) || cause.status !== 404) throw cause;
      });
      if (pins?.isSessionPinned(chat.id) && projectTarget) pins.toggleSessionPin(chat.id, projectTarget.projectId);
      setDialog(null);
      // At once: a preview showing it moves on instead of polling a deleted chat.
      onDeleted?.();
      // Leave the deleted chat's page before the lists are read again, which takes a moment: meanwhile the page
      // would say it was deleted.
      if (isOpenChat) {
        // On a phone, back to where the chat was opened from: the sidebar's list, or the page before it.
        if (onPhone) leavePage();
        else if (projectTarget) navigate({ to: APP_ROUTE_PATHS.branchCode, params: { projectId: projectTarget.projectId, branchName: projectTarget.branchName } });
        else navigate({ to: APP_ROUTE_PATHS.home });
      }
      // The storage it held is free at once: a composer waiting for space reads it again.
      await Promise.all([
        refreshChatLists(chat.target),
        queryClient.invalidateQueries({ queryKey: ["getStorage"] }),
        queryClient.invalidateQueries({ queryKey: ["getUsage"] }),
      ]);
    } catch (cause) {
      setError(apiErrorMessage(cause, "This chat could not be deleted."));
    }
  };

  const row = variant === "row";
  // The header's menu beside the chat's sidebar on a large desktop.
  const besideSidebar = sidebar && variant === "header";
  // ⌘⇧F opens the search on the chat's page (`useSearchConversationShortcut`), not in a preview.
  const searchKeys = variant === "header" ? searchConversationShortcut() : undefined;
  // Every menu of the user's own session has it, the large desktop's header too, beside its sidebar's Compact now….
  const compactItem = archived ? null : <CompactContextMenuItem chat={chat} onSelect={() => setDialog("compact")} />;
  const forkItem = (
    <MenuItem icon={forkMutation.isPending ? <Loader2 className="animate-spin" /> : <GitBranch />} disabled={forkDisabled || forkMutation.isPending} onSelect={() => void fork()}>
      Fork chat
    </MenuItem>
  );
  // A subagent the user takes over stops reporting to the chat that started it.
  const detachItem =
    chat.parentSessionId && !archived ? (
      <MenuItem icon={<Unlink />} onSelect={() => setDialog("detach")}>
        Detach from parent…
      </MenuItem>
    ) : null;
  // The chat's own address, which opens it for its owner; a team's link is the share dialog's.
  const copyLinkItem = (
    <MenuItem icon={<LinkIcon />} onSelect={() => void copySessionLink(getChatSessionHref(chat.target, chat.id))}>
      Copy link
    </MenuItem>
  );
  // Without the branch's group, Share… is the session's own (the header, Latest's preview), a workspace chat's too.
  const shareItem =
    !withBranchGroup && !archived && !team ? (
      <MenuItem icon={<Share2 />} hint={phone?.sharing} onSelect={() => setDialog("share")}>
        Share…
      </MenuItem>
    ) : team && phone ? (
      <MenuItem icon={<Users />} href={teamPath(team.slug)} hint="Everyone in the team writes in this chat.">
        {team.name}
      </MenuItem>
    ) : null;
  // Mute chat brings its own separator. An archived session tells nobody anything, a team's own tells whom it works for,
  // and a sub-agent is muted with its chat.
  const muteItem = listed && !archived && !team ? <ChatMuteMenuItem key={chat.id} sessionId={chat.id} /> : null;
  const viewTextItem = (
    <MenuItem icon={<FileText />} href={getChatSessionTextHref(chat.target, chat.id)} external>
      View text
    </MenuItem>
  );
  const transcriptItems = (
    <>
      {pinned?.pins.length && !besideSidebar ? (
        <PinnedMenuItem
          pins={pinned.pins}
          onSelect={() => {
            if (!pinned.open) return setDialog("pinned");
            // The modal takes the focus.
            dialogOpening.current = true;
            pinned.open();
          }}
        />
      ) : null}
      <MenuItem
        icon={<Search />}
        keys={searchKeys}
        onSelect={() => {
          // The search's field takes the focus at once, and the keys typed next. The menu closes first: open, it would
          // keep the focus to itself.
          setOpen(false);
          dialogOpening.current = true;
          search.openSearch(trigger.current);
        }}
      >
        Search chat
      </MenuItem>
      <MenuItem icon={<ListChevronsUpDown />} onSelect={() => setExpandAll(!expandAll)}>
        <span className="flex items-center gap-2">
          Expand all tool work
          {expandAll ? <Check className="ml-auto size-4" aria-label="On" /> : null}
        </span>
      </MenuItem>
    </>
  );
  const items = (
    <>
      {onOpenChat ? (
        <MenuItem
          icon={<ArrowUpRight />}
          onSelect={() => {
            navigating.current = true;
            onOpenChat();
          }}
        >
          Go to chat
        </MenuItem>
      ) : null}
      {phone?.details ? (
        <>
          {phone.details}
          <MenuSeparator />
        </>
      ) : null}
      <MenuItem
        icon={<PenLine />}
        onSelect={() => {
          if (!onRename || onPhone) return setDialog("rename");
          // The row's editor takes the focus.
          dialogOpening.current = true;
          onRename();
        }}
      >
        Rename
      </MenuItem>
      {pins && pinTargets.length > 0 && !archived ? (
        <MenuItem icon={allPinned ? <PinOff /> : <Pin />} onSelect={() => pins.setSessionPins(pinTargets, !allPinned)}>
          {allPinned ? "Unpin" : "Pin"}
        </MenuItem>
      ) : null}
      {/* A chat goes into a folder with its sub-agents, as it is archived. */}
      {listed && !archived ? <ChatFolderMenu chat={{ id: chat.id, name: displayName, projectId: projectTarget?.projectId ?? null }} /> : null}
      {mainTargets.length && !archived ? (
        <MenuItem icon={anyUnseen ? <MailOpen /> : <Mail />} onSelect={() => (anyUnseen ? attention.markSeen(mainTargets) : attention.markUnseen(mainTargets))}>
          {anyUnseen ? "Mark as read" : "Mark as unread"}
        </MenuItem>
      ) : null}
      {/* A main session moves to Done and archives with its sub-agents; a sub-agent has neither of its own. */}
      {isMain && !archived ? (
        <MenuItem icon={done ? <Undo2 /> : <CheckCheck />} shortcut="D" onSelect={() => (done ? bringChatsBack : moveChatsToDone)([{ id: chat.id, name: displayName, target: chat.target }])}>
          {done ? "Bring back" : "Move to Done"}
        </MenuItem>
      ) : null}
      {listed ? (
        archived ? (
          <MenuItem icon={<ArchiveRestore />} shortcut="E" onSelect={() => void sessionArchive.unarchive([chat.id])}>
            Unarchive chat
          </MenuItem>
        ) : (
          <MenuItem icon={<Archive />} shortcut="E" reason={arrivingReason} onSelect={() => void sessionArchive.archive([chat.id])}>
            Archive chat
          </MenuItem>
        )
      ) : null}
      {onPreview && !archived ? (
        <MenuItem
          icon={<ScanEye />}
          disabled={previewDisabled}
          onSelect={() => {
            // The preview takes the focus, and gives it back to this menu's row when it closes.
            dialogOpening.current = true;
            onPreview(trigger.current);
          }}
        >
          Preview
        </MenuItem>
      ) : null}
      {details}
      {subagentEntries.length ? (
        // Every sub-agent at any depth, each under the one that started it: the row's mark opens only those at work.
        // Its item is a link, which takes the click, so opening one closes the menu here.
        <SubagentsMenuSub
          subagents={subagentEntries}
          summary={subagentSummary}
          tableHref={subagentsTableHref}
          onOpen={(subagent) => {
            openSession(subagent.target, subagent.id);
            setOpen(false);
          }}
          onTable={() => {
            // All chats takes the focus.
            navigating.current = true;
            setOpen(false);
          }}
          onShowDetails={() => setDialog("subagents")}
        />
      ) : null}
      {besideSidebar ? (
        <>
          {detachItem}
          {copyLinkItem}
          {shareItem}
          {/* Mute chat, on a large desktop too: a group of its own. */}
          {muteItem}
          <MenuSeparator />
          {compactItem}
          {forkItem}
          {transcriptItems}
          {viewTextItem}
        </>
      ) : (
        <>
          {compactItem}
          {forkItem}
          {projectTarget && !archived ? (
            <MenuItem icon={<Plus />} onSelect={newSessionInBranch}>
              New chat in same branch
            </MenuItem>
          ) : null}
          {detachItem}
          {copyLinkItem}
          {shareItem}
          <MenuSeparator />
          {/* The commands the sidebar's Commands lists on a large desktop: the chat's own menu has them, not a row's. */}
          {!row && !modal ? <CommandsMenuItem sessionId={chat.id} open={open} onSelect={() => setDialog("commands")} /> : null}
          {modal ? null : <SessionUsageMenuItem sessionId={chat.id} open={open} onSelect={() => setDialog("usage")} />}
          {viewTextItem}
          {/* The conversation's files: what its messages link, attach and save, and the images its model saw. */}
          {modal ? null : (
            <MenuItem icon={<Files />} onSelect={() => setDialog("files")}>
              Files…
            </MenuItem>
          )}
          {muteItem}
          {!row ? (
            <>
              <MenuSeparator />
              {transcriptItems}
            </>
          ) : null}
        </>
      )}
      {withBranchGroup ? (
        <>
          <MenuSeparator />
          {branchMenu.items}
        </>
      ) : null}
      {extraItems ? (
        <>
          <MenuSeparator />
          {extraItems}
        </>
      ) : null}
      {team && !(chat.teamChat?.deletable ?? team.role === "admin") ? null : (
        <>
          <MenuSeparator />
          <MenuItem
            icon={<Trash2 />}
            reason={repairs ? remediationChatDeletionRefusal(repairs.originWorkerLabel) : arrivingReason}
            destructive
            onSelect={() => {
              setError(null);
              setDialog("delete");
            }}
          >
            {deleteWords}…
          </MenuItem>
        </>
      )}
    </>
  );

  const triggerButton = (
    <button
      ref={trigger}
      type="button"
      tabIndex={row ? -1 : undefined}
      aria-label={`Chat actions for ${displayName}`}
      title="Chat actions"
      data-row-menu-button={row ? "" : undefined}
      onClick={(event) => event.stopPropagation()}
      onKeyDown={(event) => event.stopPropagation()}
      className={cn(
        row
          ? HOVER_BUTTON
          : "flex size-9 shrink-0 cursor-pointer items-center justify-center rounded-full transition-colors hover:bg-muted/80 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/50 data-[state=open]:bg-muted",
        className,
      )}
    >
      {row ? <MoreHorizontal /> : <EllipsisVertical className="size-5" />}
    </button>
  );

  // The dialogs work on the chat's account: a team's in its own chat, also from a row of the sidebar.
  return (
    <AccountScope team={team}>
      {/* The preview already owns the modal lock. A second modal menu can leave
          body pointer-events locked when navigation unmounts the dialog during
          the menu's exit animation (its lock entry outlives its open state). */}
      <RowMenu
        open={open}
        onOpenChange={setOpen}
        trigger={triggerButton}
        label={`Actions for ${displayName}`}
        modal={variant !== "preview"}
        sheet={row ? undefined : false}
        // After a mouse choice the button takes none of the keys typed next: a space would open the menu again, whose E
        // archives. On a touch screen it has the focus back, from which a screen reader goes on, and in the preview,
        // whose arrow keys go through the chats.
        focusBack={variant === "header" && !coarsePointer() ? "keyboard" : "always"}
        contentClassName={cn(phone && "max-w-[calc(100vw-1rem)]")}
        onCloseAutoFocus={(event) => {
          if (dialogOpening.current || navigating.current) event.preventDefault();
          dialogOpening.current = false;
        }}
      >
        {items}
      </RowMenu>

      {branch ? branchMenu.dialogs : null}
      {dialog === "share" ? <ShareDialog target={shareTarget} open onOpenChange={(next) => !next && setDialog(null)} /> : null}
      {dialog === "usage" ? (
        <SessionUsageDialog
          key={chat.id}
          sessionId={chat.id}
          displayName={displayName}
          onNavigateToSession={(target, targetSessionId) => openSession(target, targetSessionId)}
          onClose={() => setDialog(null)}
          returnFocus={() => {
            if (!navigating.current) trigger.current?.focus();
          }}
        />
      ) : null}
      {dialog === "files" ? (
        <ConversationFilesDialog
          key={chat.id}
          sessionId={chat.id}
          displayName={displayName}
          reader={{ kind: "owner", chatHref: getChatSessionHref(chat.target, chat.id), share: shareTarget }}
          onClose={() => setDialog(null)}
          returnFocus={() => trigger.current?.focus()}
        />
      ) : null}
      {dialog === "subagents" ? (
        <AgentsDialog
          sessionId={chat.id}
          // Latest's preview opens a chat its own way; elsewhere the Agents list opens it in the app.
          onNavigate={
            onNavigateToSession
              ? (targetSessionId, target) => {
                  if (target) openSession(target, targetSessionId);
                }
              : undefined
          }
          onClose={() => setDialog(null)}
          returnFocus={() => trigger.current?.focus()}
        />
      ) : null}
      {dialog === "pinned" && pinned ? (
        <PinnedDialog sessionId={chat.id} pins={pinned.pins} hrefOf={pinned.hrefOf} onShow={showTranscriptItem} onClose={() => setDialog(null)} returnFocus={() => trigger.current?.focus({ preventScroll: true })} />
      ) : null}
      {dialog === "commands" ? <ChatCommandsDialog sessionId={chat.id} onClose={() => setDialog(null)} returnFocus={() => trigger.current?.focus()} /> : null}
      {dialog === "rename" ? <RenameChatDialog chat={chat} onClose={() => setDialog(null)} /> : null}
      {dialog === "compact" ? <CompactContextDialog sessionId={chat.id} displayName={displayName} onClose={() => setDialog(null)} /> : null}
      {dialog === "detach" ? <DetachChatDialog chat={chat} displayName={displayName} onClose={() => setDialog(null)} /> : null}
      <Dialog
        open={dialog === "delete"}
        onOpenChange={(next) => {
          if (!next && !deleteMutation.isPending) setDialog(null);
        }}
      >
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{deleteWords}?</DialogTitle>
            <DialogDescription>
              This permanently deletes “{displayName}”: {PRODUCT_NAME} erases its messages, tool results, images and files within minutes, and {team ? `${team.name}'s` : "your"} workers delete its
              artifacts folder. Its branch stays as it is. This can't be undone.{archived ? "" : " To keep its files, archive it instead."}
            </DialogDescription>
          </DialogHeader>
          {dialog === "delete" ? <DeleteChatProcesses sessionId={chat.id} team={team} /> : null}
          {error ? <p className="text-sm text-destructive">{error}</p> : null}
          <div className="flex justify-end gap-2">
            <Button variant="outline" onClick={() => setDialog(null)} disabled={deleteMutation.isPending}>
              Cancel
            </Button>
            <Button variant="destructive" onClick={() => void remove()} disabled={deleteMutation.isPending}>
              {deleteMutation.isPending ? <Loader2 className="size-4 animate-spin" /> : <Trash2 className="size-4" />}
              {deleteWords}
            </Button>
          </div>
        </DialogContent>
      </Dialog>
      <Dialog open={dialog === "error"} onOpenChange={(next) => !next && setDialog(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{errorTitle}</DialogTitle>
            <DialogDescription>{error}</DialogDescription>
          </DialogHeader>
          <div className="flex justify-end">
            <Button onClick={() => setDialog(null)}>OK</Button>
          </div>
        </DialogContent>
      </Dialog>
    </AccountScope>
  );
}

const capitalized = (text: string) => text.charAt(0).toUpperCase() + text.slice(1);

/**
 * Detach from parent…: the subagent becomes a top-level chat that the
 * user talks to directly. The chat that started it stops hearing about its
 * turns and questions (it is told once if it is working), and the lists show
 * it on its own. Teams, and members it is shared with, that read it only
 * through a chat above it keep reading it through a share of its own, which the
 * dialog says before the user confirms.
 */
function DetachChatDialog({ chat, displayName, onClose }: { chat: ChatMenuChat; displayName: string; onClose: () => void }) {
  const mutation = api.detachChatSession.useMutation();
  const [error, setError] = useState<string | null>(null);
  const shareTarget = chat.target.type === "project"
    ? { kind: "session" as const, sessionId: chat.id, projectId: chat.target.projectId, branchName: chat.target.branchName, name: chat.name }
    : { kind: "session" as const, sessionId: chat.id, projectId: null, branchName: null, name: chat.name };
  const { team } = useAccount();
  const sharesQuery = useTargetShares(team ? null : shareTarget);
  const listed = sharesQuery.data?.status === 200 ? sharesQuery.data.payload : null;
  // Everyone it is shared with, by ID and name, and through which session.
  const readers = [
    ...(listed?.shares ?? []).map((share) => ({ id: `team:${share.team.id}`, name: `team ${share.team.name}`, depth: share.depth })),
    ...(listed?.members ?? []).map((share) => ({ id: `member:${share.member.id}`, name: share.member.name, depth: share.depth })),
  ];
  const own = new Set(readers.filter((reader) => reader.depth === 0).map((reader) => reader.id));
  const inherited = [...new Map(readers.filter((reader) => reader.depth > 0 && !own.has(reader.id)).map((reader) => [reader.id, reader.name])).values()];
  const parent = chat.parentName?.trim() ? `“${chat.parentName.trim()}”` : "the chat that started it";
  const detach = async () => {
    setError(null);
    try {
      await mutation.mutateAsync({ params: { sessionId: chat.id }, body: {} });
      await Promise.all([
        refreshChatLists(chat.target),
        // The parent's project lists a subagent that works in another project under the parent.
        queryClient.invalidateQueries({ queryKey: ["getProjectChats"] }),
        queryClient.invalidateQueries({ queryKey: [...chatSessionQueryKey(chat.id)] }),
        invalidateShares(),
      ]);
      onClose();
    } catch (cause) {
      setError(apiErrorMessage(cause, "This chat could not be detached."));
    }
  };
  return (
    <Dialog open onOpenChange={(next) => !next && !mutation.isPending && onClose()}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Detach from parent?</DialogTitle>
          <DialogDescription>
            “{displayName}” becomes a chat of its own that you talk to directly: {parent} no longer gets its results or questions. Its messages, branch and
            worker stay as they are. It can't be attached again.
          </DialogDescription>
        </DialogHeader>
        {inherited.length ? (
          <p className="text-sm">
            {capitalized(listOf(inherited))} {inherited.length === 1 ? "reads" : "read"} it only as part of a chat above it, and{" "}
            {inherited.length === 1 ? "keeps" : "keep"} reading it, through a share of its own.
          </p>
        ) : null}
        {error ? <p className="text-sm text-destructive">{error}</p> : null}
        <div className="flex justify-end gap-2">
          <Button variant="outline" onClick={onClose} disabled={mutation.isPending}>
            Cancel
          </Button>
          <Button onClick={() => void detach()} disabled={mutation.isPending}>
            {mutation.isPending ? <Loader2 className="size-4 animate-spin" /> : <Unlink className="size-4" />}
            Detach
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}

function RenameChatDialog({ chat, onClose }: { chat: ChatMenuChat; onClose: () => void }) {
  const [name, setName] = useState(chat.name?.trim() || "");
  const [error, setError] = useState<string | null>(null);
  const { rename, pending } = useRenameChat(chat);
  const inputRef = useRef<HTMLInputElement>(null);
  useEffect(() => {
    inputRef.current?.select();
  }, []);
  const save = async () => {
    const trimmed = name.trim();
    if (!trimmed || pending) return;
    if (trimmed === chat.name?.trim()) return onClose();
    setError(null);
    try {
      await rename(trimmed);
      onClose();
    } catch (cause) {
      setError(apiErrorMessage(cause, "The chat could not be renamed."));
    }
  };
  return (
    <Dialog open onOpenChange={(next) => !next && !pending && onClose()}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Rename chat</DialogTitle>
          <DialogDescription>The name shows in the sidebar and the chat's top bar.</DialogDescription>
        </DialogHeader>
        <form
          className="space-y-3"
          onSubmit={(event) => {
            event.preventDefault();
            void save();
          }}
        >
          <Input ref={inputRef} autoFocus aria-label="Chat name" value={name} maxLength={200} onChange={(event) => setName(event.target.value)} disabled={pending} />
          {error ? <p className="text-sm text-destructive">{error}</p> : null}
          <div className="flex justify-end gap-2">
            <Button type="button" variant="outline" onClick={onClose} disabled={pending}>
              Cancel
            </Button>
            <Button type="submit" disabled={pending || !name.trim()}>
              {pending ? <Loader2 className="size-4 animate-spin" /> : null}
              Save
            </Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}

/** A row's name, edited in place: Enter or leaving the field saves, Escape cancels. */
export function InlineChatRename({ chat, initialName, onDone, className }: { chat: ChatMenuChat; initialName: string; onDone: () => void; className?: string }) {
  const [name, setName] = useState(initialName);
  const [error, setError] = useState<string | null>(null);
  const { rename, pending } = useRenameChat(chat);
  const inputRef = useRef<HTMLInputElement>(null);
  // Enter, focus leaving the editor and the save button can fire together.
  const inFlight = useRef(false);
  useEffect(() => {
    inputRef.current?.focus();
    inputRef.current?.select();
  }, []);
  const cancel = () => {
    if (inFlight.current) return;
    onDone();
  };
  const save = async () => {
    if (inFlight.current) return;
    const trimmed = name.trim();
    if (!trimmed || trimmed === initialName.trim()) return cancel();
    inFlight.current = true;
    setError(null);
    try {
      await rename(trimmed);
      inFlight.current = false;
      onDone();
    } catch (cause) {
      inFlight.current = false;
      setError(apiErrorMessage(cause, "The chat could not be renamed."));
    }
  };
  return (
    <div
      className={cn("min-w-0 flex-1", className)}
      onBlur={(event) => {
        // Moving focus to Save/Cancel is not leaving the editor.
        if (!event.currentTarget.contains(event.relatedTarget)) void save();
      }}
      onKeyDown={(event) => {
        if (event.key === "Escape") {
          event.preventDefault();
          event.stopPropagation();
          cancel();
        }
      }}
    >
      <div className="flex items-center gap-1">
        <Input
          ref={inputRef}
          aria-label="Chat name"
          value={name}
          disabled={pending}
          maxLength={200}
          onChange={(event) => setName(event.target.value)}
          onKeyDown={(event) => {
            if (event.key === "Enter" && !event.nativeEvent.isComposing) {
              event.preventDefault();
              void save();
            }
          }}
          className="h-7 text-xs"
        />
        <Button type="button" variant="ghost" size="icon-xs" aria-label="Save chat name" disabled={pending} onMouseDown={(event) => event.preventDefault()} onClick={() => void save()}>
          {pending ? <Loader2 className="animate-spin" /> : <Check className="text-emerald-600 dark:text-emerald-400" />}
        </Button>
        <Button
          type="button"
          variant="ghost"
          size="icon-xs"
          aria-label="Cancel rename"
          disabled={pending}
          // Keep the field focused until cancelling, so its blur can't save first.
          onMouseDown={(event) => event.preventDefault()}
          onClick={cancel}
        >
          <X />
        </Button>
      </div>
      {error ? (
        <p role="alert" className="mt-1 text-xs text-destructive">
          {error}
        </p>
      ) : null}
    </div>
  );
}
