/**
 * A folder's row: a group of the list, as a project's row is (ProjectRow.tsx), with a folder in its color, or its emoji, in
 * the tile's place. Closed, it says how many chats are under it, in its folders and projects too, and what they hide of the
 * user's own work. While it is pointed at or focused, an arrow takes the folder's place, and `+` (New chat, which starts in
 * the folder) and its menu the row's end: New chat, New folder…, Show only this folder; Rename…, Change icon…, Move to
 * folder, Move up or down; Delete folder….
 */
import { memo, useEffect, useRef } from "react";
import { useNavigate } from "@richie-router/react";
import { ArrowDown, ArrowUp, ArrowUpDown, Focus, FolderPlus, MoreHorizontal, Palette, PenLine, Plus, Trash2 } from "lucide-react";
import { cn } from "@/lib/utils";
import { APP_ROUTE_PATHS } from "@/app/route-paths";
import { chooseNewChatFolder } from "@/app/chat/new-chat-selection";
import { openFolderDialog } from "@/app/folders/folder-dialogs";
import { FolderGlyph } from "@/app/folders/FolderGlyph";
import { deleteFolder, moveFolder, placeOfFolder, useFolderTree } from "@/app/folders/folders";
import { FolderFolderMenu } from "@/app/folders/MoveToFolder";
import { Highlighted } from "@/app/sessions/table-row-parts";
import type { IconColor } from "../../../shared/project-icon";
import { newFolderRefusal, type SidebarFolder } from "../../../shared/sidebar-folders";
import { MenuButton, MenuItem, MenuSeparator, MenuSub, RowMenu, useRowMenu } from "./menu";
import { countWords, GROUP_NAME, HiddenMark, hiddenWords, PHONE_BUTTONS, PROJECT_HOVER_ROOM, type Hidden } from "./ProjectRow";
import { ClosedGroupMarks, closedGroupRoom, GroupCell, HOVER_BUTTON, Indent, ROW_FRAME, ROW_HEIGHT, RowName, ownClick, roomStyle } from "./row-parts";
import { useRowActions } from "./rows-context";
import { openCloseKeys } from "./tree-keyboard";

export const FolderRow = memo(function FolderRow({
  folder,
  marked,
  color,
  open,
  count,
  own,
  projects,
  hides,
  elsewhere,
  level,
  only,
  onToggle,
  onOnly,
  groupKey,
  rowKey,
  parentKey,
  tabStop,
  draggable,
  className,
}: {
  folder: SidebarFolder;
  /** The words of the name looked for, which its name marks. */
  marked: readonly string[];
  /** Its own color, or that of the folder it is in. */
  color: IconColor | null;
  open: boolean;
  /** The chats under it, at any depth, and those in it itself. */
  count: number;
  own: number;
  /** The projects in it, as the list has them. */
  projects: number;
  hides: Hidden | null;
  /** Where the chats are that would be under it otherwise, in words. */
  elsewhere?: string;
  /** Whole columns of indent. */
  level: number;
  /** The list shows this folder alone. */
  only: boolean;
  onToggle: (group: string) => void;
  /** Shows only this folder, or with null the whole list again. */
  onOnly: (folderId: string | null) => void;
  groupKey: string;
  rowKey: string;
  parentKey?: string;
  tabStop: boolean;
  draggable: boolean;
  className?: string;
}) {
  const navigate = useNavigate();
  const actions = useRowActions();
  const element = useRef<HTMLDivElement>(null);
  const menu = useRowMenu(element);
  const toggle = () => onToggle(groupKey);
  const newChat = () => {
    chooseNewChatFolder(folder);
    navigate({ to: APP_ROUTE_PATHS.newChat });
  };
  return (
    <div
      ref={element}
      role="treeitem"
      aria-level={level + 1}
      aria-expanded={open}
      aria-label={[folder.name, "folder", open ? null : countWords(count, elsewhere), open ? null : hiddenWords(hides)].filter(Boolean).join(", ")}
      tabIndex={tabStop ? 0 : -1}
      data-list-row=""
      data-row-key={rowKey}
      data-parent-key={parentKey}
      data-expandable=""
      data-menu={menu.open ? "open" : undefined}
      draggable={draggable || undefined}
      className={cn(ROW_FRAME, ROW_HEIGHT.project, "cursor-pointer", PHONE_BUTTONS, className)}
      style={roomStyle(open ? 6 : closedGroupRoom(count), PROJECT_HOVER_ROOM, level)}
      onClick={ownClick(toggle)}
      onFocus={() => actions.onRowFocus(rowKey)}
      onKeyDown={(event) => {
        if (event.target !== event.currentTarget || openCloseKeys(event, open, toggle)) return;
        if (event.key === "Enter" || event.key === " ") {
          event.preventDefault();
          toggle();
        } else if (event.key === "ContextMenu" || (event.key === "F10" && event.shiftKey)) {
          event.preventDefault();
          menu.onOpenChange(true);
        }
      }}
    >
      <Indent level={level} />
      <GroupCell open={open}>
        <FolderGlyph icon={folder.icon} color={color} open={open} size={14} />
      </GroupCell>
      <RowName className={GROUP_NAME}>
        <Highlighted text={folder.name} words={marked} />
      </RowName>
      {!open ? <ClosedGroupMarks count={count} mark={<HiddenMark hides={hides} />} /> : null}
      <button
        type="button"
        tabIndex={-1}
        aria-label={`New chat in ${folder.name}`}
        title="New chat"
        onClick={(event) => {
          event.stopPropagation();
          newChat();
        }}
        className={cn(HOVER_BUTTON, "right-[24px] touch:right-[32px]")}
      >
        <Plus />
      </button>
      {menu.mounted ? (
        <FolderMenu folder={folder} chats={own} projects={projects} only={only} onOnly={onOnly} open={menu.open} onOpenChange={menu.onOpenChange} onActiveChange={menu.setActive} onNewChat={newChat} />
      ) : (
        <MenuButton label={`Folder actions for ${folder.name}`} title="Folder actions" onOpen={() => menu.onOpenChange(true)} />
      )}
    </div>
  );
});

function FolderMenu({
  folder,
  chats,
  projects,
  only,
  onOnly,
  open,
  onOpenChange,
  onActiveChange,
  onNewChat,
}: {
  folder: SidebarFolder;
  /** How many chats and projects are in it, as the list has them. */
  chats: number;
  projects: number;
  only: boolean;
  onOnly: (folderId: string | null) => void;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onActiveChange: (active: boolean) => void;
  onNewChat: () => void;
}) {
  const { tree } = useFolderTree();
  useEffect(() => {
    onActiveChange(open);
  }, [open, onActiveChange]);
  useEffect(() => () => onActiveChange(false), [onActiveChange]);
  const { parent } = placeOfFolder(tree, folder);
  const beside = tree.childrenOf(parent);
  const at = beside.findIndex((other) => other.id === folder.id);
  const empty = !chats && !tree.childrenOf({ folderId: folder.id }).length && !tree.projectsIn(folder.id).length;
  const tooDeep = newFolderRefusal(tree, { folderId: folder.id });
  return (
    <RowMenu
      open={open}
      onOpenChange={onOpenChange}
      label={`Actions for ${folder.name}`}
      trigger={
        <button
          type="button"
          tabIndex={-1}
          aria-label={`Folder actions for ${folder.name}`}
          title="Folder actions"
          data-row-menu-button=""
          onClick={(event) => event.stopPropagation()}
          onKeyDown={(event) => event.stopPropagation()}
          className={HOVER_BUTTON}
        >
          <MoreHorizontal />
        </button>
      }
    >
      <MenuItem icon={<Plus />} onSelect={onNewChat}>
        New chat
      </MenuItem>
      <MenuItem icon={<FolderPlus />} reason={tooDeep} onSelect={() => openFolderDialog({ kind: "new", parent: { folderId: folder.id } })}>
        New folder…
      </MenuItem>
      <MenuItem icon={<Focus />} onSelect={() => onOnly(only ? null : folder.id)}>
        {only ? "Show all chats" : "Show only this folder"}
      </MenuItem>
      <MenuSeparator />
      <MenuItem icon={<PenLine />} onSelect={() => openFolderDialog({ kind: "rename", folder })}>
        Rename…
      </MenuItem>
      <MenuItem icon={<Palette />} onSelect={() => openFolderDialog({ kind: "icon", folder })}>
        Change icon…
      </MenuItem>
      <FolderFolderMenu folder={folder} />
      {beside.length > 1 ? (
        <MenuSub icon={<ArrowUpDown />} label="Move up or down">
          <MenuItem icon={<ArrowUp />} disabled={at <= 0} onSelect={() => void moveFolder(tree, folder, { parent, before: beside[at - 1]?.id ?? null }, "")}>
            Move up
          </MenuItem>
          <MenuItem icon={<ArrowDown />} disabled={at < 0 || at >= beside.length - 1} onSelect={() => void moveFolder(tree, folder, { parent, before: beside[at + 2]?.id ?? null }, "")}>
            Move down
          </MenuItem>
        </MenuSub>
      ) : null}
      <MenuSeparator />
      <MenuItem icon={<Trash2 />} destructive onSelect={() => (empty ? void deleteFolder(tree, folder, true) : openFolderDialog({ kind: "delete", folder, chats, projects }))}>
        {empty ? "Delete folder" : "Delete folder…"}
      </MenuItem>
    </RowMenu>
  );
}
