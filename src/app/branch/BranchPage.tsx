/**
 * The branch page, `/b/<project>/<branch>`: the branch's overview for its
 * owner, where the header's Chats (n) leads. Its sessions, yours and
 * teammates', in the list's rows; its review; its git state against the primary
 * branch and the remote; who reads it; and what you may do with it. The header
 * over it names the branch and holds its switch.
 */
import { useMemo, useState } from "react";
import { Link } from "@richie-router/react";
import { AlertTriangle, ArrowDown, ArrowUp, CircleCheck, CloudDownload, CloudOff, FileDiff, GitBranch, GitMerge, Loader2, Plus, Share2, Users } from "lucide-react";
import { Button } from "@/components/ui/button";
import { APP_ROUTE_PATHS, resolveRoutePath } from "@/app/route-paths";
import { useOpenNewChat } from "@/app/chat/new-chat-selection";
import { ProjectHistoryNotice } from "@/app/components/ProjectHistoryNotice";
import { repositorySplitWords } from "@/app/components/RepositoryMatchNotice";
import { fullyMerged, NEW_COMMITS_WORDS, remoteUnavailableWords, unpushedWords, unpushedWork } from "@/app/sidebar/branch-state";
import { ShareDialog } from "@/app/teams/share-dialog";
import { AppLink, PersonAvatar, relativeTime } from "@/app/teams/team-ui";
import { TeamBranchActionButtons } from "@/app/teams/team-branch-actions";
import { teamBranchesOf, useOwnBranchTeams } from "@/app/components/TeammateSessions";
import { cn } from "@/lib/utils";
import { teamBranchPath, teamPath } from "../../../shared/teams";
import { BranchOverview, OverviewFact } from "./BranchOverview";
import { newChatUnavailable } from "./BranchPageHeader";
import { BranchSessionList } from "./BranchSessionList";
import { useBranchPageActions } from "./branch-actions";
import { countChatsAndSubagents } from "@/app/chat-counts";
import { plural } from "./branch-git";
import { capitalized } from "./branch-review";
import { ReviewDetails } from "./header-chips";
import {
  branchMenuFacts,
  branchTeammates,
  useBranchFacts,
  useBranchGitView,
  useBranchProcessRuns,
  useBranchReaders,
  useBranchRemote,
  useBranchRepositoryState,
  useBranchSessions,
  useProject,
  useProjectWithoutHistory,
  type BranchReader,
} from "./use-branch-data";

/** What a team reads of your work on the branch, after its name. */
function readsWords(reader: BranchReader, projectName: string): string {
  if (reader.reads === "project") return `reads every chat of ${projectName}`;
  if (reader.reads === "branch") return "reads every chat on this branch";
  return `reads ${countChatsAndSubagents(reader.chats, reader.subagents)} of yours on this branch`;
}

export function BranchPage({ projectId, branchName }: { projectId: string; branchName: string }) {
  const project = useProject(projectId);
  const remote = useBranchRemote(projectId);
  const { state: branch, archived, absent } = useBranchFacts(projectId, branchName);
  // A project without history has no branch yet: the page says where the project stands instead of what the branch lacks.
  const history = useProjectWithoutHistory(projectId);
  const withoutHistory = absent ? history : null;
  const processes = useBranchProcessRuns(projectId, branchName);
  const sessions = useBranchSessions(projectId, branchName);
  // Asked for only once the branch list and the archive say the project has the branch: a gone one has no state.
  const state = useBranchRepositoryState(projectId, branchName, branch.known && archived !== undefined && !absent);
  const openNewChat = useOpenNewChat();
  const [shareOpen, setShareOpen] = useState(false);
  const live = !archived && branch.branchId !== null;
  // Who reads it: the teams that read your work on it, by any share, and the teams you read teammates' sessions on it through.
  const { readers, known: readersKnown } = useBranchReaders(projectId, branchName, sessions);
  const teammates = useMemo(() => branchTeammates(sessions), [sessions]);
  const git = useBranchGitView({ projectId, branchName, remote, branch, sessions, repository: state });
  const { isPrimary, noun, review } = git;
  const primaryName = git.primaryBranch ?? "the primary branch";
  const facts = useMemo(() => branchMenuFacts(sessions, processes.length), [sessions, processes.length]);
  const { share, actions, dialogs } = useBranchPageActions({ target: { projectId, projectSlug: project?.project.slug ?? "", branchName }, state: branch, archived, facts });
  // The teams that read work on the branch, and what you may do for each: as one of their admins, or because your work on it is shared with them.
  const ownChats = useMemo(() => ({ [branchName]: sessions.own }), [branchName, sessions.own]);
  const ancestorsOf = useMemo(() => (sessionId: string) => sessions.projectFamilies.ancestorsOf(sessionId), [sessions.projectFamilies]);
  const ownTeams = useOwnBranchTeams(ownChats, ancestorsOf);
  const teamEntries = teamBranchesOf(sessions.teammates, branchName, ownTeams.get(branchName));
  const managedTeams = sessions.teammates.repositoryKey ? teamEntries.filter((entry) => entry.canManage) : [];
  const manageKey = managedTeams.map((entry) => entry.team.slug).join(",");
  const manage = useMemo(() => (manageKey ? manageKey.split(",") : []), [manageKey]);
  const unavailable = newChatUnavailable(branch, archived);
  const gitPageUrl = resolveRoutePath(APP_ROUTE_PATHS.branchGit, { projectId, branchName }) ?? "/";
  const repositoryKey = sessions.teammates.repositoryKey;
  // A team's link leads to what it reads of the branch: its permanent branch page, where the repository is known.
  const teamHref = (slug: string) => (repositoryKey ? teamBranchPath(slug, repositoryKey, branchName) : teamPath(slug));
  // Never a blanket negative while a team reads something here (nor before the shares are read): with teammates'
  // sessions on it, it says that your own sessions on it aren't read.
  const nobody = readers.length || !readersKnown ? null : teammates.length ? (sessions.own.length ? "No team reads your chats on it." : null) : "No team reads it.";
  const reasons = [...new Set(actions.flatMap((action) => (action.reason ? [action.reason] : [])))];

  const remoteFacts = (() => {
    // A name the project has no branch of: its sessions outlived it, or they are teammates' in their own checkouts.
    if (absent)
      return [
        <OverviewFact key="absent" icon={<CloudOff />} tone="muted">
          {sessions.own.length
            ? "This branch is gone; its chats remain. The project's Branches page deletes them."
            : "Your project has no branch of this name: these chats are your teammates', in their own checkouts."}
        </OverviewFact>,
      ];
    // The stored state's remote, as the header and the rows have it.
    if (remote === undefined || (!branch.git && !branch.known)) return [<OverviewFact key="remote" icon={<Loader2 className="animate-spin" />} tone="muted">Reading the branch's state…</OverviewFact>];
    if (!remote) return [<OverviewFact key="remote" icon={<CloudOff />} tone="muted">The project has no remote.</OverviewFact>];
    // The project's URL and its GitHub repository part: nothing of the remote is read until the user chooses.
    if (remote.match?.state === "split")
      return [
        <OverviewFact key="split" icon={<AlertTriangle />} tone="warn">
          {repositorySplitWords(remote.url, remote.match)} Its remote state shows again once you choose which repository the project uses, in{" "}
          <Link to={APP_ROUTE_PATHS.projectSettingsSection} params={{ projectId, section: "repository" }} className="underline underline-offset-2">
            its settings
          </Link>
          .
        </OverviewFact>,
      ];
    const stored = branch.git?.remote;
    if (!branch.git || !stored || stored.state === "unknown")
      return [<OverviewFact key="remote" icon={<Loader2 className="animate-spin" />} tone="muted">{stored?.error ? remoteUnavailableWords(stored, relativeTime) : "The remote hasn't been read yet."}</OverviewFact>];
    const facts = [];
    if (stored.state === "missing") facts.push(<OverviewFact key="missing" icon={<CloudOff />} tone="warn">Not on the remote ({remote.host ?? "remote"}) yet.</OverviewFact>);
    const unpushed = stored.state === "missing" ? null : unpushedWords(unpushedWork(branch.git));
    if (unpushed) facts.push(<OverviewFact key="ahead" icon={<ArrowUp />} tone="warn">{unpushed}.</OverviewFact>);
    if ((stored.state === "behind" || stored.state === "diverged") && stored.behind)
      facts.push(<OverviewFact key="behind" icon={<ArrowDown />} tone="warn">{plural(stored.behind, "commit")} behind the remote{stored.state === "diverged" ? ", and commits of its own: merge or rebase in its checkout." : "."}</OverviewFact>);
    if (stored.state === "new_commits") facts.push(<OverviewFact key="new" icon={<CloudDownload />} tone="warn">{NEW_COMMITS_WORDS}</OverviewFact>);
    if (stored.state === "in_step" && !unpushed) facts.push(<OverviewFact key="remote" icon={<CircleCheck />}>Pushed, in step with the remote.</OverviewFact>);
    if (stored.error) facts.push(<OverviewFact key="unavailable" icon={<AlertTriangle />} tone="muted">{remoteUnavailableWords(stored, relativeTime)}</OverviewFact>);
    return facts;
  })();
  // Merged and own work against the project's primary branch, by its name.
  const own = branch.git && !isPrimary && branch.branchId !== null ? branch.git : null;
  const commits = own?.ownWork.commits ?? null;

  return (
    <>
      <BranchOverview
        label={`Branch ${branchName}`}
        heading={<h1 className="sr-only">{branchName}</h1>}
        notice={
          withoutHistory ? <ProjectHistoryNotice project={{ id: projectId, slug: project?.project.slug ?? "This project" }} view={withoutHistory} purpose="page" /> : null
        }
        sessions={{
          id: "branch-sessions",
          title: sessions.loaded && sessions.chats + sessions.subagents ? countChatsAndSubagents(sessions.chats, sessions.subagents) : "Chats",
          action: (
            // New Chat with the project and this branch chosen, as the header's New chat.
            <Button variant="outline" size="sm" disabled={!!unavailable} title={unavailable} onClick={() => openNewChat({ projectId, branchName })}>
              <Plus />
              New chat
            </Button>
          ),
          content: sessions.loaded ? (
            <>
              <BranchSessionList
                project={{ id: projectId, slug: project?.project.slug ?? "", label: project?.name ?? "Project" }}
                branchName={branchName}
                projectChats={sessions.projectChats}
                ownRoots={sessions.ownRoots}
                teammateRoots={sessions.teammateRoots}
                teammateFamilies={sessions.teammates.families}
                teams={sessions.teammates.teams}
                repositoryKey={sessions.teammates.repositoryKey}
                facts={facts}
                manage={manage}
                emptyText={unavailable ? "No chat is on this branch." : "No chat is on this branch yet. New chat starts one."}
              />
              {/* Why New chat can't start one here, beside the list it would add to, unless the notice above says it. */}
              {unavailable && !withoutHistory ? <p className="mt-2 text-xs text-muted-foreground">{unavailable}</p> : null}
            </>
          ) : (
            <p role="status" className="flex items-center gap-2 px-2 py-4 text-sm text-muted-foreground">
              <Loader2 className="size-4 animate-spin" />
              Loading the branch's chats…
            </p>
          ),
        }}
        facts={[
          // The review: a linked one wherever it is; none on a branch that could have one (not the primary branch, a project with a remote and history), with Create pull request where the provider can.
          review || (!isPrimary && remote && withoutHistory === null)
            ? { id: "branch-review", title: capitalized(noun), content: <ReviewDetails review={review} none={review ? null : { noun, facts: [], reviewFacts: [], ...(git.none?.unknown ? { unknown: git.none.unknown } : {}), create: git.none?.create }} branchName={branchName} /> }
            : null,
          withoutHistory === null && {
            id: "branch-git",
            title: "Git",
            action: absent ? null : (
              <Button asChild variant="ghost" size="xs">
                <AppLink href={gitPageUrl}>Open Git</AppLink>
              </Button>
            ),
            content: (
              <ul className="space-y-1.5">
                {isPrimary ? <OverviewFact icon={<GitBranch />}>The project's primary branch.</OverviewFact> : null}
                {branch.lifecycle === "creating" ? <OverviewFact icon={<Loader2 className="animate-spin" />} tone="muted">Being created…</OverviewFact> : null}
                {branch.lifecycle === "deleting" ? <OverviewFact icon={<Loader2 className="animate-spin" />} tone="muted">Being deleted, with its chats.</OverviewFact> : null}
                {branch.lifecycle === "deletion-failed" ? (
                  <OverviewFact icon={<AlertTriangle />} tone="bad">
                    Deleting it failed{branch.deletionError ? `: ${branch.deletionError}` : ""}. Retry deletion… is under Actions.
                  </OverviewFact>
                ) : null}
                {remoteFacts}
                {own ? (
                  fullyMerged(own) ? (
                    <OverviewFact icon={<GitMerge className="text-violet-600 dark:text-violet-400" />}>Merged into {primaryName}.</OverviewFact>
                  ) : own.merged && commits ? (
                    <OverviewFact icon={<GitMerge className="text-violet-600 dark:text-violet-400" />}>
                      Merged into {primaryName}, with {plural(commits, "commit")} since.
                    </OverviewFact>
                  ) : commits ? (
                    <OverviewFact icon={<span className="mx-[3px] mt-[5px] size-2 shrink-0 rounded-full bg-amber-700 dark:bg-amber-400" />}>
                      {plural(commits, "commit")} that {commits === 1 ? "isn't" : "aren't"} in {primaryName}.
                    </OverviewFact>
                  ) : commits === 0 ? (
                    <OverviewFact icon={<CircleCheck />} tone="muted">
                      No commits that aren't in {primaryName}.
                    </OverviewFact>
                  ) : null
                ) : null}
                {state && !state.isLoading && !(state.error && !state.isStale) ? (
                  <OverviewFact icon={<FileDiff />} tone={state.filesChanged ? "default" : "muted"}>
                    {state.filesChanged ? (
                      <>
                        {plural(state.filesChanged, "file")} changed, not committed{" "}
                        <span className="tabular-nums text-emerald-700 dark:text-emerald-400">+{state.additions.toLocaleString()}</span>{" "}
                        <span className="tabular-nums text-red-700 dark:text-red-400">−{state.deletions.toLocaleString()}</span>
                      </>
                    ) : (
                      "No uncommitted changes."
                    )}
                  </OverviewFact>
                ) : null}
                {state?.error && !state.isStale ? (
                  <OverviewFact icon={<AlertTriangle />} tone="bad">
                    Git status unavailable: {state.error}
                  </OverviewFact>
                ) : null}
              </ul>
            ),
          },
          // On a team's own project everyone in the team does, as the header's team says.
          !project?.project.team && {
            id: "branch-readers",
            title: "Who reads it",
            action:
              share && branch.lifecycle !== "deleting" && branch.lifecycle !== "deletion-failed" ? (
                <Button variant="ghost" size="xs" onClick={() => setShareOpen(true)}>
                  <Share2 />
                  Share…
                </Button>
              ) : null,
            content: (
              <ul className="space-y-1.5">
                {readers.map((reader) => (
                  <OverviewFact key={reader.team.id} icon={<Users />}>
                    <AppLink href={teamHref(reader.team.slug)} className="font-medium hover:underline">
                      {reader.team.name}
                    </AppLink>
                    <span className="text-muted-foreground"> {readsWords(reader, project?.name ?? "the project")}</span>
                  </OverviewFact>
                ))}
                {nobody ? (
                  <OverviewFact icon={<Users />} tone="muted">
                    {nobody}
                  </OverviewFact>
                ) : null}
                {teammates.length ? (
                  <li className="pt-1">
                    <p className="mb-1 text-xs text-muted-foreground">Teammates with chats on it</p>
                    <ul className="space-y-1">
                      {teammates.map(({ person, chats, subagents, teams }) => (
                        <li key={person.id} className="flex min-w-0 items-start gap-1.5">
                          <PersonAvatar person={person} className="mt-0.5 size-4 text-[9px]" />
                          <span className="min-w-0 break-words">
                            {person.name}
                            <span className="text-muted-foreground">
                              {" · "}
                              {countChatsAndSubagents(chats, subagents)}, through{" "}
                              {teams.map((team, position) => (
                                <span key={team.slug}>
                                  {position ? (position === teams.length - 1 ? " and " : ", ") : null}
                                  <AppLink href={teamHref(team.slug)} className="hover:text-foreground hover:underline">
                                    {team.name}
                                  </AppLink>
                                </span>
                              ))}
                            </span>
                          </span>
                        </li>
                      ))}
                    </ul>
                  </li>
                ) : null}
              </ul>
            ),
          },
          actions.length || managedTeams.length
            ? {
                id: "branch-actions",
                title: "Actions",
                content: (
                  <div className="flex flex-wrap gap-2">
                    {actions.map((action) => (
                      <Button
                        key={action.key}
                        variant="outline"
                        size="sm"
                        disabled={!!action.reason}
                        title={action.reason ?? undefined}
                        onClick={action.onSelect}
                        className={cn(action.destructive && "text-destructive hover:text-destructive")}
                      >
                        {action.icon}
                        {action.label}
                      </Button>
                    ))}
                    {managedTeams.map(({ team, archive }) => (
                      <TeamBranchActionButtons key={team.slug} target={{ team, repositoryKey: sessions.teammates.repositoryKey!, branchName }} teamArchive={archive ?? null} />
                    ))}
                    {/* What can't be done now says why, beside the buttons. */}
                    {reasons.map((reason) => (
                      <p key={reason} className="w-full text-xs text-muted-foreground">
                        {reason}
                      </p>
                    ))}
                  </div>
                ),
              }
            : null,
        ]}
      />
      {dialogs}
      {shareOpen && live ? <ShareDialog target={{ kind: "branch", projectId, branchName }} open onOpenChange={setShareOpen} /> : null}
    </>
  );
}
