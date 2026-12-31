/**
 * A teammate's session's menu, in the sidebar, the session table and on the team page. None of the owner's actions:
 * they are absent, not disabled. Open in each team that reads it (on the team's own page: Open), Details (what its row
 * leaves out, on the rows of the sidebar, the branch page and the team page: SessionDetails.tsx) and Copy link (its team
 * link); then the reader's own choices, which only their own lists follow and nobody else sees
 * (reader-choices.ts): Archive for me (E), or Unarchive for me where it is archived for them (by their own choice, or
 * by their teams); Archive branch for me (the owner's sessions on that branch, now and later), or Unarchive branch for
 * me where that choice is what archived it for them; and Unarchive my branch… where the reader's own branch of that
 * name is archived (and none of that name is live). Then, per team the reader may act for, "For everyone in <team>"
 * (team-session-actions.tsx): Archive for <team>… and Remove from <team>… (the conversation's: the team's admins;
 * Unarchive for <team> where the team archived it), and Archive branch for <team>… (the branch's: admins and its
 * contributors, while the team hasn't archived it).
 *
 * The conversation's items are its main session's: a sub-agent has no Archive of its own (`nested`, as the reader's
 * own sessions' menu). It offers no way to continue the teammate's session: a session of the reader's would have
 * neither their worker nor their files; the reader points their own agent at it with its link instead.
 *
 * The shared session's page has the same items in its ⋮ menu (`TeammateSessionMenuItems`, shared-session-header.tsx),
 * with what the page reads of the session and of the reader (`getTeamSessionReaderMenu`), without Open in the team it
 * shows the session in.
 */
import { Fragment, useEffect, useState, type ReactNode } from "react";
import { api } from "@/api/client";
import { useNavigate } from "@richie-router/react";
import { Archive, ArchiveRestore, ArrowUpRight, Link as LinkIcon, MoreHorizontal, Users } from "lucide-react";
import { APP_ROUTE_PATHS } from "@/app/route-paths";
import { useArchiveDialogs } from "@/app/archive/archive-dialogs";
import { archivedBranchTarget } from "@/app/archive/archive-model";
import { ChatFolderMenu } from "@/app/folders/MoveToFolder";
import { archiveForMe, unarchiveForMe, type ReaderChoiceSubject } from "@/app/teams/reader-choices";
import { copyTeamSessionLink, TeamMenuDialogs, TeamSessionMenuGroup, type TeamMenuDialog } from "@/app/teams/team-session-actions";
import { personFirstName } from "../../../shared/session-execution";
import { useProjectBranches } from "./branch-state";
import type { TeammateListSession } from "./list-data";
import { MenuItem, MenuSeparator, RowMenu } from "./menu";
import { HOVER_BUTTON } from "./row-parts";
import { useRows } from "./rows-context";

/** What a teammate's session's menu reads of it: its row's facts in a list, or what a shared session's page reads of it
 * and of the reader (`getTeamSessionReaderMenu`). */
export type TeammateMenuSession = Pick<
  TeammateListSession,
  "id" | "branchName" | "repositoryKey" | "owner" | "archived" | "team" | "teams" | "place" | "manageSession" | "readerProjectId" | "manage"
>;

/** Archive for me's subject: the conversation, by its session, named as its row names it. */
const conversationSubject = (session: TeammateMenuSession, displayName: string): ReaderChoiceSubject => ({
  target: { kind: "session", sessionId: session.id },
  name: displayName,
  ownerName: personFirstName(session.owner.name),
});

/** Archive branch for me's subject: every teammate's session on the branch of that name in the repository (an account
 * workspace conversation is on none). */
const branchSubject = (session: TeammateMenuSession, branchName: string): ReaderChoiceSubject => ({
  target: { kind: "branch", repositoryKey: session.repositoryKey, branchName },
  name: branchName,
  ownerName: personFirstName(session.owner.name),
});

/** Whether the conversation is archived for the reader, for whatever reason: their own choice (the conversation's, or
 * its branch's), or the archives of every team they read it through. */
export const archivedForMe = (session: TeammateMenuSession) => session.place.archived;

/**
 * Archive for me, or Unarchive for me where the conversation is archived for the reader (by their own choice, or by
 * their teams: Unarchive for me then keeps it in their lists): the menu's item, and the E key of a teammate's
 * conversation's row in the sidebar and on the team page. The toast offers Undo.
 */
export function toggleArchiveForMe(session: TeammateMenuSession, displayName: string) {
  const subject = conversationSubject(session, displayName);
  return archivedForMe(session) ? unarchiveForMe([subject]) : archiveForMe([subject]);
}

/**
 * The menu's items, for a row's menu and a shared session's page's ⋮ (`pageTeam`: the team the page shows it in, whose
 * Open in… it leaves out). `open`: the menu shows, so the reader's own branch is read. `details`: Details
 * (`DetailsMenuSub`), on a row that leaves them out. Team dialogs open through `onTeamDialog`, which the menu's owner
 * renders (`TeamMenuDialogs`) outside the menu as it closes.
 */
export function TeammateSessionMenuItems({
  session,
  displayName,
  open,
  nested = false,
  teamPage = false,
  pageTeam = null,
  details,
  onTeamDialog,
}: {
  session: TeammateMenuSession;
  displayName: string;
  open: boolean;
  nested?: boolean;
  teamPage?: boolean;
  pageTeam?: string | null;
  details?: ReactNode;
  onTeamDialog: (dialog: TeamMenuDialog) => void;
}) {
  const rows = useRows();
  const navigate = useNavigate();
  const openArchiveDialog = useArchiveDialogs();
  // The reader's own branch of that name, read while the menu is open: an archived one is offered to unarchive.
  const projectId = session.readerProjectId;
  const branches = useProjectBranches(projectId, open && !!projectId);
  const payload = branches.data?.status === 200 ? branches.data.payload : undefined;
  const mine = payload?.branches.some((branch) => branch.branchName === session.branchName) ?? false;
  const archivedBranch = payload?.archived?.find((branch) => branch.branchName === session.branchName);
  // Its project's slug, as the sidebar's rows know it, else (a shared session's page) as the reader's projects say it.
  const listedSlug = projectId ? rows.projectSlug(projectId) : undefined;
  const projects = api.getProjects.useQuery({ queryKey: ["getProjects"], queryData: {}, enabled: open && !!projectId && !listedSlug });
  const slug = listedSlug ?? (projects.data?.status === 200 ? projects.data.payload.find((project) => project.id === projectId)?.slug : undefined);
  const teams = teamPage ? [session.team] : session.teams.length ? session.teams : [session.team];
  const owner = personFirstName(session.owner.name);
  const choice = session.place.choice;
  // Its branch: none for an account workspace conversation, whose menu has no branch items.
  const branchName = session.branchName;
  // What Archive branch for me would do is done already when the branch's choice is what archived it for the reader.
  const branchArchivedForMe = choice?.scope === "branch" && choice.choice === "archived";
  const openIn = (team: { slug: string }) => void navigate({ to: APP_ROUTE_PATHS.teamSession, params: { team: team.slug, sessionId: session.id } });
  const otherTeams = pageTeam ? teams.filter((team) => team.slug !== pageTeam) : teams;
  // The link more people open: a team's that reads it, before one where it is shared with the reader alone.
  const linkTeam = session.team.wholeTeam ? session.team : (teams.find((team) => team.wholeTeam) ?? session.team);
  const branchWords = (
    <>
      {owner}'s chats on <span className="font-mono">{session.branchName}</span>, now and later.
    </>
  );
  const branchBackWords = (
    <>
      {owner}'s chats on <span className="font-mono">{session.branchName}</span> come back to your lists.
    </>
  );
  return (
    <>
      {teamPage ? (
        <MenuItem icon={<ArrowUpRight />} onSelect={() => openIn(session.team)}>
          Open
        </MenuItem>
      ) : (
        otherTeams.map((team) => (
          <MenuItem key={team.slug} icon={<Users />} onSelect={() => openIn(team)}>
            Open in {team.name}
          </MenuItem>
        ))
      )}
      {details}
      <MenuItem icon={<LinkIcon />} onSelect={() => void copyTeamSessionLink(pageTeam ?? linkTeam.slug, session.id)}>
        Copy link
      </MenuItem>
      <MenuSeparator />
      {nested || teamPage || archivedForMe(session) ? null : <ChatFolderMenu chat={{ id: session.id, name: displayName, projectId: session.readerProjectId }} />}
      {nested ? null : archivedForMe(session) ? (
        <MenuItem icon={<ArchiveRestore />} shortcut="E" onSelect={() => void toggleArchiveForMe(session, displayName)}>
          Unarchive for me
        </MenuItem>
      ) : (
        <MenuItem icon={<Archive />} shortcut="E" onSelect={() => void toggleArchiveForMe(session, displayName)}>
          Archive for me
        </MenuItem>
      )}
      {branchName === null ? null : branchArchivedForMe ? (
        <MenuItem icon={<ArchiveRestore />} hint={branchBackWords} onSelect={() => void unarchiveForMe([branchSubject(session, branchName)])}>
          Unarchive branch for me
        </MenuItem>
      ) : (
        <MenuItem icon={<Archive />} hint={branchWords} onSelect={() => void archiveForMe([branchSubject(session, branchName)])}>
          Archive branch for me
        </MenuItem>
      )}
      {projectId && slug && !mine && archivedBranch ? (
        <MenuItem
          icon={<ArchiveRestore />}
          hint={
            <>
              Your <span className="font-mono">{session.branchName}</span> is archived.
            </>
          }
          onSelect={() => openArchiveDialog({ kind: "unarchive", branches: [archivedBranchTarget({ id: projectId, slug }, archivedBranch)] })}
        >
          Unarchive my branch…
        </MenuItem>
      ) : null}
      {teams.map((team) => {
        const archives = session.place.teamArchives.filter((archive) => archive.team.slug === team.slug);
        // The conversation's actions are the team's admins' (`manageSession`; its owner's own menu is the other), the
        // branch's its admins' and contributors' (`manage`), while the team hasn't archived the branch: unarchiving or
        // removing a branch for the team stays on the branch's places. An account workspace conversation has no branch.
        const mayConversation = !nested && session.manageSession.includes(team.slug);
        const mayBranch = branchName !== null && (session.manage ?? []).includes(team.slug) && !archives.some((archive) => archive.scope === "branch");
        if (!mayConversation && !mayBranch) return null;
        return (
          <Fragment key={team.slug}>
            <MenuSeparator />
            <TeamSessionMenuGroup
              team={team}
              session={
                mayConversation
                  ? { team: { slug: team.slug, name: team.name }, sessionId: session.id, name: displayName, owner: session.owner, own: false, frozen: !!session.archived }
                  : null
              }
              sessionArchived={archives.some((archive) => archive.scope === "session")}
              branch={mayBranch ? { team: { slug: team.slug, name: team.name }, repositoryKey: session.repositoryKey, branchName } : null}
              onDialog={onTeamDialog}
            />
          </Fragment>
        );
      })}
    </>
  );
}

export function TeammateSessionMenu({
  session,
  displayName,
  open,
  onOpenChange,
  onActiveChange,
  nested = false,
  teamPage = false,
  details,
}: {
  session: TeammateListSession;
  displayName: string;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** Whether it holds something open (itself, a team dialog): a row mounts it meanwhile. */
  onActiveChange?: (active: boolean) => void;
  /** A sub-agent's row under its conversation: the conversation's items are its main session's. */
  nested?: boolean;
  /** On the team's own page (one team, `session.team`): Open opens it there. */
  teamPage?: boolean;
  /** Details (`DetailsMenuSub`), on a row that leaves them out. */
  details?: ReactNode;
}) {
  const [teamDialog, setTeamDialog] = useState<TeamMenuDialog | null>(null);
  const active = open || teamDialog !== null;
  useEffect(() => {
    onActiveChange?.(active);
  }, [active, onActiveChange]);
  useEffect(() => () => onActiveChange?.(false), [onActiveChange]);
  return (
    <>
      <RowMenu
        open={open}
        onOpenChange={onOpenChange}
        label={`Actions for ${session.owner.name}'s ${nested ? "sub-agent" : "chat"} ${displayName}`}
        trigger={
          <button
            type="button"
            tabIndex={-1}
            aria-label={`Actions for ${session.owner.name}'s ${nested ? "sub-agent" : "chat"} ${displayName}`}
            title="Actions"
            data-row-menu-button=""
            onClick={(event) => event.stopPropagation()}
            onKeyDown={(event) => event.stopPropagation()}
            className={HOVER_BUTTON}
          >
            <MoreHorizontal />
          </button>
        }
      >
        <TeammateSessionMenuItems session={session} displayName={displayName} open={open} nested={nested} teamPage={teamPage} details={details} onTeamDialog={setTeamDialog} />
      </RowMenu>
      <TeamMenuDialogs dialog={teamDialog} onClose={() => setTeamDialog(null)} />
    </>
  );
}
