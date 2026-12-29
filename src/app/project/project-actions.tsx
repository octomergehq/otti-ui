/**
 * A project's own actions, written once for every menu that has them: the project's header,
 * All projects' lines and the session list's project rows.
 *
 * `useProjectMenu` returns the items, for a `RowMenu` (a dropdown, or a phone's sheet) or a `DropdownMenuContent`, and
 * the dialogs, which the caller renders outside the menu, since a menu's content leaves when it closes (as the
 * branch's `useBranchMenu` does). A live project has Mark all as seen while one of its sessions is unseen, Pin
 * or Unpin, Change icon… and Share…, then Archive project… and Delete project…; an archived one has Unarchive project… and Delete
 * project… (the archive dialogs). Inside the desktop app a live project also has its folder on this computer (`local`:
 * Reveal in Finder and Copy path), which each menu places itself. What can't be done now is disabled with its reason
 * in the menu.
 *
 * A team's own project (`team`) is the whole team's already, so it has no Share…, and only its admins change its icon,
 * archive or delete it.
 */
import { useState, type ReactNode } from "react";
import { useLocation, useNavigate } from "@richie-router/react";
import { Archive, ArchiveRestore, CheckCheck, Loader2, Palette, Pin, PinOff, Share2, Trash2 } from "lucide-react";
import { api, isErrorResponse, queryClient } from "@/api/client";
import { apiErrorMessage } from "@/api/api-error";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { APP_ROUTE_PATHS } from "@/app/route-paths";
import { useArchiveDialogs } from "@/app/archive/archive-dialogs";
import { isArchivedProject } from "@/app/archive/archive-model";
import { ShareDialog } from "@/app/teams/share-dialog";
import { useSidebarPins } from "@/app/components/sidebar-pins";
import { markNewChatsDeleted } from "@/app/chat/new-chat-queue";
import { useChatAttention } from "@/app/components/chat-attention";
import { ProjectDeletionRemoteNotice } from "@/app/components/SshRemoteSetup";
import { deletionRetryText, sendDeletion } from "@/app/components/projects-sidebar-deletion";
import { MenuItem, MenuSeparator } from "@/app/sidebar/menu";
import { useLocalFoldersShown } from "@/app/desktop/local-folders";
import { LocalFolderItems } from "@/app/desktop/menus/local-folder";
import { ProjectIconDialog } from "./ProjectIconDialog";

/** The project a menu acts on: its slug names it in the dialogs; `archive` says whether it is archived or being archived. */
/** `team`: the team whose own it is, with the user's role in it. */
export type ProjectMenuTarget = { id: string; slug: string; archive?: { status: "pending" | "archived" } | null; team?: { slug: string; role: "admin" | "member" } | null };

export type ProjectMenu = {
  /** Mark all as seen (while one of its sessions is unseen), Pin or Unpin, Change icon… and Share…: a live project's; null
   * for an archived one. */
  live: ReactNode;
  /** Archive project… and Delete project…, or an archived project's Unarchive project… and Delete project…. */
  archiveDelete: ReactNode;
  /** Both, with a separator between them. */
  items: ReactNode;
  /** Inside the desktop app, a live project's folder on this computer, which holds a folder for each branch: Reveal in
   * Finder (File Explorer, the file manager) and Copy path. Null elsewhere. */
  local: ReactNode;
  /** The icon, Share and Delete dialogs: render them outside the menu. */
  dialogs: ReactNode;
  /** One of the dialogs is open: a menu mounted only while it shows stays mounted until it closes. */
  active: boolean;
};

export function useProjectMenu({
  project,
  label,
  shareHint,
}: {
  project: ProjectMenuTarget;
  /** The project's name as the menu's place shows it (`projectDisplayName`). */
  label: string;
  /** Who reads it now, said under Share… (the header's phone menu). */
  shareHint?: ReactNode;
}): ProjectMenu {
  const pins = useSidebarPins();
  const attention = useChatAttention();
  const openArchiveDialog = useArchiveDialogs();
  const [dialog, setDialog] = useState<"icon" | "share" | "delete" | null>(null);
  const localShown = useLocalFoldersShown();
  const target = { id: project.id, slug: project.slug };
  const archived = isArchivedProject(project);
  const pinned = pins?.isProjectPinned(project.id) ?? false;
  const managed = !project.team || project.team.role === "admin";
  const live = archived ? null : (
    <>
      {attention.hasUnseenIn(project.id) ? (
        <MenuItem icon={<CheckCheck />} onSelect={() => attention.markAllSeen(project.id)}>
          Mark all as seen
        </MenuItem>
      ) : null}
      {pins ? (
        <MenuItem icon={pinned ? <PinOff /> : <Pin />} onSelect={() => pins.toggleProjectPin(project.id)}>
          {pinned ? "Unpin" : "Pin"}
        </MenuItem>
      ) : null}
      {managed ? (
        <MenuItem icon={<Palette />} onSelect={() => setDialog("icon")}>
          Change icon…
        </MenuItem>
      ) : null}
      {project.team ? null : (
        <MenuItem icon={<Share2 />} hint={shareHint} onSelect={() => setDialog("share")}>
          Share…
        </MenuItem>
      )}
    </>
  );
  const archiveDelete = !managed ? null : archived ? (
    <>
      <MenuItem icon={<ArchiveRestore />} onSelect={() => openArchiveDialog({ kind: "unarchive-project", project: target })}>
        Unarchive project…
      </MenuItem>
      <MenuItem icon={<Trash2 />} destructive onSelect={() => openArchiveDialog({ kind: "delete-project", project: target })}>
        Delete project…
      </MenuItem>
    </>
  ) : (
    <>
      <MenuItem
        icon={<Archive />}
        reason={project.archive?.status === "pending" ? "Its branches are being archived." : null}
        onSelect={() => openArchiveDialog({ kind: "archive-project", project: target })}
      >
        Archive project…
      </MenuItem>
      <MenuItem icon={<Trash2 />} destructive onSelect={() => setDialog("delete")}>
        Delete project…
      </MenuItem>
    </>
  );
  const items = (
    <>
      {live}
      {live && archiveDelete ? <MenuSeparator /> : null}
      {archiveDelete}
    </>
  );
  const dialogs = (
    <>
      {dialog === "icon" ? <ProjectIconDialog projectId={project.id} label={label} onClose={() => setDialog(null)} /> : null}
      {dialog === "share" ? <ShareDialog target={{ kind: "project", projectId: project.id, projectSlug: project.slug }} open onOpenChange={(next) => !next && setDialog(null)} /> : null}
      {dialog === "delete" ? <DeleteProjectDialog project={target} label={label} onClose={() => setDialog(null)} /> : null}
    </>
  );
  return { live, archiveDelete, items, local: localShown && !archived ? <LocalFolderItems projectSlug={project.slug} /> : null, dialogs, active: dialog !== null };
}

/**
 * Delete project… of a live project: deleted in the request, or refused with its reason (a conversation still
 * running, an import or a save in progress, storage that didn't answer before anything changed). A lost answer is
 * asked again; a project gone by then was deleted. Deleted, its pins go, its chats' slots in New Chat say that they
 * were deleted and a page of it leaves for home. An archived project's is the archive dialogs' (`delete-project`),
 * which says that its archived branches go along.
 */
export function DeleteProjectDialog({ project, label, onClose }: { project: { id: string; slug: string }; label: string; onClose: () => void }) {
  const navigate = useNavigate();
  const location = useLocation();
  const pins = useSidebarPins();
  const mutation = api.deleteProject.useMutation();
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [retrying, setRetrying] = useState<string | null>(null);
  const remove = async () => {
    if (pending) return;
    setError(null);
    setPending(true);
    try {
      let repeated = false;
      await sendDeletion(async () => {
        try {
          return await mutation.mutateAsync({ params: { id: project.id } });
        } catch (cause) {
          if (repeated && isErrorResponse(cause) && cause.status === 404) return null;
          repeated = true;
          throw cause;
        }
      }, setRetrying);
      if (pins) {
        const remaining = pins.pinnedItems.filter((item) => !(item.type === "project" && item.id === project.id) && !(item.type === "session" && item.projectId === project.id));
        if (remaining.length !== pins.pinnedItems.length) pins.setPinnedItems(remaining);
      }
      markNewChatsDeleted({ projectId: project.id });
      onClose();
      if (location.pathname.includes(`/${project.id}`)) navigate({ to: APP_ROUTE_PATHS.home });
      await Promise.all([queryClient.invalidateQueries({ queryKey: ["getProjects"] }), queryClient.invalidateQueries({ queryKey: ["getRecentChats"] })]);
    } catch (cause) {
      setError(apiErrorMessage(cause, "Could not delete the project"));
    } finally {
      setPending(false);
      setRetrying(null);
    }
  };
  return (
    <Dialog open onOpenChange={(next) => !next && !pending && onClose()}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Delete {label}?</DialogTitle>
          <DialogDescription>
            This permanently deletes the project and all its branches, chats and sub-agents, with their messages, tool results, images and files, and their artifacts
            folders on your workers. This can't be undone.
          </DialogDescription>
        </DialogHeader>
        <ProjectDeletionRemoteNotice projectId={project.id} enabled />
        {error ? <p className="text-sm text-destructive">{error}</p> : null}
        {pending ? (
          <p role="status" className="text-sm text-muted-foreground">
            Deleting {label}…{retrying ? ` ${deletionRetryText(retrying)}` : ""}
          </p>
        ) : null}
        <div className="mt-4 flex justify-end gap-2">
          <Button variant="outline" disabled={pending} onClick={onClose}>
            Cancel
          </Button>
          <Button variant="destructive" onClick={() => void remove()} disabled={pending}>
            {pending ? <Loader2 className="size-4 animate-spin" /> : <Trash2 className="size-4" />}
            Delete project
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}
