/**
 * The team page's Active tab: everything shared with the team that is live, the
 * reader's own included, as the sidebar's list draws it: one line a session, by repository and latest activity, the
 * head's filters and groupings over it, and a session's sub-agents behind its mark while they work.
 *
 * - **One query.** `getTeamWork` pages and filters on the server (team-list-data.ts): ten conversations a group, ten
 *   more per "n more"; fifty, then fifty more, by status. While a filter is on, a group lists up to a hundred of its
 *   matches and the list ends by saying how many match.
 * - **Live.** The change feed refreshes it; nothing polls.
 * - **The keyboard**: the list is one stop in the tab order (TeamTree).
 */
import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { countChats } from "@/app/chat-counts";
import { buildSessionFamilies } from "@/app/components/session-family";
import { PAGE_SUBAGENTS_KEY, useSubagentGroups } from "@/app/sidebar/subagent-groups";
import { useConversationFacts } from "@/app/sidebar/subagent-tree";
import { filterCount, statusFilter, writtenFilter } from "@/app/sidebar/head-state";
import { AppLink } from "@/app/teams/team-ui";
import { allOfChatFilters, formatChatFilter, type ChatFilter } from "../../../shared/chat-filter";
import { teamArchivePath, teamWorkersPath } from "../../../shared/teams";
import { APP_ROUTE_PATHS } from "@/app/route-paths";
import { useTeamHeadState } from "./team-head-state";
import { conversationRoots, teamItem, TEAM_FILTERED_PAGE, TEAM_FLAT_PAGE, TEAM_GROUP_PAGE, useTeamWorkQuery, type TeamItem, type TeamWorkResponse } from "./team-list-data";
import { buildTeamListModel, type TeamMember } from "./team-list-model";
import { TeamHead } from "./TeamHead";
import { TeamTree } from "./TeamRows";

/** The team page opens no session: no group opens by itself. */
const NO_REVEAL: readonly string[] = [];

/** The time now, a minute at a time, so the rows' times move on. */
export function useMinute(): number {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), 60_000);
    return () => window.clearInterval(timer);
  }, []);
  return now;
}

export type TeamListState =
  | { status: "loading" }
  | { status: "error"; error: unknown }
  | { status: "ready"; data: TeamWorkResponse };

/**
 * The Active list's state and its body. `render` gets the response (for the page's frame: the team, its members and
 * the tabs' counts) and the body to place in it.
 */
export function TeamList({ team, viewerId, children }: { team: string; viewerId: string | null; children: (state: TeamListState, body: ReactNode) => ReactNode }) {
  const [head, setHead] = useTeamHeadState(team);
  const now = useMinute();

  // The written filter applies while it parses; while what is typed doesn't, the last that did stays applied.
  const written = useMemo(() => writtenFilter(head.text), [head.text]);
  const lastWritten = useRef<ChatFilter | null>(null);
  if (!written.error) lastWritten.current = written.filter;
  const appliedWritten = written.error ? lastWritten.current : written.filter;
  const filter = useMemo(() => allOfChatFilters([statusFilter(head.quick), statusFilter(head.statuses), appliedWritten]), [head.quick, head.statuses, appliedWritten]);
  const filterText = formatChatFilter(filter);
  const filtered = !!filter;
  const flat = head.grouping === "status";

  // A member chosen on this device who is no longer one: everyone's sessions.
  const membersSeen = useRef<readonly TeamMember[]>([]);
  const member = head.member !== "all" && (!membersSeen.current.length || membersSeen.current.some((candidate) => candidate.id === head.member)) ? head.member : undefined;

  // Paging, from the start again whenever the filter, the member, the grouping or the order changes.
  const pagingKey = [filterText, member ?? "", head.grouping, head.order].join("\u0000");
  const [paging, setPaging] = useState<{ key: string; pages: ReadonlyMap<string, number>; flat: number }>({ key: pagingKey, pages: new Map(), flat: TEAM_FLAT_PAGE });
  const page = useMemo(() => (paging.key === pagingKey ? paging : { key: pagingKey, pages: new Map<string, number>(), flat: TEAM_FLAT_PAGE }), [paging, pagingKey]);
  const groupPage = filtered ? TEAM_FILTERED_PAGE : TEAM_GROUP_PAGE;
  const open = useMemo(() => new Map<string, number>([["*", flat ? 0 : groupPage], ...(flat ? [] : page.pages)]), [flat, groupPage, page.pages]);
  const query = useTeamWorkQuery(team, { grouping: head.grouping, order: head.order, open, limit: flat ? page.flat : undefined, member, filter: filterText });
  const data = query.data?.status === 200 ? query.data.payload : undefined;
  if (data) membersSeen.current = data.members;

  const items = useMemo(() => {
    const result = new Map<string, TeamItem>();
    if (!data) return result;
    const repositories = new Map(data.repositories.map((repository) => [repository.key, repository]));
    const branches = new Map(data.branches.map((branch) => [`${branch.repositoryKey}\u0000${branch.branchName}`, branch]));
    // The reader's own choices are their conversations': a sub-agent's row has its conversation's.
    const roots = conversationRoots(data.rows);
    for (const row of data.rows) {
      const branch = branches.get(`${row.repositoryKey}\u0000${row.branchName}`);
      result.set(
        row.id,
        teamItem(row, {
          team: data.team,
          viewerId,
          readerProjectId: repositories.get(row.repositoryKey)?.readerProjectId ?? null,
          canManage: branch?.canManage ?? false,
          review: branch?.review ?? null,
          choice: data.choices[roots.get(row.id) ?? row.id] ?? null,
        }),
      );
    }
    return result;
  }, [data, viewerId]);
  const families = useMemo(() => buildSessionFamilies([...items.values()].map((item) => item.session)), [items]);
  // Sub-agents' groups (the sidebar's tree): the pages' own, remembered on the device; under a filter, the way to its
  // matches is open until closed for it.
  const groups = useSubagentGroups(PAGE_SUBAGENTS_KEY, NO_REVEAL, filterText);
  const factsOf = useConversationFacts(families);
  const model = useMemo(
    () => (data ? buildTeamListModel({ data, grouping: head.grouping, filter, viewerId, items, families, groups, factsOf, now: new Date() }) : null),
    [data, head.grouping, filter, viewerId, items, families, groups, factsOf],
  );

  const more = useCallback(
    (group: string) =>
      setPaging(
        group === "flat"
          ? { ...page, flat: page.flat + TEAM_FLAT_PAGE }
          : { ...page, pages: new Map(page.pages).set(group, (page.pages.get(group) ?? groupPage) + (filtered ? TEAM_FILTERED_PAGE : TEAM_GROUP_PAGE)) },
      ),
    [page, groupPage, filtered],
  );
  const clearFilters = () => setHead({ quick: [], statuses: [], text: "" });

  if (!data) return <>{children(query.isError ? { status: "error", error: query.error } : { status: "loading" }, null)}</>;
  const chosen = member ? data.members.find((candidate) => candidate.id === member) : undefined;
  const body = (
    <div className="space-y-3" aria-busy={query.isFetching && query.isPlaceholderData ? true : undefined}>
      <TeamHead head={head} onChange={setHead} counts={data.counts} members={data.members} viewerId={viewerId} moreCount={filterCount(head.statuses, appliedWritten)} error={written.error} />
      {model?.empty === "none" ? (
        <div className="rounded-lg border border-dashed p-6 text-sm text-muted-foreground">
          {chosen ? (
            `${chosen.id === viewerId ? "You have" : `${chosen.name} has`} no live chats shared with ${data.team.name}.`
          ) : data.tabs.archive > 0 ? (
            <>
              Everything shared with {data.team.name} is in its{" "}
              <AppLink href={teamArchivePath(data.team.slug)} className="font-medium text-foreground underline-offset-4 hover:underline">
                archive
              </AppLink>
              .
            </>
          ) : (
            <>
              {data.team.accountId ? (
                <>
                  No chats yet.{" "}
                  <AppLink href={APP_ROUTE_PATHS.newChat} className="font-medium text-foreground underline-offset-4 hover:underline">
                    Start one
                  </AppLink>{" "}
                  in a project of {data.team.name}&apos;s, or share
                </>
              ) : (
                <>Nothing is shared with {data.team.name} yet. Share</>
              )}{" "}
              a chat of yours from its menu (<span className="font-medium">Share…</span>).
              {data.team.role === "admin" && !data.team.accountId ? (
                <>
                  {" "}
                  To work in the same chats,{" "}
                  <AppLink href={teamWorkersPath(data.team.slug)} className="font-medium text-foreground underline-offset-4 hover:underline">
                    set up {data.team.name}&apos;s workers
                  </AppLink>
                  .
                </>
              ) : null}
            </>
          )}
        </div>
      ) : null}
      {model?.empty === "no-match" ? (
        <p className="text-sm text-muted-foreground">
          No chat matches these filters.{" "}
          <Button variant="link" size="sm" className="h-auto p-0 text-sm" onClick={clearFilters}>
            Clear filters
          </Button>
        </p>
      ) : null}
      {model && model.sections.length ? (
        <TeamTree
          label={`Chats shared with ${data.team.name}`}
          sections={model.sections}
          items={items}
          team={data.team}
          viewerId={viewerId}
          unreadable={data.unreadableSubagents}
          groups={groups}
          onMore={more}
          now={now}
        />
      ) : null}
      {model?.footer ? (
        <p className="text-xs tabular-nums text-muted-foreground" role="status">
          {model.footer.shown.toLocaleString()} of {countChats(model.footer.total)}
        </p>
      ) : null}
    </div>
  );
  return <>{children({ status: "ready", data }, body)}</>;
}

/** While the list loads. */
export function TeamListLoading({ label }: { label: string }) {
  return (
    <div role="status" className="flex items-center gap-2 p-8 text-sm text-muted-foreground">
      <Loader2 className="h-4 w-4 animate-spin" />
      {label}
    </div>
  );
}
