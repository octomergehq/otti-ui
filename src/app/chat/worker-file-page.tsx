import { Loader2, MessageSquare } from "lucide-react";
import { useCallback, useMemo, useState, type ReactNode } from "react";
import { useLocation, useNavigate, useParams } from "@richie-router/react";
import { Button } from "@/components/ui/button";
import { toast } from "@/components/ui/toast";
import { WorkerFileHrefContext, WorkerFileSessionContext } from "@/components/ui/worker-file-link-context";
import { NO_SOURCE_WORKER, workerFilePageHref, workerFilePageTarget } from "@/lib/worker-file";
import { OWNER_FILE_SOURCE } from "@/lib/worker-file-cache";
import { authClient } from "@/platform-lib/auth-client";
import { newFileViewMemory, type FileViewMemory } from "@/project/components/TextFilePreview";
import { useDocumentTitle } from "@/app/document-title";
import { addressWith, replaceAddress } from "@/app/replace-address";
import { APP_ROUTE_PATHS, resolveRoutePath } from "@/app/route-paths";
import { onlySignInChoice, signInLabel, useSignIn, useSignInProviders } from "@/app/sign-in";
import { formatWorkerFileLines, type WorkerFileLines, type WorkerFileLink, type WorkerFileOrigin } from "../../../shared/worker-file-reference";
import { artifactSelection, downloadUnpreviewable, fileName, linkSelection, WorkerFileFrame, type OpenFile, type WorkerFileEntry, type WorkerFileSelection } from "./worker-file-view";

/** Where the reader was in each file this tab showed, by history entry, so Back returns there. */
const views = new Map<string, FileViewMemory>();
function viewOf(key: string): FileViewMemory {
  let view = views.get(key);
  if (!view) views.set(key, (view = newFileViewMemory()));
  return view;
}

function Centered({ children }: { children: ReactNode }) {
  return <div className="flex min-h-[100dvh] items-center justify-center bg-background p-6 text-foreground">{children}</div>;
}

/**
 * A file of a chat in a browser tab of its own: what Cmd/Ctrl-click on
 * a file link opens, and Open in a new tab in the file viewer. It fills the
 * tab without the app's navigation. Links in a previewed document open here,
 * as the tab's next page, so the browser's Back returns to the document where
 * the reader left it; Cmd/Ctrl-click opens them in yet another tab. The file
 * is read as the chat reads it, in the chat's name, on the worker of the
 * message that linked it.
 */
export function WorkerFilePage() {
  const { projectId, branchName, sessionId } = useParams() as { projectId?: string; branchName?: string; sessionId: string };
  const session = authClient.useSession();
  const { signIn, pending, error } = useSignIn(typeof window === "undefined" ? APP_ROUTE_PATHS.home : `${window.location.pathname}${window.location.search}`);
  const providers = useSignInProviders(!session.isPending && !session.data);
  if (session.isPending)
    return (
      <Centered>
        <Loader2 aria-hidden className="size-6 animate-spin text-muted-foreground" />
      </Centered>
    );
  if (!session.data)
    return (
      <Centered>
        <div className="max-w-sm space-y-3 text-center text-sm">
          <p className="text-muted-foreground">Sign in as the chat's owner to see this file.</p>
          <Button type="button" onClick={() => signIn(onlySignInChoice(providers.data))} disabled={pending}>
            {pending ? <Loader2 aria-hidden className="size-4 animate-spin" /> : null}
            {signInLabel(providers.data)}
          </Button>
          {error ? <p className="text-destructive">{error}</p> : null}
        </div>
      </Centered>
    );
  return <FilePage key={sessionId} sessionId={sessionId} projectId={projectId} branchName={branchName} />;
}

function FilePage({ sessionId, projectId, branchName }: { sessionId: string; projectId?: string; branchName?: string }) {
  const location = useLocation();
  const navigate = useNavigate();
  const chatHref =
    (projectId && branchName
      ? resolveRoutePath(APP_ROUTE_PATHS.branchChat, { projectId, branchName, sessionId })
      : resolveRoutePath(APP_ROUTE_PATHS.workspaceChat, { sessionId })) ?? APP_ROUTE_PATHS.home;
  const searchStr = location.searchStr;
  const selection = useMemo((): WorkerFileSelection | null => {
    const target = workerFilePageTarget(new URLSearchParams(searchStr));
    if (!target) return null;
    const location = { ...(target.lines ? { lines: target.lines } : {}), ...(target.anchor ? { anchor: target.anchor } : {}) };
    // Only the node matters for reading a link (its worker is the one the node recorded): the address names no worker.
    if (target.kind === "link") return { path: target.path, origin: { nodeId: target.nodeId, worker: { label: "", resourceId: "" } }, ...location };
    return { ...artifactSelection(sessionId, target.filename, target.workerId ? { resourceId: target.workerId, label: "" } : null), ...location };
  }, [searchStr, sessionId]);
  // Each history entry this tab pushed has its own key; the first is known by its address.
  const state = location.state as { workerFile?: unknown } | null;
  const entryKey = typeof state?.workerFile === "string" ? state.workerFile : location.href;
  const [attempts, setAttempts] = useState<Record<string, number>>({});
  const attempt = attempts[entryKey] ?? 0;
  const entry = useMemo(
    (): WorkerFileEntry | null => (selection ? { id: entryKey, selection, view: viewOf(entryKey), attempt } : null),
    [attempt, entryKey, selection],
  );
  const reload = useCallback(() => setAttempts((current) => ({ ...current, [entryKey]: (current[entryKey] ?? 0) + 1 })), [entryKey]);
  const locate = useCallback((location: { lines?: WorkerFileLines; anchor?: string }) => {
    replaceAddress(
      addressWith({
        lines: location.lines ? formatWorkerFileLines(location.lines) : null,
        section: location.anchor ?? null,
      }),
    );
  }, []);
  const follow = useCallback<OpenFile>(
    (link, origin) => {
      if (link.path === null) {
        toast.error("Can't open this link", link.error);
        return;
      }
      if (!origin) {
        toast.error("Can't open this link", NO_SOURCE_WORKER);
        return;
      }
      // A file no preview shows downloads, rather than opening a page that offers nothing but its Download.
      if (downloadUnpreviewable(OWNER_FILE_SOURCE, sessionId, linkSelection(link, origin))) return;
      const search = {
        path: link.path,
        node: origin.nodeId,
        ...(link.lines ? { lines: formatWorkerFileLines(link.lines) } : {}),
        ...(link.anchor ? { section: link.anchor } : {}),
      };
      const next = { workerFile: crypto.randomUUID() };
      if (projectId && branchName)
        void navigate({ to: APP_ROUTE_PATHS.branchChatFile, params: { projectId, branchName, sessionId }, search, state: next });
      else void navigate({ to: APP_ROUTE_PATHS.workspaceChatFile, params: { sessionId }, search, state: next });
    },
    [branchName, navigate, projectId, sessionId],
  );
  const fileHref = useCallback(
    (link: WorkerFileLink, origin: WorkerFileOrigin | null) =>
      link.path !== null && origin
        ? workerFilePageHref(chatHref, {
            kind: "link",
            path: link.path,
            nodeId: origin.nodeId,
            ...(link.lines ? { lines: link.lines } : {}),
            ...(link.anchor ? { anchor: link.anchor } : {}),
          })
        : null,
    [chatHref],
  );

  const title = selection ? fileName(selection.path) : "File";
  useDocumentTitle(title);

  if (!entry)
    return (
      <Centered>
        <div className="max-w-sm space-y-3 text-center text-sm">
          <p className="text-muted-foreground">This address names no file of the chat.</p>
          <Button asChild variant="outline">
            <a href={chatHref}>
              <MessageSquare />
              Open chat
            </a>
          </Button>
        </div>
      </Centered>
    );
  return (
    <WorkerFileSessionContext.Provider value={sessionId}>
      <WorkerFileHrefContext.Provider value={fileHref}>
        <div className="flex h-[100dvh] flex-col bg-background pt-[env(safe-area-inset-top)] pr-[env(safe-area-inset-right)] pb-[env(safe-area-inset-bottom)] pl-[env(safe-area-inset-left)] text-foreground">
          <WorkerFileFrame chrome="page" sessionId={sessionId} chatHref={chatHref} entry={entry} onFollow={follow} onLocate={locate} onReload={reload} />
        </div>
      </WorkerFileHrefContext.Provider>
    </WorkerFileSessionContext.Provider>
  );
}
