/**
 * The project's pages, Sessions, Branches and Settings, under one header. The header is fixed
 * over them (`ProjectPageHeader`, mounted by `ProductNavbar` as a branch's header is); the root layout keeps its room
 * on phones, and this layout on wide screens, as `BranchOutletLayout` does for a branch's pages. Each page scrolls in
 * its own scroller under it. An archived project's pages say so under the header, with Unarchive project….
 */
import { Outlet, useMatches } from "@richie-router/react";
import { Archive, ArchiveRestore } from "lucide-react";
import { Button } from "@/components/ui/button";
import { useArchiveDialogs } from "@/app/archive/archive-dialogs";
import { formatDay, isArchivedProject } from "@/app/archive/archive-model";
import { useProject } from "@/app/branch/use-branch-data";
import { useWorkspaceRemediation } from "@/app/workspace-remediation";

export function ProjectPageLayout() {
  const params = (useMatches().at(-1)?.params ?? {}) as { projectId?: string };
  return (
    <section className="flex h-full min-h-0 flex-1 flex-col overflow-hidden">
      <div className="hidden h-12 shrink-0 md:block" aria-hidden="true" />
      {params.projectId ? <ArchivedProjectBanner projectId={params.projectId} /> : null}
      <Outlet />
    </section>
  );
}

/** An archived project's pages: when it was archived, and Unarchive project…. */
function ArchivedProjectBanner({ projectId }: { projectId: string }) {
  const project = useProject(projectId);
  const openArchiveDialog = useArchiveDialogs();
  const { canonicalMutationsDisabled, disabledReason } = useWorkspaceRemediation();
  if (!project || !isArchivedProject(project.project)) return null;
  const archivedAt = project.project.archive?.archivedAt ?? null;
  return (
    <div role="status" className="flex shrink-0 flex-wrap items-center gap-x-3 gap-y-1.5 border-b border-border bg-muted/40 px-4 py-2 text-sm">
      <Archive aria-hidden className="size-4 shrink-0 text-muted-foreground" />
      <p className="min-w-0 flex-1">
        {archivedAt ? (
          <>
            Archived on <time dateTime={archivedAt}>{formatDay(archivedAt)}</time>.
          </>
        ) : (
          "Archived."
        )}{" "}
        <span className="text-muted-foreground">Its branches and sessions are kept on the server, on no worker, and stay readable.</span>
      </p>
      <Button
        size="xs"
        variant="outline"
        disabled={canonicalMutationsDisabled}
        title={disabledReason}
        onClick={() => openArchiveDialog({ kind: "unarchive-project", project: { id: projectId, slug: project.project.slug } })}
      >
        <ArchiveRestore />
        Unarchive project…
      </Button>
    </div>
  );
}
