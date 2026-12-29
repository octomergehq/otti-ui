/**
 * A project's team chip: while a project is open, it names the team that reads the project or
 * has sessions on it; with more than one, the first and how many more. A team project (a repository the user reads
 * teammates' sessions on and has no project for, or a member's account workspace
 * whose chats they share) always shows it: it is the team's. It opens a popover that says which teams read what, with
 * Open <team> for each and, on the user's own project, Manage sharing…, and, for each team whose members' sessions are
 * on the project's repository, the member's own choice: Show <team>'s sessions on <project> in my sidebar. A team
 * that the member hid the project for stays on the chip, so its choice stays at
 * hand. Someone without a team sees none of it.
 */
import { useMemo, useState } from "react";
import { ExternalLink, Users } from "lucide-react";
import { api } from "@/api/client";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { cn } from "@/lib/utils";
import { AppLink } from "@/app/teams/team-ui";
import { OWN_SHARES_QUERY_KEY, ShareDialog } from "@/app/teams/share-dialog";
import { TeamProjectSwitchCard } from "@/app/teams/sidebar-projects";
import { isTeamWorkspaceKey, teamPath } from "../../../shared/teams";

type OwnShare = { id: string; kind: "session" | "branch" | "project"; team: { id: string; slug: string; name: string }; projectId: string | null; branchName: string | null; sessionId: string | null };

/** What a team reads of a project of the user's (none of a team project), and its members' sessions on its repository:
 * in the list (`teammates`), or left out because the member hid the project for the team (`hidden`). */
export type ProjectTeam = { slug: string; name: string; project: boolean; branches: Set<string>; sessions: number; teammates: boolean; hidden: boolean };

/** What each team reads of a project (`projectId`; null for a team project, which holds nothing of the user's): the
 * user's own shares of it, and whether teammates' sessions on its repository are read through it (`teammateTeams`) or
 * would be but for the project the user hid (`hiddenTeams`). */
export function useProjectTeams(
  projectId: string | null,
  teammateTeams: readonly string[],
  hiddenTeams: readonly string[],
  teams: ReadonlyMap<string, { name: string }>,
): ProjectTeam[] {
  // Someone without a team shares with none and reads no one's: nothing to ask.
  // Only its answer: every project row reads it, which a refetch would otherwise render again.
  const query = api.listOwnShares.useQuery({ queryKey: [...OWN_SHARES_QUERY_KEY], queryData: {}, retry: false, enabled: teams.size > 0 && projectId !== null, notifyOnChangeProps: ["data"] });
  const shares = useMemo(() => (query.data?.status === 200 ? (query.data.payload.shares as OwnShare[]) : []), [query.data]);
  return useMemo(() => {
    if (!teams.size) return [];
    const byTeam = new Map<string, ProjectTeam>();
    const entry = (slug: string, name: string) => {
      const existing = byTeam.get(slug);
      if (existing) return existing;
      const created = { slug, name, project: false, branches: new Set<string>(), sessions: 0, teammates: false, hidden: false };
      byTeam.set(slug, created);
      return created;
    };
    for (const share of projectId === null ? [] : shares) {
      if (share.projectId !== projectId) continue;
      const team = entry(share.team.slug, share.team.name);
      if (share.kind === "project") team.project = true;
      else if (share.kind === "branch" && share.branchName) team.branches.add(share.branchName);
      else if (share.kind === "session") team.sessions += 1;
    }
    for (const slug of teammateTeams) entry(slug, teams.get(slug)?.name ?? slug).teammates = true;
    for (const slug of hiddenTeams) entry(slug, teams.get(slug)?.name ?? slug).hidden = true;
    return [...byTeam.values()].sort((left, right) => left.name.localeCompare(right.name));
  }, [shares, projectId, teammateTeams, hiddenTeams, teams]);
}

/** The team whose own project it is, as its chip's one entry. */
export const ownTeamEntry = ({ slug, name }: { slug: string; name: string }): ProjectTeam => ({ slug, name, project: false, branches: new Set(), sessions: 0, teammates: true, hidden: false });

const plural = (count: number, one: string, many: string) => `${count} ${count === 1 ? one : many}`;

const chipLabel = (entries: readonly ProjectTeam[]) => (entries.length > 1 ? `${entries[0]!.name} +${entries.length - 1}` : (entries[0]?.name ?? ""));

/** About how wide the chip is (its border, padding, icon and words at 10.5 px; at most 112 px): the project's name leaves it that room. */
export function teamChipWidth(entries: readonly ProjectTeam[]): number {
  return entries.length ? Math.min(112, Math.ceil(29 + chipLabel(entries).length * 6.1)) : 0;
}

/** What the chip's popover says of a team's members' sessions on the repository (`workspace`: a member's account
 * workspace, their shared workspace chats). */
function teammateWords(entry: ProjectTeam, workspace: boolean): string {
  if (entry.teammates) return workspace ? ". They are in your list." : ". Its members' chats on this repository are in your list.";
  if (entry.hidden) return workspace ? ". You hid them from your list." : ". You hid its members' chats on this repository from your list.";
  return ".";
}

export function TeamChip({
  projectId,
  projectSlug,
  repositoryKey,
  label,
  entries,
  own,
  className,
  onOpenChange,
}: {
  /** The project is this team's own, on its workers: every member works in it, and there is nothing to share. */
  own?: { slug: string; name: string };
  /** The user's project, whose sharing the popover manages; null for a team project. */
  projectId: string | null;
  projectSlug: string | null;
  /** The project's repository (the key the member's choice names), and its name as the row shows it. */
  repositoryKey: string | null;
  label: string;
  entries: readonly ProjectTeam[];
  className?: string;
  /** The popover opened or closed: its row keeps its pointed-at layout meanwhile. */
  onOpenChange?: (open: boolean) => void;
}) {
  const [open, setOpenState] = useState(false);
  const setOpen = (next: boolean) => {
    setOpenState(next);
    onOpenChange?.(next);
  };
  const [sharing, setSharing] = useState(false);
  if (!entries.length) return null;
  const chip = chipLabel(entries);
  // A member's account workspace (a team project without a repository): their workspace chats, shared with the team.
  const workspace = projectId === null && repositoryKey !== null && isTeamWorkspaceKey(repositoryKey);
  return (
    <>
      <Popover open={open} onOpenChange={setOpen}>
        <PopoverTrigger asChild>
          <button
            type="button"
            tabIndex={-1}
            aria-label={`Teams: ${entries.map((entry) => entry.name).join(", ")}. Who reads what`}
            onClick={(event) => event.stopPropagation()}
            onKeyDown={(event) => event.stopPropagation()}
            className={cn(
              "flex h-[18px] max-w-28 cursor-pointer items-center gap-[3px] rounded-full border border-border px-1.5 text-[10.5px] font-medium text-slate-600 transition-colors hover:bg-background focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/60 dark:text-slate-300",
              className,
            )}
          >
            <Users className="size-3 shrink-0" aria-hidden="true" />
            <span className="list-caps min-w-0 truncate">{chip}</span>
          </button>
        </PopoverTrigger>
        <PopoverContent align="end" className="w-80 max-w-[calc(100vw-1rem)] p-1 text-xs">
          {entries.map((entry) => {
            const reads = [
              entry.project ? "the whole project" : null,
              entry.branches.size ? plural(entry.branches.size, "branch", "branches") : null,
              entry.sessions ? plural(entry.sessions, "chat", "chats") : null,
            ].filter(Boolean);
            return (
              <div key={entry.slug} className="flex items-start gap-2 rounded-md px-2 py-1.5">
                <Users className="mt-0.5 size-3.5 shrink-0 text-muted-foreground" aria-hidden="true" />
                <div className="min-w-0 flex-1">
                  <div className="flex items-start gap-2">
                    <div className="min-w-0 flex-1">
                      <div className="truncate font-medium text-foreground">{entry.name}</div>
                      <div className="text-muted-foreground">
                        {own
                          ? `${own.name}'s own: everyone in the team works in its chats.`
                          : workspace
                          ? `Chats shared with ${entry.name} from ${label}`
                          : projectId === null
                            ? `A project of ${entry.name}'s members`
                            : reads.length
                              ? `Reads ${reads.join(", ")} of yours`
                              : "Reads nothing of yours here"}
                        {own ? null : teammateWords(entry, workspace)}
                      </div>
                    </div>
                    <AppLink href={teamPath(entry.slug)} onClick={() => setOpen(false)} className="flex shrink-0 items-center gap-1 rounded px-1.5 py-0.5 text-muted-foreground hover:bg-muted hover:text-foreground">
                      Open
                      <ExternalLink className="size-3" aria-hidden="true" />
                    </AppLink>
                  </div>
                  {/* The member's own choice of this project for the team, where its members have sessions on the repository. */}
                  {(entry.teammates || entry.hidden) && repositoryKey ? (
                    <TeamProjectSwitchCard team={entry} repositoryKey={repositoryKey} label={label} hidden={entry.hidden} own={!!own} className="mt-1.5" />
                  ) : null}
                </div>
              </div>
            );
          })}
          {projectId !== null && projectSlug !== null && !own ? (
            <>
              <div className="my-1 h-px bg-border" />
              <button
                type="button"
                onClick={() => {
                  setOpen(false);
                  setSharing(true);
                }}
                className="flex w-full cursor-pointer items-center gap-2 rounded-md px-2 py-1.5 text-left text-foreground hover:bg-muted"
              >
                Manage sharing…
              </button>
            </>
          ) : null}
        </PopoverContent>
      </Popover>
      {sharing && projectId !== null && projectSlug !== null ? <ShareDialog target={{ kind: "project", projectId, projectSlug }} open onOpenChange={setSharing} /> : null}
    </>
  );
}
