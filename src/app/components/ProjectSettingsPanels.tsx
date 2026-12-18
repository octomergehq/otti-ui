import { useEffect, useMemo, useRef, useState, type FormEvent, type KeyboardEvent } from "react";
import { AlertTriangle, ExternalLink, KeyRound, Loader2, Plus, RefreshCw, Trash2, X } from "lucide-react";
import { api, client, queryClient } from "@/api/client";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { cn } from "@/lib/utils";
import { useWorkspaceRemediation } from "@/app/workspace-remediation";
import { ModelSelector } from "@/app/chat/model-selector";
import { offeredSelection, resolveModelSelection } from "@/app/chat/model-selection";
import { MODEL_EFFORT_LABELS } from "@ricsam/r5d-api/model-efforts";
import type { ModelSelection } from "../../../shared/model-selection";
import { continuing, hostLabel, importProgressText, importStateOf, type ProjectRepositoryView } from "./ssh-remote-helpers";
import { HttpsCredentialRemovalNote, httpsHostLabel } from "./HttpsRemoteSetup";
import { RetryImportPanel } from "./SshRemoteSetup";
import { gitProviderDescriptor, useGitProviders } from "@/app/git-providers/git-providers";
import { gitProviderPieces, ProviderMark, showsPiece, surfaceOrder } from "@/app/git-providers/registry";
import { RepositoryPicker } from "@/app/git-providers/repositories";
import { ReplaceRemote } from "@/app/git-providers/ReplaceRemote";
import { RepositoryMatchNotice } from "./RepositoryMatchNotice";
import { remoteUrlLinks } from "../../../shared/git-host-kinds";
import { apiErrorMessage } from "@/api/api-error";
import { lostAnswerReason, repeatWhileOutcomeUnknown } from "@/api/request-outcome";
import { TOUCH_BUTTON, TOUCH_SWITCH } from "@/app/settings/settings-ui";
import { toast } from "@/components/ui/toast";
import { PRODUCT_NAME } from "@/app/product-name";

const refreshProjectRepository = (projectId: string) => {
  void queryClient.invalidateQueries({ queryKey: ["getProjects"] });
  void queryClient.invalidateQueries({ queryKey: ["getProject"] });
  void queryClient.invalidateQueries({ queryKey: ["getProjectRepoConnection", projectId] });
  void queryClient.invalidateQueries({ queryKey: ["getProjectRemoteBranches", projectId] });
};

const refreshRenamedProject = async (projectId: string) => {
  await Promise.all([
    queryClient.invalidateQueries({ queryKey: ["getProjects"] }),
    queryClient.invalidateQueries({ queryKey: ["getProject", projectId] }),
    queryClient.invalidateQueries({ queryKey: ["getProjectBranches", projectId] }),
    queryClient.invalidateQueries({ queryKey: ["getProjectChats", projectId] }),
    queryClient.invalidateQueries({ queryKey: ["getRecentChats"] }),
    queryClient.invalidateQueries({ queryKey: ["getUnseenChats"] }),
  ]);
};

/** Adds an identifying remote to a project without one: from each offered provider that has a source, a
 * repository of its list (GitHub's) or its own form (SSH's URL and key). Once added, the remote's own panel takes its
 * place and shows how far it is set up. */
function AddRemotePanel({
  projectId,
  initialized,
  onConnected,
}: {
  projectId: string;
  initialized: boolean;
  onConnected: (notice?: string) => void;
}) {
  const { canonicalMutationsDisabled, disabledReason } = useWorkspaceRemediation();
  const view = useGitProviders();
  const options = surfaceOrder(view.providers ?? []).filter((provider) => showsPiece(provider, "source") && (provider.repositories || gitProviderPieces(provider.id).AddRemote));
  const [chosen, setChosen] = useState<string | null>(null);
  const kind = options.find((provider) => provider.id === chosen) ?? options[0] ?? null;
  const [error, setError] = useState<string | null>(null);
  const OwnForm = kind ? gitProviderPieces(kind.id).AddRemote : undefined;

  return (
    <div className="space-y-3 rounded-md border p-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="flex items-center gap-2 text-sm font-medium">
          <Plus className="h-4 w-4" />
          Add a remote
        </p>
        {options.length > 1 ? (
          <div className="inline-flex max-w-full flex-wrap rounded-md border bg-background p-0.5" role="group" aria-label="Remote type">
            {options.map((provider) => (
              <button
                key={provider.id}
                type="button"
                aria-pressed={kind?.id === provider.id}
                onClick={() => setChosen(provider.id)}
                className={cn(
                  "min-h-11 rounded px-2.5 py-1 text-xs transition-colors md:min-h-8",
                  kind?.id === provider.id ? "bg-primary text-primary-foreground" : "text-muted-foreground hover:text-foreground",
                )}
              >
                {gitProviderPieces(provider.id).source.short}
              </button>
            ))}
          </div>
        ) : null}
      </div>
      {initialized ? (
        <p className="text-xs text-muted-foreground">The project keeps its branches and history: {PRODUCT_NAME} only records the remote.</p>
      ) : null}
      {!kind ? (
        <div className="flex items-center gap-2 text-xs text-muted-foreground">
          <Loader2 className="h-3 w-3 animate-spin" />
          Loading…
        </div>
      ) : OwnForm ? (
        <OwnForm projectId={projectId} onConnected={onConnected} onError={setError} disabled={canonicalMutationsDisabled} disabledReason={disabledReason} />
      ) : (
        <RepositoryPicker
          provider={kind}
          connected={view.connected(kind.id)}
          projectId={projectId}
          onConnected={() => onConnected()}
          onError={setError}
          disabled={canonicalMutationsDisabled}
          disabledReason={disabledReason}
        />
      )}
      {error ? (
        <p role="alert" className="text-xs text-destructive">
          {error}
        </p>
      ) : null}
    </div>
  );
}

type RemovedRemote = { url: string | null; host: string | null; deployKeyFingerprint: string | null; httpsCredential: boolean };

/** Start without a remote: a project whose remote was removed before anything was
 * imported has no history, and waits for the next remote to import its repository. This gives it the initial commit
 * a project created without a remote gets (startProjectWithoutRemote); a remote added later is then only recorded. */
function StartWithoutRemote({ projectId, onStarted }: { projectId: string; onStarted: (message: string) => void }) {
  const { canonicalMutationsDisabled, disabledReason } = useWorkspaceRemediation();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const start = async () => {
    if (busy || canonicalMutationsDisabled) return;
    setBusy(true);
    setError(null);
    try {
      await client.startProjectWithoutRemote({ params: { projectId }, body: {} });
      void queryClient.invalidateQueries({ queryKey: ["getProjectBranches", projectId] });
      onStarted(`The project starts without a remote: ${PRODUCT_NAME} gave it a first commit on main.`);
    } catch (cause) {
      setError(apiErrorMessage(cause, "Could not start the project without a remote."));
    } finally {
      setBusy(false);
    }
  };
  return (
    <div className="space-y-2 rounded-md border border-dashed p-3">
      <p className="text-sm font-medium">Or start without a remote</p>
      <p className="text-xs text-muted-foreground">
        {PRODUCT_NAME} gives the project a first commit, a README on main, as it does a project created without a remote. A remote you add later is then
        only recorded: the project keeps that history instead of importing the repository&apos;s.
      </p>
      <Button type="button" variant="outline" size="sm" className={TOUCH_BUTTON} onClick={() => void start()} disabled={busy || canonicalMutationsDisabled} title={disabledReason}>
        {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : null}
        {busy ? "Making the first commit…" : "Start without a remote"}
      </Button>
      {error ? (
        <p role="alert" className="text-xs text-destructive">
          {error}
        </p>
      ) : null}
    </div>
  );
}

function RemoveRemoteDialog({
  projectId,
  view,
  open,
  onOpenChange,
  onRemoved,
}: {
  projectId: string;
  view: ProjectRepositoryView;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onRemoved: (removed: RemovedRemote) => void;
}) {
  const { canonicalMutationsDisabled, disabledReason } = useWorkspaceRemediation();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const connection = view.connection;
  const ssh = view.ssh;
  const https = view.https;
  const host = ssh ? hostLabel(ssh.host, ssh.port) : https ? httpsHostLabel(https.host, https.port) : null;
  const deployKey = ssh?.deployKey ?? null;

  const remove = async () => {
    if (busy || canonicalMutationsDisabled) return;
    setBusy(true);
    setError(null);
    try {
      const { payload } = await client.deleteProjectRepository({ params: { projectId } });
      onRemoved({ url: payload.url ?? connection?.url ?? null, host, deployKeyFingerprint: payload.deployKey?.fingerprint ?? null, httpsCredential: payload.httpsCredential });
      onOpenChange(false);
    } catch (cause) {
      setError(apiErrorMessage(cause, "Could not remove the remote."));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        onOpenChange(next);
        if (!next) setError(null);
      }}
    >
      <DialogContent className="max-h-[calc(100dvh-2rem)] overflow-y-auto [overflow-wrap:anywhere]">
        <DialogHeader>
          <DialogTitle>Remove the remote?</DialogTitle>
          <DialogDescription>
            {PRODUCT_NAME} stops using <span className="break-all font-mono">{connection?.url}</span> for this project. Nothing changes on the remote
            itself.
          </DialogDescription>
        </DialogHeader>
        <div className="space-y-2 text-sm">
          {view.initialized ? (
            <p>The project keeps its branches and history in {PRODUCT_NAME}. Pull, Push and reviews stop until you add a remote again.</p>
          ) : (
            <p>
              {PRODUCT_NAME} hasn&apos;t imported anything from it, so the project has no history yet: it waits for the next remote you add, which imports
              the repository.
            </p>
          )}
          {deployKey ? (
            <p>
              {PRODUCT_NAME} deletes the private key of this project's deploy key (
              <span className="break-all font-mono text-xs">{deployKey.fingerprint}</span>). Remove the deploy key from the repository on{" "}
              {host} too.
            </p>
          ) : null}
          {ssh?.keyKind === "account" ? <p>Your account key for {host} stays in Settings → Git.</p> : null}
          {https?.credential?.source === "project" && host ? <HttpsCredentialRemovalNote host={host} /> : null}
          {https?.credential?.source === "account" ? <p>Your account credential for {host} stays in Settings → Git.</p> : null}
        </div>
        {error ? (
          <p role="alert" className="text-sm text-destructive">
            {error}
          </p>
        ) : null}
        <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
          <Button className={TOUCH_BUTTON} variant="outline" onClick={() => onOpenChange(false)} disabled={busy}>
            Cancel
          </Button>
          <Button
            className={TOUCH_BUTTON}
            variant="destructive"
            onClick={() => void remove()}
            disabled={busy || canonicalMutationsDisabled}
            title={disabledReason}
          >
            {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <Trash2 className="h-4 w-4" />}
            Remove remote
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}

/** The project's identifying remote: a provider's repository, an SSH remote on any git host, or none. A
 * provider with a setup of its own (SSH's keys, host key and Check access) shows it in every state; a provider's
 * repository whose import failed or stopped before it finished has Retry import. */
function RepositorySettings({ projectId, view, loadError }: { projectId: string; view: ProjectRepositoryView | null; loadError: unknown }) {
  const { canonicalMutationsDisabled, disabledReason } = useWorkspaceRemediation();
  const providers = useGitProviders();
  const [info, setInfo] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [syncing, setSyncing] = useState(false);
  const [removeOpen, setRemoveOpen] = useState(false);
  const [removed, setRemoved] = useState<RemovedRemote | null>(null);

  useEffect(() => {
    setInfo(null);
    setError(null);
    setSyncing(false);
    setRemoved(null);
  }, [projectId]);

  if (!view) {
    return loadError ? (
      <p role="alert" className="text-xs text-destructive">
        {apiErrorMessage(loadError, "Could not load the project's remote.")}
      </p>
    ) : (
      <div className="flex items-center gap-2 text-xs text-muted-foreground">
        <Loader2 className="h-3 w-3 animate-spin" />
        Loading the project's remote…
      </div>
    );
  }

  const connection = view.connection;
  const state = importStateOf(view);
  // An import has started: it runs, or it stopped before it finished and waits for Retry import. Either way the
  // remote stays until it ends.
  const importing = state === "running" || state === "interrupted";
  // Where the running import is.
  const importStep = importProgressText(view);
  const provider = connection ? gitProviderDescriptor(providers, connection.provider) : null;
  const OwnSetup = connection ? gitProviderPieces(connection.provider).RemoteSetup : undefined;
  const links = connection ? remoteUrlLinks(connection.url, providers.kindOf) : null;
  const syncRepository = async () => {
    setSyncing(true);
    setInfo(null);
    setError(null);
    try {
      const { payload } = await client.syncProjectRepository({ params: { projectId }, body: {} });
      refreshProjectRepository(projectId);
      const providerName = provider?.name ?? connection?.provider ?? "provider";
      if (payload.changed) {
        const from = payload.previousIdentity ?? payload.previousUrl ?? "previous repository";
        const to = payload.repository.connection?.identity ?? payload.repository.connection?.url ?? "current repository";
        setInfo(`Updated remote from ${from} to ${to}. Connected workers update their origin remote on their next sync.`);
        toast("Repository synced");
      } else {
        setInfo(`${providerName} repository is already up to date.`);
        toast("Repository is up to date");
      }
    } catch (cause) {
      setError(apiErrorMessage(cause, "Could not sync the repository with its provider."));
      // A sync that found another repository at the URL recorded it: the notice with both ways out shows.
      refreshProjectRepository(projectId);
    } finally {
      setSyncing(false);
    }
  };
  // While the URL and the repository ID part, the notice's two ways out replace Sync.
  const split = connection?.repositoryMatch?.state === "split";
  const syncButton =
    connection && connection.providerRepoId !== null && !split ? (
      <Button
        type="button"
        variant="outline"
        size="sm"
        className={cn(TOUCH_BUTTON, "w-full sm:w-auto")}
        onClick={() => void syncRepository()}
        disabled={syncing || canonicalMutationsDisabled || importing}
        title={disabledReason ?? (importing ? "Wait for the repository import to finish before syncing" : undefined)}
      >
        {syncing ? <Loader2 className="h-4 w-4 animate-spin" /> : <RefreshCw className="h-4 w-4" />}
        Sync with {provider?.name ?? connection.provider}
      </Button>
    ) : null;
  const removeButton = connection ? (
    <Button
      type="button"
      variant="outline"
      size="sm"
      className={cn(TOUCH_BUTTON, "w-full text-destructive sm:w-auto")}
      onClick={() => setRemoveOpen(true)}
      disabled={canonicalMutationsDisabled || importing}
      title={
        disabledReason ??
        (state === "interrupted"
          ? "Retry the import first: the remote can be removed once the import has ended"
          : importing
            ? "Wait for the repository import to finish before removing the remote"
            : undefined)
      }
    >
      <Trash2 className="h-4 w-4" />
      Remove remote
    </Button>
  ) : null;
  // A remote added (or one replacing the remote being set up): its panel shows its state, so the line under it says
  // only what that panel can't, and an earlier action's line goes.
  const onConnected = (notice?: string) => {
    setInfo(notice ?? null);
    setError(null);
    setRemoved(null);
    refreshProjectRepository(projectId);
  };

  return (
    <div className="space-y-3">
      {removed ? (
        <div role="status" className="flex items-start gap-2 rounded-md border border-amber-500/50 bg-amber-500/10 p-3 text-xs">
          <KeyRound aria-hidden className="mt-0.5 h-4 w-4 shrink-0 text-amber-700 dark:text-amber-300" />
          <div className="min-w-0 flex-1 space-y-1">
            <p>
              Removed the remote
              {removed.url ? (
                <>
                  {" "}
                  <span className="break-all font-mono">{removed.url}</span>
                </>
              ) : null}
              . {view.initialized ? "The project keeps its branches and history." : "The project has no history yet: add a remote to import the repository."}
            </p>
            {removed.deployKeyFingerprint ? (
              <p>
                {PRODUCT_NAME} deleted the private key of its deploy key <span className="break-all font-mono">{removed.deployKeyFingerprint}</span>.
                Remove this deploy key from {removed.host ?? "the host"} too.
              </p>
            ) : null}
            {removed.httpsCredential ? (
              <p>{PRODUCT_NAME} deleted the access token it kept for this remote. If nothing else uses it, revoke it on {removed.host ?? "the host"} too.</p>
            ) : null}
          </div>
          <button
            type="button"
            aria-label="Dismiss"
            className="shrink-0 text-muted-foreground hover:text-foreground"
            onClick={() => setRemoved(null)}
          >
            <X className="h-4 w-4" />
          </button>
        </div>
      ) : null}

      {!connection ? (
        <>
          <p className="text-sm text-muted-foreground">
            {view.initialized
              ? `This project has no remote. Its branches and history live in ${PRODUCT_NAME}. Pull, Push and reviews need one.`
              : "This project has no remote and no history yet: add a remote to import its repository."}
          </p>
          <AddRemotePanel projectId={projectId} initialized={view.initialized} onConnected={onConnected} />
          {view.initialized ? null : <StartWithoutRemote projectId={projectId} onStarted={onConnected} />}
        </>
      ) : OwnSetup ? (
        <>
          <OwnSetup projectId={projectId} />
          <ReplaceRemote projectId={projectId} view={view} onReplaced={onConnected} />
          <div className="flex justify-end border-t pt-3">{removeButton}</div>
        </>
      ) : connection.status === "active" ? (
        <div className="space-y-3">
          <RepositoryMatchNotice
            projectId={projectId}
            connection={connection}
            onSynced={(message) => {
              setInfo(message);
              setError(null);
            }}
          />
          <div className="space-y-1 rounded-md bg-muted p-3">
            <p className="text-xs text-muted-foreground">Connected repository</p>
            <p className="break-all font-mono text-sm">{connection.url}</p>
            <p className="flex items-start gap-1 text-xs text-muted-foreground">
              {provider ? <ProviderMark provider={provider} className="mt-0.5 h-3 w-3 shrink-0" /> : null}
              Provider: {provider?.name ?? connection.provider}
              {connection.identity ? ` · identity ${connection.identity}` : ""}
            </p>
            {links ? (
              <a href={links.repository} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 text-xs underline-offset-4 hover:underline">
                Open on {new URL(links.repository).host}
                <ExternalLink aria-hidden className="h-3 w-3" />
              </a>
            ) : null}
          </div>
          <div className="flex flex-wrap justify-end gap-2">
            {syncButton}
            {removeButton}
          </div>
        </div>
      ) : state === "failed" || state === "interrupted" ? (
        <div className="space-y-3">
          <div
            className={cn(
              "space-y-2 rounded-md border p-3",
              state === "failed" ? "border-destructive/40 bg-destructive/10" : "border-amber-500/50 bg-amber-500/10",
            )}
          >
            <p className="break-all font-mono text-xs">{connection.url}</p>
            <RetryImportPanel projectId={projectId} view={view} />
          </div>
          <div className="flex flex-wrap justify-end gap-2">
            {syncButton}
            {removeButton}
          </div>
        </div>
      ) : (
        <div className="space-y-2 rounded-md border p-3">
          <div className="flex items-center gap-2 text-sm font-medium">
            <Loader2 className="h-4 w-4 animate-spin" />
            Preparing repository connection
          </div>
          <p className="break-all font-mono text-xs">{connection.url}</p>
          <p className="text-xs text-muted-foreground">
            {PRODUCT_NAME} is importing the repository{importStep ? `: ${continuing(importStep)}` : ""}. Your workers receive it the next time they synchronize.
          </p>
          {!importing ? <div className="flex justify-end">{removeButton}</div> : null}
        </div>
      )}

      {info ? <p className="text-xs text-muted-foreground">{info}</p> : null}
      {error ? <p className="text-xs text-destructive">{error}</p> : null}

      {connection ? (
        <RemoveRemoteDialog
          projectId={projectId}
          view={view}
          open={removeOpen}
          onOpenChange={setRemoveOpen}
          onRemoved={(next) => {
            setRemoved(next);
            setInfo(null);
            setError(null);
            refreshProjectRepository(projectId);
          }}
        />
      ) : null}
    </div>
  );
}

export function RepositorySettingsPanel({ projectId }: { projectId: string }) {
  const query = api.getProjectRepoConnection.useQuery({
    queryKey: ["getProjectRepoConnection", projectId],
    queryData: { params: { projectId } },
    refetchInterval: 3000,
  });
  return <RepositorySettings projectId={projectId} view={query.data?.payload ?? null} loadError={query.error} />;
}

export function ProjectRenameSettings({ project }: { project: { id: string; slug: string; name: string } }) {
  const { canonicalMutationsDisabled, disabledReason } = useWorkspaceRemediation();
  const [slug, setSlug] = useState(project.slug);
  const [busy, setBusy] = useState(false);
  const [statusNote, setStatusNote] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    setSlug(project.slug);
  }, [project.slug]);

  useEffect(() => {
    setStatusNote(null);
    setError(null);
  }, [project.id]);

  const trimmed = slug.trim();
  const unchanged = !trimmed || trimmed === project.slug;

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (unchanged || busy || canonicalMutationsDisabled) return;
    setBusy(true);
    setError(null);
    setStatusNote(null);
    try {
      const response = await repeatWhileOutcomeUnknown(
        () => client.renameProject({ params: { id: project.id }, body: { slug: trimmed, wait: false } }),
        {
          onRepeat: (cause) => setStatusNote(`Checking rename status (${lostAnswerReason(cause)})…`),
        },
      );
      if (response.status === 202) {
        setStatusNote(response.payload.message);
        return;
      }
      await refreshRenamedProject(project.id);
      setStatusNote(`Renamed project to ${response.payload.slug}. Connected workers move checkouts on their next sync.`);
      toast(`Project renamed to ${response.payload.slug}`);
    } catch (cause) {
      setError(apiErrorMessage(cause, "Could not rename the project."));
      setStatusNote(null);
    } finally {
      setBusy(false);
    }
  };

  return (
    <form onSubmit={(event) => void submit(event)} className="space-y-4">
      <div className="space-y-2">
        <Label htmlFor="project-slug">Project name</Label>
        <div className="flex flex-col gap-2 sm:flex-row">
          <Input
            id="project-slug"
            value={slug}
            onChange={(event) => {
              setSlug(event.target.value);
              setError(null);
            }}
            placeholder="my-project"
            autoComplete="off"
            spellCheck={false}
            disabled={busy || canonicalMutationsDisabled}
            className="font-mono"
          />
          <Button
            type="submit"
            className={cn(TOUCH_BUTTON, "shrink-0")}
            disabled={unchanged || busy || canonicalMutationsDisabled}
            title={disabledReason}
          >
            {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : null}
            Rename project
          </Button>
        </div>
        <p className="text-xs text-muted-foreground">
          Checkouts live under <span className="font-mono">projects/{trimmed || project.slug}/&lt;branch&gt;</span>. Renaming moves the
          project directory in workspace storage and on your workers, updates in-checkout plans, and keeps all conversations, branches,
          archives, environment variables, shares and schedules.
        </p>
        <p className="text-xs text-muted-foreground">
          Stop active conversations and running shell commands in this project before renaming. Every enrolled workspace worker must be
          updated to support project renames.
        </p>
      </div>
      {statusNote ? (
        <p role="status" className="text-xs text-muted-foreground">
          {statusNote}
        </p>
      ) : null}
      {error ? (
        <p role="alert" className="text-xs text-destructive">
          {error}
        </p>
      ) : null}
    </form>
  );
}

export function DevelopmentModeSettings({ project }: { project: { id: string; backwardsCompatible: boolean } }) {
  const { canonicalMutationsDisabled, disabledReason } = useWorkspaceRemediation();
  const [projectSettingsError, setProjectSettingsError] = useState<string | null>(null);

  const updateProjectMutation = api.updateProject.useMutation();

  const handleToggleBackwardsCompatible = async (checked: boolean) => {
    if (canonicalMutationsDisabled) return;
    setProjectSettingsError(null);
    try {
      await updateProjectMutation.mutateAsync({
        params: { id: project.id },
        body: { backwardsCompatible: checked },
      });
      await queryClient.invalidateQueries({ queryKey: ["getProjects"] });
      await queryClient.invalidateQueries({ queryKey: ["getProject", project.id] });
      toast("Development mode saved");
    } catch (error) {
      setProjectSettingsError(apiErrorMessage(error, "Failed to update project development mode"));
    }
  };

  return (
    <div className="space-y-4">
      <div className="flex min-w-0 items-center justify-between gap-4">
        <div className="min-w-0 space-y-1">
          <Label htmlFor="backwards-compatible" className="text-sm">
            Backwards compatible
          </Label>
          <p id="backwards-compatible-help" className="text-sm text-muted-foreground">
            {project.backwardsCompatible
              ? "Agents are instructed to preserve existing behavior with additive, non-breaking changes."
              : "Greenfield mode: agents can refactor and change schemas without preserving old behavior."}
          </p>
        </div>
        <Switch
          id="backwards-compatible"
          className={TOUCH_SWITCH}
          aria-describedby="backwards-compatible-help"
          checked={project.backwardsCompatible}
          onCheckedChange={handleToggleBackwardsCompatible}
          disabled={updateProjectMutation.isPending || canonicalMutationsDisabled}
          title={disabledReason}
        />
      </div>
      <p className="mt-3 text-xs text-muted-foreground">Changes save automatically.</p>
      {projectSettingsError && (
        <p role="alert" className="text-xs text-destructive">
          {projectSettingsError}
        </p>
      )}
    </div>
  );
}

/** How long the launch model waits after a change before it is saved: the picker selects as the arrow keys move. */
const LAUNCH_MODEL_SAVE_DELAY_MS = 700;

/**
 * The project's launch defaults: a model with its effort and a
 * worker, each optional; none: the user's last choice in the launch dialog.
 */
export function LaunchDefaultsSettings({
  project,
}: {
  project: { id: string; launchModel?: ModelSelection | null; launchWorkerLabel?: string | null };
}) {
  const { canonicalMutationsDisabled, disabledReason } = useWorkspaceRemediation();
  const updateProjectMutation = api.updateProject.useMutation();
  const [error, setError] = useState<string | null>(null);
  // The models the project offers: those of the account's enabled connections and the project's default.
  const providersQuery = api.getModelProviders.useQuery({
    queryKey: ["getModelProviders", project.id, null],
    queryData: { query: { projectId: project.id } },
  });
  const providers = providersQuery.data?.status === 200 ? providersQuery.data.payload : null;
  const workersQuery = api.getUserWorkers.useQuery({ queryKey: ["getUserWorkers"], queryData: {} });
  // A remote holds no workspace, so no session can run on it.
  const workers = (workersQuery.data?.payload.workers ?? []).filter((worker) => !worker.remote).map((worker) => worker.label);
  const refresh = async () => {
    await queryClient.invalidateQueries({ queryKey: ["getProjects"] });
    await queryClient.invalidateQueries({ queryKey: ["getProject", project.id] });
  };
  const save = async (body: { launchModel?: ModelSelection | null; launchWorkerLabel?: string | null }) => {
    setError(null);
    try {
      await updateProjectMutation.mutateAsync({ params: { id: project.id }, body });
      await refresh();
      toast("Launch defaults saved");
    } catch (cause) {
      setError(apiErrorMessage(cause, "Could not save the launch defaults"));
    }
  };

  // The launch model shows a choice at once and saves it once the picker
  // rests; leaving the page saves a choice still waiting.
  const [modelDraft, setModelDraft] = useState<ModelSelection | null | undefined>(undefined);
  const waiting = useRef<{ selection: ModelSelection | null; timer: number } | null>(null);
  // The latest choice: an earlier save that ends after it leaves it shown.
  const latestChoice = useRef(0);
  const launchModel = modelDraft !== undefined ? modelDraft : (project.launchModel ?? null);
  const chooseModel = (selection: ModelSelection | null, delay = 0) => {
    const choice = ++latestChoice.current;
    setModelDraft(selection);
    if (waiting.current) window.clearTimeout(waiting.current.timer);
    const timer = window.setTimeout(() => {
      waiting.current = null;
      void save({ launchModel: selection }).finally(() => {
        if (latestChoice.current === choice) setModelDraft(undefined);
      });
    }, delay);
    waiting.current = { selection, timer };
  };
  useEffect(
    () => () => {
      const pending = waiting.current;
      if (!pending) return;
      window.clearTimeout(pending.timer);
      void client.updateProject({ params: { id: project.id }, body: { launchModel: pending.selection } }).then(
        () => queryClient.invalidateQueries({ queryKey: ["getProject", project.id] }),
        () => undefined,
      );
    },
    [project.id],
  );

  const offered = providers && launchModel ? offeredSelection(providers, launchModel) : null;
  // "A model" starts with what a new chat in the project starts with.
  const startSelection = providers ? resolveModelSelection(providers, providers.initial ?? {}) : null;
  const mode: "last" | "model" = launchModel ? "model" : "last";
  const disabled = updateProjectMutation.isPending || canonicalMutationsDisabled;
  const modelDisabled = canonicalMutationsDisabled;
  const chooseMode = (next: "last" | "model") => {
    if (next === mode || modelDisabled) return;
    if (next === "last") chooseModel(null);
    else if (startSelection) chooseModel(startSelection);
  };
  const onModeKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    const next = event.key === "ArrowLeft" || event.key === "ArrowUp" || event.key === "Home" ? "last"
      : event.key === "ArrowRight" || event.key === "ArrowDown" || event.key === "End" ? "model"
        : null;
    if (!next) return;
    event.preventDefault();
    chooseMode(next);
    event.currentTarget.querySelector<HTMLElement>(`[data-mode="${next}"]`)?.focus();
  };
  return (
    <div className="min-w-0 space-y-4">
      <div className="grid min-w-0 gap-1.5">
        <span id="launch-default-model-label" className="text-sm font-medium">
          Model
        </span>
        <div className="flex min-w-0 flex-wrap items-center gap-2">
          <div
            role="radiogroup"
            aria-labelledby="launch-default-model-label"
            onKeyDown={onModeKeyDown}
            className="inline-flex shrink-0 rounded-md border bg-background p-0.5"
            title={disabledReason}
          >
            {(["last", "model"] as const).map((option) => (
              <button
                key={option}
                type="button"
                role="radio"
                data-mode={option}
                aria-checked={mode === option}
                tabIndex={mode === option ? 0 : -1}
                disabled={modelDisabled || (option === "model" && mode !== "model" && !startSelection)}
                onClick={() => chooseMode(option)}
                className={cn(
                  "min-h-10 rounded px-3 text-sm transition-colors disabled:cursor-not-allowed disabled:opacity-50 md:min-h-8 md:px-2.5 md:text-xs",
                  mode === option ? "bg-primary text-primary-foreground" : "text-muted-foreground hover:text-foreground",
                )}
              >
                {option === "last" ? "Your last choice" : "A model"}
              </button>
            ))}
          </div>
          {mode === "model" && providers && offered ? (
            <ModelSelector
              providers={providers}
              selection={offered}
              onSelect={(selection) => chooseModel(selection, LAUNCH_MODEL_SAVE_DELAY_MS)}
              disabled={modelDisabled}
              side="bottom"
              label="Launch model"
              popoverLabel="Model and effort launched sessions start with"
              footerNote="preselected in the launch dialog"
              className="min-h-10 border bg-background px-2.5 text-sm text-foreground md:min-h-8"
            />
          ) : null}
          {updateProjectMutation.isPending ? <Loader2 role="img" aria-label="Saving" className="size-4 animate-spin text-muted-foreground" /> : null}
        </div>
        {mode === "model" && providers && launchModel && !offered ? (
          <div role="note" className="min-w-0 space-y-1.5 text-xs">
            <p className="flex min-w-0 gap-2">
              <AlertTriangle aria-hidden className="mt-0.5 size-3.5 shrink-0 text-amber-600 dark:text-amber-400" />
              <span className="min-w-0">
                <code>{launchModel.model}</code>
                {launchModel.effort ? ` · ${MODEL_EFFORT_LABELS[launchModel.effort]}` : ""} is not offered here any more, so the launch dialog starts with your
                last choice.
              </span>
            </p>
            {startSelection ? (
              <Button type="button" variant="outline" size="sm" className="min-h-10 md:min-h-7" disabled={modelDisabled} onClick={() => chooseModel(startSelection)}>
                Choose another model
              </Button>
            ) : null}
          </div>
        ) : null}
        {providersQuery.isPending ? (
          <p className="text-xs text-muted-foreground">Loading the project's models…</p>
        ) : !providers ? (
          <p className="text-xs text-destructive">Could not load the project's models.</p>
        ) : !providers.providers.length ? (
          <p className="text-xs text-muted-foreground">Set up a model connection in Settings → Models to choose a model here.</p>
        ) : null}
      </div>
      <div className="grid gap-1.5">
        <Label htmlFor="launch-default-worker" className="text-sm">
          Worker
        </Label>
        <select
          id="launch-default-worker"
          className="h-11 w-full min-w-0 max-w-full rounded-md border bg-background px-2 text-base md:h-9 md:text-sm"
          value={project.launchWorkerLabel ?? ""}
          disabled={disabled}
          title={disabledReason}
          onChange={(event) => void save({ launchWorkerLabel: event.target.value || null })}
        >
          <option value="">Your last choice</option>
          {project.launchWorkerLabel && !workers.includes(project.launchWorkerLabel) ? (
            <option value={project.launchWorkerLabel}>{project.launchWorkerLabel} (not enrolled)</option>
          ) : null}
          {workers.map((label) => (
            <option key={label} value={label}>
              {label}
            </option>
          ))}
        </select>
      </div>
      <p className="text-xs text-muted-foreground">
        Changes save automatically. A link's own choices come first; you can still change both before starting.
      </p>
      {error ? (
        <p role="alert" className="text-xs text-destructive">
          {error}
        </p>
      ) : null}
    </div>
  );
}
