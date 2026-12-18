import { useRef, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Archive, ArchiveRestore, Loader2, MoreHorizontal, UserMinus } from "lucide-react";
import { client, queryClient } from "@/api/client";
import { apiErrorMessage } from "@/api/api-error";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { toast } from "@/components/ui/toast";
import { cn } from "@/lib/utils";
import { teamMembersPath } from "../../../shared/teams";
import { invalidateShares } from "./share-dialog";
import { AppLink, relativeTime, type TeamPerson } from "./team-ui";

/**
 * Archiving a branch for the whole team and removing it from the team: the
 * team's admins and the members whose work on the branch the team reads do
 * both, from the team page, the branch's page and the sidebar. Archiving moves
 * it to the team's Archive tab and, by default, its sessions out of members'
 * lists (each member keeps the last word over their own, Unarchive for me); it
 * changes nobody's branch. Removing stops sharing it with the team. An owner's
 * own branch archive is theirs alone, never the team's: only these actions
 * file a branch in the team's archive. A conversation's team actions are
 * team-session-actions.tsx's.
 */

/** A branch archived for the team: when, and who archived it. */
export type TeamBranchArchive = { archivedAt: string; archivedBy: TeamPerson | null };
/** A team's branch: every member's sessions on the branch of that name in their projects for the repository. */
export type TeamBranchTarget = { team: { slug: string; name: string }; repositoryKey: string; branchName: string };

const branchBody = (target: TeamBranchTarget) => ({ repositoryKey: target.repositoryKey, branchName: target.branchName });

/** Everything that shows a team's branches, after one was archived, unarchived or removed: the team's pages, the
 * members' lists and session table (a team archive takes its sessions out of them), a project's teammates' sessions
 * and the Archived page (its "Archived for <team>"). */
async function refreshTeamBranches(teamSlug: string) {
  await Promise.all([
    invalidateShares(),
    queryClient.invalidateQueries({ queryKey: ["getTeamWork", teamSlug] }),
    queryClient.invalidateQueries({ queryKey: ["getTeamBranch", teamSlug] }),
    queryClient.invalidateQueries({ queryKey: ["getProjectTeamSessions"] }),
    queryClient.invalidateQueries({ queryKey: ["getRecentChats"] }),
    queryClient.invalidateQueries({ queryKey: ["getArchivedSessions"] }),
  ]);
}

export async function archiveTeamBranch(target: TeamBranchTarget) {
  await client.archiveTeamBranch({ params: { team: target.team.slug }, body: branchBody(target) });
  await refreshTeamBranches(target.team.slug);
  toast(`Archived ${target.branchName} for ${target.team.name}`, { description: `It moved to ${target.team.name}'s Archive tab, and its sessions, by default, out of members' sidebars.` });
}

export async function unarchiveTeamBranch(target: TeamBranchTarget) {
  await client.unarchiveTeamBranch({ params: { team: target.team.slug }, body: branchBody(target) });
  await refreshTeamBranches(target.team.slug);
  toast(`Unarchived ${target.branchName} for ${target.team.name}`, {
    description: `Its sessions are back on ${target.team.name}'s Active tab and in members' lists, except for those who archived them for themselves.`,
  });
}

/** Unarchive for <team>, at once (nothing to confirm: it only brings the branch back); says how it went. */
export function useTeamBranchUnarchive() {
  const [pending, setPending] = useState(false);
  const unarchive = async (target: TeamBranchTarget) => {
    setPending(true);
    try {
      await unarchiveTeamBranch(target);
    } catch (cause) {
      toast.error(`Could not unarchive ${target.branchName} for ${target.team.name}`, apiErrorMessage(cause, "Try again."));
    } finally {
      setPending(false);
    }
  };
  return { pending, unarchive };
}

/** "Archived for Acme by Alice Ng · 2 h ago". */
export function teamArchiveLabel(teamName: string, archive: TeamBranchArchive): string {
  return `Archived for ${teamName}${archive.archivedBy ? ` by ${archive.archivedBy.name}` : ""} · ${relativeTime(archive.archivedAt)}`;
}

const ARCHIVE_EXPLANATION = (teamName: string) =>
  `It moves to ${teamName}'s Archive tab, and its sessions, by default, out of members' sidebars. Members' own branches and sessions keep working, anyone can bring them back to their own list with Unarchive for me, and new work on it stays in the archive until it is unarchived for ${teamName}.`;

/** Archive for <team>…: says what it does, then archives. */
export function ArchiveTeamBranchDialog({ target, open, onOpenChange }: { target: TeamBranchTarget; open: boolean; onOpenChange: (open: boolean) => void }) {
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const archive = async () => {
    setPending(true);
    setError(null);
    try {
      await archiveTeamBranch(target);
      onOpenChange(false);
    } catch (cause) {
      setError(apiErrorMessage(cause, `The branch could not be archived for ${target.team.name}.`));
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
      <DialogContent className="max-h-[90dvh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle className="break-words pr-6">
            Archive <span className="font-mono">{target.branchName}</span> for {target.team.name}?
          </DialogTitle>
          <DialogDescription>
            {ARCHIVE_EXPLANATION(target.team.name)} {target.team.name}'s admins and the members whose work on it {target.team.name} reads can unarchive it.
          </DialogDescription>
        </DialogHeader>
        {error ? <p role="alert" className="text-sm text-destructive">{error}</p> : null}
        <div className="flex flex-wrap justify-end gap-2">
          <Button variant="outline" onClick={() => onOpenChange(false)} disabled={pending}>Cancel</Button>
          <Button onClick={() => void archive()} disabled={pending}>
            {pending ? <Loader2 className="h-4 w-4 animate-spin" /> : <Archive className="h-4 w-4" />}
            Archive for {target.team.name}
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}

type Removal = Awaited<ReturnType<typeof client.previewTeamBranchRemoval>>["payload"];

const plural = (count: number, one: string, many: string) => `${count} ${count === 1 ? one : many}`;

/** What a removal stops sharing and what it leaves, as the dialog says it. */
function RemovalFacts({ removal, done }: { removal: Removal; done: boolean }) {
  const { team, branchName, shares, stops, stays } = removal;
  return (
    <div className="space-y-3 text-sm">
      {shares.length ? (
        <>
          <p>{done ? "Stopped sharing" : "This stops sharing"} <span className="font-mono">{branchName}</span> with {team.name}:</p>
          <ul className="max-h-48 space-y-1 overflow-y-auto rounded-md border p-2 text-xs">
            {shares.map((share) => (
              <li key={share.id} className="truncate">
                {share.kind === "branch" ? (
                  <>{share.owner.name}'s branch <span className="font-mono">{branchName}</span> in {share.projectSlug}</>
                ) : (
                  <>{share.owner.name}'s session “{share.session?.name?.trim() || "Untitled session"}”</>
                )}
              </li>
            ))}
          </ul>
          <p className="text-muted-foreground">
            {stops.onBranch > 0 ? (
              <>
                {plural(stops.onBranch, "session", "sessions")} on it {done ? "left" : stops.onBranch === 1 ? "leaves" : "leave"} {team.name}'s pages and its members' sidebars
                {stops.elsewhere ? `, with ${plural(stops.elsewhere, "subagent", "subagents")} they started on other branches` : ""}.
              </>
            ) : (
              <>No session on it {done ? "left" : "leaves"} {team.name}'s pages: they stay readable as said below.</>
            )}{" "}
            Members' branches and sessions stay as they are, and they can share them again.
          </p>
        </>
      ) : null}
      {stays.projectShares.length ? (
        <p className="rounded-md bg-amber-500/10 px-3 py-2 text-amber-800 dark:text-amber-300">
          <span className="font-mono">{branchName}</span> {done ? "stays" : "will stay"} on {team.name}'s page while{" "}
          {stays.projectShares.map((share) => `${share.owner.name}'s project ${share.projectSlug}`).join(", ")} {stays.projectShares.length === 1 ? "is" : "are"} shared
          with {team.name}: a project share shares every branch of its project. Remove it on{" "}
          <AppLink href={teamMembersPath(team.slug)} className="font-medium underline">Members and shares</AppLink>.
        </p>
      ) : null}
      {stays.throughParents ? (
        <p className="text-muted-foreground">
          {plural(stays.throughParents, "session", "sessions")} on it {stays.throughParents === 1 ? "stays" : "stay"} readable: subagents of sessions shared on other branches.
        </p>
      ) : null}
    </div>
  );
}

/** What the remove dialog says under its title: what the removal does, as far as its preview (or answer) is known. */
function removalDescription(team: string, removal: Removal | undefined, done: boolean): string {
  if (done) return `Some of its sessions are still shared with ${team}.`;
  if (!removal) return `It stops sharing the branch with ${team}.`;
  if (!removal.shares.length) return "Nothing that shares it can be removed here, as said below.";
  if (removal.stays.sessions > 0) return `It stops sharing the branch where it can; some of its sessions stay shared with ${team}, as said below.`;
  return `${team} stops reading it: its sessions leave the team page and members' sidebars.`;
}

/** Remove from <team>…: what it would stop sharing, from the server's preview, then the removal. */
export function RemoveTeamBranchDialog({ target, open, onOpenChange }: { target: TeamBranchTarget; open: boolean; onOpenChange: (open: boolean) => void }) {
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // The answer of a removal that left something readable: said before the dialog closes.
  const [result, setResult] = useState<Removal | null>(null);
  const preview = useQuery({
    queryKey: ["previewTeamBranchRemoval", target.team.slug, target.repositoryKey, target.branchName],
    queryFn: () => client.previewTeamBranchRemoval({ params: { team: target.team.slug }, body: branchBody(target) }),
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
      const { payload } = await client.removeTeamBranch({ params: { team: target.team.slug }, body: branchBody(target) });
      await refreshTeamBranches(target.team.slug);
      if (payload.stays.sessions > 0) setResult(payload);
      else {
        toast(`Removed ${target.branchName} from ${target.team.name}`, { description: `It is no longer shared with ${target.team.name}.` });
        onOpenChange(false);
      }
    } catch (cause) {
      setError(apiErrorMessage(cause, `The branch could not be removed from ${target.team.name}.`));
    } finally {
      setPending(false);
    }
  };
  return (
    <Dialog open={open} onOpenChange={close}>
      <DialogContent className="max-h-[90dvh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle className="break-words pr-6">
            {result ? <>Removed from {target.team.name}</> : <>Remove <span className="font-mono">{target.branchName}</span> from {target.team.name}?</>}
          </DialogTitle>
          <DialogDescription>{removalDescription(target.team.name, result ?? removal, !!result)}</DialogDescription>
        </DialogHeader>
        {result ? (
          <RemovalFacts removal={result} done />
        ) : preview.isPending ? (
          <p role="status" className="flex items-center gap-2 text-sm text-muted-foreground">
            <Loader2 className="h-4 w-4 animate-spin" />
            Checking what it would stop sharing…
          </p>
        ) : preview.isError || !removal ? (
          <div className="space-y-2">
            <p role="alert" className="text-sm text-destructive">{apiErrorMessage(preview.error, "Could not check what removing it would do.")}</p>
            <Button variant="outline" size="sm" onClick={() => void preview.refetch()}>Try again</Button>
          </div>
        ) : (
          <RemovalFacts removal={removal} done={false} />
        )}
        {error ? <p role="alert" className="text-sm text-destructive">{error}</p> : null}
        <div className="flex flex-wrap justify-end gap-2">
          {result ? (
            <Button onClick={() => close(false)}>Close</Button>
          ) : (
            <>
              <Button variant="outline" onClick={() => close(false)} disabled={pending}>Cancel</Button>
              <Button variant="destructive" onClick={() => void remove()} disabled={pending || !removal || removal.shares.length === 0}>
                {pending ? <Loader2 className="h-4 w-4 animate-spin" /> : <UserMinus className="h-4 w-4" />}
                Remove from {target.team.name}
              </Button>
            </>
          )}
        </div>
      </DialogContent>
    </Dialog>
  );
}

/**
 * A team branch's actions on the team pages: Archive for <team>…
 * (a live branch), Unarchive for <team> (one archived for the team) and
 * Remove from <team>…. Shown only to whoever may: the team's admins and the
 * members whose work on the branch the team reads (`canManage`). A branch its
 * owners archived is no team archive: it is offered to archive for the team
 * like any live branch.
 */
type TeamBranchActionsProps = { target: TeamBranchTarget; teamArchive: TeamBranchArchive | null };

export type TeamBranchDialog = { kind: "archive" | "remove"; target: TeamBranchTarget };

/** The dialog an action opened, kept outside the menu that opened it (a menu's content leaves when it closes). */
export function TeamBranchDialogs({ dialog, onClose }: { dialog: TeamBranchDialog | null; onClose: () => void }) {
  if (dialog?.kind === "archive") return <ArchiveTeamBranchDialog target={dialog.target} open onOpenChange={(open) => !open && onClose()} />;
  if (dialog?.kind === "remove") return <RemoveTeamBranchDialog target={dialog.target} open onOpenChange={(open) => !open && onClose()} />;
  return null;
}

/**
 * The actions as a row's ⋯ menu (a branch on the team page). A row of a list controls it (`open`,
 * `onOpenChange`): its menu key opens it, its button is out of the tab order, and the focus goes back to the row
 * (`returnFocus`) as it closes.
 */
export function TeamBranchActionsMenu({
  target,
  teamArchive,
  className,
  open: menuOpen,
  onOpenChange,
  returnFocus,
}: TeamBranchActionsProps & { className?: string; open?: boolean; onOpenChange?: (open: boolean) => void; returnFocus?: () => void }) {
  const [dialog, setDialog] = useState<TeamBranchDialog | null>(null);
  const { pending, unarchive } = useTeamBranchUnarchive();
  // A dialog opened from the menu keeps the focus: the menu doesn't hand it back to its trigger as it closes.
  const dialogOpening = useRef(false);
  const open = (next: TeamBranchDialog) => {
    dialogOpening.current = true;
    setDialog(next);
  };
  return (
    <span className={cn("inline-flex items-center gap-1", className)}>
      <DropdownMenu modal={false} {...(onOpenChange ? { open: menuOpen ?? false, onOpenChange } : {})}>
        <DropdownMenuTrigger asChild>
          <button
            type="button"
            tabIndex={onOpenChange ? -1 : undefined}
            aria-label={`Team actions for branch ${target.branchName}`}
            title={`Archive or remove ${target.branchName} for ${target.team.name}`}
            className="flex size-6 shrink-0 cursor-pointer items-center justify-center rounded text-muted-foreground transition-colors hover:bg-muted hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/50 data-[state=open]:bg-muted"
          >
            {pending ? <Loader2 className="size-3.5 animate-spin" /> : <MoreHorizontal className="size-3.5" />}
          </button>
        </DropdownMenuTrigger>
        <DropdownMenuContent
          align="end"
          className="w-60"
          onCloseAutoFocus={(event) => {
            if (dialogOpening.current) event.preventDefault();
            else if (returnFocus) {
              event.preventDefault();
              returnFocus();
            }
            dialogOpening.current = false;
          }}
        >
          {teamArchive ? (
            <DropdownMenuItem onSelect={() => void unarchive(target)} disabled={pending}>
              <ArchiveRestore />
              Unarchive for {target.team.name}
            </DropdownMenuItem>
          ) : (
            <DropdownMenuItem onSelect={() => open({ kind: "archive", target })}>
              <Archive />
              Archive for {target.team.name}…
            </DropdownMenuItem>
          )}
          <DropdownMenuItem variant="destructive" onSelect={() => open({ kind: "remove", target })}>
            <UserMinus />
            Remove from {target.team.name}…
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
      <TeamBranchDialogs dialog={dialog} onClose={() => setDialog(null)} />
    </span>
  );
}

/** The actions as buttons (a branch's own team page, a branch's page). */
export function TeamBranchActionButtons({ target, teamArchive }: TeamBranchActionsProps) {
  const [dialog, setDialog] = useState<TeamBranchDialog | null>(null);
  const { pending, unarchive } = useTeamBranchUnarchive();
  return (
    <>
      {teamArchive ? (
        <Button variant="outline" size="sm" onClick={() => void unarchive(target)} disabled={pending}>
          {pending ? <Loader2 className="h-4 w-4 animate-spin" /> : <ArchiveRestore className="h-4 w-4" />}
          Unarchive for {target.team.name}
        </Button>
      ) : (
        <Button variant="outline" size="sm" onClick={() => setDialog({ kind: "archive", target })}>
          <Archive className="h-4 w-4" />
          Archive for {target.team.name}…
        </Button>
      )}
      <Button variant="outline" size="sm" className="text-destructive hover:text-destructive" onClick={() => setDialog({ kind: "remove", target })}>
        <UserMinus className="h-4 w-4" />
        Remove from {target.team.name}…
      </Button>
      <TeamBranchDialogs dialog={dialog} onClose={() => setDialog(null)} />
    </>
  );
}
