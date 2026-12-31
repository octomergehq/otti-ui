/**
 * The folders of the person's sidebar (shared/sidebar-folders.ts), read once for the list, the menus and New Chat, and
 * changed here. What a change does shows at once: the folders as they will be, and the chats moved in the list's cached
 * answers. The server's answer holds all folders and takes their place, and the list reads itself again. A move says where
 * things went, with Undo.
 *
 * A move lays the list out once: what the list then asks for is what it already shows (`listMoves`). Only the next chat of
 * the group the chat left isn't known yet; a placeholder keeps its place (`moving`).
 */
import { useMemo, useSyncExternalStore } from "react";
import { api, client, queryClient } from "@/api/client";
import { apiErrorMessage } from "@/api/api-error";
import { branchesAsked, branchPageKey, pageAsked } from "@/app/sidebar/list-data";
import { BRANCHES_FIRST, GROUP_FIRST } from "@/app/sidebar/list-model";
import { toast } from "@/components/ui/toast";
import type { SessionListResponse, SessionTableResponse } from "../../../contract";
import {
  folderGroupKey,
  folderTree,
  NO_FOLDERS,
  type FolderIcon,
  type FolderParent,
  type FolderTree,
  type SidebarFolder,
  type SidebarFolders,
} from "../../../shared/sidebar-folders";
import { sectionGroupKey, DONE_GROUP } from "../../../shared/sidebar-sections";

const FOLDERS_KEY = ["r5dctlFoldersList"];
const LIST_KEY = ["getRecentChats", "seen", "list"];
/** The group of the chats without a project, in the list. */
const WORKSPACE_GROUP = "workspace";

const NO_TREE = folderTree(NO_FOLDERS);

/** The folders as a tree, the same object while they are unchanged; without folders until they are read. */
export function useFolderTree(): { tree: FolderTree; pending: boolean } {
  const query = api.r5dctlFoldersList.useQuery({ queryKey: FOLDERS_KEY, queryData: {} });
  const state = query.data?.status === 200 ? query.data.payload : null;
  const tree = useMemo(() => (state?.folders.length ? folderTree(state as SidebarFolders) : NO_TREE), [state]);
  return { tree, pending: query.isPending };
}

type FoldersAnswer = { status: number; payload: SidebarFolders };
/** The folders as they are now, also for what runs outside a component. */
const foldersNow = (): SidebarFolders => queryClient.getQueryData<FoldersAnswer>(FOLDERS_KEY)?.payload ?? NO_FOLDERS;
const setFolders = (next: SidebarFolders) => queryClient.setQueryData<FoldersAnswer>(FOLDERS_KEY, (previous) => (previous ? { ...previous, payload: { folders: next.folders, projects: next.projects } } : previous));

/** Changes on their way: while one is, no answer takes the place of what a later one already shows. */
let under = 0;

/** Stops the list's requests on their way, which know nothing of a change; what the list shows stays. */
const stopLists = () => queryClient.cancelQueries({ queryKey: LIST_KEY });
/** Reads the lists again. A list asked for the first time is asked again too: by itself its first answer, from before the
 * change, would be taken as a fresh one. */
async function refreshLists() {
  await stopLists();
  await queryClient.invalidateQueries({ queryKey: ["getRecentChats"] });
}

/** Sends a change that `local` shows meanwhile, and `shown` once it is done, with the folders as they are then. `listFirst`:
 * nothing shows before the list was read again, where only the server knows what it will hold. */
async function change<T extends SidebarFolders>(
  local: ((state: SidebarFolders) => SidebarFolders) | null,
  send: () => Promise<{ payload: unknown }>,
  { shown, listFirst = false }: { shown?: () => void; listFirst?: boolean } = {},
): Promise<T> {
  under += 1;
  let read = false;
  try {
    await queryClient.cancelQueries({ queryKey: FOLDERS_KEY });
    if (local) setFolders(local(foldersNow()));
    const answer = (await send()).payload as T;
    if (listFirst && under === 1) {
      read = true;
      await refreshLists();
    }
    shown?.();
    if (under === 1) setFolders(answer);
    return answer;
  } catch (cause) {
    void queryClient.invalidateQueries({ queryKey: FOLDERS_KEY });
    throw cause;
  } finally {
    under -= 1;
    if (under === 0 && !read) void refreshLists();
  }
}

const failed = (what: string) => (cause: unknown) => {
  toast(what, { tone: "error", description: apiErrorMessage(cause, "Please try again.") });
};

/* ---------------------------------------------------------------- folders */

export type NewFolder = { name: string; icon?: FolderIcon | null; parent?: FolderParent; before?: string | null };

/** Creates a folder, with what goes in it at once, and returns it; throws what the server refused, for the dialog to say. */
export async function createFolder(folder: NewFolder, { id = crypto.randomUUID(), chats = [], project }: { id?: string; chats?: readonly MovableChat[]; project?: MovableProject } = {}): Promise<SidebarFolder> {
  const ids = chats.map((chat) => chat.id);
  const from = project ? folderOfProjectNow(project.id) : null;
  const answer = await change<Moved>(
    null,
    () => client.r5dctlFolderCreate({ body: { id, ...folder, ...(ids.length ? { chats: ids } : {}), ...(project ? { projects: [project.id] } : {}) } }),
    // Its chats stand in it from its first moment.
    { shown: () => ids.length && moveInLists(new Set(ids), id) },
  );
  const created = answer.folders.find((one) => one.id === id)!;
  if (ids.length) sayMoved(answer.moved.filter((item) => ids.includes(item.id)), chats, created);
  if (project) sayProjectMoved(project, from, created);
  return created;
}

const replaced = (state: SidebarFolders, id: string, next: Partial<SidebarFolder>): SidebarFolders => ({ ...state, folders: state.folders.map((folder) => (folder.id === id ? { ...folder, ...next } : folder)) });

/** Renames a folder or changes its icon; throws what the server refused. */
export const updateFolder = (id: string, next: { name?: string; icon?: FolderIcon | null }) => change((state) => replaced(state, id, next), () => client.r5dctlFolderUpdate({ params: { folderId: id }, body: next }));

/** Where a folder is: its parent, and the folder after it there (null: it is the last). */
export function placeOfFolder(tree: FolderTree, folder: SidebarFolder): { parent: FolderParent; before: string | null } {
  const parent = tree.parentOf(folder);
  const beside = tree.childrenOf(parent);
  return { parent, before: beside[beside.findIndex((other) => other.id === folder.id) + 1]?.id ?? null };
}

/** The folders with one moved, as the server moves it. */
function folderMoved(state: SidebarFolders, id: string, parent: FolderParent, before: string | null): SidebarFolders {
  const tree = folderTree(state);
  const folder = tree.byId.get(id);
  if (!folder) return state;
  const projectId = parent && "projectId" in parent ? parent.projectId : parent ? (tree.byId.get(parent.folderId)?.projectId ?? null) : null;
  const along = new Set(tree.within(id).filter((inner) => inner.projectId === folder.projectId).map((inner) => inner.id));
  const moved = { ...folder, parentId: parent && "folderId" in parent ? parent.folderId : null, projectId };
  const rest = state.folders.filter((other) => other.id !== id).map((other) => (along.has(other.id) ? { ...other, projectId } : other));
  const at = before ? rest.findIndex((other) => other.id === before) : -1;
  return { ...state, folders: at < 0 ? [...rest, moved] : [...rest.slice(0, at), moved, ...rest.slice(at)] };
}

const sendFolder = (id: string, parent: FolderParent, before: string | null) =>
  change((state) => folderMoved(state, id, parent, before), () => client.r5dctlFolderUpdate({ params: { folderId: id }, body: { parent, before } }));

/** What a folder leaves to stand at the top level of the list, or of its project: the project it is of, or the outermost
 * folder around it. `projectName` names a project. */
export function aroundFolder(tree: FolderTree, folder: SidebarFolder, projectName: (projectId: string) => string): { project: string | null; folder: string | null } {
  let outermost: SidebarFolder | undefined;
  for (let next = folder.parentId; next; next = outermost?.parentId ?? null) outermost = tree.byId.get(next);
  return { project: folder.projectId ? projectName(folder.projectId) : null, folder: outermost?.name ?? null };
}

/** Where a folder goes, in the words that follow "moved": to a folder or a project, or out of what it is in. */
export function folderWay(tree: FolderTree, folder: SidebarFolder, to: FolderParent, projectName: (projectId: string) => string): string {
  const around = aroundFolder(tree, folder, projectName);
  if (to && "folderId" in to) return `to ${tree.byId.get(to.folderId)?.name ?? ""}`;
  if (to && to.projectId !== folder.projectId) return `to ${projectName(to.projectId)}`;
  return `out of ${(to ? around.folder : (around.project ?? around.folder)) ?? ""}`;
}

/** Moves a folder; with another parent it says so (`way`: `folderWay`), with Undo. */
export async function moveFolder(tree: FolderTree, folder: SidebarFolder, to: { parent: FolderParent; before: string | null }, way: string) {
  const from = placeOfFolder(tree, folder);
  const refused = failed(`Could not move ${folder.name}`);
  try {
    await sendFolder(folder.id, to.parent, to.before);
  } catch (cause) {
    return refused(cause);
  }
  if (JSON.stringify(from.parent) === JSON.stringify(to.parent)) return;
  toast(`${folder.name} moved ${way}`, { actions: [{ label: "Undo", onClick: () => void sendFolder(folder.id, from.parent, from.before).catch(refused) }] });
}

/** Deletes a folder. What it held moves up; an empty one can be brought back as it was. */
export async function deleteFolder(tree: FolderTree, folder: SidebarFolder, empty: boolean) {
  const { parent, before } = placeOfFolder(tree, folder);
  try {
    // Its chats go among others, as the list has them then: its row and they move in the same moment.
    await change(null, () => client.r5dctlFolderDelete({ params: { folderId: folder.id } }), { listFirst: !empty });
  } catch (cause) {
    return failed(`Could not delete ${folder.name}`)(cause);
  }
  toast(`${folder.name} deleted`, {
    actions: empty ? [{ label: "Undo", onClick: () => void createFolder({ name: folder.name, icon: folder.icon, parent, before }, { id: folder.id }).catch(failed(`Could not bring ${folder.name} back`)) }] : [],
  });
}

/* ------------------------------------------------- what is in the folders */

/** A chat to move, by its main session. */
export type MovableChat = { id: string; name: string };
/** A project to move: its ID, or a team project's key in the list. */
export type MovableProject = { id: string; label: string };

const places = (folderId: string | null, items: { chats?: string[]; projects?: string[] }) => client.r5dctlFolderPlace({ body: { folderId, ...items } });

type Moved = SidebarFolders & { moved: Array<{ id: string; from: string | null }>; missing: string[] };

async function putChats(chats: readonly string[], folderId: string | null): Promise<Moved> {
  void stopLists();
  const before = listMoves;
  moveInLists(new Set(chats), folderId);
  try {
    return await change<Moved>(null, () => places(folderId, { chats: [...chats] }));
  } catch (cause) {
    setListMoves(before);
    throw cause;
  }
}

const chatsNamed = (chats: readonly MovableChat[], count = chats.length) => (count === 1 && chats.length === 1 ? chats[0]!.name : `${count} ${count === 1 ? "chat" : "chats"}`);
const chatsRefused = (chats: readonly MovableChat[]) => failed(`Could not move ${chatsNamed(chats)}`);

/** Says that chats moved, with Undo, which puts each back where it was. */
function sayMoved(moved: Moved["moved"], chats: readonly MovableChat[], folder: Pick<SidebarFolder, "name"> | null) {
  if (!moved.length) return;
  const undo = async () => {
    for (const from of new Set(moved.map((chat) => chat.from))) await putChats(moved.filter((chat) => chat.from === from).map((chat) => chat.id), from);
  };
  const where = folder ? `to ${folder.name}` : `out of ${moved.length === 1 ? "its folder" : "their folders"}`;
  toast(`${chatsNamed(chats, moved.length)} moved ${where}`, { actions: [{ label: "Undo", onClick: () => void undo().catch(chatsRefused(chats)) }] });
}

/** Moves chats into a folder, or out of theirs. */
export async function moveChats(chats: readonly MovableChat[], folder: Pick<SidebarFolder, "id" | "name"> | null) {
  try {
    sayMoved((await putChats(chats.map((chat) => chat.id), folder?.id ?? null)).moved, chats, folder);
  } catch (cause) {
    chatsRefused(chats)(cause);
  }
}

const projectPlaced = (state: SidebarFolders, projectId: string, folderId: string | null): SidebarFolders => ({
  ...state,
  projects: [...state.projects.filter((place) => place.projectId !== projectId), ...(folderId ? [{ projectId, folderId }] : [])],
});
const putProject = (id: string, folderId: string | null) => change((state) => projectPlaced(state, id, folderId), () => places(folderId, { projects: [id] }));

const projectRefused = (project: MovableProject) => failed(`Could not move ${project.label}`);
const sayProjectMoved = (project: MovableProject, from: string | null, folder: Pick<SidebarFolder, "name"> | null) =>
  toast(folder ? `${project.label} moved to ${folder.name}` : `${project.label} moved out of its folder`, { actions: [{ label: "Undo", onClick: () => void putProject(project.id, from).catch(projectRefused(project)) }] });

/** Moves a project into a folder, or out of its own, and says so, with Undo. */
export async function moveProject(tree: FolderTree, project: MovableProject, folder: Pick<SidebarFolder, "id" | "name"> | null) {
  const from = tree.folderOfProject(project.id);
  if (from === (folder?.id ?? null)) return;
  try {
    await putProject(project.id, folder?.id ?? null);
  } catch (cause) {
    return projectRefused(project)(cause);
  }
  sayProjectMoved(project, from, folder);
}

/** The folder a project is in now, also outside a component; null in none. */
export const folderOfProjectNow = (projectId: string): string | null => folderTree(foldersNow()).folderOfProject(projectId);

/** Reads the folders again after a project was added, archived or unarchived: it and its repository's team project are in
 * one folder, and the list shows one of the two. */
export const refreshProjectFolders = () => queryClient.invalidateQueries({ queryKey: FOLDERS_KEY });

/* ------------------------------------------------------ the list's answers */

/** How many more than its page a group shows since chats moved, so that a chat put among the ones it shows takes none of
 * them out: chats by the group's key, or by branch a branch's by `branchPageKey`, and there the branches by the group's. */
export type ListGrowth = { chats: ReadonlyMap<string, number>; branches: ReadonlyMap<string, number> };
/** What moves ask of the list's pages, for as long as the app is open: the chats moved, which stay listed where they were
 * put, also beyond the page there; the groups they were put in (`groups`), whose rows are asked for also while they are
 * closed, so that they are at hand when one opens; and how the groups grew or shrank, for each view of the list (`growth`),
 * whose pages it adds to. */
export type ListMoves = { moved: readonly string[]; groups: readonly string[]; growth: ReadonlyMap<string, ListGrowth> };
export const NO_GROWTH: ListGrowth = { chats: new Map(), branches: new Map() };
let listMoves: ListMoves = { moved: [], groups: [], growth: new Map() };
const listMovesHeard = new Set<() => void>();
function setListMoves(next: ListMoves) {
  listMoves = next;
  for (const heard of listMovesHeard) heard();
}
export const useListMoves = (): ListMoves =>
  useSyncExternalStore(
    (heard) => {
      listMovesHeard.add(heard);
      return () => listMovesHeard.delete(heard);
    },
    () => listMoves,
  );
/** The list has a view's pages alone from here on: how the others' grew goes with them. */
export const growOnly = (view: string) => setListMoves({ ...listMoves, growth: new Map([...listMoves.growth].filter(([key]) => key === view)) });
/** At most this many moved chats stay listed beyond a page, the last ones moved: what a request names. */
const MOVED_MAX = 100;
/** And of this many groups they were put in, the rows are at hand while they are closed. */
const MOVED_GROUPS_MAX = 10;

/** The list's answer while a move is on its way: the chats moved, without the server's word on what takes their place. */
export type ListAnswer = SessionListResponse & { moving?: true };

type ListOrder = "activity" | "created" | "name";
/** What a list's key asks of its groups' pages (`useSessionListQuery`). */
type ListPages = Parameters<typeof pageAsked>[0] & Parameters<typeof branchesAsked>[0];
type ListedRow = SessionListResponse["sessions"][number] | SessionListResponse["teammates"][number];
/** The group a chat's row is in without a folder. */
const projectGroup = (row: ListedRow): string => ("group" in row ? row.group : row.target.type === "project" ? row.target.projectId : WORKSPACE_GROUP);
const branchOf = (row: ListedRow): string => ("group" in row ? (row.branchName ?? "") : row.target.type === "project" ? row.target.branchName : "");

/** An answer's chats by their ID, in the server's order (`before`), and by branch those of `roots` on one, the first first. */
function chatsOf(list: ListAnswer, order: ListOrder = "activity") {
  const rows = new Map<string, ListedRow>([...list.sessions, ...list.teammates].map((row) => [row.id, row]));
  const before = (left: string, right: string) => {
    const [one, other] = [rows.get(left), rows.get(right)];
    if (!one || !other) return 0;
    if (order === "name") return (one.name ?? "\uffff").toLowerCase() < (other.name ?? "\uffff").toLowerCase() ? -1 : 1;
    const at = (row: ListedRow) => (order === "created" ? (row.createdAt ?? "") : row.activeAt);
    return at(one) > at(other) ? -1 : 1;
  };
  const branch = (id: string) => { const row = rows.get(id); return row && branchOf(row); };
  return { rows, before, branch, on: (name: string, roots: readonly string[]) => roots.filter((id) => branch(id) === name).sort(before) };
}

/** The group a chat's row is in: its section's, else its folder's or its project's; `done` for one that stands there. */
const groupOfRow = (row: ListedRow): string => (row.inDone ? DONE_GROUP : row.sectionId ? sectionGroupKey(row.sectionId) : row.folderId ? folderGroupKey(row.folderId) : projectGroup(row));

/** The list with chats moved to a folder, or out of theirs, as the server's next answer will have it: their rows' groups,
 * with their numbers. A chat it doesn't hold moves with that answer. */
export function withChatsMoved(list: ListAnswer, chats: ReadonlySet<string>, folderId: string | null, order?: ListOrder): ListAnswer {
  const placed = [...list.sessions, ...list.teammates].filter((row) => chats.has(row.id) && (row.folderId ?? null) !== folderId);
  if (!placed.length) return list;
  // A chat in a section, or one that is done, stays there, whatever its folder is.
  const moves = placed.flatMap((row) => (row.sectionId || row.inDone ? [] : [{ row, from: groupOfRow(row), to: folderId ? folderGroupKey(folderId) : projectGroup(row) }]));
  return { ...list, ...placedRows(list, chats, folderId), groups: regrouped(list, moves, order), ...(moves.length ? { moving: true } : {}) };
}

/** The list with chats moved to Done, as the server's next answer will have it: they stand with those that are, but the open one
 * (`stays`), which keeps its place. */
export function withChatsDone(list: ListAnswer, chats: ReadonlySet<string>, stays: string | undefined, order?: ListOrder): ListAnswer {
  const rows = list.sessions.filter((row) => chats.has(row.id) && !row.done);
  if (!rows.length) return list;
  const moves = rows.flatMap((row) => (row.id === stays || row.inDone ? [] : [{ row, from: groupOfRow(row), to: DONE_GROUP }]));
  const goes = new Set(moves.map(({ row }) => row.id)), ids = new Set(rows.map((row) => row.id));
  return {
    ...list,
    sessions: list.sessions.map((row) => {
      if (!ids.has(row.id)) return row;
      const { unseen: _unseen, sectionId, ...rest } = row;
      return { ...rest, done: true as const, ...(goes.has(row.id) ? { inDone: true as const } : sectionId ? { sectionId } : {}) };
    }),
    groups: regrouped(list, moves, order),
    counts: { ...list.counts, unseen: Math.max(0, list.counts.unseen - rows.filter((row) => row.unseen).length) },
    ...(moves.length ? { moving: true } : {}),
  };
}

/** The groups of the list with chats in others than they were in, with their numbers. */
function regrouped(list: ListAnswer, moves: ReadonlyArray<{ row: ListedRow; from: string; to: string }>, order?: ListOrder): ListAnswer["groups"] {
  const { before, on } = chatsOf(list, order);
  const groups = new Map(list.groups.map((group) => [group.key, group]));
  /** The branches `group` lists once one more (`by`: 1) or one less (-1) of `row`'s is among its `roots`: that branch where
   * its first chat stands, as the server orders them, and gone with its last. */
  const branchesWith = (group: SessionListResponse["groups"][number], roots: readonly string[], row: ListedRow, by: 1 | -1) => {
    if (!group.branches) return {};
    const name = branchOf(row), known = group.branches.find((branch) => branch.branchName === name);
    const others = group.branches.filter((branch) => branch !== known), total = Math.max(0, (known?.total ?? 0) + by);
    if (!total) return { branches: others, branchTotal: Math.max(others.length, (group.branchTotal ?? 0) - 1) };
    const own = on(name, roots)[0];
    const after = own === undefined ? group.branches.indexOf(known!) : others.findIndex((branch) => { const other = on(branch.branchName, roots)[0]; return other !== undefined && before(own, other) < 0; });
    const at = after < 0 ? others.length : after;
    return { branches: [...others.slice(0, at), { branchName: name, total }, ...others.slice(at)], branchTotal: (group.branchTotal ?? 0) + (known ? 0 : 1) };
  };
  for (const { row, from, to } of moves) {
    const { id } = row, source = groups.get(from);
    if (source) {
      const roots = source.roots.filter((root) => root !== id);
      groups.set(from, { ...source, roots, total: Math.max(0, source.total - 1), ...branchesWith(source, roots, row, -1) });
    }
    const target = groups.get(to) ?? {
      key: to, kind: to === DONE_GROUP ? ("done" as const) : ("folder" as const), projectId: null, roots: [], total: 0, asking: false, running: false, unseen: false, todo: false, archivedBranches: 0, archivedSessions: 0, archivedTeammates: 0,
      teams: [], hiddenTeams: [], repositoryKey: null, activeAt: null, name: null,
    };
    const roots = target.roots.includes(id) ? target.roots : [...target.roots, id].sort(before);
    groups.set(to, { ...target, roots, total: target.total + 1, ...branchesWith(target, roots, row, 1) });
  }
  return [...groups.values()];
}

/** How the groups grew once chats moved, over what `query`, the list's key's, asks for: a page lists what shows and no more,
 * up to the last of its own that keeps its place. What came or went before that one did so on the page; what stands behind it
 * is listed by name (`moved`). A group's first few chats fill up again, and a project's branches once none is left. By
 * branch, one whose latest chat left may stand behind the others: its next chat's name keeps it listed (`named`). */
function grownWith(before: ListAnswer, after: ListAnswer, query: { order?: ListOrder } & ListPages, growth: ListGrowth, named: Set<string>): ListGrowth {
  const next = { chats: new Map(growth.chats), branches: new Map(growth.branches) };
  const { branch: branchOfChat, on } = chatsOf(before, query.order);
  const was = new Map(before.groups.map((group) => [group.key, group]));
  /** Sizes a page that listed `old`, of `total`, for what it lists `now`, and answers how much of it is on the page. */
  const sized = (kind: keyof ListGrowth, key: string, page: number, total: number, old: readonly string[], now: readonly string[], keepsPlace: (id: string) => boolean, least: (left: number) => number): number => {
    const asked = page + (next[kind].get(key) ?? 0);
    // It lists all there are, and goes on to; or its answer is still on its way.
    if (!page || old.length >= total || old.length < asked) {
      if (page) next[kind].set(key, Math.max(asked, now.length) - page);
      return now.length;
    }
    const own = new Set(old.slice(0, asked).filter(keepsPlace));
    const left = now.findLastIndex((id) => own.has(id)) + 1;
    next[kind].set(key, Math.max(least(left), left) - page);
    return left;
  };
  for (const group of after.groups) {
    const old = was.get(group.key);
    if (old?.roots === group.roots) continue;
    const [had, has] = [old?.roots ?? [], group.roots];
    const chats = (key: string, page: number, total: number, hadHere: readonly string[], hasHere: readonly string[]) => sized("chats", key, page, total, hadHere, hasHere, () => true, () => Math.min(page, GROUP_FIRST));
    if (!group.branches) {
      chats(group.key, pageAsked(query, group.key), old?.total ?? 0, had, has);
      continue;
    }
    const names = group.branches.map((branch) => branch.branchName), page = branchesAsked(query, group.key);
    const listed = sized("branches", group.key, page, old?.branchTotal ?? 0, (old?.branches ?? []).map((branch) => branch.branchName), names, (name) => on(name, had)[0] === on(name, has)[0], (left) => (left ? 0 : Math.min(page, BRANCHES_FIRST)));
    for (const name of names.slice(listed)) for (const first of on(name, has).slice(0, 1)) named.add(first);
    for (const name of new Set([...had, ...has].map((id) => branchOfChat(id) ?? "")))
      chats(branchPageKey(group.key, name), pageAsked(query, group.key, name), old?.branches?.find((branch) => branch.branchName === name)?.total ?? 0, on(name, had), on(name, has));
  }
  return next;
}

/** An answer's rows with the folder the moved chats are in now. */
function placedRows({ sessions, teammates }: Pick<SessionListResponse, "sessions" | "teammates">, chats: ReadonlySet<string>, folderId: string | null) {
  const placed = <T extends ListedRow>(row: T): T => (chats.has(row.id) ? { ...row, folderId: folderId ?? undefined } : row);
  return { sessions: sessions.map(placed), teammates: teammates.map(placed) };
}

/** The answers kept under the list's key that hold chats' rows, the last one read first: the sidebar's own, and the pages of a
 * table of chats, which have no groups (sessions/table-data.ts keeps a table's other answers there too). `shows`: it is on
 * the screen. */
type RowsAnswer = { status: 200; payload: ListAnswer | SessionTableResponse };
function rowsAnswers(): Array<{ key: readonly unknown[]; answer: RowsAnswer; shows: boolean }> {
  return queryClient
    .getQueryCache()
    .findAll({ queryKey: LIST_KEY })
    .sort((left, right) => right.state.dataUpdatedAt - left.state.dataUpdatedAt)
    .flatMap((query) => {
      const answer = query.state.data as RowsAnswer | undefined;
      return answer?.status === 200 && Array.isArray(answer.payload.sessions) && Array.isArray(answer.payload.teammates) ? [{ key: query.queryKey, answer, shows: query.getObserversCount() > 0 }] : [];
    });
}

/** A chat's row as the app read it last, by its main session; undefined where no answer holds the chat. */
function rowNow(chatId: string): ListedRow | undefined {
  for (const { answer } of rowsAnswers()) {
    const row: ListedRow | undefined = answer.payload.sessions.find((session) => session.id === chatId) ?? answer.payload.teammates.find((session) => session.id === chatId);
    if (row) return row;
  }
  return undefined;
}
/** The folder a chat is in as the app read it last: null in none, undefined where no answer holds the chat. */
export function folderOfChatNow(chatId: string): string | null | undefined {
  const row = rowNow(chatId);
  return row && (row.folderId ?? null);
}
/** Whether a chat of the user's is done, as the sidebar's list had it last; a table's rows say it themselves. */
export function doneNow(chatId: string): boolean {
  return rowsAnswers().some(({ answer }) => "groups" in answer.payload && answer.payload.sessions.some((row) => row.id === chatId && row.done));
}

/** Shows chats moved to Done in the list's answers at hand, before the server's next one. `stays`: the chat the list marks,
 * which keeps its place there until another opens. */
export async function moveToDoneInLists(chats: ReadonlySet<string>, stays: string | undefined) {
  await stopLists();
  for (const { key, answer } of rowsAnswers()) {
    const { payload } = answer;
    if ("groups" in payload) queryClient.setQueryData(key, { ...answer, payload: withChatsDone(payload, chats, stays, (key[3] as { order?: ListOrder } | undefined)?.order) });
  }
}

/** The view of the list a key's query is a page of (`useSessionListQuery`). */
const viewOf = (key: readonly unknown[]) => String(key[LIST_KEY.length + 1]);
/** The other pages of `key`'s view on the screen whose first answer is still on its way: `key`'s shows meanwhile. */
const awaitedPages = (key: readonly unknown[]) =>
  queryClient
    .getQueryCache()
    .findAll({ queryKey: LIST_KEY, type: "active" })
    .flatMap((query) => (query.state.data === undefined && viewOf(query.queryKey) === viewOf(key) ? [query.queryKey] : []));

function moveInLists(chats: ReadonlySet<string>, folderId: string | null) {
  const growth = new Map(listMoves.growth), named = new Set<string>();
  const into = new Set(folderId === null ? [] : [folderGroupKey(folderId)]);
  const answers = rowsAnswers().map((answer) => ({ ...answer, awaited: false }));
  const latest = answers.find(({ answer }) => "groups" in answer.payload);
  const pages = latest ? awaitedPages(latest.key).map((key) => ({ ...latest, key, shows: true, awaited: true })) : [];
  for (const { key, answer, shows, awaited } of [...pages, ...answers]) {
    const { payload } = answer;
    if (folderId === null) for (const row of [...payload.sessions, ...payload.teammates]) if (chats.has(row.id)) into.add(projectGroup(row));
    if (!("groups" in payload)) {
      queryClient.setQueryData(key, { ...answer, payload: { ...payload, ...placedRows(payload, chats, folderId) } });
      continue;
    }
    const query = (key[3] ?? {}) as { order?: ListOrder } & ListPages;
    const moved = withChatsMoved(payload, chats, folderId, query.order);
    if (shows) growth.set(viewOf(key), grownWith(payload, moved, query, growth.get(viewOf(key)) ?? NO_GROWTH, named));
    queryClient.setQueryData(key, { ...answer, payload: awaited ? { ...moved, moving: true } : moved });
  }
  setListMoves({ moved: [...new Set([...named, ...chats, ...listMoves.moved])].slice(0, MOVED_MAX), groups: [...new Set([...into, ...listMoves.groups])].slice(0, MOVED_GROUPS_MAX), growth });
}
