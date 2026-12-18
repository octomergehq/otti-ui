/**
 * The changed files list's tree (repository-changed-files.tsx): the files in their folders, as JetBrains' Local
 * Changes draws them when grouped by directory. Folders come before files, each by name; a folder whose only entry is
 * a folder shares its row with it (`hooks/tests`); and each folder counts the files under it, at any depth. Pierre's
 * tree draws it (`compareChangedFileEntries` gives it this order); the tree here orders the narrow list's menu and
 * picks the file shown first.
 */
import type { FileTreeSortEntry } from "@pierre/trees";
import type { RepositoryChangedFile } from "./repository-changed-files";

export type ChangedFileFolder<File extends RepositoryChangedFile = RepositoryChangedFile> = {
  kind: "folder";
  /** The path of the row's last folder: its identity, for opening and closing it. */
  path: string;
  /** The folders the row stands for, outermost first: `hooks/tests` is two. */
  names: string[];
  /** The files under it, at any depth. */
  files: number;
  children: ChangedFileTreeNode<File>[];
};

export type ChangedFileLeaf<File extends RepositoryChangedFile = RepositoryChangedFile> = {
  kind: "file";
  name: string;
  file: File;
};

export type ChangedFileTreeNode<File extends RepositoryChangedFile = RepositoryChangedFile> = ChangedFileFolder<File> | ChangedFileLeaf<File>;

const collator = new Intl.Collator(undefined, { numeric: true, sensitivity: "base" });
/** Natural order (`file2` before `file10`), case aside; names only case tells apart keep one order. */
const byName = (left: string, right: string) => collator.compare(left, right) || (left < right ? -1 : left > right ? 1 : 0);
const splitExtension = (name: string) => {
  const dot = name.lastIndexOf(".");
  return dot > 0 ? [name.slice(0, dot), name.slice(dot + 1)] : [name, ""];
};
/** Files by name before extension: `group.tsx` before `group_popper.tsx`, `index.ts` before `index.test.ts`. */
const byFileName = (left: string, right: string) => {
  const [leftStem = left, leftExtension = ""] = splitExtension(left);
  const [rightStem = right, rightExtension = ""] = splitExtension(right);
  return byName(leftStem, rightStem) || byName(leftExtension, rightExtension) || byName(left, right);
};

const baseName = (path: string) => path.slice(path.lastIndexOf("/") + 1);

/**
 * The tree's order for Pierre's tree (its `sort`, which compares whole paths): where two paths part, a folder comes
 * before a file, folders by name and files as `changedFileTree` orders them; a folder before what it holds.
 */
export function compareChangedFileEntries(left: FileTreeSortEntry, right: FileTreeSortEntry): number {
  const shared = Math.min(left.segments.length, right.segments.length);
  for (let depth = 0; depth < shared; depth++) {
    const leftName = left.segments[depth]!;
    const rightName = right.segments[depth]!;
    if (leftName === rightName) continue;
    const leftFolder = depth < left.segments.length - 1 || left.isDirectory;
    const rightFolder = depth < right.segments.length - 1 || right.isDirectory;
    if (leftFolder !== rightFolder) return leftFolder ? -1 : 1;
    return leftFolder ? byName(leftName, rightName) : byFileName(leftName, rightName);
  }
  if (left.segments.length !== right.segments.length) return left.segments.length < right.segments.length ? -1 : 1;
  return left.isDirectory === right.isDirectory ? 0 : left.isDirectory ? -1 : 1;
}

/** How many files are under each folder (`src/lib`), at any depth. */
export function changedFilesPerFolder(files: readonly RepositoryChangedFile[]): Map<string, number> {
  const counts = new Map<string, number>();
  for (const file of files) {
    for (let at = file.path.indexOf("/"); at !== -1; at = file.path.indexOf("/", at + 1)) {
      const folder = file.path.slice(0, at);
      counts.set(folder, (counts.get(folder) ?? 0) + 1);
    }
  }
  return counts;
}

type Draft<File> = { folders: Map<string, Draft<File>>; files: File[]; count: number };

function nodesOf<File extends RepositoryChangedFile>(draft: Draft<File>, prefix: string): ChangedFileTreeNode<File>[] {
  const folders = [...draft.folders.entries()]
    .sort(([left], [right]) => byName(left, right))
    .map(([name, folder]): ChangedFileFolder<File> => {
      const names = [name];
      let path = `${prefix}${name}`;
      let last = folder;
      // A folder whose only entry is a folder shares its row, as far as the chain goes.
      for (;;) {
        const [only, ...others] = last.files.length === 0 ? [...last.folders.entries()] : [];
        if (!only || others.length) break;
        names.push(only[0]);
        path += `/${only[0]}`;
        last = only[1];
      }
      return { kind: "folder", path, names, files: folder.count, children: nodesOf(last, `${path}/`) };
    });
  const files = draft.files
    .map((file): ChangedFileLeaf<File> => ({ kind: "file", name: baseName(file.path), file }))
    .sort((left, right) => byFileName(left.name, right.name));
  return [...folders, ...files];
}

const trees = new WeakMap<readonly RepositoryChangedFile[], ChangedFileTreeNode[]>();

/** The tree of `files`, made once per list of files. */
export function changedFileTree<File extends RepositoryChangedFile>(files: readonly File[]): ChangedFileTreeNode<File>[] {
  const known = trees.get(files);
  // The tree holds the list's own files.
  if (known) return known as ChangedFileTreeNode<File>[];
  const root: Draft<File> = { folders: new Map(), files: [], count: 0 };
  for (const file of files) {
    const folders = file.path.split("/").slice(0, -1).filter(Boolean);
    let draft = root;
    draft.count += 1;
    for (const name of folders) {
      let next = draft.folders.get(name);
      if (!next) {
        next = { folders: new Map(), files: [], count: 0 };
        draft.folders.set(name, next);
      }
      next.count += 1;
      draft = next;
    }
    draft.files.push(file);
  }
  const tree = nodesOf(root, "");
  trees.set(files, tree);
  return tree;
}

/** The tree's files from top to bottom, as it shows them with every folder open. */
export function changedFilesInTreeOrder<File extends RepositoryChangedFile>(nodes: readonly ChangedFileTreeNode<File>[]): File[] {
  return nodes.flatMap((node) => (node.kind === "folder" ? changedFilesInTreeOrder(node.children) : [node.file]));
}

/**
 * The tree's files by the folder that holds them, in the tree's order: a folder's own files after the folders in it.
 * The top level's folder is "".
 */
export function changedFilesByFolder<File extends RepositoryChangedFile>(nodes: readonly ChangedFileTreeNode<File>[], folder = ""): { folder: string; files: File[] }[] {
  const groups: { folder: string; files: File[] }[] = [];
  const own: File[] = [];
  for (const node of nodes) {
    if (node.kind === "folder") groups.push(...changedFilesByFolder(node.children, node.path));
    else own.push(node.file);
  }
  if (own.length) groups.push({ folder, files: own });
  return groups;
}

/**
 * Where a renamed file was, said from its folder now, as JetBrains says it: `moved from ../`, `moved from
 * ../lib/old.ts`, or `renamed from old.ts` within its folder. Null for a file that was not renamed.
 */
export function renamedFrom(file: Pick<RepositoryChangedFile, "path" | "previousPath">): string | null {
  const previous = file.previousPath;
  if (!previous || previous === file.path) return null;
  const from = previous.split("/");
  const to = file.path.split("/");
  const fromName = from.pop() ?? previous;
  const toName = to.pop() ?? file.path;
  let shared = 0;
  while (shared < from.length && shared < to.length && from[shared] === to[shared]) shared += 1;
  if (shared === from.length && shared === to.length) return `renamed from ${fromName}`;
  const where = "../".repeat(to.length - shared) + from.slice(shared).map((name) => `${name}/`).join("");
  return `moved from ${where}${fromName === toName ? "" : fromName}`;
}
