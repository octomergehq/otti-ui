/**
 * `/t/<team>/files`: the team page's Files tab.
 * Every file the team opens, newest first: the files its members' shared
 * conversations link, attach, save or upload, and the files shared with it on
 * their own, each file once, at the newest version the team opens. A row
 * opens its file in a viewer over the list (its page in a tab of its own on a
 * Cmd/Ctrl-click, or from Expand), copies its link, and, for a file shared on
 * its own, lets its owner or a team admin stop sharing it.
 */
import { useEffect, useMemo, useState } from "react";
import { useInfiniteQuery } from "@tanstack/react-query";
import { Check, Copy, Files, Loader2, RefreshCw, Search, Share2, X } from "lucide-react";
import { api, client, queryClient } from "@/api/client";
import { apiErrorMessage } from "@/api/api-error";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { toast } from "@/components/ui/toast";
import { cn } from "@/lib/utils";
import { TeamPageFrame } from "@/app/team-list/TeamPageFrame";
import { useTeamTabCounts } from "@/app/team-list/team-list-data";
import { CONVERSATION_FILE_KIND_ICONS } from "@/app/chat/conversation-files";
import { savedFileIcon } from "@/app/chat/saved-file-preview";
import { formatTransferBytes } from "@/app/chat/transfer-display";
import { RECORDED_AS_OF_KIND } from "@/app/chat/worker-file-view";
import { useRecordedFilePreview, WorkerFileViewer } from "@/app/chat/worker-file-viewer";
import type { ChatFileSource } from "@/lib/worker-file-cache";
import type { TeamFileResponse } from "../../../contract";
import { CONVERSATION_FILE_KIND_LABELS } from "../../../shared/conversation-files";
import { teamFilesPath } from "../../../shared/teams";
import { SignedIn, TeamNotFound } from "./team-page";
import { AppLink, PersonAvatar, relativeTime, useViewerId } from "./team-ui";

export function TeamFilesPage({ team }: { team: string }) {
  return (
    <SignedIn>
      <TeamFiles team={team} />
    </SignedIn>
  );
}

type FilesPage = { team: { slug: string; name: string }; files: TeamFileResponse[]; nextCursor: string | null };

/** Under `getTeamWork`: the change feed refreshes it with the team page (shares, files shared on their own, the team's sessions). */
const filesKey = (team: string, q: string, member: string) => ["getTeamWork", team, "files", q, member] as const;

function TeamFiles({ team }: { team: string }) {
  const viewerId = useViewerId();
  const teamQuery = api.getTeam.useQuery({ queryKey: ["getTeam", team], queryData: { params: { team } }, retry: false });
  const tabs = useTeamTabCounts(team);
  const [typed, setTyped] = useState("");
  const [q, setQ] = useState("");
  const [member, setMember] = useState("");
  useEffect(() => {
    const timer = window.setTimeout(() => setQ(typed.trim()), 250);
    return () => window.clearTimeout(timer);
  }, [typed]);
  const query = useInfiniteQuery({
    queryKey: filesKey(team, q, member),
    initialPageParam: null as string | null,
    queryFn: async ({ pageParam, signal }) =>
      (await client.listTeamFiles({ params: { team }, query: { ...(pageParam ? { cursor: pageParam } : {}), ...(q ? { q } : {}), ...(member ? { member } : {}) }, abortSignal: signal })).payload as FilesPage,
    getNextPageParam: (page) => page.nextCursor ?? undefined,
    retry: false,
    refetchOnWindowFocus: false,
  });
  const [opened, setOpened] = useState<{ file: TeamFileResponse; n: number } | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  if (teamQuery.isLoading) return <div role="status" className="flex items-center gap-2 p-8 text-sm text-muted-foreground"><Loader2 className="h-4 w-4 animate-spin" />Loading…</div>;
  if (teamQuery.error || teamQuery.data?.status !== 200) return <TeamNotFound />;
  const { team: view, members } = teamQuery.data.payload;
  const files = query.data?.pages.flatMap((page) => page.files) ?? [];
  const filtered = !!q || !!member;

  const stop = async (file: TeamFileResponse) => {
    if (!file.share) return;
    setBusy(file.share.id);
    setError(null);
    try {
      await client.removeFileShare({ params: { shareId: file.share.id } });
      await queryClient.invalidateQueries({ queryKey: ["getTeamWork", team, "files"] });
      await queryClient.invalidateQueries({ queryKey: ["getSessionFileSharing"] });
    } catch (cause) {
      setError(apiErrorMessage(cause, "Sharing could not be stopped."));
    } finally {
      setBusy(null);
    }
  };

  return (
    <TeamPageFrame team={view} members={members} tabs={tabs} current="files">
      <div className="space-y-3">
        <div className="flex flex-wrap items-center gap-2">
          <label className="relative min-w-0 flex-1 basis-56">
            <span className="sr-only">Find a file by name</span>
            <Search className="pointer-events-none absolute top-1/2 left-2.5 size-4 -translate-y-1/2 text-muted-foreground" aria-hidden="true" />
            <Input value={typed} onChange={(event) => setTyped(event.target.value)} placeholder="Find a file by name" className="h-8 pr-8 pl-8" />
            {typed ? (
              <button type="button" onClick={() => setTyped("")} aria-label="Clear" className="absolute top-1/2 right-2 -translate-y-1/2 rounded text-muted-foreground hover:text-foreground">
                <X className="size-4" />
              </button>
            ) : null}
          </label>
          <select
            aria-label="Whose files"
            value={member}
            onChange={(event) => setMember(event.target.value)}
            className="h-8 rounded-md border bg-background px-2 text-sm"
          >
            <option value="">Everyone</option>
            {members.map((person) => (
              <option key={person.id} value={person.id}>{person.id === viewerId ? `${person.name} (you)` : person.name}</option>
            ))}
          </select>
          <Button variant="ghost" size="sm" disabled={query.isFetching} onClick={() => void query.refetch()}>
            <RefreshCw className={query.isFetching && !query.isFetchingNextPage ? "animate-spin motion-reduce:animate-none" : ""} />
            Refresh
          </Button>
        </div>
        <p className="text-xs text-muted-foreground">
          The files of the conversations shared with {view.name}, as their messages linked, attached, saved or uploaded them, and the files members
          shared on their own. Each opens at the newest version shared with the team.
        </p>
        {error ? <p role="alert" className="rounded-md bg-destructive/10 px-3 py-2 text-sm text-destructive">{error}</p> : null}
        {query.isPending ? (
          <div role="status" className="flex items-center gap-2 py-8 text-sm text-muted-foreground"><Loader2 className="size-4 animate-spin" />Loading files…</div>
        ) : !query.isError && !files.length ? (
          <div className="flex flex-col items-center gap-3 rounded-lg border border-dashed px-6 py-12 text-center">
            <Files className="size-8 text-muted-foreground/60" aria-hidden="true" />
            <p className="text-sm font-medium">{filtered ? "No files match" : "No files yet"}</p>
            <p className="max-w-md text-sm text-muted-foreground">
              {filtered
                ? "No file shared with the team has that name, or is that member's."
                : "Files that conversations shared with the team link, attach, save or upload appear here, and so does a file shared on its own: open it beside its chat and choose Share in its title bar."}
            </p>
          </div>
        ) : (
          <ul className="divide-y overflow-hidden rounded-lg border" aria-label="Files">
            {files.map((file) => (
              <TeamFileRow
                key={file.key}
                file={file}
                viewerId={viewerId}
                busy={busy !== null}
                stopping={busy === file.share?.id}
                onOpen={() => setOpened((current) => ({ file, n: (current?.n ?? 0) + 1 }))}
                onStop={() => void stop(file)}
              />
            ))}
          </ul>
        )}
        {query.isError ? (
          <div className="flex flex-col items-center gap-2 py-4 text-center" role="alert">
            <p className="text-sm text-destructive">{apiErrorMessage(query.error, `Could not load ${files.length ? "more " : ""}files. Please try again.`)}</p>
            <Button variant="outline" size="sm" disabled={query.isFetching} onClick={() => void (query.isFetchNextPageError ? query.fetchNextPage() : query.refetch())}>Retry</Button>
          </div>
        ) : null}
        {query.hasNextPage && !query.isError ? (
          <div className="flex justify-center">
            <Button variant="outline" disabled={query.isFetching} onClick={() => void query.fetchNextPage()}>
              {query.isFetchingNextPage ? <Loader2 className="animate-spin" /> : null}
              Load more files
            </Button>
          </div>
        ) : null}
      </div>
      {opened ? <TeamFileViewer key={opened.n} team={team} file={opened.file} viewerId={viewerId} /> : null}
    </TeamPageFrame>
  );
}

/** One file: what it is, whose and from where, its size and when; Copy link, and Stop sharing for a file shared on its own. */
function TeamFileRow({ file, viewerId, busy, stopping, onOpen, onStop }: {
  file: TeamFileResponse;
  viewerId: string | null;
  busy: boolean;
  stopping: boolean;
  onOpen: () => void;
  onStop: () => void;
}) {
  const [copied, setCopied] = useState(false);
  const Icon = savedFileIcon(file.name);
  const KindIcon = CONVERSATION_FILE_KIND_ICONS[file.kind];
  const mine = viewerId !== null && file.owner.id === viewerId;
  const copy = async () => {
    const link = `${window.location.origin}${file.href}`;
    try {
      await navigator.clipboard.writeText(link);
    } catch {
      toast.error("Couldn't copy the link", `The browser refused clipboard access. The link is ${link}`);
      return;
    }
    toast("Link copied", { description: "Members of the team open the file from it." });
    setCopied(true);
    window.setTimeout(() => setCopied(false), 2000);
  };
  return (
    <li className="bg-background px-3 py-2">
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5 sm:flex-nowrap">
        <div className="flex min-w-0 flex-1 items-start gap-3">
          <span className="mt-0.5 flex size-8 shrink-0 items-center justify-center rounded-md border bg-muted/40 text-muted-foreground" aria-hidden="true">
            <Icon className="size-4" />
          </span>
          <span className="min-w-0 flex-1">
            <a
              href={file.href}
              onClick={(event) => {
                if (event.defaultPrevented || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
                event.preventDefault();
                onOpen();
              }}
              className="block truncate rounded-sm font-mono text-[12.5px] leading-5 text-foreground hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              title={file.path}
            >
              {file.name}
            </a>
            <span className="flex min-w-0 flex-wrap items-center gap-x-1.5 text-[11px] leading-4 text-muted-foreground">
              <span className="inline-flex min-w-0 items-center gap-1">
                <PersonAvatar person={file.owner} className="size-3.5 text-[8px]" />
                <span className="truncate">{mine ? "You" : file.owner.name}</span>
              </span>
              <span aria-hidden="true">·</span>
              {file.via === "share" ? (
                <span className="inline-flex items-center gap-1"><Share2 className="size-3 shrink-0" aria-hidden="true" />Shared on its own</span>
              ) : file.session ? (
                <span className="inline-flex min-w-0 items-center gap-1">
                  <KindIcon className="size-3 shrink-0" aria-hidden="true" />
                  {CONVERSATION_FILE_KIND_LABELS[file.kind]} in
                  <AppLink href={file.session.path} className="truncate underline-offset-2 hover:underline">{file.session.name ?? "Untitled session"}</AppLink>
                </span>
              ) : (
                <span>{CONVERSATION_FILE_KIND_LABELS[file.kind]}</span>
              )}
              <span aria-hidden="true">·</span>
              <span className="tabular-nums">{formatTransferBytes(file.size)}</span>
              <span aria-hidden="true">·</span>
              <time dateTime={file.at} title={new Date(file.at).toLocaleString()}>{relativeTime(file.at)}</time>
            </span>
          </span>
        </div>
        <div className="flex shrink-0 items-center gap-1 max-sm:w-full max-sm:justify-end max-sm:pl-11">
          <Button type="button" variant="ghost" size="xs" className="text-muted-foreground hover:text-foreground" onClick={() => void copy()} aria-label={`Copy the link of ${file.name}`}>
            {copied ? <Check className="text-emerald-600 dark:text-emerald-400" /> : <Copy />}
            {copied ? "Copied" : "Copy link"}
          </Button>
          {file.share?.canRemove ? (
            <Button
              type="button"
              variant="ghost"
              size="xs"
              className={cn("text-muted-foreground hover:text-foreground")}
              disabled={busy}
              onClick={onStop}
              aria-label={`Stop sharing ${file.name} on its own`}
              title={file.via === "share" && !file.session ? "Stop sharing it with the team" : "Stop sharing it on its own: the team still opens it through its conversation"}
            >
              {stopping ? <Loader2 className="animate-spin" /> : <X />}
              {mine ? "Stop sharing" : "Remove"}
            </Button>
          ) : null}
        </div>
      </div>
    </li>
  );
}

/** A file of the list in the file viewer, over the page, read through the team: Expand opens its page. */
function TeamFileViewer({ team, file, viewerId }: { team: string; file: TeamFileResponse; viewerId: string | null }) {
  const ownerName = viewerId !== null && file.owner.id === viewerId ? null : file.owner.name;
  const source = useMemo<ChatFileSource>(() => ({ kind: "team", team, ownerName }), [team, ownerName]);
  return (
    <WorkerFileViewer sessionId={file.sessionId} chatHref={file.session?.path ?? teamFilesPath(team)} source={source}>
      <OpenOnMount file={file} />
    </WorkerFileViewer>
  );
}

function OpenOnMount({ file }: { file: TeamFileResponse }) {
  const open = useRecordedFilePreview();
  useEffect(() => {
    // Its path alone: the newest version shared with the team, as its page reads it. After the viewer's own effects,
    // which close whatever is open as it mounts for a session (a child's effects run before its parent's).
    const timer = window.setTimeout(() => open?.({ path: file.path }, file.path, RECORDED_AS_OF_KIND[file.kind]), 0);
    return () => window.clearTimeout(timer);
    // Once, as the viewer mounts for this file.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  return null;
}
