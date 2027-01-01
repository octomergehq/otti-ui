/**
 * New Chat's drafts.
 *
 * Every prompt written in New Chat is a draft of its own, kept in this
 * browser by the chat draft storage: its text, model, the parts of the context
 * it leaves out and the project and branch it is written for in localStorage
 * (`chat-draft:v2:new-chat:<id>`), its files in OPFS. A tab edits one draft at
 * a time and remembers which in its sessionStorage, so a reload, or coming
 * back to New Chat in that tab, opens the same draft again; a new tab starts a
 * new one. No other tab writes a tab's draft unless it opens it too, so a tab
 * with an empty or older composer never erases or replaces it; tabs that have
 * the same draft open follow each other's edits as they are made.
 *
 * Under the composer, every draft with text or files is a chip
 * (new-chat-drafts-view.tsx): the one in the composer shows that it is saved
 * and copies or deletes it, the others open it, and × deletes one. Handing a
 * draft to New Chat's queue (Send or Save draft) removes it; a message the
 * queue could not start comes back as a new one (Move to drafts,
 * new-chat-queue.ts).
 */
import { useSyncExternalStore } from "react";
import { titleLine } from "../../../shared/message-words";
import { withReferenceNames } from "./artifact-reference";
import {
  chatDraftStorageKey,
  clearChatDraft,
  clearDraftFiles,
  listChatDrafts,
  loadChatDraft,
  saveChatDraft,
  saveChatPendingSend,
  subscribeChatDraftChanges,
  type ChatDraftTarget,
  type ComposerDraftOwner,
  type StoredChatDraft,
} from "./draft-storage";

/** The draft storage's scope of New Chat's drafts. The one draft New Chat kept per browser before its drafts had ids of
 * their own (`new-chat:draft`) is listed like any other. */
export const NEW_CHAT_DRAFT_SCOPE = "new-chat";
/** The draft this tab edits, in its sessionStorage. */
const TAB_DRAFT_KEY = "r5d:new-chat:draft";
const KEY_PREFIX = chatDraftStorageKey(NEW_CHAT_DRAFT_SCOPE, "");

export const newChatDraftOwner = (id: string): ComposerDraftOwner => ({ scopeKey: NEW_CHAT_DRAFT_SCOPE, sessionId: id });
export const createNewChatDraftId = (): string => crypto.randomUUID();

/** The draft this tab edits in New Chat, if it started one. */
export function loadTabNewChatDraftId(): string | null {
  try {
    const id = sessionStorage.getItem(TAB_DRAFT_KEY);
    return id && /^[A-Za-z0-9-]{1,100}$/.test(id) ? id : null;
  } catch {
    return null;
  }
}

export function saveTabNewChatDraftId(id: string): void {
  try {
    sessionStorage.setItem(TAB_DRAFT_KEY, id);
  } catch {
    // Without sessionStorage the tab starts a new draft after a reload; the old one stays a chip.
  }
}

/** The worker picked in New Chat in this tab, in its sessionStorage. */
const TAB_WORKER_KEY = "r5d:new-chat:worker";

/** The worker last picked in New Chat in this tab, for whichever draft; null: none, the account's default. */
export function loadTabNewChatWorker(): string | null {
  try {
    return sessionStorage.getItem(TAB_WORKER_KEY) || null;
  } catch {
    return null;
  }
}

export function saveTabNewChatWorker(label: string | null): void {
  try {
    if (label) sessionStorage.setItem(TAB_WORKER_KEY, label);
    else sessionStorage.removeItem(TAB_WORKER_KEY);
  } catch {
    // Without sessionStorage the choice lasts while New Chat is open.
  }
}

/** A message written for the next chat on another page: New Chat opens with it as this tab's draft, to be read and sent
 * there. The draft the tab had stays among the others. */
export function writeNewChatDraft(message: string, target: ChatDraftTarget): void {
  const id = createNewChatDraftId();
  saveChatDraft(NEW_CHAT_DRAFT_SCOPE, id, { message, pendingFiles: [], target });
  saveTabNewChatDraftId(id);
}

export type NewChatDraftSummary = {
  id: string;
  /** The first line with text, file references shown as their file names; empty for a draft of files only. */
  title: string;
  /** The start of the text, for the chip's tooltip. */
  excerpt: string;
  files: number;
  createdAt: number;
  savedAt: number;
  /** Where the draft goes: the project, branch and new branch selected for it. */
  target?: ChatDraftTarget;
};

export type NewChatDraftsSnapshot = { drafts: readonly NewChatDraftSummary[] };

/** A revision starts with the time it was made (draft-storage.ts): the save time of a draft saved before it was recorded. */
function revisionTime(revision: string): number {
  const time = Number.parseInt(revision, 10);
  return Number.isFinite(time) && time > 0 ? time : 0;
}

/** A draft as its chip shows it; null for one with neither text nor files. */
function summarize(id: string, draft: StoredChatDraft): NewChatDraftSummary | null {
  const text = withReferenceNames(draft.message);
  if (!text.trim() && draft.pendingFiles.length === 0) return null;
  const savedAt = draft.savedAt ?? revisionTime(draft.revision);
  return {
    id,
    title: withReferenceNames(titleLine(draft.message)),
    excerpt: text.trim().slice(0, 400),
    files: draft.pendingFiles.length,
    createdAt: draft.createdAt ?? savedAt,
    savedAt,
    ...(draft.target ? { target: draft.target } : {}),
  };
}

/** Newest first, by when each draft was started: a chip keeps its place while its draft is edited. */
function readDrafts(): NewChatDraftsSnapshot {
  const drafts = listChatDrafts(NEW_CHAT_DRAFT_SCOPE)
    .map(({ sessionId, draft }) => summarize(sessionId, draft))
    .filter((draft): draft is NewChatDraftSummary => draft !== null)
    .sort((a, b) => b.createdAt - a.createdAt || b.savedAt - a.savedAt || a.id.localeCompare(b.id));
  return { drafts };
}

const EMPTY: NewChatDraftsSnapshot = { drafts: [] };
let snapshot: NewChatDraftsSnapshot | null = null;
const listeners = new Set<() => void>();
let unsubscribeChanges: (() => void) | null = null;

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  unsubscribeChanges ??= subscribeChatDraftChanges((key) => {
    if (key !== null && !key.startsWith(KEY_PREFIX)) return;
    snapshot = null;
    for (const notify of listeners) notify();
  });
  return () => {
    listeners.delete(listener);
    if (listeners.size > 0) return;
    unsubscribeChanges?.();
    unsubscribeChanges = null;
    snapshot = null;
  };
}

function getSnapshot(): NewChatDraftsSnapshot {
  snapshot ??= readDrafts();
  return snapshot;
}

/** New Chat's drafts in this browser, kept current with this tab's saves and other tabs'. */
export function useNewChatDrafts(): NewChatDraftsSnapshot {
  return useSyncExternalStore(subscribe, getSnapshot, () => EMPTY);
}

/** Delete a draft: its text and its files, from this browser. */
export async function deleteNewChatDraft(id: string): Promise<void> {
  clearChatDraft(NEW_CHAT_DRAFT_SCOPE, id);
  saveChatPendingSend(NEW_CHAT_DRAFT_SCOPE, id, null);
  await clearDraftFiles({ kind: "chat", projectId: NEW_CHAT_DRAFT_SCOPE, sessionId: id });
}

/** Where a stored draft goes. */
export function newChatDraftTarget(id: string): ChatDraftTarget | null {
  return loadChatDraft(NEW_CHAT_DRAFT_SCOPE, id)?.target ?? null;
}

/** A message the queue could not start, moved back to the drafts, as New Chat opens it: its draft, with the
 * message it was (New Chat says where it came from until it is edited), its worker and its browser. */
export type MovedNewChatDraft = { id: string; message: string; workerLabel: string; browserId?: string };

/** A moved draft handed to New Chat from another page (the launch dialog's Move to drafts), in this tab's
 * sessionStorage until New Chat opens it. */
const MOVED_DRAFT_KEY = "r5d:new-chat:moved-draft";

/** Hands a draft moved back from the queue on another page to New Chat, which opens it next: it becomes this tab's
 * draft, and New Chat selects where it goes and its worker and browser (`takeMovedNewChatDraft`). */
export function handOverMovedNewChatDraft(moved: MovedNewChatDraft): void {
  saveTabNewChatDraftId(moved.id);
  try {
    sessionStorage.setItem(MOVED_DRAFT_KEY, JSON.stringify(moved));
  } catch {
    // New Chat opens the draft all the same (this tab's draft), with the account's default worker.
  }
}

/** The moved draft handed over to New Chat in this tab, once: null when there is none. */
export function takeMovedNewChatDraft(): MovedNewChatDraft | null {
  try {
    const raw = sessionStorage.getItem(MOVED_DRAFT_KEY);
    sessionStorage.removeItem(MOVED_DRAFT_KEY);
    const value = JSON.parse(raw ?? "null") as Record<string, unknown> | null;
    if (!value || typeof value.id !== "string" || typeof value.message !== "string" || typeof value.workerLabel !== "string") return null;
    return { id: value.id, message: value.message, workerLabel: value.workerLabel, ...(typeof value.browserId === "string" && value.browserId ? { browserId: value.browserId } : {}) };
  } catch {
    return null;
  }
}
