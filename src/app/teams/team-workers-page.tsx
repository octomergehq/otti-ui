/**
 * `/t/<team>/workers`: what the team has of its own: its workers, projects, secrets and Git access. A chat on one of
 * its projects belongs to the team, and every member writes in it. An admin sets this up, which gives the team an account
 * of its own; the sections are then the ones that set up one's own account in Settings, working on the team's
 * (`AccountScope`). A member who isn't an admin sees what there is, and changes nothing.
 *
 * `/t/<team>/workers/new-project` adds a project of the team's: the New project page, for the team.
 */
import { useState, type ReactNode } from "react";
import { FolderGit2, KeyRound, Loader2, Monitor, Plus, Settings, Trash2 } from "lucide-react";
import { api, client, queryClient } from "@/api/client";
import { apiErrorMessage } from "@/api/api-error";
import { AccountScope, ofAccount, useAccount, type AccountTeam } from "@/app/account-scope";
import { DEVICES_QUERY_KEY } from "@/app/components/machine-settings/machine-sign-in";
import { GitHostsSettings } from "@/app/components/GitHostsSettings";
import { HttpsHostsSettings } from "@/app/components/HttpsHostsSettings";
import { inDesktop } from "@/app/desktop/bridge";
import { BrowserOnlyNote } from "@/app/desktop/browser-only-pages";
import { NewProjectPage } from "@/app/new-project/NewProjectPage";
import { Callout } from "@/app/onboarding/onboarding-ui";
import { APP_ROUTE_PATHS, resolveRoutePath } from "@/app/route-paths";
import { installCommandNames } from "@/app/settings/machines/client-info";
import { WorkerEnrollment } from "@/app/settings/machines/WorkerEnrollment";
import { SecretsSection } from "@/app/settings/pages/SecretsPage";
import { useWorkersList, WorkersSection } from "@/app/settings/pages/WorkersPage";
import { CompactList, EmptyState, ErrorState, formatRelativeTime, ListRow, LoadingState, RowMenu, SettingsSection, TOUCH_BUTTON, useConfirm } from "@/app/settings/settings-ui";
import { TeamPageFrame } from "@/app/team-list/TeamPageFrame";
import { useTeamTabCounts } from "@/app/team-list/team-list-data";
import { WorkspaceRemediationProvider } from "@/app/workspace-remediation";
import { Button } from "@/components/ui/button";
import { toast } from "@/components/ui/toast";
import { teamIntegrationsPath, teamMembersPath, teamWorkersPath, teamNewProjectPath } from "../../../shared/teams";
import type { TeamPerson } from "./team-ui";
import { AppLink, TEAMS_QUERY_KEY } from "./team-ui";
import { SignedIn, TeamNotFound } from "./team-page";

const teamQueryKey = (team: string) => ["getTeam", team];

export function TeamWorkersPage({ team }: { team: string }) {
  return (
    <SignedIn>
      <TeamWorkers team={team} />
    </SignedIn>
  );
}

function TeamWorkers({ team }: { team: string }) {
  const teamQuery = api.getTeam.useQuery({
    queryKey: teamQueryKey(team),
    queryData: { params: { team } },
    retry: false,
    // What a former member could use leaves their notice as an admin replaces it here.
    refetchInterval: (query) => (query.state.data?.status === 200 && query.state.data.payload.formerMembers.some((former) => former.kept.length) ? 10_000 : false),
  });
  const tabs = useTeamTabCounts(team);
  if (teamQuery.isLoading)
    return (
      <div role="status" className="flex items-center gap-2 p-8 text-sm text-muted-foreground">
        <Loader2 aria-hidden className="size-4 animate-spin" />
        Loading…
      </div>
    );
  if (teamQuery.error || teamQuery.data?.status !== 200) return <TeamNotFound />;
  const { team: view, members, formerMembers } = teamQuery.data.payload;
  return (
    <TeamPageFrame team={view} members={members} tabs={tabs} current="workers">
      {view.accountId && inDesktop ? (
        <BrowserOnlyNote path={teamWorkersPath(view.slug)}>{view.name}&apos;s workers, projects and secrets are in your browser.</BrowserOnlyNote>
      ) : view.accountId ? (
        <AccountScope team={view}>
          <WorkspaceRemediationProvider enabled>
            <TeamAccount team={view} formerMembers={formerMembers} />
          </WorkspaceRemediationProvider>
        </AccountScope>
      ) : (
        <NotSetUp team={view} />
      )}
    </TeamPageFrame>
  );
}

/** A team without an account of its own: what one is for, and the admin's button. */
function NotSetUp({ team }: { team: AccountTeam }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const setUp = async () => {
    setBusy(true);
    setError(null);
    try {
      await client.setUpTeamWorkers({ params: { team: team.slug } });
      await Promise.all([queryClient.invalidateQueries({ queryKey: teamQueryKey(team.slug) }), queryClient.invalidateQueries({ queryKey: [...TEAMS_QUERY_KEY] })]);
    } catch (cause) {
      setError(apiErrorMessage(cause, `Could not set up ${team.name}'s workers.`));
    } finally {
      setBusy(false);
    }
  };
  return (
    <div className="flex flex-col items-center gap-1.5 rounded-lg border border-dashed px-4 py-8 text-center">
      <div aria-hidden className="mb-1.5 grid size-11 place-items-center rounded-xl bg-muted text-muted-foreground">
        <Monitor className="size-[22px]" />
      </div>
      <p className="text-sm font-semibold">{team.name} has no workers of its own</p>
      <p className="max-w-md text-sm text-muted-foreground">
        On them, everyone in {team.name} works in the same chats, with the team's projects and secrets. Each message runs on a model of whoever wrote it, who pays for it.
      </p>
      {team.role !== "admin" ? (
        <p className="max-w-md text-sm text-muted-foreground">An admin of {team.name} sets them up here.</p>
      ) : inDesktop ? (
        <BrowserOnlyNote path={teamWorkersPath(team.slug)}>A team's workers are set up in your browser.</BrowserOnlyNote>
      ) : (
        <Button type="button" className={`${TOUCH_BUTTON} mt-2`} disabled={busy} onClick={() => void setUp()}>
          {busy ? <Loader2 aria-hidden className="size-4 animate-spin" /> : null}
          Set up {team.name}'s workers
        </Button>
      )}
      {error ? (
        <p role="alert" className="text-sm text-destructive">
          {error}
        </p>
      ) : null}
    </div>
  );
}

type Kept = { kind: "secret" | "variable" | "ssh_key" | "access_token" | "worker" | "sign_in" | "api_key" | "webhook" | "invitation"; name: string; project: string | null };
type FormerMember = { userId: string; person: TeamPerson | null; leftAt: string; disabled: boolean; kept: Kept[] };

function TeamAccount({ team, formerMembers }: { team: AccountTeam; formerMembers: readonly FormerMember[] }) {
  const admin = team.role === "admin";
  return (
    <div className="max-w-3xl space-y-10">
      {admin ? formerMembers.map((former) => <FormerMemberNotice key={former.userId} team={team} former={former} />) : null}
      <Workers team={team} admin={admin} />
      <Projects team={team} admin={admin} />
      <SecretsSection id="secrets" description={`Everyone in ${team.name} can have an agent print these.`} empty="No secrets yet." />
      {admin ? (
        <>
          <GitHostsSettings />
          <HttpsHostsSettings />
        </>
      ) : null}
    </div>
  );
}

/** The team's workers, and for an admin the form that connects one: at once while there is none, else behind the list's
 * button. */
function Workers({ team, admin }: { team: AccountTeam; admin: boolean }) {
  const { payload, workers } = useWorkersList();
  const [connecting, setConnecting] = useState(false);
  const first = !!payload && workers.length === 0;
  return (
    <>
      <WorkersSection
        title="Workers"
        add={
          admin && !connecting ? (
            <Button type="button" size="sm" className={TOUCH_BUTTON} onClick={() => setConnecting(true)}>
              <Plus aria-hidden className="size-4" />
              Add worker
            </Button>
          ) : null
        }
        empty={<EmptyState>No worker is connected yet.</EmptyState>}
      />
      {admin ? <UnusedSignIns /> : null}
      {admin && payload && (first || connecting) ? (
        <SettingsSection id="connect" title="Add a worker">
          <WorkerEnrollment
            installCommand={payload.installCommand ?? null}
            names={installCommandNames(payload)}
            existingWorkers={workers.map((worker) => ({ label: worker.label, remote: !!worker.remote }))}
            defaultLabel={first ? `${team.slug}-dev` : ""}
            workerOnly
            onDone={first ? undefined : () => setConnecting(false)}
          />
        </SettingsSection>
      ) : null}
    </>
  );
}

/** The machines that signed in for the team and that no worker has connected with, or that gave its name to another since:
 * an admin ends the sign-in of one that shouldn't connect. */
function UnusedSignIns() {
  const { api: accountApi, client: accountClient, key } = useAccount();
  const query = accountApi.authDeviceList.useQuery({ queryKey: key(DEVICES_QUERY_KEY), queryData: {}, refetchInterval: 10_000 });
  const unused = query.data?.status === 200 ? query.data.payload.devices.filter((device) => device.workerLabel && !device.usedBy.length) : [];
  const { confirm, dialog } = useConfirm();
  const [ending, setEnding] = useState<string | null>(null);
  const end = async (device: (typeof unused)[number]) => {
    const confirmed = await confirm({
      title: `End the sign-in of ${device.workerLabel}?`,
      description: <p>The machine {device.deviceName} can&apos;t connect any more, unless it gets new commands.</p>,
      confirmLabel: "End sign-in",
      destructive: true,
    });
    if (!confirmed) return;
    setEnding(device.id);
    try {
      await accountClient.authDeviceRevoke({ params: { id: device.id } });
    } catch (cause) {
      toast.error("Could not end the sign-in", apiErrorMessage(cause, "Try again."));
    } finally {
      setEnding(null);
      await queryClient.invalidateQueries({ queryKey: DEVICES_QUERY_KEY });
    }
  };
  if (!unused.length) return dialog;
  return (
    <SettingsSection id="signed-in" title="Signed in, not connected">
      {dialog}
      <CompactList
        items={unused}
        label="Machines that signed in and aren't connected"
        getKey={(device) => device.id}
        renderItem={(device) => (
          <ListRow
            title={<span className="font-mono">{device.workerLabel}</span>}
            leading={<KeyRound aria-hidden className="size-4 text-muted-foreground" />}
            subtitle={`On ${device.deviceName}, ${formatRelativeTime(device.createdAt)}`}
            trailing={
              <Button type="button" size="sm" variant="outline" className={TOUCH_BUTTON} disabled={ending !== null} onClick={() => void end(device)}>
                {ending === device.id ? <Loader2 aria-hidden className="size-4 animate-spin" /> : null}
                End sign-in
              </Button>
            }
          />
        )}
      />
    </SettingsSection>
  );
}

function Projects({ team, admin }: { team: AccountTeam; admin: boolean }) {
  const query = api.getProjects.useQuery({ queryKey: ["getProjects"], queryData: {} });
  const projects = query.data?.status === 200 ? query.data.payload.filter((project) => ofAccount(project, team)).sort((left, right) => left.slug.localeCompare(right.slug)) : null;
  const { confirm, dialog } = useConfirm();
  const remove = async (project: { id: string; slug: string }) => {
    const confirmed = await confirm({
      title: `Delete ${project.slug}?`,
      description: <p>Its chats, branches and secrets are deleted for everyone in {team.name}. What was pushed to its remote stays there.</p>,
      confirmLabel: "Delete project",
      destructive: true,
    });
    if (!confirmed) return;
    try {
      await client.deleteProject({ params: { id: project.id } });
      toast(`${project.slug} deleted`);
    } catch (cause) {
      toast.error(`Could not delete ${project.slug}`, apiErrorMessage(cause, "Try again."));
    } finally {
      await queryClient.invalidateQueries({ queryKey: ["getProjects"] });
    }
  };
  return (
    <SettingsSection
      id="projects"
      title="Projects"
      actions={
        admin ? (
          <Button asChild size="sm" className={TOUCH_BUTTON}>
            <AppLink href={teamNewProjectPath(team.slug)}>
              <Plus aria-hidden className="size-4" />
              Add project
            </AppLink>
          </Button>
        ) : undefined
      }
    >
      {dialog}
      {query.isError && !projects ? (
        <ErrorState message={apiErrorMessage(query.error, `Could not load ${team.name}'s projects.`)} onRetry={() => void query.refetch()} />
      ) : !projects ? (
        <LoadingState label="Loading projects…" />
      ) : (
        <CompactList
          items={projects}
          label="Projects"
          getKey={(project) => project.id}
          search={{ placeholder: "Search projects", text: (project) => `${project.slug} ${project.name}` }}
          empty={<EmptyState>No projects yet. A chat needs one.</EmptyState>}
          renderItem={(project) => {
            const settings = resolveRoutePath(APP_ROUTE_PATHS.projectSettings, { projectId: project.id });
            return (
              <ListRow
                title={
                  <AppLink href={resolveRoutePath(APP_ROUTE_PATHS.project, { projectId: project.id }) ?? "/"} className="underline-offset-4 hover:underline">
                    {project.slug}
                  </AppLink>
                }
                leading={<FolderGit2 aria-hidden className="size-4 text-muted-foreground" />}
                subtitle={project.repositoryConnectionSummary.connected ? project.name : "No remote"}
                menu={
                  admin ? (
                    <RowMenu
                      label={`Actions for ${project.slug}`}
                      items={[
                        { label: "Settings", icon: Settings, onSelect: () => settings && window.location.assign(settings) },
                        { label: "Delete project…", icon: Trash2, onSelect: () => void remove(project), destructive: true, separated: true },
                      ]}
                    />
                  ) : undefined
                }
              />
            );
          }}
        />
      )}
    </SettingsSection>
  );
}

/** What to do with what a former member could use, and with what they entered or made themselves, by its kind, in this
 * order. */
const KEPT_WORDS: ReadonlyArray<{ kind: Kept["kind"]; words: (team: AccountTeam) => ReactNode }> = [
  { kind: "secret", words: () => "Replace these secrets where they come from, then here" },
  { kind: "ssh_key", words: () => "Replace the SSH keys for" },
  { kind: "access_token", words: () => "Replace the access tokens for" },
  { kind: "worker", words: () => "They may have copied these workers' sign-ins, so remove them and connect them again" },
  { kind: "sign_in", words: () => "End the sign-ins of these machines, which aren't connected" },
  { kind: "variable", words: () => "Check the values they entered for" },
  { kind: "api_key", words: (team) => <>Replace the API keys they made in {keptLink(teamIntegrationsPath(team.slug), "Integrations")}</> },
  { kind: "webhook", words: (team) => <>Check the webhooks they added in {keptLink(teamIntegrationsPath(team.slug), "Integrations")}</> },
  { kind: "invitation", words: (team) => <>Check the invitations they sent in {keptLink(teamMembersPath(team.slug), "Members and shares")}</> },
];
const keptLink = (href: string, words: string) => (
  <AppLink href={href} className="underline underline-offset-4">
    {words}
  </AppLink>
);

/** Someone left who could use the team's workers and secrets: what of it is as it was then, until an admin says it is
 * seen to. */
function FormerMemberNotice({ team, former }: { team: AccountTeam; former: FormerMember }) {
  const [busy, setBusy] = useState(false);
  const dismiss = async () => {
    setBusy(true);
    try {
      await client.dismissFormerTeamMember({ params: { team: team.slug, userId: former.userId } });
      await queryClient.invalidateQueries({ queryKey: teamQueryKey(team.slug) });
    } catch (cause) {
      toast.error("Could not save that", apiErrorMessage(cause, "Try again."));
    } finally {
      setBusy(false);
    }
  };
  const { kept } = former;
  return (
    <Callout
      tone="warn"
      role="status"
      title={`${former.disabled ? `${former.person?.name ?? "A member"}'s account was disabled` : `${former.person?.name ?? "A member"} left ${team.name} or was removed`} on ${new Date(former.leftAt).toLocaleDateString(undefined, { day: "numeric", month: "long" })}`}
      actions={
        <Button type="button" size="sm" variant="outline" disabled={busy} onClick={() => void dismiss()}>
          {kept.length ? "Dismiss" : "Done"}
        </Button>
      }
    >
      {kept.length ? (
        <div className="space-y-2">
          <p>They could use {team.name}&apos;s workers and secrets, and may have kept copies.</p>
          {KEPT_WORDS.map(({ kind, words }) => {
            const items = kept.filter((item) => item.kind === kind);
            return items.length ? (
              <p key={kind} className="flex flex-wrap items-center gap-1.5">
                <span>{words(team)}:</span>
                {items.map((item) => (
                  <span key={`${item.project ?? ""}/${item.name}`} className="inline-flex items-baseline gap-1">
                    <code className="rounded bg-muted px-1 py-0.5 font-mono text-xs text-foreground">{item.name}</code>
                    {item.project ? <span className="text-xs">in {item.project}</span> : null}
                  </span>
                ))}
              </p>
            ) : null;
          })}
        </div>
      ) : (
        <p>Everything they could use has been replaced since.</p>
      )}
    </Callout>
  );
}

export function TeamNewProjectPage({ team }: { team: string }) {
  return (
    <SignedIn>
      <TeamNewProject team={team} />
    </SignedIn>
  );
}

function TeamNewProject({ team }: { team: string }) {
  const teamQuery = api.getTeam.useQuery({ queryKey: teamQueryKey(team), queryData: { params: { team } }, retry: false });
  if (teamQuery.isLoading) return null;
  const view = teamQuery.data?.status === 200 ? teamQuery.data.payload.team : null;
  if (!view?.accountId || view.role !== "admin") return <TeamNotFound message={view ? `Only an admin of ${view.name} adds projects to it.` : undefined} />;
  return (
    <main className="h-full min-h-0 overflow-y-auto">
      <AccountScope team={view}>
        <NewProjectPage />
      </AccountScope>
    </main>
  );
}
