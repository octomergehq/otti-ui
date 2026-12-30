import { createContext, useContext, useEffect, useRef, useState, type ReactNode } from "react";
import { useNavigate } from "@richie-router/react";
import { Check, Loader2, AlertCircle, X } from "lucide-react";
import { client, queryClient } from "@/api/client";
import { accountOf, ofAccount, type AccountTeam } from "@/app/account-scope";
import { apiErrorCode, apiErrorMessage } from "@/api/api-error";
import { requestOutcomeUnknown } from "@/api/request-outcome";
import { Button } from "@/components/ui/button";
import { APP_ROUTE_PATHS } from "./route-paths";
import { refreshProjectFolders } from "./folders/folders";
import { createProjectInBackground, type ProjectCreationBody, type ProjectCreationInput, type ProjectCreationJob } from "./project-creation-workflow";
import { PlanLinkText } from "./billing/ComposerStorageNotice";
import { providerRepositoriesQueryKey } from "./git-providers/git-providers";
import { useImportProgressText } from "./components/use-import-progress";
import type { GitProviderId } from "../../shared/git-providers";

type CreationContext = {
  jobs: ProjectCreationJob[];
  /** Creates the project as a background job, and answers the job's id (null while another project is being made).
   * `shouldOpen`: whether the project opens by itself once it is ready. */
  start: (input: ProjectCreationInput, shouldOpen: () => boolean) => string | null;
  retry: (id: string) => void;
  dismiss: (id: string) => void;
  open: (job: ProjectCreationJob) => Promise<void>;
};
const Context = createContext<CreationContext | null>(null);
export function useProjectCreation() {
  const value = useContext(Context);
  if (!value) throw new Error("ProjectCreationProvider is required");
  return value;
}

/** The requests a project creation makes (createProjectInBackground): each
 * runs its step in the request and answers its outcome. `team`: the project is
 * a team's own, not the person's. */
const projectCreationRequests = (team: AccountTeam | null = null) => ({
  createProject: async (body: ProjectCreationBody) => (await accountOf(team).client.createProject({ body })).payload,
  importRepository: async (projectId: string, provider: GitProviderId, repositoryId: string) =>
    (await client.connectProjectRepository({ params: { projectId }, body: { remote: { type: "repository", provider, repositoryId } } })).payload,
  retryImport: async (projectId: string) => {
    const { initialized, importRunning, connection } = (await client.retryProjectRepositoryImport({ params: { projectId }, body: {} })).payload;
    return { initialized, importRunning, connection };
  },
  startWithoutRemote: async (projectId: string) => {
    await client.startProjectWithoutRemote({ params: { projectId }, body: {} });
    // The project has its first branch now: its pages read both again.
    void queryClient.invalidateQueries({ queryKey: ["getProjectBranches", projectId] }).catch(console.error);
    void queryClient.invalidateQueries({ queryKey: ["getProjectRepoConnection", projectId] }).catch(console.error);
  },
  findProject: async (slug: string) =>
    (await client.getProjects({})).payload.find((project) => ofAccount(project, team) && project.slug.toLowerCase() === slug.toLowerCase()) ?? null,
  repository: async (projectId: string) => {
    const { initialized, importRunning, connection } = (await client.getProjectRepoConnection({ params: { projectId } })).payload;
    return { initialized, importRunning, connection };
  },
  pause: (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms)),
  outcomeUnknown: requestOutcomeUnknown,
  errorCode: apiErrorCode,
});

export function ProjectCreationProvider({ children }: { children: ReactNode }) {
  const navigate = useNavigate();
  const jobsRef = useRef<ProjectCreationJob[]>([]);
  const [jobs, setJobs] = useState<ProjectCreationJob[]>([]);
  const active = useRef(true);
  useEffect(() => {
    active.current = true;
    return () => { active.current = false; };
  }, []);
  const update = () => { if (active.current) setJobs(jobsRef.current.map(job => ({ ...job }))); };
  const dismiss = (id: string) => {
    jobsRef.current = jobsRef.current.filter(job => job.id !== id || job.status === "creating");
    update();
  };
  const open = async (job: ProjectCreationJob) => {
    if (!job.projectId) return;
    await navigate({ to: APP_ROUTE_PATHS.branchCode, params: { projectId: job.projectId, branchName: job.branchName ?? "main" } });
    dismiss(job.id);
  };
  const run = async (job: ProjectCreationJob, shouldOpen: () => boolean) => {
    job.status = "creating";
    update();
    try {
      const project = await createProjectInBackground(job, {
        ...projectCreationRequests(job.input.team),
        createRepository: async (provider, input) => {
          const { repository } = (await client.createProviderRepository({ params: { provider }, body: input })).payload;
          // Only a newly created repository changes the provider's repository picker.
          void queryClient.invalidateQueries({ queryKey: providerRepositoriesQueryKey(provider) }).catch(console.error);
          return repository;
        },
        update,
      });
      job.projectId = project.id;
      job.status = "ready";
      job.message = "Project ready";
    } catch (error) {
      job.status = "error";
      job.message = apiErrorMessage(error, "Could not create project.");
    }
    if (!active.current) return;
    update();
    if (job.status === "ready") {
      // List refresh and navigation failures must never turn a created project into a retryable creation failure.
      void queryClient.invalidateQueries({ queryKey: ["getProjects"] }).catch(console.error);
      void refreshProjectFolders().catch(console.error);
      if (shouldOpen()) void open(job).catch(console.error);
    }
  };
  const start: CreationContext["start"] = (input, shouldOpen) => {
    if (jobsRef.current.some(job => job.status === "creating")) return null;
    const job: ProjectCreationJob = { id: crypto.randomUUID(), input, name: input.name, status: "creating", message: "Creating project…" };
    jobsRef.current.push(job);
    void run(job, shouldOpen);
    return job.id;
  };
  const retry = (id: string) => {
    const job = jobsRef.current.find(job => job.id === id);
    if (job?.status !== "error" || jobsRef.current.some(item => item.status === "creating")) return;
    void run(job, () => false);
  };
  return <Context.Provider value={{ jobs, start, retry, dismiss, open }}>{children}</Context.Provider>;
}

/** Where the import of a creating job's repository is, once the job has asked
 * for it: its project by id once known, by the job's name while its request runs. Under the job's message here and
 * in forms that start a job of their own (a launch link's or a team project's Add project, remote-candidate.tsx). */
export function ImportProgressLine({ job }: { job: ProjectCreationJob }) {
  const input = job.input;
  const text = useImportProgressText({
    projectId: job.projectId ?? (input.source === "new-repository" ? null : input.projectId),
    slug: input.slug,
    repositoryId: input.source === "repository" ? input.repositoryId : null,
    enabled: input.source === "repository",
  });
  return text ? <p className="mt-1 break-words text-xs text-muted-foreground">{text}</p> : null;
}

export function ProjectCreationStatus({ inline = false }: { inline?: boolean }) {
  const { jobs, retry, dismiss, open } = useProjectCreation();
  if (!jobs.length) return null;
  return (
    <div className={inline ? "mt-5 space-y-2" : "fixed bottom-4 right-[calc(1rem+var(--scrollbar-compensation))] z-50 w-80 max-w-[calc(100vw-2rem)] max-h-[50vh] overflow-y-auto space-y-2"} aria-live="polite">
      {jobs.map(job => (
        <div key={job.id} className="rounded-lg border bg-background p-3 text-sm shadow-sm" role={job.status === "error" ? "alert" : "status"}>
          <div className="flex items-center gap-2">
            {job.status === "creating" ? <Loader2 aria-hidden className="h-4 w-4 shrink-0 animate-spin" /> : job.status === "ready" ? <Check aria-hidden className="h-4 w-4 shrink-0" /> : <AlertCircle aria-hidden className="h-4 w-4 shrink-0 text-destructive" />}
            <span className="min-w-0 flex-1 truncate font-medium" title={job.name}>{job.name}</span>
            {job.status !== "creating" && <button type="button" aria-label={`Dismiss ${job.name} notification`} onClick={() => dismiss(job.id)}><X className="h-4 w-4" /></button>}
          </div>
          <p className="mt-1 break-words text-muted-foreground"><PlanLinkText text={job.message} /></p>
          {job.status === "creating" ? <ImportProgressLine job={job} /> : null}
          {job.status === "creating" && <p className="mt-1 text-xs text-muted-foreground">You can keep using the app while we set this up.</p>}
          {job.status === "ready" && <Button size="sm" className="mt-2" onClick={() => void open(job).catch(console.error)}>Open project</Button>}
          {job.status === "error" && <Button size="sm" variant="outline" className="mt-2" disabled={jobs.some(item => item.status === "creating")} onClick={() => retry(job.id)}>Retry</Button>}
        </div>
      ))}
    </div>
  );
}
