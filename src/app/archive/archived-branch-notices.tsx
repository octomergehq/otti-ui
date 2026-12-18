import { Link } from "@richie-router/react";
import { Archive, ArchiveRestore, Code2, GitCompareArrows } from "lucide-react";
import { api } from "@/api/client";
import { APP_ROUTE_PATHS } from "@/app/route-paths";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { useArchiveDialogs } from "./archive-dialogs";
import { archivedBranchTarget, archivedByLabel, formatDay, type ArchivedBranchRow } from "./archive-model";
import { useArchivedBranch, useCurrentUserId } from "./use-archive";

/** The project's slug from the cached project list (for the dialogs' wording). */
function useProjectSlug(projectId: string): string {
  const projects = api.getProjects.useQuery({ queryKey: ["getProjects"], queryData: {} });
  return projects.data?.payload.find((project) => project.id === projectId)?.slug ?? "";
}

/** Unarchive for an archived branch: its dialog says what returns, and refuses past the workspace limits. */
function useUnarchive(projectId: string, branch: ArchivedBranchRow) {
  const openDialog = useArchiveDialogs();
  const slug = useProjectSlug(projectId);
  const busy = branch.restoring ? "This branch is being unarchived" : branch.deleting ? "This branch is being deleted" : undefined;
  return { busy, unarchive: () => openDialog({ kind: "unarchive", branches: [archivedBranchTarget({ id: projectId, slug }, branch)] }) };
}

/**
 * The banner on every page of an archived branch: when and by whom, where
 * its files are, and Unarchive.
 */
export function ArchivedBranchBanner({ projectId, branchName }: { projectId?: string; branchName?: string }) {
  const archived = useArchivedBranch(projectId, branchName);
  if (!archived || !projectId) return null;
  return <ArchivedBranchBannerContent projectId={projectId} branch={archived} />;
}

function ArchivedBranchBannerContent({ projectId, branch }: { projectId: string; branch: ArchivedBranchRow }) {
  const userId = useCurrentUserId();
  const { busy, unarchive } = useUnarchive(projectId, branch);
  return (
    <div role="status" className="flex shrink-0 flex-wrap items-center gap-x-3 gap-y-1.5 border-b border-border bg-muted/40 px-4 py-2 text-sm">
      <Archive aria-hidden className="size-4 shrink-0 text-muted-foreground" />
      <p className="min-w-0 flex-1">
        Archived on <time dateTime={branch.archivedAt}>{formatDay(branch.archivedAt)}</time> by {archivedByLabel(branch.archivedBy, userId)}.{" "}
        <span className="text-muted-foreground">Its files are kept on the server, on no worker.</span>
      </p>
      <Button size="xs" variant="outline" disabled={!!busy} title={busy} onClick={unarchive}>
        <ArchiveRestore />
        Unarchive
      </Button>
    </div>
  );
}

/**
 * What an archived branch's chat shows in place of its composer: no
 * draft and no send, until the branch is unarchived.
 *
 * It docks where the composer does, in `.chat-composer`, which sticks to the
 * bottom of the pane over the scrolling transcript. Its fill is therefore
 * opaque: the muted tint mixed into the page background, not an
 * alpha such as `bg-muted/40`, which lets the transcript show through the
 * text.
 */
export function ArchivedComposerNotice({ projectId, branch, className }: { projectId: string; branch: ArchivedBranchRow; className?: string }) {
  const { busy, unarchive } = useUnarchive(projectId, branch);
  return (
    <div
      role="note"
      className={cn("flex flex-wrap items-center gap-x-3 gap-y-2 rounded-xl border border-border bg-[color-mix(in_oklab,var(--muted)_40%,var(--background))] px-4 py-3 text-sm", className)}
    >
      <Archive aria-hidden className="size-4 shrink-0 text-muted-foreground" />
      <p className="min-w-0 flex-1">
        This branch is archived. <span className="text-muted-foreground">Its conversations are read-only until you unarchive it.</span>
      </p>
      <Button size="sm" disabled={!!busy} title={busy} onClick={unarchive}>
        <ArchiveRestore />
        Unarchive branch
      </Button>
    </div>
  );
}

/**
 * A page that needs a checkout (Shell, a terminal, Agents) on an archived
 * branch: there is none on any worker. Its files stay readable in Code and
 * Git.
 */
export function ArchivedBranchPageNotice({ projectId, branchName, branch, feature }: { projectId: string; branchName: string; branch: ArchivedBranchRow; feature: string }) {
  const { busy, unarchive } = useUnarchive(projectId, branch);
  return (
    <div className="flex min-h-0 flex-1 items-center justify-center p-6">
      <div className="max-w-md space-y-3 text-center">
        <Archive aria-hidden className="mx-auto size-8 text-muted-foreground/60" />
        <h2 className="font-medium">
          No {feature} for an archived branch
        </h2>
        <p className="text-sm text-muted-foreground">
          <span className="break-all">{branchName}</span> has no checkout on any worker. Its files, commits and conversations stay readable; unarchive it to work in it again.
        </p>
        <div className="flex flex-wrap justify-center gap-2">
          <Button asChild variant="outline" size="sm">
            <Link to={APP_ROUTE_PATHS.branchCode} params={{ projectId, branchName }}>
              <Code2 />
              Code
            </Link>
          </Button>
          <Button asChild variant="outline" size="sm">
            <Link to={APP_ROUTE_PATHS.branchGit} params={{ projectId, branchName }}>
              <GitCompareArrows />
              Git
            </Link>
          </Button>
          <Button size="sm" disabled={!!busy} title={busy} onClick={unarchive}>
            <ArchiveRestore />
            Unarchive
          </Button>
        </div>
      </div>
    </div>
  );
}
