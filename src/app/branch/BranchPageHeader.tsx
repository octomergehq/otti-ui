/**
 * The branch header on a branch's own pages: Code, Git, Shell, Settings and
 * the branch page (the sidebar design, section 6). Its title is the branch's
 * name over project · the remote's host; beside it the branch's review and its
 * sessions' links; on its right Chats (n) and the views Git (with the branch's
 * git state), Shell, Code and Settings, going from page to page, then New chat
 * (New Chat with the project and the branch chosen), Shared and the branch's menu.
 */
import { useMemo, useState, type ReactNode } from "react";
import { useLocation } from "@richie-router/react";
import { APP_ROUTE_PATHS, isRoutePathActive, resolveRoutePath } from "@/app/route-paths";
import type { ArchivedBranchRow } from "@/app/archive/archive-model";
import { useOpenNewChat } from "@/app/chat/new-chat-selection";
import type { BranchRowState } from "@/app/sidebar/branch-state";
import { ShareDialog, sharingSummary, useTargetShares } from "@/app/teams/share-dialog";
import { AppLink } from "@/app/teams/team-ui";
import { uniqueWorkItems, type WorkItem } from "../../../shared/work-items";
import { BranchHeader } from "./BranchHeader";
import { BranchHeaderMenu } from "./branch-actions";
import { headerLinks } from "./branch-review";
import type { BranchPage } from "./branch-views";
import { branchMenuFacts, useBranchFacts, useBranchGitView, useBranchProcesses, useBranchRemote, useBranchRepositoryState, useBranchSessions, useBranchStateRefresh, useProject } from "./use-branch-data";

/** Which of the branch's pages shows. */
export function useBranchView(projectId: string, branchName: string): BranchPage {
  const { pathname } = useLocation();
  const params = { projectId, branchName };
  if (isRoutePathActive(pathname, APP_ROUTE_PATHS.branchCode, params)) return "code";
  if (isRoutePathActive(pathname, APP_ROUTE_PATHS.branchGit, params)) return "git";
  if (isRoutePathActive(pathname, APP_ROUTE_PATHS.branchShell, params)) return "shell";
  if (isRoutePathActive(pathname, APP_ROUTE_PATHS.branchSettings, params, { fuzzy: true })) return "settings";
  return "sessions";
}

/** A place of a header's context line (`HeaderPlaces`): never wider than its whole name, and as narrow as the line
 * needs. */
export const HEADER_PLACE = "min-w-0 max-w-max flex-1";

/**
 * A header's context of two places, such as a project and its branch, with their separator: each whole while the line
 * has room for both, and where it hasn't, each up to half of it, what one doesn't need going to the other. The places
 * grow alike from nothing and stop at their whole width (`HEADER_PLACE`). A cap of half the line instead would cut a
 * long name also where there is room to spare, as the line is only as wide as its words. The header measures the pair
 * as the row it is (`data-header-group`, use-header-fold.ts).
 */
export function HeaderPlaces({ first, separator, second }: { first: ReactNode; separator: string; second: ReactNode }) {
  return (
    <span data-header-group="" className="flex min-w-0 items-center gap-1">
      {first}
      <span aria-hidden="true" className="shrink-0">
        {separator}
      </span>
      {second}
    </span>
  );
}

/** The project's name, which leads to the project's page, at its Chats, where the page opens. */
export function ProjectNameLink({ projectId, name }: { projectId: string; name: string }) {
  const href = resolveRoutePath(APP_ROUTE_PATHS.projectSessions, { projectId }) ?? "/";
  return (
    <AppLink href={href} title={`${name}: the project's page`} className={`${HEADER_PLACE} truncate rounded-sm hover:text-foreground hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/50`}>
      {name}
    </AppLink>
  );
}

/** The links of a branch's sessions, newest session first, each URL once. */
export function branchSessionLinks(sessions: ReadonlyArray<{ updatedAt: string; workItems?: readonly WorkItem[] | null }>): WorkItem[] {
  return uniqueWorkItems([...sessions].sort((left, right) => right.updatedAt.localeCompare(left.updatedAt)).flatMap((session) => session.workItems ?? []));
}

/** Why New chat can't open New Chat on the branch now: it is archived, being deleted, or not in the project. */
export function newChatUnavailable(state: BranchRowState, archived: ArchivedBranchRow | null | undefined): string | undefined {
  if (archived) return "An archived branch takes no new chats. Unarchive it first.";
  if (state.lifecycle === "deleting") return "This branch is being deleted.";
  if (state.lifecycle === "deletion-failed") return "Its deletion failed: retry it first.";
  if (state.known && state.branchId === null && state.lifecycle !== "creating") return "This branch isn't in the project.";
  return undefined;
}

export function BranchPageHeader({ projectId, branchName, leading }: { projectId: string; branchName: string; leading: ReactNode }) {
  const view = useBranchView(projectId, branchName);
  const project = useProject(projectId);
  const remote = useBranchRemote(projectId);
  const { state: branch, archived, absent } = useBranchFacts(projectId, branchName);
  const processes = useBranchProcesses(projectId, branchName);
  const sessions = useBranchSessions(projectId, branchName);
  // Asked for only once the branch list and the archive say the project has the branch: a gone one has no state.
  const state = useBranchRepositoryState(projectId, branchName, branch.known && archived !== undefined && !absent);
  const openNewChat = useOpenNewChat();
  const [shareOpen, setShareOpen] = useState(false);
  const live = !archived && branch.branchId !== null;
  // A team's own project is the whole team's already: nothing of it to share.
  const sharesQuery = useTargetShares(live && project && !project.project.team ? { kind: "branch", projectId, branchName } : null);
  const shares = sharesQuery.data?.status === 200 ? sharesQuery.data.payload : null;
  const sharing = shares?.shares.length ? sharingSummary(shares.shares, shares.project?.slug) : undefined;
  // The header asks the server to refresh the branch's state when it opens.
  useBranchStateRefresh(projectId, branchName, branch.known && live);
  const git = useBranchGitView({ projectId, branchName, remote, branch, sessions, repository: state });
  const review = git.review;
  const links = useMemo(() => headerLinks(branchSessionLinks([...sessions.own, ...sessions.teammateSessions]), review), [sessions.own, sessions.teammateSessions, review]);
  const projectName = project?.name ?? "Project";
  const host = remote === undefined ? null : remote ? (remote.host ?? "remote") : "no remote";
  return (
    <>
      <BranchHeader
        leading={leading}
        title={branchName}
        titleIsBranch
        context={
          host ? (
            <HeaderPlaces first={<ProjectNameLink projectId={projectId} name={projectName} />} separator="·" second={<span className={`${HEADER_PLACE} truncate`}>{host}</span>} />
          ) : (
            <ProjectNameLink projectId={projectId} name={projectName} />
          )
        }
        contextText={[projectName, host].filter(Boolean).join(" · ")}
        // No review on the primary branch; none where the project has no remote.
        review={git.isPrimary || remote === undefined ? null : { review, none: git.none, branchName }}
        links={links}
        views={{ projectId, branchName, git: git.gitButton, page: { current: view, chats: sessions.loaded && (sessions.chats || !sessions.subagents) ? sessions.chats : undefined } }}
        newChat={{ onOpen: () => openNewChat({ projectId, branchName }), disabledReason: newChatUnavailable(branch, archived) }}
        shared={
          project?.project.team
            ? { summary: `Everyone in ${project.project.team.name} works on this branch`, team: project.project.team }
            : sharing
              ? { summary: sharing, onManage: () => setShareOpen(true) }
              : undefined
        }
        menu={({ details, sharing: phoneSharing }) => (
          <BranchHeaderMenu
            target={{ projectId, projectSlug: project?.project.slug ?? "", branchName }}
            state={branch}
            archived={archived}
            facts={branchMenuFacts(sessions, processes)}
            details={details}
            shareHint={phoneSharing}
          />
        )}
      />
      {shareOpen && live ? <ShareDialog target={{ kind: "branch", projectId, branchName }} open onOpenChange={setShareOpen} /> : null}
    </>
  );
}
