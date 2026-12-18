/**
 * Adding a repository the user has no project for as a project of theirs, from what `resolveLaunchRemote` found of it
 * (its candidate): a repository of a provider's list (GitHub's), imported under a suggested name, or the repository's
 * remote over HTTPS or SSH (those the installation offers, the one the server put first chosen), with that remote's
 * setup until the repository is imported. The launch dialog offers it for a link's remote, and
 * a team project's `+` for a repository the user reads teammates' sessions on.
 */
import { useCallback, useEffect, useState } from "react";
import { FolderPlus, Loader2 } from "lucide-react";
import { api } from "@/api/client";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { cn } from "@/lib/utils";
import { useWorkspaceRemediation } from "@/app/workspace-remediation";
import { ImportProgressLine, useProjectCreation } from "@/app/project-creation";
import { isValidProjectSlug, suggestProjectSlug, suggestProjectSlugFromPath } from "@/app/project-creation-workflow";
import { repositoryViewQueryKey, SshRemoteFields, useSshRemoteDraft } from "@/app/components/SshRemoteSetup";
import { HttpsRemoteFields, useHttpsRemoteDraft } from "@/app/components/HttpsRemoteSetup";
import { continuing } from "@/app/components/ssh-remote-helpers";
import { useImportProgressText } from "@/app/components/use-import-progress";
import { useAddRemoteProject, type AddedProject } from "./add-remote-project";
import { gitProviderDescriptor, useGitProviders } from "./git-providers";
import { gitProviderPieces } from "./registry";
import { ReplaceRemote } from "./ReplaceRemote";
import type { GitProviderId } from "../../../shared/git-providers";
import { PRODUCT_NAME } from "@/app/product-name";

type RemoteTransport = "https" | "ssh";

/** What `resolveLaunchRemote` offers to add for a remote none of the user's projects has. */
export type RemoteCandidate =
  | { type: "repository"; provider: GitProviderId; repositoryId: string; owner: string; name: string; fullName: string; defaultBranch: string | null }
  | { type: "remote"; remotes: Array<{ provider: RemoteTransport; url: string }> };

export const projectSlugProblem = (slug: string, taken: readonly string[]) =>
  !slug.trim() ? "Choose a project name."
    : !isValidProjectSlug(slug.trim()) ? "Letters, digits, dots, hyphens and underscores only, starting with a letter or digit."
      : taken.some((name) => name.toLowerCase() === slug.trim().toLowerCase()) ? "You already have a project with this name." : null;

type AddProps = {
  takenSlugs: readonly string[];
  /** What happens once the project is ready, as the form says it: "the launch continues". */
  afterwards: string;
  /** Once the project exists with its repository imported. */
  onAdded: (project: AddedProject) => void;
  /** Once a remote's form added the project, before its repository is imported: the dialog's lines about the
   * repository not being a project of the user's no longer hold. */
  onCreated?: (project: AddedProject) => void;
};

/** The candidate's add form. `idPrefix` keeps the remote fields' IDs apart from another form's. */
export function AddCandidateProject({ candidate, idPrefix, ...props }: AddProps & { candidate: RemoteCandidate; idPrefix: string }) {
  return candidate.type === "repository" ? <AddRepositoryProject candidate={candidate} {...props} /> : <AddRemoteCandidate remotes={candidate.remotes} idPrefix={idPrefix} {...props} />;
}

/** A repository from a provider's list (GitHub's), added as a project: imported in the background (project-creation.tsx),
 * whose status also shows outside the form. */
function AddRepositoryProject({ candidate, takenSlugs, afterwards, onAdded }: AddProps & { candidate: Extract<RemoteCandidate, { type: "repository" }> }) {
  const { jobs, start } = useProjectCreation();
  const { canonicalMutationsDisabled, disabledReason } = useWorkspaceRemediation();
  const provider = gitProviderDescriptor(useGitProviders(), candidate.provider);
  const [slug, setSlug] = useState(() => suggestProjectSlug(candidate, takenSlugs));
  const job = jobs.find((item) => item.input.source === "repository" && item.input.provider === candidate.provider && item.input.repositoryId === candidate.repositoryId);
  const addedId = job?.status === "ready" ? (job.projectId ?? null) : null;
  const addedSlug = job?.input.slug ?? "";
  useEffect(() => {
    if (addedId) onAdded({ id: addedId, slug: addedSlug });
  }, [addedId, addedSlug, onAdded]);
  const problem = job ? null : projectSlugProblem(slug, takenSlugs);
  return (
    <div className="space-y-2 rounded-md border border-dashed p-3">
      <p className="text-sm">
        Add <span className="font-medium">{candidate.fullName}</span> from {provider?.name ?? "its provider"} as a project:
      </p>
      <div className="flex flex-wrap items-start gap-2">
        <Input aria-label="Project name" value={slug} onChange={(event) => setSlug(event.target.value)} disabled={Boolean(job)} className="h-8 max-w-60 font-mono text-sm" />
        <Button size="sm" onClick={() => start({ source: "repository", provider: candidate.provider, repositoryId: candidate.repositoryId, name: candidate.fullName, slug: slug.trim() }, () => false)}
          disabled={Boolean(problem) || canonicalMutationsDisabled || (Boolean(job) && job?.status !== "error")} title={disabledReason}>
          {job?.status === "creating" ? <Loader2 className="mr-1 size-4 animate-spin" /> : <FolderPlus className="mr-1 size-4" />}
          {job?.status === "error" ? "Retry" : "Add project"}
        </Button>
      </div>
      <p className={cn("text-xs", problem || job?.status === "error" ? "text-destructive" : "text-muted-foreground")}>
        {job ? job.message : problem ?? `${PRODUCT_NAME} imports the repository; ${afterwards} once it is ready. You refer to the project as ${slug.trim()}.`}
      </p>
      {/* Where its import is: the job's status outside the form may be behind a dialog. */}
      {job?.status === "creating" ? <ImportProgressLine job={job} /> : null}
    </div>
  );
}

/** The repository's remote, added as a project's: HTTPS or SSH, the one the server put first chosen (the one the
 * user has an account credential for on the host, else the URL's own). Both forms stay as the user filled them while
 * the other one shows. Once one added the project, its remote's setup follows until the repository is imported. */
function AddRemoteCandidate({ remotes, idPrefix, takenSlugs, afterwards, onAdded, onCreated }: AddProps & { remotes: Array<{ provider: RemoteTransport; url: string }>; idPrefix: string }) {
  const [chosen, setChosen] = useState<RemoteTransport>(remotes[0]?.provider ?? "https");
  const [added, setAdded] = useState<AddedProject | null>(null);
  const [busy, setBusy] = useState<Partial<Record<RemoteTransport, boolean>>>({});
  const onBusy = useCallback((provider: RemoteTransport, value: boolean) => setBusy((current) => (current[provider] === value ? current : { ...current, [provider]: value })), []);
  const created = useCallback((project: AddedProject) => {
    setAdded(project);
    onCreated?.(project);
  }, [onCreated]);
  if (added) return <AddedRemoteSetup project={added} afterwards={afterwards} onAdded={onAdded} />;
  const adding = Object.values(busy).some(Boolean);
  const form = (remote: { provider: RemoteTransport; url: string }) => {
    const props = { url: remote.url, idPrefix: `${idPrefix}-${remote.provider}`, takenSlugs, onCreated: created, onBusy };
    return remote.provider === "https" ? <HttpsCandidateForm {...props} /> : <SshCandidateForm {...props} />;
  };
  return (
    <div className="space-y-3 rounded-md border border-dashed p-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-sm">{remotes.length > 1 ? "Add it as a project with a remote:" : `Add it as a project with an ${gitProviderPieces(remotes[0]!.provider).source.short}:`}</p>
        {remotes.length > 1 ? (
          <div className="inline-flex max-w-full flex-wrap rounded-md border bg-background p-0.5" role="group" aria-label="Remote type">
            {remotes.map((remote) => (
              <button
                key={remote.provider}
                type="button"
                aria-pressed={chosen === remote.provider}
                disabled={adding && chosen !== remote.provider}
                onClick={() => setChosen(remote.provider)}
                className={cn(
                  "min-h-11 rounded px-2.5 py-1 text-xs transition-colors disabled:opacity-50 md:min-h-8",
                  chosen === remote.provider ? "bg-primary text-primary-foreground" : "text-muted-foreground hover:text-foreground",
                )}
              >
                {gitProviderPieces(remote.provider).source.short}
              </button>
            ))}
          </div>
        ) : null}
      </div>
      {remotes.map((remote) => (
        <div key={remote.provider} hidden={remote.provider !== chosen}>
          {form(remote)}
        </div>
      ))}
    </div>
  );
}

type CandidateFormProps = {
  url: string;
  idPrefix: string;
  takenSlugs: readonly string[];
  onCreated: (project: AddedProject) => void;
  onBusy: (provider: RemoteTransport, busy: boolean) => void;
};

/** The project's name, suggested from the repository's path: what an attempt that runs, or whose answer was lost,
 * holds stays its name, and isn't a taken one (`useAddRemoteProject`). */
function useCandidateSlug(adding: ReturnType<typeof useAddRemoteProject>, url: string, path: string | null, host: string | null, takenSlugs: readonly string[]) {
  const [slugInput, setSlugInput] = useState<string | null>(null);
  const suggested = path ? suggestProjectSlugFromPath(path, host?.split(".")[0] ?? "", takenSlugs) : "";
  const held = path ? adding.held(url) : null;
  const slug = adding.busy && held ? held.slug : (slugInput ?? held?.slug ?? suggested);
  const problem = path ? projectSlugProblem(slug, held?.slug.toLowerCase() === slug.trim().toLowerCase() ? [] : takenSlugs) : null;
  return { slug, setSlug: setSlugInput, problem, held };
}

/** An SSH remote added as a project, as New project adds one: an attempt whose answer was lost goes on with the
 * project it made; the deploy key, the host key, Check access and Import repository follow in its setup. */
function SshCandidateForm({ url, idPrefix, takenSlugs, onCreated, onBusy }: CandidateFormProps) {
  const draft = useSshRemoteDraft();
  const { setUrl } = draft;
  const { canonicalMutationsDisabled, disabledReason } = useWorkspaceRemediation();
  useEffect(() => setUrl(url), [setUrl, url]);
  const adding = useAddRemoteProject(onCreated);
  useEffect(() => onBusy("ssh", adding.busy), [adding.busy, onBusy]);
  const remote = draft.ready ? draft.remote : null;
  const { slug, setSlug, problem } = useCandidateSlug(adding, draft.url, remote?.path ?? null, remote?.host ?? null, takenSlugs);
  return (
    <div className="space-y-3">
      <SshRemoteFields draft={draft} idPrefix={idPrefix} disabled={adding.busy} />
      {remote ? <Input aria-label="Project name" value={slug} onChange={(event) => setSlug(event.target.value)} disabled={adding.busy} className="h-8 max-w-60 font-mono text-sm" /> : null}
      {problem ? <p className="text-xs text-destructive">{problem}</p> : null}
      {adding.error ? <p role="alert" className="text-xs text-destructive">{adding.error}</p> : null}
      <Button size="sm" disabled={!remote || Boolean(problem) || adding.busy || canonicalMutationsDisabled} title={disabledReason}
        onClick={() => void adding.add(slug, { type: "ssh", url: draft.url, key: draft.key })}>
        {adding.busy ? <Loader2 className="mr-1 size-4 animate-spin" /> : <FolderPlus className="mr-1 size-4" />}
        Add project
      </Button>
      {remote ? (
        <p className="text-xs text-muted-foreground">
          {draft.key === "account"
            ? "Next: confirm the host key if asked, check access, then import the repository."
            : `Next: ${PRODUCT_NAME} shows a deploy key for you to add to the repository on its host (that takes the right to manage the repository's deploy keys there), and the host key to confirm. Then check access, and import the repository once ${PRODUCT_NAME} can read it.`}
        </p>
      ) : null}
    </div>
  );
}

/** An HTTPS remote added as a project, as New project adds one: the request checks access with the credentials
 * entered here and imports the repository at once when it can read it, so the project often answers imported. An
 * attempt whose answer was lost goes on with the project it made. */
function HttpsCandidateForm({ url, idPrefix, takenSlugs, onCreated, onBusy }: CandidateFormProps) {
  const draft = useHttpsRemoteDraft();
  const { setUrl } = draft;
  const { canonicalMutationsDisabled, disabledReason } = useWorkspaceRemediation();
  useEffect(() => setUrl(url), [setUrl, url]);
  const adding = useAddRemoteProject(onCreated);
  useEffect(() => onBusy("https", adding.busy), [adding.busy, onBusy]);
  const remote = draft.remote && !draft.problem ? draft.remote : null;
  const { slug, setSlug, problem, held } = useCandidateSlug(adding, draft.url, remote?.path ?? null, remote?.host ?? null, takenSlugs);
  // While the request checks access and imports, where its import is.
  const importStep = useImportProgressText({ slug: held?.slug, remoteUrl: held?.url, enabled: adding.busy && Boolean(held) });
  const submit = () => {
    if (!draft.ready || problem || adding.busy || canonicalMutationsDisabled) return;
    void adding.add(slug, draft.input());
  };
  return (
    <form
      className="space-y-3"
      onSubmit={(event) => {
        event.preventDefault();
        submit();
      }}
    >
      <HttpsRemoteFields draft={draft} idPrefix={idPrefix} disabled={adding.busy} />
      {remote ? <Input aria-label="Project name" value={slug} onChange={(event) => setSlug(event.target.value)} disabled={adding.busy} className="h-8 max-w-60 font-mono text-sm" /> : null}
      {problem ? <p className="text-xs text-destructive">{problem}</p> : null}
      {adding.error ? <p role="alert" className="text-xs text-destructive">{adding.error}</p> : null}
      <Button type="submit" size="sm" disabled={!draft.ready || Boolean(problem) || adding.busy || canonicalMutationsDisabled} title={disabledReason}>
        {adding.busy ? <Loader2 className="mr-1 size-4 animate-spin" /> : <FolderPlus className="mr-1 size-4" />}
        {adding.busy ? "Adding the project and reading the repository…" : "Add project"}
      </Button>
      {adding.busy && importStep ? (
        <p role="status" className="text-xs text-muted-foreground">
          Importing repository: {continuing(importStep)}
        </p>
      ) : null}
    </form>
  );
}

/** The project a form added, until its repository is imported: its remote's setup, the provider's own for the remote
 * it has now (Use another remote instead may switch it), then `onAdded`. An HTTPS remote whose first Check access read
 * the repository is often imported by the time the project is answered, and goes on at once; one that needed setting
 * up is imported with Import repository there. */
function AddedRemoteSetup({ project, afterwards, onAdded }: { project: AddedProject; afterwards: string; onAdded: (project: AddedProject) => void }) {
  const query = api.getProjectRepoConnection.useQuery({
    queryKey: repositoryViewQueryKey(project.id),
    queryData: { params: { projectId: project.id } },
    refetchInterval: 3000,
  });
  const view = query.data?.status === 200 ? query.data.payload : null;
  const active = view?.connection?.status === "active" && view.initialized;
  useEffect(() => {
    if (active) onAdded(project);
  }, [active, project, onAdded]);
  const Setup = view?.connection ? gitProviderPieces(view.connection.provider).RemoteSetup : undefined;
  return (
    <div className="space-y-3 rounded-md border border-dashed p-3">
      <p className="text-sm">
        Project <span className="font-mono">{project.slug}</span> added.{" "}
        {active ? `The repository is imported: ${afterwards}.` : `Set up its remote below and import the repository; ${afterwards} once it is imported.`}
      </p>
      {active ? null : !view ? (
        <p className="flex items-center gap-2 text-xs text-muted-foreground">
          <Loader2 className="size-3.5 animate-spin" aria-hidden="true" />
          Loading the remote…
        </p>
      ) : (
        <>
          {Setup ? <Setup projectId={project.id} /> : null}
          <ReplaceRemote projectId={project.id} view={view} />
        </>
      )}
    </div>
  );
}
