/**
 * A conversation's actions for a whole team, as team-branch-actions.tsx is for branches: Archive for <team>… (a
 * confirmation that says what doesn't change), Unarchive for <team> (at once, with a toast) and Remove from <team>…
 * (what it would revoke, from the server's preview, then the removal). The team's admins and the conversation's owner
 * do them, from the team page (Active and Archive) and from a teammate's session's menu in the sidebar. None of them
 * freezes, stops or notifies anything, or touches the owner's own lists, and members keep the last word over theirs
 * (Unarchive for me, reader-choices.ts). A session stands for its conversation: the team reads it by its main session.
 *
 * Also here, for the menus that offer them: "For everyone in <team>" (`TeamSessionMenuGroup`), the dialogs it opens
 * (`TeamMenuDialogs`, outside the menu), Copy link (the session's team link, the shared session page's address) and
 * who archived a conversation for the team, in words (`teamArchivedByWords`).
 */
import { useState, type ComponentType, type ReactNode } from "react";
import { useQuery } from "@tanstack/react-query";
import { Archive, ArchiveRestore, Loader2, Shield, UserMinus, Users } from "lucide-react";
import { client, queryClient } from "@/api/client";
import { apiErrorMessage } from "@/api/api-error";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { toast } from "@/components/ui/toast";
import { MenuCaption, MenuItem } from "@/app/sidebar/menu";
import type { TeamSessionRemoval } from "../../../contract";
import { personFirstName } from "../../../shared/session-execution";
import { teamMembersPath, teamSessionPath } from "../../../shared/teams";
import { invalidateShares } from "./share-dialog";
import { TeamBranchDialogs, type TeamBranchDialog, type TeamBranchTarget } from "./team-branch-actions";
import { AppLink } from "./team-ui";

/** A conversation a team reads, as its actions name it: by one of its sessions (the team reads it by its main
 * session), with the name its rows show, its owner, whether it is the reader's own (the confirmation then says "Your
 * session") and whether it is frozen (its owner archived it, or its branch: it stays archived and read-only for them). */
export type TeamSessionTarget = {
  team: { slug: string; name: string };
  sessionId: string;
  name: string;
  owner: { id: string; name: string };
  own: boolean;
  frozen: boolean;
};

const quoted = (name: string) => `“${name.trim() || "New Chat"}”`;
const plural = (count: number, one: string, many = `${one}s`) => `${count.toLocaleString()} ${count === 1 ? one : many}`;
const ref = (target: TeamSessionTarget) => ({ params: { team: target.team.slug }, body: { sessionId: target.sessionId } });

/**
 * Everything a team's archive or removal of a conversation changes: the team's pages and the shares they read (its
 * sharing popover says the team archives), the reader's lists and session table (`getRecentChats`), a project's
 * teammates' sessions (the Branches page, a branch's page) and the Archived page. The change feed refreshes them as
 * well, on every member's devices.
 */
export async function refreshTeamSessions(teamSlug: string) {
  await Promise.all([
    invalidateShares(),
    queryClient.invalidateQueries({ queryKey: ["getTeamWork", teamSlug] }),
    queryClient.invalidateQueries({ queryKey: ["getTeamBranch", teamSlug] }),
    queryClient.invalidateQueries({ queryKey: ["getRecentChats"] }),
    queryClient.invalidateQueries({ queryKey: ["getProjectTeamSessions"] }),
    queryClient.invalidateQueries({ queryKey: ["getArchivedSessions"] }),
  ]);
}

export async function archiveTeamSession(target: TeamSessionTarget) {
  const { payload } = await client.archiveTeamSession(ref(target));
  await refreshTeamSessions(target.team.slug);
  if (!payload.created) toast.info(`${quoted(target.name)} was already archived for ${target.team.name}`);
  else toast(`Archived ${quoted(target.name)} for ${target.team.name}`, { description: `It moved to ${target.team.name}'s Archive tab and, by default, out of members' sidebars.` });
}

export async function unarchiveTeamSession(target: TeamSessionTarget) {
  const { payload } = await client.unarchiveTeamSession(ref(target));
  await refreshTeamSessions(target.team.slug);
  if (!payload.unarchived) toast.info(`${quoted(target.name)} isn't archived for ${target.team.name}`);
  else
    toast(`Unarchived ${quoted(target.name)} for ${target.team.name}`, {
      description: `It's back on ${target.team.name}'s Active tab and in members' lists, except for those who archived it for themselves.`,
    });
}

/** Unarchive for <team>, at once (nothing to confirm: it only brings the conversation back); a failure says why. */
export async function unarchiveTeamSessionNow(target: TeamSessionTarget) {
  try {
    await unarchiveTeamSession(target);
  } catch (cause) {
    toast.error(`Could not unarchive ${quoted(target.name)} for ${target.team.name}`, apiErrorMessage(cause, "Try again."));
  }
}

/** Copy link on a teammate's session: its team link (`/t/<team>/s/<session>`), the shared session page's address. */
export const copyTeamSessionLink = (teamSlug: string, sessionId: string) => copySessionLink(teamSessionPath(teamSlug, sessionId));

/**
 * Copy link: a session's address (`path`) on this origin, with its words: pasted in a chat, the link points the
 * reader's agent at the session. Where the browser refuses the clipboard, the toast gives the link to copy by hand.
 */
export async function copySessionLink(path: string) {
  const link = `${window.location.origin}${path}`;
  try {
    await navigator.clipboard.writeText(link);
  } catch {
    toast.error("Couldn't copy the link", `The browser refused clipboard access. The link is ${link}`);
    return;
  }
  toast("Link copied", { description: "Paste it in a chat to point your agent at this session." });
}

/** When a conversation was archived, as the Archive tab says it: "just now", "5 min ago", "3 h ago", then the day
 * ("Nov 18"), with its year when it isn't this year's. */
function archivedWhen(value: string, now: number): string {
  const date = new Date(value);
  const seconds = Math.round((now - date.getTime()) / 1000);
  if (!Number.isFinite(seconds)) return "";
  if (seconds < 60) return "just now";
  const minutes = Math.round(seconds / 60);
  if (minutes < 60) return `${minutes} min ago`;
  const hours = Math.round(minutes / 60);
  if (hours < 24) return `${hours} h ago`;
  const thisYear = date.getFullYear() === new Date(now).getFullYear();
  return date.toLocaleDateString(undefined, thisYear ? { month: "short", day: "numeric" } : { month: "short", day: "numeric", year: "numeric" });
}

/** Who archived a conversation for the team, by first name, and when: "Archived by you · just now",
 * "Archived by Alex · Nov 18"; "Archived · Nov 18" once their account is gone. */
export function teamArchivedByWords(archive: { archivedAt: string; archivedBy: { id: string; name: string } | null }, viewerId: string | null, now = Date.now()): string {
  const who = archive.archivedBy ? (archive.archivedBy.id === viewerId ? "you" : personFirstName(archive.archivedBy.name)) : null;
  return `${who ? `Archived by ${who}` : "Archived"} · ${archivedWhen(archive.archivedAt, now)}`;
}

/** One of the confirmation's lines: its icon, then what it says, its lead-in darker. */
function Line({ icon: Icon, lead, children }: { icon: ComponentType<{ className?: string; "aria-hidden"?: boolean }>; lead?: string; children: ReactNode }) {
  return (
    <li className="flex min-w-0 gap-2.5">
      <Icon aria-hidden className="mt-0.5 size-4 shrink-0 text-slate-500 dark:text-slate-400" />
      <p className="min-w-0 text-muted-foreground [overflow-wrap:anywhere]">
        {lead ? <span className="font-medium text-foreground">{lead}</span> : null}
        {lead ? " " : null}
        {children}
      </p>
    </li>
  );
}

/**
 * Archive for <team>…: what it does (the conversation moves to the team's Archive tab and, by default, out of members'
 * sidebars, with its sub-agents) and what it never changes, whatever the conversation's state: its owner's session and
 * list (they keep working in it, or, frozen, it stays archived and read-only for them), members' last word, and who can
 * bring it back. New work stays in the archive only where there can be any: not in a frozen conversation.
 */
export function ArchiveTeamSessionDialog({ target, open, onOpenChange }: { target: TeamSessionTarget; open: boolean; onOpenChange: (open: boolean) => void }) {
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const team = target.team.name;
  const owner = personFirstName(target.owner.name);
  const archive = async () => {
    setPending(true);
    setError(null);
    try {
      await archiveTeamSession(target);
      onOpenChange(false);
    } catch (cause) {
      setError(apiErrorMessage(cause, `It could not be archived for ${team}. Try again.`));
    } finally {
      setPending(false);
    }
  };
  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        if (pending) return;
        if (!next) setError(null);
        onOpenChange(next);
      }}
    >
      <DialogContent className="max-h-[90dvh] overflow-y-auto sm:max-w-[480px]">
        <DialogHeader>
          <DialogTitle className="break-words pr-6 leading-snug">
            Archive {quoted(target.name)} for {team}?
          </DialogTitle>
          <DialogDescription>
            It moves to {team}'s <span className="font-medium text-foreground">Archive</span> tab and, by default, out of members' sidebars, with its
            sub-agents.
          </DialogDescription>
        </DialogHeader>
        <ul className="grid min-w-0 gap-3 text-sm">
          {target.own ? (
            <Line icon={Shield} lead="Your session and your list don't change.">
              {target.frozen ? "It stays archived and read-only for you." : "You can keep working in it."}
            </Line>
          ) : (
            // The owner's pronoun isn't known: their name, then "they".
            <Line icon={Shield}>
              <span className="font-medium text-foreground">{owner}'s session and their list don't change</span>, and they aren't notified.{" "}
              {target.frozen ? "It stays archived and read-only for them." : "They can keep working in it."}
            </Line>
          )}
          <Line icon={ArchiveRestore} lead="Members keep the last word.">
            Anyone can still open it and keep it in their own list with Unarchive for me; members who read it through another team that still lists it
            keep seeing it.
          </Line>
          <Line icon={Users}>
            {team}'s admins and {target.own ? "you" : owner} can unarchive it for {team}.{target.frozen ? null : " New work in it stays in the archive."}
          </Line>
        </ul>
        {error ? (
          <p role="alert" className="text-sm text-destructive">
            {error}
          </p>
        ) : null}
        <div className="flex flex-wrap justify-end gap-2">
          <Button variant="outline" onClick={() => onOpenChange(false)} disabled={pending}>
            Cancel
          </Button>
          <Button onClick={() => void archive()} disabled={pending} className="max-w-full">
            {pending ? <Loader2 className="animate-spin" /> : <Archive />}
            <span className="truncate">Archive for {team}</span>
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}

/** What keeps a conversation readable by the team after its own shares are gone: a share of its branch or of its
 * project, which shares every session there, or a share of a session above it. */
function StaysReadable({ removal, done }: { removal: TeamSessionRemoval; done: boolean }) {
  const { team, stays } = removal;
  const reasons = [
    ...stays.branchShares.map((share) => (
      <span key={share.id}>
        {share.owner.name}'s branch <span className="font-mono">{share.branchName}</span> in {share.projectSlug}
      </span>
    )),
    ...stays.projectShares.map((share) => (
      <span key={share.id}>
        {share.owner.name}'s project {share.projectSlug}
      </span>
    )),
  ];
  const several = reasons.length > 1;
  return (
    <div className="space-y-2 rounded-md bg-amber-500/10 px-3 py-2 text-amber-800 dark:text-amber-300">
      {reasons.length ? (
        <p>
          It {done ? "stays" : "will stay"} readable in {team.name} while{" "}
          {reasons.map((reason, index) => (
            <span key={index}>
              {index > 0 ? (index === reasons.length - 1 ? " and " : ", ") : null}
              {reason}
            </span>
          ))}{" "}
          {several ? "are" : "is"} shared with {team.name}: a share of a branch or a project shares every session in it. Remove {several ? "them" : "it"} on{" "}
          <AppLink href={teamMembersPath(team.slug)} className="font-medium underline">
            Members and shares
          </AppLink>
          .
        </p>
      ) : null}
      {stays.throughParents ? <p>It {done ? "stays" : "will stay"} readable in {team.name} as part of a session above it that is shared with {team.name}.</p> : null}
    </div>
  );
}

/** What a removal stops sharing, or stopped, and what it leaves, as the dialog says it. */
function RemovalFacts({ target, removal, done }: { target: TeamSessionTarget; removal: TeamSessionRemoval; done: boolean }) {
  const { team, shares, stops, stays } = removal;
  const owner = target.own ? "Your" : `${personFirstName(target.owner.name)}'s`;
  return (
    <div className="space-y-3 text-sm">
      {shares.length ? (
        <>
          <p>{done ? "Stopped sharing it" : "This stops sharing it"} with {team.name}:</p>
          <ul className="max-h-48 space-y-1 overflow-y-auto rounded-md border p-2 text-xs">
            {shares.map((share) => (
              <li key={share.id} className="truncate">
                {share.owner.name}'s session {quoted(share.session.name ?? "")} in {share.projectSlug}
              </li>
            ))}
          </ul>
          <p className="text-muted-foreground">
            {stops > 0 && !stays.readable ? (
              <>
                It {done ? "left" : "leaves"} {team.name}'s pages and its members' lists{stops > 1 ? `, with ${plural(stops - 1, "sub-agent")}` : ""}.{" "}
              </>
            ) : stops > 0 ? (
              // The conversation stays readable: what stops are sub-agents only those shares covered.
              <>
                {stops === 1 ? "One of its sub-agents" : `${stops.toLocaleString()} of its sub-agents`} {done ? "left" : stops === 1 ? "leaves" : "leave"} {team.name}'s pages.{" "}
              </>
            ) : null}
            {owner} session stays as it is{stays.readable ? "" : ", and can be shared again"}.
          </p>
        </>
      ) : null}
      {stays.readable ? <StaysReadable removal={removal} done={done} /> : null}
    </div>
  );
}

/** What the removal dialog says under its title, as far as its preview (or answer) is known. */
function removalDescription(team: string, removal: TeamSessionRemoval | undefined, done: boolean): string {
  if (done) return `It is still readable in ${team}, as said below.`;
  if (!removal) return `It stops sharing the session with ${team}.`;
  if (!removal.shares.length) return "Nothing that shares it can be removed here, as said below.";
  if (removal.stays.readable) return `It stops sharing it where it can; it stays readable in ${team}, as said below.`;
  return `${team} stops reading it: it leaves the team page and members' sidebars, with its sub-agents.`;
}

/** Remove from <team>…: what it would revoke, from the server's preview, then the removal. */
export function RemoveTeamSessionDialog({ target, open, onOpenChange }: { target: TeamSessionTarget; open: boolean; onOpenChange: (open: boolean) => void }) {
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // The answer of a removal that left it readable: said before the dialog closes.
  const [result, setResult] = useState<TeamSessionRemoval | null>(null);
  const team = target.team.name;
  const preview = useQuery({
    queryKey: ["previewTeamSessionRemoval", target.team.slug, target.sessionId],
    queryFn: () => client.previewTeamSessionRemoval(ref(target)),
    enabled: open && !result,
    // Asked fresh each time it opens: shares come and go.
    staleTime: 0,
    gcTime: 0,
    retry: false,
  });
  const removal = preview.data?.payload;
  const close = (next: boolean) => {
    if (pending || next) return;
    setError(null);
    setResult(null);
    onOpenChange(false);
  };
  const remove = async () => {
    setPending(true);
    setError(null);
    try {
      const { payload } = await client.removeTeamSession(ref(target));
      await refreshTeamSessions(target.team.slug);
      if (payload.stays.readable) setResult(payload);
      else {
        toast(`Removed ${quoted(target.name)} from ${team}`, { description: `It is no longer shared with ${team}.` });
        onOpenChange(false);
      }
    } catch (cause) {
      // A branch or project share isn't split (409 `team_session_not_removable`): the server says what keeps it.
      setError(apiErrorMessage(cause, `It could not be removed from ${team}. Try again.`));
    } finally {
      setPending(false);
    }
  };
  return (
    <Dialog open={open} onOpenChange={close}>
      <DialogContent className="max-h-[90dvh] overflow-y-auto sm:max-w-[480px]">
        <DialogHeader>
          <DialogTitle className="break-words pr-6 leading-snug">{result ? <>Removed from {team}</> : <>Remove {quoted(target.name)} from {team}?</>}</DialogTitle>
          <DialogDescription>{removalDescription(team, result ?? removal, !!result)}</DialogDescription>
        </DialogHeader>
        {result ? (
          <RemovalFacts target={target} removal={result} done />
        ) : preview.isPending ? (
          <p role="status" className="flex items-center gap-2 text-sm text-muted-foreground">
            <Loader2 className="h-4 w-4 animate-spin" />
            Checking what it would stop sharing…
          </p>
        ) : preview.isError || !removal ? (
          <div className="space-y-2">
            <p role="alert" className="text-sm text-destructive">
              {apiErrorMessage(preview.error, "Could not check what removing it would do.")}
            </p>
            <Button variant="outline" size="sm" onClick={() => void preview.refetch()}>
              Try again
            </Button>
          </div>
        ) : (
          <RemovalFacts target={target} removal={removal} done={false} />
        )}
        {error ? (
          <p role="alert" className="text-sm text-destructive">
            {error}
          </p>
        ) : null}
        <div className="flex flex-wrap justify-end gap-2">
          {result ? (
            <Button onClick={() => close(false)}>Close</Button>
          ) : (
            <>
              <Button variant="outline" onClick={() => close(false)} disabled={pending}>
                Cancel
              </Button>
              <Button variant="destructive" onClick={() => void remove()} disabled={pending || !removal || removal.shares.length === 0} className="max-w-full">
                {pending ? <Loader2 className="animate-spin" /> : <UserMinus />}
                <span className="truncate">Remove from {team}</span>
              </Button>
            </>
          )}
        </div>
      </DialogContent>
    </Dialog>
  );
}

export type TeamSessionDialog = { kind: "archive" | "remove"; target: TeamSessionTarget };

/** The dialog an action opened, kept outside the menu that opened it (a menu's content leaves when it closes). */
export function TeamSessionDialogs({ dialog, onClose }: { dialog: TeamSessionDialog | null; onClose: () => void }) {
  if (dialog?.kind === "archive") return <ArchiveTeamSessionDialog target={dialog.target} open onOpenChange={(open) => !open && onClose()} />;
  if (dialog?.kind === "remove") return <RemoveTeamSessionDialog target={dialog.target} open onOpenChange={(open) => !open && onClose()} />;
  return null;
}

/** What a session's menu opens for a team: a dialog of its conversation's, or of its branch's. */
export type TeamMenuDialog = { of: "session"; dialog: TeamSessionDialog } | { of: "branch"; dialog: TeamBranchDialog };

export function TeamMenuDialogs({ dialog, onClose }: { dialog: TeamMenuDialog | null; onClose: () => void }) {
  if (dialog?.of === "session") return <TeamSessionDialogs dialog={dialog.dialog} onClose={onClose} />;
  if (dialog?.of === "branch") return <TeamBranchDialogs dialog={dialog.dialog} onClose={onClose} />;
  return null;
}

/**
 * "For everyone in <team>" in a session's menu: the team's actions on the conversation
 * (`session`, for its admins and the conversation's owner): Archive for <team>…, or Unarchive for <team> where the team
 * archived it (`sessionArchived`: the Archive tab, a kept row), and Remove from <team>…; and on its branch (`branch`,
 * for its admins and the branch's contributors, while the team hasn't archived it: unarchiving or removing a branch
 * for the team stays on the branch's places), Archive branch for <team>…. Nothing where the reader may do neither.
 */
export function TeamSessionMenuGroup({
  team,
  session,
  sessionArchived = false,
  branch,
  onDialog,
}: {
  team: { slug: string; name: string };
  session: TeamSessionTarget | null;
  sessionArchived?: boolean;
  branch: TeamBranchTarget | null;
  onDialog: (dialog: TeamMenuDialog) => void;
}) {
  if (!session && !branch) return null;
  return (
    <div role="group" aria-label={`For everyone in ${team.name}`}>
      <MenuCaption>For everyone in {team.name}</MenuCaption>
      {session ? (
        sessionArchived ? (
          <MenuItem icon={<ArchiveRestore />} onSelect={() => void unarchiveTeamSessionNow(session)}>
            Unarchive for {team.name}
          </MenuItem>
        ) : (
          <MenuItem icon={<Archive />} onSelect={() => onDialog({ of: "session", dialog: { kind: "archive", target: session } })}>
            Archive for {team.name}…
          </MenuItem>
        )
      ) : null}
      {branch ? (
        <MenuItem
          icon={<Archive />}
          hint={
            <>
              Every member's sessions on <span className="font-mono">{branch.branchName}</span>.
            </>
          }
          onSelect={() => onDialog({ of: "branch", dialog: { kind: "archive", target: branch } })}
        >
          Archive branch for {team.name}…
        </MenuItem>
      ) : null}
      {session ? (
        <MenuItem icon={<UserMinus />} destructive onSelect={() => onDialog({ of: "session", dialog: { kind: "remove", target: session } })}>
          Remove from {team.name}…
        </MenuItem>
      ) : null}
    </div>
  );
}
