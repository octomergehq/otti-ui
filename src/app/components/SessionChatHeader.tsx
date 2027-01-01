import { useCallback, useMemo, useState, type ComponentProps, type ReactNode } from "react";
import { useNavigate } from "@richie-router/react";
import { useQuery } from "@tanstack/react-query";
import { api } from "@/api/client";
import { chatPreviewQueryOptions } from "@/app/chat/chat-preview";
import { transcriptItemHref } from "@/app/chat/transcript-link";
import { chatSessionQueryOptions } from "@/app/chat/chat-session-registry";
import { useChatGone } from "@/app/chat/deleted-chats";
import { getChatSessionHref, navigateToChatSession } from "@/app/chat/session-navigation";
import { useOpenNewChat } from "@/app/chat/new-chat-selection";
import { folderOfChatNow } from "@/app/folders/folders";
import { resolveChatHeaderBranchNavigation } from "@/app/chat/chat-header-branch-navigation";
import { useChatSidePanel } from "@/app/chat/chat-side-panel";
import { AgentsDialog } from "@/app/chat/chat-sidebar/agents-tab";
import { ChatModalButton } from "@/app/chat/chat-sidebar/chat-modal-button";
import { publicationSummary, ShareDialog, sharingSummary, teamArchivesSummary, useSessionPublication, useTargetShares, type ShareTarget } from "@/app/teams/share-dialog";
import { promptAccessSummary, useSessionPromptAccess } from "@/app/teams/prompt-access";
import { AppLink, useViewerId } from "@/app/teams/team-ui";
import { useChatTeam } from "@/app/project/project-team";
import { BranchHeader } from "@/app/branch/BranchHeader";
import { branchPageHref } from "@/app/branch/branch-views";
import { headerLinks } from "@/app/branch/branch-review";
import { HEADER_PLACE, HeaderPlaces, newChatUnavailable, ProjectNameLink } from "@/app/branch/BranchPageHeader";
import { useBranchChats, useBranchFacts, useBranchGitView, useBranchRemote, useBranchRepositoryState, useBranchStateRefresh } from "@/app/branch/use-branch-data";
import { BranchName } from "@/app/sidebar/BranchName";
import { branchProcessKey, useProcessCounts } from "@/app/sidebar/processes";
import { projectDisplayName } from "@/app/sidebar/project-names";
import type { SessionTarget } from "../../../shared/session-target";
import type { OwnListSession } from "@/app/sidebar/list-data";
import type { WorkItem } from "../../../shared/work-items";
import { ChatActionsMenu, type ChatMenuChat, type ChatMenuSubagent } from "./ChatActionsMenu";
import { ArchivedChip } from "@/app/archive/session-archive";
import { getMobileChatHeaderSessionName, type ChatHeaderSessionLink } from "./MobileChatHeader";
import { useNeedsYouChats } from "@/app/needs-you/needs-you";
import { useOwnChatRows } from "@/app/chat/own-chat-rows";
import type { SessionExecutionRow } from "./SessionExecutionIndicator";
import { buildSessionFamilies, subagentActivity, subagentLocation, type SessionFamilyRow } from "./session-family";
import { subagentTree } from "@/app/sidebar/subagent-tree";
import { sessionFamilyHref } from "@/app/sessions/table-link";

type HeaderSummary = ChatMenuChat & SessionFamilyRow & SessionExecutionRow & { workItems?: WorkItem[]; teamChat?: Partial<NonNullable<OwnListSession["teamChat"]>> | null };

type SessionChatHeaderProps = {
  sessionId: string;
  projectId?: string;
  branchName?: string;
  leading: ReactNode;
  preview?: {
    chat: HeaderSummary;
    /** A sequence keeps the chat's family even after an unseen filter stops listing it. */
    family: readonly HeaderSummary[];
    isOpenChat: boolean;
    onOpenChat: (target: SessionTarget, sessionId: string) => void;
    onDeleted: () => void;
  };
};

/**
 * The owner's chat header: the branch header
 * on a chat, on its page and in Latest's preview. All details resolve
 * from the session shown here, never from the page behind a preview. The
 * preview shares its own window query with ChatPreview, not the page's cached
 * window or transport. Team readers have their own read-only header. On the
 * chat's page, where the page has room for a panel, the branch's views open
 * beside the chat; elsewhere, and in the preview, they go to their pages. Its
 * sub-agents dropdown ends with Show details…, the Agents dialog (each one's
 * worker, model and cost). On a large desktop the chat's sidebar has the views
 * and the sub-agents as tabs, so the header has neither, and has New chat, the
 * menu's New chat in same branch: New Chat with the chat's project and branch
 * chosen. On a phone they are the tabs of the chat's modal, which a button before
 * the menu opens.
 *
 * A chat page's chat that is gone for this tab (deleted-chats.ts) has the plain `DeletedChatHeader` instead, which
 * asks nothing about it: the page says it was deleted.
 */
export function SessionChatHeader(props: SessionChatHeaderProps) {
  const gone = useChatGone(props.sessionId);
  if (gone && !props.preview) return <DeletedChatHeader projectId={props.projectId} branchName={props.branchName} leading={props.leading} />;
  return <OwnChatHeader {...props} />;
}

/** A deleted chat's header: the way back, and where the chat was (its project and branch, as the address names
 * them; No project for one without), with nothing that reads or changes the chat. */
function DeletedChatHeader({ projectId, branchName, leading }: { projectId?: string; branchName?: string; leading: ReactNode }) {
  const projectsQuery = api.getProjects.useQuery({ queryKey: ["getProjects"], queryData: {}, enabled: !!projectId });
  const project = projectId ? projectsQuery.data?.payload.find((candidate) => candidate.id === projectId) : undefined;
  const projectName = project ? projectDisplayName(project) : projectId ? "Project" : "No project";
  return (
    <BranchHeader
      placement="page"
      leading={leading}
      // With its project gone too, it may be a team's own that the user left.
      title={projectId && projectsQuery.data && !project ? "Chat" : "Deleted chat"}
      context={
        projectId && branchName ? (
          <HeaderPlaces
            first={project ? <ProjectNameLink projectId={projectId} name={projectName} /> : <span className={`${HEADER_PLACE} truncate`}>{projectName}</span>}
            separator="/"
            second={
              <AppLink href={branchPageHref(projectId, branchName)} title={`${branchName}: the branch's page`} className={`flex ${HEADER_PLACE} rounded-sm hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/50`}>
                <BranchName name={branchName} title={`${branchName}: the branch's page`} className="hover:underline" namespaceClassName="" hug />
              </AppLink>
            }
          />
        ) : (
          <span className="min-w-0 truncate">{projectName}</span>
        )
      }
      contextText={projectId && branchName ? `${projectName} / ${branchName}` : projectName}
    />
  );
}

function OwnChatHeader({
  sessionId,
  projectId: routeProjectId,
  branchName: routeBranchName,
  leading,
  preview,
}: SessionChatHeaderProps) {
  const navigate = useNavigate();
  const panels = useChatSidePanel();
  // The chat's sidebar beside the header, on a large desktop (never in Latest's preview).
  const besideSidebar = !preview && panels.sidebar !== null;
  // The chat's modal on a phone, with the same tabs.
  const hasModal = !preview && panels.modal !== null;
  const [shareOpen, setShareOpen] = useState(false);
  // The Agents dialog, from the sub-agents dropdown's Show details….
  const [agentsOpen, setAgentsOpen] = useState(false);
  const pageQuery = api.getChatSession.useQuery(chatSessionQueryOptions(sessionId, { enabled: !preview }));
  const previewQuery = useQuery({ ...chatPreviewQueryOptions(sessionId), enabled: !!preview });
  const session = preview ? previewQuery.data : pageQuery.data?.status === 200 ? pageQuery.data.payload : undefined;
  const knownTarget = session?.target ?? preview?.chat.target;
  const projectId = knownTarget?.type === "project" ? knownTarget.projectId : knownTarget?.type === "workspace" ? undefined : routeProjectId;
  const projectsQuery = api.getProjects.useQuery({ queryKey: ["getProjects"], queryData: {} });
  // Its conversation, sub-agents in other projects included: the rows the chat's tab is named from too
  // (chat-tab-title.ts).
  const ownRows = useOwnChatRows(sessionId);
  const familyRows = useMemo(() => [...ownRows, ...(preview?.family ?? [])], [ownRows, preview?.family]);
  const families = useMemo(() => buildSessionFamilies(familyRows), [familyRows]);
  const chat = familyRows.find((row) => row.id === sessionId) ?? preview?.chat;
  // Whom a team's own chat works for, on whose models: whoever wrote last.
  const worksFor = chat?.teamChat?.yours ? "you" : chat?.teamChat?.worksFor?.name;
  const target = session?.target ?? chat?.target;
  const projects = useMemo(() => projectsQuery.data?.payload ?? [], [projectsQuery.data]);
  const project = projects.find((candidate) => candidate.id === (target?.type === "project" ? target.projectId : projectId));
  const projectNames = useMemo(() => new Map(projects.map((candidate) => [candidate.id, candidate.slug])), [projects]);
  const name = getMobileChatHeaderSessionName(chat);
  const { chats: needs } = useNeedsYouChats();
  // A chat that isn't there, in a project the user doesn't have (any more): its address leads nowhere, nor do the branch's views.
  const nowhere = !session && !!projectsQuery.data && !project;
  const navigation = nowhere ? null : resolveChatHeaderBranchNavigation({
    // A preview always supplies its own target, including before its window loads.
    routeProjectId: preview ? undefined : routeProjectId,
    routeBranchName: preview ? undefined : routeBranchName,
    sessionTarget: target,
  });
  // A team's own chat is the whole team's already: nothing to share or publish. Whose it is, the projects say, and a chat
  // without one itself.
  const team = useChatTeam(target);
  const viewerId = useViewerId();
  const known = target?.type === "workspace" ? target.ownerUserId === viewerId : projectsQuery.isError || !!project;
  // A workspace chat is shared by session alone; either is published
  // to the web from the same dialog.
  const shareTarget: Extract<ShareTarget, { kind: "session" }> | null = team || !known ? null : target?.type === "project"
    ? { kind: "session", sessionId, projectId: target.projectId, branchName: target.branchName, name: chat?.name }
    : target?.type === "workspace" ? { kind: "session", sessionId, projectId: null, branchName: null, name: chat?.name } : null;
  const sharesQuery = useTargetShares(shareTarget);
  const shares = sharesQuery.data?.status === 200 ? sharesQuery.data.payload : null;
  const publicationQuery = useSessionPublication(shareTarget ? sessionId : null);
  const published = publicationSummary(publicationQuery.data?.status === 200 ? publicationQuery.data.payload : null);
  // Who may prompt it as its owner, and who asks to.
  const promptAccessQuery = useSessionPromptAccess(shareTarget ? sessionId : null);
  const prompting = promptAccessSummary(promptAccessQuery.data?.status === 200 ? promptAccessQuery.data.payload : null);
  // Who reads it, and the teams' archives of it: a team archive never takes the
  // owner's own work out of their lists, so the Shared chip's popover says it, "Archived for Acme by Sam Lee, Nov 24".
  const read = !!shares && shares.shares.length + shares.members.length > 0;
  const sharing = read || published || prompting
    ? [
        read ? sharingSummary(shares.shares, shares.project?.slug, shares.members) : null,
        shares?.teamArchives.length ? teamArchivesSummary(shares.teamArchives) : null,
        prompting,
        published,
      ].filter(Boolean).join(". ")
    : undefined;
  // The branch's state: its remote, its stored state (merged, own work, the remote, the review; lifecycle) and whether
  // it is archived, its sessions (their links, and what its menu says of them) and its synced changes. The page's header
  // asks the server to refresh the branch's state when it opens (a preview doesn't).
  const remote = useBranchRemote(navigation?.projectId);
  const { state: branchState, archived: archivedBranch, absent } = useBranchFacts(navigation?.projectId, navigation?.branchName);
  const branchChats = useBranchChats(navigation?.projectId, navigation?.branchName);
  // A chat whose branch is gone has no repository state to show: asked for only once the project is known to have the
  // branch.
  const repositoryState = useBranchRepositoryState(navigation?.projectId, navigation?.branchName, branchState.known && archivedBranch !== undefined && !absent);
  // An archived branch keeps its views: its Git is read-only and its Shell says there is no checkout.
  const archived = !!archivedBranch;
  useBranchStateRefresh(navigation?.projectId, navigation?.branchName, !preview && branchState.known && !absent && archivedBranch === null);
  const git = useBranchGitView({
    projectId: navigation?.projectId,
    branchName: navigation?.branchName,
    remote,
    branch: branchState,
    sessions: branchChats,
    repository: repositoryState,
    preferredSessionId: sessionId,
    title: chat?.name ?? undefined,
  });
  const review = navigation ? git.review : null;
  const links = useMemo(() => headerLinks(chat?.workItems ?? [], review), [chat?.workItems, review]);
  // The page's chat's pinned messages, which its menu leads to: in the modal on a phone, else in a dialog.
  const { openPanel } = panels;
  const itemPlace = target?.type === "project" ? target : null;
  const pinnedHref = useCallback(
    (itemId: string) => transcriptItemHref(window.location.origin, { readOnly: false }, { sessionId, projectId: itemPlace?.projectId, branchName: itemPlace?.branchName }, itemId),
    [itemPlace?.branchName, itemPlace?.projectId, sessionId],
  );
  // New chat on the branch, as the branch's pages have it: the header's on a large desktop.
  const openNewChat = useOpenNewChat();
  const locationOf = (row: HeaderSummary) => (target ? subagentLocation(target, row.target, (id) => projectNames.get(id)) : undefined);
  const sessionLink = (row: HeaderSummary): ChatHeaderSessionLink => ({
    id: row.id,
    name: getMobileChatHeaderSessionName(row),
    href: getChatSessionHref(row.target, row.id),
    location: locationOf(row),
    execution: row.execution,
    agentRunning: row.agentRunning,
    agentWaiting: row.agentWaiting,
  });
  const parent = families.parentOf(sessionId);
  // Every subagent at any depth, each under the one that started it: the header's count and its list, and where the
  // header is compact, its menu's Sub-agents (n).
  const subagentRows = subagentTree(families, sessionId);
  const menuSubagents: ChatMenuSubagent[] = subagentRows.map(({ session: row, depth }) => ({
    id: row.id,
    name: getMobileChatHeaderSessionName(row),
    target: row.target,
    depth,
    location: locationOf(row),
    execution: row.execution,
    agentRunning: row.agentRunning,
    agentWaiting: row.agentWaiting,
  }));
  const menuChat: ChatMenuChat | null = target ? {
    id: sessionId,
    name: chat?.name ?? null,
    target,
    fixedMode: session?.fixedMode ?? chat?.fixedMode,
    parentSessionId: parent?.id ?? chat?.parentSessionId,
    parentName: parent ? getMobileChatHeaderSessionName(parent) : undefined,
    archive: session?.archive ?? null,
    teamChat: chat && "teamChat" in chat ? chat.teamChat : undefined,
    execution: chat && "execution" in chat ? chat.execution : undefined,
  } : null;
  // An archived conversation: the Archived chip beside its name.
  const sessionArchive = session?.archive ?? null;
  const projectName = project ? projectDisplayName(project) : projectId ? "Project" : "No project";
  const workerName = session ? session.workerLabel ?? "No worker" : undefined;
  const onNavigateToSession = (id: string) => {
    const destination = familyRows.find((row) => row.id === id)?.target;
    if (!destination) return;
    if (preview) preview.onOpenChat(destination, id);
    else navigateToChatSession(navigate, destination, id);
  };

  return (
    <>
      <BranchHeader
        placement={preview ? "dialog" : "page"}
        leading={leading}
        title={name}
        flagged={needs.get(sessionId)?.flagged}
        titleMark={sessionArchive ? <ArchivedChip archive={sessionArchive} /> : undefined}
        context={
          navigation ? (
            <HeaderPlaces
              first={project ? <ProjectNameLink projectId={navigation.projectId} name={projectName} /> : <span className={`${HEADER_PLACE} truncate`}>{projectName}</span>}
              separator="/"
              second={
                // As wide as the branch's name it shows, never wider: the line has no link where it shows none.
                <AppLink href={branchPageHref(navigation.projectId, navigation.branchName)} title={`${navigation.branchName}: the branch's page`} className={`flex ${HEADER_PLACE} rounded-sm hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/50`}>
                  <BranchName name={navigation.branchName} title={`${navigation.branchName}: the branch's page`} className="hover:underline" namespaceClassName="" hug />
                </AppLink>
              }
            />
          ) : (
            <span className="min-w-0 truncate">{[projectName, workerName].filter(Boolean).join(" · ")}</span>
          )
        }
        contextText={[navigation ? `${projectName} / ${navigation.branchName}` : projectName, workerName].filter(Boolean).join(" · ")}
        parentSession={parent ? sessionLink(parent) : undefined}
        onNavigateToSession={onNavigateToSession}
        review={
          navigation && remote !== undefined && !git.isPrimary
            ? {
                review,
                none: git.none,
                branchName: navigation.branchName,
              }
            : null
        }
        links={links}
        // On a large desktop the sub-agents are the sidebar's Agents tab, and the views its branch's tabs.
        subagents={
          subagentRows.length && !besideSidebar && !hasModal
            ? {
                sessions: subagentRows.map(({ session: row, depth }) => ({ ...sessionLink(row), depth })),
                activity: subagentActivity(subagentRows.map(({ session: row }) => row)),
                tableHref: sessionFamilyHref(sessionId),
                onShowDetails: () => setAgentsOpen(true),
              }
            : undefined
        }
        // The branch's views: beside the chat where the page has room for a panel, else (and in the preview) their pages.
        views={
          navigation && !besideSidebar && !hasModal
            ? {
                projectId: navigation.projectId,
                branchName: navigation.branchName,
                git: git.gitButton,
                chat: { sessionId, panel: !preview && panels.room ? { active: panels.activePanel, toggle: panels.togglePanel } : null },
              }
            : undefined
        }
        // The menu's New chat in same branch, which an archived conversation's menu leaves out too.
        newChat={
          besideSidebar && navigation && !sessionArchive
            ? { onOpen: () => openNewChat({ projectId: navigation.projectId, branchName: navigation.branchName }, folderOfChatNow(sessionId)), disabledReason: newChatUnavailable(branchState, archivedBranch) }
            : undefined
        }
        besideSidebar={besideSidebar}
        panel={hasModal ? <ChatModalButton /> : undefined}
        shared={team ? { summary: `Everyone in ${team.name} writes in this chat${worksFor ? `. It works for ${worksFor}` : ""}`, team } : sharing ? { summary: sharing, onManage: shareTarget ? () => setShareOpen(true) : undefined } : undefined}
        menu={
          menuChat
            ? ({ details, compact, sharing: phoneSharing }) => (
                <HeaderChatMenu
                  chat={menuChat}
                  displayName={name}
                  isOpenChat={preview ? preview.isOpenChat : true}
                  variant={preview ? "preview" : "header"}
                  phone={details || phoneSharing ? { details, sharing: phoneSharing } : undefined}
                  // Where the header has no room for its sub-agents menu, this menu lists them (a dialog on a phone); on a
                  // large desktop the sidebar's Agents tab does.
                  subagents={compact && menuSubagents.length && !besideSidebar && !hasModal ? menuSubagents : undefined}
                  // On a large desktop what the sidebar and the header hold leaves the menu.
                  sidebar={besideSidebar}
                  modal={hasModal}
                  pinned={preview ? undefined : { pins: panels.pins, hrefOf: pinnedHref, ...(hasModal ? { open: () => openPanel("pinned") } : {}) }}
                  // The branch's group, for a live branch on the chat's page; a preview opens no branch's pages.
                  // The header has the branch's views, so the group leaves them out.
                  branch={
                    navigation && !preview && !archived
                      ? {
                          target: { projectId: navigation.projectId, projectSlug: project?.slug ?? "", branchName: navigation.branchName },
                          state: branchState,
                          facts: { sessions: branchChats.chats?.count ?? null, busy: branchChats.chats?.busy.length ?? 0, ownBusy: branchChats.chats?.busy.includes(sessionId), processes: 0 },
                          views: false,
                        }
                      : undefined
                  }
                  onOpenChat={preview ? () => preview.onOpenChat(menuChat.target, sessionId) : undefined}
                  onNavigateToSession={preview?.onOpenChat}
                  onDeleted={preview?.onDeleted}
                />
              )
            : undefined
        }
      />
      {shareTarget ? <ShareDialog target={shareTarget} open={shareOpen} onOpenChange={setShareOpen} /> : null}
      {agentsOpen ? (
        <AgentsDialog
          sessionId={sessionId}
          // Latest's preview opens a chat its own way; elsewhere the Agents list opens it in the app.
          onNavigate={preview ? (targetSessionId, target) => target && preview.onOpenChat(target, targetSessionId) : undefined}
          onClose={() => setAgentsOpen(false)}
        />
      ) : null}
    </>
  );
}

/** The header's menu. What runs on the branch is read only while the menu shows, as a row's menu in the sidebar reads
 * it: the list of everything that runs changes all the time, and the header shows none of it. */
function HeaderChatMenu({ branch, ...props }: Omit<ComponentProps<typeof ChatActionsMenu>, "onActiveChange">) {
  const [active, setActive] = useState(false);
  const processes = useProcessCounts(branch?.target.projectId ?? null, active && !!branch);
  const running = branch ? (processes.byBranch[branchProcessKey(branch.target.projectId, branch.target.branchName)] ?? 0) : 0;
  return <ChatActionsMenu {...props} branch={branch ? { ...branch, facts: { ...branch.facts, processes: running } } : undefined} onActiveChange={setActive} />;
}
