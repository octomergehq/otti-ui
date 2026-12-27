/**
 * A branch the project doesn't have (the branch page's "This branch isn't in the project"): its sessions can
 * still be read, but it has no checkout, files or settings on r5d. Its Code, Git, Shell and Settings pages, and a
 * chat's terminal and Synced changes panels, say so in one sentence and lead back to its sessions instead of
 * reading or retrying what isn't there, as an archived branch's Shell page does. In a project without history no
 * branch is there yet: they say where the project stands and what gives it its first branch, as New Chat does
 * (ProjectHistoryNotice).
 */
import { Link } from "@richie-router/react";
import { GitBranch, Loader2, MessageSquare } from "lucide-react";
import { ProjectHistoryNotice } from "@/app/components/ProjectHistoryNotice";
import { APP_ROUTE_PATHS } from "@/app/route-paths";
import { Button } from "@/components/ui/button";
import { PRODUCT_NAME } from "@/app/product-name";
import { useProject, useProjectWithoutHistory } from "./use-branch-data";

export function AbsentBranchNotice({ projectId, branchName, feature }: { projectId: string; branchName: string; feature: string }) {
  const project = useProject(projectId)?.project;
  const withoutHistory = useProjectWithoutHistory(projectId);
  if (withoutHistory === undefined)
    return (
      <div className="flex min-h-0 flex-1 items-center justify-center p-6">
        <Loader2 aria-label="Loading" className="size-6 animate-spin text-muted-foreground" />
      </div>
    );
  if (withoutHistory)
    return (
      <div className="flex min-h-0 flex-1 items-center justify-center p-6">
        <div className="w-full max-w-md">
          <ProjectHistoryNotice project={{ id: projectId, slug: project?.slug ?? "This project" }} view={withoutHistory} purpose="page" />
        </div>
      </div>
    );
  return (
    <div className="flex min-h-0 flex-1 items-center justify-center p-6">
      <div className="max-w-md space-y-3 text-center">
        <GitBranch aria-hidden className="mx-auto size-8 text-muted-foreground/60" />
        <p className="text-sm text-muted-foreground" role="status">
          <span className="break-all font-medium text-foreground">{branchName}</span> isn't in the project, so it has no {feature} on {PRODUCT_NAME}.
        </p>
        <div className="flex flex-wrap justify-center gap-2">
          <Button asChild variant="outline" size="sm">
            <Link to={APP_ROUTE_PATHS.branchRoot} params={{ projectId, branchName }}>
              <MessageSquare />
              Its sessions
            </Link>
          </Button>
        </div>
      </div>
    </div>
  );
}
