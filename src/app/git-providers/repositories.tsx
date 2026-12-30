/**
 * A git provider's list of repositories (such as GitHub's),
 * for every provider whose descriptor has one: the new-project page's source
 * (an existing repository, or a new one made there), project settings' picker
 * (adding the remote, or retrying a refused import) and the setup checklist's
 * Project step. Named by the descriptor; the provider's own connection piece
 * (`Connect`, registry.tsx) shows where the list can't be read. The list of a
 * provider the account connects to first (GitHub's repository grant) is read
 * only once the account has connected (`connectedGitProviders`); before that
 * each picker asks for the connection instead (`ConnectFirst`), since the
 * server would only refuse it (409 "Reconnect GitHub…").
 */
import { useId, useMemo, useState, type ReactNode } from "react";
import { HTTPError, isErrorResponse } from "@richie-rpc/client";
import { Check, FolderPlus, GitBranch, Loader2, Plus, RefreshCw } from "lucide-react";
import { api } from "@/api/client";
import { apiErrorMessage } from "@/api/api-error";
import { lostAnswerReason, repeatWhileOutcomeUnknown } from "@/api/request-outcome";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { cn } from "@/lib/utils";
import { TOUCH_BUTTON } from "@/app/settings/settings-ui";
import { useProjectCreation } from "@/app/project-creation";
import { suggestProjectSlug } from "@/app/project-creation-workflow";
import type { SlugProblem } from "@/app/new-project/use-new-project-form";
import { Callout, STEP_BUTTON } from "@/app/onboarding/onboarding-ui";
import type { GitProviderDescriptor } from "../../../shared/git-providers";
import { providerRepositoriesQueryKey } from "./git-providers";
import { gitProviderPieces } from "./registry";
import { PRODUCT_NAME } from "@/app/product-name";

export type ProviderRepository = { id: string; owner: string; name: string; fullName: string; defaultBranch: string | null };

/** Whether the server refused a read (a 4xx, such as GitHub's 409 "Reconnect GitHub…"): asking again gets the same
 * answer. */
const refusedByServer = (error: unknown) => (isErrorResponse(error) || error instanceof HTTPError) && error.status >= 400 && error.status < 500;

/** The account's repositories of `provider`, as every picker reads them. A failed read is asked again once, unless
 * the server refused it. */
export function useProviderRepositories(provider: string, options: { enabled?: boolean; staleTime?: number; retry?: boolean } = {}) {
  return api.listProviderRepositories.useQuery({
    queryKey: providerRepositoriesQueryKey(provider),
    queryData: { params: { provider } },
    enabled: options.enabled ?? true,
    retry: options.retry ?? ((failures, error) => failures < 1 && !refusedByServer(error)),
    ...(options.staleTime !== undefined ? { staleTime: options.staleTime } : {}),
  });
}

/** Whether the account can read `provider`'s list: it is connected to it (`connected`), or the provider needs no
 * connection. */
const listUsable = (provider: GitProviderDescriptor, connected: boolean) => connected || !provider.connects;

/** Where the account hasn't connected to the provider yet: what connecting allows (`children`) and the provider's
 * `Connect`, which leaves for the provider and comes back to `returnTo` (without it, this page). */
function ConnectFirst({ provider, returnTo, children }: { provider: GitProviderDescriptor; returnTo?: string; children: ReactNode }) {
  const Connect = gitProviderPieces(provider.id).Connect;
  return (
    <Callout tone="info" title={`Connect ${provider.name} first`} actions={Connect ? <Connect returnTo={returnTo} quiet /> : undefined}>
      <p>{children}</p>
    </Callout>
  );
}

const matches = (repository: ProviderRepository, query: string) => `${repository.fullName} ${repository.owner} ${repository.name}`.toLowerCase().includes(query);

/** Project settings: a repository of the provider's list as the project's remote, or the same repository
 * again to retry a refused import. Self-contained: it owns its selection and derives the rest. Before the account
 * has connected to the provider (`connected`), it asks for the connection instead. */
export function RepositoryPicker({
  provider,
  connected,
  projectId,
  onConnected,
  onError,
}: {
  provider: GitProviderDescriptor;
  /** Whether the account connected to the provider (GitHub's repository grant). */
  connected: boolean;
  projectId: string;
  onConnected: () => void;
  onError: (message: string) => void;
}) {
  const fieldId = useId();
  const [selectedRepoId, setSelectedRepoId] = useState<string>("");
  const [searchQuery, setSearchQuery] = useState("");
  const usable = listUsable(provider, connected);
  const reposQuery = useProviderRepositories(provider.id, { enabled: usable });
  const candidates = useMemo(() => (reposQuery.data?.status === 200 ? reposQuery.data.payload.candidates : []), [reposQuery.data]);
  const filtered = useMemo(() => {
    const query = searchQuery.trim().toLowerCase();
    return query ? candidates.filter((candidate) => matches(candidate, query)) : candidates;
  }, [candidates, searchQuery]);
  const effectiveRepoId = filtered.some((candidate) => candidate.id === selectedRepoId) ? selectedRepoId : (filtered[0]?.id ?? "");
  const Connect = gitProviderPieces(provider.id).Connect;

  const completeMutation = api.connectProjectRepository.useMutation();
  // The connection's request runs, also between the repeats of a lost answer (`retrying`: why it was lost).
  const [connecting, setConnecting] = useState<{ retrying: string | null } | null>(null);

  const handleConfirm = async () => {
    if (!effectiveRepoId || connecting) return;
    setConnecting({ retrying: null });
    try {
      // The repository is imported in the request: the answer is the active connection, or the refusal with its
      // reason (shown at once, also a 503 that changed nothing). A lost answer asks again; the server continues
      // the same import.
      const result = await repeatWhileOutcomeUnknown(
        () => completeMutation.mutateAsync({ params: { projectId }, body: { remote: { type: "repository", provider: provider.id, repositoryId: effectiveRepoId } } }),
        { onRepeat: (error) => setConnecting({ retrying: lostAnswerReason(error) }) },
      );
      if (result.payload.status === "connecting" || result.payload.status === "active") onConnected();
    } catch (error) {
      onError(apiErrorMessage(error, "Failed to connect repository"));
    } finally {
      setConnecting(null);
    }
  };

  if (!usable)
    return (
      <ConnectFirst provider={provider}>
        Allow {PRODUCT_NAME} to list and import the repositories of your {provider.name} account. You come back to this page after connecting.
      </ConnectFirst>
    );
  return (
    <div className="space-y-2 rounded-md border p-3">
      <div className="flex items-center justify-between gap-2">
        <Label htmlFor={`${fieldId}-repository`} className="text-xs text-muted-foreground">
          {provider.remoteNoun}
        </Label>
        <Button
          type="button"
          variant="outline"
          size="sm"
          onClick={() => void reposQuery.refetch()}
          disabled={reposQuery.isFetching}
          className={cn(TOUCH_BUTTON, "shrink-0 px-2 text-xs")}
        >
          {reposQuery.isFetching ? <Loader2 className="mr-1 h-3 w-3 animate-spin" /> : <RefreshCw className="mr-1 h-3 w-3" />}
          Refresh
        </Button>
      </div>

      {reposQuery.error ? (
        <div role="alert" className="space-y-2">
          <p className="text-xs text-destructive">{apiErrorMessage(reposQuery.error, `Could not load ${provider.name} repositories.`)}</p>
          {Connect ? <Connect /> : null}
        </div>
      ) : null}
      {reposQuery.isLoading ? (
        <div className="flex items-center gap-2 text-xs text-muted-foreground">
          <Loader2 className="h-3 w-3 animate-spin" />
          Loading repositories...
        </div>
      ) : reposQuery.error && candidates.length === 0 ? null : (
        <div className="space-y-2">
          <Input
            type="text"
            value={searchQuery}
            onChange={(event) => setSearchQuery(event.target.value)}
            placeholder="Search repositories..."
            aria-label="Search repositories"
            className="h-11 text-base md:h-9 md:text-sm"
          />
          {filtered.length === 0 ? (
            <p className="text-xs text-muted-foreground">
              {candidates.length === 0 ? `No repositories are available from your ${provider.name} account.` : "No repositories match your search."}
            </p>
          ) : (
            <select
              id={`${fieldId}-repository`}
              className="h-11 w-full min-w-0 max-w-full rounded-md border bg-background px-2 text-base md:h-9 md:text-sm"
              value={effectiveRepoId}
              onChange={(event) => setSelectedRepoId(event.target.value)}
            >
              {filtered.map((candidate) => (
                <option key={candidate.id} value={candidate.id}>
                  {candidate.fullName}
                </option>
              ))}
            </select>
          )}
        </div>
      )}

      <Button
        type="button"
        onClick={handleConfirm}
        disabled={!!connecting || reposQuery.isLoading || reposQuery.isFetching || filtered.length === 0}
        className={cn(TOUCH_BUTTON, "w-full")}
      >
        {connecting ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Check className="mr-2 h-4 w-4" />}
        {connecting ? "Connecting the repository…" : "Confirm repository"}
      </Button>
      {connecting?.retrying ? (
        <p role="status" className="text-xs text-muted-foreground">No answer yet ({connecting.retrying}). Asking again with the same request, which continues the same import.</p>
      ) : null}
    </div>
  );
}

/**
 * The new-project page's source of a provider with repositories: an existing repository of the account's list, or
 * a new one made there first, each imported as a project in the background (project-creation.tsx). Both need the
 * account's connection to the provider (`connected`): before it, the source asks for the connection instead.
 */
export function RepositoryNewProjectSource({
  provider,
  connected,
  takenSlugs,
  slugProblem,
  busy,
  shouldOpenCreatedProject,
}: {
  provider: GitProviderDescriptor;
  /** Whether the account connected to the provider (GitHub's repository grant). */
  connected: boolean;
  takenSlugs: readonly string[];
  slugProblem: SlugProblem;
  busy: boolean;
  shouldOpenCreatedProject: () => boolean;
}) {
  const fieldId = useId();
  const { start } = useProjectCreation();
  const [mode, setMode] = useState<"existing" | "new">("existing");
  const [selectedRepositoryId, setSelectedRepositoryId] = useState("");
  const [searchQuery, setSearchQuery] = useState("");
  const [newRepoName, setNewRepoName] = useState("");
  const [newRepoDescription, setNewRepoDescription] = useState("");
  const [newRepoVisibility, setNewRepoVisibility] = useState<"private" | "public">("private");
  // The project's name within the account. Suggested from the repository (its name, or owner-name when the
  // name is taken); editable.
  const [slugInput, setSlugInput] = useState<{ repositoryId: string; value: string } | null>(null);
  const Connect = gitProviderPieces(provider.id).Connect;
  const usable = listUsable(provider, connected);

  const repositoriesQuery = useProviderRepositories(provider.id, { enabled: usable && mode === "existing" });
  const repositories = useMemo(() => (repositoriesQuery.data?.status === 200 ? repositoriesQuery.data.payload.candidates : []), [repositoriesQuery.data]);
  const filteredRepositories = useMemo(() => {
    const query = searchQuery.trim().toLowerCase();
    return query ? repositories.filter((repository) => matches(repository, query)) : repositories;
  }, [repositories, searchQuery]);
  const effectiveRepositoryId = filteredRepositories.some((repository) => repository.id === selectedRepositoryId)
    ? selectedRepositoryId
    : (filteredRepositories[0]?.id ?? "");
  const selectedRepository = repositories.find((item) => item.id === effectiveRepositoryId);
  const suggestedSlug = selectedRepository ? suggestProjectSlug(selectedRepository, takenSlugs) : "";
  const existingSlug = slugInput && slugInput.repositoryId === effectiveRepositoryId ? slugInput.value : suggestedSlug;
  const newRepoSlug = newRepoName.trim();

  const handleStartExistingRepository = () => {
    if (!effectiveRepositoryId || busy || slugProblem(existingSlug)) return;
    start(
      { source: "repository", provider: provider.id, repositoryId: effectiveRepositoryId, name: selectedRepository?.fullName ?? "Project", slug: existingSlug.trim() },
      shouldOpenCreatedProject,
    );
  };
  const handleCreateRepository = () => {
    const name = newRepoName.trim();
    if (!name || busy || slugProblem(newRepoSlug)) return;
    start(
      { source: "new-repository", provider: provider.id, name, slug: newRepoSlug, description: newRepoDescription.trim() || undefined, visibility: newRepoVisibility },
      shouldOpenCreatedProject,
    );
  };

  const modeButton = (value: "existing" | "new", label: string) => (
    <button
      type="button"
      onClick={() => setMode(value)}
      aria-pressed={mode === value}
      className={cn(
        "cursor-pointer rounded px-3 py-1.5 text-sm transition-colors disabled:cursor-default",
        mode === value ? "bg-primary text-primary-foreground" : "text-muted-foreground hover:text-foreground",
      )}
    >
      {label}
    </button>
  );

  if (!usable)
    return (
      <fieldset disabled={busy} aria-busy={busy} className="min-w-0">
        <ConnectFirst provider={provider}>
          Allow {PRODUCT_NAME} to list and import the repositories of your {provider.name} account, and to create new ones there. You come back to
          this page after connecting.
        </ConnectFirst>
      </fieldset>
    );
  return (
    <fieldset disabled={busy} aria-busy={busy} className="min-w-0">
      <div className="mb-5 inline-flex rounded-md border bg-background p-1">
        {modeButton("existing", "Existing repo")}
        {modeButton("new", "New repo")}
      </div>

      {mode === "existing" && repositoriesQuery.error ? (
        <div role="alert" className="mb-4 space-y-2 rounded-md border p-4">
          <p className="text-sm text-destructive">{apiErrorMessage(repositoriesQuery.error, `Could not load ${provider.name} repositories.`)}</p>
          {Connect ? <Connect /> : null}
        </div>
      ) : null}

      {mode === "existing" ? (
        <div className="space-y-4">
          {repositoriesQuery.isLoading ? (
            <div className="flex items-center gap-2 text-sm text-muted-foreground">
              <Loader2 className="h-4 w-4 animate-spin" />
              Loading {provider.name} repositories...
            </div>
          ) : repositories.length === 0 ? (
            <div className="space-y-3 rounded-md border border-dashed p-4 text-sm text-muted-foreground">
              {!repositoriesQuery.error && <p>No repositories are available from your {provider.name} account.</p>}
              <div className="flex flex-wrap gap-2">
                <Button type="button" variant="outline" onClick={() => void repositoriesQuery.refetch()} disabled={repositoriesQuery.isFetching}>
                  <RefreshCw className="mr-2 h-4 w-4" />
                  Refresh
                </Button>
              </div>
            </div>
          ) : (
            <>
              <div className="grid gap-2">
                <label className="text-xs font-medium text-muted-foreground" htmlFor={`${fieldId}-search`}>
                  Repository
                </label>
                <input
                  id={`${fieldId}-search`}
                  type="text"
                  value={searchQuery}
                  onChange={(event) => setSearchQuery(event.target.value)}
                  placeholder="Search repositories..."
                  className="w-full rounded-md border bg-background px-3 py-2 text-sm"
                />
                {filteredRepositories.length === 0 ? (
                  <p className="text-sm text-muted-foreground">No repositories match your search.</p>
                ) : (
                  <select
                    aria-label={provider.remoteNoun}
                    className="w-full min-w-0 rounded-md border bg-background px-3 py-2 text-sm"
                    value={effectiveRepositoryId}
                    onChange={(event) => setSelectedRepositoryId(event.target.value)}
                  >
                    {filteredRepositories.map((repository) => (
                      <option key={repository.id} value={repository.id}>
                        {repository.fullName}
                      </option>
                    ))}
                  </select>
                )}
              </div>

              {selectedRepository ? (
                <div className="grid gap-2">
                  <label className="text-xs font-medium text-muted-foreground" htmlFor={`${fieldId}-slug`}>
                    Project name
                  </label>
                  <input
                    id={`${fieldId}-slug`}
                    type="text"
                    value={existingSlug}
                    onChange={(event) => setSlugInput({ repositoryId: effectiveRepositoryId, value: event.target.value })}
                    placeholder={suggestedSlug}
                    className="w-full rounded-md border bg-background px-3 py-2 text-sm font-mono"
                  />
                  <p className={cn("text-xs", slugProblem(existingSlug) ? "text-destructive" : "text-muted-foreground")}>
                    {slugProblem(existingSlug) ??
                      `How you refer to this project in ${PRODUCT_NAME}: @${existingSlug.trim()}/${selectedRepository.defaultBranch ?? "<branch>"}. It must be unique among your projects.`}
                  </p>
                </div>
              ) : null}

              <div className="flex flex-wrap gap-2">
                <Button
                  type="button"
                  onClick={() => void handleStartExistingRepository()}
                  disabled={!effectiveRepositoryId || repositoriesQuery.isLoading || busy || Boolean(slugProblem(existingSlug))}
                >
                  <GitBranch className="mr-2 h-4 w-4" />
                  {busy ? "Creating project…" : "Start project"}
                </Button>
                <Button type="button" variant="outline" onClick={() => void repositoriesQuery.refetch()} disabled={repositoriesQuery.isFetching}>
                  <RefreshCw className="mr-2 h-4 w-4" />
                  {repositoriesQuery.isFetching ? "Refreshing…" : "Refresh"}
                </Button>
              </div>
            </>
          )}
        </div>
      ) : (
        <div className="space-y-4">
          <div className="grid gap-2">
            <label className="text-xs font-medium text-muted-foreground" htmlFor={`${fieldId}-new-name`}>
              Repository name
            </label>
            <input
              id={`${fieldId}-new-name`}
              type="text"
              value={newRepoName}
              onChange={(event) => setNewRepoName(event.target.value)}
              placeholder="my-new-app"
              className="w-full rounded-md border bg-background px-3 py-2 text-sm"
            />
          </div>
          <div className="grid gap-2">
            <label className="text-xs font-medium text-muted-foreground" htmlFor={`${fieldId}-new-description`}>
              Description
            </label>
            <input
              id={`${fieldId}-new-description`}
              type="text"
              value={newRepoDescription}
              onChange={(event) => setNewRepoDescription(event.target.value)}
              placeholder="Optional"
              className="w-full rounded-md border bg-background px-3 py-2 text-sm"
            />
          </div>
          <div className="grid gap-2">
            <label className="text-xs font-medium text-muted-foreground" htmlFor={`${fieldId}-new-visibility`}>
              Visibility
            </label>
            <select
              id={`${fieldId}-new-visibility`}
              value={newRepoVisibility}
              onChange={(event) => setNewRepoVisibility(event.target.value as "private" | "public")}
              className="w-full rounded-md border bg-background px-3 py-2 text-sm"
            >
              <option value="private">Private</option>
              <option value="public">Public</option>
            </select>
          </div>
          {newRepoSlug ? (
            <p className={cn("text-xs", slugProblem(newRepoSlug) ? "text-destructive" : "text-muted-foreground")}>
              {slugProblem(newRepoSlug) ?? `The project is named ${newRepoSlug} in ${PRODUCT_NAME} (@${newRepoSlug}/<branch>).`}
            </p>
          ) : null}
          <Button
            type="button"
            onClick={() => void handleCreateRepository()}
            disabled={!newRepoName.trim() || busy || Boolean(slugProblem(newRepoSlug))}
          >
            <Plus className="mr-2 h-4 w-4" />
            {busy ? "Creating project…" : `Create ${provider.name} repository`}
          </Button>
        </div>
      )}
    </fieldset>
  );
}

/** The setup checklist's source of a provider with repositories: a repository of the list, imported as a project. */
export function RepositoryOnboardingSource({
  provider,
  connected,
  returnTo,
  takenSlugs,
  slugProblem,
  added,
  busy,
  onCreate,
}: {
  provider: GitProviderDescriptor;
  /** Whether the account connected to the provider; without it, the provider's inline Connect flow returns to `returnTo`. */
  connected: boolean;
  returnTo: string;
  takenSlugs: readonly string[];
  slugProblem: SlugProblem;
  /** Whether the project of this name was added from here: its notice says how it stands. */
  added: (slug: string) => boolean;
  busy: boolean;
  onCreate: (repository: ProviderRepository, slug: string) => void;
}) {
  const fieldId = useId();
  const [search, setSearch] = useState("");
  const [selectedId, setSelectedId] = useState<string | null>(null);
  // The project's name, once it isn't the one suggested for the repository, or the project was made with it.
  const [slugInput, setSlugInput] = useState<{ repositoryId: string; value: string } | null>(null);
  const usable = listUsable(provider, connected);
  const repositories = useProviderRepositories(provider.id, { enabled: usable, staleTime: 60_000, retry: false });
  const candidates: ProviderRepository[] = repositories.data?.status === 200 ? repositories.data.payload.candidates : [];
  const filtered = search.trim() ? candidates.filter((repository) => matches(repository, search.trim().toLowerCase())) : candidates;
  const selected = filtered.find((repository) => repository.id === selectedId) ?? filtered[0] ?? null;
  const slug = !selected ? "" : slugInput?.repositoryId === selected.id ? slugInput.value : suggestProjectSlug(selected, takenSlugs);
  const problem = selected && !busy && !added(slug) ? slugProblem(slug) : null;
  const ready = !!selected && !problem && !busy && !added(slug);

  if (!usable)
    return (
      <ConnectFirst provider={provider} returnTo={returnTo}>
        Allow {PRODUCT_NAME} to list and import repositories from your {provider.name} account. You will return right here after connecting.
      </ConnectFirst>
    );
  if (repositories.isLoading)
    return (
      <p role="status" className="flex items-center gap-2 text-sm text-muted-foreground">
        <Loader2 aria-hidden className="size-4 animate-spin" />
        Loading your {provider.name} repositories…
      </p>
    );
  if (repositories.isError || !candidates.length)
    return (
      <div className="space-y-2 rounded-md border border-dashed p-3 text-sm text-muted-foreground">
        <p>{repositories.isError ? apiErrorMessage(repositories.error, `Could not load your ${provider.name} repositories.`) : `No repositories are available from your ${provider.name} account.`}</p>
        <Button type="button" variant="outline" size="sm" className={STEP_BUTTON} disabled={repositories.isFetching} onClick={() => void repositories.refetch()}>
          <RefreshCw aria-hidden />
          Refresh
        </Button>
      </div>
    );
  return (
    <form
      className="min-w-0 space-y-4"
      onSubmit={(event) => {
        event.preventDefault();
        if (!ready) return;
        setSlugInput({ repositoryId: selected.id, value: slug });
        onCreate(selected, slug.trim());
      }}
    >
      <div className="grid min-w-0 gap-3 sm:grid-cols-2">
        <div className="min-w-0 space-y-1.5">
          <Label htmlFor={`${fieldId}-repository`}>Repository</Label>
          {candidates.length > 8 ? (
            <Input
              aria-label="Search repositories"
              value={search}
              disabled={busy}
              placeholder="Search repositories…"
              autoComplete="off"
              className="mb-1.5"
              onChange={(event) => setSearch(event.target.value)}
            />
          ) : null}
          {filtered.length ? (
            <select
              id={`${fieldId}-repository`}
              className="h-11 w-full min-w-0 rounded-md border bg-background px-2 text-base md:h-9 md:text-sm"
              value={selected?.id ?? ""}
              disabled={busy}
              onChange={(event) => setSelectedId(event.target.value)}
            >
              {filtered.map((repository) => (
                <option key={repository.id} value={repository.id}>
                  {repository.fullName}
                </option>
              ))}
            </select>
          ) : (
            <p className="text-sm text-muted-foreground">No repositories match your search.</p>
          )}
        </div>
        <div className="min-w-0 space-y-1.5">
          <Label htmlFor={`${fieldId}-project`}>Project name</Label>
          <Input
            id={`${fieldId}-project`}
            value={slug}
            disabled={busy || !selected}
            autoComplete="off"
            spellCheck={false}
            className="font-mono"
            aria-invalid={problem ? true : undefined}
            aria-describedby={problem ? `${fieldId}-project-problem` : undefined}
            onChange={(event) => selected && setSlugInput({ repositoryId: selected.id, value: event.target.value })}
          />
          {problem ? (
            <p id={`${fieldId}-project-problem`} className="text-xs text-destructive">
              {problem}
            </p>
          ) : null}
        </div>
      </div>
      <Button type="submit" className={STEP_BUTTON} disabled={!ready}>
        {busy ? <Loader2 aria-hidden className="animate-spin" /> : <FolderPlus aria-hidden />}
        Create project
      </Button>
    </form>
  );
}
