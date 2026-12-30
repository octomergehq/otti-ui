/**
 * This computer's copies of the account's projects, inside the desktop app. Every worker with a workspace keeps a checkout
 * of every branch, its files kept current within seconds of a change on any worker, so a worker that runs here has the
 * agents' work, wherever they run. The app says where each worker here keeps the account's workspace (bridge 5): its
 * own worker's while it runs, else another of the account's workers it found on this computer (on Windows, in WSL too).
 * In it a project's folder is `projects/<slug>` and a branch's checkout `projects/<slug>/<branch>`.
 *
 * What the menus do with them: show the folder in the file manager (`openPath`), copy its path (`copyText`) and open
 * it in the editor the person chose in Settings → This computer (`openInEditor`, capability "editor").
 */
import { useEffect } from "react";
import { toast } from "@/components/ui/toast";
import { desktop, desktopErrorText, type DesktopPlatform, type EditorSettings, type LocalClientStatus } from "./bridge";
import { clientBusy, clientCanStart, refreshClients, workerIsRemote } from "./clients";
import { useDesktopAppSettings, useDesktopCapability, useDesktopInfo, useLocalClient } from "./state";

/** A workspace on this computer: its folder as this computer reaches it, and the worker that keeps it. */
export type LocalWorkspace = { root: string; worker: string; wsl: string | null };

/**
 * Where this computer keeps the account's projects, as the app reports it: the app's own worker's workspace first,
 * else another worker's here; null when no worker here keeps one; undefined when the app doesn't say (a browser, or an
 * app that predates bridge 5).
 */
export function localWorkspaceOf(status: LocalClientStatus | null): LocalWorkspace | null | undefined {
  if (!status || status.kind !== "worker" || status.workspace === undefined) return undefined;
  if (status.workspace && status.label) return { root: status.workspace, worker: status.label, wsl: null };
  for (const worker of status.otherWorkersHere ?? []) if (worker.workspace) return { root: worker.workspace, worker: worker.label, wsl: worker.wsl };
  return null;
}

/** The folder of all projects (`projects`), of a project (`projects/<slug>`) or of one of its branches
 * (`projects/<slug>/<branch>`, a branch's `/` a folder) in `workspace`, with the separator of the workspace's own path
 * (`\` on Windows, for a WSL workspace too). */
export function localFolderPath(workspace: LocalWorkspace, projectSlug?: string, branchName?: string | null): string {
  const separator = workspace.root.startsWith("\\\\") || /^[A-Za-z]:\\/.test(workspace.root) ? "\\" : "/";
  const root = workspace.root.replace(/[\\/]+$/, "");
  return [root, "projects", ...(projectSlug ? [projectSlug] : []), ...(branchName ? branchName.split("/") : [])].join(separator);
}

/** Why there is no copy here, in words, with what to do. */
function noWorkspaceReason(status: LocalClientStatus | null): string {
  if (workerIsRemote()) return "No worker on this computer keeps a copy of your projects. Run one to open them here.";
  if (status && clientBusy(status)) return "The worker on this computer is starting.";
  if (status && (status.state === "running" || status.state === "external")) return "The worker on this computer is still making its first copy of your projects.";
  if (status && clientCanStart(status)) return "Start the worker on this computer to keep a copy of your projects here.";
  return "No worker on this computer keeps a copy of your projects.";
}

/** A folder of this computer's copy: its path, or why there is none. */
export type LocalFolder = { kind: "here"; path: string; workspace: LocalWorkspace } | { kind: "none"; reason: string };

/** Whether the menus offer this computer's folders at all: inside an app that says where its workers keep the
 * projects (bridge 5). Menus that frame the items (a separator) ask first. */
export function useLocalFoldersShown(): boolean {
  const clients = useDesktopCapability("local-clients");
  const files = useDesktopCapability("local-files");
  const status = useLocalClient("worker");
  return clients && files && localWorkspaceOf(status) !== undefined;
}

/**
 * The folder of a project or branch on this computer, inside the desktop app; null where the menus offer nothing (a
 * browser, or an app that predates bridge 5). Reads the app's clients again when it mounts (an open menu), so a worker
 * started or stopped meanwhile counts.
 */
export function useLocalFolder(projectSlug: string | null | undefined, branchName?: string | null): LocalFolder | null {
  const clients = useDesktopCapability("local-clients");
  const files = useDesktopCapability("local-files");
  const capable = clients && files;
  const status = useLocalClient("worker");
  const platform = useDesktopInfo()?.platform;
  useEffect(() => {
    if (capable) refreshClients();
  }, [capable]);
  if (!capable || !projectSlug) return null;
  const workspace = localWorkspaceOf(status);
  if (workspace === undefined) return null;
  if (!workspace) return { kind: "none", reason: noWorkspaceReason(status) };
  return { kind: "here", path: localFolderPath(workspace, projectSlug, branchName), workspace };
}

/** What shows a folder in this platform's file manager, as its menus name it. */
export function revealLabel(platform: DesktopPlatform | undefined): string {
  if (platform === "darwin") return "Reveal in Finder";
  if (platform === "win32") return "Reveal in File Explorer";
  return "Open containing folder";
}

/** The editor Open in editor uses, by the name the menus give it; null outside an app with the "editor" capability. */
export function useLocalEditor(): { settings: EditorSettings; name: string; ready: boolean } | null {
  const capable = useDesktopCapability("editor");
  const settings = useDesktopAppSettings()?.editor;
  if (!capable || !settings) return null;
  return editorOf(settings);
}

export function editorOf(settings: EditorSettings): { settings: EditorSettings; name: string; ready: boolean } {
  const application = settings.use === "application" ? settings.application : null;
  return application ? { settings, name: application.name, ready: application.available } : { settings, name: "VS Code", ready: settings.vscode };
}

/** Shows the folder in the file manager; a toast says why it couldn't. */
export async function revealLocalFolder(path: string): Promise<void> {
  if (!desktop) return;
  try {
    const result = await desktop.openPath(path);
    if (!result.ok) toast.error("Couldn't show the folder", result.error ?? undefined);
  } catch (error) {
    toast.error("Couldn't show the folder", desktopErrorText(error));
  }
}

/** Copies the folder's path, as this computer reaches it. */
export async function copyLocalPath(path: string): Promise<void> {
  if (!desktop) return;
  try {
    await desktop.copyText(path);
    toast("Path copied", { description: path });
  } catch (error) {
    toast.error("Couldn't copy the path", desktopErrorText(error));
  }
}

/** Opens the folder in the chosen editor; a toast says why it couldn't. */
export async function openLocalFolderInEditor(path: string, editorName: string): Promise<void> {
  if (!desktop) return;
  try {
    const result = await desktop.openInEditor(path);
    if (!result.ok) toast.error(`Couldn't open it in ${editorName}`, result.error ?? undefined);
  } catch (error) {
    toast.error(`Couldn't open it in ${editorName}`, desktopErrorText(error));
  }
}
