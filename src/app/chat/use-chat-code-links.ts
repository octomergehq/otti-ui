import { useMemo } from "react";
import { useRouter } from "@richie-router/react";
import { branchViewHref } from "@/app/branch/branch-views";
import { useProject } from "@/app/branch/use-branch-data";
import { CodeFileError, loadCodeFile } from "@/project/components/code-editor/code-file";
import type { WorkerFileLink } from "../../../shared/worker-file-reference";
import { useOptionalChatSidePanel } from "./chat-side-panel";
import { announceCodeLink, checkoutRoot, checkoutTextFile, codeAddressPath, formatCodeLines, rememberCodeLinkFallback } from "./code-links";

/**
 * A project chat's links to the text files of its branch's checkout, for its file
 * viewer to route (`WorkerFileViewer`'s `codeLinks`): they open in the Code panel beside the chat, at the lines they
 * name, where the page has room for a panel, and on a phone in the chat's modal over it. Without room in a wider window
 * they open the Code page, once the file is known to be there. A file the synchronized copy lacks, or that isn't text, shows in the file viewer as before (`showHere`).
 * Undefined outside a project chat, or until its project's name is known.
 */
export function useChatCodeLinks(projectId: string | undefined, branchName: string | undefined): ((link: WorkerFileLink, showHere: () => void) => boolean) | undefined {
  const projectSlug = useProject(projectId)?.project.slug;
  const sidePanel = useOptionalChatSidePanel();
  const router = useRouter();
  const panel = sidePanel?.enabled ? sidePanel : null;
  // Unknown until the page is measured (null): taken as room, as the panel then shows once it is.
  const room = panel ? panel.modal !== null || panel.room : false;
  const openPanel = panel?.openPanel;
  return useMemo(() => {
    if (!projectId || !branchName || !projectSlug) return undefined;
    const checkout = checkoutRoot(projectSlug, branchName);
    return (link: WorkerFileLink, showHere: () => void) => {
      const target = checkoutTextFile(checkout, link);
      if (!target) return false;
      const place = {
        path: codeAddressPath(target.path),
        ...(target.lines ? { lines: formatCodeLines(target.lines) } : {}),
        ...(target.anchor ? { section: target.anchor } : {}),
      };
      if (openPanel && room !== false) {
        rememberCodeLinkFallback(projectId, branchName, target.path, showHere);
        openPanel("code", place, { focus: true });
        announceCodeLink(projectId, branchName, target);
        return true;
      }
      // The Code page replaces the chat: only for a file it can show.
      void loadCodeFile(fetch, { kind: "branch", projectId, branchName }, target.path).then(
        () => {
          router.history.push(branchViewHref("code", { projectId, branchName, place }));
          window.dispatchEvent(new PopStateEvent("popstate"));
        },
        (error: unknown) => {
          if (error instanceof CodeFileError && (error.status === 404 || error.status === 415)) showHere();
          else {
            router.history.push(branchViewHref("code", { projectId, branchName, place }));
            window.dispatchEvent(new PopStateEvent("popstate"));
          }
        },
      );
      return true;
    };
  }, [branchName, openPanel, projectId, projectSlug, room, router]);
}
