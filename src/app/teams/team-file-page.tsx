/**
 * A conversation's file in a team, in a browser tab of its own
 * (`/t/<team>/s/<session>/file?path=…`): the link the file viewer's Share and
 * Copy link give, and what the team's Files tab opens. It shows the newest
 * version shared with the team: of a conversation the team reads, the newest a
 * message recorded, or the file shared on its own, whichever is newer. Its
 * bytes are read through the team's content route, from the file cache or the
 * owner's worker through the server, never naming a worker. Like a chat's file
 * page it fills the tab, and links in a document it shows open here as the
 * tab's next page.
 */
import { Loader2, Files } from "lucide-react";
import { useCallback, useMemo, useState, type ReactNode } from "react";
import { useDocumentTitle } from "@/app/document-title";
import { useLocation, useNavigate, useParams } from "@richie-router/react";
import { api } from "@/api/client";
import { apiErrorMessage } from "@/api/api-error";
import { Button } from "@/components/ui/button";
import { toast } from "@/components/ui/toast";
import { ChatFileSourceContext, WorkerFileHrefContext, WorkerFileSessionContext } from "@/components/ui/worker-file-link-context";
import { authClient } from "@/platform-lib/auth-client";
import { newFileViewMemory, type FileViewMemory } from "@/project/components/TextFilePreview";
import { addressWith, replaceAddress } from "@/app/replace-address";
import { APP_ROUTE_PATHS } from "@/app/route-paths";
import { onlySignInChoice, signInLabel, useSignIn, useSignInProviders } from "@/app/sign-in";
import { RECORDED_AS_OF_KIND, WorkerFileFrame, downloadUnpreviewable, fileName, type OpenFile, type WorkerFileEntry, type WorkerFileSelection } from "@/app/chat/worker-file-view";
import type { ChatFileSource } from "@/lib/worker-file-cache";
import { parseWorkerFileLines, formatWorkerFileLines, type WorkerFileLines, type WorkerFileLink } from "../../../shared/worker-file-reference";
import { teamFilePagePath, teamFilesPath } from "../../../shared/teams";
import { PersonAvatar, relativeTime, useViewerId } from "./team-ui";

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

export function TeamFilePage() {
  const { team, sessionId } = useParams() as { team: string; sessionId: string };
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
          <p className="text-muted-foreground">This file is shared with the members of a team. Sign in to see it.</p>
          <Button type="button" onClick={() => signIn(onlySignInChoice(providers.data))} disabled={pending}>
            {pending ? <Loader2 aria-hidden className="size-4 animate-spin" /> : null}
            {signInLabel(providers.data)}
          </Button>
          {error ? <p className="text-destructive">{error}</p> : null}
        </div>
      </Centered>
    );
  return <TeamFile key={`${team}:${sessionId}`} team={team} sessionId={sessionId} />;
}

function NotShared({ team, message }: { team: string; message: string }) {
  return (
    <Centered>
      <div className="max-w-sm space-y-3 text-center text-sm">
        <h1 className="text-base font-semibold">Not found</h1>
        <p className="text-muted-foreground">{message}</p>
        <Button asChild variant="outline">
          <a href={teamFilesPath(team)}>
            <Files />
            Team files
          </a>
        </Button>
      </div>
    </Centered>
  );
}

const NOT_SHARED = "This file isn't shared with you, or isn't any more. Shared files are readable by the members of the team they are shared with.";

function TeamFile({ team, sessionId }: { team: string; sessionId: string }) {
  const location = useLocation();
  const navigate = useNavigate();
  const viewerId = useViewerId();
  const search = useMemo(() => new URLSearchParams(location.searchStr), [location.searchStr]);
  const path = search.get("path");
  const lines = parseWorkerFileLines(search.get("lines"));
  const anchor = search.get("section")?.trim() || null;
  const fileQuery = api.getTeamFile.useQuery({
    queryKey: ["getTeamWork", team, "file", sessionId, path ?? ""],
    queryData: { params: { team }, query: { session: sessionId, path: path ?? "" } },
    enabled: !!path,
    retry: false,
    refetchOnWindowFocus: false,
  });
  const file = fileQuery.data?.status === 200 ? fileQuery.data.payload.file : null;
  // The owner reading their own file through the team reads it as theirs.
  const ownerName = file && viewerId !== null && file.owner.id === viewerId ? null : (file?.owner.name ?? null);
  const source = useMemo<ChatFileSource>(() => ({ kind: "team", team, ownerName }), [team, ownerName]);
  const selection = useMemo((): WorkerFileSelection | null => {
    if (!path) return null;
    return {
      path,
      origin: null,
      ...(file ? { recordedAs: RECORDED_AS_OF_KIND[file.kind] } : {}),
      ...(lines ? { lines } : {}),
      ...(anchor ? { anchor } : {}),
    };
    // The file's kind says how its information words it; the rest is the address's.
  }, [path, file?.kind, lines?.start, lines?.end, anchor]); // eslint-disable-line react-hooks/exhaustive-deps
  const state = location.state as { workerFile?: unknown } | null;
  const entryKey = typeof state?.workerFile === "string" ? state.workerFile : location.href;
  const [attempts, setAttempts] = useState<Record<string, number>>({});
  const attempt = attempts[entryKey] ?? 0;
  const entry = useMemo((): WorkerFileEntry | null => (selection ? { id: entryKey, selection, view: viewOf(entryKey), attempt } : null), [attempt, entryKey, selection]);
  const reload = useCallback(() => setAttempts((current) => ({ ...current, [entryKey]: (current[entryKey] ?? 0) + 1 })), [entryKey]);
  const locate = useCallback((location: { lines?: WorkerFileLines; anchor?: string }) => {
    replaceAddress(addressWith({ lines: location.lines ? formatWorkerFileLines(location.lines) : null, section: location.anchor ?? null }));
  }, []);
  // A link in a document it shows names another file of the conversation: its page in the team, as the tab's next page.
  // A file no preview shows downloads instead, as the team reads it.
  const follow = useCallback<OpenFile>(
    (link) => {
      if (link.path === null) {
        toast.error("Can't open this link", link.error);
        return;
      }
      if (downloadUnpreviewable(source, sessionId, { path: link.path, origin: null, followed: true })) return;
      const next = { workerFile: crypto.randomUUID() };
      void navigate({
        to: APP_ROUTE_PATHS.teamSessionFile,
        params: { team, sessionId },
        search: { path: link.path, ...(link.lines ? { lines: formatWorkerFileLines(link.lines) } : {}), ...(link.anchor ? { section: link.anchor } : {}) },
        state: next,
      });
    },
    [navigate, sessionId, source, team],
  );
  const fileHref = useCallback((link: WorkerFileLink) => (link.path !== null ? teamFilePagePath(team, sessionId, link.path) : null), [sessionId, team]);

  const title = path ? fileName(path) : "File";
  useDocumentTitle(title);

  if (!path) return <NotShared team={team} message="This address names no file." />;
  if (fileQuery.isLoading)
    return (
      <Centered>
        <Loader2 aria-hidden className="size-6 animate-spin text-muted-foreground" />
      </Centered>
    );
  if (!file) {
    const message = apiErrorMessage(fileQuery.error, NOT_SHARED);
    return <NotShared team={team} message={/not found/i.test(message) ? NOT_SHARED : message} />;
  }
  if (!entry) return <NotShared team={team} message="This address names no file." />;
  const subtitle = (
    <span className="flex min-w-0 flex-wrap items-center gap-x-1.5 gap-y-0.5">
      <PersonAvatar person={file.owner} className="size-4 text-[9px]" />
      <span className="font-medium text-foreground">{ownerName === null ? "You" : file.owner.name}</span>
      <span aria-hidden="true">·</span>
      <span>{file.via === "share" ? "shared on its own" : file.session?.name ? <>from <a href={file.session.path} className="underline-offset-2 hover:underline">{file.session.name}</a></> : "from a shared conversation"}</span>
      <span aria-hidden="true">·</span>
      <time dateTime={file.at} title={new Date(file.at).toLocaleString()}>{relativeTime(file.at)}</time>
      <span aria-hidden="true">·</span>
      <a href={teamFilesPath(team)} className="underline-offset-2 hover:underline">All files</a>
    </span>
  );
  return (
    <ChatFileSourceContext.Provider value={source}>
      <WorkerFileSessionContext.Provider value={sessionId}>
        <WorkerFileHrefContext.Provider value={fileHref}>
          <div className="flex h-[100dvh] flex-col bg-background pt-[env(safe-area-inset-top)] pr-[env(safe-area-inset-right)] pb-[env(safe-area-inset-bottom)] pl-[env(safe-area-inset-left)] text-foreground">
            <WorkerFileFrame
              chrome="page"
              sessionId={sessionId}
              chatHref={file.session?.path ?? teamFilesPath(team)}
              entry={entry}
              onFollow={follow}
              onLocate={locate}
              onReload={reload}
              pageLink={file.session ? { href: file.session.path, label: "Open chat", kind: "chat" } : { href: teamFilesPath(team), label: "Team files", kind: "files" }}
              subtitle={subtitle}
            />
          </div>
        </WorkerFileHrefContext.Provider>
      </WorkerFileSessionContext.Provider>
    </ChatFileSourceContext.Provider>
  );
}
