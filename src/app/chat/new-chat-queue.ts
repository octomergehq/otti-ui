/**
 * New Chat's first-message queue.
 * Submitting in New Chat hands the message to an entry here and clears the
 * composer for the next chat. An entry holds everything its chat needs,
 * fixed at submission: the text, the files (kept in this browser's OPFS until
 * they are uploaded), the project and branch (or the new branch to create and
 * its source, or no project at all: a workspace chat), the worker, the model,
 * what the context leaves out and, for a launch link's message (the launch
 * dialog), the link's work items and share. An empty chat's entry (New Chat's
 * Create empty chat) holds only where the chat goes, its worker and its
 * browser. An entry then works through its steps:
 *
 *   branch   create the new branch (an existing branch skips this)
 *   session  create the chat, under the entry's id, on the branch that now
 *            exists (with a launch's work items and share), or in the
 *            account's workspace for a workspace chat. The chat has the
 *            message from then on, as its draft. Nothing more is needed for
 *            a message without files, which the same request sends, for a
 *            draft without files, and for an empty chat
 *   worker   wait until the chat's worker is connected and ready
 *   files    upload the files to the chat (none: skipped)
 *   send     save the chat's draft with its files, then send it; a Save
 *            draft entry stops once it is saved
 *
 * It works outside the page that queued the message: another page of the app
 * stops nothing. A tab that is closed does, and a phone that puts the page to
 * sleep, and the next page or the page's return goes on where that stopped.
 *
 * Every step is idempotent under the entry's identities: the branch request
 * id, the entry id (the chat's id, the draft's and the message's) and the
 * upload transfer ids kept with the entry. A retry after a failure, a lost
 * response or a reload therefore reconciles instead of creating anything
 * twice. So a step without an answer is tried again by itself, for as long as
 * the page lives and a while has not passed in vain. A step the server
 * refuses leaves the entry failed there, with its content, until it is retried
 * or removed.
 *
 * The server knows how far the message is (`tellArriving`): while its files
 * are being uploaded every list of chats says so and the chat can't be
 * deleted, and once this browser stopped they say that the message isn't sent.
 * It waits in the chat then, on every device, and somebody may send it from
 * there, change it or discard it. The entry ends once the server says so, and
 * on no other sign, since its files may be nowhere else: a draft that somebody
 * saved still gets the files it lacks from here (`lacking`).
 *
 * Entries live in localStorage, one list per browser: a Web Lock lets one tab
 * work on an entry at a time, and the other tabs follow it through storage
 * events.
 */
import { HTTPError, isErrorResponse } from "@richie-rpc/client";
import { client, queryClient, teamAccountApi } from "@/api/client";
import { toast } from "@/components/ui/toast";
import { apiErrorCode, apiErrorMessage } from "@/api/api-error";
import { lostAnswerReason, operationGoesOn, requestOutcomeUnknown } from "@/api/request-outcome";
import { holdReload } from "@/platform-lib/frontend-release";
import type { MessageAttachment } from "../../../shared/message-attachments";
import { MESSAGE_FILES_MAX, messageAttachmentsSchema } from "../../../shared/message-attachments";
import { modelConnectionOf, type ContextSelection, type ModelConnectionRef } from "../../../shared/model-selection";
import { runOptionsOf, settledRunOptions, type ModelRunOptions } from "@ricsam/r5d-api/model-options";
import { isProjectWorktreeWorkingTreeMode, type ProjectWorktreeWorkingTreeMode } from "../../../shared/project-worktree";
import { ARRIVING_RENEW_MS, type DiscardSessionDraft, type DraftArrivingAnswer, type FirstMessage, type FirstMessageEnd, type FirstMessageOutcome, type MarkDraftArriving, type SaveSessionDraft, type SendSessionDraft } from "../../../shared/session-draft";
import { deleteChat, isChatDeletedHere, subscribeGoneChats } from "./deleted-chats";
import { clearChatDraft, clearDraftFiles, isChatDraftUnsaved, readDraftFiles, saveChatDraft, writeDraftFile, type ChatDraftTarget, type DraftScope } from "./draft-storage";
import { createNewChatDraftId, NEW_CHAT_DRAFT_SCOPE } from "./new-chat-drafts";
import { chatLaunchOf, type ChatLaunch } from "./chat-launch";
import { revokePendingFilePreviews, toStoredDraftFileMeta, type PendingFile, type StoredDraftFileMeta } from "./pending-files";
import { messageModelFields } from "./model-selection";
import { uploadArtifactFiles, type ArtifactUploadProgress } from "./use-artifact-upload";
import { promptWorkers, workerStatusText } from "./worker-selection";
import { PRODUCT_NAME } from "@/app/product-name";

export type NewChatQueueStep = "branch" | "session" | "worker" | "files" | "send";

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
  /** This browser doesn't have the files any more: a retry would find none. */
  filesLost?: boolean;
  /** The chat's project. Null for a workspace chat, which is in no project: its entry has no branch either (`branchName`
   * ""). `team`: the slug of the team whose own project it is, on whose workers the chat runs. */
  project: { id: string; slug: string; team?: string } | null;
  /** The branch the chat starts on; "" for a workspace chat. */
  branchName: string;
  newBranch?: NewChatNewBranch;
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
  /** The revision of the chat's draft, once the chat exists. */
  draftRevision?: number;
  /** The server has the draft as a message that this browser brings: it hears how far that is. */
  arriving?: boolean;
  /** Somebody has saved the message as a draft of theirs meanwhile: this browser sends it no more, and only uploads the
   * files that the draft still lacks, by these names. */
  lacking?: string[];
  /** The chat's draft has its files too: nothing is left but to send it. */
  complete?: boolean;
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
 * items and share for a launch's message, or no project at all: a workspace chat. */
export type NewChatDestination =
  | { project: { id: string; slug: string; team?: string }; branchName: string; newBranch?: Omit<NewChatNewBranch, "requestId">; launch?: ChatLaunch }
  | { workspace: true };

/** What only this tab knows about an entry it works on. */
export type NewChatQueueLive = { running: boolean; waiting?: string; progress?: ArtifactUploadProgress | null };

export type NewChatQueueSnapshot = { entries: readonly NewChatQueueEntry[]; live: ReadonlyMap<string, NewChatQueueLive> };

const STORAGE_KEY = "r5d:new-chat-queue:v1";
const LOCK_PREFIX = "r5d:new-chat-queue:";
/** Sent entries kept, newest first, for the launch dialog, which shows what it started. */
const DONE_KEPT = 8;
const DONE_MAX_AGE_MS = 7 * 24 * 60 * 60 * 1000;
const fileScope = (id: string): DraftScope => ({ kind: "chat", projectId: "new-chat-queue", sessionId: id });

const STEP_FAILURE: Record<NewChatQueueStep, string> = {
  branch: "The branch could not be created.",
  session: "The chat could not be created.",
  worker: "The worker could not be checked.",
  files: "The files could not be uploaded.",
  send: "The message could not be sent.",
};

// ---------------------------------------------------------------------------
// Storage

function parseEntry(value: unknown): NewChatQueueEntry | null {
  const v = value as Record<string, unknown> | null;
  if (!v || typeof v !== "object") return null;
  // A workspace chat's entry has no project (null), and so no branch, new branch or launch.
  const workspace = v.project === null;
  const project = v.project as Record<string, unknown> | null | undefined;
  const steps = ["branch", "session", "worker", "files", "send", "done"];
  if (
    typeof v.id !== "string" || (v.kind !== "send" && v.kind !== "draft" && v.kind !== "empty") || typeof v.createdAt !== "string" || typeof v.message !== "string" ||
    !Array.isArray(v.files) || (!workspace && (!project || typeof project.id !== "string" || typeof project.slug !== "string")) || typeof v.branchName !== "string" ||
    typeof v.workerLabel !== "string" || !steps.includes(v.step as string) || !["pending", "failed", "done"].includes(v.status as string)
  )
    return null;
  if (workspace ? v.step === "branch" || v.branchName : !project?.id || !v.branchName) return null;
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
    ...(v.filesLost === true ? { filesLost: true } : {}),
    project: project ? { id: project.id as string, slug: project.slug as string, ...(typeof project.team === "string" && project.team ? { team: project.team } : {}) } : null,
    branchName: v.branchName,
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
    ...(v.arriving === true ? { arriving: true } : {}),
    ...(Array.isArray(v.lacking) ? { lacking: v.lacking.map(String) } : {}),
    ...(v.complete === true ? { complete: true } : {}),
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
    if (event.key === TAKEN_BACK_KEY) refreshLists();
    if (event.key !== STORAGE_KEY) return;
    const before = entries;
    entries = pruned(readStored() ?? entries);
    emit();
    // Another tab took a message back, and deleted its chat before that.
    if (before.some((entry) => entry.status !== "done" && !entries.some(({ id }) => id === entry.id))) refreshLists();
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

/** Files that could not be stored in OPFS, kept for as long as this page lives: a new release doesn't reload it meanwhile. */
const memoryFiles = new Map<string, readonly PendingFile[]>();
const memoryHolds = new Map<string, () => void>();
function keepInMemory(id: string, files: readonly PendingFile[]) {
  memoryFiles.set(id, files);
  memoryHolds.set(id, holdReload("unsaved"));
}
function dropFromMemory(id: string) {
  memoryFiles.delete(id);
  memoryHolds.get(id)?.();
  memoryHolds.delete(id);
}
const controllers = new Map<string, AbortController>();
/** Entries that this tab takes back now: nothing goes on with them meanwhile. */
const cancelling = new Set<string>();
/** Entries whose message is open in its chat's message box: they wait as long as for a worker. */
const held = new Set<string>();
/** The work of this tab on its entries, each until it ends. */
const works = new Map<string, Promise<void>>();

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

/** A step that is over: its message says why. `status`: the server refused it. */
class StepError extends Error {
  constructor(
    message: string,
    readonly status?: number,
  ) {
    super(message);
  }
}
/** The server says that the message is no longer this browser's to bring, and what became of it. */
class Ended extends Error {
  constructor(readonly end: FirstMessageEnd) {
    super(end.state);
  }
}

/** Whether a step failed without the server's word on it: no connection, a phone that put the page to sleep, a server
 * that restarts. Asked again, it goes on where it was. */
function withoutAnswer(error: unknown): boolean {
  if (isErrorResponse(error) || error instanceof HTTPError) return requestOutcomeUnknown(error);
  const status = (error as { status?: unknown } | null)?.status;
  return typeof status === "number" ? status >= 500 || status === 408 || status === 429 : unreachable(error);
}
/** The names of what `fetch` fails with where there is no connection, or it was cut off, and of what reading an answer
 * does that isn't the server's, such as a proxy's page: Safari's is a DOMException, the others' an error of the language. */
const LOST_ANSWERS: ReadonlySet<string> = new Set(["TypeError", "AbortError", "NetworkError", "TimeoutError", "SyntaxError"]);
/** Whether nobody answered. The error's own words are the browser's then. */
const unreachable = (error: unknown): boolean => error instanceof Error && LOST_ANSWERS.has(error.name);

/** Whether the browser couldn't read a file. Safari loses the files that a page has open once its network process ends, as
 * it may on a phone that was put away: what is stored is read anew at the next try. */
const unreadable = (error: unknown) => error instanceof DOMException && (error.name === "NotReadableError" || error.name === "NotFoundError");

/** How often in a row a step is tried without an answer before it fails, while the browser says that it is online: some
 * 20 minutes. */
const TRIES_WITHOUT_ANSWER = 40;
/** And how often while a file can't be read: half a minute. */
const TRIES_UNREADABLE = 5;
const triesFor = (error: unknown) => (unreadable(error) ? TRIES_UNREADABLE : withoutAnswer(error) ? TRIES_WITHOUT_ANSWER : 0);
/** A failure this long after the one before it starts a new row. */
const NEW_ROW_MS = 3 * 60_000;
const RETRY_MAX_MS = 30_000;

/** Waits before a step is tried again, or until the connection or the page is back. */
async function untilNextTry(ms: number, signal: AbortSignal): Promise<void> {
  const woken = new AbortController();
  const wake = () => {
    if (document.visibilityState === "visible" && navigator.onLine) woken.abort();
  };
  const cancel = () => woken.abort();
  window.addEventListener("online", wake);
  document.addEventListener("visibilitychange", wake);
  signal.addEventListener("abort", cancel, { once: true });
  try {
    if (!signal.aborted) await sleep(ms, woken.signal).catch(() => undefined);
  } finally {
    window.removeEventListener("online", wake);
    document.removeEventListener("visibilitychange", wake);
    signal.removeEventListener("abort", cancel);
  }
  signal.throwIfAborted();
}

/** When the server last heard that this tab is at an entry's message. */
const told = new Map<string, number>();

const ARRIVING: DraftArrivingAnswer = { state: "arriving" };
/** Tells the server how far this browser is with an entry's message, for everyone who sees its chat. Answers whether the
 * message is still its to bring. "Not found" is no word on that: a proxy says it while the server restarts, a server that
 * doesn't know the question does, and one that asks for whoever else is signed in here by now. */
async function tellArriving(id: string, state: MarkDraftArriving["state"]): Promise<DraftArrivingAnswer> {
  if (state === "sending") told.set(id, Date.now());
  else told.delete(id);
  const answer = (await draftRequest(id, "/draft/arriving", "POST", { state }).catch((error: { status?: unknown }) => {
    if (error?.status === 404) return null;
    // It didn't hear it: it is told again with the next step.
    told.delete(id);
    throw error;
  })) as DraftArrivingAnswer | null;
  const known = answer?.state === "sent" || answer?.state === "gone" || (answer?.state === "taken" && Array.isArray(answer.missingFiles));
  return known ? answer : ARRIVING;
}
/** Whether an answer ends what an entry does now: one that only uploads the files of somebody's draft goes on with them, to
 * the worker that the draft is for. */
const ends = (entry: NewChatQueueEntry, answer: DraftArrivingAnswer | null): answer is FirstMessageEnd =>
  !!answer && answer.state !== "arriving" &&
  !(answer.state === "taken" && !!entry.lacking && (answer.workerLabel ?? entry.workerLabel) === entry.workerLabel && answer.missingFiles.some((name) => entry.files.some((file) => file.filename === name)));

/** Tells it without waiting for an answer. */
const mentionArriving = (id: string, state: MarkDraftArriving["state"]) => void tellArriving(id, state).catch(() => undefined);

/** Runs a step that uploads while the server hears that this browser is at it, and that its page goes away. The step ends
 * once the message is no longer this browser's to bring. `gotOn`: the step calls it as it gets on, since a hidden tab's
 * timers run late. */
async function whileTelling<T>(entry: NewChatQueueEntry, signal: AbortSignal, step: (signal: AbortSignal, gotOn: () => void) => Promise<T>): Promise<T> {
  if (!entry.arriving) return step(signal, () => undefined);
  const own = new AbortController();
  const cancel = () => own.abort(signal.reason);
  const tell = async () => {
    const answer = await tellArriving(entry.id, "sending").catch(() => null);
    if (ends(entry, answer)) own.abort(new Ended(answer));
  };
  const tellIfDue = async () => {
    if (Date.now() - (told.get(entry.id) ?? 0) >= ARRIVING_RENEW_MS) await tell();
  };
  const leave = () => mentionArriving(entry.id, "leaving");
  // Back from the browser's memory of pages.
  const back = () => void tell();
  signal.addEventListener("abort", cancel, { once: true });
  window.addEventListener("pagehide", leave);
  window.addEventListener("pageshow", back);
  const timer = window.setInterval(() => void tellIfDue(), ARRIVING_RENEW_MS / 4);
  try {
    if (signal.aborted) cancel();
    else await tellIfDue();
    own.signal.throwIfAborted();
    return await step(own.signal, () => void tellIfDue());
  } catch (error) {
    throw own.signal.aborted ? own.signal.reason : error;
  } finally {
    window.clearInterval(timer);
    window.removeEventListener("pagehide", leave);
    window.removeEventListener("pageshow", back);
    signal.removeEventListener("abort", cancel);
  }
}

/** How often a branch creation that outlasts its request is waited for again. */
const BRANCH_WAITS = 12;

/**
 * Create the new branch. The creation runs in the request and answers with
 * the ready branch, or the refusal with its reason (a taken name, a source
 * that never synchronized, storage that did not answer before anything was
 * created, ...), which fails the step at once. One that goes on (it outlasted
 * the request's wait, or continues on a new release) is asked for again with
 * the entry's requestId, and so is one whose answer was lost, as every step's
 * is (`work`): the server continues the same creation and answers its outcome,
 * never creating the branch twice. A branch continued from the remote under
 * its own name that r5d has by then (`branch_exists`: an earlier message's, or
 * added from another page) is used as it is; one of another name (New branch
 * from it…, a fork's pull request) is not: that name may be an unrelated
 * branch's.
 */
async function createBranch(entry: NewChatQueueEntry, signal: AbortSignal): Promise<Partial<NewChatQueueEntry>> {
  const newBranch = entry.newBranch;
  const project = entry.project;
  if (!newBranch || !project) return { step: "session" };
  const body = { requestId: newBranch.requestId, branchName: entry.branchName, source: newBranch.source, workingTree: newBranch.workingTree, ...(newBranch.trust ? { trust: newBranch.trust } : {}) };
  const continued = newBranch.source.type === "remote" && newBranch.source.branchName === entry.branchName && !newBranch.source.pullRequest;
  for (let waits = 0; ; waits++) {
    try {
      const created = await client.createProjectBranch({ params: { projectId: project.id }, body });
      // `queued` answers only a request that asked to wait; the web UI never does.
      if (created.status !== 200) throw new StepError(`${STEP_FAILURE.branch} ${created.payload.message}`);
      break;
    } catch (error) {
      if (continued && apiErrorCode(error) === "branch_exists") break;
      if (error instanceof StepError || !operationGoesOn(error)) throw error;
      if (waits >= BRANCH_WAITS) throw new StepError(`${STEP_FAILURE.branch} ${lostAnswerReason(error)}.`);
      await sleep(1_000, signal);
    }
  }
  void queryClient.invalidateQueries({ queryKey: ["getProjectBranches", project.id] });
  return { step: "session" };
}

/** What an entry becomes once nothing is left of it: its message sent or saved, or its empty chat created. */
const finished = (): Partial<NewChatQueueEntry> => ({ step: "done", status: "done", finishedAt: new Date().toISOString() });

/** Create the chat under the entry's id, on its branch, which exists by now, or in the account's workspace for a
 * workspace chat; repeating it finds the same chat. A launch's chat is created with the link's work items and share, or
 * without the share, which a line says, when its team shares as many sessions as it can without the Team plan.
 * The chat has the entry's message from the start, as its draft; what is left to do is to upload its files and to send
 * it. */
async function createSession(entry: NewChatQueueEntry): Promise<Partial<NewChatQueueEntry>> {
  // More files than a message takes are the upload's to refuse, with its reason.
  const files = entry.files.slice(0, MESSAGE_FILES_MAX).map((file) => file.filename);
  const message: FirstMessage | null = entry.kind === "empty" ? null : { kind: entry.kind === "draft" ? "draft" : "message", message: entry.message, context: messageModelFields(entry), files };
  const choices = {
    id: entry.id,
    ...(entry.workerLabel ? { workerLabel: entry.workerLabel } : {}),
    ...(entry.browserId ? { browserId: entry.browserId } : {}),
    ...(entry.folderId ? { folderId: entry.folderId } : {}),
    ...(message ? { first: message } : {}),
  };
  let first: FirstMessageOutcome | undefined;
  if (entry.project) {
    const created = await client.createProjectSession({
      params: { id: entry.project.id },
      body: { ...choices, branchName: entry.branchName, ...(entry.launch ? { launch: entry.launch } : {}) },
    });
    first = created.payload.first;
    // It stays until it's dismissed: whoever launched the chat counts on the team reading along.
    if (created.payload.notShared) toast.error(created.payload.notShared);
    void queryClient.invalidateQueries({ queryKey: ["getProjectChats", entry.project.id] });
  } else {
    const created = await client.createWorkspaceSession({ body: choices });
    first = created.payload.first;
    void queryClient.invalidateQueries({ queryKey: ["getWorkspaceSessions"] });
  }
  void queryClient.invalidateQueries({ queryKey: ["getRecentChats"] });
  if (!message || (first?.state === "saved" && entry.kind === "draft" && !entry.files.length)) return finished();
  if (!first) return { step: "worker" };
  if (first.state !== "saved") throw new Ended(first);
  told.set(entry.id, Date.now());
  return { step: "worker", draftRevision: first.revision, arriving: true, ...(entry.files.length ? {} : { complete: true }) };
}

/** The entry's worker as the account has it now, and why it can't take the message yet; null while it can. */
async function workerState(entry: NewChatQueueEntry): Promise<string | null> {
  const team = entry.project?.team;
  const response = await (team ? teamAccountApi(team).client : client).getUserWorkers({});
  const worker = promptWorkers(response.payload, "now").find((candidate) => candidate.label === entry.workerLabel);
  if (!worker) throw new StepError(`Worker '${entry.workerLabel}' is ${team ? "no longer one of the team's" : "not enrolled in your account any more"}. Edit the message in the chat to send it on another worker.`);
  if (worker.live && worker.liveness !== "stale" && !worker.updateRequired && !worker.notTakingWork) return null;
  return worker.updateRequired
    ? `Worker '${worker.label}' needs an update (${worker.updateRequired}). This continues once it is updated.`
    : worker.live && worker.notTakingWork
      ? `Worker '${worker.label}' is connected but takes no work (${worker.notTakingWork.reasonText}). This continues once it takes work again.`
      : `Worker '${worker.label}': ${workerStatusText(worker)}. This continues when it is connected.`;
}

/** Wait until the worker is connected and ready: uploads and the agent need it. The chat says meanwhile that its message
 * isn't sent, and somebody may send it from there on another worker. */
async function waitForWorker(entry: NewChatQueueEntry, signal: AbortSignal): Promise<Partial<NewChatQueueEntry>> {
  let toldAt = 0;
  for (;;) {
    const waiting = await workerState(entry);
    if (!waiting && !held.has(entry.id)) break;
    setLive(entry.id, { running: true, ...(waiting ? { waiting } : {}) });
    if (entry.arriving && Date.now() - toldAt > ARRIVING_RENEW_MS) {
      const answer = await tellArriving(entry.id, "stopped");
      if (ends(entry, answer)) throw new Ended(answer);
      toldAt = Date.now();
    }
    await sleep(3000, signal);
    if (!entryOf(entry.id)) throw signal.reason ?? new Error("Removed");
  }
  setLive(entry.id, { running: true });
  return { step: entry.files.length && (!entry.complete || entry.lacking) ? "files" : "send" };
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
  const { lacking } = entry;
  const wanted = lacking ? entry.files.filter((file) => lacking.includes(file.filename)) : entry.files;
  if (!wanted.length) return { step: "send", attachments: [] };
  let files = memoryFiles.get(entry.id)?.filter((file) => wanted.some((one) => one.draftId === file.draftId));
  let restored: PendingFile[] = [];
  if (!files) {
    const read = await readDraftFiles(fileScope(entry.id), wanted);
    restored = read.files;
    if (read.missingDraftIds.length) {
      revokePendingFilePreviews(restored);
      updateEntry(entry.id, { filesLost: true });
      throw new StepError(
        entry.filesInMemory
          ? "Its files were kept only in the page that queued it, which was closed or reloaded. Edit the message in the chat to attach them again."
          : "Its files are no longer stored in this browser. Edit the message in the chat to attach them again.",
      );
    }
    files = restored;
  }
  const uploading = files;
  const release = holdReload("uploading");
  try {
    const { attachments, inText } = await whileTelling(entry, signal, (telling, gotOn) =>
      uploadArtifactFiles(entry.id, uploading, {
        signal: telling,
        firstMessage: true,
        transfers: new EntryTransfers(entry.id, entry.transfers),
        onProgress: (progress) => {
          setLive(entry.id, { running: true, progress });
          gotOn();
        },
        // Nothing has written to a chat's folder before its first message. A draft that somebody saved may be for another worker.
        ...(lacking ? { workerLabel: entry.workerLabel } : { folder: { workerLabel: entry.workerLabel, filenames: [] } }),
      }),
    );
    // The server put each into the draft as it came.
    if (lacking) throw new Ended({ state: "taken", missingFiles: [], workerLabel: entry.workerLabel });
    return { step: "send", attachments, message: inText(entry.message) };
  } finally {
    release();
    revokePendingFilePreviews(restored);
  }
}

type DraftRequests = { "/draft": SaveSessionDraft | DiscardSessionDraft; "/draft/send": SendSessionDraft; "/draft/arriving": MarkDraftArriving };
async function draftRequest<Path extends keyof DraftRequests>(sessionId: string, path: Path, method: "PUT" | "POST" | "DELETE", body: DraftRequests[Path]) {
  const response = await fetch(`/api/sessions/${encodeURIComponent(sessionId)}${path}`, {
    method,
    credentials: "same-origin",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(body),
    // It is told as the page goes away.
    keepalive: path === "/draft/arriving",
  });
  const result = await response.json().catch(() => null);
  if (!response.ok) throw new StepError(typeof result?.error === "string" ? result.error : `${STEP_FAILURE.send} (${response.status})`, response.status);
  return result as { drafts?: Array<{ id?: string; revision?: number }> | null } | DraftArrivingAnswer | null;
}

/**
 * Save the files with the chat's draft, then send exactly that draft; sending
 * removes it in the transaction that accepts the message. Each request
 * repeated finds what it did. One that is refused may come too late: the
 * message was sent, or taken over, from another device.
 */
async function sendMessage(entry: NewChatQueueEntry): Promise<Partial<NewChatQueueEntry>> {
  try {
    let revision = entry.draftRevision ?? null;
    if (!entry.complete) {
      const saved = await draftRequest(entry.id, "/draft", "PUT", {
        id: entry.id,
        expectedRevision: revision,
        message: entry.message,
        attachments: entry.attachments ?? [],
        context: messageModelFields(entry),
        workerLabel: null,
        ...(entry.arriving && entry.kind === "send" ? { arriving: true } : {}),
      });
      revision = (saved && "drafts" in saved ? saved.drafts?.find((draft) => draft.id === entry.id)?.revision : undefined) ?? (revision ?? 0) + 1;
      updateEntry(entry.id, { draftRevision: revision, complete: true });
    }
    if (entry.kind === "send") await draftRequest(entry.id, "/draft/send", "POST", { id: entry.id, revision: revision ?? 1 });
  } catch (error) {
    if ((error as { status?: number }).status !== 409) throw error;
    const answer = await tellArriving(entry.id, "stopped");
    throw answer.state === "sent" || (entry.arriving && ends(entry, answer)) ? new Ended(answer) : error;
  }
  return finished();
}

/** The steps that need the worker: once it is away they fail, and the entry waits for it again. */
const NEEDS_WORKER: ReadonlySet<NewChatQueueStep> = new Set<NewChatQueueStep>(["files", "send"]);

/** What an entry is left as once one of its steps is over. */
async function settle(id: string, change: Partial<NewChatQueueEntry>) {
  updateEntry(id, change);
  if (change.status !== "done") return;
  dropFromMemory(id);
  told.delete(id);
  await clearDraftFiles(fileScope(id));
  void queryClient.invalidateQueries({ queryKey: ["getRecentChats"] });
}

/** What an entry becomes once the server said how its message ended. Whether something is left to do: somebody has the
 * message as a draft of theirs, which still lacks files that this browser has. It brings them, also where it had failed. */
async function end(id: string, how: FirstMessageEnd): Promise<boolean> {
  const entry = entryOf(id);
  // Several may hear of it at once: the first one settles it.
  if (!entry || entry.status === "done") return false;
  if (how.state === "sent") {
    await settle(id, finished());
    return false;
  }
  const lacking = how.state === "taken" && !entry.filesLost ? entry.files.map((file) => file.filename).filter((name) => how.missingFiles.includes(name)) : [];
  if (how.state === "taken" && lacking.length) {
    updateEntry(id, { arriving: true, lacking, step: "worker", workerLabel: how.workerLabel ?? entry.workerLabel, status: "pending", error: undefined });
    run(id);
  } else await removeNewChatEntry(id);
  return lacking.length > 0;
}

/** An entry whose step `error` ended for good stays with its content, failed. */
function fail(entry: NewChatQueueEntry, step: NewChatQueueStep, error: unknown) {
  // A step's own explanation stands alone; a server's or a network's reason follows what failed.
  const reason = error instanceof StepError ? null : unreadable(error) ? "This browser can't read them." : unreachable(error) ? `Can't reach ${PRODUCT_NAME}.` : apiErrorMessage(error, "");
  updateEntry(entry.id, { status: "failed", error: error instanceof StepError ? error.message : reason ? `${STEP_FAILURE[step]} ${reason}` : STEP_FAILURE[step] });
  if (entry.arriving) mentionArriving(entry.id, "stopped");
}

/** Reads this tab's lists of chats again: they may show one that came and went at once, of which the change feed says nothing. */
function refreshLists() {
  for (const list of ["getRecentChats", "getProjectChats", "getWorkspaceSessions"]) void queryClient.invalidateQueries({ queryKey: [list] });
}
/** Deletes the chat that an entry's creation made, unless it holds more than the entry's message. */
const deleteUnsentChat = (entry: NewChatQueueEntry): Promise<unknown> =>
  // Also after one that another tab has deleted already.
  deleteChat(entry.id, () => client.deleteProjectSession({ params: { sessionId: entry.id }, query: { unsent: "true" } })).finally(refreshLists);

/** The entries last taken back before their chats were known to exist: a tab that is creating one deletes it once it has it, and
 * so does the next page where the one that took it back was closed over it. Only this mark says so, since an entry is missing
 * from the list also once this site's data was cleared. */
const TAKEN_BACK_KEY = "r5d:new-chat-queue:taken-back";
const TAKEN_BACK_KEPT = 20;
function takenBack(): string[] {
  try {
    const ids: unknown = JSON.parse(localStorage.getItem(TAKEN_BACK_KEY) ?? "[]");
    return Array.isArray(ids) ? ids.map(String) : [];
  } catch {
    return [];
  }
}
function markTakenBack(id: string, taken: boolean) {
  const others = takenBack().filter((other) => other !== id);
  try {
    localStorage.setItem(TAKEN_BACK_KEY, JSON.stringify(taken ? [...others, id].slice(-TAKEN_BACK_KEPT) : others));
  } catch {
    // Without storage no other tab has the entry.
  }
}
/** Finishes what another tab began, or a page that was closed over it: it took an entry back whose chat is created here. Whether
 * both are gone with that. A chat that holds more by now stays, as one whose message was sent, and the entry goes on. Rejects
 * without the server's word on it. */
async function finishTakeBack(entry: NewChatQueueEntry): Promise<boolean> {
  if (!takenBack().includes(entry.id)) return false;
  try {
    await deleteUnsentChat(entry);
  } catch (error) {
    if (!isErrorResponse(error) || error.status >= 500) throw error;
    if (error.status !== 404) return false;
  }
  await removeNewChatEntry(entry.id);
  // The other tabs hear of that, and read their lists again.
  markTakenBack(entry.id, false);
  return true;
}

async function work(id: string, controller: AbortController) {
  const { signal } = controller;
  setLive(id, { running: true });
  // The tries without an answer, one after the other, and how many of them the browser was online for.
  let tries = 0;
  let online = 0;
  let failedAt = 0;
  // The entry as its chat was created here.
  let created: NewChatQueueEntry | null = null;
  try {
    for (;;) {
      const entry = entryOf(id);
      if (!entry || entry.status !== "pending" || entry.step === "done" || signal.aborted) return;
      const { step } = entry;
      try {
        // Before its chat is created, which sends a message without files, and before each step after that: a mark that another
        // tab sets shows here a little later.
        if ((step === "session" || created) && (await finishTakeBack(entry))) return;
        if (step === "session") created = entry;
        const change =
          step === "branch" ? await createBranch(entry, signal)
          : step === "session" ? await createSession(entry)
          : step === "worker" ? await waitForWorker(entry, signal)
          : step === "files" ? await uploadFiles(entry, signal)
          : await sendMessage(entry);
        if (step === "session" && (await finishTakeBack(entry))) return;
        // Also once it is cancelled: whoever cancels it has to know that its chat exists.
        if (entryOf(id)) await settle(id, change);
      } catch (error) {
        if (step === "session" && (await finishTakeBack(entry).catch(() => false))) return;
        if (signal.aborted || !entryOf(id)) return;
        // A worker answers 404 too: only what the server says of the message tells whether it is over.
        const answer = error instanceof Ended ? error.end : entry.arriving && (error as { status?: unknown } | null)?.status === 404 ? await tellArriving(id, "stopped").catch(() => null) : null;
        if (ends(entry, answer)) {
          if (!(await end(id, answer))) return;
          continue;
        }
        // The server answered, and the worker is away: the entry waits for it again.
        if (NEEDS_WORKER.has(step) && typeof (error as { status?: unknown } | null)?.status === "number" && (await workerState(entry).catch(() => null))) {
          updateEntry(id, { step: "worker" });
          continue;
        }
        const now = Date.now();
        if (now - failedAt > NEW_ROW_MS) tries = online = 0;
        if (online < triesFor(error)) {
          failedAt = now;
          if (navigator.onLine) online++;
          setLive(id, { running: true, ...(unreadable(error) && navigator.onLine ? {} : { waiting: `Can't reach ${PRODUCT_NAME}. Trying again…` }) });
          await untilNextTry(Math.min(RETRY_MAX_MS, 1_000 * 2 ** tries++), signal);
          setLive(id, { running: true });
        } else return fail(entryOf(id) ?? entry, step, error);
      }
    }
  } catch (error) {
    // Removed or cancelled while it waited.
    if (!signal.aborted) throw error;
  } finally {
    controllers.delete(id);
    setLive(id, null);
    // What another tab did at the same moment shows here a little later.
    if (created && !entryOf(id)) void finishTakeBack(created).catch(() => undefined);
  }
}

/** Work on an entry in this tab, unless this or another tab already does. */
function run(id: string) {
  if (controllers.has(id) || cancelling.has(id)) return;
  const controller = new AbortController();
  controllers.set(id, controller);
  const start = () => {
    const working = work(id, controller).finally(() => works.delete(id));
    works.set(id, working);
    return working;
  };
  const locks = typeof navigator !== "undefined" ? navigator.locks : undefined;
  if (!locks?.request) {
    void start();
    return;
  }
  void locks
    .request(`${LOCK_PREFIX}${id}`, { ifAvailable: true }, async (lock) => {
      if (!lock) {
        // Another tab works on it; this one shows its progress.
        controllers.delete(id);
        return;
      }
      await start();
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
  if (filesInMemory) keepInMemory(id, submission.files.map((file) => ({ ...file, previewUrl: undefined })));
  const where: Pick<NewChatQueueEntry, "project" | "branchName" | "newBranch" | "launch" | "step"> =
    "workspace" in destination
      ? { project: null, branchName: "", step: "session" }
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

/** The files of an entry's message that this browser still has, named as the text names them. */
export async function newChatEntryFiles(id: string): Promise<File[]> {
  const entry = entryOf(id);
  if (!entry) return [];
  const kept = memoryFiles.get(id);
  const files = kept ?? (await readDraftFiles(fileScope(id), entry.files)).files;
  if (!kept) revokePendingFilePreviews([...files]);
  // One that the browser lost meanwhile would be an empty file.
  const readable = await Promise.all(files.map((file) => file.file.slice(0, 1).arrayBuffer().then(() => true, () => false)));
  return files.filter((_, index) => readable[index]).map((file) => new File([file.file], file.filename, { type: file.mimeType, lastModified: file.file.lastModified }));
}

/** Leaves an entry that waits for its worker to whoever changes its message in the chat now. A page that is closed
 * meanwhile holds nothing. */
export function holdNewChatEntry(id: string) {
  held.add(id);
}
/** The message is no longer open: the entry goes on, or ends if the message was saved or sent (`changed`). */
export function releaseNewChatEntry(id: string, changed: boolean) {
  held.delete(id);
  if (changed) void settleNewChat(id);
}

export function retryNewChatEntry(id: string) {
  const entry = entryOf(id);
  if (!entry || entry.status !== "failed") return;
  markTakenBack(id, false);
  updateEntry(id, { status: "pending", error: undefined });
  run(id);
}

/** Remove an entry and the files it kept. What it already created (a branch, a chat with its draft) stays. */
export async function removeNewChatEntry(id: string) {
  controllers.get(id)?.abort(new DOMException("Removed from the queue", "AbortError"));
  dropFromMemory(id);
  told.delete(id);
  // Whoever took it off the list clears its files.
  if (!entryOf(id)) return;
  write((list) => list.filter((entry) => entry.id !== id));
  await clearDraftFiles(fileScope(id));
}

/** Discard an entry's draft from its chat, which stays; whether it did. */
const discardDraft = (entry: NewChatQueueEntry): Promise<boolean> =>
  draftRequest(entry.id, "/draft", "DELETE", { id: entry.id, revision: entry.draftRevision ?? 1 }).then(
    () => true,
    () => false,
  );

/** Whether an entry's chat exists: the server has made it, with the message as its draft. */
export const newChatEntryHasChat = (entry: NewChatQueueEntry): boolean => entry.step !== "branch" && entry.step !== "session";

/**
 * Takes an entry's message back from the server, which may have its chat also where the answer to the creation is missing:
 * deletes the chat, unless somebody used it meanwhile, when only its draft goes. Answers how the message had ended before, if
 * it had: a draft that somebody has by now stays. Rejects when the server doesn't take it back, or doesn't say so.
 */
async function takeBackFromServer(entry: NewChatQueueEntry): Promise<FirstMessageEnd | null> {
  try {
    await deleteUnsentChat(entry);
    return null;
  } catch (error) {
    if (isErrorResponse(error) && error.status === 404) return null;
    // Another device may have sent the message meanwhile, or taken it over, or used the chat for more.
    const answer = await tellArriving(entry.id, "stopped").catch(() => null);
    if (answer && answer.state !== "arriving") return answer;
    if (answer && apiErrorCode(error) === "chat_in_use" && (await discardDraft(entry))) return null;
    throw error;
  }
}

/**
 * Take back a message that isn't sent yet: the chat that was created for it is deleted, unless somebody used it
 * meanwhile, when only its draft goes. A new branch it was created on stays. A message that was sent just before is sent.
 * Rejects, keeping the entry, when the server doesn't take it back.
 */
export async function cancelNewChatEntry(id: string): Promise<void> {
  cancelling.add(id);
  try {
    await takeBack(id);
  } finally {
    cancelling.delete(id);
  }
}
async function takeBack(id: string): Promise<void> {
  const before = entryOf(id);
  // Whatever becomes of this page, none creates its chat from now on. Another tab may be at it.
  if (before && !newChatEntryHasChat(before)) markTakenBack(id, true);
  controllers.get(id)?.abort(new DOMException("Cancelled", "AbortError"));
  // The request that creates its chat may be on its way: what it created is known once it answered.
  if (before?.step === "session") await works.get(id);
  const entry = entryOf(id);
  if (!entry || entry.status === "done") return;
  if (entry.step !== "branch" && !entry.lacking)
    try {
      if ((await takeBackFromServer(entry))?.state === "sent") return settle(id, finished());
    } catch (error) {
      markTakenBack(id, false);
      const reason = `The message could not be taken back. ${unreachable(error) ? `Can't reach ${PRODUCT_NAME}.` : apiErrorMessage(error, "Try again.")}`;
      updateEntry(id, { status: "failed", error: reason });
      throw new Error(reason);
    }
  await removeNewChatEntry(id);
}

// A chat that this tab deletes takes its message along.
subscribeGoneChats(() => {
  for (const entry of current()) if (entry.status !== "done" && isChatDeletedHere(entry.id)) void removeNewChatEntry(entry.id);
});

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

/** An entry's chat says, or the list of started chats, that its first message isn't on its way any more: it was sent from
 * the chat, saved as a draft there, or discarded, on this device or another. The server's word on it decides. Whether the
 * entry is over with that. */
export async function settleNewChat(id: string): Promise<boolean> {
  const entry = entryOf(id);
  if (!entry || entry.status === "done") return true;
  if (!entry.arriving) return false;
  const answer = await tellArriving(id, live.get(id)?.progress ? "sending" : "stopped").catch(() => null);
  return ends(entry, answer) && !(await end(id, answer));
}

/** The first message of a chat was deleted from it: the sent entry that shows it goes. Its id is the message's. */
export function forgetNewChatMessage(id: string) {
  const shows = (entry: NewChatQueueEntry) => entry.id === id && entry.status === "done";
  if (current().some(shows)) write((list) => list.filter((entry) => !shows(entry)));
}

/** Whether a failed entry can go back to New Chat's drafts: its chat does not exist yet. An empty chat's has nothing to go
 * back with. */
export function canMoveNewChatEntryToDrafts(entry: NewChatQueueEntry): boolean {
  return entry.status === "failed" && entry.kind !== "empty" && (entry.step === "branch" || entry.step === "session");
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
  const undo = async () => {
    clearChatDraft(NEW_CHAT_DRAFT_SCOPE, draftId);
    await clearDraftFiles(scope);
  };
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
    await undo();
    throw new Error(
      stored
        ? "This browser would not store the draft (its storage is full or turned off). Copy the message instead."
        : "Nothing of this message is left to move: its files are no longer stored in this browser.",
    );
  }
  // The request that creates its chat may have got through without its answer: the message is in one place only.
  if (entry.step === "session")
    try {
      const ended = await takeBackFromServer(entry);
      if (ended && ended.state !== "gone") {
        await end(id, ended);
        throw new Error(ended.state === "sent" ? "This message was sent after all." : "This message is already a draft in its chat.");
      }
    } catch (error) {
      await undo();
      throw unreachable(error) ? new Error(`Can't reach ${PRODUCT_NAME}, which may have the message already. Try again later.`) : error;
    }
  await removeNewChatEntry(id);
  return draftId;
}

/** How much of an entry's files is uploaded, in percent; null while none are. */
export function uploadPercent(live: NewChatQueueLive | undefined): string | null {
  const progress = live?.progress;
  // Of the last bytes, the worker still has to say that it has them.
  return progress?.totalBytes ? `${Math.min(99, Math.floor((progress.uploadedBytes / progress.totalBytes) * 100))}%` : null;
}

/** Pick up the entries that wait for work: after a reload, or ones a closed tab left. */
export function resumeNewChatQueue() {
  for (const entry of current()) if (entry.status === "pending") run(entry.id);
}

/** The new branches queued entries are about to create, so New Chat suggests other names. */
export function queuedNewBranchNames(projectId: string): string[] {
  return snapshot.entries.filter((entry) => entry.project?.id === projectId && entry.newBranch && entry.status !== "done").map((entry) => entry.branchName);
}
