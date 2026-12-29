/**
 * The installation's git providers as the web app sees them:
 * the descriptors `getSettings` sends (`installation.gitProviders`, in the
 * edition's order), which of them the account connected to, and the account's
 * host rules. Every git surface renders from these, with each provider's
 * own pieces registered under its id (registry.tsx); nothing asks whether a
 * particular provider is on.
 */
import { useMemo } from "react";
import { api } from "@/api/client";
import { useAccount } from "@/app/account-scope";
import { GIT_PROVIDER_DESCRIPTORS, type GitProviderDescriptor, type GitProviderId } from "../../../shared/git-providers";
import { BUILT_IN_GIT_HOST_KINDS, hostKindLookup, type EffectiveGitHostKind, type HostKindLookup } from "../../../shared/git-host-kinds";

export type GitProvidersView = {
  /** The offered providers, in the edition's order; undefined until the settings have loaded. */
  providers: GitProviderDescriptor[] | undefined;
  /** Whether the account connected to the provider (GitHub's repository grant). */
  connected: (id: string) => boolean;
  /** Hosts whose repositories go through a provider the account is connected to (github.com with the grant): an
   * SSH remote or an account key there is the provider's instead. */
  claimedHosts: ReadonlyMap<string, GitProviderDescriptor>;
  /** The account's host rules: every host with a kind, and where it comes from. */
  hostKinds: EffectiveGitHostKind[];
  kindOf: HostKindLookup;
};

const BUILT_IN_KINDS: EffectiveGitHostKind[] = BUILT_IN_GIT_HOST_KINDS.map((rule) => ({ ...rule, source: "built-in" as const }));

/**
 * The view, from the account's settings. While they load, `providers` is undefined; when they can't be read, the
 * view is SSH's alone, which every edition offers (the server refuses what isn't offered either way).
 *
 * A team reaches its repositories with keys and tokens of its own: a member's connection to a provider (GitHub's grant)
 * would give everyone in the team all of that member's repositories, so none is offered there.
 */
export function useGitProviders(): GitProvidersView {
  const forTeam = !!useAccount().team;
  const settings = api.getSettings.useQuery({ queryKey: ["getSettings"], queryData: {} });
  const payload = settings.data?.status === 200 ? settings.data.payload : null;
  return useMemo(() => {
    const offered = payload ? payload.installation.gitProviders : settings.isError ? [GIT_PROVIDER_DESCRIPTORS.ssh] : undefined;
    const providers = forTeam ? offered?.filter((provider) => !provider.repositories) : offered;
    const connectedIds = new Set<string>(forTeam ? [] : (payload?.connectedGitProviders ?? []));
    const claimedHosts = new Map<string, GitProviderDescriptor>();
    for (const provider of providers ?? []) if (provider.host && connectedIds.has(provider.id)) claimedHosts.set(provider.host, provider);
    const hostKinds = payload?.gitHostKinds ?? BUILT_IN_KINDS;
    return { providers, connected: (id: string) => connectedIds.has(id), claimedHosts, hostKinds, kindOf: hostKindLookup(hostKinds) };
  }, [payload, settings.isError, forTeam]);
}

/** A provider's descriptor: the offered one, else what r5d knows of it (a remote of a provider the installation
 * no longer offers keeps its name). */
export function gitProviderDescriptor(view: Pick<GitProvidersView, "providers">, id: string): GitProviderDescriptor | null {
  return view.providers?.find((provider) => provider.id === id) ?? (id in GIT_PROVIDER_DESCRIPTORS ? GIT_PROVIDER_DESCRIPTORS[id as GitProviderId] : null);
}

/** The offered providers projects start from a list of repositories of (GitHub's). */
export function repositoryProviders(view: Pick<GitProvidersView, "providers">): GitProviderDescriptor[] {
  return (view.providers ?? []).filter((provider) => provider.repositories);
}

/** Whether the installation offers the provider `id`. */
export function offersProvider(view: Pick<GitProvidersView, "providers">, id: string): boolean {
  return !!view.providers?.some((provider) => provider.id === id);
}

/** The query key of a provider's repositories, as the new-project page, project settings and the setup checklist
 * read them. */
export const providerRepositoriesQueryKey = (provider: string) => ["listProviderRepositories", provider];
