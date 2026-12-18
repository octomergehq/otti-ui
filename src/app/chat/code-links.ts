import { codeFileKind } from "../../../shared/code-file-kinds";
import { formatWorkerFileLines, parseWorkerFileLines, type WorkerFileLines, type WorkerFileLink } from "../../../shared/worker-file-reference";

/**
 * Links in a chat to the text files of its branch's checkout open in the Code panel, at the lines or Markdown section
 * they name; every other file link opens in the chat's file viewer, as before.
 */

/** The checkout of a project's branch as agents' links name it (`fileCwd`). */
export const checkoutRoot = (projectSlug: string, branchName: string) => `$OTTI_ROOT/projects/${projectSlug}/${branchName}`;

/** A file of the checkout as the Code panel opens it: its path in the code viewer's form (`/src/app.ts`) and any
 * lines or Markdown section anchor the link names. */
export type CodeLinkTarget = { path: string; lines?: WorkerFileLines; anchor?: string };

/** The text file of `checkout` that `link` names; null for anything else (a folder, a picture or another file that
 * isn't text by its name, a file of another checkout, a link that names no readable file), which the file viewer
 * shows. Whether the checkout's synchronized copy holds the file is learned when the panel reads it. */
export function checkoutTextFile(checkout: string, link: WorkerFileLink): CodeLinkTarget | null {
  if (link.path === null || !link.path.startsWith(`${checkout}/`)) return null;
  const relative = link.path.slice(checkout.length + 1);
  if (!relative || relative.endsWith("/") || codeFileKind(relative) !== "text") return null;
  return { path: `/${relative}`, ...(link.lines ? { lines: link.lines } : {}), ...(link.anchor ? { anchor: link.anchor } : {}) };
}

/** The address's form of a code viewer path: without its leading slash (`src/app.ts`). */
export const codeAddressPath = (path: string) => path.replace(/^\/+/, "");
/** A code viewer path (`/src/app.ts`) from an address's, with or without its leading slash. */
export const codeViewerPath = (path: string) => `/${path.replace(/^\/+/, "")}`;

/** Lines in an address (`12`, `12-16`). */
export const formatCodeLines = formatWorkerFileLines;
export const parseCodeLines = parseWorkerFileLines;

const fileKey = (projectId: string, branchName: string, path: string) => `${projectId}\u0000${branchName}\u0000${codeViewerPath(path)}`;

/**
 * Where a chat sends a link to a file that the Code panel then finds it can't show (the checkout's synchronized copy
 * lacks it: ignored by Git, or not published yet; or it isn't text after all): the chat's file viewer, which reads it
 * on the worker. Kept for the last link to each file, until the panel takes it.
 */
const fallbacks = new Map<string, () => void>();
export function rememberCodeLinkFallback(projectId: string, branchName: string, path: string, open: () => void) {
  const key = fileKey(projectId, branchName, path);
  fallbacks.delete(key);
  fallbacks.set(key, open);
  while (fallbacks.size > 20) fallbacks.delete(fallbacks.keys().next().value!);
}
/** The fallback of the link that opened this file, once: the panel calls it when it can't show the file. */
export function takeCodeLinkFallback(projectId: string, branchName: string, path: string): (() => void) | undefined {
  const key = fileKey(projectId, branchName, path);
  const open = fallbacks.get(key);
  fallbacks.delete(key);
  return open;
}

/**
 * A link followed again to the file and lines the panel already shows leaves the address as it is, so the panel
 * hears of it here and brings the lines back into view.
 */
type RevealListener = (projectId: string, branchName: string, target: CodeLinkTarget) => void;
const revealListeners = new Set<RevealListener>();
export function announceCodeLink(projectId: string, branchName: string, target: CodeLinkTarget) {
  for (const listener of revealListeners) listener(projectId, branchName, target);
}
export function onCodeLink(listener: RevealListener): () => void {
  revealListeners.add(listener);
  return () => revealListeners.delete(listener);
}
