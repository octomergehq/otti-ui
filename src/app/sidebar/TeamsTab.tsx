/**
 * The user's teams: a tab of the phone's sidebar, and the page Teams on a wide window (SidebarPanelPage.tsx). Pending team
 * invitations (accept/decline in place), the teams with quick navigation to `/t/<slug>` and per-team row actions
 * (Active, Archive, Workers, Members, Integrations, Billing, and In my sidebar…: the member's own choice of the team's
 * projects in their sidebar), plus Create team in a modal dialog. Accepting an invitation asks which of the team's projects show
 * in the sidebar (`JoinTeamProjectsDialog`), where the team has any yet.
 *
 * Uses `listTeams` without polling (refreshed by the `teams` change-feed family) and only reads billing while active,
 * so an idle sidebar makes no extra requests.
 */
import { useId, useMemo, useRef, useState, type KeyboardEvent } from "react";
import { useRouter } from "@richie-router/react";
import { Archive, Check, CreditCard, Loader2, MessagesSquare, Monitor, MoreHorizontal, PanelLeft, Plus, Users, Webhook, X } from "lucide-react";
import { api, client, queryClient } from "@/api/client";
import { apiErrorMessage } from "@/api/api-error";
import { refreshBilling, useBilling } from "@/app/billing/billing-api";
import { offersPlans } from "@/app/billing/plan-offers";
import { CreateTeamDialog } from "@/app/teams/create-team-dialog";
import { joinedTeamProjects, JoinTeamProjectsDialog, TeamSidebarProjectsDialog, type TeamSidebarProject } from "@/app/teams/sidebar-projects";
import { AppLink, PersonAvatar, TEAMS_QUERY_KEY } from "@/app/teams/team-ui";
import { Button } from "@/components/ui/button";
import { toast } from "@/components/ui/toast";
import { cn } from "@/lib/utils";
import { teamArchivePath, teamBillingPath, teamIntegrationsPath, teamMembersPath, teamPath, teamWorkersPath } from "../../../shared/teams";
import { FindHead, upToField, useFindKey } from "./FindField";
import { MenuButton, MenuItem, MenuSeparator, RowMenu, useRowMenu } from "./menu";
import { HOVER_BUTTON, ListCaption, ROW_FRAME, ROW_HEIGHT } from "./row-parts";
import { useSidebarPage } from "./sidebar-page";
import { SkeletonRows } from "./SkeletonRows";
import { QUIET_TEXT, SELECTED_ROW, TONE } from "./tones";
import { useRowsKeyboard } from "./tree-keyboard";

type TeamEntry = {
  id: string;
  slug: string;
  name: string;
  role: "admin" | "member";
  memberCount: number;
};

/** The team slug of the open `/t/<slug>/...` route, if any. */
function teamSlugOfPath(pathname: string): string | null {
  const match = /^\/t\/([^/]+)(?:\/|$)/.exec(pathname);
  if (!match) return null;
  try {
    return decodeURIComponent(match[1]!);
  } catch {
    return match[1]!;
  }
}

/** Whether a team the account is in has an entitled Team plan, read afresh. */
async function teamPlanCovers(teamSlug: string): Promise<boolean> {
  try {
    const { payload } = await client.getBilling({});
    return payload.offered && payload.teams.some((team) => team.slug === teamSlug && !!team.subscription?.entitled);
  } catch {
    return false;
  }
}

export function TeamsTab({ active }: { active: boolean }) {
  const { pathname } = useSidebarPage();
  const router = useRouter();
  const [query, setQuery] = useState("");
  const [createOpen, setCreateOpen] = useState(false);
  const [answering, setAnswering] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  // Joined: which of the team's projects show in the member's sidebar (all of them until they choose).
  const [joined, setJoined] = useState<{ team: { slug: string; name: string }; projects: TeamSidebarProject[] } | null>(null);
  const field = useRef<HTMLInputElement>(null);
  const tree = useRef<HTMLDivElement>(null);
  const listId = useId();

  const teamsQuery = api.listTeams.useQuery({ queryKey: [...TEAMS_QUERY_KEY], queryData: {} });
  const loaded = teamsQuery.data?.status === 200;
  const teams = useMemo<TeamEntry[]>(() => (teamsQuery.data?.status === 200 ? teamsQuery.data.payload.teams : []), [teamsQuery.data]);
  const invitations = useMemo(() => (teamsQuery.data?.status === 200 ? teamsQuery.data.payload.invitations : []), [teamsQuery.data]);

  const { on: billingOn, billing } = useBilling({ enabled: active });
  const covered = useMemo(
    () => new Set(billing?.teams.filter((team) => team.subscription?.entitled).map((team) => team.slug) ?? []),
    [billing],
  );

  const trimmedQuery = query.trim().toLowerCase();
  const filteredTeams = useMemo(() => {
    if (!trimmedQuery) return teams;
    return teams.filter((team) => team.name.toLowerCase().includes(trimmedQuery) || team.slug.toLowerCase().includes(trimmedQuery));
  }, [teams, trimmedQuery]);

  const selectedSlug = teamSlugOfPath(pathname);
  const rowKeys = useMemo(() => {
    const keys = filteredTeams.map((team) => `team:${team.id}`);
    if (!trimmedQuery && teams.length > 0) keys.push("create-team");
    return keys;
  }, [filteredTeams, trimmedQuery, teams.length]);
  const selectedKey = filteredTeams.find((team) => team.slug === selectedSlug) ? `team:${filteredTeams.find((team) => team.slug === selectedSlug)!.id}` : undefined;
  const keyboard = useRowsKeyboard(rowKeys, selectedKey);

  useFindKey(field, active);

  const openTeam = (slug: string) => {
    router.history.push(teamPath(slug));
    window.dispatchEvent(new PopStateEvent("popstate"));
  };

  const onTreeKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    if (!upToField(event, field, tree)) keyboard.onKeyDown(event);
  };

  const answer = async (invitation: (typeof invitations)[number], accept: boolean) => {
    setAnswering(invitation.id);
    setError(null);
    try {
      if (accept) {
        await client.acceptTeamInvitation({ params: { invitationId: invitation.id } });
        if (billingOn && (await teamPlanCovers(invitation.team.slug))) {
          toast(`You joined ${invitation.team.name}.`, {
            description: "Its Team plan covers you: you have Standard's limits, paid by the team.",
          });
        }
        const projects = await joinedTeamProjects(invitation.team);
        if (projects) setJoined({ team: invitation.team, projects });
      } else {
        await client.declineTeamInvitation({ params: { invitationId: invitation.id } });
      }
      await Promise.all([queryClient.invalidateQueries({ queryKey: [...TEAMS_QUERY_KEY] }), accept && billingOn ? refreshBilling() : null]);
    } catch (cause) {
      setError(apiErrorMessage(cause, "The invitation could not be answered."));
    } finally {
      setAnswering(null);
    }
  };

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <FindHead tab="teams" field={field} list={tree} listId={listId} value={query} onValue={setQuery} onEnter={() => filteredTeams[0] && openTeam(filteredTeams[0].slug)} placeholder="Find a team" label="Find a team by name">
        <button
          type="button"
          onClick={() => setCreateOpen(true)}
          aria-label="Create team"
          title="Create team"
          className="flex size-[34px] shrink-0 cursor-pointer items-center justify-center rounded-[7px] border border-border text-muted-foreground transition-colors hover:bg-muted hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/60 max-md:size-10 max-md:rounded-full max-md:border-0"
        >
          <Plus className="size-4 max-md:size-5" aria-hidden="true" />
        </button>
      </FindHead>

      <div className="relative min-h-0 flex-1 overflow-y-auto overscroll-contain px-3 pt-1 pb-[max(0.625rem,env(safe-area-inset-bottom))] max-md:pb-20 scrollbar-thin scrollbar-track-transparent scrollbar-thumb-muted-foreground/20 hover:scrollbar-thumb-muted-foreground/30">
        {!loaded && teamsQuery.isPending ? (
          <div role="status" aria-label="Loading teams" className="pt-4">
            <SkeletonRows count={6} shape="line" />
          </div>
        ) : null}

        {!loaded && teamsQuery.isError ? (
          <div className="p-3 text-sm" role="alert">
            Could not load your teams.{" "}
            <Button variant="ghost" size="sm" onClick={() => void teamsQuery.refetch()}>
              Retry
            </Button>
          </div>
        ) : null}

        {loaded && invitations.length > 0 ? (
          <section aria-labelledby="sidebar-invitations-heading" className="mb-3">
            <ListCaption count={invitations.length} className="mt-2 mb-1.5 h-7 pl-2 max-md:pl-1">
              <span id="sidebar-invitations-heading">Invitations</span>
            </ListCaption>
            <ul className="space-y-2">
              {invitations.map((invitation) => (
                <li key={invitation.id} className="space-y-2 rounded-lg border border-border bg-card/60 p-2.5">
                  <div className="min-w-0">
                    <p className="truncate text-xs font-medium text-foreground">{invitation.team.name}</p>
                    <p className="truncate font-mono text-[11px] text-muted-foreground">
                      /t/{invitation.team.slug} · {invitation.role}
                    </p>
                    {invitation.invitedBy ? (
                      <p className="mt-1 flex items-center gap-1.5 truncate text-[11px] text-muted-foreground">
                        <PersonAvatar person={invitation.invitedBy} className="size-3.5" />
                        <span className="truncate">
                          Invited by {invitation.invitedBy.name}
                          {invitation.invitedBy.handle ? ` @${invitation.invitedBy.handle}` : ""}
                        </span>
                      </p>
                    ) : null}
                  </div>
                  <div className="flex items-center gap-1.5">
                    <Button size="sm" className="h-7 flex-1 gap-1 text-xs max-md:h-9" onClick={() => void answer(invitation, true)} disabled={answering !== null}>
                      {answering === invitation.id ? <Loader2 className="size-3.5 animate-spin" /> : <Check className="size-3.5" />}
                      Accept
                    </Button>
                    <Button size="sm" variant="outline" className="h-7 flex-1 gap-1 text-xs max-md:h-9" onClick={() => void answer(invitation, false)} disabled={answering !== null}>
                      <X className="size-3.5" />
                      Decline
                    </Button>
                  </div>
                </li>
              ))}
            </ul>
          </section>
        ) : null}

        {error ? (
          <p role="alert" className="mb-2 px-1 text-xs text-destructive">
            {error}
          </p>
        ) : null}

        {loaded && teams.length === 0 ? (
          <div className={cn("space-y-3 px-2 pb-1 text-center", invitations.length > 0 ? "pt-2" : "pt-4")}>
            {invitations.length === 0 ? (
              <div className="mx-auto flex size-9 items-center justify-center rounded-full bg-muted text-muted-foreground">
                <Users className="size-4" aria-hidden="true" />
              </div>
            ) : null}
            <div className="space-y-1">
              <p className="text-sm font-medium text-foreground">No teams yet</p>
              <p className="text-xs text-muted-foreground">
                {invitations.length > 0
                  ? "Create a team, or accept an invitation above."
                  : "Share chats with a team, or work in the same ones."}
              </p>
            </div>
            <Button variant="outline" className="h-9 w-full justify-center gap-1.5" onClick={() => setCreateOpen(true)}>
              <Plus className="size-4" />
              Create team
            </Button>
          </div>
        ) : null}

        {loaded && teams.length > 0 && filteredTeams.length === 0 ? (
          <div className="px-2 py-3 text-xs text-muted-foreground max-md:px-1" role="status">
            No team matches “{query.trim()}”.{" "}
            <Button variant="link" size="sm" className="h-auto p-0 text-xs" onClick={() => setQuery("")}>
              Clear
            </Button>
          </div>
        ) : null}

        {loaded && filteredTeams.length > 0 ? (
          <div className="mt-1">
            {invitations.length > 0 ? (
              <ListCaption count={filteredTeams.length} className="mb-1 h-7 pl-2 max-md:pl-1">
                Your teams
              </ListCaption>
            ) : null}
            <div ref={tree} id={listId} role="tree" aria-label="Teams" onKeyDown={onTreeKeyDown} className="space-y-0.5">
              {filteredTeams.map((team) => {
                const rowKey = `team:${team.id}`;
                return (
                  <TeamSidebarRow
                    key={team.id}
                    team={team}
                    showSlug={Boolean(trimmedQuery && !team.name.toLowerCase().includes(trimmedQuery))}
                    covered={covered.has(team.slug)}
                    billingOn={Boolean(billingOn)}
                    selected={team.slug === selectedSlug}
                    rowKey={rowKey}
                    tabStop={keyboard.tabStopKey === rowKey}
                    onFocusRow={keyboard.onRowFocus}
                  />
                );
              })}
              {!trimmedQuery ? (
                <div
                  role="treeitem"
                  aria-level={1}
                  tabIndex={keyboard.tabStopKey === "create-team" ? 0 : -1}
                  data-list-row=""
                  data-row-key="create-team"
                  onFocus={() => keyboard.onRowFocus("create-team")}
                  onClick={() => setCreateOpen(true)}
                  onKeyDown={(event) => {
                    if (event.target !== event.currentTarget) return;
                    if (event.key === "Enter" || event.key === " ") {
                      event.preventDefault();
                      setCreateOpen(true);
                    }
                  }}
                  className={cn(ROW_FRAME, ROW_HEIGHT.quiet, "mt-2 cursor-pointer gap-2 px-2 max-md:px-1")}
                >
                  <Plus className={cn("size-3.5 shrink-0", TONE.dim)} aria-hidden="true" />
                  <span className={cn("truncate text-[12px] max-md:text-sm", QUIET_TEXT)}>Create team</span>
                </div>
              ) : null}
            </div>
          </div>
        ) : null}
      </div>

      <CreateTeamDialog open={createOpen} onOpenChange={setCreateOpen} />
      {joined ? (
        <JoinTeamProjectsDialog key={joined.team.slug} team={joined.team} projects={joined.projects} open onOpenChange={(open) => !open && setJoined(null)} />
      ) : null}
    </div>
  );
}

function TeamSidebarRow({
  team,
  showSlug,
  covered,
  billingOn,
  selected,
  rowKey,
  tabStop,
  onFocusRow,
}: {
  team: TeamEntry;
  showSlug: boolean;
  covered: boolean;
  billingOn: boolean;
  selected: boolean;
  rowKey: string;
  tabStop: boolean;
  onFocusRow: (key: string) => void;
}) {
  const link = useRef<HTMLAnchorElement>(null);
  const element = useRef<HTMLDivElement>(null);
  const menu = useRowMenu(element);
  // In my sidebar…: here, not in the menu, which closes as the dialog opens.
  const [projectsOpen, setProjectsOpen] = useState(false);
  const membersLabel = `${team.memberCount} ${team.memberCount === 1 ? "member" : "members"}`;

  return (
    <div
      ref={element}
      role="treeitem"
      aria-level={1}
      aria-selected={selected}
      aria-label={[team.name, membersLabel, team.role].join(", ")}
      tabIndex={tabStop ? 0 : -1}
      data-list-row=""
      data-row-key={rowKey}
      data-selected={selected || undefined}
      data-menu={menu.open ? "open" : undefined}
      className={cn(ROW_FRAME, "min-h-[44px] gap-2.5 py-1.5 pl-2 pr-8 touch:min-h-[48px] touch:pr-10 max-md:pl-1", selected && SELECTED_ROW)}
      onFocus={() => onFocusRow(rowKey)}
      onContextMenu={(event) => {
        event.preventDefault();
        menu.onOpenChange(true);
      }}
      onKeyDown={(event) => {
        if (event.target !== event.currentTarget) return;
        if (event.key === "Enter") {
          event.preventDefault();
          link.current?.click();
        } else if (event.key === "ContextMenu" || (event.key === "F10" && event.shiftKey)) {
          event.preventDefault();
          menu.onOpenChange(true);
        }
      }}
    >
      <AppLink
        ref={link}
        href={teamPath(team.slug)}
        tabIndex={-1}
        aria-hidden="true"
        draggable={false}
        aria-current={selected ? "page" : undefined}
        className="absolute inset-0 rounded-md"
      >
        {null}
      </AppLink>
      <span
        aria-hidden="true"
        className={cn(
          "pointer-events-none flex size-6 shrink-0 items-center justify-center rounded-md text-xs font-semibold",
          selected ? "bg-cyan-600/15 text-cyan-700 dark:bg-cyan-400/15 dark:text-cyan-300" : "bg-primary/10 text-primary",
        )}
      >
        {team.name.slice(0, 1).toUpperCase()}
      </span>
      <span className="pointer-events-none min-w-0 flex-1">
        <span className="flex min-w-0 items-center gap-1.5">
          <span className={cn("truncate text-[12.5px] font-medium leading-4 max-md:text-sm max-md:leading-5", TONE.t1)}>{team.name}</span>
          {covered ? (
            <span className="shrink-0 rounded border border-emerald-500/30 bg-emerald-500/10 px-1 py-0 text-[10px] font-medium leading-4 text-emerald-800 dark:text-emerald-300">
              Team plan
            </span>
          ) : null}
        </span>
        <span className={cn("block truncate text-[11px] leading-4 max-md:text-xs", QUIET_TEXT)}>
          {showSlug ? `/t/${team.slug} · ` : ""}
          {membersLabel} · {team.role}
        </span>
      </span>

      {menu.mounted ? (
        <TeamRowMenu
          team={team}
          billingOn={billingOn}
          open={menu.open}
          onOpenChange={menu.onOpenChange}
          onOpenProjects={() => setProjectsOpen(true)}
        />
      ) : (
        <MenuButton label={`Team actions for ${team.name}`} title="Team actions" onOpen={() => menu.onOpenChange(true)} className="right-1.5" />
      )}
      {projectsOpen ? <TeamSidebarProjectsDialog team={team} open onOpenChange={setProjectsOpen} /> : null}
    </div>
  );
}

function TeamRowMenu({
  team,
  billingOn,
  open,
  onOpenChange,
  onOpenProjects,
}: {
  team: TeamEntry;
  billingOn: boolean;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** In my sidebar…: the team's projects in the member's sidebar, one checkbox each. */
  onOpenProjects: () => void;
}) {
  return (
    <RowMenu
      open={open}
      onOpenChange={onOpenChange}
      label={`Team actions for ${team.name}`}
      contentClassName="w-60"
      trigger={
        <button
          type="button"
          tabIndex={-1}
          aria-label={`Team actions for ${team.name}`}
          title="Team actions"
          data-row-menu-button=""
          onClick={(event) => event.stopPropagation()}
          onKeyDown={(event) => event.stopPropagation()}
          className={cn(HOVER_BUTTON, "right-1.5")}
        >
          <MoreHorizontal />
        </button>
      }
    >
      <MenuItem icon={<MessagesSquare />} href={teamPath(team.slug)}>
        Active work
      </MenuItem>
      <MenuItem icon={<Archive />} href={teamArchivePath(team.slug)}>
        Archive
      </MenuItem>
      <MenuItem icon={<Monitor />} href={teamWorkersPath(team.slug)}>
        Workers
      </MenuItem>
      <MenuItem icon={<Users />} href={teamMembersPath(team.slug)}>
        Members &amp; shares
      </MenuItem>
      {team.role === "admin" ? (
        <MenuItem icon={<Webhook />} href={teamIntegrationsPath(team.slug)}>
          Integrations
        </MenuItem>
      ) : null}
      {offersPlans && billingOn ? (
        <MenuItem icon={<CreditCard />} href={teamBillingPath(team.slug)}>
          Billing
        </MenuItem>
      ) : null}
      <MenuSeparator />
      <MenuItem icon={<PanelLeft />} hint="Which of its projects your sidebar lists" onSelect={onOpenProjects}>
        In my sidebar…
      </MenuItem>
    </RowMenu>
  );
}
