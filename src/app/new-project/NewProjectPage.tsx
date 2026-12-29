/**
 * New project: where a project's code comes from, rendered
 * from the installation's git providers (`installation.gitProviders`): a
 * provider with a list of repositories offers it (GitHub's, once the account
 * has connected to GitHub; until then it asks for the connection), a provider
 * with a source of its own shows that (SSH's URL and key), and a project can
 * always start without a remote. The first source is chosen until the user
 * picks one. At the plan's limit on projects the page says so instead.
 *
 * On a team's page (`useAccount`) it adds a project of the team's own, whose admins reach its repository with a key or a
 * token of the team's: a provider's list of repositories is a person's, so it isn't offered there.
 */
import { useEffect, useMemo, useRef, useState } from "react";
import { useLocation } from "@richie-router/react";
import { FolderPlus, Loader2 } from "lucide-react";
import { api } from "@/api/client";
import { ofAccount, useAccount } from "@/app/account-scope";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { ProjectLimitNotice, useProjectLimitReached } from "@/app/billing/ProjectLimitNotice";
import { ProjectCreationStatus, useProjectCreation } from "@/app/project-creation";
import { isValidProjectSlug } from "@/app/project-creation-workflow";
import { useGitProviders } from "@/app/git-providers/git-providers";
import { gitProviderPieces, ProviderMark, showsPiece, surfaceOrder } from "@/app/git-providers/registry";
import { RepositoryNewProjectSource } from "@/app/git-providers/repositories";
import type { GitProviderDescriptor } from "../../../shared/git-providers";
import { PRODUCT_NAME } from "@/app/product-name";
import { useDocumentTitle } from "@/app/document-title";

type SlugProblem = (slug: string) => string | null;
/** A source: a provider's, or none (`none`: a project without a remote). */
type Source = { id: string; provider: GitProviderDescriptor | null; title: string; body: string };

function ProjectSourcePicker({ value, onChange, disabled, sources }: { value: string; onChange: (source: string) => void; disabled: boolean; sources: readonly Source[] }) {
  return (
    <div role="radiogroup" aria-label="Where the project's code comes from" className={cn("mb-5 grid gap-2", sources.length >= 3 ? "sm:grid-cols-3" : "sm:grid-cols-2")}>
      {sources.map((source) => {
        const selected = value === source.id;
        return (
          <button
            key={source.id}
            type="button"
            role="radio"
            aria-checked={selected}
            disabled={disabled}
            onClick={() => onChange(source.id)}
            className={cn(
              "flex min-w-0 cursor-pointer flex-col items-start gap-1 rounded-lg border p-3 text-left transition-colors disabled:cursor-default disabled:opacity-60",
              selected ? "border-primary bg-primary/5 ring-1 ring-primary/40" : "bg-background hover:border-foreground/30",
            )}
          >
            <span className="flex items-center gap-2 text-sm font-medium">
              {source.provider ? (
                <ProviderMark provider={source.provider} className={cn("h-4 w-4", selected ? "text-primary" : "text-muted-foreground")} />
              ) : (
                <FolderPlus aria-hidden className={cn("h-4 w-4", selected ? "text-primary" : "text-muted-foreground")} />
              )}
              {source.title}
            </span>
            <span className="text-xs leading-relaxed text-muted-foreground">{source.body}</span>
          </button>
        );
      })}
    </div>
  );
}

/** A project without a remote: an initial commit in r5d, created in the background like an import. */
function NoRemoteProjectStarter({
  slugProblem,
  added,
  busy,
  onCreate,
}: {
  slugProblem: SlugProblem;
  /** Whether a project was added from here under this name; its notice says how it stands. */
  added: (slug: string) => boolean;
  busy: boolean;
  onCreate: (slug: string) => void;
}) {
  const { team } = useAccount();
  const [slug, setSlug] = useState("");
  const addedHere = added(slug);
  const problem = slug.trim() && !addedHere ? slugProblem(slug) : null;
  return (
    <form
      className="space-y-4"
      onSubmit={(event) => {
        event.preventDefault();
        if (slug.trim() && !problem && !addedHere && !busy) onCreate(slug.trim());
      }}
    >
      <fieldset disabled={busy} className="grid min-w-0 gap-2">
        <label className="text-xs font-medium text-muted-foreground" htmlFor="no-remote-project-slug">
          Project name
        </label>
        <input
          id="no-remote-project-slug"
          type="text"
          value={slug}
          onChange={(event) => setSlug(event.target.value)}
          placeholder="my-project"
          className="w-full rounded-md border bg-background px-3 py-2 text-sm font-mono"
        />
        {slug.trim() ? (
          <p className={cn("text-xs", problem ? "text-destructive" : "text-muted-foreground")}>
            {problem ?? `How you refer to this project in ${PRODUCT_NAME}: @${slug.trim()}/main. It must be unique among ${team ? `${team.name}'s` : "your"} projects.`}
          </p>
        ) : null}
      </fieldset>
      <p className="text-xs text-muted-foreground">
        {PRODUCT_NAME} creates the project with an initial commit on <code>main</code>. Agents work on it and on new branches as usual. Pull, Push and reviews
        need a remote, which you can add later in the project's settings.
      </p>
      <Button type="submit" disabled={!slug.trim() || busy || addedHere || Boolean(problem)}>
        <FolderPlus className="mr-2 h-4 w-4" />
        {busy ? "Creating project…" : "Create project"}
      </Button>
    </form>
  );
}

export function NewProjectPage() {
  const { team } = useAccount();
  useDocumentTitle(team ? `New project for ${team.name}` : "New project");
  const { providers, connected } = useGitProviders();
  const sources = useMemo<Source[] | undefined>(
    () =>
      providers && [
        ...surfaceOrder(providers)
          .filter((provider) => showsPiece(provider, "source") && (provider.repositories || gitProviderPieces(provider.id).NewProjectSource))
          .map((provider) => {
            const { teamBody, ...source } = gitProviderPieces(provider.id).source;
            return { id: provider.id, provider, ...source, ...(team && teamBody ? { body: teamBody } : {}) };
          }),
        { id: "none", provider: null, title: "No remote", body: `Starts from an initial commit in ${PRODUCT_NAME}. You can add a remote later in the project's settings.` },
      ],
    [providers, team],
  );
  const [chosenSource, setSource] = useState<string | null>(null);
  const source = sources?.find((entry) => entry.id === chosenSource) ?? sources?.[0];
  const { jobs, start } = useProjectCreation();
  const location = useLocation();
  const creationPage = useRef({ active: true, opened: location.pathname, pathname: location.pathname });
  creationPage.current.pathname = location.pathname;
  useEffect(() => {
    const page = creationPage.current;
    page.active = true;
    return () => {
      page.active = false;
    };
  }, []);
  const shouldOpenCreatedProject = () => creationPage.current.active && creationPage.current.pathname === creationPage.current.opened;
  const pendingJob = jobs.find((job) => job.status === "creating");

  const projectsQuery = api.getProjects.useQuery({ queryKey: ["getProjects"], queryData: {} });
  // The project being created under a name isn't another one that takes it: the list may show it before it opens.
  const creatingSlug = pendingJob?.input.slug.toLowerCase() ?? null;
  const takenSlugs = useMemo(
    () => (projectsQuery.data?.payload ?? []).filter((project) => ofAccount(project, team)).map((project) => project.slug).filter((slug) => slug.toLowerCase() !== creatingSlug),
    [projectsQuery.data, creatingSlug, team],
  );
  const slugTaken = (slug: string) => takenSlugs.some((taken) => taken.toLowerCase() === slug.trim().toLowerCase());
  const slugProblem: SlugProblem = (slug) =>
    !slug.trim()
      ? "Choose a project name."
      : !isValidProjectSlug(slug.trim())
        ? "Letters, digits, dots, hyphens and underscores only, starting with a letter or digit."
        : slugTaken(slug)
          ? `${team ? `${team.name} already has` : "You already have"} a project with this name.`
          : null;

  const busy = Boolean(pendingJob);
  // At the plan's limit the page says so in place of its form. Not while a project is being made: the list may hold
  // that one already.
  const limitReached = useProjectLimitReached();
  const full = busy || team ? null : limitReached;

  // A project without a remote that was added from here took the name itself: the notice below says whether its first
  // commit was refused or it is ready, so the form doesn't call the name taken, and doesn't create it again.
  const addedWithoutRemote = (slug: string) =>
    jobs.some((job) => job.input.source === "none" && !!job.input.projectId && job.input.slug.toLowerCase() === slug.trim().toLowerCase());

  const handleCreateWithoutRemote = (slug: string) => {
    if (busy || slugProblem(slug)) return;
    start({ source: "none", name: slug, slug, team }, shouldOpenCreatedProject);
  };

  return (
    <section className="mx-auto w-full max-w-3xl px-4 py-8 text-left sm:px-8 sm:py-12">
      <header className="mb-6">
        <h1 className="text-2xl font-semibold tracking-tight sm:text-3xl">{team ? `New project for ${team.name}` : "Open a project and start an agent"}</h1>
        {full ? null : <p className="mt-2 text-sm text-muted-foreground">Choose where the project's code comes from.</p>}
      </header>
      {full ? (
        <ProjectLimitNotice {...full} />
      ) : !sources || !source ? (
        <div className="flex items-center gap-2 text-sm text-muted-foreground">
          <Loader2 className="h-4 w-4 animate-spin" />
          Loading…
        </div>
      ) : (
        <>
          <ProjectSourcePicker value={source.id} onChange={setSource} disabled={busy} sources={sources} />
          {sources.map((entry) => {
            const provider = entry.provider;
            const Own = provider ? gitProviderPieces(provider.id).NewProjectSource : undefined;
            return (
              <div key={entry.id} hidden={entry.id !== source.id}>
                {!provider ? (
                  <NoRemoteProjectStarter slugProblem={slugProblem} added={addedWithoutRemote} busy={busy} onCreate={handleCreateWithoutRemote} />
                ) : Own ? (
                  <Own takenSlugs={takenSlugs} slugProblem={slugProblem} disabled={busy} />
                ) : (
                  <RepositoryNewProjectSource
                    provider={provider}
                    connected={connected(provider.id)}
                    takenSlugs={takenSlugs}
                    slugProblem={slugProblem}
                    busy={busy}
                    shouldOpenCreatedProject={shouldOpenCreatedProject}
                  />
                )}
              </div>
            );
          })}
        </>
      )}
      <ProjectCreationStatus inline />
    </section>
  );
}
