/**
 * The last step, Project: the account's first project, without a task. It starts empty, or from a source of each offered
 * git provider: a repository of a list (GitHub's, once the grant is given), or an SSH or HTTPS remote on any git host.
 * Once the project is there the setup is over, and New Chat opens with it chosen.
 *
 * An empty project and a repository of a list are made by the app's background job (project-creation.tsx), whose
 * progress, failure and Retry show under the form. A remote's form adds the project itself, and its setup goes on here
 * until the repository is imported. Leaving the step stops neither: the project is then in the sidebar.
 */
import { useCallback, useEffect, useId, useRef, useState, type FormEvent, type ReactNode } from "react";
import { useNavigate } from "@richie-router/react";
import { FolderPlus, Loader2 } from "lucide-react";
import { client, queryClient } from "@/api/client";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { cn } from "@/lib/utils";
import { ProjectLimitNotice } from "@/app/billing/ProjectLimitNotice";
import { chooseNewChatSelection } from "@/app/chat/new-chat-selection";
import { useSidebarLayout } from "@/app/components/use-sidebar-layout";
import type { AddedProject } from "@/app/git-providers/add-remote-project";
import { gitProviderPieces, ProviderMark, showsPiece, surfaceOrder } from "@/app/git-providers/registry";
import { AddedRemoteSetup } from "@/app/git-providers/remote-candidate";
import { RepositoryOnboardingSource } from "@/app/git-providers/repositories";
import { useNewProjectForm } from "@/app/new-project/use-new-project-form";
import { ProjectCreationStatus, useProjectCreation } from "@/app/project-creation";
import { APP_ROUTE_PATHS } from "@/app/route-paths";
import type { AccountProject } from "../onboarding-state";
import { STEP_BUTTON, StepFooter } from "../onboarding-ui";
import type { StepContext } from "../step-context";

/** The source without a remote. The others go by their provider's id. */
const EMPTY = "empty";

/** What the step keeps in this tab while the user visits another step, or a provider to connect to. */
type Draft = {
  source: string;
  /** The empty project's name. */
  name: string;
  /** The project a remote's form added, whose remote is being set up here, under the source it was added from. */
  adding: (AddedProject & { source: string }) | null;
};
const DRAFT_KEY = "r5d:onboarding:project";

/** The draft, without a project that is gone or connected by now: its setup went on elsewhere. */
function readDraft(projects: readonly AccountProject[], takenSlugs: readonly string[]): Draft {
  // A newcomer's name is there already: one click makes the project.
  const fresh: Draft = { source: EMPTY, name: takenSlugs.length ? "" : "first-project", adding: null };
  try {
    const value = JSON.parse(sessionStorage.getItem(DRAFT_KEY) ?? "null") as Partial<Record<keyof Draft, unknown>> | null;
    const adding = value?.adding as Partial<Record<keyof NonNullable<Draft["adding"]>, unknown>> | null | undefined;
    const waiting = projects.find((project) => project.id === adding?.id && !project.repositoryConnectionSummary.connected);
    return {
      source: typeof value?.source === "string" ? value.source : fresh.source,
      name: typeof value?.name === "string" ? value.name : fresh.name,
      adding: waiting && typeof adding?.source === "string" ? { id: waiting.id, slug: waiting.slug, source: adding.source } : null,
    };
  } catch {
    return fresh;
  }
}

function writeDraft(draft: Draft | null) {
  try {
    if (draft) sessionStorage.setItem(DRAFT_KEY, JSON.stringify(draft));
    else sessionStorage.removeItem(DRAFT_KEY);
  } catch {
    /* Storage may be unavailable: the draft lives as long as the step. */
  }
}

/** The list New Chat reads, with a project made just now: New Chat takes one that isn't on it for the one used last. */
async function refreshProjects() {
  try {
    await queryClient.fetchQuery({ queryKey: ["getProjects"], queryFn: () => client.getProjects({}), staleTime: 0 });
  } catch {
    // New Chat reads it itself.
  }
}

export function ProjectStep({ ctx }: { ctx: StepContext }) {
  const navigate = useNavigate();
  const phone = useSidebarLayout() === "phone";
  const { gitProviders, connectedGitProviders, projects } = ctx.facts;
  const { jobs, start, dismiss } = useProjectCreation();
  const form = useNewProjectForm();
  const [draft, setDraft] = useState(() => readDraft(projects, form.takenSlugs));
  const update = useCallback(
    (change: Partial<Draft>) =>
      setDraft((previous) => {
        const next = { ...previous, ...change };
        writeDraft(next);
        return next;
      }),
    [],
  );

  // Each offered provider's source, as the new-project page lists them: a repository list, or its own source.
  const providers = surfaceOrder(gitProviders).filter((provider) => showsPiece(provider, "source") && (provider.repositories || gitProviderPieces(provider.id).OnboardingSource));
  const provider = providers.find((candidate) => candidate.id === draft.source) ?? null;

  // The setup ends with the project: New Chat opens with it chosen. On a phone it takes the checklist's place, whose way
  // back would lead to it again.
  const [opening, setOpening] = useState(false);
  const here = useRef(true);
  useEffect(() => {
    here.current = true;
    return () => {
      here.current = false;
    };
  }, []);
  const opened = useRef(false);
  const open = useCallback(
    async (projectId: string, jobId?: string) => {
      if (opened.current) return;
      opened.current = true;
      setOpening(true);
      writeDraft(null);
      await refreshProjects();
      if (!here.current) return;
      if (jobId) dismiss(jobId);
      chooseNewChatSelection({ projectId, branchName: "" });
      void navigate({ to: APP_ROUTE_PATHS.newChat, replace: phone });
    },
    [dismiss, navigate, phone],
  );

  const openAdded = useCallback((project: AddedProject) => void open(project.id), [open]);

  // The job this step started, also after its Retry.
  const [startedId, setStartedId] = useState<string | null>(null);
  const madeId = jobs.find((job) => job.id === startedId && job.status === "ready")?.projectId;
  useEffect(() => {
    if (startedId && madeId) void open(madeId, startedId);
  }, [madeId, open, startedId]);
  const create = (input: Parameters<typeof start>[0]) => setStartedId(start(input, () => false));

  // The project is there, and New Chat is about to open: the form stays as it was sent.
  const leaving = opening || !!madeId;
  const busy = form.busy || leaving;
  // An empty project takes a moment, which its button says; an import can take minutes.
  const quick = jobs.every((job) => job.status === "creating" && job.input.source === "none");
  const sourceButton = (id: string, icon: ReactNode, label: string) => {
    const chosen = id === (provider?.id ?? EMPTY);
    return (
      <button
        key={id}
        type="button"
        role="radio"
        aria-checked={chosen}
        disabled={busy}
        onClick={() => update({ source: id })}
        className={cn(
          "inline-flex min-h-11 cursor-pointer items-center gap-1.5 rounded px-3 text-sm transition-colors disabled:cursor-default md:min-h-9",
          chosen ? "bg-primary text-primary-foreground" : "text-muted-foreground hover:text-foreground",
        )}
      >
        {icon}
        {label}
      </button>
    );
  };
  const Own = provider ? gitProviderPieces(provider.id).OnboardingSource : undefined;
  const names = { takenSlugs: form.takenSlugs, slugProblem: form.slugProblem, busy };

  return (
    <div className="min-w-0 space-y-5">
      {form.full && !leaving ? (
        <ProjectLimitNotice {...form.full} />
      ) : (
        <>
          {providers.length ? (
            <div role="radiogroup" aria-label="Where the project's code comes from" className="inline-flex max-w-full flex-wrap rounded-md border bg-background p-1">
              {sourceButton(EMPTY, <FolderPlus aria-hidden className="size-4" />, "Empty project")}
              {providers.map((candidate) => sourceButton(candidate.id, <ProviderMark provider={candidate} className="size-4" />, gitProviderPieces(candidate.id).source.short))}
            </div>
          ) : null}
          {!provider ? (
            <EmptyProject {...names} name={draft.name} added={form.added("none", draft.name)} onName={(name) => update({ name })} onCreate={(slug) => create({ source: "none", name: slug, slug })} />
          ) : draft.adding?.source === provider.id ? (
            <AddedRemoteSetup key={draft.adding.id} project={draft.adding} afterwards="New chat opens in it" onAdded={openAdded} />
          ) : Own ? (
            <Own key={provider.id} {...names} onCreated={(project) => update({ adding: { ...project, source: provider.id } })} />
          ) : (
            <RepositoryOnboardingSource
              key={provider.id}
              {...names}
              provider={provider}
              connected={connectedGitProviders.includes(provider.id)}
              returnTo={`${APP_ROUTE_PATHS.onboarding}#project`}
              added={(slug) => form.added("repository", slug)}
              onCreate={(repository, slug) => create({ source: "repository", provider: provider.id, repositoryId: repository.id, name: repository.fullName, slug })}
            />
          )}
        </>
      )}
      {leaving || quick ? null : <ProjectCreationStatus inline />}

      <StepFooter onBack={ctx.back} />
    </div>
  );
}

/** A project without a remote. One can be added later, in the project's settings. */
function EmptyProject({
  name,
  added,
  busy,
  slugProblem,
  onName,
  onCreate,
}: {
  name: string;
  /** Whether the project of this name was added from here: its notice says how it stands. */
  added: boolean;
  busy: boolean;
  slugProblem: (slug: string) => string | null;
  onName: (name: string) => void;
  onCreate: (slug: string) => void;
}) {
  const id = useId();
  const slug = name.trim();
  const problem = slug && !added && !busy ? slugProblem(slug) : null;
  const ready = !!slug && !problem && !added && !busy;
  const submit = (event: FormEvent) => {
    event.preventDefault();
    if (ready) onCreate(slug);
  };
  return (
    <form className="min-w-0 space-y-4" onSubmit={submit}>
      <div className="min-w-0 space-y-1.5">
        <Label htmlFor={id}>Project name</Label>
        <Input
          id={id}
          value={name}
          disabled={busy}
          autoComplete="off"
          spellCheck={false}
          className="font-mono sm:max-w-sm"
          aria-invalid={problem ? true : undefined}
          aria-describedby={problem ? `${id}-problem` : undefined}
          onChange={(event) => onName(event.target.value)}
        />
        {problem ? (
          <p id={`${id}-problem`} className="text-xs text-destructive">
            {problem}
          </p>
        ) : null}
      </div>
      <Button type="submit" className={STEP_BUTTON} disabled={!ready}>
        {busy ? <Loader2 aria-hidden className="animate-spin" /> : <FolderPlus aria-hidden />}
        {busy ? "Creating project…" : "Create project"}
      </Button>
    </form>
  );
}
