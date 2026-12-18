/**
 * A project's Sessions page, `/project/<id>/sessions`, where the project's page opens, its first view before
 * Branches and Settings, under the project's header: the session table
 * (src/app/sessions/SessionTable.tsx) of the project. Every session that works in the project is a row, the user's and
 * teammates' shared ones on its repository, sub-agents included whichever project's session started them; it is
 * searched, filtered and ordered as the table is, and its state is remembered on the device for the project
 * (`r5d:session-table:<project>`). All sessions (`/sessions`) is the same table across projects.
 */
import { useDocumentTitle } from "@/app/document-title";
import { useParams } from "@richie-router/react";
import { ListTree } from "lucide-react";
import { isArchivedProject } from "@/app/archive/archive-model";
import { useProject } from "@/app/branch/use-branch-data";
import { APP_ROUTE_PATHS, resolveRoutePath } from "@/app/route-paths";
import { SessionTable } from "@/app/sessions/SessionTable";
import { AppLink } from "@/app/teams/team-ui";

export function ProjectSessionsPage() {
  const { projectId } = useParams() as { projectId: string };
  // A page per project: its state, its pages and its selection start anew in another project.
  return <ProjectSessions key={projectId} projectId={projectId} />;
}

function ProjectSessions({ projectId }: { projectId: string }) {
  const project = useProject(projectId);
  const projectName = project?.name ?? "Project";
  useDocumentTitle("Sessions");

  const archived = !!project && isArchivedProject(project.project);
  return (
    <main className="min-h-0 flex-1 overflow-y-auto" aria-labelledby="project-sessions-heading">
      <div className="w-full space-y-3 px-4 pt-4 pb-12">
        {/* The project's header names the project and shows its views: the page's heading is for assistive technology. */}
        <h1 id="project-sessions-heading" className="sr-only">
          {projectName}: sessions
        </h1>
        {archived ? (
          <p className="rounded-lg border border-dashed px-4 py-6 text-center text-sm text-muted-foreground">
            An archived project lists no sessions here. Its branches and their sessions are in{" "}
            <AppLink href={`${resolveRoutePath(APP_ROUTE_PATHS.projectBranches, { projectId }) ?? "/"}#put-away`} className="font-medium text-foreground underline-offset-4 hover:underline">
              what was put away
            </AppLink>
            .
          </p>
        ) : (
          <SessionTable
            projectId={projectId}
            page={projectId}
            name={`Sessions in ${projectName}`}
            toolbarEnd={
              <AppLink
                href={APP_ROUTE_PATHS.sessions}
                title="All sessions, in every project"
                className="inline-flex h-7 shrink-0 items-center gap-1 rounded-md px-1.5 text-xs text-slate-600 hover:bg-muted hover:text-foreground max-md:h-8 dark:text-slate-300"
              >
                <ListTree className="size-3.5" aria-hidden="true" />
                All sessions
              </AppLink>
            }
          />
        )}
      </div>
    </main>
  );
}
