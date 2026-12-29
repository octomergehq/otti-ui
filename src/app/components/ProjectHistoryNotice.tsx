/**
 * Where a project without history yet stands: its remote's repository isn't imported (its
 * setup waits for Check access to read the repository, then for Import repository, or its import runs, stopped or
 * failed), or it has no remote at all (its remote was removed before anything was imported). There is no branch to
 * start a chat on, nor one to start a branch from, until the import gives the project its first branch, so New Chat
 * (`purpose` chat) and the New branch dialog (`purpose` branch) offer none and show this instead, as the pages of a
 * branch the project doesn't have yet do (`purpose` page), with the way on: the project's Repository settings, where the
 * remote is set up (or replaced, or added, or the project started without one), Import repository once a check read the
 * repository, and Retry import. On a team's own project its admins do that, and its other members read so.
 */
import { Link } from "@richie-router/react";
import { Loader2 } from "lucide-react";
import { APP_ROUTE_PATHS } from "@/app/route-paths";
import { ImportRepositoryPanel, RetryImportPanel } from "./SshRemoteSetup";
import { continuing, importProgressText, importReadyOf, importStateOf, type ProjectRepositoryView } from "./ssh-remote-helpers";
import { PRODUCT_NAME } from "@/app/product-name";
import { useProjectTeam } from "@/app/project/project-team";

export function ProjectHistoryNotice({ project, view, purpose, onNavigate }: {
  project: { id: string; slug: string };
  view: ProjectRepositoryView;
  purpose: "chat" | "branch" | "page";
  /** Called as the link to the project's settings is followed (a dialog closes). */
  onNavigate?: () => void;
}) {
  const state = importStateOf(view);
  const step = importProgressText(view);
  const team = useProjectTeam(project.id);
  const name = <span className="font-medium text-foreground">{project.slug}</span>;
  const missing = purpose === "chat" ? "no branch to start a chat on" : purpose === "branch" ? "no branch to start a new branch from" : "no branches";
  const then = purpose === "chat" ? "a new chat can then start on its branch" : "its first branch then shows up";
  const settings = (
    <Link
      to={APP_ROUTE_PATHS.projectSettingsSection}
      params={{ projectId: project.id, section: "repository" }}
      onClick={onNavigate}
      className="font-medium text-foreground underline underline-offset-2"
    >
      its Repository settings
    </Link>
  );
  return (
    <div className="space-y-2 rounded-lg border border-border bg-muted/40 px-3 py-2 text-sm text-muted-foreground">
      {state === "running" ? (
        <p className="flex items-start gap-2">
          <Loader2 className="mt-0.5 size-4 shrink-0 animate-spin" aria-hidden="true" />
          <span>
            Importing {name}&apos;s repository{step ? `: ${continuing(step)}.` : "…"} Once it is imported, {then}.
          </span>
        </p>
      ) : team && team.role !== "admin" ? (
        <p>
          {name} has {missing} yet. An admin of {team.name} sets up its repository.
        </p>
      ) : state === "failed" || state === "interrupted" ? (
        <>
          <p>
            {name}&apos;s repository isn&apos;t imported, so the project has {missing} yet.
          </p>
          <RetryImportPanel projectId={project.id} view={view} />
          <p className="text-xs">Fix what stops it in {settings}, or use another remote there.</p>
        </>
      ) : state === "waiting" && importReadyOf(view) ? (
        <>
          <p>
            {name}&apos;s repository isn&apos;t imported yet, so the project has {missing}. {PRODUCT_NAME} can read it: import it, and {then}.
          </p>
          <ImportRepositoryPanel projectId={project.id} view={view} />
        </>
      ) : state === "waiting" ? (
        <p>
          {name}&apos;s remote isn&apos;t connected yet, so the project has {missing}. Finish setting it up in {settings}: once {PRODUCT_NAME} can read
          the repository, import it there, and {then}.
        </p>
      ) : state === null ? (
        <p>
          {name} has no repository yet, so it has {missing}. Add a remote in {settings} to import one, or start the project without a remote there.
        </p>
      ) : (
        <p>{name} has no branches yet.</p>
      )}
    </div>
  );
}
