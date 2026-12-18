/**
 * A member's own choice of a team's projects in their sidebar. A team's project is a repository the team reads other
 * members' sessions on: where the member has a project for it, their project lists those sessions with theirs; else it
 * is a group of its own in their sidebar, a team project. A member's account workspace, whose chats they share by
 * session, is one too, always a team project (`~<handle>`, "alice's workspace"). Every project shows until the member
 * hides it, also one shared with the team later. Only they read or change their choice (`getTeamSidebar`,
 * `setTeamSidebar`), and nobody else sees it.
 *
 * Where it shows: In my sidebar on the team page's frame (`TeamSidebarProjectsButton`, a popover with the checklist,
 * which applies each change at once), In my sidebar… in a team's menu in the sidebar's Teams tab
 * (`TeamSidebarProjectsDialog`, the same checklist in a dialog), the question a new member answers as they join
 * (`JoinTeamProjectsDialog`, after Accept in the Teams tab, `joinedTeamProjects`), and a project's team chip and a team
 * project's menu in the sidebar (`setTeamProjects`, one project for one or more teams). A change shows at once and
 * refreshes the sidebar's list; the change feed's `teams` and `teamSessions` families tell the member's other tabs and
 * devices.
 */
import { useEffect, useId, useState, type ReactNode } from "react";
import { ChevronDown, Loader2, PanelLeft } from "lucide-react";
import { api, client, queryClient } from "@/api/client";
import { apiErrorMessage } from "@/api/api-error";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Switch } from "@/components/ui/switch";
import { toast } from "@/components/ui/toast";
import { cn } from "@/lib/utils";
import { TOUCH_SWITCH } from "@/app/settings/settings-ui";
import type { TeamSidebarProject } from "../../../contract";
import { isTeamWorkspaceKey, teamRepositoryLabel, teamRepositoryNames } from "../../../shared/teams";
import { PersonAvatar, relativeTime } from "./team-ui";

export type { TeamSidebarProject };
type TeamRef = { slug: string; name: string };
type TeamSidebarData = { status: 200; payload: { team: TeamRef; projects: TeamSidebarProject[] } };
type ProjectChange = { key: string; shown: boolean };

export const teamSidebarQueryKey = (slug: string) => ["getTeamSidebar", slug] as const;
/** The sidebar's list (keyed under recent chats, list-data.ts), which a choice changes. */
const LIST_QUERY_KEY = ["getRecentChats", "seen", "list"] as const;

/** A team project's name, as short as it can be among the others it stands beside (`taken`, in lower case): the name
 * of its teammates' project (`name`, which keeps the case the repository key loses), else its repository's name (`api`),
 * else its owner and name (`acme/api`), else the whole key. A member's account workspace (`~alice`) is its label,
 * "alice's workspace", as the team pages name it: handles are unique, and `workspace` alone would say whose it isn't. */
export function teamProjectName(key: string, taken?: ReadonlySet<string>, name?: string | null): string {
  if (isTeamWorkspaceKey(key)) return teamRepositoryLabel(key);
  const names = [...new Set([...(name?.trim() ? [name.trim()] : []), ...teamRepositoryNames(key)])];
  return names.find((candidate) => !taken?.has(candidate.toLowerCase())) ?? names.at(-1)!;
}

/** What a hidden project means, in the words every place uses. */
export const HIDDEN_PROJECT_HINT = "Hidden projects stay on the team page. Your own sessions always show.";

/**
 * Shows or hides projects of a team in the member's sidebar: the cached choice changes at once (back again when the
 * server refuses), then the sidebar's list follows. Throws what the server answered, after putting the choice back.
 */
export async function setTeamProjects(team: TeamRef, changes: readonly ProjectChange[]): Promise<void> {
  if (!changes.length) return;
  const queryKey = [...teamSidebarQueryKey(team.slug)];
  await queryClient.cancelQueries({ queryKey });
  const previous = queryClient.getQueryData<TeamSidebarData>(queryKey);
  const shownByKey = new Map(changes.map((change) => [change.key, change.shown]));
  queryClient.setQueryData<TeamSidebarData>(queryKey, (data) =>
    data?.status === 200
      ? { ...data, payload: { ...data.payload, projects: data.payload.projects.map((project) => (shownByKey.has(project.key) ? { ...project, shown: shownByKey.get(project.key)! } : project)) } }
      : data,
  );
  try {
    const response = await client.setTeamSidebar({ params: { team: team.slug }, body: { projects: changes.map(({ key, shown }) => ({ key, shown })) } });
    queryClient.setQueryData(queryKey, response);
  } catch (cause) {
    queryClient.setQueryData(queryKey, previous);
    throw cause;
  } finally {
    void queryClient.invalidateQueries({ queryKey: [...LIST_QUERY_KEY] });
  }
}

/** Shows or hides projects for one or more teams (a team project's Hide from my sidebar names every team that lists it),
 * with one toast that says so and offers Undo. False where the server refused, which an error toast says. */
export async function changeTeamProjects(teams: readonly TeamRef[], changes: readonly ProjectChange[], label: string): Promise<boolean> {
  const refused = (cause: unknown) => toast.error(`Could not change ${teams.map((team) => team.name).join(" and ")}'s projects in your sidebar`, apiErrorMessage(cause, "Please try again."));
  const done: TeamRef[] = [];
  try {
    for (const team of teams) {
      await setTeamProjects(team, changes);
      done.push(team);
    }
  } catch (cause) {
    refused(cause);
    return false;
  }
  const shown = changes.every((change) => change.shown);
  const undo = changes.map((change) => ({ key: change.key, shown: !change.shown }));
  toast(shown ? `${label} shows in your sidebar` : `${label} is out of your sidebar`, {
    description: shown ? undefined : HIDDEN_PROJECT_HINT,
    actions: [{ label: "Undo", onClick: () => void Promise.all(done.map((team) => setTeamProjects(team, undo))).catch(refused) }],
  });
  return true;
}

/** The member's choice of a team's projects: the team's projects with whether each shows, once read. */
export function useTeamSidebar(team: TeamRef, enabled = true) {
  const query = api.getTeamSidebar.useQuery({
    queryKey: [...teamSidebarQueryKey(team.slug)],
    queryData: { params: { team: team.slug } },
    enabled,
    retry: false,
  });
  const projects = query.data?.status === 200 ? query.data.payload.projects : undefined;
  return { projects, loading: enabled && query.isPending, error: query.isError ? query.error : null, refetch: query.refetch };
}

/** How many of the projects show: "All 3", "2 of 3", "None of 3"; "None yet" without any. */
export function shownSummary(projects: readonly Pick<TeamSidebarProject, "shown">[] | undefined): string | null {
  if (!projects) return null;
  if (!projects.length) return "None yet";
  const shown = projects.filter((project) => project.shown).length;
  return shown === projects.length ? (projects.length === 1 ? "Shown" : `All ${projects.length}`) : shown === 0 ? `None of ${projects.length}` : `${shown} of ${projects.length}`;
}

/** Who works on a project and how much, in one line: "Priya Shah and Alex Kim · 4 sessions · 2 h ago". */
function projectDetails(project: TeamSidebarProject): string {
  const people = project.members.length > 2 ? `${project.members[0]!.name} and ${project.members.length - 1} others` : project.members.map((member) => member.name).join(" and ");
  return [
    people || null,
    `${project.conversations} ${project.conversations === 1 ? "session" : "sessions"}`,
    project.activeAt ? relativeTime(project.activeAt) : null,
  ]
    .filter(Boolean)
    .join(" · ");
}

/**
 * The team's projects with a checkbox each (checked: it shows in the member's sidebar), with Select all and Select
 * none. `isShown` and `onChange` say and change what is chosen: the stored choice, or a dialog's until it is saved.
 */
function ProjectChecklist({
  team,
  projects,
  isShown,
  onChange,
  disabled,
  className,
}: {
  team: TeamRef;
  projects: readonly TeamSidebarProject[];
  isShown: (project: TeamSidebarProject) => boolean;
  onChange: (changes: readonly ProjectChange[]) => void;
  disabled?: boolean;
  className?: string;
}) {
  const id = useId();
  const taken = new Set<string>();
  const names = projects.map((project) => {
    const name = teamProjectName(project.key, taken, project.name);
    taken.add(name.toLowerCase());
    return name;
  });
  const shown = projects.filter(isShown).length;
  const all = (value: boolean) => onChange(projects.filter((project) => isShown(project) !== value).map((project) => ({ key: project.key, shown: value })));
  return (
    <div className={className}>
      <div className="flex items-center justify-between gap-2 pb-1.5 text-xs text-muted-foreground">
        <span aria-live="polite">
          {shown} of {projects.length} {projects.length === 1 ? "project" : "projects"} in your sidebar
        </span>
        <span className="flex items-center gap-1">
          <Button type="button" variant="ghost" size="sm" className="h-6 px-1.5 text-xs" disabled={disabled || shown === projects.length} onClick={() => all(true)}>
            Select all
          </Button>
          <Button type="button" variant="ghost" size="sm" className="h-6 px-1.5 text-xs" disabled={disabled || shown === 0} onClick={() => all(false)}>
            Select none
          </Button>
        </span>
      </div>
      <ul aria-label={`${team.name}'s projects`} className="max-h-72 divide-y overflow-y-auto rounded-md border">
        {projects.map((project, index) => {
          const checkbox = `${id}-${index}`;
          return (
            <li key={project.key} className="flex items-start gap-3 px-3 py-2">
              <Checkbox
                id={checkbox}
                className="mt-0.5"
                checked={isShown(project)}
                disabled={disabled}
                onCheckedChange={(checked) => onChange([{ key: project.key, shown: checked === true }])}
                aria-describedby={`${checkbox}-details`}
              />
              <label htmlFor={checkbox} className="min-w-0 flex-1 cursor-pointer" title={project.label}>
                <span className="flex min-w-0 items-center gap-2">
                  <span className="truncate text-sm font-medium text-foreground">{names[index]}</span>
                  {project.readerProjectId ? (
                    <span className="shrink-0 rounded border border-border px-1 text-[10.5px] leading-4 text-muted-foreground" title="Its sessions show in your own project for this repository">
                      Your project too
                    </span>
                  ) : isTeamWorkspaceKey(project.key) ? (
                    <span className="shrink-0 rounded border border-border px-1 text-[10.5px] leading-4 text-muted-foreground" title="A member's chats without a project: no repository or branch">
                      Chats
                    </span>
                  ) : null}
                </span>
                <span id={`${checkbox}-details`} className="mt-0.5 flex min-w-0 items-center gap-1.5 text-xs text-muted-foreground">
                  {project.members.length ? (
                    <span className="flex shrink-0 items-center" aria-hidden="true">
                      {project.members.slice(0, 3).map((member, place) => (
                        <PersonAvatar key={member.id} person={member} className={cn("size-4 text-[9px] ring-1 ring-background", place > 0 && "-ml-1")} />
                      ))}
                    </span>
                  ) : null}
                  <span className="truncate">{projectDetails(project)}</span>
                </span>
              </label>
            </li>
          );
        })}
      </ul>
    </div>
  );
}

/**
 * In my sidebar (the team page's frame): how many of the team's projects show in the member's sidebar, and a popover
 * with the checklist, where each change applies at once.
 */
export function TeamSidebarProjectsButton({ team, className, align = "end" }: { team: TeamRef; className?: string; align?: "start" | "end" }) {
  const [open, setOpen] = useState(false);
  const sidebar = useTeamSidebar(team);
  const summary = shownSummary(sidebar.projects);
  const { pending, change } = useApplyTeamProjects(team);
  return (
    <Popover
      open={open}
      onOpenChange={(next) => {
        setOpen(next);
        // What the team reads may have changed since: a project shared since shows in the list as it opens.
        if (next) void sidebar.refetch();
      }}
    >
      <PopoverTrigger asChild>
        <Button variant="outline" size="sm" className={cn("gap-1.5", className)} aria-label={`${team.name}'s projects in my sidebar${summary ? `: ${summary}` : ""}`}>
          <PanelLeft className="size-3.5 text-muted-foreground" aria-hidden="true" />
          In my sidebar
          {summary ? <span className="text-xs font-normal tabular-nums text-muted-foreground">{summary}</span> : null}
          <ChevronDown className="size-3.5 text-muted-foreground" aria-hidden="true" />
        </Button>
      </PopoverTrigger>
      <PopoverContent align={align} className="w-[26rem] max-w-[calc(100vw-1rem)] p-3 text-sm">
        <p className="font-medium text-foreground">{team.name}'s projects in your sidebar</p>
        <p className="mt-1 text-xs text-muted-foreground">
          Your sidebar lists your teammates' sessions on the projects you check, read-only. Projects shared with {team.name} later show too, until you hide
          them. {HIDDEN_PROJECT_HINT}
        </p>
        <TeamSidebarBody team={team} sidebar={sidebar} className="mt-3">
          {(projects) => <ProjectChecklist team={team} projects={projects} isShown={(project) => project.shown} onChange={(changes) => void change(changes)} disabled={pending} />}
        </TeamSidebarBody>
      </PopoverContent>
    </Popover>
  );
}

/** The checklist's place while the team's projects load, when they couldn't, and when the team has none yet. */
function TeamSidebarBody({
  team,
  sidebar,
  className,
  children,
}: {
  team: TeamRef;
  sidebar: ReturnType<typeof useTeamSidebar>;
  className?: string;
  children: (projects: readonly TeamSidebarProject[]) => ReactNode;
}) {
  if (sidebar.projects?.length) return <div className={className}>{children(sidebar.projects)}</div>;
  return (
    <div className={cn("rounded-md border border-dashed p-3 text-xs text-muted-foreground", className)} role="status">
      {sidebar.loading ? (
        <span className="flex items-center gap-2">
          <Loader2 className="size-3.5 animate-spin" aria-hidden="true" />
          Finding {team.name}'s projects…
        </span>
      ) : sidebar.error ? (
        apiErrorMessage(sidebar.error, `${team.name}'s projects could not be loaded.`)
      ) : (
        `${team.name}'s members haven't shared work yet. Their projects show in your sidebar as they share it.`
      )}
    </div>
  );
}

/**
 * In my sidebar… in a team's menu in the sidebar's Teams tab: the team page's checklist in a dialog, where each change
 * applies at once. It reads the team's projects again as it opens.
 */
export function TeamSidebarProjectsDialog({ team, open, onOpenChange }: { team: TeamRef; open: boolean; onOpenChange: (open: boolean) => void }) {
  const sidebar = useTeamSidebar(team, open);
  const { pending, change } = useApplyTeamProjects(team);
  const { refetch } = sidebar;
  useEffect(() => {
    if (open) void refetch();
  }, [open, refetch]);
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[90dvh] max-w-lg overflow-y-auto">
        <DialogHeader>
          <DialogTitle>{team.name}'s projects in your sidebar</DialogTitle>
          <DialogDescription>
            Your sidebar lists your teammates' sessions on the projects you check, read-only. Projects shared with {team.name} later show too, until you hide
            them.
          </DialogDescription>
        </DialogHeader>
        <TeamSidebarBody team={team} sidebar={sidebar}>
          {(projects) => <ProjectChecklist team={team} projects={projects} isShown={(project) => project.shown} onChange={(changes) => void change(changes)} disabled={pending} />}
        </TeamSidebarBody>
        <p className="text-xs text-muted-foreground">{HIDDEN_PROJECT_HINT}</p>
        <DialogFooter>
          <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>
            Done
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

/** Applies a checklist's changes at once, saying so when the server refuses them. */
function useApplyTeamProjects(team: TeamRef) {
  const [pending, setPending] = useState(false);
  const change = async (changes: readonly ProjectChange[]) => {
    if (!changes.length) return;
    setPending(true);
    try {
      await setTeamProjects(team, changes);
    } catch (cause) {
      toast.error(`Could not change ${team.name}'s projects in your sidebar`, apiErrorMessage(cause, "Please try again."));
    } finally {
      setPending(false);
    }
  };
  return { pending, change };
}

/**
 * What to ask a member who just joined a team: its projects, read afresh (and the sidebar's list refreshed, which now
 * lists them), for `JoinTeamProjectsDialog`. A team that reads nobody's work yet has nothing to ask about: a toast says
 * its projects show as they are shared, and the answer is null, as it is when they couldn't be read.
 */
export async function joinedTeamProjects(team: TeamRef): Promise<TeamSidebarProject[] | null> {
  const response = await client.getTeamSidebar({ params: { team: team.slug } }).catch(() => null);
  if (response?.status !== 200) return null;
  queryClient.setQueryData([...teamSidebarQueryKey(team.slug)], response);
  void queryClient.invalidateQueries({ queryKey: [...LIST_QUERY_KEY] });
  if (response.payload.projects.length) return response.payload.projects;
  toast(`You joined ${team.name}`, {
    description: `Its projects show in your sidebar as its members share their work. Choose which with In my sidebar on ${team.name}'s page.`,
  });
  return null;
}

/**
 * The question a member answers as they join a team: which of its projects show in
 * their sidebar, every one checked to begin with. Done saves what is checked; closing it any other way keeps every
 * project, as a member who was never asked has it.
 */
export function JoinTeamProjectsDialog({ team, projects, open, onOpenChange }: { team: TeamRef; projects: readonly TeamSidebarProject[]; open: boolean; onOpenChange: (open: boolean) => void }) {
  const [chosen, setChosen] = useState<ReadonlyMap<string, boolean>>(() => new Map(projects.map((project) => [project.key, project.shown])));
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const isShown = (project: TeamSidebarProject) => chosen.get(project.key) ?? project.shown;
  const shown = projects.filter(isShown).length;
  const save = async () => {
    const changes = projects.filter((project) => isShown(project) !== project.shown).map((project) => ({ key: project.key, shown: isShown(project) }));
    setSaving(true);
    setError(null);
    try {
      await setTeamProjects(team, changes);
      onOpenChange(false);
      toast(
        shown === projects.length ? `${team.name}'s projects show in your sidebar` : shown === 0 ? `${team.name}'s projects are out of your sidebar` : `${shown} of ${team.name}'s projects show in your sidebar`,
        { description: `Change this with In my sidebar on ${team.name}'s page.` },
      );
    } catch (cause) {
      setError(apiErrorMessage(cause, "Your choice could not be saved. Please try again."));
    } finally {
      setSaving(false);
    }
  };
  return (
    <Dialog open={open} onOpenChange={(next) => !saving && onOpenChange(next)}>
      <DialogContent className="max-w-lg">
        <DialogHeader>
          <DialogTitle>You joined {team.name}</DialogTitle>
          <DialogDescription>
            Which of {team.name}'s projects should show in your sidebar? Your sidebar lists your teammates' sessions on them, read-only. Projects shared later
            show too, until you hide them.
          </DialogDescription>
        </DialogHeader>
        <ProjectChecklist
          team={team}
          projects={projects}
          isShown={isShown}
          onChange={(changes) => setChosen((previous) => new Map([...previous, ...changes.map((change) => [change.key, change.shown] as const)]))}
          disabled={saving}
        />
        <p className="text-xs text-muted-foreground">{HIDDEN_PROJECT_HINT}</p>
        {error ? (
          <p role="alert" className="text-sm text-destructive">
            {error}
          </p>
        ) : null}
        <DialogFooter>
          <Button type="button" onClick={() => void save()} disabled={saving}>
            {saving ? <Loader2 className="size-4 animate-spin" aria-hidden="true" /> : null}
            {shown === 0 ? "Show none" : shown === projects.length ? (projects.length === 1 ? "Show it" : `Show all ${projects.length}`) : `Show ${shown} of ${projects.length}`}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

/**
 * A team's choice for one project, as a project's team chip in the sidebar offers it: Show <team>'s sessions here,
 * with what hidden means under it.
 */
export function TeamProjectSwitchCard({
  team,
  repositoryKey,
  label,
  hidden,
  className,
}: {
  team: TeamRef;
  repositoryKey: string;
  label: string;
  hidden: boolean;
  className?: string;
}) {
  const id = useId();
  const [busy, setBusy] = useState(false);
  const toggle = async (shown: boolean) => {
    setBusy(true);
    await changeTeamProjects([team], [{ key: repositoryKey, shown }], label);
    setBusy(false);
  };
  return (
    <div className={cn("flex items-start gap-3 rounded-md border border-border p-2", className)}>
      <div className="min-w-0 flex-1">
        <label htmlFor={id} className="block cursor-pointer font-medium text-foreground">
          Show {team.name}'s sessions on {label} in my sidebar
        </label>
        <p id={`${id}-hint`} className="mt-0.5 text-muted-foreground">
          {hidden ? `Hidden: your sidebar leaves them out. ${HIDDEN_PROJECT_HINT}` : `Off hides them from your sidebar. ${HIDDEN_PROJECT_HINT}`}
        </p>
      </div>
      <Switch
        id={id}
        className={cn(TOUCH_SWITCH, "mt-0.5")}
        checked={!hidden}
        disabled={busy}
        aria-describedby={`${id}-hint`}
        onCheckedChange={(checked) => void toggle(checked)}
      />
    </div>
  );
}
