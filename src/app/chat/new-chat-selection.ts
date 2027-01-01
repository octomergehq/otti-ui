import { useCallback } from "react";
import { useNavigate } from "@richie-router/react";
import { client, queryClient } from "@/api/client";
import { isAppSidebar } from "@/app/phone/bridge";
import { said, tellPage } from "@/app/phone/sidebar-view";
import { APP_ROUTE_PATHS } from "@/app/route-paths";
import type { SidebarFolder } from "../../../shared/sidebar-folders";

export const NEW_CHAT_SELECTION_KEY = "r5d:new-chat-selection";
// The worker is an account default or a choice for this session, not a remembered
// last-used preference. Only where the chat goes carries over to the next chat.
/**
 * Where New Chat starts the next chat: a project's branch (a `projectId` that is "" or no longer available stands for
 * the most recently active project, a `branchName` that is "" or gone for its primary branch), or no project at all
 * (`workspace`): a workspace chat, in the account's workspace.
 */
export type NewChatSelection = { workspace?: false; projectId: string; branchName: string } | { workspace: true };
const emptySelection: NewChatSelection = { projectId: "", branchName: "" };

function selectionOf(value: unknown): NewChatSelection | null {
  if (!value || typeof value !== "object" || Array.isArray(value)) return null;
  const record = value as Record<string, unknown>;
  if (record.workspace === true) return { workspace: true };
  return {
    projectId: typeof record.projectId === "string" ? record.projectId : "",
    branchName: typeof record.branchName === "string" ? record.branchName : "",
  };
}

function parseSelection(raw: string | null): NewChatSelection | null {
  try {
    return selectionOf(JSON.parse(raw ?? "null"));
  } catch {
    return null;
  }
}

function readSelection(storage: () => Storage): NewChatSelection | null {
  try {
    return parseSelection(storage().getItem(NEW_CHAT_SELECTION_KEY));
  } catch {
    return null;
  }
}

/**
 * Where New Chat opens with: this tab's choice, which a reload keeps together with the draft the tab edits
 * (new-chat-drafts.ts), else the last one made in any tab of this browser.
 */
export function loadNewChatSelection(): NewChatSelection {
  return readSelection(() => sessionStorage) ?? readSelection(() => localStorage) ?? { ...emptySelection };
}

/** This tab's selection, and the one a new tab opens with. */
export function saveNewChatSelection(selection: NewChatSelection) {
  const value = JSON.stringify(selection.workspace ? { workspace: true } : { projectId: selection.projectId, branchName: selection.branchName });
  for (const storage of [() => sessionStorage, () => localStorage]) {
    try {
      storage().setItem(NEW_CHAT_SELECTION_KEY, value);
    } catch {
      /* Storage can be disabled or full. */
    }
  }
}

/** The folder of the sidebar the next chat starts in, while New Chat was opened from one: this tab's, for one chat. */
const NEW_CHAT_FOLDER_KEY = "r5d:new-chat-folder";

export function loadNewChatFolder(): string | null {
  try {
    return sessionStorage.getItem(NEW_CHAT_FOLDER_KEY) || null;
  } catch {
    return null;
  }
}

export function saveNewChatFolder(folderId: string | null) {
  try {
    if (folderId) sessionStorage.setItem(NEW_CHAT_FOLDER_KEY, folderId);
    else sessionStorage.removeItem(NEW_CHAT_FOLDER_KEY);
  } catch {
    /* Storage can be disabled: the chat starts in no folder. */
  }
}

/** The event `chooseNewChatSelection` sends, with the selection as its detail: New Chat, when it is open, takes it. */
export const NEW_CHAT_SELECTION_EVENT = "r5d:new-chat-selection";

/** This tab's choice of where the next chat goes, made elsewhere, that New Chat has yet to take (it opens next). */
const NEW_CHAT_CHOSEN_KEY = "r5d:new-chat-chosen";

/**
 * Another part of the page chose where the next chat goes (a project's `+` in the sidebar, a branch's New chat,
 * New chat on a branch, the workspace chats' `+`): it is saved for New Chat to open with, and New Chat, if it is
 * already open, takes it at once, since a navigation to the page it is on doesn't open it again. Either way the choice
 * wins over the new branch the composer's draft remembers (`newChatSelectionChosen`). `folderId`: the folder of the
 * sidebar the chat starts in; without it, in none, whatever was chosen before. In the iPhone app's own sidebar, a view apart
 * from the page, it is the page's to keep.
 */
export function chooseNewChatSelection(selection: NewChatSelection, folderId: string | null = null) {
  if (isAppSidebar) return tellPage({ newChat: { selection, folderId } });
  saveNewChatSelection(selection);
  saveNewChatFolder(folderId);
  try {
    sessionStorage.setItem(NEW_CHAT_CHOSEN_KEY, "1");
  } catch {
    /* Storage can be disabled: New Chat opens with the draft's new branch, if it has one. */
  }
  window.dispatchEvent(new CustomEvent<NewChatSelection>(NEW_CHAT_SELECTION_EVENT, { detail: selection }));
}

/** The page takes what was chosen in that sidebar. */
export function takeNewChatSelection(chosen: unknown) {
  const selection = selectionOf(said(chosen, "selection"));
  const folderId = said(chosen, "folderId");
  if (selection) chooseNewChatSelection(selection, typeof folderId === "string" ? folderId : null);
}

/** New chat in a folder of the sidebar: where New Chat would open, in the folder's project where it is in one. */
export function chooseNewChatFolder(folder: Pick<SidebarFolder, "id" | "projectId">) {
  const last = loadNewChatSelection();
  const there = folder.projectId === null || (!last.workspace && last.projectId === folder.projectId);
  chooseNewChatSelection(there ? last : { projectId: folder.projectId!, branchName: "" }, folder.id);
}

/** Whether New Chat, opening now, opens with a choice made elsewhere (`chooseNewChatSelection`): it then leaves out the
 * new branch its draft remembers, as it does when it takes the choice while open. */
export function newChatSelectionChosen(): boolean {
  try {
    return sessionStorage.getItem(NEW_CHAT_CHOSEN_KEY) === "1";
  } catch {
    return false;
  }
}

/** New Chat took the choice. */
export function forgetNewChatSelectionChosen() {
  try {
    sessionStorage.removeItem(NEW_CHAT_CHOSEN_KEY);
  } catch {
    /* Nothing was kept. */
  }
}

type Navigate = ReturnType<typeof useNavigate>;

/**
 * What every New chat does: it opens New Chat with where it was used chosen, a project's branch (a
 * branch's header and page, a branch's row, a chat's menu, a branch only on the remote once it is added, a branch just
 * created) or a project with its branch left to New Chat (`branchName` ""). The first message, the model and the
 * worker are chosen there, and the queue under the composer creates the chat when it is sent: no button creates an
 * empty session. A branch created or added just now must be in the project's branch list New Chat reads first
 * (`refreshNewChatBranches`), or New Chat takes the primary branch instead.
 */
export function openNewChat(navigate: Navigate, selection: NewChatSelection, folderId: string | null = null) {
  chooseNewChatSelection(selection, folderId);
  void navigate({ to: APP_ROUTE_PATHS.newChat });
}

/** `openNewChat` with the router's navigation. */
export function useOpenNewChat(): (selection: NewChatSelection, folderId?: string | null) => void {
  const navigate = useNavigate();
  return useCallback((selection: NewChatSelection, folderId: string | null = null) => openNewChat(navigate, selection, folderId), [navigate]);
}

/**
 * Before New Chat opens on a branch created or added just now: the project's branch list, which New Chat reads, is read
 * again, also where a copy of it is kept that no list shows now (a copy read minutes ago is still fresh to the cache).
 * New Chat takes the primary branch for a branch its list doesn't have. A list that can't be read now is New Chat's to
 * read.
 */
export async function refreshNewChatBranches(projectId: string) {
  try {
    await queryClient.fetchQuery({ queryKey: ["getProjectBranches", projectId], queryFn: () => client.getProjectBranches({ params: { projectId } }), staleTime: 0 });
  } catch {
    // New Chat reads it itself.
  }
}

/** The branch a new chat goes to: the one chosen while it still exists, else the project's primary branch, else its
 * first. */
export function resolveNewChatBranch(branchName: string, branches: { branchName: string; deletion?: unknown }[], primaryBranch: string | null | undefined): string {
  const available = branches.filter((branch) => !branch.deletion);
  const has = (name: string | null | undefined) => !!name && available.some((branch) => branch.branchName === name);
  return has(branchName) ? branchName : has(primaryBranch) ? primaryBranch! : (available[0]?.branchName ?? "");
}
