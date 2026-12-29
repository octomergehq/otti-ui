/**
 * Sharing a file from the file viewer: the owner's Share and a teammate's
 * Copy link, in the viewer's title bar wherever it shows a file (the chat's
 * side panel, a dialog, the file's own page), and the owner's Share in the
 * Code panel's head beside a chat, for the checkout's file it shows.
 *
 * - **The owner** (`FileShareButton`): how each of their teams opens the file:
 *   through the conversation the team reads (the newest version a message
 *   recorded), or the file shared with it on its own (the version they
 *   shared). Each team that opens it has the file's page to copy and open;
 *   Share shares the file as it is now with a team that doesn't, and moves a
 *   team to it when the team opens an earlier version; Stop sharing ends a
 *   share of the file on its own.
 * - **A teammate** (`CopyFileLinkButton`): the link of the file's page in
 *   their team, which those the file is shared with there open: the team, or
 *   the members its chat is shared with.
 */
import { useEffect, useRef, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Check, CircleAlert, Copy, ExternalLink, Info, Link2, Loader2, Share2, Users } from "lucide-react";
import { client, queryClient } from "@/api/client";
import { useAccount } from "@/app/account-scope";
import { apiErrorMessage } from "@/api/api-error";
import { Button } from "@/components/ui/button";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { toast } from "@/components/ui/toast";
import { cn } from "@/lib/utils";
import { AppLink, relativeTime } from "@/app/teams/team-ui";
import { shareLabel } from "@/app/teams/share-dialog";
import { useSidebarControls } from "@/app/sidebar/sidebar-context";
import type { SessionFileSharingResponse } from "../../../contract";
import type { SharedFileRef } from "../../../shared/conversation-files";
import { teamFilePagePath } from "../../../shared/teams";
import { formatTransferBytes } from "./transfer-display";
import type { WorkerFileSelection } from "./worker-file-view";

type TeamSharing = SessionFileSharingResponse["teams"][number];

/** What Share names of the file a selection shows: a message's link, a file of the artifacts folder, or a record of the
 * Files view. Null for what can't be shared: a file on this device, a link nothing reads. */
export function sharedFileRefOf(selection: WorkerFileSelection): SharedFileRef | null {
  if (selection.error || selection.local) return null;
  if (selection.recorded) return "id" in selection.recorded ? { kind: "recorded", fileId: selection.recorded.id } : null;
  if (selection.artifact) return { kind: "artifact", filename: selection.artifact.filename, workerId: selection.artifact.worker?.resourceId || null };
  if (selection.origin) return { kind: "link", path: selection.path, nodeId: selection.origin.nodeId };
  return null;
}

function sharingQuery(ref: SharedFileRef, measure: boolean) {
  const named = ref.kind === "link" ? { kind: "link" as const, path: ref.path, node: ref.nodeId }
    : ref.kind === "artifact" ? { kind: "artifact" as const, file: ref.filename, ...(ref.workerId ? { worker: ref.workerId } : {}) }
      : ref.kind === "checkout" ? { kind: "checkout" as const, path: ref.path }
        : { kind: "recorded" as const, id: ref.fileId };
  return { ...named, measure: measure ? ("1" as const) : ("0" as const) };
}

/** Under `getSessionFileSharing`, which the change feed refreshes when the owner's shares change. */
const sharingKey = (sessionId: string, ref: SharedFileRef, measure: boolean) => ["getSessionFileSharing", sessionId, JSON.stringify(ref), measure ? "measured" : "listed"] as const;

function useFileSharing(sessionId: string, ref: SharedFileRef, measure: boolean, enabled: boolean) {
  return useQuery({
    queryKey: sharingKey(sessionId, ref, measure),
    queryFn: async ({ signal }) => (await client.getSessionFileSharing({ params: { sessionId }, query: sharingQuery(ref, measure), abortSignal: signal })).payload as SessionFileSharingResponse,
    enabled,
    staleTime: measure ? 0 : 30_000,
    retry: false,
    refetchOnWindowFocus: false,
  });
}

/** The teams that open a file now, by name, as Share's button reads them (the same answer, read once); empty while
 * none does, or while it isn't known. Nothing for `fileRef` null. */
export function useFileSharedWith(sessionId: string, fileRef: SharedFileRef | null): string[] {
  const listed = useFileSharing(sessionId, fileRef ?? { kind: "recorded", fileId: "" }, false, fileRef !== null);
  return fileRef ? (listed.data?.teams ?? []).filter((team) => team.opens).map((team) => team.team.name) : [];
}

/** Copies a team link on this origin; a toast confirms it, or gives the link where the browser refuses the clipboard. */
async function copyTeamLink(path: string, teamName: string | null): Promise<boolean> {
  const link = `${window.location.origin}${path}`;
  try {
    await navigator.clipboard.writeText(link);
  } catch {
    toast.error("Couldn't copy the link", `The browser refused clipboard access. The link is ${link}`);
    return false;
  }
  toast("Link copied", { description: teamName ? `Members of ${teamName} open the file from it.` : "Those the file is shared with open it from the link." });
  return true;
}

function useCopied(): [boolean, () => void] {
  const [copied, setCopied] = useState(false);
  const timer = useRef<number | null>(null);
  useEffect(() => () => {
    if (timer.current !== null) window.clearTimeout(timer.current);
  }, []);
  return [copied, () => {
    setCopied(true);
    if (timer.current !== null) window.clearTimeout(timer.current);
    timer.current = window.setTimeout(() => setCopied(false), 2000);
  }];
}

/**
 * A teammate's Copy link: the file's page in their team, the newest version
 * shared there, which those it is shared with open.
 */
export function CopyFileLinkButton({ href, className }: { href: string; className?: string }) {
  const [copied, markCopied] = useCopied();
  return (
    <Button
      type="button"
      variant="ghost"
      size="icon"
      className={cn("text-muted-foreground", className)}
      aria-label="Copy link to this file"
      title="Copy link: those this file is shared with open it from the link"
      onClick={() => void copyTeamLink(href, null).then((done) => done && markCopied())}
    >
      {copied ? <Check className="text-emerald-600 dark:text-emerald-400" /> : <Link2 />}
    </Button>
  );
}

/**
 * The owner's Share in a title bar (the file viewer's, the Code panel's) or on a row of the Files list (`labelled`: a
 * text button, "Share" or "Shared"): shows whether a team opens the file (read without asking a worker as the file
 * opens), and opens what each team opens, with the links and the choices. Nothing for a file Share can't name
 * (`fileRef` null).
 */
export function FileShareButton({ sessionId, fileRef, className, labelled = false }: { sessionId: string; fileRef: SharedFileRef | null; className?: string; labelled?: boolean }) {
  // Everyone in the team opens the files of a team's own chat already.
  const { team } = useAccount();
  const ref = team ? null : fileRef;
  const [open, setOpen] = useState(false);
  const listed = useFileSharing(sessionId, ref ?? { kind: "recorded", fileId: "" }, false, ref !== null);
  if (!ref) return null;
  const teams = listed.data?.teams ?? [];
  const reading = teams.filter((team) => team.opens);
  const shared = reading.length > 0;
  const label = shared ? `Shared with ${reading.map((team) => team.team.name).join(", ")}` : "Share with your team";
  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <Button
          type="button"
          variant="ghost"
          size={labelled ? "xs" : "icon"}
          className={cn(className, shared ? "text-emerald-700 hover:text-emerald-800 dark:text-emerald-400 dark:hover:text-emerald-300" : "text-muted-foreground")}
          aria-label={label}
          title={shared ? `${label}: copy its link` : "Share"}
        >
          {shared ? <Users /> : <Share2 />}
          {labelled ? (shared ? "Shared" : "Share") : null}
        </Button>
      </PopoverTrigger>
      <PopoverContent
        align="end"
        collisionPadding={16}
        aria-label="Share this file"
        className="max-h-[var(--radix-popover-content-available-height)] w-[24rem] max-w-[calc(100vw-2rem)] overflow-y-auto p-0"
      >
        {open ? <FileSharePanel sessionId={sessionId} fileRef={ref} listed={listed.data ?? null} onClose={() => setOpen(false)} /> : null}
      </PopoverContent>
    </Popover>
  );
}

/** How a team reads the conversation, in the words of the share dialog. */
function conversationLabel(conversation: NonNullable<TeamSharing["conversation"]>): string {
  return `the chat is shared (${shareLabel({ kind: conversation.kind, depth: conversation.depth, branchName: conversation.branchName, sharedSessionName: conversation.sharedSessionName })})`;
}

/** What a team opens, as one line under its name. */
function teamStatus(team: TeamSharing, current: SessionFileSharingResponse["current"], measured: boolean): { text: string; tone: "same" | "older" | "none" | "known" } {
  const how = team.opens?.via === "share" ? "shared on its own" : team.conversation ? conversationLabel(team.conversation) : "";
  if (!team.opens)
    return { text: team.conversation ? "Can't open it yet: no message of the chat linked it." : "Can't open it.", tone: "none" };
  if (measured && current && current.sha256 === team.opens.sha256) return { text: `Opens this version · ${how}`, tone: "same" };
  if (measured && current) return { text: `Opens an earlier version, from ${relativeTime(team.opens.at)} · ${how}`, tone: "older" };
  return { text: `Opens the version from ${relativeTime(team.opens.at)} · ${how}`, tone: "known" };
}

function FileSharePanel({ sessionId, fileRef, listed, onClose }: { sessionId: string; fileRef: SharedFileRef; listed: SessionFileSharingResponse | null; onClose: () => void }) {
  // The file as it is now: Share's look, which the listed answer stands in for while it reads.
  const measuredQuery = useFileSharing(sessionId, fileRef, true, true);
  const sharing = measuredQuery.data ?? listed;
  const sidebar = useSidebarControls();
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  // An earlier look (the popover opened before, or the code editor saved the file since) says nothing while Share looks
  // again: until then each team's line reads the version it opens, without comparing it with the file.
  const measuring = measuredQuery.isFetching;
  const measured = measuring ? null : (measuredQuery.data ?? null);

  const refresh = (next?: SessionFileSharingResponse) => {
    if (next) queryClient.setQueryData(sharingKey(sessionId, fileRef, true), next);
    void queryClient.invalidateQueries({ queryKey: ["getSessionFileSharing", sessionId, JSON.stringify(fileRef), "listed"] });
    void queryClient.invalidateQueries({ queryKey: ["getTeamWork"] });
  };
  const share = async (team: string) => {
    setBusy(`share:${team}`);
    setError(null);
    try {
      const next = (await client.shareSessionFile({ params: { sessionId }, body: { team, file: fileRef } })).payload as SessionFileSharingResponse;
      refresh(next);
    } catch (cause) {
      setError(apiErrorMessage(cause, "The file could not be shared."));
    } finally {
      setBusy(null);
    }
  };
  const stop = async (shareId: string) => {
    setBusy(`stop:${shareId}`);
    setError(null);
    try {
      await client.removeFileShare({ params: { shareId } });
      await measuredQuery.refetch();
      refresh();
    } catch (cause) {
      setError(apiErrorMessage(cause, "Sharing could not be stopped."));
    } finally {
      setBusy(null);
    }
  };

  if (!sharing)
    return measuredQuery.isError ? (
      <p role="alert" className="p-4 text-sm text-destructive">{apiErrorMessage(measuredQuery.error, "Sharing can't be shown now. Try again.")}</p>
    ) : (
      <p role="status" className="flex items-center gap-2 p-4 text-sm text-muted-foreground"><Loader2 className="size-4 animate-spin" />Loading…</p>
    );
  const name = sharing.name;
  return (
    <div className="text-sm">
      <div className="space-y-1 border-b px-4 py-3">
        <p className="flex min-w-0 items-center gap-2 font-medium">
          <Share2 className="size-4 shrink-0 text-muted-foreground" aria-hidden="true" />
          <span className="truncate" title={sharing.path}>Share {name}</span>
        </p>
        <p className="text-xs text-muted-foreground">
          Your team's members open the file from its link, read-only, as it was when you shared it: later changes show once you share it again.
        </p>
      </div>
      {sharing.refusal ? (
        <p className="flex items-start gap-2 px-4 py-3 text-xs text-muted-foreground"><CircleAlert className="mt-0.5 size-3.5 shrink-0" aria-hidden="true" />{sharing.refusal}</p>
      ) : sharing.teams.length === 0 ? (
        <p className="flex items-start gap-2 px-4 py-3 text-xs text-muted-foreground">
          <Users className="mt-0.5 size-3.5 shrink-0" aria-hidden="true" />
          <span>
            You aren't in a team yet.{" "}
            {/* Teams is a tab of the sidebar: it opens beside the file; a page without the sidebar goes to it (`/teams`). */}
            {sidebar ? (
              <button
                type="button"
                className="cursor-pointer font-medium text-foreground underline"
                onClick={() => {
                  onClose();
                  sidebar.openTeams();
                }}
              >
                Create a team
              </button>
            ) : (
              <AppLink href="/teams" className="font-medium text-foreground underline" onClick={onClose}>Create a team</AppLink>
            )}{" "}
            or accept an invitation first.
          </span>
        </p>
      ) : (
        <ul className="divide-y" aria-label="Your teams">
          {sharing.teams.map((team) => (
            <TeamRow
              key={team.team.slug}
              team={team}
              current={measured?.current ?? null}
              measured={!!measured?.measured}
              copies={!!measured?.copies}
              blocked={!!measured?.currentError}
              busy={busy}
              onShare={() => void share(team.team.slug)}
              onStop={(shareId) => void stop(shareId)}
            />
          ))}
        </ul>
      )}
      <div className="space-y-1 border-t px-4 py-2.5 text-xs text-muted-foreground" aria-live="polite">
        {error ? <p role="alert" className="text-destructive [overflow-wrap:anywhere]">{error}</p> : null}
        {measuring ? (
          <p className="flex items-center gap-1.5"><Loader2 className="size-3 animate-spin" aria-hidden="true" />Checking the file as it is now…</p>
        ) : measured?.currentError ? (
          <p className="flex items-start gap-1.5 text-amber-700 dark:text-amber-400"><CircleAlert className="mt-px size-3.5 shrink-0" aria-hidden="true" />{measured.currentError}</p>
        ) : measured?.copies ? (
          <p className="flex items-start gap-1.5"><Info className="mt-px size-3.5 shrink-0" aria-hidden="true" />It's outside this chat's own files: sharing copies it, as it is now, into the chat's artifacts.</p>
        ) : measured?.current ? (
          <p>This version: {formatTransferBytes(measured.current.size)}.</p>
        ) : null}
      </div>
    </div>
  );
}

function TeamRow({ team, current, measured, copies, blocked, busy, onShare, onStop }: {
  team: TeamSharing;
  current: SessionFileSharingResponse["current"];
  measured: boolean;
  copies: boolean;
  /** The file can't be read now: nothing can be shared until it can. */
  blocked: boolean;
  busy: string | null;
  onShare: () => void;
  onStop: (shareId: string) => void;
}) {
  const [copied, markCopied] = useCopied();
  const status = teamStatus(team, current, measured);
  const sharing = busy === `share:${team.team.slug}`;
  const stopping = team.share ? busy === `stop:${team.share.id}` : false;
  // Share this version: where the team opens an earlier one, or where the copy Share makes can't be compared.
  const update = team.opens && (status.tone === "older" || (copies && measured));
  return (
    <li className="space-y-1.5 px-4 py-3">
      <div className="flex min-w-0 items-center gap-2">
        <span className="min-w-0 flex-1 truncate font-medium">{team.team.name}</span>
        {team.opens ? (
          <>
            <Button
              type="button"
              variant="outline"
              size="xs"
              aria-label={`Copy the link for ${team.team.name}`}
              onClick={() => void copyTeamLink(team.href, team.team.name).then((done) => done && markCopied())}
            >
              {copied ? <Check className="text-emerald-600 dark:text-emerald-400" /> : <Copy />}
              {copied ? "Copied" : "Copy link"}
            </Button>
            <Button asChild variant="ghost" size="icon-xs" className="text-muted-foreground">
              <a href={team.href} target="_blank" rel="noopener noreferrer" aria-label={`Open the file as ${team.team.name} sees it`} title="Open as your team sees it">
                <ExternalLink />
              </a>
            </Button>
          </>
        ) : (
          <Button type="button" size="xs" disabled={busy !== null || blocked} onClick={onShare} aria-label={`Share with ${team.team.name}`}>
            {sharing ? <Loader2 className="animate-spin" /> : <Share2 />}
            Share
          </Button>
        )}
      </div>
      <p className={cn("flex items-start gap-1.5 text-xs [overflow-wrap:anywhere]", status.tone === "same" ? "text-emerald-700 dark:text-emerald-400" : status.tone === "older" ? "text-amber-700 dark:text-amber-400" : "text-muted-foreground")}>
        {status.tone === "same" ? <Check className="mt-px size-3.5 shrink-0" aria-hidden="true" /> : null}
        <span>{status.text}</span>
      </p>
      {update || team.share ? (
        <div className="flex flex-wrap items-center gap-2">
          {update ? (
            <Button type="button" variant="outline" size="xs" disabled={busy !== null || blocked} onClick={onShare}>
              {sharing ? <Loader2 className="animate-spin" /> : <Share2 />}
              Share this version
            </Button>
          ) : null}
          {team.share ? (
            <Button type="button" variant="ghost" size="xs" className="text-muted-foreground hover:text-foreground" disabled={busy !== null} onClick={() => onStop(team.share!.id)}>
              {stopping ? <Loader2 className="animate-spin" /> : null}
              {team.conversation ? "Stop sharing on its own" : "Stop sharing"}
            </Button>
          ) : null}
        </div>
      ) : null}
    </li>
  );
}
