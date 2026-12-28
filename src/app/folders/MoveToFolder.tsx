/**
 * Move to folder, in the menu of a chat, a project or a folder: the folders it may go in, nested as in the list, the one
 * it is in checked, the way out of it, and New folder…, which takes it along. On a phone's sheet it opens in place. The
 * chats selected in a table or in the list have it as a menu of its own (`ChatsFolderMenu`) and in their rows' menu
 * (`ChatsFolderChoices`).
 */
import { useState, type ReactNode } from "react";
import { Check, FolderGit2, FolderInput, FolderMinus, FolderPlus } from "lucide-react";
import { api } from "@/api/client";
import { isArchivedProject } from "@/app/archive/archive-model";
import { MenuCaption, MenuItem, MenuSeparator, MenuSub, RowMenu } from "@/app/sidebar/menu";
import { projectLabels } from "@/app/sidebar/project-names";
import { folderColor, holdsChatOf, moveFolderRefusal, moveProjectRefusal, type FolderParent, type FolderTree, type SidebarFolder } from "../../../shared/sidebar-folders";
import { openFolderDialog } from "./folder-dialogs";
import { FolderGlyph } from "./FolderGlyph";
import { aroundFolder, folderOfChatNow, folderWay, moveChats, moveFolder, moveProject, useFolderTree } from "./folders";

type Choice = { folder: SidebarFolder; level: number };
/** The folders of `parent`, each with those in it under it, without the ones `fits` leaves out (nor what is in them). */
function nested(tree: FolderTree, parent: FolderParent, fits: (folder: SidebarFolder) => boolean, level = 0): Choice[] {
  return tree.childrenOf(parent).flatMap((folder) => (fits(folder) ? [{ folder, level }, ...nested(tree, { folderId: folder.id }, fits, level + 1)] : []));
}

type Choices = {
  tree: FolderTree;
  /** The list's folders, and a project's own under its name. */
  sections: ReadonlyArray<{ caption?: string; choices: readonly Choice[] }>;
  /** The folder it is in. */
  current: string | null;
  onPick: (folder: SidebarFolder) => void;
  /** The ways out of its folder, in words. */
  out?: ReactNode;
  more?: ReactNode;
  onNew: () => void;
};

/** The choices as a submenu of a row's menu. */
function FolderChoices(choices: Choices) {
  // Nothing to choose from: the one thing left is said at once.
  if (!choices.sections.some((section) => section.choices.length) && !choices.out && !choices.more)
    return (
      <MenuItem icon={<FolderInput />} onSelect={choices.onNew}>
        Move to new folder…
      </MenuItem>
    );
  return (
    <MenuSub icon={<FolderInput />} label="Move to folder">
      <FolderChoiceItems {...choices} />
    </MenuSub>
  );
}

function FolderChoiceItems({ tree, sections, current, onPick, out, more, onNew }: Choices) {
  const shown = sections.filter((section) => section.choices.length);
  return (
    <>
      {shown.map(({ caption, choices }, index) => (
        <div key={caption ?? "list"} role="group" aria-label={caption}>
          {index > 0 && !caption ? <MenuSeparator /> : null}
          {caption ? <MenuCaption>{caption}</MenuCaption> : null}
          {choices.map(({ folder, level }) => (
            <MenuItem key={folder.id} icon={<Indented level={level}><FolderGlyph icon={folder.icon} color={folderColor(tree, folder.id)} /></Indented>} onSelect={() => onPick(folder)}>
              <span className="flex min-w-0 items-center gap-2">
                <span className="min-w-0 flex-1 truncate">{folder.name}</span>
                {folder.id === current ? <Check className="size-4 shrink-0" aria-label="It is here" /> : null}
              </span>
            </MenuItem>
          ))}
        </div>
      ))}
      {shown.length && (out || more) ? <MenuSeparator /> : null}
      {out}
      {more}
      {shown.length || out || more ? <MenuSeparator /> : null}
      <MenuItem icon={<FolderPlus />} onSelect={onNew}>
        New folder…
      </MenuItem>
    </>
  );
}

const Indented = ({ level, children }: { level: number; children: ReactNode }) => (
  <span className="flex shrink-0" style={level ? { paddingLeft: level * 14 } : undefined}>
    {children}
  </span>
);

/** A chat's, by its main session. `projectId`: the person's project it is in, null in none of theirs. */
export function ChatFolderMenu({ chat }: { chat: { id: string; name: string; projectId: string | null } }) {
  const { tree } = useFolderTree();
  const names = useProjectNames();
  const current = folderOfChatNow(chat.id);
  const movable = { id: chat.id, name: chat.name };
  const takeOut = () => void moveChats([movable], null);
  const own = chat.projectId ? nested(tree, { projectId: chat.projectId }, () => true) : [];
  const now = current ? tree.byId.get(current) : undefined;
  return (
    <FolderChoices
      tree={tree}
      sections={[{ choices: nested(tree, null, (folder) => holdsChatOf(folder, chat.projectId)) }, { caption: chat.projectId ? `In ${names(chat.projectId)}` : undefined, choices: own }]}
      current={current ?? null}
      onPick={(folder) => void moveChats([movable], folder)}
      out={
        now ? (
          <MenuItem icon={<FolderMinus />} onSelect={takeOut}>
            Out of {now.name}
          </MenuItem>
        ) : current === undefined && tree.state.folders.length ? (
          // Where it is isn't known here (a chat opened by its address, on a phone).
          <MenuItem icon={<FolderMinus />} onSelect={takeOut}>
            No folder
          </MenuItem>
        ) : null
      }
      onNew={() => openFolderDialog({ kind: "new", parent: null, chats: [movable] })}
    />
  );
}

type ChatsToMove = {
  chats: ReadonlyArray<{ id: string; name: string; projectId: string | null }>;
  /** They are on their way. */
  onMoved?: () => void;
};

/** Several chats' choices: the folders that may hold all of them. */
function useChatsChoices({ chats, onMoved }: ChatsToMove): Choices {
  const { tree } = useFolderTree();
  const names = useProjectNames();
  const project = chats.length && chats.every((chat) => chat.projectId === chats[0]!.projectId) ? chats[0]!.projectId : null;
  const move = (folder: SidebarFolder | null) => {
    void moveChats(chats, folder);
    onMoved?.();
  };
  return {
    tree,
    sections: [{ choices: nested(tree, null, () => true) }, { caption: project ? `In ${names(project)}` : undefined, choices: project ? nested(tree, { projectId: project }, () => true) : [] }],
    current: null,
    onPick: move,
    out: tree.state.folders.length ? (
      <MenuItem icon={<FolderMinus />} onSelect={() => move(null)}>
        No folder
      </MenuItem>
    ) : null,
    onNew: () => openFolderDialog({ kind: "new", parent: null, chats, onCreated: onMoved }),
  };
}

/** Several chats' menu of its own, which `trigger` opens: above it, as in the bar at a table's foot, or below (`side`). */
export function ChatsFolderMenu({ trigger, side = "top", ...toMove }: ChatsToMove & { trigger: ReactNode; side?: "top" | "bottom" }) {
  const [open, setOpen] = useState(false);
  const choices = useChatsChoices(toMove);
  return (
    <RowMenu open={open} onOpenChange={setOpen} label="Move to folder" side={side} align={side === "top" ? "center" : "end"} focusBack="keyboard" contentClassName="max-h-80 w-64 overflow-y-auto" trigger={trigger}>
      <FolderChoiceItems {...choices} />
    </RowMenu>
  );
}

/** Several chats' in a row's menu. */
export function ChatsFolderChoices(toMove: ChatsToMove) {
  return <FolderChoices {...useChatsChoices(toMove)} />;
}

/** A project's, or a team project's by its key in the list. */
export function ProjectFolderMenu({ project }: { project: { id: string; label: string } }) {
  const { tree } = useFolderTree();
  const current = tree.folderOfProject(project.id);
  const now = current ? tree.byId.get(current) : undefined;
  return (
    <FolderChoices
      tree={tree}
      sections={[{ choices: nested(tree, null, (folder) => folder.id === current || moveProjectRefusal(tree, project.id, folder.id) === null) }]}
      current={current}
      onPick={(folder) => void moveProject(tree, project, folder)}
      out={
        now ? (
          <MenuItem icon={<FolderMinus />} onSelect={() => void moveProject(tree, project, null)}>
            Out of {now.name}
          </MenuItem>
        ) : null
      }
      onNew={() => openFolderDialog({ kind: "new", parent: null, project })}
    />
  );
}

/** A folder's: into another folder or a project, or out of the one it is in. */
export function FolderFolderMenu({ folder }: { folder: SidebarFolder }) {
  const { tree } = useFolderTree();
  const projectsQuery = api.getProjects.useQuery({ queryKey: ["getProjects"], queryData: {} });
  const projects = projectsQuery.data?.status === 200 ? projectsQuery.data.payload : [];
  const names = projectLabels(projects);
  const current = folder.parentId;
  const fits = (to: SidebarFolder) => to.id !== folder.id && (to.id === current || moveFolderRefusal(tree, folder.id, { folderId: to.id }) === null);
  const go = (to: FolderParent) => void moveFolder(tree, folder, { parent: to, before: null }, folderWay(tree, folder, to, names));
  const into = projects.filter((project) => !isArchivedProject(project) && project.id !== folder.projectId && moveFolderRefusal(tree, folder.id, { projectId: project.id }) === null);
  const own = folder.projectId;
  const around = aroundFolder(tree, folder, names);
  return (
    <FolderChoices
      tree={tree}
      sections={[{ choices: nested(tree, null, fits) }, { caption: own ? `In ${names(own)}` : undefined, choices: own ? nested(tree, { projectId: own }, fits) : [] }]}
      current={current}
      onPick={(to) => (to.id === current ? undefined : go({ folderId: to.id }))}
      out={
        around.folder !== null || around.project !== null ? (
          <>
            {around.folder !== null ? (
              <MenuItem icon={<FolderMinus />} onSelect={() => go(own ? { projectId: own } : null)}>
                Out of {around.folder}
              </MenuItem>
            ) : null}
            {around.project !== null ? (
              <MenuItem icon={<FolderMinus />} onSelect={() => go(null)}>
                Out of {around.project}
              </MenuItem>
            ) : null}
          </>
        ) : null
      }
      more={
        into.length ? (
          <MenuSub icon={<FolderGit2 />} label="Into a project">
            {into.map((project) => (
              <MenuItem key={project.id} onSelect={() => go({ projectId: project.id })}>
                <span className="block truncate">{names(project.id)}</span>
              </MenuItem>
            ))}
          </MenuSub>
        ) : null
      }
      onNew={() => openFolderDialog({ kind: "new", parent: null, folder })}
    />
  );
}

/** The names of the person's projects, by ID. */
function useProjectNames(): (projectId: string) => string {
  const query = api.getProjects.useQuery({ queryKey: ["getProjects"], queryData: {} });
  return projectLabels(query.data?.status === 200 ? query.data.payload : []);
}
