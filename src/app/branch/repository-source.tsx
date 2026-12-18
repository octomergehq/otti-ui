/**
 * Whether a branch of the project's repository can be the source of a new branch, and if not, why, for the dialogs that
 * offer one (New branch, New chat's Create new branch…, a launch link's): each says it in the same words, with the same
 * link to the project's Repository settings.
 */
import { Link } from "@richie-router/react";
import { ExternalLink } from "lucide-react";
import { APP_ROUTE_PATHS, resolveRoutePath } from "@/app/route-paths";
import type { ProjectRepositoryView } from "@/app/components/ssh-remote-helpers";
import type { Project } from "./use-branch-data";

/** Where the project's remote stands: `disconnected` for a project without one, else its connection's status. */
export type RemoteStatus = Project["repositoryConnectionSummary"]["status"];

/**
 * The server starts a branch from the remote only while the project's remote is connected (status `active`), so the
 * option is `available` only then: `pending` until where the remote stands is known, so an option that would then turn
 * unavailable never shows as one to choose; `unavailable`, with the remote's status, for a project without a remote or
 * one still being set up or whose import failed.
 */
export type RepositorySource = { state: "available" } | { state: "pending" } | { state: "unavailable"; status: RemoteStatus };

/**
 * From the project list's word on the remote (`repositoryConnectionSummary`, which the change feed refreshes whenever
 * the remote's state changes), as New chat's branch menu reads it: `pending` until the list has loaded. A list that
 * can't be read, or doesn't hold the project, leaves it to the server, which refuses with its reason.
 */
export function repositorySourceOf(project: Project | undefined, listPending: boolean): RepositorySource {
  const summary = project?.repositoryConnectionSummary;
  if (!summary) return listPending ? { state: "pending" } : { state: "available" };
  return summary.connected && summary.status === "active" ? { state: "available" } : { state: "unavailable", status: summary.status };
}

/**
 * From the project's repository view (`getProjectRepoConnection`, which the change feed refreshes too), for a dialog
 * that reads it already, mapped as the project list maps it: a project without a connection has no remote
 * (`disconnected`), else the connection's status. `pending` until the view is read.
 */
export function repositorySourceOfView(view: Pick<ProjectRepositoryView, "connection"> | null | undefined): RepositorySource {
  if (!view) return { state: "pending" };
  const status: RemoteStatus = view.connection?.status ?? "disconnected";
  return status === "active" ? { state: "available" } : { state: "unavailable", status };
}

/** Why a branch of the repository can't be the source while the remote stands so, and what to do about it in the
 * project's Repository settings: add a remote, finish setting it up (Check access, then connect it), or retry its
 * import. */
function repositorySourceReason(status: RemoteStatus): { why: string; next: string } {
  if (status === "disconnected") return { why: "this project has no remote", next: "Add one in" };
  if (status === "connecting") return { why: "the project’s remote is still being set up", next: "Finish it in" };
  if (status === "invalid") return { why: "the import of the project’s remote failed", next: "Retry import in" };
  return { why: "the project’s remote isn’t connected", next: "See" };
}

/** The reason in words alone: the unavailable option's title. */
export function repositorySourceTitle(status: RemoteStatus): string {
  const { why, next } = repositorySourceReason(status);
  return `A repository branch can’t be the source: ${why}. ${next} its Repository settings.`;
}

const settingsLinkClass = "font-medium text-foreground underline underline-offset-2";

/**
 * The reason as a line under the source switch, with a link to the project's Repository settings. `branch`: the
 * repository branch the dialog was asked to start from, which it can't take (the source is then a worktree); else the
 * line answers a tap on the unavailable Repository branch.
 *
 * The link opens the settings in place of the dialog, which `onNavigate` closes, or, with `newTab`, in a new tab, for a
 * dialog that following it would otherwise take away with what was filled in (a launch link's): that dialog stays as it
 * is, and the change feed brings it the remote's new state.
 */
export function RepositorySourceNote({ id, projectId, status, branch, onNavigate, newTab = false }: {
  id: string;
  projectId: string;
  status: RemoteStatus;
  branch: string | null;
  onNavigate?: () => void;
  newTab?: boolean;
}) {
  const { why, next } = repositorySourceReason(status);
  return (
    <p id={id} role="status" className="text-xs text-muted-foreground">
      {branch ? <span className="break-all font-mono text-foreground">{branch}</span> : "A repository branch"} can’t be the source: {why}. {next}{" "}
      {newTab ? (
        <a
          href={resolveRoutePath(APP_ROUTE_PATHS.projectSettingsSection, { projectId, section: "repository" }) ?? undefined}
          target="_blank"
          rel="noreferrer"
          className={settingsLinkClass}
        >
          its Repository settings
          <ExternalLink className="ml-0.5 inline size-3 align-[-0.125em]" aria-hidden="true" />
          <span className="sr-only"> (opens in a new tab)</span>
        </a>
      ) : (
        <Link
          to={APP_ROUTE_PATHS.projectSettingsSection}
          params={{ projectId, section: "repository" }}
          onClick={onNavigate}
          className={settingsLinkClass}
        >
          its Repository settings
        </Link>
      )}
      .
    </p>
  );
}
