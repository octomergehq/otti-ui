/**
 * The team's page around its tabs: the team's name with its members' faces, the member's own In my sidebar (which of
 * the team's projects show in their sidebar) and, for an admin, Invite; then the tabs Active, Archive, Files, Workers,
 * Members and shares, and Integrations, each a page of its own (`/t/<team>`, `…/archive`, `…/files`, `…/workers`,
 * `…/members`, `…/integrations`), and, where billing is on, Billing (`…/billing`, the team's Team plan). Active and
 * Archive say how much they hold. Files lists every file the team opens. Workers is what the team has of its own.
 */
import type { ReactNode } from "react";
import { Plus } from "lucide-react";
import { api } from "@/api/client";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { AppLink, PersonAvatar } from "@/app/teams/team-ui";
import { TeamSidebarProjectsButton } from "@/app/teams/sidebar-projects";
import { useBillingOn } from "@/app/billing/billing-api";
import { offersPlans } from "@/app/billing/plan-offers";
import { useDocumentTitle } from "@/app/document-title";
import { teamArchivePath, teamBillingPath, teamWorkersPath, teamFilesPath, teamIntegrationsPath, teamMembersPath, teamPath } from "../../../shared/teams";

export type TeamTab = "active" | "archive" | "files" | "workers" | "members" | "integrations" | "billing";

/** Each tab's label, which names the browser tab on its page too; Active, the team's own page, is named by the team. */
const TAB_LABELS: Readonly<Record<TeamTab, string>> = {
  active: "Active",
  archive: "Archive",
  files: "Files",
  workers: "Workers",
  members: "Members and shares",
  integrations: "Integrations",
  billing: "Billing",
};

type FramePerson = { id: string; name: string; avatarUrl: string | null };

/** Up to three members' faces, then how many more there are. */
function MemberFaces({ members, total }: { members: readonly FramePerson[]; total: number }) {
  const shown = members.slice(0, 3);
  const more = Math.max(0, total - shown.length);
  if (!shown.length) return null;
  return (
    <span className="flex items-center" title={members.map((member) => member.name).join(", ")} aria-label={`${total} ${total === 1 ? "member" : "members"}`}>
      {shown.map((member, index) => (
        <PersonAvatar key={member.id} person={member} className={cn("size-5 text-[10px] ring-2 ring-background", index > 0 && "-ml-1.5")} />
      ))}
      {more ? <span className="-ml-1.5 flex h-5 min-w-5 items-center justify-center rounded-full bg-muted px-1 text-[10px] font-medium text-slate-600 ring-2 ring-background dark:text-slate-300">+{more}</span> : null}
    </span>
  );
}

function Tab({ href, current, children, count }: { href: string; current: boolean; children: ReactNode; count?: number }) {
  return (
    <AppLink
      href={href}
      aria-current={current ? "page" : undefined}
      className={cn(
        "-mb-px inline-flex shrink-0 items-baseline gap-1.5 border-b-2 pb-2 text-sm transition-colors focus-visible:rounded-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/50",
        current ? "border-foreground font-semibold text-foreground" : "border-transparent text-slate-600 hover:text-foreground dark:text-slate-300",
      )}
    >
      {children}
      {count !== undefined ? <span className="text-xs font-medium tabular-nums text-muted-foreground">{count}</span> : null}
    </AppLink>
  );
}

export function TeamPageFrame({
  team,
  members,
  tabs,
  current,
  children,
}: {
  team: { slug: string; name: string; role: "admin" | "member"; memberCount: number };
  members: readonly FramePerson[];
  /** How many live conversations the team has, and how much its Archive holds (conversations and branches archived for
   * the team); unknown while loading. */
  tabs?: { active: number; archive: number };
  current: TeamTab;
  children: ReactNode;
}) {
  const billingOn = useBillingOn();
  useDocumentTitle(current === "active" ? team.name : TAB_LABELS[current]);
  // In my sidebar is a member's own: every member's, an admin's too (`listTeams` says whether the reader is one).
  const teamsQuery = api.listTeams.useQuery({ queryKey: ["listTeams"], queryData: {}, notifyOnChangeProps: ["data"] });
  const mine = teamsQuery.data?.status === 200 ? teamsQuery.data.payload.teams.some((entry) => entry.slug === team.slug) : false;
  return (
    <main className="h-full min-h-0 overflow-y-auto" aria-labelledby="team-page-heading">
      <div className="mx-auto w-full max-w-5xl space-y-4 p-4 sm:p-8">
        <header className="flex min-w-0 flex-wrap items-center gap-3">
          <h1 id="team-page-heading" className="min-w-0 truncate text-lg font-semibold tracking-tight">
            {team.name}
          </h1>
          <MemberFaces members={members} total={Math.max(team.memberCount, members.length)} />
          {/* In my sidebar and Invite stay together at the end, also where they wrap onto a line of their own (a phone). */}
          <div className="ml-auto flex items-center gap-3">
            {mine ? <TeamSidebarProjectsButton team={team} /> : null}
            {team.role === "admin" ? (
              <Button asChild variant="outline" size="sm">
                <AppLink href={`${teamMembersPath(team.slug)}#invite`}>
                  <Plus className="h-4 w-4" />
                  Invite
                </AppLink>
              </Button>
            ) : null}
          </div>
        </header>
        {/* Scrolls sideways where the tabs don't fit; the active tab's underline reaches 1 px past the nav's box over its
            border, which must not make it scroll up and down too. */}
        <nav aria-label={`${team.name}'s pages`} className="flex gap-4 overflow-x-auto overflow-y-hidden border-b border-border sm:gap-5">
          <Tab href={teamPath(team.slug)} current={current === "active"} count={tabs?.active}>
            {TAB_LABELS.active}
          </Tab>
          <Tab href={teamArchivePath(team.slug)} current={current === "archive"} count={tabs?.archive}>
            {TAB_LABELS.archive}
          </Tab>
          <Tab href={teamFilesPath(team.slug)} current={current === "files"}>
            {TAB_LABELS.files}
          </Tab>
          <Tab href={teamWorkersPath(team.slug)} current={current === "workers"}>
            {TAB_LABELS.workers}
          </Tab>
          <Tab href={teamMembersPath(team.slug)} current={current === "members"}>
            {TAB_LABELS.members}
          </Tab>
          <Tab href={teamIntegrationsPath(team.slug)} current={current === "integrations"}>
            {TAB_LABELS.integrations}
          </Tab>
          {(offersPlans && billingOn) || current === "billing" ? (
            <Tab href={teamBillingPath(team.slug)} current={current === "billing"}>
              {TAB_LABELS.billing}
            </Tab>
          ) : null}
        </nav>
        {children}
      </div>
    </main>
  );
}
