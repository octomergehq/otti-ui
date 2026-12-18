import { ExternalLink, Loader2 } from "lucide-react";
import { api } from "@/api/client";
import { SettingsCard, SettingsSection, StatusBadge } from "@/app/settings/settings-ui";
import { GitHubConnect } from "./GitHubConnect";
import { PRODUCT_NAME } from "@/app/product-name";

/** The account the grant belongs to, read from GitHub by the server. */
export function useGitHubAccount(enabled = true) {
  return api.getGitProviderAccount.useQuery({
    queryKey: ["getGitProviderAccount", "github"],
    queryData: { params: { provider: "github" } },
    enabled,
    staleTime: 60_000,
    retry: false,
  });
}

/** Connected as @login, or why the connection doesn't work now. */
export function GitHubAccountLine({ enabled = true }: { enabled?: boolean }) {
  const account = useGitHubAccount(enabled);
  if (account.isLoading)
    return (
      <p role="status" className="flex items-center gap-2 text-sm text-muted-foreground">
        <Loader2 aria-hidden className="size-4 animate-spin" />
        Reading the GitHub account…
      </p>
    );
  const view = account.data?.status === 200 ? account.data.payload : null;
  if (!view?.connected) return null;
  if (!view.account)
    return <p className="text-sm text-amber-700 dark:text-amber-300">{view.problem ?? "The GitHub account this connection belongs to can't be shown now."}</p>;
  const { login, name, url, avatarUrl } = view.account;
  return (
    <p className="flex min-w-0 flex-wrap items-center gap-2 text-sm">
      {avatarUrl ? <img src={avatarUrl} alt="" className="size-6 shrink-0 rounded-full border" /> : null}
      <span className="min-w-0 [overflow-wrap:anywhere]">
        Connected as{" "}
        {url ? (
          <a href={url} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 font-medium underline-offset-4 hover:underline">
            @{login}
            <ExternalLink aria-hidden className="size-3" />
            <span className="sr-only"> (opens GitHub in a new tab)</span>
          </a>
        ) : (
          <span className="font-medium">@{login}</span>
        )}
        {name ? <span className="text-muted-foreground"> · {name}</span> : null}
      </span>
    </p>
  );
}

/**
 * Settings → Git's GitHub section: the repository grant, its own grant whichever way the account
 * signs in, shown as connected, with the GitHub account it belongs to, once given.
 */
export function GitHubSettingsSection({ connected }: { connected: boolean }) {
  return (
    <SettingsSection
      title="GitHub"
      description={`Repository access is its own grant, whichever way you sign in to ${PRODUCT_NAME}: connect any GitHub account. ${PRODUCT_NAME} imports, pulls and pushes github.com repositories with it, agents get it as GH_TOKEN for gh, and your workers use it for GitHub's container registry.`}
      actions={connected ? <StatusBadge tone="ok">Connected</StatusBadge> : null}
    >
      <SettingsCard className="space-y-3">
        {connected ? <GitHubAccountLine /> : null}
        <GitHubConnect again={connected} />
      </SettingsCard>
    </SettingsSection>
  );
}
