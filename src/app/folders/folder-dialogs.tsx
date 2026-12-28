/**
 * The dialogs of the sidebar's folders: New folder…, Rename…, Change icon… and Delete folder…. Any menu opens them
 * (`openFolderDialog`); they live in the app's shell (`FolderDialogHost`), as the menu, and often its row, are gone by
 * then.
 */
import { useId, useRef, useState, useSyncExternalStore, type FormEvent, type ReactNode } from "react";
import { Loader2 } from "lucide-react";
import { api } from "@/api/client";
import { apiErrorMessage } from "@/api/api-error";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { focusInList, revealInList } from "@/app/sidebar/list-reveal";
import { projectLabels } from "@/app/sidebar/project-names";
import { FOLDER_NAME_MAX_LENGTH, folderGroupKey, type FolderParent, type FolderTree, type SidebarFolder } from "../../../shared/sidebar-folders";
import { createFolder, deleteFolder, moveFolder, updateFolder, useFolderTree, type MovableChat, type MovableProject } from "./folders";
import { folderRowKey } from "./folder-keys";
import { FolderIconForm } from "./FolderIconForm";

export type FolderDialogRequest =
  /** A new folder, and what goes in it. */
  | { kind: "new"; parent: FolderParent; chats?: readonly MovableChat[]; project?: MovableProject; folder?: SidebarFolder; onCreated?: () => void }
  | { kind: "rename" | "icon"; folder: SidebarFolder }
  /** `chats` and `projects`: how many of them the list shows in it. */
  | { kind: "delete"; folder: SidebarFolder; chats: number; projects: number };

type DialogState = { id: number; request: FolderDialogRequest; open: boolean } | null;
let dialog: DialogState = null;
let serial = 0;
const listeners = new Set<() => void>();
const emit = () => listeners.forEach((listener) => listener());
const subscribe = (listener: () => void) => {
  listeners.add(listener);
  return () => void listeners.delete(listener);
};
const snapshot = () => dialog;

/** Opens a dialog of the folders; one at a time. */
export function openFolderDialog(request: FolderDialogRequest) {
  dialog = { id: ++serial, request, open: true };
  emit();
}

function closeFolderDialog(id: number) {
  if (dialog?.id !== id || !dialog.open) return;
  dialog = { ...dialog, open: false };
  emit();
  // It goes once its closing animation ran.
  window.setTimeout(() => {
    if (dialog?.id !== id || dialog.open) return;
    dialog = null;
    emit();
  }, 300);
}

const groupOf = (item: NonNullable<FolderParent>) => ("folderId" in item ? folderGroupKey(item.folderId) : item.projectId);
/** The groups of the list that are open where a folder's or a project's content shows: its own, and those around it. */
export const groupsTo = (tree: FolderTree, item: NonNullable<FolderParent>): string[] => [item, ...tree.above(item)].map(groupOf);

/** Mounted once in the app's shell. */
export function FolderDialogHost() {
  const current = useSyncExternalStore(subscribe, snapshot, snapshot);
  if (!current) return null;
  const { id, request } = current;
  const close = () => closeFolderDialog(id);
  return (
    <Dialog key={id} open={current.open} onOpenChange={(open) => !open && close()}>
      {request.kind === "new" ? <NewFolder request={request} onClose={close} /> : request.kind === "delete" ? <DeleteFolder folder={request.folder} chats={request.chats} projects={request.projects} onClose={close} /> : request.kind === "rename" ? <RenameFolder folder={request.folder} onClose={close} /> : <ChangeIcon folder={request.folder} onClose={close} />}
    </Dialog>
  );
}

/** A dialog around one form: what it is for screen readers in `description`, an error under its fields. */
function FormDialog({ title, description, error, pending, action, destructive = false, disabled = false, onSubmit, onClose, onGone, children }: { title: string; description: ReactNode; error: string | null; pending: boolean; action: string; destructive?: boolean; disabled?: boolean; onSubmit: () => void; onClose: () => void; /** Once it is closed and gone. */ onGone?: () => void; children?: ReactNode }) {
  return (
    <DialogContent className="sm:max-w-sm" onCloseAutoFocus={onGone}>
      <form
        className="flex min-w-0 flex-col gap-4"
        onSubmit={(event: FormEvent) => {
          event.preventDefault();
          if (!pending && !disabled) onSubmit();
        }}
      >
        <DialogHeader>
          <DialogTitle className="min-w-0 break-words">{title}</DialogTitle>
          {description}
        </DialogHeader>
        {children}
        {error ? (
          <p role="alert" className="text-sm text-destructive">
            {error}
          </p>
        ) : null}
        <DialogFooter>
          <Button type="button" variant="outline" onClick={onClose}>
            Cancel
          </Button>
          <Button type="submit" variant={destructive ? "destructive" : undefined} disabled={pending || disabled}>
            {pending ? <Loader2 className="size-4 animate-spin" aria-hidden="true" /> : null}
            {action}
          </Button>
        </DialogFooter>
      </form>
    </DialogContent>
  );
}

/** Runs what a dialog's button does: its spinner, and what the server refused, in words. */
function useSubmit(fallback: string) {
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const submit = async (run: () => Promise<void>) => {
    setPending(true);
    setError(null);
    try {
      await run();
    } catch (cause) {
      setError(apiErrorMessage(cause, fallback));
      setPending(false);
    }
  };
  return { pending, error, submit };
}

function NameField({ value, onChange }: { value: string; onChange: (value: string) => void }) {
  const id = useId();
  return (
    <div className="flex flex-col gap-2">
      <label htmlFor={id} className="text-sm font-medium">
        Name
      </label>
      <Input id={id} value={value} onChange={(event) => onChange(event.target.value)} maxLength={FOLDER_NAME_MAX_LENGTH} autoComplete="off" autoFocus onFocus={(event) => event.target.select()} />
    </div>
  );
}

function NewFolder({ request, onClose }: { request: Extract<FolderDialogRequest, { kind: "new" }>; onClose: () => void }) {
  const { tree } = useFolderTree();
  const names = useProjectNames();
  const [name, setName] = useState("");
  const { pending, error, submit } = useSubmit("Could not create the folder. Try again.");
  const { parent, chats, project, folder: inner, onCreated } = request;
  const where = parent === null ? null : "folderId" in parent ? (tree.byId.get(parent.folderId)?.name ?? null) : names(parent.projectId);
  const created = useRef<string | null>(null);
  const create = async () => {
    const folder = await createFolder({ name: name.trim(), parent }, { chats, project });
    created.current = folderRowKey(folder.id);
    onCreated?.();
    onClose();
    if (inner) await moveFolder(tree, inner, { parent: { folderId: folder.id }, before: null }, `to ${folder.name}`);
    // It opens with what went in it.
    revealInList({ groups: [folderGroupKey(folder.id), ...(parent ? groupsTo(tree, parent) : [])], rowKey: folderRowKey(folder.id), made: chats?.length || project || inner ? undefined : folder });
  };
  return (
    <FormDialog
      title={where ? `New folder in ${where}` : "New folder"}
      description={<DialogDescription className="sr-only">A folder of your sidebar, for chats of any project</DialogDescription>}
      action="Create folder"
      pending={pending}
      disabled={!name.trim()}
      error={error}
      onSubmit={() => void submit(create)}
      onClose={onClose}
      // The keyboard goes on from the new folder.
      onGone={() => created.current && focusInList(created.current)}
    >
      <NameField value={name} onChange={setName} />
    </FormDialog>
  );
}

function RenameFolder({ folder, onClose }: { folder: SidebarFolder; onClose: () => void }) {
  const [name, setName] = useState(folder.name);
  const { pending, error, submit } = useSubmit("Could not rename the folder. Try again.");
  const rename = async () => {
    if (name.trim() !== folder.name) await updateFolder(folder.id, { name: name.trim() });
    onClose();
  };
  return (
    <FormDialog
      title="Rename folder"
      description={<DialogDescription className="sr-only">A new name for {folder.name}</DialogDescription>}
      action="Rename folder"
      pending={pending}
      disabled={!name.trim()}
      error={error}
      onSubmit={() => void submit(rename)}
      onClose={onClose}
    >
      <NameField value={name} onChange={setName} />
    </FormDialog>
  );
}

function ChangeIcon({ folder, onClose }: { folder: SidebarFolder; onClose: () => void }) {
  return (
    <DialogContent className="sm:max-w-sm">
      <DialogHeader>
        <DialogTitle>Change icon</DialogTitle>
        <DialogDescription className="sr-only">The color and the emoji that stand for {folder.name}</DialogDescription>
      </DialogHeader>
      <FolderIconForm folder={folder} onClose={onClose} />
    </DialogContent>
  );
}

function DeleteFolder({ folder, chats, projects, onClose }: { folder: SidebarFolder; chats: number; projects: number; onClose: () => void }) {
  const { tree } = useFolderTree();
  const names = useProjectNames();
  const { pending, error, submit } = useSubmit("Could not delete the folder. Try again.");
  return (
    <FormDialog
      title={`Delete ${folder.name}?`}
      description={<DialogDescription>{whatStays(tree, folder, { chats, projects }, names)}</DialogDescription>}
      action="Delete folder"
      destructive
      pending={pending}
      error={error}
      onSubmit={() =>
        void submit(async () => {
          await deleteFolder(tree, folder, false);
          onClose();
        })
      }
      onClose={onClose}
    />
  );
}

/** Where what a folder holds goes when it is deleted, in a sentence or two. */
function whatStays(tree: FolderTree, folder: SidebarFolder, { chats, projects }: { chats: number; projects: number }, projectName: (projectId: string) => string): string {
  const nothing = "Nothing in it is deleted.";
  const parent = folder.parentId ? tree.byId.get(folder.parentId) : undefined;
  if (parent) return `${nothing} It all moves to ${parent.name}.`;
  const folders = tree.childrenOf({ folderId: folder.id }).length;
  const home = folder.projectId ? projectName(folder.projectId) : null;
  const up = [folders ? (folders === 1 ? "folder" : "folders") : null, projects ? (projects === 1 ? "project" : "projects") : null].filter(Boolean).join(" and ");
  const back = chats === 1 ? `Its chat goes back to ${home ?? "its place in the list"}.` : chats ? `Its chats go back to ${home ?? "their places in the list"}.` : null;
  const one = folders + projects === 1;
  const moved = up ? (home ? `Its ${up} ${one ? "moves" : "move"} to ${home}.` : `Its ${up} ${one ? "stays" : "stay"} in the list.`) : null;
  return [nothing, back, moved].filter(Boolean).join(" ");
}

/** The names of the person's projects, by ID. */
function useProjectNames(): (projectId: string) => string {
  const query = api.getProjects.useQuery({ queryKey: ["getProjects"], queryData: {} });
  return projectLabels(query.data?.status === 200 ? query.data.payload : []);
}
