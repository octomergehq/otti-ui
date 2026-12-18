/**
 * This computer's copy of a branch or project in the menus, inside Otti Desktop: Open in <editor> (a branch's
 * checkout), Reveal in Finder (File Explorer, the file manager) and Copy path. A branch's group has all three, wherever
 * it shows (a session's menu, a branch's heading and header, the Branches pages); a project's menu the last two, for
 * the project's folder, which holds a folder for each branch (an editor would index every branch's whole copy).
 *
 * Where no worker here keeps a copy, one item says why and what to do. Without an editor that can open folders (VS Code
 * not installed, the chosen application gone), Choose an editor… leads to Settings → This computer. Nothing outside the
 * desktop app, or in an app that predates them.
 */
import { useNavigate } from "@richie-router/react";
import { Copy, FolderCode, FolderOpen, Settings2 } from "lucide-react";
import { APP_ROUTE_PATHS } from "@/app/route-paths";
import { MenuItem } from "@/app/sidebar/menu";
import { useDesktopInfo } from "../state";
import { copyLocalPath, openLocalFolderInEditor, revealLabel, revealLocalFolder, useLocalEditor, useLocalFolder } from "../local-folders";

export function LocalFolderItems({
  projectSlug,
  branchName,
  reason,
  onNavigate,
}: {
  projectSlug: string;
  /** A branch's checkout; none for the project's folder. */
  branchName?: string | null;
  /** Why it can't be opened now (a branch that no longer exists), shown in place of the items. */
  reason?: string | null;
  /** Runs before Choose an editor… leaves the page (a sidebar row's menu closes the phone's sidebar). */
  onNavigate?: () => void;
}) {
  const navigate = useNavigate();
  const platform = useDesktopInfo()?.platform;
  const folder = useLocalFolder(projectSlug, branchName);
  const editor = useLocalEditor();
  if (!folder) return null;
  const reveal = revealLabel(platform);
  const editorItem = branchName && editor;
  if (folder.kind === "none" || reason)
    return (
      <MenuItem icon={editorItem ? <FolderCode /> : <FolderOpen />} reason={reason ?? (folder.kind === "none" ? folder.reason : null)}>
        {editorItem ? `Open in ${editor.name}` : reveal}
      </MenuItem>
    );
  return (
    <>
      {editorItem ? (
        editor.ready ? (
          <MenuItem icon={<FolderCode />} onSelect={() => void openLocalFolderInEditor(folder.path, editor.name)}>
            Open in {editor.name}
          </MenuItem>
        ) : (
          <MenuItem
            icon={<Settings2 />}
            hint={editor.settings.use === "application" ? `${editor.name} isn't where it was.` : "VS Code isn't installed on this computer."}
            onSelect={() => {
              onNavigate?.();
              void navigate({ to: APP_ROUTE_PATHS.settingsThisComputer, hash: "editor" });
            }}
          >
            Choose an editor…
          </MenuItem>
        )
      ) : null}
      <MenuItem icon={<FolderOpen />} onSelect={() => void revealLocalFolder(folder.path)}>
        {reveal}
      </MenuItem>
      <MenuItem icon={<Copy />} onSelect={() => void copyLocalPath(folder.path)}>
        Copy path
      </MenuItem>
    </>
  );
}
