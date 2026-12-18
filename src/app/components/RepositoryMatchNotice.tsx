/**
 * A GitHub remote whose URL and repository ID part: git goes by the URL, GitHub's API by the ID, and after a
 * rename another repository can take the old name.
 * The server checks at every read of the remote and records what it finds on the connection (`repositoryMatch`).
 *
 * - `RepositoryMatchNotice`, in the project's Repository settings: a rename the URL still leads to, with Sync's hint;
 *   or the split, which repository is where, and the two ways out with what each does: follow the rename (the
 *   repository the project was connected to) or switch to the repository now at the URL, each one step.
 * - `RepositoryMatchBanner`, on the project's Branches page: the split in a sentence and the way to the settings; or a
 *   rename, with Sync.
 */
import { useState } from "react";
import { Link } from "@richie-router/react";
import { AlertTriangle, ArrowRight, GitPullRequestArrow, Info, Loader2, RefreshCw, Repeat } from "lucide-react";
import { client, queryClient } from "@/api/client";
import { apiErrorMessage } from "@/api/api-error";
import { Button } from "@/components/ui/button";
import { toast } from "@/components/ui/toast";
import { cn } from "@/lib/utils";
import { APP_ROUTE_PATHS } from "@/app/route-paths";
import { PRODUCT_NAME } from "@/app/product-name";
import { TOUCH_BUTTON } from "@/app/settings/settings-ui";
import { relativeTime } from "@/app/teams/team-ui";
import { useWorkspaceRemediation } from "@/app/workspace-remediation";
import { gitProviderDescriptor, useGitProviders } from "@/app/git-providers/git-providers";
import type { ProjectRepositoryView } from "./ssh-remote-helpers";

type Connection = NonNullable<ProjectRepositoryView["connection"]>;
export type RepositoryMatch = NonNullable<Connection["repositoryMatch"]>;

/** A remote URL as the notice names it: `github.com/acme/api`. */
export const urlWords = (url: string) => url.replace(/^https?:\/\//, "").replace(/\.git$/, "");

/** What changed on the project's side, for the views that read it: its remote, its branches' states and reviews, its
 * list of remote branches and the project lists that name it. */
function refreshAfterSync(projectId: string) {
  for (const key of [["getProjectRepoConnection", projectId], ["getProjects"], ["getProject"], ["getProjectBranches", projectId], ["getProjectRemoteBranches", projectId], ["getRecentChats", "seen", "list"]])
    void queryClient.invalidateQueries({ queryKey: key });
}

/** The split in one sentence: which way the URL went. */
export function repositorySplitWords(url: string, match: RepositoryMatch): string {
  const at = urlWords(url);
  if (!match.atUrl) return `GitHub now calls this project's repository ${match.byId?.fullName ?? "something else"}, and ${at} leads to no repository your GitHub connection can see.`;
  if (!match.byId) return `${at} now leads to another repository, ${match.atUrl.fullName}, and GitHub no longer shows the one this project was connected to.`;
  return `${at} now leads to another repository, ${match.atUrl.fullName}, than the one this project was connected to, which GitHub now calls ${match.byId.fullName}.`;
}

function ChoiceCard({
  title,
  description,
  action,
  icon: Icon,
  busy,
  disabled,
  disabledReason,
  onChoose,
}: {
  title: string;
  description: string;
  action: string;
  icon: typeof Repeat;
  busy: boolean;
  disabled: boolean;
  disabledReason?: string | undefined;
  onChoose: () => void;
}) {
  return (
    <div className="flex min-w-0 flex-col gap-2 rounded-md border bg-background p-3">
      <p className="flex items-center gap-2 text-sm font-medium">
        <Icon aria-hidden className="size-4 shrink-0 text-muted-foreground" />
        {title}
      </p>
      <p className="flex-1 text-xs text-muted-foreground [overflow-wrap:anywhere]">{description}</p>
      {/* As wide as its card, whatever the window: the settings column can be narrow beside the sidebar. */}
      <Button type="button" size="sm" variant="outline" className={cn(TOUCH_BUTTON, "w-full min-w-0")} disabled={busy || disabled} title={disabledReason ?? action} onClick={onChoose}>
        {busy ? <Loader2 className="size-4 animate-spin" /> : null}
        <span className="min-w-0 truncate">{action}</span>
      </Button>
    </div>
  );
}

/**
 * The project's remote, when its URL and repository ID part. `renamed`: a line saying GitHub's new name, which Sync
 * takes. `split`: why nothing of the remote shows, and one card for each way out the check found: follow the rename
 * (the repository with the ID, while GitHub shows it) and switch to the repository at the URL (while there is one).
 */
export function RepositoryMatchNotice({ projectId, connection, onSynced }: { projectId: string; connection: Connection; onSynced?: (message: string) => void }) {
  const { canonicalMutationsDisabled, disabledReason } = useWorkspaceRemediation();
  const [busy, setBusy] = useState<"id" | "url" | null>(null);
  const [error, setError] = useState<string | null>(null);
  const match = connection.repositoryMatch;
  if (!match) return null;
  const at = urlWords(connection.url);

  if (match.state === "renamed") {
    return (
      <div role="status" className="flex items-start gap-2 rounded-md border p-3 text-xs text-muted-foreground">
        <Info aria-hidden className="mt-0.5 size-4 shrink-0" />
        <p className="[overflow-wrap:anywhere]">
          GitHub now calls this repository <span className="font-mono">{match.byId?.fullName}</span>; <span className="font-mono">{at}</span> still leads to it.
          Sync with GitHub to use the new name before another repository takes the old one.
        </p>
      </div>
    );
  }

  const choose = async (use: "id" | "url") => {
    if (busy) return;
    setBusy(use);
    setError(null);
    try {
      const { payload } = await client.syncProjectRepository({ params: { projectId }, body: { use } });
      refreshAfterSync(projectId);
      const now = payload.repository.connection;
      const message =
        use === "url"
          ? `The project now uses ${match.atUrl?.fullName ?? at}. Its branches' remote state and pull requests are read again.`
          : `The project now uses ${match.byId?.fullName ?? "its repository"}${now ? ` at ${urlWords(now.url)}` : ""}. Connected workers point their checkouts' origin there on their next sync.`;
      toast(use === "url" ? "Switched repository" : "Followed the rename");
      onSynced?.(message);
    } catch (cause) {
      setError(apiErrorMessage(cause, "Could not change the project's repository."));
    } finally {
      setBusy(null);
    }
  };

  return (
    <div role="alert" className="space-y-3 rounded-md border border-amber-500/50 bg-amber-500/10 p-3">
      <div className="flex items-start gap-2">
        <AlertTriangle aria-hidden className="mt-0.5 size-4 shrink-0 text-amber-700 dark:text-amber-300" />
        <div className="min-w-0 space-y-1 text-sm [overflow-wrap:anywhere]">
          <p className="font-medium">This project's URL and its GitHub repository no longer match</p>
          <p className="text-xs">{repositorySplitWords(connection.url, match)}</p>
          {match.atUrl ? (
            <p className="text-xs text-muted-foreground">
              The checkouts, their agents and Pull and Push use <span className="font-mono">{at}</span>; {PRODUCT_NAME} read the repository by its ID.
              Until you choose one, it shows no remote state or pull requests for the project's branches.
            </p>
          ) : (
            <p className="text-xs text-muted-foreground">
              The checkouts can't push or pull at <span className="font-mono">{at}</span>. Until you follow the rename, {PRODUCT_NAME} shows no remote state or pull
              requests for the project's branches.
            </p>
          )}
          {!match.byId ? (
            <p className="text-xs text-muted-foreground">
              GitHub no longer shows repository ID {connection.providerRepoId}: it was deleted, or your GitHub connection lost access to it.
            </p>
          ) : null}
          <p className="text-xs text-muted-foreground">Noticed {relativeTime(match.since)}.</p>
        </div>
      </div>
      {/* Side by side where the column is wide enough, one above the other where it isn't (beside the sidebar too). */}
      <div className="grid gap-2 [grid-template-columns:repeat(auto-fit,minmax(min(100%,15rem),1fr))]">
        {match.byId ? (
          <ChoiceCard
            icon={GitPullRequestArrow}
            title="Follow the rename"
            description={`Keep ${match.byId.fullName}, the repository this project was connected to (ID ${match.byId.id}). The project's URL, its name and every checkout's origin move to ${urlWords(match.byId.url)}.`}
            action={`Use ${match.byId.fullName}`}
            busy={busy === "id"}
            disabled={!!busy || canonicalMutationsDisabled}
            disabledReason={disabledReason}
            onChoose={() => void choose("id")}
          />
        ) : null}
        {match.atUrl ? (
          <ChoiceCard
            icon={Repeat}
            title="Switch to the repository at the URL"
            description={`Use ${match.atUrl.fullName} (ID ${match.atUrl.id}), now at ${at}, where the checkouts push. The project keeps its branches, history and conversations, and the checkouts keep their origin.`}
            action={`Switch to ${match.atUrl.fullName}`}
            busy={busy === "url"}
            disabled={!!busy || canonicalMutationsDisabled}
            disabledReason={disabledReason}
            onChoose={() => void choose("url")}
          />
        ) : null}
      </div>
      {error ? (
        <p role="alert" className="text-xs text-destructive">
          {error}
        </p>
      ) : null}
    </div>
  );
}

/** The split on a project's page: in a sentence, with the way to the choice in the project's Repository settings. */
function RepositorySplitBanner({ projectId, url, match, className }: { projectId: string; url: string; match: RepositoryMatch; className?: string | undefined }) {
  return (
    <div role="alert" className={cn("flex flex-wrap items-start gap-2 rounded-md border border-amber-500/50 bg-amber-500/10 p-3 text-sm", className)}>
      <AlertTriangle aria-hidden className="mt-0.5 size-4 shrink-0 text-amber-700 dark:text-amber-300" />
      <div className="min-w-0 flex-1 space-y-1 [overflow-wrap:anywhere]">
        <p className="font-medium">The project's URL and its GitHub repository no longer match</p>
        <p className="text-xs text-muted-foreground">
          {repositorySplitWords(url, match)} Its branches' remote state and pull requests show again once you choose which repository it uses.
        </p>
      </div>
      <Link
        to={APP_ROUTE_PATHS.projectSettingsSection}
        params={{ projectId, section: "repository" }}
        className={cn(TOUCH_BUTTON, "inline-flex shrink-0 items-center gap-1 rounded-md border bg-background px-2.5 text-xs font-medium hover:bg-muted")}
      >
        Choose in settings
        <ArrowRight aria-hidden className="size-3.5" />
      </Link>
    </div>
  );
}

/**
 * A rename on a project's page: GitHub's name for the repository now, which its URL still leads to, and Sync with
 * GitHub, which gives the project that name. Nothing is wrong meanwhile (its branches' pull requests are looked up
 * by the repository's current owner), but once another repository takes the old name the URL leads there instead.
 * A sync that finds that has happened since answers with the split, which the banner then shows.
 */
function RepositoryRenamedBanner({ projectId, url, provider, match, className }: { projectId: string; url: string; provider: string; match: RepositoryMatch; className?: string | undefined }) {
  const { canonicalMutationsDisabled, disabledReason } = useWorkspaceRemediation();
  const providers = useGitProviders();
  const name = gitProviderDescriptor(providers, provider)?.name ?? provider;
  const [syncing, setSyncing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const sync = async () => {
    if (syncing) return;
    setSyncing(true);
    setError(null);
    try {
      const { payload } = await client.syncProjectRepository({ params: { projectId }, body: {} });
      toast(payload.changed ? "Repository synced" : "Repository is up to date");
    } catch (cause) {
      setError(apiErrorMessage(cause, `Could not sync the repository with ${name}.`));
    } finally {
      // Either way the project's remote may have changed: synced, or found split since.
      refreshAfterSync(projectId);
      setSyncing(false);
    }
  };
  return (
    <div role="status" className={cn("flex flex-wrap items-start gap-2 rounded-md border p-3 text-sm", className)}>
      <Info aria-hidden className="mt-0.5 size-4 shrink-0 text-muted-foreground" />
      <div className="min-w-0 flex-1 space-y-1 [overflow-wrap:anywhere]">
        <p>
          {name} now calls this project's repository <span className="font-mono">{match.byId?.fullName}</span>; <span className="font-mono">{urlWords(url)}</span> still
          leads to it.
        </p>
        <p className="text-xs text-muted-foreground">Sync with {name} to use the new name before another repository takes the old one.</p>
        {error ? (
          <p role="alert" className="text-xs text-destructive">
            {error}
          </p>
        ) : null}
      </div>
      <Button type="button" size="sm" variant="outline" className={cn(TOUCH_BUTTON, "shrink-0")} disabled={syncing || canonicalMutationsDisabled} title={disabledReason} onClick={() => void sync()}>
        {syncing ? <Loader2 className="size-4 animate-spin" /> : <RefreshCw className="size-4" />}
        Sync with {name}
      </Button>
    </div>
  );
}

/** How the project's URL and its repository part, on a project's page (its Branches page): the split with the way to
 * its choice, or the rename with Sync; nothing while they agree. */
export function RepositoryMatchBanner(props: { projectId: string; url: string; provider: string; match: RepositoryMatch | null | undefined; className?: string }) {
  const { match, ...rest } = props;
  if (match?.state === "split") return <RepositorySplitBanner {...rest} match={match} />;
  if (match?.state === "renamed" && match.byId) return <RepositoryRenamedBanner {...rest} match={match} />;
  return null;
}
