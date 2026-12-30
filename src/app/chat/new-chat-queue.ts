/**
 * New Chat's first-message queue.
 * Submitting in New Chat hands the message to an entry here and clears the
 * composer for the next chat. An entry holds everything its chat needs,
 * fixed at submission: the text, the files (kept in this browser's OPFS until
 * they are uploaded), the project and branch (or the new branch to create and
 * its source, or the new project to create: the setup checklist's first task;
 * or no project at all: a workspace chat), the worker, the model, what the
 * context leaves out and, for a launch link's message (the launch dialog), the
 * link's work items and share. An empty chat's entry (New Chat's Create empty
 * chat) holds only where the chat goes, its worker and its browser. An entry
 * then works through its steps:
 *
 *   project  create the new project (an existing project skips this)
 *   branch   create the new branch (an existing branch skips this)
 *   session  create the chat, under the entry's id, on the branch that now
 *            exists (with a launch's work items and share), or in the
 *            account's workspace for a workspace chat; an empty chat is
 *            done then: nothing is sent, so it waits for no worker
 *   worker   wait until the chat's worker is connected and ready
 *   files    upload the files to the chat (none: skipped)
 *   send     save the message as the chat's draft, then send that
 *            draft; a Save draft entry stops once it is saved
 *
 * Every step is idempotent under the entry's identities: the new project's
 * name (its slug, unique in the account), the branch request id, the entry id
 * (the chat's id, the draft's and the message's) and the upload transfer ids
 * kept with the entry. A retry after a failure, a lost response or a reload
 * therefore reconciles instead of creating anything twice. A failed step
 * leaves the entry failed there, with its content, until it is retried or
 * removed; once the draft is saved, the message also waits in the chat itself,
 * on every device. Entries live in localStorage, one list per browser: a Web
 * Lock lets one tab work on an entry at a time, and the other tabs follow it
 * through storage events.
 */
import { client, queryClient, teamAccountApi } from "@/api/client";
import { toast } from "@/components/ui/toast";
import { apiErrorCode, apiErrorMessage } from "@/api/api-error";
import { lostAnswerReason, operationGoesOn, requestOutcomeUnknown } from "@/api/request-outcome";
import type { MessageAttachment } from "../../../shared/message-attachments";
import { messageAttachmentsSchema } from "../../../shared/message-attachments";
import { modelConnectionOf, type ContextSelection, type ModelConnectionRef } from "../../../shared/model-selection";
import { runOptionsOf, settledRunOptions, type ModelRunOptions } from "@ricsam/r5d-api/model-options";
import { isProjectWorktreeWorkingTreeMode, type ProjectWorktreeWorkingTreeMode } from "../../../shared/project-worktree";
import type { SaveSessionDraft, SendSessionDraft } from "../../../shared/session-draft";
import { gitProviderIdSchema, type GitProviderId } from "../../../shared/git-providers";
import { createProjectInBackground, type ProjectCreationInput, type ProjectCreationJob } from "@/app/project-creation-workflow";
import { projectCreationRequests } from "@/app/project-creation";
import { clearChatDraft, clearDraftFiles, isChatDraftUnsaved, readDraftFiles, saveChatDraft, writeDraftFile, type ChatDraftTarget, type DraftScope } from "./draft-storage";
import { createNewChatDraftId, NEW_CHAT_DRAFT_SCOPE } from "./new-chat-drafts";
import { chatLaunchOf, type ChatLaunch } from "./chat-launch";
import { revokePendingFilePreviews, toStoredDraftFileMeta, type PendingFile, type StoredDraftFileMeta } from "./pending-files";
import { messageModelFields } from "./model-selection";
import { uploadArtifactFiles, type ArtifactUploadProgress } from "./use-artifact-upload";
import { promptWorkers, workerStatusText } from "./worker-selection";
import { PRODUCT_NAME } from "@/app/product-name";

export type NewChatQueueStep = "project" | "branch" | "session" | "worker" | "files" | "send";

/**
 * A new project a queued chat starts in (the setup checklist's first task): its entry creates it
 * as the new-project page would (createProjectInBackground), without a remote or from a repository of a provider's
 * list, under the entry's project name. The chat then starts on the project's first branch: `main` without a remote,
 * the repository's default branch otherwise.
 */
export type NewChatNewProject = { source: "none" } | { source: "repository"; provider: GitProviderId; repositoryId: string; name: string };

/** A new project as its entry keeps it: also whether the entry asked for it (an attempt whose answer was lost, or one
 * a reload cut short, may have made it) and the project once it is known to exist. */
export type NewChatProjectCreation = NewChatNewProject & { requested?: true; projectId?: string };

/** Where a queued chat's new branch starts: another branch of the project, or a branch of its remote (with
 * `pullRequest`, a fork's pull request's head). */
export type NewChatBranchSource = { type: "worktree" | "remote"; branchName: string; pullRequest?: number };

/** A new branch a queued chat starts on: created by its entry. `trust`: the person confirmed a fork's pull
 * request as its source (ForkTrustDialog), which the server asks for. */
export type NewChatNewBranch = { source: NewChatBranchSource; workingTree: ProjectWorktreeWorkingTreeMode; requestId: string; trust?: "fork" };

export type NewChatQueueEntry = {
  /** The chat's id, which is also its draft's and its first message's. */
  id: string;
  /** Send the message, only save it as the chat's draft, or create the chat with nothing in it (`empty`). */
  kind: "send" | "draft" | "empty";
  createdAt: string;
  message: string;
  files: StoredDraftFileMeta[];
  /** The files could not be kept in OPFS: they live only in the page that queued them. */
  filesInMemory?: boolean;
  /** The chat's project. Its id is "" until the `project` step has created it (an entry with `newProject`). Null for a
   * workspace chat, which is in no project: its entry has no branch either (`branchName` ""). `team`: the slug of the
   * team whose own project it is, on whose workers the chat runs. */
  project: { id: string; slug: string; team?: string } | null;
  /** The branch the chat starts on; "" until the `project` step has created its new project, and for a workspace chat. */
  branchName: string;
  newBranch?: NewChatNewBranch;
  /** The new project the chat starts in, which the entry's `project` step creates. */
  newProject?: NewChatProjectCreation;
  /** The chat's worker; "" for an empty chat created without one: its first message chooses it. */
  workerLabel: string;
  /** The browser the chat uses, chosen in New Chat's browser menu; absent: the account's default. */
  browserId?: string;
  /** The folder of the sidebar the chat starts in; absent: none. */
  folderId?: string;
  connection?: ModelConnectionRef;
  model?: string;
  effort?: ModelRunOptions["effort"];
  speed?: ModelRunOptions["speed"];
  daybreak?: boolean;
  /** A launch link's message (the launch dialog): the work items and share its chat is created with. */
  launch?: ChatLaunch;
  /** The step it is at; "done" once sent (or saved, or an empty chat created). */
  step: NewChatQueueStep | "done";
  status: "pending" | "failed" | "done";
  error?: string;
  /** Upload transfer ids by transfer key, so any tab resumes the same uploads. */
  transfers?: Record<string, string>;
  attachments?: MessageAttachment[];
  /** The revision of the chat's draft, once saved. */
  draftRevision?: number;
  finishedAt?: string;
};

/** What New Chat's composer hands over (the page adds where the chat goes). An empty chat has no message or files, and
 * may have no worker (""). */
export type NewChatSubmission = {
  kind: NewChatQueueEntry["kind"];
  message: string;
  files: readonly PendingFile[];
  workerLabel: string;
  /** The browser the chat uses; null or absent: the account's default. */
  browserId?: string | null;
  /** The folder of the sidebar it starts in; null or absent: none. */
  folderId?: string | null;
} & ContextSelection;

/** Where the chat goes: a branch of one of the account's projects (or a new branch of it), with a launch link's work
 * items and share for a launch's message, a new project of this name, which the entry creates first (or finishes, when
 * an earlier entry left it without its first commit), or no project at all: a workspace chat. */
export type NewChatDestination =
  | { project: { id: string; slug: string; team?: string }; branchName: string; newBranch?: Omit<NewChatNewBranch, "requestId">; launch?: ChatLaunch }
  | { project: { slug: string }; newProject: NewChatProjectCreation }
  | { workspace: true };

/** What only this tab knows about an entry it works on. */
export type NewChatQueueLive = { running: boolean; waiting?: string; progress?: ArtifactUploadProgress | null };

export type NewChatQueueSnapshot = { entries: readonly NewChatQueueEntry[]; live: ReadonlyMap<string, NewChatQueueLive> };

const STORAGE_KEY = "r5d:new-chat-queue:v1";
const LOCK_PREFIX = "r5d:new-chat-queue:";
/** Sent entries kept, newest first, for the launch dialog and the setup checklist, which show what they started. */
const DONE_KEPT = 8;
const DONE_MAX_AGE_MS = 7 * 24 * 60 * 60 * 1000;
const fileScope = (id: string): DraftScope => ({ kind: "chat", projectId: "new-chat-queue", sessionId: id });

const STEP_FAILURE: Record<NewChatQueueStep, string> = {
  project: "The project could not be created.",
  branch: "The branch could not be created.",
  session: "The chat could not be created.",
  worker: "The worker could not be checked.",
  files: "The files could not be uploaded.",
  send: "The message could not be sent.",
};

// ---------------------------------------------------------------------------
// Storage

function parseNewProject(value: unknown): NewChatProjectCreation | undefined {
  const v = value as Record<string, unknown> | null | undefined;
  if (!v || typeof v !== "object") return undefined;
  const known = {
    ...(v.requested === true ? { requested: true as const } : {}),
    ...(typeof v.projectId === "string" && v.projectId ? { projectId: v.projectId } : {}),
  };
  if (v.source === "none") return { source: "none", ...known };
  const provider = gitProviderIdSchema.safeParse(v.provider);
  if (v.source === "repository" && provider.success && typeof v.repositoryId === "string" && v.repositoryId && typeof v.name === "string")
    return { source: "repository", provider: provider.data, repositoryId: v.repositoryId, name: v.name, ...known };
  return undefined;
}

function parseEntry(value: unknown): NewChatQueueEntry | null {
  const v = value as Record<string, unknown> | null;
  if (!v || typeof v !== "object") return null;
  // A workspace chat's entry has no project (null), and so no branch, new branch, new project or launch.
  const workspace = v.project === null;
  const project = v.project as Record<string, unknown> | null | undefined;
  const steps = ["project", "branch", "session", "worker", "files", "send", "done"];
  if (
    typeof v.id !== "string" || (v.kind !== "send" && v.kind !== "draft" && v.kind !== "empty") || typeof v.createdAt !== "string" || typeof v.message !== "string" ||
    !Array.isArray(v.files) || (!workspace && (!project || typeof project.id !== "string" || typeof project.slug !== "string")) || typeof v.branchName !== "string" ||
    typeof v.workerLabel !== "string" || !steps.includes(v.step as string) || !["pending", "failed", "done"].includes(v.status as string)
  )
    return null;
  if (workspace && (v.step === "project" || v.step === "branch" || v.branchName)) return null;
  // Only a new project's entry is without its project and branch, and only until its project step is done.
  const newProject = workspace ? undefined : parseNewProject(v.newProject);
  if (!workspace && (v.step === "project" ? !newProject : !project?.id || !v.branchName)) return null;
  const newBranch = workspace ? undefined : (v.newBranch as Record<string, unknown> | undefined);
  const source = newBranch?.source as Record<string, unknown> | undefined;
  const connection = modelConnectionOf(v.connection);
  const attachments = messageAttachmentsSchema.safeParse(v.attachments);
  const launch = workspace ? null : chatLaunchOf(v.launch);
  return {
    id: v.id,
    kind: v.kind,
    createdAt: v.createdAt,
    message: v.message,
    files: v.files as StoredDraftFileMeta[],
    ...(v.filesInMemory === true ? { filesInMemory: true } : {}),
    project: project ? { id: project.id as string, slug: project.slug as string, ...(typeof project.team === "string" && project.team ? { team: project.team } : {}) } : null,
    branchName: v.branchName,
    ...(newProject ? { newProject } : {}),
    ...(newBranch && source && (source.type === "worktree" || source.type === "remote") && typeof source.branchName === "string" &&
    isProjectWorktreeWorkingTreeMode(newBranch.workingTree) && typeof newBranch.requestId === "string"
      ? {
          newBranch: {
            source: {
              type: source.type,
              branchName: source.branchName,
              ...(source.type === "remote" && typeof source.pullRequest === "number" && Number.isSafeInteger(source.pullRequest) && source.pullRequest > 0 ? { pullRequest: source.pullRequest } : {}),
            },
            workingTree: newBranch.workingTree,
            requestId: newBranch.requestId,
            ...(newBranch.trust === "fork" ? { trust: "fork" as const } : {}),
          },
        }
      : {}),
    workerLabel: v.workerLabel,
    ...(typeof v.browserId === "string" && v.browserId ? { browserId: v.browserId } : {}),
    ...(typeof v.folderId === "string" && v.folderId ? { folderId: v.folderId } : {}),
    ...(connection && typeof v.model === "string" ? { connection, model: v.model, ...settledRunOptions(runOptionsOf(v)) } : {}),
    ...(launch ? { launch } : {}),
    step: v.step as NewChatQueueEntry["step"],
    status: v.status as NewChatQueueEntry["status"],
    ...(typeof v.error === "string" ? { error: v.error } : {}),
    ...(v.transfers && typeof v.transfers === "object" ? { transfers: v.transfers as Record<string, string> } : {}),
    ...(attachments.success ? { attachments: attachments.data } : {}),
    ...(typeof v.draftRevision === "number" ? { draftRevision: v.draftRevision } : {}),
    ...(typeof v.finishedAt === "string" ? { finishedAt: v.finishedAt } : {}),
  };
}

/** The stored list; null when this browser's storage can't be read (the page's own list then stands). */
function readStored(): NewChatQueueEntry[] | null {
  try {
    if (typeof localStorage === "undefined") return null;
    const raw = localStorage.getItem(STORAGE_KEY);
    const parsed: unknown = raw ? JSON.parse(raw) : [];
    return Array.isArray(parsed) ? parsed.map(parseEntry).filter((entry): entry is NewChatQueueEntry => entry !== null) : [];
  } catch {
    return null;
  }
}

/** Sent entries stay for a while; the oldest go first. */
function pruned(list: NewChatQueueEntry[]): NewChatQueueEntry[] {
  const now = Date.now();
  const done = list.filter((entry) => entry.status === "done").sort((a, b) => (b.finishedAt ?? "").localeCompare(a.finishedAt ?? ""));
  const keep = new Set(done.filter((entry, index) => index < DONE_KEPT && now - Date.parse(entry.finishedAt ?? entry.createdAt) < DONE_MAX_AGE_MS).map((entry) => entry.id));
  return list.filter((entry) => entry.status !== "done" || keep.has(entry.id));
}

let entries: NewChatQueueEntry[] = pruned(readStored() ?? []);
const live = new Map<string, NewChatQueueLive>();
const listeners = new Set<() => void>();
let snapshot: NewChatQueueSnapshot = { entries, live: new Map(live) };

function emit() {
  snapshot = { entries, live: new Map(live) };
  for (const listener of listeners) listener();
}

/** The current list: as stored (another tab may have written since), else this page's. */
function current(): NewChatQueueEntry[] {
  return readStored() ?? entries;
}

/** Change the current list and store it. */
function write(change: (list: NewChatQueueEntry[]) => NewChatQueueEntry[]) {
  const next = pruned(change(current()));
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
  } catch {
    // Storage full or disabled: this page still shows and works on the entries.
  }
  entries = next;
  emit();
}

function updateEntry(id: string, change: Partial<NewChatQueueEntry>) {
  write((list) => list.map((entry) => (entry.id === id ? { ...entry, ...change } : entry)));
}

function entryOf(id: string): NewChatQueueEntry | undefined {
  return current().find((entry) => entry.id === id);
}

function setLive(id: string, value: NewChatQueueLive | null) {
  if (value) live.set(id, value);
  else live.delete(id);
  emit();
}

if (typeof window !== "undefined") {
  window.addEventListener("storage", (event) => {
    if (event.key !== STORAGE_KEY) return;
    entries = pruned(readStored() ?? entries);
    emit();
  });
}

export function subscribeNewChatQueue(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export function newChatQueueSnapshot(): NewChatQueueSnapshot {
  return snapshot;
}

// ---------------------------------------------------------------------------
// Working on entries

/** Files that could not be stored in OPFS, kept for as long as this page lives. */
const memoryFiles = new Map<string, readonly PendingFile[]>();
const controllers = new Map<string, AbortController>();

function sleep(ms: number, signal: AbortSignal): Promise<void> {
  return new Promise((resolve, reject) => {
    if (signal.aborted) return reject(signal.reason);
    const timer = setTimeout(() => {
      signal.removeEventListener("abort", abort);
      resolve();
    }, ms);
    const abort = () => {
      clearTimeout(timer);
      reject(signal.reason);
    };
    signal.addEventListener("abort", abort, { once: true });
  });
}

class StepError extends Error {}

/** Polls survive a few failed requests in a row (a network blip, a deploy) before the step fails. */
const POLL_FAILURES_TOLERATED = 10;

async function poll<T>(request: () => Promise<T>, failures: { count: number }): Promise<T | undefined> {
  try {
    const value = await request();
    failures.count = 0;
    return value;
  } catch (error) {
    if (++failures.count > POLL_FAILURES_TOLERATED) throw error;
    return undefined;
  }
}

/** A branch creation whose answer was lost is asked for again this many times
 * in a row before its step fails (the entry's Retry asks again later). */
const BRANCH_ANSWERS_LOST_TOLERATED = 12;

/**
 * Create the entry's new project (the setup checklist's first task) as the
 * new-project page does (createProjectInBackground): each request answers its
 * outcome, a project without a remote once it has its initial commit, one from
 * a provider's repository once the repository is imported, or the refusal with
 * its reason. Before it asks, the entry records that an answer is outstanding
 * (`requested`), so a retry after a lost answer or a reload looks for the
 * project that attempt may have made (the account's project of that name:
 * without a remote, one without a remote; from a repository, one of the same
 * repository) instead of being refused the name; a refusal clears it. The
 * project is kept once it is known, so a retry only finishes what is left,
 * such as an import or a first commit refused after the project was made. An
 * import that outlasts its request goes on in the background: the step
 * follows it to its end, and the entry shows where it is meanwhile
 * (useImportProgressText), until the import ends or the entry is removed.
 */
async function createProject(entry: NewChatQueueEntry, signal: AbortSignal): Promise<Partial<NewChatQueueEntry>> {
  const creation = entry.newProject;
  if (!creation || !entry.project) throw new StepError(STEP_FAILURE.project);
  const slug = entry.project.slug;
  const project: NewChatNewProject =
    creation.source === "none" ? { source: "none" } : { source: "repository", provider: creation.provider, repositoryId: creation.repositoryId, name: creation.name };
  const known = creation.projectId ? { projectId: creation.projectId } : {};
  const input: ProjectCreationInput =
    project.source === "none"
      ? { source: "none", name: slug, slug, ...known }
      : { source: "repository", provider: project.provider, repositoryId: project.repositoryId, name: project.name, slug, ...known };
  const job: ProjectCreationJob = { id: entry.id, input, name: input.name, status: "creating", message: "", ...(creation.requested ? { uncertain: true } : {}) };
  /** What the next attempt needs: whether an attempt's answer is outstanding or was lost, and the project once known. */
  const keep = (uncertain: boolean, projectId: string | undefined) =>
    updateEntry(entry.id, { newProject: { ...project, ...(uncertain ? { requested: true as const } : {}), ...(projectId ? { projectId } : {}) } });
  if (!creation.requested) keep(true, creation.projectId);
  let created: { id: string };
  let kept = creation.projectId;
  try {
    created = await createProjectInBackground(job, {
      ...projectCreationRequests(),
      createRepository: () => Promise.reject(new StepError("The task's project imports an existing repository.")),
      // Following an import stops once the entry is removed.
      pause: async (ms) => {
        await sleep(ms, signal);
        if (!entryOf(entry.id)) throw signal.reason ?? new Error("Removed");
      },
      // The project is known once its creation answered: a reload or a retry while its import goes on finishes what
      // is left of it.
      update: () => {
        const known = job.input.source === "new-repository" ? undefined : job.input.projectId;
        if (!known || known === kept) return;
        kept = known;
        keep(false, known);
      },
    });
  } catch (error) {
    keep(!!job.uncertain, job.input.source === "new-repository" ? undefined : job.input.projectId);
    throw error;
  }
  void queryClient.invalidateQueries({ queryKey: ["getProjects"] });
  if (!job.branchName) {
    // The repository was imported, but reading its default branch failed: a retry reads it again.
    keep(false, created.id);
    throw new StepError(`${slug} was created, but its default branch could not be read. Retry reads it again.`);
  }
  return { step: "session", project: { id: created.id, slug }, branchName: job.branchName, newProject: { ...project, projectId: created.id } };
}

/**
 * Create the new branch. The creation runs in the request and answers with
 * the ready branch, or the refusal with its reason (a taken name, a source
 * that never synchronized, storage that did not answer before anything was
 * created, ...), which fails the step at once. A lost answer (a network
 * error, the edge's 502 or 504 after its 100 s limit, a 503 while the
 * creation is still in progress or continues on a new release) asks again
 * with the entry's requestId: the server continues the same creation and
 * answers its outcome, never creating the branch twice. A branch continued
 * from the remote under its own name that r5d has by then (`branch_exists`:
 * an earlier message's, or added from another page) is used as it is; one of
 * another name (New branch from it…, a fork's pull request) is not: that name
 * may be an unrelated branch's.
 */
async function createBranch(entry: NewChatQueueEntry, signal: AbortSignal): Promise<Partial<NewChatQueueEntry>> {
  const newBranch = entry.newBranch;
  const project = entry.project;
  if (!newBranch || !project) return { step: "session" };
  const body = { requestId: newBranch.requestId, branchName: entry.branchName, source: newBranch.source, workingTree: newBranch.workingTree, ...(newBranch.trust ? { trust: newBranch.trust } : {}) };
  const continued = newBranch.source.type === "remote" && newBranch.source.branchName === entry.branchName && !newBranch.source.pullRequest;
  for (let lost = 0; ; ) {
    try {
      const created = await client.createProjectBranch({ params: { projectId: project.id }, body });
      // `queued` answers only a request that asked to wait; the web UI never does.
      if (created.status !== 200) throw new StepError(`${STEP_FAILURE.branch} ${created.payload.message}`);
      break;
    } catch (error) {
      if (continued && apiErrorCode(error) === "branch_exists") break;
      if (error instanceof StepError || !requestOutcomeUnknown(error) || ++lost > BRANCH_ANSWERS_LOST_TOLERATED) throw error;
      // The creation goes on (it outlasted the request's wait): the entry shows its step, and asking again
      // waits for it. Any other lost answer says so.
      const goesOn = operationGoesOn(error);
      setLive(entry.id, goesOn ? { running: true } : { running: true, waiting: `Creating ${entry.branchName}: no answer yet (${lostAnswerReason(error)}). Asking again…` });
      await sleep(goesOn ? 1_000 : Math.min(10_000, 1_000 * 2 ** (lost - 1)), signal);
      if (!entryOf(entry.id)) throw signal.reason ?? new Error("Removed");
    }
  }
  setLive(entry.id, { running: true });
  void queryClient.invalidateQueries({ queryKey: ["getProjectBranches", project.id] });
  return { step: "session" };
}

/** What an entry becomes once nothing is left of it: its message sent or saved, or its empty chat created. */
const finished = (): Partial<NewChatQueueEntry> => ({ step: "done", status: "done", finishedAt: new Date().toISOString() });

/** Create the chat under the entry's id, on its branch, which exists by now, or in the account's workspace for a
 * workspace chat; repeating it finds the same chat. A launch's chat is created with the link's work items and share, or
 * without the share, which a line says, when its team shares as many sessions as it can without the Team plan.
 * An empty chat is done then. */
async function createSession(entry: NewChatQueueEntry): Promise<Partial<NewChatQueueEntry>> {
  const choices = {
    id: entry.id,
    ...(entry.workerLabel ? { workerLabel: entry.workerLabel } : {}),
    ...(entry.browserId ? { browserId: entry.browserId } : {}),
    ...(entry.folderId ? { folderId: entry.folderId } : {}),
    ...(entry.kind === "empty" ? {} : { startsWith: entry.kind === "draft" ? ("draft" as const) : ("message" as const) }),
  };
  if (entry.project) {
    const created = await client.createProjectSession({
      params: { id: entry.project.id },
      body: { ...choices, branchName: entry.branchName, ...(entry.launch ? { launch: entry.launch } : {}) },
    });
    // It stays until it's dismissed: whoever launched the chat counts on the team reading along.
    if (created.payload.notShared) toast.error(created.payload.notShared);
    void queryClient.invalidateQueries({ queryKey: ["getProjectChats", entry.project.id] });
  } else {
    await client.createWorkspaceSession({ body: choices });
    void queryClient.invalidateQueries({ queryKey: ["getWorkspaceSessions"] });
  }
  void queryClient.invalidateQueries({ queryKey: ["getRecentChats"] });
  return entry.kind === "empty" ? finished() : { step: "worker" };
}

/** Wait until the worker is connected and ready: uploads and the agent need it. */
async function waitForWorker(entry: NewChatQueueEntry, signal: AbortSignal): Promise<Partial<NewChatQueueEntry>> {
  const failures = { count: 0 };
  const team = entry.project?.team;
  const owner = team ? teamAccountApi(team).client : client;
  for (;;) {
    const response = await poll(() => owner.getUserWorkers({}), failures);
    if (response) {
      const worker = promptWorkers(response.payload, "now").find((candidate) => candidate.label === entry.workerLabel);
      if (!worker) throw new StepError(`Worker '${entry.workerLabel}' is ${team ? "no longer one of the team's" : "not enrolled in your account any more"}. Remove this message and send it again on another worker.`);
      if (worker.live && worker.liveness !== "stale" && !worker.updateRequired && !worker.notTakingWork) break;
      setLive(entry.id, {
        running: true,
        waiting: worker.updateRequired
          ? `Worker '${worker.label}' needs an update (${worker.updateRequired}). This continues once it is updated.`
          : worker.live && worker.notTakingWork
            ? `Worker '${worker.label}' is connected but takes no work (${worker.notTakingWork.reasonText}). This continues once it takes work again.`
            : `Worker '${worker.label}': ${workerStatusText(worker)}. This continues when it is connected.`,
      });
    } else {
      setLive(entry.id, { running: true, waiting: `Can't reach ${PRODUCT_NAME} to check the worker. Trying again…` });
    }
    await sleep(3000, signal);
    if (!entryOf(entry.id)) throw signal.reason ?? new Error("Removed");
  }
  setLive(entry.id, { running: true });
  return { step: entry.files.length ? "files" : "send" };
}

/** A Map that stores every new transfer id with the entry before the upload uses it. */
class EntryTransfers extends Map<string, string> {
  constructor(private readonly id: string, initial: Record<string, string> | undefined) {
    super(Object.entries(initial ?? {}));
  }
  override set(key: string, value: string): this {
    const known = this.get(key) === value;
    super.set(key, value);
    if (!known && this.id) updateEntry(this.id, { transfers: Object.fromEntries(this) });
    return this;
  }
}

async function uploadFiles(entry: NewChatQueueEntry, signal: AbortSignal): Promise<Partial<NewChatQueueEntry>> {
  if (!entry.files.length) return { step: "send", attachments: [] };
  let files = memoryFiles.get(entry.id);
  let restored: PendingFile[] = [];
  if (!files) {
    const read = await readDraftFiles(fileScope(entry.id), entry.files);
    restored = read.files;
    if (read.missingDraftIds.length) {
      revokePendingFilePreviews(restored);
      throw new StepError(
        entry.filesInMemory
          ? "Its files were kept only in the page that queued it, which was closed or reloaded. Remove this message and attach them again."
          : "Its files are no longer stored in this browser. Remove this message and attach them again.",
      );
    }
    files = restored;
  }
  try {
    const { attachments, inText } = await uploadArtifactFiles(entry.id, files, {
      signal,
      transfers: new EntryTransfers(entry.id, entry.transfers),
      onProgress: (progress) => setLive(entry.id, { running: true, progress }),
      // Nothing has written to a chat's folder before its first message.
      folder: { workerLabel: entry.workerLabel, filenames: [] },
    });
    return { step: "send", attachments, message: inText(entry.message) };
  } finally {
    revokePendingFilePreviews(restored);
  }
}

async function draftRequest(sessionId: string, path: "/draft" | "/draft/send", method: "PUT" | "POST", body: SaveSessionDraft | SendSessionDraft) {
  const response = await fetch(`/api/sessions/${encodeURIComponent(sessionId)}${path}`, {
    method,
    credentials: "same-origin",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(body),
  });
  const result = await response.json().catch(() => null);
  if (!response.ok)
    throw Object.assign(new StepError(typeof result?.error === "string" ? result.error : `${STEP_FAILURE.send} (${response.status})`), { status: response.status });
  return result as { drafts?: Array<{ id?: string; revision?: number }> | null } | null;
}

/**
 * Save the message as one of the chat's drafts, then send exactly that draft. Once
 * saved, the message also waits in the chat on every device; sending removes
 * the draft in the transaction that accepts the message. Sending again under
 * the same identity returns the receipt of a send whose response was lost.
 */
async function sendMessage(entry: NewChatQueueEntry): Promise<Partial<NewChatQueueEntry>> {
  let revision = entry.draftRevision;
  if (revision === undefined) {
    try {
      const saved = await draftRequest(entry.id, "/draft", "PUT", {
        id: entry.id,
        expectedRevision: null,
        message: entry.message,
        attachments: entry.attachments ?? [],
        context: messageModelFields(entry),
        workerLabel: null,
      });
      revision = saved?.drafts?.find((draft) => draft.id === entry.id)?.revision ?? 1;
      updateEntry(entry.id, { draftRevision: revision });
    } catch (error) {
      // A draft that is already gone may have been sent, by this entry (its
      // response lost) or from the chat: sending it again under its identity
      // returns that receipt, and refuses otherwise.
      if (entry.kind !== "send" || (error as { status?: number }).status !== 409) throw error;
      try {
        await draftRequest(entry.id, "/draft/send", "POST", { id: entry.id, revision: 1 });
      } catch {
        throw error;
      }
      return finished();
    }
  }
  if (entry.kind === "send") await draftRequest(entry.id, "/draft/send", "POST", { id: entry.id, revision });
  return finished();
}

/** How long a request without an answer waits before its entry shows it as failed: longer than a page that goes away
 * lives on. */
const LEAVING_PAGE_MS = 1_000;

async function work(id: string, controller: AbortController) {
  const { signal } = controller;
  setLive(id, { running: true });
  let step: NewChatQueueStep | null = null;
  try {
    for (;;) {
      const entry = entryOf(id);
      if (!entry || entry.status !== "pending" || entry.step === "done") return;
      step = entry.step;
      const change =
        entry.step === "project" ? await createProject(entry, signal)
        : entry.step === "branch" ? await createBranch(entry, signal)
        : entry.step === "session" ? await createSession(entry)
        : entry.step === "worker" ? await waitForWorker(entry, signal)
        : entry.step === "files" ? await uploadFiles(entry, signal)
        : await sendMessage(entry);
      if (signal.aborted || !entryOf(id)) return;
      updateEntry(id, change);
      if (change.status === "done") {
        memoryFiles.delete(id);
        await clearDraftFiles(fileScope(id));
        void queryClient.invalidateQueries({ queryKey: ["getRecentChats"] });
        return;
      }
    }
  } catch (error) {
    // A page that goes away (a reload, a closed tab) cuts its request off, which fails like a lost connection. The page
    // is gone before this wait ends, so its entry stays pending, and the next page continues it.
    if (!(error instanceof StepError) && requestOutcomeUnknown(error)) await sleep(LEAVING_PAGE_MS, signal).catch(() => undefined);
    if (signal.aborted || !entryOf(id)) return;
    // A new project exists by now when its import or its first commit is what was refused: its creation didn't fail.
    const made = step === "project" && !!entryOf(id)?.newProject?.projectId;
    const fallback = made ? "The project isn't ready yet." : step ? STEP_FAILURE[step] : "Something went wrong.";
    // A step's own explanation stands alone; a server's or a network's reason follows what failed.
    const reason = error instanceof StepError ? null : apiErrorMessage(error, "");
    updateEntry(id, { status: "failed", error: error instanceof StepError ? error.message : reason ? `${fallback} ${reason}` : fallback });
  } finally {
    controllers.delete(id);
    setLive(id, null);
  }
}

/** Work on an entry in this tab, unless this or another tab already does. */
function run(id: string) {
  if (controllers.has(id)) return;
  const controller = new AbortController();
  controllers.set(id, controller);
  const locks = typeof navigator !== "undefined" ? navigator.locks : undefined;
  if (!locks?.request) {
    void work(id, controller);
    return;
  }
  void locks
    .request(`${LOCK_PREFIX}${id}`, { ifAvailable: true }, async (lock) => {
      if (!lock) {
        // Another tab works on it; this one shows its progress.
        controllers.delete(id);
        return;
      }
      await work(id, controller);
    })
    .catch(() => controllers.delete(id));
}

/**
 * Queue a New Chat message: store its files with the entry, record the entry
 * and start working on it. Resolves with the entry's id once it is stored, so
 * the composer can clear; the steps continue in the background.
 */
export async function enqueueNewChat(submission: NewChatSubmission, destination: NewChatDestination): Promise<string> {
  const id = crypto.randomUUID();
  let filesInMemory = false;
  for (const file of submission.files) {
    if (!(await writeDraftFile(fileScope(id), file.draftId, file.file))) filesInMemory = true;
  }
  if (filesInMemory) memoryFiles.set(id, submission.files.map((file) => ({ ...file, previewUrl: undefined })));
  // A new project's entry knows its project by name only, and its branch once the project exists; a workspace chat's
  // has neither.
  const where: Pick<NewChatQueueEntry, "project" | "branchName" | "newProject" | "newBranch" | "launch" | "step"> =
    "workspace" in destination
      ? { project: null, branchName: "", step: "session" }
      : "newProject" in destination
        ? { project: { id: "", slug: destination.project.slug }, branchName: "", newProject: destination.newProject, step: "project" }
        : {
            project: destination.project,
            branchName: destination.branchName,
            ...(destination.newBranch ? { newBranch: { ...destination.newBranch, requestId: crypto.randomUUID() } } : {}),
            ...(destination.launch ? { launch: destination.launch } : {}),
            step: destination.newBranch ? "branch" : "session",
          };
  const entry: NewChatQueueEntry = {
    id,
    kind: submission.kind,
    createdAt: new Date().toISOString(),
    message: submission.message,
    files: submission.files.map(toStoredDraftFileMeta),
    ...(filesInMemory ? { filesInMemory: true } : {}),
    ...where,
    workerLabel: submission.workerLabel,
    ...(submission.browserId ? { browserId: submission.browserId } : {}),
    ...(submission.folderId ? { folderId: submission.folderId } : {}),
    ...messageModelFields(submission),
    status: "pending",
  };
  write((list) => [...list, entry]);
  run(id);
  return id;
}

export function retryNewChatEntry(id: string) {
  const entry = entryOf(id);
  if (!entry || entry.status !== "failed") return;
  updateEntry(id, { status: "pending", error: undefined });
  run(id);
}

/** Remove an entry and the files it kept. What it already created (a branch, a chat, its draft) stays. */
export async function removeNewChatEntry(id: string) {
  controllers.get(id)?.abort(new DOMException("Removed from the queue", "AbortError"));
  write((list) => list.filter((entry) => entry.id !== id));
  memoryFiles.delete(id);
  await clearDraftFiles(fileScope(id));
}

/**
 * What the server's list of the chats the user started (started-chats.ts), asked for at `askedAt`, says of the messages
 * sent before (`shown`: each chat's title there): the entry of a chat it doesn't show goes. The chat was deleted or
 * dismissed, on this device or another, or newer ones pushed it out. The others keep the title alone, so this browser
 * holds nothing more of a message that is deleted later. An entry still on its way stays as it is: its message was never
 * sent, and once its chat or project is gone its next step fails with the server's reason.
 */
export function settleSentNewChats(shown: ReadonlyMap<string, string>, askedAt: number) {
  const settled = (entry: NewChatQueueEntry): NewChatQueueEntry | null => {
    if (entry.status !== "done" || Date.parse(entry.finishedAt ?? entry.createdAt) >= askedAt) return entry;
    const title = shown.get(entry.id);
    if (title === undefined) return null;
    return entry.message === title && !entry.files.length ? entry : { ...entry, message: title, files: [] };
  };
  if (current().some((entry) => settled(entry) !== entry)) write((list) => list.map(settled).filter((entry) => entry !== null));
}

/** The first message of a chat was deleted from it: the sent entry that shows it goes. Its id is the message's. */
export function forgetNewChatMessage(id: string) {
  const shows = (entry: NewChatQueueEntry) => entry.id === id && entry.status === "done";
  if (current().some(shows)) write((list) => list.filter((entry) => !shows(entry)));
}

/** Whether a failed entry can go back to New Chat's drafts: its project exists (or it is a workspace chat's, which has
 * none), and its chat does not yet. An empty chat's has nothing to go back with. */
export function canMoveNewChatEntryToDrafts(entry: NewChatQueueEntry): boolean {
  if (entry.status !== "failed" || entry.kind === "empty") return false;
  if (!entry.project) return entry.step === "session";
  return !!entry.project.id && !!entry.branchName && (entry.step === "branch" || entry.step === "session");
}

/** Where a moved entry's draft goes: its branch, or the new branch it was to create (from its source branch, when
 * that is one of the project's; New Chat selects the primary branch otherwise), with a launch's work items and share;
 * a workspace chat's goes to no project again. An entry that failed after its new branch was created goes to that
 * branch. */
function draftTargetOf(entry: NewChatQueueEntry): ChatDraftTarget {
  if (!entry.project) return { workspace: true };
  const newBranch = entry.step === "branch" ? entry.newBranch : undefined;
  const launch = entry.launch ? { launch: entry.launch } : {};
  if (!newBranch) return { projectId: entry.project.id, branchName: entry.branchName, ...launch };
  return {
    projectId: entry.project.id,
    branchName: newBranch.source.type === "worktree" ? newBranch.source.branchName : "",
    newBranch: { branchName: entry.branchName, source: newBranch.source, workingTree: newBranch.workingTree, ...(newBranch.trust ? { trust: newBranch.trust } : {}) },
    ...launch,
  };
}

/**
 * Move a message the queue could not start back to New Chat's drafts:
 * a draft of its own in this browser with the message's text, files, model
 * and context, written for its project and branch, or the new branch it was
 * to create (a workspace chat's for no project again), and with a launch's
 * work items and share; the entry then leaves
 * the queue. Only for a failed entry whose chat does not exist yet
 * (`canMoveNewChatEntryToDrafts`). Resolves with the draft's id, which New Chat
 * opens with the entry's worker and browser; rejects, keeping the entry, when
 * this browser would not store the draft.
 */
export async function moveNewChatEntryToDrafts(id: string): Promise<string> {
  const entry = entryOf(id);
  if (!entry || !canMoveNewChatEntryToDrafts(entry)) throw new Error("This message can no longer go back to your drafts.");
  const draftId = createNewChatDraftId();
  const scope: DraftScope = { kind: "chat", projectId: NEW_CHAT_DRAFT_SCOPE, sessionId: draftId };
  // Its files go with it, from this browser's storage (or this page, which kept those it couldn't store); a file
  // that is gone stays named in the text only.
  const kept = memoryFiles.get(id);
  const restored = kept ? null : await readDraftFiles(fileScope(id), entry.files);
  const files: StoredDraftFileMeta[] = [];
  try {
    for (const file of kept ?? restored?.files ?? []) if (await writeDraftFile(scope, file.draftId, file.file)) files.push(toStoredDraftFileMeta(file));
  } finally {
    if (restored) revokePendingFilePreviews(restored.files);
  }
  const stored = saveChatDraft(NEW_CHAT_DRAFT_SCOPE, draftId, {
    message: entry.message,
    pendingFiles: files,
    ...messageModelFields(entry),
    target: draftTargetOf(entry),
  });
  if (!stored || isChatDraftUnsaved(NEW_CHAT_DRAFT_SCOPE, draftId)) {
    clearChatDraft(NEW_CHAT_DRAFT_SCOPE, draftId);
    await clearDraftFiles(scope);
    throw new Error(
      stored
        ? "This browser would not store the draft (its storage is full or turned off). Copy the message instead."
        : "Nothing of this message is left to move: its files are no longer stored in this browser.",
    );
  }
  await removeNewChatEntry(id);
  return draftId;
}

/** Pick up the entries that wait for work: after a reload, or ones a closed tab left. */
export function resumeNewChatQueue() {
  for (const entry of current()) if (entry.status === "pending") run(entry.id);
}

/** The new branches queued entries are about to create, so New Chat suggests other names. */
export function queuedNewBranchNames(projectId: string): string[] {
  return snapshot.entries.filter((entry) => entry.project?.id === projectId && entry.newBranch && entry.status !== "done").map((entry) => entry.branchName);
}
