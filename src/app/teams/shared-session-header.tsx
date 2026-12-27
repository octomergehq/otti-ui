import { useMemo, useRef, useState, type ReactNode } from "react";
import { useNavigate } from "@richie-router/react";
import { Archive, ArrowRight, Check, EllipsisVertical, Eye, Files, FileText, GitBranch, Globe, Link as LinkIcon, ListChevronsUpDown, Loader2, Search } from "lucide-react";
import { DropdownMenuItem, DropdownMenuSeparator } from "@/components/ui/dropdown-menu";
import { api } from "@/api/client";
import { APP_ROUTE_PATHS } from "@/app/route-paths";
import { useExpandAllToolWork } from "@/app/chat/chat-expansion-state";
import { useChatSearchControl } from "@/app/chat/chat-search-state";
import { useOptionalChatSidePanel, type BranchPanelView } from "@/app/chat/chat-side-panel";
import { ChatModalButton } from "@/app/chat/chat-sidebar/chat-modal-button";
import { searchConversationShortcut } from "@/app/chat/chat-sidebar/shortcuts";
import { AgentsDialog } from "@/app/chat/chat-sidebar/agents-tab";
import { PinnedDialog, PinnedMenuItem } from "@/app/chat/chat-sidebar/pinned-tab";
import { ChatAccessContext, type ChatAccess } from "@/app/chat/chat-access";
import { showTranscriptItem, transcriptItemHref } from "@/app/chat/transcript-link";
import type { ChatPin } from "../../../shared/chat-pins";
import { useChatSubagents, type ChatSubagent } from "@/app/chat/chat-sidebar/tabs/use-chat-subagents";
import { ConversationFilesDialog } from "@/app/chat/conversation-files";
import { ChatCommandsDialog, CommandsMenuItem } from "@/app/chat/running-processes-dialog";
import type { GitButtonState } from "@/app/branch/branch-git";
import type { BranchViewsProps } from "@/app/branch/branch-views";
import type { HeaderSubagents } from "@/app/branch/header-subagents";
import { BranchHeader } from "@/app/branch/BranchHeader";
import { headerLinks, reviewFromRecord } from "@/app/branch/branch-review";
import { ArchivedChip } from "@/app/archive/session-archive";
import { BackButton, type ChatHeaderSessionLink } from "@/app/components/MobileChatHeader";
import { subagentActivity, type SubagentLocation } from "@/app/components/session-family";
import { SubagentsMenuSub, type SubagentEntry } from "@/app/components/subagent-list";
import { BranchName } from "@/app/sidebar/BranchName";
import { MenuItem, MenuSeparator, RowMenu } from "@/app/sidebar/menu";
import { TeammateSessionMenuItems, type TeammateMenuSession } from "@/app/sidebar/TeammateSessionMenu";
import { SessionUsageDialog, SessionUsageMenuItem } from "@/app/usage/SessionUsageDialog";
import { coarsePointer } from "@/app/takeover/device";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { copyTeamSessionLink, TeamMenuDialogs, type TeamMenuDialog } from "./team-session-actions";
import { isTeamBranchView, useTeamSessionGitButton } from "./team-branch-view-panel";
import { AppLink, PersonAvatar } from "./team-ui";
import { readerSessionName, useReaderSessionInfo, type ReaderSessionInfo, type SharedSessionInfo } from "./shared-session-info";
import { useReaderSessionNavigation } from "./reader-navigation";
import { teamChatSessionQueryKey, teamSessionsBasePath } from "@/app/chat/chat-session-registry";
import { getChatSessionHref } from "@/app/chat/session-navigation";
import { useSignedInUserId } from "@/app/public/signed-in-user";
import { readerFileSource } from "@/lib/worker-file-cache";
import { isPublicReadTeam, publicSessionPath, publicSessionTextPath } from "../../../shared/public-sessions";

/** What a published conversation's head says it is, after whose it is: published, or published as part of the chat
 * that started it. */
function PublishedMark({ published }: { published: string | null }) {
  if (!published) return null;
  return (
    <>
      <span aria-hidden="true" className="shrink-0">·</span>
      <span className="flex shrink-0 items-center gap-1">
        <Globe className="size-3" aria-hidden="true" />
        {published}
      </span>
    </>
  );
}

/** A teammate's views of the session's branch: Shell and Settings are its owner's. */
const READER_BRANCH_VIEWS: readonly BranchPanelView[] = ["git", "code"];
const NO_PINS: readonly ChatPin[] = [];
/** The Git button while the team's read of the branch's state hasn't come. */
const UNKNOWN_GIT: GitButtonState = { ahead: 0, behind: 0, newCommits: false, changes: null, dot: false, words: "Git", parts: [] };

const asPartOf = (sessionName: string | null) => `as part of ${sessionName ? `“${sessionName}”` : "the session that started it"}`;

function shareDescription(info: SharedSessionInfo): string {
  const share = info.shares[0];
  if (!share) return info.sharedWithYou?.depth ? asPartOf(info.sharedWithYou.sharedSessionName) : "";
  if (share.depth > 0) return asPartOf(share.sharedSessionName);
  if (share.kind === "branch") return `all sessions on ${share.branchName}`;
  if (share.kind === "project") return `all sessions of project ${info.session.projectSlug}`;
  return "this session";
}

/** Where a teammate's sub-agent works beyond the session's checkout, as the menus name it: nothing on its branch. */
function subagentLocationOf(subagent: ChatSubagent, branchName: string): SubagentLocation | undefined {
  const place = subagent.place;
  if (!place || "workspace" in place) return undefined;
  return place.project || place.branch !== branchName ? place : undefined;
}

/**
 * The ⋮ menu's head, which says what a Read-only button would (the header has none): that the session is read-only,
 * who shared it with which team, or with the reader in it, and how, whose it is, and what its owner's archive means for
 * its reader. Words, not an item: nothing in it is chosen.
 */
function ReadOnlyNote({ info, frozen, own: ownPublished }: { info: ReaderSessionInfo; frozen: string | null; own: boolean }) {
  // A published conversation: published by its owner, read by anyone with the link.
  if (info.publication) {
    const via = info.publication.depth > 0 ? ` as part of ${info.publication.sessionName ? `“${info.publication.sessionName}”` : "the chat that started it"}` : "";
    return (
      <div role="note" aria-label="Read-only" className="px-2 pt-1.5 pb-2 text-xs text-muted-foreground [overflow-wrap:anywhere]">
        <p className="flex items-center gap-1.5 font-semibold text-foreground/80">
          <Globe className="size-3.5 shrink-0" aria-hidden="true" />
          Published to the web
        </p>
        <p className="mt-1 leading-4">
          {ownPublished ? "You published this chat" : `${info.session.owner.name} published this chat`}
          {via}: anyone with the link reads it, read-only. Only {ownPublished ? "you work" : `${info.session.owner.name} works`} in it.
        </p>
        {frozen ? (
          <p className="mt-1.5 flex items-start gap-1.5">
            <Archive className="mt-px size-3.5 shrink-0" aria-hidden="true" />
            <span>{frozen}</span>
          </p>
        ) : null}
      </div>
    );
  }
  const own = !!info.sourceSessionPath;
  // The team reads it, or only the members its owner chose do.
  const wholeTeam = info.shares.length > 0;
  const sharer = info.shares[0]?.sharedBy ?? info.session.owner;
  const how = shareDescription(info);
  const teamName = <span className="font-medium text-foreground">{info.team.name}</span>;
  return (
    <div role="note" aria-label="Read-only" className="px-2 pt-1.5 pb-2 text-xs text-muted-foreground [overflow-wrap:anywhere]">
      <p className="flex items-center gap-1.5 font-semibold text-foreground/80">
        <Eye className="size-3.5 shrink-0" aria-hidden="true" />
        Read-only
      </p>
      <p className="mt-1 leading-4">
        {own ? (
          <>You share this session with {wholeTeam ? null : "specific members of "}{teamName}</>
        ) : wholeTeam ? (
          <>Shared with {teamName} by {sharer.name}</>
        ) : (
          <><span className="font-medium text-foreground">Shared with you</span> in {teamName} by {sharer.name}, not with the whole team</>
        )}
        {how ? <> · {how}</> : null}
      </p>
      {own ? null : (
        <p className="mt-1.5 flex items-center gap-1.5">
          <PersonAvatar person={info.session.owner} className="size-4" />
          <span className="min-w-0">{info.session.owner.name}'s session</span>
        </p>
      )}
      {frozen ? (
        <p className="mt-1.5 flex items-start gap-1.5">
          <Archive className="mt-px size-3.5 shrink-0" aria-hidden="true" />
          <span>{frozen}</span>
        </p>
      ) : null}
    </div>
  );
}

/**
 * The reader's ⋮ menu (its head holds what a Read-only button would say), in this order:
 * Open source session for the owner reading their own session through the team; the Read-only note; the branch's team
 * page; the header's details where it has no room for them (with the branch's Git and Code, which open beside the chat,
 * or over it where the page has no room); below a large desktop Sub-agents (n) where the header is compact, Commands…,
 * Usage & cost… and Files… (on a large desktop they are the sidebar's tabs, as on the owner's chat); Pinned messages…
 * while some are, where the page has no sidebar; Search conversation
 * and Expand all tool work; then what the session's menu in the reader's sidebar has (`TeammateSessionMenuItems`: Copy
 * link, Archive for me, and for everyone in the team), read while the menu shows (`getTeamSessionReaderMenu`); a
 * published conversation's reader has Copy link and View text (its text, `/p/<id>.txt`) there instead. Each bar
 * (compact and wide) mounts its own instance so opening one menu never triggers queries or opens the hidden bar's menu.
 */
function SharedChatMenu({
  team,
  sessionId,
  info,
  ownChatHref,
  name,
  frozen,
  details,
  compact,
  sidebar,
  subagents,
  pins,
  onOpenSubagent,
  onAgents,
  onCommands,
  onUsage,
  onFiles,
  onPinned,
  onTeamDialog,
}: {
  team: string;
  sessionId: string;
  info: ReaderSessionInfo;
  /** The reader's own chat, when they are its owner reading it here. */
  ownChatHref: string | null;
  name: string;
  frozen: string | null;
  details: ReactNode;
  compact: boolean;
  sidebar: boolean;
  /** The session's sub-agents the team reads, for Sub-agents (n) where the header is compact; null without any. */
  subagents: { entries: SubagentEntry[]; summary: string } | null;
  /** The chat's pinned messages where the page has no sidebar; else none. */
  pins: readonly ChatPin[];
  onOpenSubagent: (sessionId: string) => void;
  onAgents: (trigger: HTMLButtonElement | null) => void;
  onCommands: (trigger: HTMLButtonElement | null) => void;
  onUsage: (trigger: HTMLButtonElement | null) => void;
  onFiles: (trigger: HTMLButtonElement | null) => void;
  onPinned: (trigger: HTMLButtonElement | null) => void;
  onTeamDialog: (dialog: TeamMenuDialog) => void;
}) {
  const search = useChatSearchControl();
  const [expandAll, setExpandAll] = useExpandAllToolWork();
  const trigger = useRef<HTMLButtonElement>(null);
  const [open, setOpen] = useState(false);
  // What an item opened (a dialog, the search's field) takes the focus the closing menu would return to its trigger.
  const dialogOpening = useRef(false);
  const own = !!ownChatHref;
  // A published conversation's reader is anyone: nothing of theirs or of a team is read.
  const publicRead = isPublicReadTeam(team);
  const [copied, setCopied] = useState(false);
  const copyPublicLink = () =>
    void navigator.clipboard.writeText(`${window.location.origin}${publicSessionPath(sessionId)}`).then(() => {
      setCopied(true);
      setTimeout(() => setCopied(false), 1500);
    });
  // What the reader's own lists and teams say of it, read while the menu shows: its owner, reading it through the team,
  // has their own menu for that in their chat.
  const readerMenu = api.getTeamSessionReaderMenu.useQuery({
    queryKey: ["getTeamSessionReaderMenu", team, sessionId],
    queryData: { params: { team, sessionId } },
    enabled: open && !own && !publicRead,
    staleTime: 0,
    retry: false,
  });
  const facts = readerMenu.data?.status === 200 ? readerMenu.data.payload : null;
  const teammate: TeammateMenuSession | null = facts
    ? {
        id: info.session.id,
        branchName: info.session.branchName,
        repositoryKey: info.session.repositoryKey,
        owner: info.session.owner,
        archived: !!info.session.archived,
        team: facts.teams[0] ?? { slug: info.team.slug, name: info.team.name, wholeTeam: info.shares.length > 0 },
        teams: facts.teams,
        place: facts.place,
        manage: facts.manage,
        manageSession: facts.manageSession,
        readerProjectId: facts.readerProjectId,
      }
    : null;
  return (
    // As the owner's header menu: a dropdown on every screen, whose items close it as they open a page in place.
    <RowMenu
      open={open}
      onOpenChange={setOpen}
      sheet={false}
      focusBack={coarsePointer() ? "always" : "keyboard"}
      label={`Actions for ${info.session.owner.name}'s session ${name}`}
      trigger={
        <Button ref={trigger} variant="ghost" size="icon" className="shrink-0 rounded-full" aria-label="Shared chat actions">
          <EllipsisVertical className="size-5" />
        </Button>
      }
      contentClassName={cn("max-h-[var(--radix-dropdown-menu-content-available-height)] w-80 overflow-y-auto", compact ? "max-w-[calc(100vw-1rem)]" : "max-w-none")}
      onCloseAutoFocus={(event) => {
        if (dialogOpening.current) event.preventDefault();
        dialogOpening.current = false;
      }}
    >
      {ownChatHref ? (
        <>
          <DropdownMenuItem asChild className="cursor-pointer font-medium text-primary focus:text-primary [&_svg]:text-primary">
            <AppLink href={ownChatHref}>
              <ArrowRight />
              {publicRead ? "Open your chat" : "Open source session"}
            </AppLink>
          </DropdownMenuItem>
          <DropdownMenuSeparator />
        </>
      ) : null}
      <ReadOnlyNote info={info} frozen={frozen} own={own} />
      <DropdownMenuSeparator />
      {info.branchPath && info.session.branchName !== null ? (
        <MenuItem icon={<GitBranch />} href={info.branchPath} hint="The branch's team page">
          <span className="flex min-w-0 items-baseline gap-1 font-mono text-[13px]">
            <span className="shrink-0">{info.session.projectSlug} /</span>
            <BranchName name={info.session.branchName} namespaceClassName="" className="min-w-0" />
          </span>
        </MenuItem>
      ) : info.session.branchName !== null ? (
        // The branch of a published conversation, or of one shared with specific members, which has no page outside its
        // owner's: where it works, in words.
        <p className="flex min-w-0 items-baseline gap-1 px-2 py-1.5 font-mono text-[13px] text-muted-foreground">
          <GitBranch className="size-3.5 shrink-0 self-center" aria-hidden="true" />
          <span className="shrink-0">{info.session.projectSlug} /</span>
          <BranchName name={info.session.branchName} namespaceClassName="" className="min-w-0" />
        </p>
      ) : (
        // An account workspace chat: no branch, so no branch page, code or Git.
        <p className="px-2 py-1.5 text-xs text-muted-foreground">{info.session.owner.name}'s chat without a project: no branch, code or Git.</p>
      )}
      {details ? details : null}
      <DropdownMenuSeparator />
      {sidebar ? null : (
        <>
          {compact && subagents ? (
            <SubagentsMenuSub
              subagents={subagents.entries}
              summary={subagents.summary}
              onOpen={(subagent) => {
                setOpen(false);
                onOpenSubagent(subagent.id);
              }}
              onShowDetails={() => {
                dialogOpening.current = true;
                onAgents(trigger.current);
              }}
            />
          ) : null}
          {/* The commands the sidebar's Commands lists on a large desktop: the running ones and the last that finished. */}
          <CommandsMenuItem
            sessionId={sessionId}
            team={team}
            open={open}
            onSelect={() => {
              dialogOpening.current = true;
              onCommands(trigger.current);
            }}
          />
          <SessionUsageMenuItem
            sessionId={sessionId}
            team={team}
            open={open}
            onSelect={() => {
              dialogOpening.current = true;
              onUsage(trigger.current);
            }}
          />
          {/* The files its messages link, attach and save that a teammate may open, and the images its model saw. */}
          <DropdownMenuItem
            onSelect={() => {
              dialogOpening.current = true;
              onFiles(trigger.current);
            }}
          >
            <Files />
            Files…
          </DropdownMenuItem>
          <DropdownMenuSeparator />
        </>
      )}
      {pins.length ? (
        <PinnedMenuItem
          pins={pins}
          onSelect={() => {
            dialogOpening.current = true;
            onPinned(trigger.current);
          }}
        />
      ) : null}
      <MenuItem
        icon={<Search />}
        keys={searchConversationShortcut()}
        onSelect={() => {
          // As in the owner's menu: closed first, the menu lets the search's field take the focus, and the keys typed next.
          setOpen(false);
          dialogOpening.current = true;
          search.openSearch(trigger.current);
        }}
      >
        Search conversation
      </MenuItem>
      <MenuItem icon={<ListChevronsUpDown />} onSelect={() => setExpandAll(!expandAll)}>
        <span className="flex items-center gap-2">
          Expand all tool work
          {expandAll ? <Check className="ml-auto size-4" aria-label="On" /> : null}
        </span>
      </MenuItem>
      <MenuSeparator />
      {/* What the session's menu in the reader's sidebar has; its owner reading it through the team copies its link, and
          anyone reading a published conversation its public link, or opens its text, which another agent reads from
          its link (`/p/<id>.txt`). */}
      {publicRead ? (
        <>
          <MenuItem icon={copied ? <Check /> : <LinkIcon />} onSelect={copyPublicLink}>
            {copied ? "Copied" : "Copy link"}
          </MenuItem>
          <MenuItem icon={<FileText />} href={publicSessionTextPath(sessionId)} external hint="The chat as text, for another agent to read">
            View text
          </MenuItem>
        </>
      ) : own ? (
        <MenuItem icon={<LinkIcon />} onSelect={() => void copyTeamSessionLink(team, sessionId)}>
          Copy link
        </MenuItem>
      ) : teammate ? (
        <TeammateSessionMenuItems
          session={teammate}
          displayName={name}
          open={open}
          // A sub-agent whose parent the reader doesn't read is a conversation of its own to them, as in their sidebar.
          nested={!!info.parent}
          pageTeam={team}
          onTeamDialog={(dialog) => {
            dialogOpening.current = true;
            onTeamDialog(dialog);
          }}
        />
      ) : readerMenu.isError ? (
        <MenuItem icon={<LinkIcon />} onSelect={() => void copyTeamSessionLink(team, sessionId)}>
          Copy link
        </MenuItem>
      ) : (
        <p role="status" className="flex items-center gap-2 px-2 py-1.5 text-xs text-muted-foreground">
          <Loader2 className="size-3.5 animate-spin" aria-hidden="true" />
          Reading your choices…
        </p>
      )}
    </RowMenu>
  );
}

/**
 * A teammate's session's header: the branch header without a switch, since
 * the branch isn't the reader's. Its title names the session, the line under
 * it starts with the readable parent session for a subagent ("↰ Subagent of
 * …", moved to the menu on phones), followed by the owner's project and branch
 * and whose it is ("storefront / ft/checkout-v2 · Priya Shah"); then the
 * branch's review and the session's links; and its menu, whose head says it is
 * read-only, who shared it with which team and how (where Shared would be, the
 * header has no Read-only button). A session its owner archived (frozen) has
 * the Archived chip beside its name, as the owner's chat does, and its menu
 * says so.
 *
 * Below a large desktop it has what the chat's sidebar has there, as the owner's
 * header does: the sub-agents the team reads (their dropdown, Sub-agents (n) in
 * the compact menu, and the Agents dialog), the branch's Git and Code, which
 * open beside the chat where the page has room for the panel and over it where
 * it hasn't (a teammate has no pages for them), and Commands…. On a phone they
 * are the tabs of the chat's modal, which a button before the menu opens.
 */
export function SharedSessionHeader({ team, sessionId, onBack, needsYou, leading, actions: pageActions }: {
  /** The team the session is read through; `PUBLIC_READ_TEAM` for a published conversation (`/p/<session>`), which
   * anyone reads as a teammate does. */
  team: string;
  sessionId: string;
  /** The phone's way back, and how many other chats need the reader, which it says. */
  onBack?: () => void;
  needsYou?: number;
  /** What starts the header in place of the way back (a signed-out visitor's: the home link). */
  leading?: ReactNode;
  /** The page's own actions before the menu (a signed-out visitor's Sign in). */
  actions?: ReactNode;
}) {
  const navigate = useNavigate();
  const openReaderSession = useReaderSessionNavigation();
  const publicRead = isPublicReadTeam(team);
  const info = useReaderSessionInfo(team, sessionId).info;
  // The chat's sidebar beside the header, on a large desktop.
  const panels = useOptionalChatSidePanel();
  const besideSidebar = panels?.sidebar != null;
  // The chat's modal on a phone, with the same tabs.
  const hasModal = panels?.modal != null;
  // The reader's own chat when they are its owner: reading it through the team, its writable view
  // (`sourceSessionPath`); reading it published, signed in as its owner, their chat (its place from the page's read).
  const viewerId = useSignedInUserId();
  const publishedSession = api.getPublicChatSession.useQuery({
    queryKey: [...teamChatSessionQueryKey(team, sessionId)],
    queryData: { params: { sessionId } },
    enabled: false,
  });
  const publishedTarget = publishedSession.data?.status === 200 ? publishedSession.data.payload.target : null;
  const ownChatHref = publicRead
    ? info && viewerId !== null && viewerId === info.session.owner.id && publishedTarget ? getChatSessionHref(publishedTarget, sessionId) : null
    : (info?.sourceSessionPath ?? null);
  // The chat's pinned messages, and how this reader reads the chat, for the dialog that lists them.
  const pins = panels?.pins ?? NO_PINS;
  const readerOwnerName = ownChatHref ? null : (info?.session.owner.name ?? null);
  const access = useMemo<ChatAccess>(() => ({ readOnly: true, team, basePath: teamSessionsBasePath(team), ownerName: readerOwnerName, viewerId }), [readerOwnerName, team, viewerId]);
  // Below a large desktop (once the page is measured, so that a large desktop's header never shows them for a frame),
  // the header has what the sidebar has there.
  const belowSidebar = !!info && !!panels && !besideSidebar && !hasModal && panels.room !== null;
  // The branch's Git and Code open beside the chat where the page has room for the side panel, as the owner's views
  // do, and over it where it hasn't (shared-session-page.tsx): a teammate has no pages for them.
  const teamGit = useTeamSessionGitButton(belowSidebar && info?.session.branchName != null ? team : null, sessionId);
  const request = panels?.request ?? null;
  const shownView = panels ? (panels.activePanel ?? (panels.room === false && request && isTeamBranchView(request.view) ? request.view : null)) : null;
  const views: BranchViewsProps | undefined =
    // An account workspace chat has no branch: no Git or Code.
    info && panels && belowSidebar && info.session.projectSlug !== null && info.session.branchName !== null
      ? {
          projectId: info.session.projectSlug,
          branchName: info.session.branchName,
          git: teamGit ?? UNKNOWN_GIT,
          chat: { sessionId, panel: { active: shownView, toggle: panels.togglePanel } },
          reader: { views: READER_BRANCH_VIEWS },
        }
      : undefined;
  // The sub-agents the team reads, as the owner's header lists theirs: the wide bar's dropdown, Sub-agents (n) in the
  // compact menu, both opening the Agents dialog.
  const family = useChatSubagents({ sessionId, team, enabled: belowSidebar });
  const branchName = info?.session.branchName ?? "";
  const subagentEntries = useMemo(
    () => family.subagents.map((subagent): SubagentEntry => ({ ...subagent.execution, id: subagent.id, name: subagent.name, href: subagent.href, depth: subagent.depth, location: subagentLocationOf(subagent, branchName) })),
    [family.subagents, branchName],
  );
  const subagentStatus = useMemo(
    () => (subagentEntries.length ? subagentActivity(subagentEntries, family.ownerName ? { ownerName: family.ownerName } : {}) : null),
    [subagentEntries, family.ownerName],
  );
  const [dialog, setDialog] = useState<null | "files" | "usage" | "agents" | "commands" | "pinned">(null);
  // The menu's button that opened a dialog, which gets the focus back unless the dialog navigated away.
  const dialogReturn = useRef<HTMLButtonElement | null>(null);
  const navigating = useRef(false);
  const name = readerSessionName(info);
  // The branch's review record, drawn as every surface draws it: noun, label and state (draft included), Open on its host.
  const review = info?.review ? reviewFromRecord(info.review) : null;
  const links = headerLinks(info?.session.workItems ?? [], review);
  // Its owner archived it, or its branch: frozen for everyone, and teammates keep reading it until a team archives it.
  const frozen = info?.session.archived
    ? ownChatHref
      ? "You archived this session: it's read-only until you unarchive it."
      : `${info.session.owner.name} archived this session: it's read-only until they unarchive it.`
    : null;

  const parentSession: ChatHeaderSessionLink | undefined = info?.parent
    ? {
        id: info.parent.id,
        name: info.parent.name?.trim() || "its parent session",
        href: info.parent.path,
        execution: info.parent.execution,
        agentRunning: info.parent.agentRunning,
        agentWaiting: info.parent.agentWaiting,
      }
    : undefined;
  const onNavigateToSession = info ? (targetSessionId: string) => openReaderSession(team, targetSessionId) : undefined;
  // A published conversation's: published by its own publication, or as part of the conversation that started it.
  const published = info?.publication
    ? info.publication.depth > 0
      ? `Published as part of ${info.publication.sessionName ? `“${info.publication.sessionName}”` : "the chat that started it"}`
      : "Published"
    : null;
  // The team's dialogs the menu's For everyone in <team> opens (Archive for…, Remove from…).
  const [teamDialog, setTeamDialog] = useState<TeamMenuDialog | null>(null);

  return (
    <>
      <BranchHeader
        leading={leading ?? <BackButton onBack={onBack} needsYou={needsYou} />}
        title={name}
        titleMark={frozen ? <ArchivedChip title={frozen} /> : undefined}
        context={
          info && info.branchPath && info.session.branchName !== null ? (
            <>
              <span className="min-w-0 shrink truncate">{info.session.projectSlug}</span>
              <span aria-hidden="true" className="shrink-0">/</span>
              {/* As wide as the branch's name it shows, never wider: the owner's name follows it, and the line has no link
                  where it shows none. Where the line is too narrow, its namespace gives way first. */}
              <AppLink href={info.branchPath} title={`${info.session.branchName}: the branch's team page`} className="flex min-w-0 rounded-sm hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/50">
                <BranchName name={info.session.branchName} title={`${info.session.branchName}: the branch's team page`} className="hover:underline" namespaceClassName="" hug />
              </AppLink>
              <span aria-hidden="true" className="shrink-0">·</span>
              <span className="min-w-0 shrink truncate">{info.session.owner.name}</span>
            </>
          ) : info && info.session.branchName !== null ? (
            // The branch of a published conversation, or of one shared with specific members, which has no page outside
            // its owner's: where it works, in words.
            <>
              <span className="min-w-0 shrink truncate">{info.session.projectSlug}</span>
              <span aria-hidden="true" className="shrink-0">/</span>
              <BranchName name={info.session.branchName} title={info.session.branchName} namespaceClassName="" hug />
              <span aria-hidden="true" className="shrink-0">·</span>
              {publicRead ? <PersonAvatar person={info.session.owner} className="size-4 shrink-0 text-[9px]" /> : null}
              <span className="min-w-0 shrink truncate">{info.session.owner.name}</span>
              <PublishedMark published={published} />
            </>
          ) : info ? (
            <>
              <span className="shrink-0">Chats</span>
              <span aria-hidden="true" className="shrink-0">·</span>
              {publicRead ? <PersonAvatar person={info.session.owner} className="size-4 shrink-0 text-[9px]" /> : null}
              <span className="min-w-0 shrink truncate">{info.session.owner.name}</span>
              <PublishedMark published={published} />
            </>
          ) : (
            <span className="truncate">{publicRead ? "Published chat" : "Team session"}</span>
          )
        }
        contextText={
          info
            ? `${info.session.branchName !== null ? `${info.session.projectSlug} / ${info.session.branchName}` : "Chats"} · ${info.session.owner.name}${published ? ` · ${published}` : ""}`
            : publicRead ? "Published chat" : "Team session"
        }
        parentSession={parentSession}
        onNavigateToSession={onNavigateToSession}
        review={review && info?.session.branchName ? { review, none: null, branchName: info.session.branchName } : null}
        links={links}
        subagents={
          belowSidebar && subagentStatus
            ? ({
                sessions: subagentEntries,
                activity: subagentStatus,
                onShowDetails: () => {
                  navigating.current = false;
                  dialogReturn.current = null;
                  setDialog("agents");
                },
              } satisfies HeaderSubagents)
            : undefined
        }
        // The owner reading their own session here: the way back to it; and the page's own (a visitor's Sign in).
        actions={
          ownChatHref || pageActions ? (
            <>
              {pageActions}
              {ownChatHref ? (
                <Button asChild variant="outline" size="sm" className="h-7 shrink-0 gap-1.5 px-2.5 text-xs">
                  <AppLink href={ownChatHref}>
                    {publicRead ? "Open your chat" : "Open source session"}
                    <ArrowRight className="size-3.5" aria-hidden="true" />
                  </AppLink>
                </Button>
              ) : null}
            </>
          ) : undefined
        }
        views={views}
        besideSidebar={besideSidebar}
        panel={info && hasModal ? <ChatModalButton /> : undefined}
        menu={info ? ({ details, compact }) => (
          <SharedChatMenu
            team={team}
            sessionId={sessionId}
            info={info}
            ownChatHref={ownChatHref}
            name={name}
            frozen={frozen}
            details={details}
            compact={compact}
            sidebar={besideSidebar || hasModal}
            subagents={subagentStatus ? { entries: subagentEntries, summary: subagentStatus.summary } : null}
            pins={besideSidebar ? NO_PINS : pins}
            onOpenSubagent={(subagentId) => onNavigateToSession?.(subagentId)}
            onAgents={(trigger) => {
              navigating.current = false;
              dialogReturn.current = trigger;
              setDialog("agents");
            }}
            onCommands={(trigger) => {
              navigating.current = false;
              dialogReturn.current = trigger;
              setDialog("commands");
            }}
            onUsage={(trigger) => {
              navigating.current = false;
              dialogReturn.current = trigger;
              setDialog("usage");
            }}
            onFiles={(trigger) => {
              navigating.current = false;
              dialogReturn.current = trigger;
              setDialog("files");
            }}
            onPinned={(trigger) => {
              // On a phone the chat's modal has them, as it has its other tabs.
              if (hasModal) return panels?.openPanel("pinned");
              navigating.current = false;
              dialogReturn.current = trigger;
              setDialog("pinned");
            }}
            onTeamDialog={setTeamDialog}
          />
        ) : undefined}
      />
      {dialog === "usage" && info ? (
        <SessionUsageDialog
          key={`${team}:${sessionId}`}
          sessionId={sessionId}
          team={team}
          displayName={name}
          ownerName={ownChatHref ? null : info.session.owner.name}
          onNavigateToTeamSession={(targetTeam, targetSessionId) => {
            navigating.current = true;
            openReaderSession(targetTeam, targetSessionId);
          }}
          onClose={() => setDialog(null)}
          returnFocus={() => {
            if (!navigating.current) dialogReturn.current?.focus();
          }}
        />
      ) : null}
      {dialog === "agents" && info ? (
        <AgentsDialog key={`${team}:${sessionId}`} sessionId={sessionId} team={team} onClose={() => setDialog(null)} returnFocus={() => dialogReturn.current?.focus()} />
      ) : null}
      {dialog === "commands" && info ? (
        <ChatCommandsDialog key={`${team}:${sessionId}`} sessionId={sessionId} team={team} onClose={() => setDialog(null)} returnFocus={() => dialogReturn.current?.focus()} />
      ) : null}
      {dialog === "pinned" ? (
        // Its rows name who wrote each message as the transcript does for this reader.
        <ChatAccessContext.Provider value={access}>
          <PinnedDialog
            key={`${team}:${sessionId}`}
            sessionId={sessionId}
            pins={pins}
            hrefOf={(itemId) => transcriptItemHref(window.location.origin, access, { sessionId }, itemId)}
            onShow={showTranscriptItem}
            onClose={() => setDialog(null)}
            returnFocus={() => dialogReturn.current?.focus({ preventScroll: true })}
          />
        </ChatAccessContext.Provider>
      ) : null}
      <TeamMenuDialogs dialog={teamDialog} onClose={() => setTeamDialog(null)} />
      {dialog === "files" && info ? (
        <ConversationFilesDialog
          key={sessionId}
          sessionId={sessionId}
          displayName={name}
          // The owner reading their own session here reads "your" where a teammate reads the owner's name.
          reader={readerFileSource(team, ownChatHref ? null : info.session.owner.name)}
          onClose={() => setDialog(null)}
          returnFocus={() => dialogReturn.current?.focus()}
        />
      ) : null}
    </>
  );
}
