/** Settings → Git: the account's Git identity, attribution, each git provider's section, as the installation
 * offers them (GitHub's repository grant, SSH's git hosts), and the kinds of the account's git hosts. */
import { GitAttributionSettings } from "@/app/components/GitAttributionSettings";
import { GitIdentitySettings } from "@/app/components/GitIdentitySettings";
import { useGitProviders } from "@/app/git-providers/git-providers";
import { GitHostKindsSettings } from "@/app/git-providers/GitHostKindsSettings";
import { gitProviderPieces, showsPiece, surfaceOrder } from "@/app/git-providers/registry";
import { LoadingState, SettingsPage } from "../settings-ui";
import { PRODUCT_NAME } from "@/app/product-name";

export function GitPage() {
  const { providers, connected } = useGitProviders();
  return (
    <SettingsPage
      title="Git"
      description={`Who your commits are by and whom they credit, the accounts ${PRODUCT_NAME} uses to reach your repositories, and what your git hosts are.`}
      docs={{ page: "platform/git-remotes" }}
    >
      <GitIdentitySettings />
      <GitAttributionSettings />
      {providers ? (
        surfaceOrder(providers)
          .filter((provider) => showsPiece(provider, "settings"))
          .map((provider) => {
            const Section = gitProviderPieces(provider.id).SettingsSection;
            return Section ? <Section key={provider.id} connected={connected(provider.id)} /> : null;
          })
      ) : (
        <LoadingState label="Loading…" />
      )}
      <GitHostKindsSettings />
    </SettingsPage>
  );
}
