import { createPendingFileFromStoredMeta, type PendingFile, type StoredDraftFileMeta } from "./pending-files";
import type { ChatSession } from "../../../shared/chat-session";
import type { MessageDelivery } from "../../../shared/user-message";
import { isModelEffort, type ModelEffort } from "@ricsam/r5d-api/model-efforts";
import { modelConnectionOf, type ModelConnectionRef } from "../../../shared/model-selection";
import { isProjectWorktreeWorkingTreeMode, type ProjectWorktreeWorkingTreeMode } from "../../../shared/project-worktree";
import { chatLaunchKey, chatLaunchOf, type ChatLaunch } from "./chat-launch";

const CHAT_DRAFT_KEY_PREFIX = "chat-draft:v2:";
const CHAT_PENDING_SEND_KEY_PREFIX = "chat-draft-pending:v2:";
const NEW_PROJECT_DRAFT_KEY = "new-project-draft:v2";
const MESSAGE_DELIVERIES = ["queue", "steer", "force"] as const satisfies readonly MessageDelivery[];

const OPFS_ROOT_DIR = "draft-storage";
const CHAT_DRAFTS_DIR = "chat";
const NEW_PROJECT_DRAFTS_DIR = "new-project";

export type DraftScope = { kind: "chat"; projectId: string; sessionId: string } | { kind: "new-project" };

/**
 * Whose draft a chat composer edits: an existing conversation (its target's
 * scope key and session id), one of New Chat's drafts (new-chat-drafts.ts) or
 * a launch link's. All use the same draft, pending-send and attachment storage.
 */
export type ComposerDraftOwner = { scopeKey: string; sessionId: string };
/** A launch dialog's composer keeps one draft per launch link, in the tab's
 * sessionStorage like the link itself; its files are in OPFS like any draft's. */
const LAUNCH_DRAFT_SCOPE = "launch";
export const launchDraftOwner = (linkId: string): ComposerDraftOwner => ({ scopeKey: LAUNCH_DRAFT_SCOPE, sessionId: linkId });

/** A new branch chosen in New Chat for a draft's chat: its message's queue entry creates it. */
export type ChatDraftNewBranch = {
  branchName: string;
  source: { type: "worktree" | "remote"; branchName: string; pullRequest?: number };
  workingTree: ProjectWorktreeWorkingTreeMode;
  /** The person confirmed a fork's pull request as its source (ForkTrustDialog). */
  trust?: "fork";
};

/** Where one of New Chat's drafts goes: the project and branch selected for it, the new branch chosen for it, if any,
 * and the launch link it came from (`launch`: its work items and share, chat-launch.ts), if any: a launch's message
 * moved back to the drafts from New Chat's queue. Or no project at all (`workspace`): a workspace chat. */
export type ChatDraftTarget =
  | { workspace?: false; projectId: string; branchName: string; newBranch?: ChatDraftNewBranch; launch?: ChatLaunch }
  | { workspace: true };

function parseDraftNewBranch(value: unknown): ChatDraftNewBranch | undefined {
  const candidate = value as Record<string, unknown> | null;
  const source = candidate?.source as Record<string, unknown> | undefined;
  if (
    !candidate ||
    typeof candidate !== "object" ||
    typeof candidate.branchName !== "string" ||
    !source ||
    (source.type !== "worktree" && source.type !== "remote") ||
    typeof source.branchName !== "string" ||
    !isProjectWorktreeWorkingTreeMode(candidate.workingTree)
  )
    return undefined;
  const pullRequest = source.type === "remote" && typeof source.pullRequest === "number" && Number.isSafeInteger(source.pullRequest) && source.pullRequest > 0 ? source.pullRequest : undefined;
  return {
    branchName: candidate.branchName,
    source: { type: source.type, branchName: source.branchName, ...(pullRequest ? { pullRequest } : {}) },
    workingTree: candidate.workingTree,
    ...(candidate.trust === "fork" ? { trust: "fork" as const } : {}),
  };
}

function parseDraftTarget(value: unknown): ChatDraftTarget | undefined {
  const candidate = value as Record<string, unknown> | null;
  if (candidate && typeof candidate === "object" && candidate.workspace === true) return { workspace: true };
  if (!candidate || typeof candidate !== "object" || typeof candidate.projectId !== "string" || typeof candidate.branchName !== "string") return undefined;
  const newBranch = parseDraftNewBranch(candidate.newBranch);
  const launch = chatLaunchOf(candidate.launch);
  return { projectId: candidate.projectId, branchName: candidate.branchName, ...(newBranch ? { newBranch } : {}), ...(launch ? { launch } : {}) };
}

/** A target as one comparable string, whatever order its fields were written in. */
export function chatDraftTargetKey(target: ChatDraftTarget | null | undefined): string {
  if (!target) return "";
  if (target.workspace) return JSON.stringify(["workspace"]);
  const newBranch = target.newBranch;
  return JSON.stringify([
    target.projectId,
    target.branchName,
    newBranch
      ? [newBranch.branchName, newBranch.source.type, newBranch.source.branchName, newBranch.source.pullRequest ?? null, newBranch.workingTree, newBranch.trust ?? null]
      : null,
    chatLaunchKey(target.launch),
  ]);
}

export interface StoredChatDraft {
  message: string;
  pendingFiles: StoredDraftFileMeta[];
  /** Explicit next-message choices survive a draft reload without changing the running session: the
   * provider, model and effort. A draft saved with a tier, as older versions saved it, has none of them. */
  connection?: ModelConnectionRef;
  model?: string;
  effort?: ModelEffort;
  workerLabel?: string;
  /** New Chat only: where the draft goes (the project, branch and new branch selected for it when it was last saved, or no project: a workspace chat); opening the draft selects them again. */
  target?: ChatDraftTarget;
  revision: string;
  /** When the draft was first saved and last saved (ms since the epoch); absent in a draft saved before they were recorded. */
  createdAt?: number;
  savedAt?: number;
}

/** What a draft holds, without its revision and times: what a composer saves. */
export type ChatDraftContent = Omit<StoredChatDraft, "revision" | "createdAt" | "savedAt">;

/** What a stored draft holds, without its revision and times; null for none. */
export function chatDraftContent(draft: StoredChatDraft | null): ChatDraftContent | null {
  if (!draft) return null;
  return {
    message: draft.message,
    pendingFiles: draft.pendingFiles,
    ...(draft.connection ? { connection: draft.connection } : {}),
    ...(draft.model ? { model: draft.model } : {}),
    ...(draft.effort ? { effort: draft.effort } : {}),
    ...(draft.workerLabel ? { workerLabel: draft.workerLabel } : {}),
    ...(draft.target ? { target: draft.target } : {}),
  };
}

export interface StoredPendingSend {
  optimisticResponseId: string;
  draftRevisionAtSend: string | null;
  message: string;
  /** Draft ids of the files sent with the message; other files make a new message. */
  files?: string[];
  /** The provider, model and effort the message runs on; without a model, the project and
   * branch's default model. A send recorded with a tier, as older versions recorded it, has none of them. */
  connection?: ModelConnectionRef;
  model?: string;
  effort?: ModelEffort;
  /** How the send reaches a busy agent; absent for a plain send or a record from an older client. */
  delivery?: MessageDelivery;
  /** Execution binding captured before sending; retained after an uncertain ACK. */
  workerLabel?: string;
  /** New Chat only: where the message's conversation is created. Its id is the message id. */
  target?: { projectId: string; branchName: string };
}

export interface StoredNewProjectDraft {
  prompt: string;
  pendingFiles: StoredDraftFileMeta[];
  revision: string;
  resumeAfterAuth: boolean;
}

function createRevision(): string {
  return `${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
}

function readLocalStorageValue(key: string, storage: "local" | "session" = "local"): string | null {
  if (typeof window === "undefined") return null;

  try {
    return (storage === "session" ? sessionStorage : localStorage).getItem(key);
  } catch {
    return null;
  }
}

/** Whether the value was stored (or removed): storage can be full or disabled. */
function writeLocalStorageValue(key: string, value: string | null, storage: "local" | "session" = "local"): boolean {
  if (typeof window === "undefined") return false;

  try {
    const store = storage === "session" ? sessionStorage : localStorage;
    if (value === null) {
      store.removeItem(key);
      return true;
    }
    store.setItem(key, value);
    return true;
  } catch {
    // The composer keeps its state in memory; the draft's status says it isn't saved.
    return false;
  }
}

// ---------------------------------------------------------------------------
// Changes to stored drafts: this page's writes, and other tabs' through
// `storage` events. A composer follows its own draft's (the same draft in
// several tabs), New Chat's chips every New Chat draft's.

const draftChangeListeners = new Set<(key: string | null) => void>();
/** Drafts whose last save failed (storage full or disabled), by storage key. */
const unsavedDraftKeys = new Set<string>();

function draftChanged(key: string | null) {
  for (const listener of draftChangeListeners) listener(key);
}

/** Every change of a stored chat draft, by its storage key (`chatDraftStorageKey`); null: any of them may have changed. */
export function subscribeChatDraftChanges(listener: (key: string | null) => void): () => void {
  draftChangeListeners.add(listener);
  return () => {
    draftChangeListeners.delete(listener);
  };
}

if (typeof window !== "undefined") {
  // Another tab's write (`clear()` names no key). Only localStorage reaches other tabs.
  window.addEventListener("storage", (event) => {
    if (event.key === null || event.key.startsWith(CHAT_DRAFT_KEY_PREFIX)) draftChanged(event.key);
  });
}

/** Whether the owner's last draft save failed: its draft is only in the composer's memory. */
export function isChatDraftUnsaved(projectId: string, sessionId: string): boolean {
  return unsavedDraftKeys.has(getChatDraftKey(projectId, sessionId));
}

/** Where a composer owner's draft and pending send are kept. */
const storageOf = (scopeKey: string): "local" | "session" => (scopeKey === LAUNCH_DRAFT_SCOPE ? "session" : "local");
/** Owners whose drafts were discarded in this page: a composer that is still
 * unmounting (it saves its draft as it goes) must not store theirs again. */
const discardedOwners = new Set<string>();
const isDiscarded = (scopeKey: string, sessionId: string) => discardedOwners.has(`${scopeKey}\u0000${sessionId}`);

function getChatDraftKey(projectId: string, sessionId: string): string {
  return `${CHAT_DRAFT_KEY_PREFIX}${projectId}:${sessionId}`;
}

/** The localStorage key of an owner's draft, as `subscribeChatDraftChanges` and `storage` events name it. */
export const chatDraftStorageKey = getChatDraftKey;

function getChatPendingSendKey(projectId: string, sessionId: string): string {
  return `${CHAT_PENDING_SEND_KEY_PREFIX}${projectId}:${sessionId}`;
}

function parseStoredDraftFileMeta(value: unknown): StoredDraftFileMeta | null {
  if (!value || typeof value !== "object") return null;
  const candidate = value as Record<string, unknown>;
  if (
    typeof candidate.draftId !== "string" ||
    typeof candidate.originalName !== "string" ||
    typeof candidate.filename !== "string" ||
    typeof candidate.mimeType !== "string" ||
    (candidate.type !== "image" && candidate.type !== "text" && candidate.type !== "binary") ||
    typeof candidate.lastModified !== "number"
  ) {
    return null;
  }

  return {
    draftId: candidate.draftId,
    originalName: candidate.originalName,
    filename: candidate.filename,
    mimeType: candidate.mimeType,
    type: candidate.type,
    lastModified: candidate.lastModified,
  };
}

/** The files a stored draft names; entries that are not file records are dropped. */
export function parseStoredDraftFiles(value: unknown): StoredDraftFileMeta[] {
  if (!Array.isArray(value)) return [];
  return value.map((item) => parseStoredDraftFileMeta(item)).filter((item): item is StoredDraftFileMeta => !!item);
}

function parseChatDraft(raw: string | null): StoredChatDraft | null {
  if (!raw) return null;

  try {
    const parsed = JSON.parse(raw);
    if (typeof parsed?.message !== "string" || typeof parsed?.revision !== "string") {
      return null;
    }
    const target = parseDraftTarget(parsed.target);

    return {
      message: parsed.message,
      pendingFiles: parseStoredDraftFiles(parsed.pendingFiles),
      ...storedModelFields(parsed),
      ...(typeof parsed.workerLabel === "string" && parsed.workerLabel.length > 0 ? { workerLabel: parsed.workerLabel } : {}),
      ...(target ? { target } : {}),
      revision: parsed.revision,
      ...(isTime(parsed.createdAt) ? { createdAt: parsed.createdAt } : {}),
      ...(isTime(parsed.savedAt) ? { savedAt: parsed.savedAt } : {}),
    };
  } catch {
    return null;
  }
}

const isTime = (value: unknown): value is number => typeof value === "number" && Number.isFinite(value) && value > 0;

function isStringArray(value: unknown): value is string[] {
  return Array.isArray(value) && value.every((item) => typeof item === "string");
}

function isPendingSendTarget(value: unknown): value is { projectId: string; branchName: string } {
  const candidate = value as Record<string, unknown> | null;
  return !!candidate && typeof candidate === "object" && typeof candidate.projectId === "string" && typeof candidate.branchName === "string";
}

/** The model a stored draft or send names: a connection and a model, with its effort when it has one; a
 * record without both (one saved with a tier by an older version) names none. */
function storedModelFields(parsed: Record<string, unknown>): { connection?: ModelConnectionRef; model?: string; effort?: ModelEffort } {
  const connection = modelConnectionOf(parsed.connection);
  const model = typeof parsed.model === "string" && parsed.model.trim() ? parsed.model : undefined;
  if (!connection || !model) return {};
  return { connection, model, ...(isModelEffort(parsed.effort) ? { effort: parsed.effort } : {}) };
}

function parsePendingSend(raw: string | null): StoredPendingSend | null {
  if (!raw) return null;

  try {
    const parsed = JSON.parse(raw);
    if (
      typeof parsed?.optimisticResponseId === "string" &&
      (typeof parsed?.draftRevisionAtSend === "string" || parsed?.draftRevisionAtSend === null) &&
      typeof parsed?.message === "string" &&
      (parsed.files === undefined || isStringArray(parsed.files)) &&
      (parsed?.delivery === undefined || MESSAGE_DELIVERIES.includes(parsed.delivery)) &&
      (parsed?.workerLabel === undefined || (typeof parsed.workerLabel === "string" && parsed.workerLabel.length > 0)) &&
      (parsed?.target === undefined || isPendingSendTarget(parsed.target))
    ) {
      return {
        optimisticResponseId: parsed.optimisticResponseId,
        draftRevisionAtSend: parsed.draftRevisionAtSend,
        message: parsed.message,
        ...(parsed.files ? { files: parsed.files } : {}),
        ...storedModelFields(parsed),
        ...(parsed.delivery ? { delivery: parsed.delivery } : {}),
        ...(parsed.workerLabel ? { workerLabel: parsed.workerLabel } : {}),
        ...(parsed.target ? { target: { projectId: parsed.target.projectId, branchName: parsed.target.branchName } } : {}),
      };
    }
  } catch {
    return null;
  }

  return null;
}

function parseNewProjectDraft(raw: string | null): StoredNewProjectDraft | null {
  if (!raw) return null;

  try {
    const parsed = JSON.parse(raw);
    if (typeof parsed?.prompt !== "string" || typeof parsed?.revision !== "string" || typeof parsed?.resumeAfterAuth !== "boolean") {
      return null;
    }

    return {
      prompt: parsed.prompt,
      pendingFiles: parseStoredDraftFiles(parsed.pendingFiles),
      revision: parsed.revision,
      resumeAfterAuth: parsed.resumeAfterAuth,
    };
  } catch {
    return null;
  }
}

function isChatDraftEmpty(draft: ChatDraftContent): boolean {
  return draft.message.trim() === "" && draft.pendingFiles.length === 0;
}

/**
 * What a draft holds, as one comparable string: "" for a draft with nothing
 * worth keeping. A composer compares it with what it last loaded or saved, so
 * it stores only its own edits and never puts back an older draft over one
 * another tab saved since.
 */
export function chatDraftContentKey(draft: ChatDraftContent | null | undefined): string {
  if (!draft || isChatDraftEmpty(draft)) return "";
  return JSON.stringify([
    draft.message,
    draft.pendingFiles.map((file) => [file.draftId, file.filename, file.originalName, file.mimeType, file.type, file.lastModified]),
    draft.connection ? [draft.connection.provider, draft.connection.connectionId] : null,
    draft.model ?? null,
    draft.effort ?? null,
    draft.workerLabel ?? null,
    chatDraftTargetKey(draft.target),
  ]);
}

function isNewProjectDraftEmpty(draft: Omit<StoredNewProjectDraft, "revision">): boolean {
  return draft.prompt.trim() === "" && draft.pendingFiles.length === 0 && !draft.resumeAfterAuth;
}

export function loadChatDraft(projectId: string, sessionId: string): StoredChatDraft | null {
  return parseChatDraft(readLocalStorageValue(getChatDraftKey(projectId, sessionId), storageOf(projectId)));
}

/** Store an owner's draft (an empty one removes it). Whether it was stored: `isChatDraftUnsaved`. */
export function saveChatDraft(projectId: string, sessionId: string, draft: ChatDraftContent): StoredChatDraft | null {
  const key = getChatDraftKey(projectId, sessionId);

  if (isChatDraftEmpty(draft) || isDiscarded(projectId, sessionId)) {
    clearChatDraft(projectId, sessionId);
    return null;
  }

  const now = Date.now();
  const storedDraft: StoredChatDraft = {
    ...draft,
    revision: createRevision(),
    createdAt: loadChatDraft(projectId, sessionId)?.createdAt ?? now,
    savedAt: now,
  };
  const stored = writeLocalStorageValue(key, JSON.stringify(storedDraft), storageOf(projectId));
  if (stored) unsavedDraftKeys.delete(key);
  else unsavedDraftKeys.add(key);
  draftChanged(key);
  return storedDraft;
}

export function clearChatDraft(projectId: string, sessionId: string): void {
  const key = getChatDraftKey(projectId, sessionId);
  writeLocalStorageValue(key, null, storageOf(projectId));
  unsavedDraftKeys.delete(key);
  draftChanged(key);
}

/** The drafts stored under one scope key, by session id (New Chat's drafts: new-chat-drafts.ts). Only for a scope key
 * that no other one starts with followed by a colon, as "new-chat". */
export function listChatDrafts(scopeKey: string): { sessionId: string; draft: StoredChatDraft }[] {
  if (typeof window === "undefined") return [];
  const prefix = `${CHAT_DRAFT_KEY_PREFIX}${scopeKey}:`;
  const drafts: { sessionId: string; draft: StoredChatDraft }[] = [];
  try {
    for (let index = 0; index < localStorage.length; index += 1) {
      const key = localStorage.key(index);
      if (!key?.startsWith(prefix)) continue;
      const sessionId = key.slice(prefix.length);
      if (!sessionId || sessionId.includes(":")) continue;
      const draft = parseChatDraft(localStorage.getItem(key));
      if (draft) drafts.push({ sessionId, draft });
    }
  } catch {
    // Storage disabled: there is nothing to list.
  }
  return drafts;
}

export function loadChatPendingSend(projectId: string, sessionId: string): StoredPendingSend | null {
  return parsePendingSend(readLocalStorageValue(getChatPendingSendKey(projectId, sessionId), storageOf(projectId)));
}

export function saveChatPendingSend(projectId: string, sessionId: string, pendingSend: StoredPendingSend | null): void {
  writeLocalStorageValue(getChatPendingSendKey(projectId, sessionId), pendingSend && !isDiscarded(projectId, sessionId) ? JSON.stringify(pendingSend) : null, storageOf(projectId));
}

/** Forgets everything a composer kept for its owner, for good: the draft, the
 * pending send and the draft's files. Only for owners that never come back (a
 * launch link once it is closed or replaced, a New Chat draft deleted from the
 * composer's chip). */
export async function discardComposerDraft(owner: ComposerDraftOwner): Promise<void> {
  discardedOwners.add(`${owner.scopeKey}\u0000${owner.sessionId}`);
  clearChatDraft(owner.scopeKey, owner.sessionId);
  saveChatPendingSend(owner.scopeKey, owner.sessionId, null);
  await clearDraftFiles({ kind: "chat", projectId: owner.scopeKey, sessionId: owner.sessionId });
}

export function isChatPendingSendAccepted(
  session: { conversation?: ChatSession["conversation"]; queuedMessages: ChatSession["queuedMessages"] },
  pendingSend: StoredPendingSend,
): boolean {
  const id = pendingSend.optimisticResponseId;
  return (
    !!session.conversation?.responses[id] ||
    session.queuedMessages.some((item) => item.key === id || item.value.optimisticResponseId === id)
  );
}

export function loadNewProjectDraft(): StoredNewProjectDraft | null {
  return parseNewProjectDraft(readLocalStorageValue(NEW_PROJECT_DRAFT_KEY));
}

export function saveNewProjectDraft(draft: Omit<StoredNewProjectDraft, "revision">): StoredNewProjectDraft | null {
  if (isNewProjectDraftEmpty(draft)) {
    writeLocalStorageValue(NEW_PROJECT_DRAFT_KEY, null);
    return null;
  }

  const storedDraft: StoredNewProjectDraft = {
    ...draft,
    revision: createRevision(),
  };
  writeLocalStorageValue(NEW_PROJECT_DRAFT_KEY, JSON.stringify(storedDraft));
  return storedDraft;
}

export function clearNewProjectDraft(): void {
  writeLocalStorageValue(NEW_PROJECT_DRAFT_KEY, null);
}

export async function isOpfsAvailable(): Promise<boolean> {
  return !!(await getStorageRoot());
}

async function getStorageRoot(): Promise<FileSystemDirectoryHandle | null> {
  if (typeof navigator === "undefined" || typeof navigator.storage?.getDirectory !== "function") {
    return null;
  }

  try {
    return await navigator.storage.getDirectory();
  } catch {
    return null;
  }
}

function getScopeSegments(scope: DraftScope): string[] {
  if (scope.kind === "chat") {
    return [OPFS_ROOT_DIR, CHAT_DRAFTS_DIR, scope.projectId, scope.sessionId];
  }
  return [OPFS_ROOT_DIR, NEW_PROJECT_DRAFTS_DIR];
}

async function getScopeDirectory(scope: DraftScope, create: boolean): Promise<FileSystemDirectoryHandle | null> {
  const root = await getStorageRoot();
  if (!root) return null;

  try {
    let current = root;
    for (const segment of getScopeSegments(scope)) {
      current = await current.getDirectoryHandle(segment, { create });
    }
    return current;
  } catch {
    return null;
  }
}

export async function writeDraftFile(scope: DraftScope, draftId: string, file: File): Promise<boolean> {
  const directory = await getScopeDirectory(scope, true);
  if (!directory) return false;

  try {
    const fileHandle = await directory.getFileHandle(`${draftId}.bin`, { create: true });
    const writable = await fileHandle.createWritable();
    await writable.write(file);
    await writable.close();
    return true;
  } catch {
    return false;
  }
}

export async function readDraftFiles(
  scope: DraftScope,
  metas: StoredDraftFileMeta[],
): Promise<{ files: PendingFile[]; missingDraftIds: string[] }> {
  const directory = await getScopeDirectory(scope, false);
  if (!directory) {
    return {
      files: [],
      missingDraftIds: metas.map((meta) => meta.draftId),
    };
  }

  const files: PendingFile[] = [];
  const missingDraftIds: string[] = [];

  for (const meta of metas) {
    try {
      const fileHandle = await directory.getFileHandle(`${meta.draftId}.bin`);
      const file = await fileHandle.getFile();
      files.push(await createPendingFileFromStoredMeta(file, meta));
    } catch {
      missingDraftIds.push(meta.draftId);
    }
  }

  return { files, missingDraftIds };
}

export async function deleteDraftFiles(scope: DraftScope, draftIds: string[]): Promise<void> {
  const directory = await getScopeDirectory(scope, false);
  if (!directory) return;

  await Promise.all(
    draftIds.map(async (draftId) => {
      try {
        await directory.removeEntry(`${draftId}.bin`);
      } catch (error) {
        if ((error as Error).name !== "NotFoundError") {
          console.error("Failed to delete draft file:", error);
        }
      }
    }),
  );
}

export async function clearDraftFiles(scope: DraftScope): Promise<void> {
  const root = await getStorageRoot();
  if (!root) return;

  const segments = getScopeSegments(scope);
  const parentSegments = segments.slice(0, -1);
  const entryName = segments[segments.length - 1];
  if (!entryName) return;

  try {
    let parent = root;
    for (const segment of parentSegments) {
      parent = await parent.getDirectoryHandle(segment);
    }
    await parent.removeEntry(entryName, { recursive: true });
  } catch (error) {
    if ((error as Error).name !== "NotFoundError") {
      console.error("Failed to clear draft files:", error);
    }
  }
}
