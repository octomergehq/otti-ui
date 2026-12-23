/**
 * An AGENTS.md that Settings manages as one file: the account's (Settings →
 * Instructions) and a project's private one (the project's Settings →
 * Instructions). The card shows the file's first lines; Open edits it in
 * a full-screen editor, so the file's own scrolling never captures swipes meant
 * for the page. Its Markdown headings render as plain bold text, outside the
 * page's heading outline. Delete removes the file after a confirmation,
 * over the version the card shows, so a card that is out of date can't delete a
 * newer one.
 */
import { useRef, useState, type ComponentProps } from "react";
import { Loader2, Pencil, Trash2, XIcon } from "lucide-react";
import { Dialog as DialogPrimitive } from "radix-ui";
import { api, queryClient } from "@/api/client";
import { apiErrorMessage } from "@/api/api-error";
import { Button } from "@/components/ui/button";
import { Dialog } from "@/components/ui/dialog";
import { Streamdown } from "@/components/ui/streamdown";
import { dismissToast, toast } from "@/components/ui/toast";
import { AgentFileEditor } from "@/project/components/AgentFileEditor";
import { agentScopeKey, scopeQuery } from "@/project/components/agent-file-source";
import { agentFileConflict, agentMutationKey, hasPendingAgentMutation, runAgentFileMutation, useAgentFileUser } from "@/project/components/agent-file-operation";
import type { MarkdownRenderOptions } from "@/project/components/TextFilePreview";
import { defaultRehypePlugins, defaultUrlTransform } from "streamdown";
import type { AgentFileScope } from "../../../shared/agent-files";
import { ErrorState, LoadingState, TOUCH_BUTTON, TOUCH_ICON_BUTTON, formatDateTime, formatRelativeTime, useConfirm, useReturnFocus } from "./settings-ui";

const PATH = "AGENTS.md";

/** Markdown headings as bold text: smaller, and not part of the page outline. The setup checklist's AGENTS.md preview renders the same. */
const quiet = (className: string) =>
  function QuietHeading({ children }: ComponentProps<"h1"> & { node?: unknown }) {
    return <p className={className}>{children}</p>;
  };
export const QUIET_MARKDOWN: MarkdownRenderOptions = {
  rehypePlugins: Object.values(defaultRehypePlugins),
  urlTransform: defaultUrlTransform,
  components: {
    h1: quiet("mt-4 mb-2 text-base font-semibold first:mt-0"),
    h2: quiet("mt-4 mb-2 text-sm font-semibold first:mt-0"),
    h3: quiet("mt-3 mb-1 text-sm font-semibold first:mt-0"),
    h4: quiet("mt-3 mb-1 text-sm font-medium first:mt-0"),
    h5: quiet("mt-3 mb-1 text-sm font-medium first:mt-0"),
    h6: quiet("mt-3 mb-1 text-sm font-medium first:mt-0"),
  },
};

/** The first lines of a file, enough to recognize it. */
function excerpt(content: string, lines = 14) {
  return content.split("\n").slice(0, lines).join("\n");
}

/** What the card says of its file, which differs between the account's and a project's private one. */
export type AgentsFileTexts = {
  /** The file's name in titles: "Account AGENTS.md". */
  name: string;
  /** The card's text when there is no file yet. */
  missing: string;
  /** The deletion's confirmation: "Delete your account AGENTS.md?". */
  deleteTitle: string;
  /** Who stops receiving it, in the confirmation: "Agents". */
  receivers: string;
  /** What agents receive after the deletion, in its notice: "Agents receive no account instructions from their next model request." */
  deleted: string;
};

/** The workspace path of the AGENTS.md in folder `root` (the workspace's root: ""), as the card names it. */
function displayPath(root: string) {
  return `$OTTI_ROOT/${root ? `${root}/` : ""}${PATH}`;
}

function FullScreenEditor({ scope, title, open, onOpenChange, onSaved }: { scope: AgentFileScope; title: string; open: boolean; onOpenChange: (open: boolean) => void; onSaved: () => void }) {
  const returnFocus = useReturnFocus();
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogPrimitive.Portal>
        <DialogPrimitive.Overlay className="fixed inset-0 z-50 bg-black/50" />
        <DialogPrimitive.Content
          aria-describedby={undefined}
          onOpenAutoFocus={returnFocus.onOpenAutoFocus}
          onCloseAutoFocus={returnFocus.onCloseAutoFocus}
          data-fits-keyboard=""
          className="fixed inset-0 z-50 flex flex-col bg-background outline-none md:inset-6 md:mx-auto md:max-w-5xl md:rounded-lg md:border md:shadow-lg"
        >
          <div className="flex shrink-0 items-center gap-2 border-b py-1.5 pl-4 pr-2">
            <DialogPrimitive.Title className="min-w-0 flex-1 truncate text-base font-semibold">{title}</DialogPrimitive.Title>
            <DialogPrimitive.Close asChild>
              <Button type="button" variant="ghost" size="icon" aria-label="Close the editor" className={TOUCH_ICON_BUTTON}>
                <XIcon className="size-5" />
              </Button>
            </DialogPrimitive.Close>
          </div>
          <div className="min-h-0 flex-1 in-data-cramped:h-full in-data-cramped:flex-none">
            <AgentFileEditor scope={scope} path={PATH} markdown={QUIET_MARKDOWN} onSaved={onSaved} />
          </div>
        </DialogPrimitive.Content>
      </DialogPrimitive.Portal>
    </Dialog>
  );
}

/**
 * The scope's AGENTS.md (`scope`: the account, or a project's private file, whose folder is `root` in the workspace):
 * its path, size and last change, its first lines, Open in the editor or Create, and Delete.
 */
export function AgentsFileCard({ scope, root, texts }: { scope: AgentFileScope; root: string; texts: AgentsFileTexts }) {
  const [editing, setEditing] = useState(false);
  const queryKey = ["readAgentFile", agentScopeKey(scope), PATH];
  // Read again whenever the page regains focus: an agent or another tab may
  // have changed the file meanwhile, and Delete names the version shown here.
  const fileQuery = api.readAgentFile.useQuery({ queryKey, queryData: { query: { ...scopeQuery(scope), path: PATH } }, refetchOnWindowFocus: "always" });
  const file = fileQuery.data?.status === 200 ? fileQuery.data.payload.file : undefined;
  const content = file?.content ?? "";
  const lines = content ? content.split("\n").length : 0;
  // The deletion runs as the editor's saves do (runAgentFileMutation): a lost
  // answer keeps it, and Retry deletion asks for the same one again.
  const userId = useAgentFileUser();
  const deleteKey = agentMutationKey(userId, `delete:${agentScopeKey(scope)}:${PATH}`);
  const deletePending = hasPendingAgentMutation(deleteKey);
  const [deleting, setDeleting] = useState(false);
  // The error a failed deletion showed: errors stay until dismissed, so the
  // next attempt takes it away.
  const deleteError = useRef<number | null>(null);
  const { confirm, dialog } = useConfirm();

  /** Deletes the file over the version this card shows (`expectedSha256`):
   * one that changed since is kept (409 `file_changed`), and the card reads
   * its current version. */
  async function deleteFile() {
    if (!deletePending) {
      if (!file) return;
      const confirmed = await confirm({
        title: texts.deleteTitle,
        description: (
          <>
            <p>
              {content.trim()
                ? `${texts.receivers} stop receiving its ${lines.toLocaleString()} ${lines === 1 ? "line" : "lines"} of instructions from their next model request.`
                : `It holds no instructions, so ${texts.receivers.toLowerCase()} receive nothing from it already.`}{" "}
              Every worker deletes its copy.
            </p>
            <p>This can&apos;t be undone. To keep its text, copy it from the editor first.</p>
          </>
        ),
        confirmLabel: "Delete AGENTS.md",
        destructive: true,
      });
      if (!confirmed) return;
    }
    setDeleting(true);
    if (deleteError.current !== null) dismissToast(deleteError.current);
    deleteError.current = null;
    try {
      await runAgentFileMutation(deleteKey, userId, { kind: "write", scope, files: [{ path: PATH, expectedSha256: file?.sha256 ?? "absent", content: null }] });
      // The server answered the deletion; a file there now was saved since.
      const current = await fileQuery.refetch();
      if (!current.isError && current.data?.status === 200 && current.data.payload.file)
        toast.info("AGENTS.md was saved again", "Another save created it again after the deletion; this page shows its current version.");
      else toast(`${texts.name} deleted`, { description: texts.deleted });
    } catch (cause) {
      if (agentFileConflict(cause)) {
        void fileQuery.refetch();
        deleteError.current = toast.error("Nothing was deleted", "This AGENTS.md changed after this page loaded it, by another save or an agent. The page now shows its current version: delete it again if you still want it gone.");
      } else if (hasPendingAgentMutation(deleteKey)) {
        deleteError.current = toast.error("The deletion has no answer yet", "This AGENTS.md may already be deleted. Retry deletion asks for the same deletion again; it is never applied twice.");
      } else {
        deleteError.current = toast.error("Could not delete AGENTS.md", apiErrorMessage(cause, "Nothing was deleted. Try again."));
      }
    } finally {
      setDeleting(false);
    }
  }

  return (
    <>
      {fileQuery.isError ? (
        <ErrorState message={apiErrorMessage(fileQuery.error, "Could not load this AGENTS.md.")} onRetry={() => void fileQuery.refetch()} />
      ) : file === undefined ? (
        <LoadingState label="Loading AGENTS.md…" />
      ) : (
        <div className="min-w-0 overflow-hidden rounded-lg border bg-card">
          <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1 border-b px-4 py-2 text-xs text-muted-foreground">
            <span className="min-w-0 font-mono [overflow-wrap:anywhere]">{displayPath(root)}</span>
            {file ? (
              <span>
                {lines.toLocaleString()} {lines === 1 ? "line" : "lines"}
                {file.updatedAt ? (
                  <>
                    {" · "}
                    <span title={formatDateTime(file.updatedAt)}>updated {formatRelativeTime(file.updatedAt)}</span>
                  </>
                ) : null}
              </span>
            ) : null}
          </div>
          {file && content.trim() ? (
            // A preview only: its links and text are not interactive here. Keyed
            // by the version: Streamdown's memoized nodes compare their source
            // positions, so an edit that keeps them ("v1" to "v2") would keep
            // showing the old text.
            <div inert className="relative max-h-56 overflow-hidden px-4 py-3 text-sm">
              <Streamdown key={file.sha256} mode="static" {...QUIET_MARKDOWN} className="min-w-0 [overflow-wrap:anywhere]">
                {excerpt(content)}
              </Streamdown>
              <div aria-hidden className="pointer-events-none absolute inset-x-0 bottom-0 h-16 bg-gradient-to-t from-card to-transparent" />
            </div>
          ) : (
            <p className="px-4 py-4 text-sm text-muted-foreground">
              {file ? `This AGENTS.md ${content ? "holds only whitespace" : "is empty"}, so agents receive nothing from it.` : texts.missing}
            </p>
          )}
          {deletePending && !deleting ? (
            <p role="status" className="border-t px-4 py-2 text-xs text-muted-foreground">
              An earlier deletion of this file has no answer yet. Retry deletion asks for it again; it is never applied twice.
            </p>
          ) : null}
          <div className="flex flex-wrap gap-1 border-t p-2">
            <Button type="button" variant="ghost" className={`min-w-0 flex-1 ${TOUCH_BUTTON}`} disabled={deleting} onClick={() => setEditing(true)}>
              <Pencil className="size-4" />
              {file ? "Open in the editor" : "Create AGENTS.md"}
            </Button>
            {file || deletePending ? (
              <Button
                type="button"
                variant="ghost"
                className={`text-destructive hover:bg-destructive/10 hover:text-destructive ${TOUCH_BUTTON}`}
                disabled={!userId || deleting}
                onClick={() => void deleteFile()}
              >
                {deleting ? <Loader2 className="size-4 animate-spin" /> : <Trash2 className="size-4" />}
                {deleting ? "Deleting…" : deletePending ? "Retry deletion" : "Delete"}
              </Button>
            ) : null}
          </div>
        </div>
      )}
      <FullScreenEditor scope={scope} title={texts.name} open={editing} onOpenChange={setEditing} onSaved={() => void queryClient.invalidateQueries({ queryKey })} />
      {dialog}
    </>
  );
}
