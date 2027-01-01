/**
 * Dragging in the sidebar's list: a chat into a folder, or back to its project, and with it the others chosen
 * (list-selection.tsx); a project into a folder, out of it, or up and down among the projects beside it; a folder into
 * another, into a project, or up and down. A row takes only what may go there (shared/sidebar-folders.ts). Everything a drag
 * does, the rows' menus do too (Move to folder, Move up or down): they are the keyboard's way.
 *
 * With a mouse it is the browser's own drag. On a phone, where a finger that moves scrolls, a row is held first
 * (hold-drag.ts), and goes by the same rules.
 *
 * The list listens once, for all of its rows, and marks the row a drop would go to on the element itself (`data-drop`,
 * list.css): a drag moves over the list many times a second and renders nothing. A closed folder or project under a drag
 * that rests on it opens.
 */
import { useEffect, useRef, type DragEvent } from "react";
import { folderWay, moveChats, moveFolder, moveProject, placeOfFolder, type MovableChat, type MovableProject } from "@/app/folders/folders";
import { projectOrderScope } from "@/app/components/SidebarOrdering";
import type { SessionTarget } from "../../../shared/session-target";
import { folderGroupKey, holdsChatOf, moveFolderRefusal, moveProjectRefusal, type FolderParent, type FolderTree, type SidebarFolder } from "../../../shared/sidebar-folders";
import type { HoldDrag } from "./hold-drag";
import { sessionDisplayName, type ListSession } from "./list-data";
import { WORKSPACE_GROUP, type RowEntry } from "./list-model";
import { useStableCallback } from "./list-stability";

/** A chat's row as something to move. `home`: the group it is in without a folder; `projectId`: the user's project it is in;
 * `own`: the user's, not a teammate's. */
export type ListedChat = MovableChat & { key: string; folderId: string | null; home: string; projectId: string | null; own: boolean; target?: SessionTarget };

type Item =
  | { kind: "chats"; chats: readonly ListedChat[] }
  | { kind: "project"; project: MovableProject }
  | { kind: "pin"; id: string }
  | { kind: "folder"; folder: SidebarFolder };
type Side = "before" | "after";
type Drop = { rowKey: string; mark: "into" | Side; run: () => void };

/** How long a drag rests on a closed group before it opens. */
const OPEN_AFTER_MS = 700;
/** A drag that left a row and entered no other for this long has left the list. Between two rows it leaves one as it enters
 * the next, and not every browser says which it entered. */
const LEFT_AFTER_MS = 80;

type DragInput = {
  rowByKey: ReadonlyMap<string, RowEntry>;
  /** Whether a row may be moved in this view of the list. */
  mayMove: (row: RowEntry) => boolean;
  tree: FolderTree;
  projectLabel: (projectId: string) => string;
  /** Puts a project before or after another among those of a folder ("" for the list itself). */
  placeProject: (id: string, scope: string, target: { id: string; position: Side }) => void;
  placePin: (id: string, target: { id: string; position: Side }) => void;
  openGroup: (group: string) => void;
  /** The chats chosen, which go with any of them, and what ends that once they are moved. */
  chosen: readonly ListedChat[];
  onMoved: () => void;
};

/** A main chat's row, which can be moved and chosen; null for any other. */
export function chatOf(row: RowEntry): ListedChat | null {
  if (row.kind !== "session" || row.nested || row.session.parentSessionId || (row.session.kind === "own" && row.session.archive)) return null;
  return listedChat(row.key, row.session);
}

/** A main chat as its row of the key `key` has it. */
export function listedChat(key: string, session: ListSession): ListedChat {
  const projectId = session.kind === "teammate" ? session.readerProjectId : session.target.type === "project" ? session.target.projectId : null;
  const home = session.kind === "teammate" ? (session.group ?? session.readerProjectId ?? WORKSPACE_GROUP) : (projectId ?? WORKSPACE_GROUP);
  return { key, id: session.id, name: sessionDisplayName(session), folderId: session.folderId ?? null, home, projectId, own: session.kind === "own", target: session.kind === "own" ? session.target : undefined };
}

/** What a row is to a drag; null for one that isn't moved. */
function itemOf(row: RowEntry): Item | null {
  switch (row.kind) {
    case "session": {
      const chat = chatOf(row);
      return chat && { kind: "chats", chats: [chat] };
    }
    case "project":
      return row.pinned ? { kind: "pin", id: `project:${row.project.id}` } : { kind: "project", project: { id: row.project.id, label: row.project.slug } };
    case "team-project":
      return { kind: "project", project: { id: row.project.id, label: row.project.label } };
    case "folder":
      return { kind: "folder", folder: row.folder };
    default:
      return null;
  }
}

/** The group's row a row stands under, or itself: where something dropped on it goes. */
function groupRowOf(row: RowEntry, rowByKey: ReadonlyMap<string, RowEntry>): Extract<RowEntry, { kind: "folder" | "project" | "team-project" | "workspace" }> | null {
  for (let current: RowEntry | undefined = row, step = 0; current && step < 40; step += 1) {
    if (current.kind === "folder" || current.kind === "project" || current.kind === "team-project" || current.kind === "workspace") return current;
    const parentKey: string | undefined = "parentKey" in current ? current.parentKey : undefined;
    current = parentKey ? rowByKey.get(parentKey) : undefined;
  }
  return null;
}
const groupKeyOf = (row: NonNullable<ReturnType<typeof groupRowOf>>): string => (row.kind === "folder" ? folderGroupKey(row.folder.id) : row.kind === "workspace" ? WORKSPACE_GROUP : row.project.id);

/** Where an item dropped at `at` (0 the row's top, 1 its end) of a row would go; null where it can't. */
function dropOn(item: Item, row: RowEntry, at: number, { rowByKey, tree, projectLabel, placeProject, placePin, onMoved }: DragInput): Drop | null {
  const side: Side = at < 0.5 ? "before" : "after";
  const under = groupRowOf(row, rowByKey);
  switch (item.kind) {
    case "chats": {
      if (!under) return null;
      // All of them, or none: those that are there already stay.
      const folder = under.kind === "folder" ? under.folder : null;
      const going = item.chats.filter((chat) => chat.folderId !== (folder?.id ?? null));
      const fits = folder ? going.every((chat) => holdsChatOf(folder, chat.projectId)) : item.chats.every((chat) => chat.home === groupKeyOf(under));
      if (!going.length || !fits) return null;
      return {
        rowKey: under.key,
        mark: "into",
        run: () => {
          void moveChats(going, folder);
          onMoved();
        },
      };
    }
    case "pin":
      return row.kind === "project" && row.pinned && `project:${row.project.id}` !== item.id
        ? { rowKey: row.key, mark: side, run: () => placePin(item.id, { id: `project:${row.project.id}`, position: side }) }
        : null;
    case "project": {
      const { project } = item, from = tree.folderOfProject(project.id);
      if ((row.kind === "project" && !row.pinned) || row.kind === "team-project") {
        const target = row.project.id, folderId = tree.folderOfProject(target);
        if (target === project.id || (folderId !== from && folderId !== null && moveProjectRefusal(tree, project.id, folderId) !== null)) return null;
        const folder = folderId === null ? null : (tree.byId.get(folderId) ?? null);
        return {
          rowKey: row.key,
          mark: side,
          run: () => {
            if (folderId !== from) void moveProject(tree, project, folder);
            placeProject(project.id, projectOrderScope(folderId), { id: target, position: side });
          },
        };
      }
      if (under?.kind !== "folder" || under.folder.id === from || moveProjectRefusal(tree, project.id, under.folder.id) !== null) return null;
      return { rowKey: under.key, mark: "into", run: () => void moveProject(tree, project, under.folder) };
    }
    case "folder": {
      const { folder } = item, from = placeOfFolder(tree, folder);
      const to = (parent: FolderParent, before: string | null, rowKey: string, mark: Drop["mark"]): Drop | null =>
        before === folder.id || moveFolderRefusal(tree, folder.id, parent) !== null || (JSON.stringify(parent) === JSON.stringify(from.parent) && (mark === "into" || before === from.before))
          ? null
          : { rowKey, mark, run: () => void moveFolder(tree, folder, { parent, before }, folderWay(tree, folder, parent, projectLabel)) };
      if (row.kind === "folder" && row.folder.id !== folder.id) {
        const parent = tree.parentOf(row.folder);
        const beside = tree.childrenOf(parent);
        const edge = at < 0.28 ? "before" : at > 0.72 && !row.open ? "after" : null;
        const next = beside[beside.findIndex((other) => other.id === row.folder.id) + 1]?.id ?? null;
        if (edge) return to(parent, edge === "before" ? row.folder.id : next === folder.id ? from.before : next, row.key, edge);
        return to({ folderId: row.folder.id }, null, row.key, "into");
      }
      // The first row after the folders of the list: before it is after the last of them.
      if (row.kind === "workspace") return to(null, null, row.key, "before");
      if (under?.kind === "folder") return to({ folderId: under.folder.id }, null, under.key, "into");
      if (under?.kind === "project") return to({ projectId: under.project.id }, null, under.key, "into");
      return null;
    }
  }
}

/** What a drag of several chats shows at the pointer: how many. */
function severalImage(count: number): HTMLElement {
  const image = document.createElement("div");
  image.textContent = `${count} chats`;
  image.className = "fixed -top-24 left-0 rounded-md bg-foreground px-2.5 py-1 text-xs font-medium text-background";
  document.body.append(image);
  // The browser has drawn it by then.
  window.setTimeout(() => image.remove());
  return image;
}

/** The drags of the list's rows: the handlers of its tree for a mouse's, and what a finger's does (`useHoldDrag`). */
export function useListDrag(input: DragInput) {
  const item = useRef<{ item: Item; elements: readonly HTMLElement[] } | null>(null);
  const drop = useRef<{ drop: Drop; element: HTMLElement } | null>(null);
  const rest = useRef<{ group: string; timer: number } | null>(null);
  const leaving = useRef(0);

  const mark = (next: { drop: Drop; element: HTMLElement } | null) => {
    const previous = drop.current;
    if (previous && (previous.element !== next?.element || previous.drop.mark !== next.drop.mark)) previous.element.removeAttribute("data-drop");
    next?.element.setAttribute("data-drop", next.drop.mark);
    drop.current = next;
  };
  /** Opens a closed group once the drag has rested on it. */
  const restOn = (group: string | null) => {
    if (rest.current?.group === group) return;
    if (rest.current) window.clearTimeout(rest.current.timer);
    rest.current = group === null ? null : { group, timer: window.setTimeout(() => openGroup(group), OPEN_AFTER_MS) };
  };
  const openGroup = useStableCallback((group: string) => input.openGroup(group));
  const stay = () => window.clearTimeout(leaving.current);
  const end = () => {
    stay();
    for (const element of item.current?.elements ?? []) element.removeAttribute("data-dragging");
    item.current = null;
    mark(null);
    restOn(null);
  };
  const latestEnd = useRef(end);
  latestEnd.current = end;
  // A drag whose row left the list ends without a dragend there.
  useEffect(() => {
    const ended = () => latestEnd.current();
    window.addEventListener("dragend", ended);
    return () => {
      window.removeEventListener("dragend", ended);
      ended();
    };
  }, []);
  type Row = { element: HTMLElement; row: RowEntry };
  const rowOf = (element: HTMLElement | null): Row | null => {
    const row = element ? input.rowByKey.get(element.dataset.rowKey ?? "") : undefined;
    return element && row ? { element, row } : null;
  };
  const under = (event: DragEvent<HTMLElement>) => {
    const element = event.target instanceof Element ? event.target.closest<HTMLElement>("[data-row-key]") : null;
    return rowOf(element && event.currentTarget.contains(element) ? element : null);
  };
  /** Takes a row up. One of several chosen takes them all along. */
  const take = (from: Row | null) => {
    const own = from && input.mayMove(from.row) ? itemOf(from.row) : null;
    if (!from || !own) return null;
    const several = own.kind === "chats" && input.chosen.length > 1 && input.chosen.some((chat) => chat.id === own.chats[0]!.id);
    const dragged: Item = several ? { kind: "chats", chats: input.chosen } : own;
    const elements = several ? [...from.element.parentElement!.querySelectorAll<HTMLElement>("[data-chosen]")] : [from.element];
    item.current = { item: dragged, elements };
    return { dragged, elements, several };
  };
  const dim = (elements: readonly HTMLElement[]) => {
    for (const element of elements) element.setAttribute("data-dragging", "");
  };
  /** The drag is over a row, or over none: marks where a drop there would go, and says whether it goes anywhere. */
  const hover = (over: Row | null, y: number): boolean => {
    if (!item.current) return false;
    const box = over?.element.getBoundingClientRect();
    const next = over && box ? dropOn(item.current.item, over.row, (y - box.top) / box.height, input) : null;
    const element = next ? over!.element.parentElement!.querySelector<HTMLElement>(`[data-row-key="${CSS.escape(next.rowKey)}"]`) : null;
    const closed = over && (over.row.kind === "folder" || over.row.kind === "project") && !over.row.open && next?.mark === "into" ? over.row : null;
    restOn(closed ? groupKeyOf(closed) : null);
    mark(next && element ? { drop: next, element } : null);
    return !!next && !!element;
  };
  /** Lets go where the drag is. */
  const land = () => {
    const target = drop.current;
    end();
    target?.drop.run();
  };

  const hold: HoldDrag = {
    takes: (element) => {
      const from = rowOf(element);
      return !!from && input.mayMove(from.row) && itemOf(from.row) !== null;
    },
    take: (element) => {
      const taken = take(rowOf(element));
      if (taken) dim(taken.elements);
      return !!taken;
    },
    over: (element, y) => void hover(rowOf(element), y),
    drop: land,
    end,
  };
  const handlers = {
    onDragStart: useStableCallback((event: DragEvent<HTMLElement>) => {
      const from = under(event), taken = from?.element.draggable ? take(from) : null;
      if (!taken) return;
      const { dragged, elements, several } = taken;
      if (several) event.dataTransfer.setDragImage(severalImage(input.chosen.length), -12, -8);
      event.dataTransfer.effectAllowed = "move";
      event.dataTransfer.setData(
        "text/plain",
        dragged.kind === "chats" ? dragged.chats.map((chat) => chat.name).join("\n") : dragged.kind === "folder" ? dragged.folder.name : dragged.kind === "project" ? dragged.project.label : dragged.id,
      );
      // After the browser has drawn the row it drags along.
      window.setTimeout(() => {
        if (item.current) dim(elements);
      });
    }),
    onDragEnter: useStableCallback(stay),
    onDragOver: useStableCallback((event: DragEvent<HTMLElement>) => {
      if (!item.current) return;
      stay();
      if (!hover(under(event), event.clientY)) return;
      event.preventDefault();
      event.dataTransfer.dropEffect = "move";
    }),
    onDragLeave: useStableCallback(() => {
      stay();
      leaving.current = window.setTimeout(() => {
        mark(null);
        restOn(null);
      }, LEFT_AFTER_MS);
    }),
    onDrop: useStableCallback((event: DragEvent<HTMLElement>) => {
      if (!item.current || !drop.current) return;
      event.preventDefault();
      land();
    }),
  };
  return { handlers, hold };
}
