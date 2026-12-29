import type { GitProviderId } from "../../shared/git-providers";
import type { AccountTeam } from "./account-scope";

/**
 * `slug` is the project's name within the account: one path segment, unique per owner.
 * A project starts from a git provider's repository (an existing one of the
 * account's list, or one created there first: GitHub's) or from no remote at
 * all. SSH remotes wait for Check access, then Import repository, on the
 * creation page instead of running as a background job. `team`: whose project
 * it becomes, when not the person's own.
 */
export type ProjectCreationInput = { team?: AccountTeam | null } & (
  | { source: "repository"; provider: GitProviderId; repositoryId: string; name: string; slug: string; projectId?: string }
  | { source: "new-repository"; provider: GitProviderId; name: string; slug: string; description?: string; visibility: "private" | "public" }
  /** `projectId` once an attempt is known to have created the project, so a retry only makes the first commit it lacks. */
  | { source: "none"; name: string; slug: string; projectId?: string });

export type ProjectCreationBody = { slug: string; remote: { type: "repository"; provider: GitProviderId; repositoryId: string } | { type: "none" } };

/** The slug to suggest for a repository: its name, or `<owner>-<name>` when the account already uses the name. */
export function suggestProjectSlug(repository: { owner: string; name: string }, taken: readonly string[]): string {
  const used = new Set(taken.map((slug) => slug.toLowerCase()));
  return used.has(repository.name.toLowerCase()) ? `${repository.owner}-${repository.name}` : repository.name;
}

/** The slug to suggest for a remote's repository path (`group/sub/repo`): its last segment, like a repository's name. */
export function suggestProjectSlugFromPath(path: string, fallbackOwner: string, taken: readonly string[]): string {
  const clean = (segment: string) => segment.replace(/[^A-Za-z0-9._-]+/g, "-").replace(/^[^A-Za-z0-9]+/, "").slice(0, 100);
  const segments = path.split("/").filter(Boolean);
  const name = clean(segments.at(-1) ?? "");
  if (!name) return "";
  return suggestProjectSlug({ owner: clean(segments.at(-2) ?? fallbackOwner) || "project", name }, taken).slice(0, 100);
}

export const PROJECT_SLUG_PATTERN = /^[A-Za-z0-9][A-Za-z0-9._-]{0,99}$/;
export const isValidProjectSlug = (value: string) => PROJECT_SLUG_PATTERN.test(value) && value !== "." && value !== ".." && value.toLowerCase() !== ".git";

export type ProjectCreationJob = {
  id: string;
  input: ProjectCreationInput;
  name: string;
  status: "creating" | "ready" | "error";
  message: string;
  projectId?: string;
  /** The project's first branch, opened once it is ready (the repository's default branch; `main` without a remote). */
  branchName?: string;
  /** An attempt's answer was lost: the project may exist, created by it. */
  uncertain?: boolean;
};

/** A project's repository, as one read reports it: whether it has its first
 * branch (`initialized`), whether an import of its remote runs now
 * (`importRunning`: the server holds its lease), and its connection. */
export type ProjectRepositoryState = {
  initialized: boolean;
  importRunning: boolean;
  connection: { provider: string; providerRepoId: string | null; status: "connecting" | "active" | "invalid"; defaultBranch: string; invalidReason: string | null } | null;
};

/** Whether a failed request's outcome is unknown (its answer was lost): see request-outcome.ts. */
type OutcomeUnknown = (error: unknown) => boolean;
/** Refusals that say the project (or its repository's project) exists already. */
const EXISTS = new Set(["project_slug_taken", "repository_already_added"]);

/** How long a creation waits before it reads its repository's state again while the import goes on past its
 * request (the server's wait, IMPORT_REQUEST_WAIT_MS). */
export const IMPORT_FOLLOW_MS = 3_000;
/** How many times one run starts an import again that stopped before it finished, before it fails (its Retry starts
 * it again). */
const IMPORT_RESTARTS = 2;
/** How many reads of the repository's state in a row may lose their answer (a network blip, a deploy) before the
 * creation fails; its Retry reads it again. */
const LOST_READS_TOLERATED = 10;
const IMPORTING = "Importing repository…";

type CreationDependencies = {
  createRepository: (provider: GitProviderId, input: { name: string; description?: string; visibility: "private" | "public" }) => Promise<{ id: string; fullName: string }>;
  /** Creates the project and, for a repository, imports it in the request: answers once the project has its first
   * branch, or once the import outlasted the request's wait and goes on in the background (the repository connecting),
   * or rejects with the refusal. */
  createProject: (body: ProjectCreationBody) => Promise<{ id: string }>;
  /** Imports the repository of a project that exists already, in the request (up to the server's wait): answers once
   * it is imported or goes on in the background, or rejects with the refusal. */
  importRepository: (projectId: string, provider: GitProviderId, repositoryId: string) => Promise<unknown>;
  /** Retry import: starts the project's import again when it stopped before it finished, or waits for the one
   * that runs, in the request (up to the server's wait); answers the repository's state. */
  retryImport: (projectId: string) => Promise<ProjectRepositoryState>;
  /** Start without a remote: makes the first commit of a project that has neither a remote nor history, in the
   * request, or waits for the attempt that runs; answers once the project has its first branch, or rejects with why
   * it has none. */
  startWithoutRemote: (projectId: string) => Promise<unknown>;
  /** The account's project with this slug, or null. */
  findProject: (slug: string) => Promise<{ id: string } | null>;
  repository: (projectId: string) => Promise<ProjectRepositoryState>;
  /** Waits `ms` before the repository's state is read again. */
  pause: (ms: number) => Promise<void>;
  outcomeUnknown: OutcomeUnknown;
  /** A refusal's stable code, if any. */
  errorCode: (error: unknown) => string | null;
  update: () => void;
};

/**
 * Creates the job's project. Each step runs in its request and answers its
 * outcome: creating the project from a
 * provider's repository answers once the repository is imported, or with the
 * reason it was refused; a project without a remote answers once it has its
 * initial commit. An import that outlasts its request's wait goes on in the
 * background (a large history takes minutes): the job then follows it to its
 * end (`importedBranch`) while its progress shows (useImportProgressText).
 *
 * The job keeps the repository and the project once they exist, so a retry
 * only repeats what is left: a project recorded before its import was refused,
 * or created by an attempt whose answer was lost (an import can outlast the
 * edge's 100 s response limit), is found by its slug and source, and its
 * import is asked for again; the server continues the same import. So is a
 * project without a remote whose first commit was refused (storage has no room
 * for it): a retry starts that project without a remote, and never adds it
 * again, which its own name would refuse.
 */
export async function createProjectInBackground(job: ProjectCreationJob, dependencies: CreationDependencies): Promise<{ id: string }> {
  let input = job.input;
  if (input.source === "new-repository") {
    job.message = "Creating the repository…";
    dependencies.update();
    const repository = await dependencies.createRepository(input.provider, input);
    input = job.input = { source: "repository", provider: input.provider, repositoryId: repository.id, name: repository.fullName, slug: input.slug };
    job.name = repository.fullName;
  }
  const repository = input.source === "repository" ? { provider: input.provider, repositoryId: input.repositoryId } : null;
  const repositoryId = repository?.repositoryId ?? null;
  let projectId = input.projectId;
  // Whether this run asked for the import: a failure from then on is its answer, not one to ask again for.
  let asked = false;
  if (!projectId) {
    job.message = repositoryId ? "Creating the project and importing the repository…" : "Creating project…";
    dependencies.update();
    try {
      projectId = (await dependencies.createProject(repository ? { slug: input.slug, remote: { type: "repository", ...repository } } : { slug: input.slug, remote: { type: "none" } })).id;
      // Known from here on: a retry only finishes what is left of it.
      job.input = { ...input, projectId };
      if (!repository) {
        job.branchName = "main";
        return { id: projectId };
      }
      asked = true;
    } catch (error) {
      // The project may exist: recorded before its import or first commit was
      // refused, or created by an attempt whose answer was lost. It is this
      // job's when its slug names a project of the same repository. A job
      // without a remote looks for a project without one: any after a lost
      // answer, one without history after a refusal, and none when the
      // refusal says that the name was taken before.
      const unknown = dependencies.outcomeUnknown(error);
      if (unknown) job.uncertain = true;
      const taken = EXISTS.has(dependencies.errorCode(error) ?? "");
      const existing = repositoryId || job.uncertain || !taken ? await dependencies.findProject(input.slug).catch(() => null) : null;
      const state = existing ? await dependencies.repository(existing.id).catch(() => null) : null;
      const ours =
        !!existing && !!state && (repositoryId ? state.connection?.providerRepoId === repositoryId : !state.connection && (!!job.uncertain || !state.initialized));
      if (!ours) throw error;
      projectId = existing!.id;
      job.input = { ...input, projectId };
      // A refused import or first commit keeps its reason, and Retry asks for
      // it again; a project that exists already (an earlier attempt made it)
      // continues.
      if (!unknown && !taken) throw error;
      // The request ran the import and answered that it failed for now (the host didn't answer, or doesn't serve a
      // repository it has just created yet): that is this run's answer, unless the import runs again meanwhile.
      if (dependencies.errorCode(error) === "import_pending") asked = true;
    }
  }
  // The project exists: finish what is left of it.
  const state = await readState(() => dependencies.repository(projectId), dependencies);
  if (!repository) {
    job.branchName = "main";
    if (!state.initialized) {
      job.message = "Making the project's first commit…";
      dependencies.update();
      await dependencies.startWithoutRemote(projectId).catch((error: unknown) => {
        // Made meanwhile: by the attempt whose answer was lost, or by the server, which tries it again by itself.
        if (dependencies.errorCode(error) !== "project_initialized") throw error;
      });
    }
    return { id: projectId };
  }
  job.branchName = await importedBranch(job, projectId, repository, state, asked, dependencies);
  return { id: projectId };
}

/** `text` ending as a sentence does. */
const sentence = (text: string) => (/[.!?…]$/.test(text.trim()) ? text.trim() : `${text.trim()}.`);

/** A read of the repository's state (or Retry import's answer), asked again while its answer is lost, up to
 * LOST_READS_TOLERATED times in a row. */
async function readState(request: () => Promise<ProjectRepositoryState>, dependencies: Pick<CreationDependencies, "outcomeUnknown" | "pause">) {
  for (let lost = 0; ; ) {
    try {
      return await request();
    } catch (error) {
      if (!dependencies.outcomeUnknown(error) || ++lost > LOST_READS_TOLERATED) throw error;
      await dependencies.pause(IMPORT_FOLLOW_MS);
    }
  }
}

/**
 * Follows the import of the job's repository to its end and answers the branch it imported (the repository's default
 * branch). An import runs in the request that asks for it, up to the server's wait; a longer one goes on in the
 * background while the request answers the repository connecting, and its state is read every IMPORT_FOLLOW_MS
 * until it is imported. An import that failed before this run asked for it (Retry after a refusal) is asked for
 * again (`importRepository`). One that stopped before it finished is started again (Retry import): one a server's
 * restart cut short (no reason recorded) at most IMPORT_RESTARTS times, one that failed for now (the host didn't
 * answer) only when this run hasn't asked for it yet. A failure that answers this run's own ask rejects with its
 * reason.
 */
async function importedBranch(
  job: ProjectCreationJob,
  projectId: string,
  repository: { provider: GitProviderId; repositoryId: string },
  initial: ProjectRepositoryState,
  asked: boolean,
  dependencies: CreationDependencies,
): Promise<string> {
  const importing = () => {
    if (job.message === IMPORTING) return;
    job.message = IMPORTING;
    dependencies.update();
  };
  let state = initial;
  for (let restarts = 0; ; ) {
    const connection = state.connection;
    if (!connection) throw new Error("The project's remote was removed before its repository was imported.");
    if (connection.status === "active") return connection.defaultBranch;
    if (connection.status === "connecting" && state.importRunning) {
      // It goes on in the background; its progress shows meanwhile.
      importing();
      await dependencies.pause(IMPORT_FOLLOW_MS);
      state = await readState(() => dependencies.repository(projectId), dependencies);
      continue;
    }
    if (connection.status === "invalid") {
      if (asked) throw new Error(`The repository could not be imported: ${sentence(connection.invalidReason ?? "the import failed")} Retry asks for it again.`);
      asked = true;
      importing();
      // A lost answer may have started it: the state read next says how it stands.
      await dependencies.importRepository(projectId, repository.provider, repository.repositoryId).catch((error: unknown) => {
        if (!dependencies.outcomeUnknown(error)) throw error;
      });
      state = await readState(() => dependencies.repository(projectId), dependencies);
      continue;
    }
    // Connecting, and no import runs: it stopped before it finished. One that failed for now (its reason recorded:
    // the host or the network didn't answer) answers this run's own ask with that reason; one with no reason, which a
    // server's restart cut short, is started again (Retry import), at most IMPORT_RESTARTS times. A run that hasn't
    // asked yet (Retry) starts either again.
    const reason = connection.invalidReason;
    if ((reason && asked) || restarts >= IMPORT_RESTARTS)
      throw new Error(`The import stopped before it finished${reason ? `: ${sentence(reason)}` : "."} Retry starts it again.`);
    restarts++;
    asked = true;
    importing();
    state = await readState(() => dependencies.retryImport(projectId), dependencies);
  }
}
