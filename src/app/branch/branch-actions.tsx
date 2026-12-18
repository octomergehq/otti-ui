/**
 * What the owner may do with a branch outside the list, with the list's branch group (`useBranchMenu`: Code, Git,
 * Shell; Share…; Archive branch…; Delete branch… with their reasons):
 *
 * - `BranchHeaderMenu`: the branch header's menu on the branch's own pages. A live branch has the list's branch
 *   group; an archived one, which the list has no row for, Unarchive… and Delete branch… (the archive dialogs).
 * - `useBranchPageActions`: the branch page's buttons, by the same reasons (`branchArchiveReason`,
 *   `branchDeletionReason`) and dialogs (`DeleteBranchDialog`).
 */
import { useState, type ReactNode } from "react";
import { Archive, ArchiveRestore, EllipsisVertical, RotateCcw, Trash2 } from "lucide-react";
import { useArchiveDialogs } from "@/app/archive/archive-dialogs";
import { archivedBranchTarget, type ArchivedBranchRow } from "@/app/archive/archive-model";
import { ShareDialog } from "@/app/teams/share-dialog";
import { useWorkspaceRemediation } from "@/app/workspace-remediation";
import { branchArchiveReason, branchDeletionReason, DeleteBranchDialog, useBranchMenu, type BranchMenuFacts, type BranchMenuTarget } from "@/app/sidebar/BranchMenu";
import type { BranchRowState } from "@/app/sidebar/branch-state";
import { MenuItem, MenuSeparator, RowMenu } from "@/app/sidebar/menu";

/** An archived branch's items: Unarchive… and Delete branch…, each unavailable while the branch is busy. */
function ArchivedBranchItems({ project, archived }: { project: { id: string; slug: string }; archived: ArchivedBranchRow }) {
  const openArchiveDialog = useArchiveDialogs();
  const { canonicalMutationsDisabled, disabledReason } = useWorkspaceRemediation();
  const reason = canonicalMutationsDisabled ? (disabledReason ?? "The workspace is being repaired.") : archived.restoring ? "It is being unarchived." : archived.deleting ? "It is being deleted." : null;
  const target = archivedBranchTarget(project, archived);
  return (
    <>
      <MenuItem icon={<ArchiveRestore />} reason={reason} onSelect={() => openArchiveDialog({ kind: "unarchive", branches: [target] })}>
        Unarchive…
      </MenuItem>
      <MenuItem icon={<Trash2 />} reason={reason} destructive onSelect={() => openArchiveDialog({ kind: "delete", branches: [target] })}>
        Delete branch…
      </MenuItem>
    </>
  );
}

/**
 * The branch header's menu on Code, Git, Shell, Settings and the branch page: the header's details where it has no
 * room for them, then the branch's group (a live branch) or Unarchive… and Delete branch… (an archived one).
 */
export function BranchHeaderMenu({
  target,
  state,
  archived,
  facts,
  details,
  shareHint,
}: {
  target: BranchMenuTarget;
  state: BranchRowState;
  archived: ArchivedBranchRow | null | undefined;
  facts: BranchMenuFacts;
  details: ReactNode;
  /** Who reads the branch, under Share…: on a phone, whose header has no Shared mark. */
  shareHint?: string;
}) {
  const [open, setOpen] = useState(false);
  const live = !archived && state.branchId !== null;
  // The header's switch has the branch's views: the group leaves them out.
  const branchMenu = useBranchMenu({ target, state, facts, shareHint, views: false });
  return (
    <>
      <RowMenu
        open={open}
        onOpenChange={setOpen}
        label={`Actions for branch ${target.branchName}`}
        sheet={false}
        trigger={
          <button
            type="button"
            aria-label={`Branch actions for ${target.branchName}`}
            title="Branch actions"
            className="flex size-9 shrink-0 cursor-pointer items-center justify-center rounded-full transition-colors hover:bg-muted/80 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/50 data-[state=open]:bg-muted"
          >
            <EllipsisVertical className="size-5" />
          </button>
        }
      >
        {details ? (
          <>
            {details}
            {live || archived ? <MenuSeparator /> : null}
          </>
        ) : null}
        {archived ? <ArchivedBranchItems project={{ id: target.projectId, slug: target.projectSlug }} archived={archived} /> : live ? branchMenu.items : null}
        {!details && !archived && !live ? <p className="px-2 py-1.5 text-xs text-muted-foreground">{state.known ? "This branch isn't in the project." : "Loading the branch…"}</p> : null}
      </RowMenu>
      {live ? branchMenu.dialogs : null}
    </>
  );
}

/** One of the branch page's actions: what it does, or why it can't now (said beside it). */
export type BranchPageAction = { key: string; label: string; icon: ReactNode; onSelect: () => void; reason: string | null; destructive?: boolean };

/**
 * The branch page's actions, by the list's reasons: Share…, Archive branch… and Delete branch… (Retry deletion…
 * after one failed) for a live branch, Unarchive… and Delete branch… for an archived one.
 */
export function useBranchPageActions({
  target,
  state,
  archived,
  facts,
}: {
  target: BranchMenuTarget;
  state: BranchRowState;
  archived: ArchivedBranchRow | null | undefined;
  facts: BranchMenuFacts;
}): { share: (() => void) | null; actions: BranchPageAction[]; dialogs: ReactNode } {
  const openArchiveDialog = useArchiveDialogs();
  const { canonicalMutationsDisabled, disabledReason } = useWorkspaceRemediation();
  const remediation = canonicalMutationsDisabled ? (disabledReason ?? "The workspace is being repaired.") : undefined;
  const [dialog, setDialog] = useState<"share" | "delete" | null>(null);
  const actions: BranchPageAction[] = [];
  if (archived) {
    const busy = archived.restoring ? "It is being unarchived." : archived.deleting ? "It is being deleted." : null;
    const project = { id: target.projectId, slug: target.projectSlug };
    actions.push(
      { key: "unarchive", label: "Unarchive…", icon: <ArchiveRestore />, reason: remediation ?? busy, onSelect: () => openArchiveDialog({ kind: "unarchive", branches: [archivedBranchTarget(project, archived)] }) },
      { key: "delete", label: "Delete branch…", icon: <Trash2 />, destructive: true, reason: remediation ?? busy, onSelect: () => openArchiveDialog({ kind: "delete", branches: [archivedBranchTarget(project, archived)] }) },
    );
  } else if (state.known && state.branchId !== null && !state.primary) {
    const failed = state.lifecycle === "deletion-failed";
    actions.push(
      {
        key: "archive",
        label: "Archive branch…",
        icon: <Archive />,
        reason: branchArchiveReason(state, remediation),
        onSelect: () => state.branchId && openArchiveDialog({ kind: "archive", branches: [{ projectId: target.projectId, projectSlug: target.projectSlug, branchName: target.branchName, branchId: state.branchId }] }),
      },
      {
        key: "delete",
        label: failed ? "Retry deletion…" : "Delete branch…",
        icon: failed ? <RotateCcw /> : <Trash2 />,
        destructive: true,
        reason: failed ? (remediation ?? null) : branchDeletionReason(state, facts, remediation),
        onSelect: () => setDialog("delete"),
      },
    );
  }
  const share = !archived && state.branchId !== null ? () => setDialog("share") : null;
  const dialogs = (
    <>
      {dialog === "share" ? <ShareDialog target={{ kind: "branch", projectId: target.projectId, branchName: target.branchName }} open onOpenChange={(next) => !next && setDialog(null)} /> : null}
      {dialog === "delete" && state.branchId ? (
        <DeleteBranchDialog target={target} branchId={state.branchId} retry={state.lifecycle === "deletion-failed"} lastError={state.deletionError} sessions={facts.sessions} onClose={() => setDialog(null)} />
      ) : null}
    </>
  );
  return { share, actions, dialogs };
}
