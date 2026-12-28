/**
 * Folders of a person's sidebar. A project is where a chat's code is; a folder is where the person keeps the chat, whatever
 * its project. A chat is in one folder or in none, and a project can be put in a folder too. Folders nest, in each other
 * and in a project, whose folders hold that project's chats alone.
 *
 * What may go where is decided here, for the app, which offers only that, and for the server, which refuses the rest.
 */
import { ICON_COLORS, iconText, isEmoji, type IconColor } from "./project-icon";

export const FOLDER_NAME_MAX_LENGTH = 80;
/** How many folders an account has at most. */
export const FOLDERS_MAX = 500;
/** How deep the list nests: a folder is a level, and so is a project in one or around one. */
export const FOLDER_LEVELS = 4;
/** How many chats and projects one request moves at most. */
export const FOLDER_MOVE_MAX = 1000;

/** What a person chose of a folder's icon: a color, and an emoji in the folder's place. What is absent is automatic. */
export type FolderIcon = { color?: IconColor; emoji?: string };

export type SidebarFolder = {
  id: string;
  name: string;
  icon: FolderIcon | null;
  /** The folder it is in; null at the top level of the list, or of its project. */
  parentId: string | null;
  /** The project it is in, also through other folders; null outside one. */
  projectId: string | null;
};

/** The folders, each parent's in their order, and the projects that are in one (a project by its ID, a team project by
 * its key in the list, `repo:<repository key>`). */
export type SidebarFolders = { folders: SidebarFolder[]; projects: Array<{ projectId: string; folderId: string }> };
export const NO_FOLDERS: SidebarFolders = { folders: [], projects: [] };

/** Where a folder goes: the top level of the list, a folder, or a project. */
export type FolderParent = { folderId: string } | { projectId: string } | null;

const GROUP_PREFIX = "folder:";
/** A folder's group in the sidebar's list. */
export const folderGroupKey = (folderId: string) => `${GROUP_PREFIX}${folderId}`;
/** The folder a group of the list is; null for any other group. */
export const folderOfGroup = (group: string): string | null => (group.startsWith(GROUP_PREFIX) ? group.slice(GROUP_PREFIX.length) : null);

const HIDDEN_CHARACTERS = /[\p{Cc}\p{Cs}\p{Cn}\u2028\u2029\u202a-\u202e\u2066-\u2069]/u;
/** `value` as a folder's name: one line of text; null for anything else. */
export function folderName(value: string): string | null {
  const name = value.normalize("NFC").trim();
  return name && [...name].length <= FOLDER_NAME_MAX_LENGTH && !HIDDEN_CHARACTERS.test(name) ? name : null;
}

/** `value` as a folder's emoji: one emoji; null for anything else. */
export function folderEmoji(value: string): string | null {
  const text = iconText(value);
  return text && isEmoji(text) ? text : null;
}

/** The folders as a tree. Every lookup takes an ID that may be gone, as the list and the folders are read apart. */
export function folderTree(state: SidebarFolders) {
  const byId = new Map(state.folders.map((folder) => [folder.id, folder]));
  const placeOf = new Map(state.projects.flatMap(({ projectId, folderId }) => (byId.has(folderId) ? [[projectId, folderId] as const] : [])));
  const children = new Map<string, SidebarFolder[]>();
  const keyOf = (parent: FolderParent) => (parent === null ? "" : "folderId" in parent ? `f:${parent.folderId}` : `p:${parent.projectId}`);
  const parentOf = (folder: SidebarFolder): FolderParent => (folder.parentId ? { folderId: folder.parentId } : folder.projectId ? { projectId: folder.projectId } : null);
  for (const folder of state.folders) {
    const key = keyOf(parentOf(folder));
    const siblings = children.get(key);
    if (siblings) siblings.push(folder);
    else children.set(key, [folder]);
  }
  const projects = new Map<string, string[]>();
  for (const [projectId, folderId] of placeOf) projects.set(folderId, [...(projects.get(folderId) ?? []), projectId]);

  const childrenOf = (parent: FolderParent): readonly SidebarFolder[] => children.get(keyOf(parent)) ?? [];
  const projectsIn = (folderId: string): readonly string[] => projects.get(folderId) ?? [];
  const folderOfProject = (projectId: string): string | null => placeOf.get(projectId) ?? null;
  /** The folders and projects around a folder or a project, the nearest first. */
  const above = (item: { folderId: string } | { projectId: string }): Array<{ folderId: string } | { projectId: string }> => {
    const found: Array<{ folderId: string } | { projectId: string }> = [];
    for (let current: FolderParent = item; found.length <= FOLDERS_MAX; ) {
      const folder: SidebarFolder | undefined = "folderId" in current ? byId.get(current.folderId) : undefined;
      const place: string | null = "projectId" in current ? folderOfProject(current.projectId) : null;
      const next: FolderParent = folder ? parentOf(folder) : place ? { folderId: place } : null;
      if (!next) break;
      found.push(next);
      current = next;
    }
    return found;
  };
  /** A folder with every folder in it, at any depth, also through a project in it. */
  const within = (folderId: string): SidebarFolder[] => {
    const folder = byId.get(folderId);
    if (!folder) return [];
    return [folder, ...childrenOf({ folderId }).flatMap((child) => within(child.id)), ...projectsIn(folderId).flatMap((projectId) => childrenOf({ projectId }).flatMap((child) => within(child.id)))];
  };
  /** How many levels a folder or a project takes, itself included. */
  const height = (item: { folderId: string } | { projectId: string }): number =>
    1 + Math.max(0, ...childrenOf(item).map((child) => height({ folderId: child.id })), ...("folderId" in item ? projectsIn(item.folderId).map((projectId) => height({ projectId })) : []));
  const levelOf = (item: NonNullable<FolderParent>) => above(item).length + 1;

  return {
    state,
    byId: byId as ReadonlyMap<string, SidebarFolder>,
    parentOf,
    childrenOf,
    projectsIn,
    folderOfProject,
    above,
    within,
    /** The groups of the list a folder holds: its own, its folders' and its projects'. */
    groupsWithin: (folderId: string): string[] => within(folderId).flatMap((folder) => [folderGroupKey(folder.id), ...projectsIn(folder.id)]),
    levelOf,
    height,
  };
}
export type FolderTree = ReturnType<typeof folderTree>;

const TOO_DEEP = `Folders go ${FOLDER_LEVELS} levels deep at most, projects included.`;

/** Why a new folder can't go into `parent`; null when it can. */
export function newFolderRefusal(tree: FolderTree, parent: FolderParent): string | null {
  return parent && tree.levelOf(parent) >= FOLDER_LEVELS ? TOO_DEEP : null;
}

/** Why a folder can't go into `parent`; null when it can. That a project's folders hold its chats alone is the server's to
 * check: only it knows every chat a folder holds. */
export function moveFolderRefusal(tree: FolderTree, folderId: string, parent: FolderParent): string | null {
  if (!parent) return null;
  const moved = tree.within(folderId);
  if ("folderId" in parent && moved.some((folder) => folder.id === parent.folderId)) return "A folder can't go into itself or into a folder in it.";
  const project = "projectId" in parent ? parent.projectId : (tree.byId.get(parent.folderId)?.projectId ?? null);
  if (project !== null && moved.some((folder) => tree.projectsIn(folder.id).length > 0)) return "A folder with a project in it can't go into a project.";
  return tree.levelOf(parent) + tree.height({ folderId }) > FOLDER_LEVELS ? TOO_DEEP : null;
}

/** Why a project can't go into a folder; null when it can. */
export function moveProjectRefusal(tree: FolderTree, projectId: string, folderId: string): string | null {
  if (tree.byId.get(folderId)?.projectId) return "A project can't go into a project's folder.";
  return tree.levelOf({ folderId }) + tree.height({ projectId }) > FOLDER_LEVELS ? TOO_DEEP : null;
}

/** Whether a chat can go into a folder: a project's folder holds that project's chats alone. `projectId` is the person's
 * project the chat is in, null for a chat in none of theirs. */
export const holdsChatOf = (folder: Pick<SidebarFolder, "projectId">, projectId: string | null) => folder.projectId === null || folder.projectId === projectId;

/** A folder's color as the list shows it: its own, else that of the folder it is in, else none. */
export function folderColor(tree: FolderTree, folderId: string): IconColor | null {
  for (let folder = tree.byId.get(folderId), step = 0; folder && step <= FOLDERS_MAX; folder = folder.parentId ? tree.byId.get(folder.parentId) : undefined, step += 1) {
    const color = ICON_COLORS.find((known) => known === folder!.icon?.color);
    if (color) return color;
  }
  return null;
}
