/**
 * `/t/<team>/<repository>/tree/<branch>`: a branch's permanent team page, which
 * a pull request can link. It is the branch's overview for a reader: every
 * session of the branch shared with the team, across members' projects for the
 * same repository, in the team page's rows (src/app/team-list/), each with its
 * sub-agents at work wherever they work; its review; who reads it; and what the
 * reader may do: copy its link, and archive it for the team or remove it from
 * the team where they may. A member's git state is in their own checkout and
 * isn't the team's to read. It follows the change feed, as the team page does:
 * nothing polls.
 *
 * A branch its owners archived for themselves is no team archive: the page
 * still lists its sessions, frozen, with "archived" for their status, says the
 * archive is its owners' ("Archived by Priya: read-only"), and offers to
 * archive it for the team like any branch.
 */
import { useMemo, useState } from "react";
import { Archive, Copy, ExternalLink, FolderGit2, Link2, Loader2, Users } from "lucide-react";
import { api } from "@/api/client";
import { apiErrorMessage } from "@/api/api-error";
import { Button } from "@/components/ui/button";
import { buildSessionFamilies } from "@/app/components/session-family";
import { PAGE_SUBAGENTS_KEY, useSubagentGroups } from "@/app/sidebar/subagent-groups";
import { useConversationFacts } from "@/app/sidebar/subagent-tree";
import { TeamBranchActionButtons, teamArchiveLabel } from "@/app/teams/team-branch-actions";
import { SignedIn, TeamNotFound } from "@/app/teams/team-page";
import { AppLink, PersonAvatar, useViewerId, type TeamPerson } from "@/app/teams/team-ui";
import { conversationRoots, teamItem, type TeamItem } from "@/app/team-list/team-list-data";
import { buildTeamBranchSections } from "@/app/team-list/team-list-model";
import { TeamTree } from "@/app/team-list/TeamRows";
import { useMinute } from "@/app/team-list/TeamList";
import { countChatsAndSubagents } from "@/app/chat-counts";
import { personFirstName } from "../../../shared/session-execution";
import { teamPath } from "../../../shared/teams";
import { BranchOverview, OverviewFact } from "./BranchOverview";
import { capitalized, reviewFromRecord, reviewNoun } from "./branch-review";
import { useGitProviders } from "@/app/git-providers/git-providers";
import { ReviewDetails } from "./header-chips";
import { useDocumentTitle } from "@/app/document-title";

/** A branch's team page opens no session: no group opens by itself. */
const NO_REVEAL: readonly string[] = [];

function CopyBranchLinkButton({ path }: { path: string }) {
  const [copied, setCopied] = useState(false);
  return (
    <Button
      type="button"
      variant="outline"
      size="sm"
      onClick={() => {
        void navigator.clipboard.writeText(`${window.location.origin}${path}`).then(() => {
          setCopied(true);
          window.setTimeout(() => setCopied(false), 1500);
        });
      }}
    >
      {copied ? <Link2 /> : <Copy />}
      {copied ? "Copied" : "Copy branch link"}
    </Button>
  );
}

/**
 * Who archived a branch every one of its sessions' owners archived for themselves, by first name ("you" for the
 * reader): one or two of them, else its owners.
 */
function ownersArchiveLabel(owners: readonly TeamPerson[], viewerId: string | null): { title: string; whose: string } {
  const name = (person: TeamPerson) => (person.id === viewerId ? "you" : personFirstName(person.name));
  if (owners.length === 1) return { title: `Archived by ${name(owners[0]!)}: read-only`, whose: owners[0]!.id === viewerId ? "your" : `${personFirstName(owners[0]!.name)}'s` };
  if (owners.length === 2) return { title: `Archived by ${name(owners[0]!)} and ${name(owners[1]!)}: read-only`, whose: "their" };
  return { title: "Archived by its owners: read-only", whose: "their" };
}

export function TeamBranchPage({ team, path }: { team: string; path: string }) {
  return (
    <SignedIn>
      <TeamBranch team={team} path={path} />
    </SignedIn>
  );
}

function TeamBranch({ team, path }: { team: string; path: string }) {
  const viewerId = useViewerId();
  const now = useMinute();
  // The server's change feed refreshes it with its team page keys, and so do the team's own actions
  // (team-branch-actions.tsx).
  const branchQuery = api.getTeamBranch.useQuery({ queryKey: ["getTeamBranch", team, path], queryData: { params: { team }, query: { path } }, retry: false });
  const view = branchQuery.data?.status === 200 ? branchQuery.data.payload : undefined;
  const items = useMemo(() => {
    const result = new Map<string, TeamItem>();
    if (!view) return result;
    // The reader's own choices are their conversations': a sub-agent's row has its conversation's.
    const roots = conversationRoots(view.rows);
    // The team's archives of conversations on their own, by row (getTeamBranch's `archives`).
    const sessionArchives = new Map(view.archives.map((archive) => [archive.sessionId, archive]));
    for (const row of view.rows) {
      const onBranch = row.repositoryKey === view.repository.key && row.branchName === view.branchName;
      const sessionArchive = sessionArchives.get(row.id);
      result.set(
        row.id,
        teamItem(row, {
          team: view.team,
          viewerId,
          readerProjectId: row.repositoryKey === view.repository.key ? view.repository.readerProjectId : null,
          canManage: onBranch && view.canManage,
          review: onBranch ? view.review : null,
          choice: view.choices[roots.get(row.id) ?? row.id] ?? null,
          teamArchive: sessionArchive
            ? { scope: "session", archivedAt: sessionArchive.archivedAt, archivedBy: sessionArchive.archivedBy }
            : onBranch && view.teamArchive
              ? { scope: "branch", archivedAt: view.teamArchive.archivedAt, archivedBy: view.teamArchive.archivedBy }
              : null,
        }),
      );
    }
    return result;
  }, [view, viewerId]);
  const families = useMemo(() => buildSessionFamilies([...items.values()].map((item) => item.session)), [items]);
  // Sub-agents' groups (the sidebar's tree): the pages' own, remembered on the device.
  const groups = useSubagentGroups(PAGE_SUBAGENTS_KEY, NO_REVEAL, "");
  const factsOf = useConversationFacts(families);
  const sections = useMemo(() => (view ? buildTeamBranchSections({ roots: view.roots, items, families, groups, factsOf }) : []), [view, items, families, groups, factsOf]);
  // Words from the providers' descriptors and the host rules.
  const words = useGitProviders();
  // The branch's own page names the tab by the branch.
  useDocumentTitle(view?.branchName);
  if (branchQuery.isLoading)
    return (
      <div role="status" className="flex items-center gap-2 p-8 text-sm text-muted-foreground">
        <Loader2 className="h-4 w-4 animate-spin" />
        Loading…
      </div>
    );
  if (branchQuery.error || !view) return <TeamNotFound message={apiErrorMessage(branchQuery.error, "This branch page could not be loaded.")} />;
  const target = { team: view.team, repositoryKey: view.repository.key, branchName: view.branchName };
  const branchRows = view.rows.filter((row) => row.repositoryKey === view.repository.key && row.branchName === view.branchName);
  const subagents = branchRows.filter((row) => families.parentOf(row.id)).length;
  const owners = [...new Map(branchRows.map((row) => [row.owner.id, row.owner])).values()];
  // Every session's owner archived theirs (frozen): their own archive, never the team's, which the page
  // says as theirs. The team archives it, or not, as any branch.
  const ownerArchived = !view.teamArchive && branchRows.length > 0 && branchRows.every((row) => row.archived);
  const owned = ownerArchived ? ownersArchiveLabel(owners, viewerId) : null;
  // The branch's review record, else the neutral noun of its host's reviews.
  const review = view.review ? reviewFromRecord(view.review) : null;
  const noun = view.review?.noun ?? reviewNoun({ provider: null, host: view.repository.key.split("/")[0] ?? null }, words);
  return (
    <BranchOverview
      label={`${view.branchName} in ${view.repository.label}`}
      heading={
        <header className="flex flex-wrap items-start justify-between gap-4">
          <div className="min-w-0">
            <div className="mb-2 flex items-center gap-2 text-xs font-medium uppercase tracking-widest text-muted-foreground">
              <Users className="h-4 w-4" />
              <AppLink href={teamPath(view.team.slug)} className="hover:text-foreground">
                {view.team.name}
              </AppLink>
            </div>
            <h1 className="break-all font-mono text-2xl font-semibold tracking-tight">{view.branchName}</h1>
            <p className="mt-2 flex flex-wrap items-center gap-2 text-sm text-muted-foreground">
              <FolderGit2 className="h-4 w-4" aria-hidden="true" />
              <span className="font-mono">{view.repository.label}</span>
              {view.repository.webUrl ? (
                <a href={view.repository.webUrl} target="_blank" rel="noreferrer noopener" className="inline-flex items-center gap-1 hover:text-foreground">
                  <ExternalLink className="h-3 w-3" />
                  Repository
                </a>
              ) : null}
            </p>
          </div>
          <CopyBranchLinkButton path={view.path} />
        </header>
      }
      notice={
        view.teamArchive ? (
          <div className="flex items-start gap-2 rounded-lg border bg-muted/30 p-3 text-sm">
            <Archive className="mt-0.5 h-4 w-4 shrink-0 text-muted-foreground" aria-hidden="true" />
            <div className="min-w-0">
              <p className="font-medium">{teamArchiveLabel(view.team.name, view.teamArchive)}</p>
              <p className="text-xs text-muted-foreground">
                It is on {view.team.name}'s Archive tab with its chats, which are out of members' sidebars unless they keep them with Unarchive for me. Members' own branches and
                chats keep working.
              </p>
            </div>
          </div>
        ) : owned ? (
          <div className="flex items-start gap-2 rounded-lg border bg-muted/30 p-3 text-sm">
            <Archive className="mt-0.5 h-4 w-4 shrink-0 text-muted-foreground" aria-hidden="true" />
            <div className="min-w-0">
              <p className="font-medium">{owned.title}</p>
              <p className="text-xs text-muted-foreground">
                That's {owned.whose} own archive, not {view.team.name}'s: {view.team.name} still lists its chats, frozen, until the branch is archived for {view.team.name}, and
                members can archive it for themselves.
              </p>
            </div>
          </div>
        ) : undefined
      }
      sessions={{
        id: "team-branch-sessions",
        title: branchRows.length ? countChatsAndSubagents(branchRows.length - subagents, subagents) : "Chats",
        content: sections.length ? (
          <TeamTree
            label={`Chats on ${view.branchName}`}
            sections={sections}
            items={items}
            team={view.team}
            viewerId={viewerId}
            unreadable={view.unreadableSubagents}
            groups={groups}
            onMore={() => {}}
            now={now}
          />
        ) : (
          <p className="rounded-lg border border-dashed px-4 py-6 text-center text-sm text-muted-foreground">Nothing on this branch is shared with {view.team.name} yet.</p>
        ),
      }}
      facts={[
        // Its review where it has one (a link a session attached, on any host), or where a host could have one: never on
        // a primary branch, and without a remote only a linked one.
        !view.primary && (view.review || view.repository.remote)
          ? { id: "team-branch-review", title: capitalized(noun), content: <ReviewDetails review={review} none={review ? null : { noun, facts: [], reviewFacts: [] }} branchName={view.branchName} /> }
          : null,
        {
          id: "team-branch-readers",
          title: "Who reads it",
          content: (
            <ul className="space-y-1.5">
              <OverviewFact icon={<Users />}>
                <AppLink href={teamPath(view.team.slug)} className="font-medium hover:underline">
                  {view.team.name}
                </AppLink>
                <span className="text-muted-foreground">, read-only</span>
              </OverviewFact>
              {owners.length ? (
                <li className="pt-1">
                  <p className="mb-1 text-xs text-muted-foreground">Members with chats on it</p>
                  <ul className="flex flex-wrap gap-x-3 gap-y-1">
                    {owners.map((person) => (
                      <li key={person.id} className="flex min-w-0 items-center gap-1.5">
                        <PersonAvatar person={person} className="size-4 text-[9px]" />
                        <span className="truncate">{person.name}</span>
                      </li>
                    ))}
                  </ul>
                </li>
              ) : null}
            </ul>
          ),
        },
        {
          id: "team-branch-actions",
          title: "Actions",
          content: (
            <div className="space-y-3">
              {view.canManage ? (
                <div className="flex flex-wrap gap-2">
                  <TeamBranchActionButtons target={target} teamArchive={view.teamArchive} />
                </div>
              ) : null}
              <p className="text-xs text-muted-foreground">
                This link stays the same for the branch: a {noun} can link it so reviewers follow every chat shared with {view.team.name} on this branch.
              </p>
            </div>
          ),
        },
      ]}
    />
  );
}
