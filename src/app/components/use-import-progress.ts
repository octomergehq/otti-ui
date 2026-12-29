/**
 * A running repository import's step in words where a flow creates the project, or adds its remote, itself (New
 * Chat's queue, the New Project job, an HTTPS remote's Add project). The
 * request that creates the project runs the import, so its project's id is known only once it answers: until then
 * the project is the account's project of the creation's name, which the server records with its remote before the
 * import starts, with the same repository (a provider's, by its id) or remote URL. The change feed refreshes the
 * project list as the project appears and the repository view as the import moves (its `imports` family), so nothing
 * polls either.
 */
import { api } from "@/api/client";
import { ofAccount, useAccount } from "@/app/account-scope";
import { sameRemote } from "@/app/git-providers/add-remote-project";
import { repositoryViewQueryKey } from "./SshRemoteSetup";
import { importProgressText } from "./ssh-remote-helpers";

export function useImportProgressText(input: {
  /** The project, once known. */
  projectId?: string | null;
  /** The project's name, while its id isn't known yet. */
  slug?: string | null;
  /** The provider's id of the repository it imports: a project of that name with another remote is not this one. */
  repositoryId?: string | null;
  /** Or the remote's URL (an SSH or HTTPS remote), for the same check. */
  remoteUrl?: string | null;
  enabled: boolean;
}): string | null {
  const { team } = useAccount();
  const lookup = input.enabled && !input.projectId && Boolean(input.slug);
  const projects = api.getProjects.useQuery({ queryKey: ["getProjects"], queryData: {}, enabled: lookup });
  const slug = input.slug?.toLowerCase();
  const found = lookup && projects.data?.status === 200 ? projects.data.payload.find((project) => ofAccount(project, team) && project.slug.toLowerCase() === slug) : undefined;
  const projectId = input.projectId || found?.id || "";
  const view = api.getProjectRepoConnection.useQuery({
    queryKey: repositoryViewQueryKey(projectId),
    queryData: { params: { projectId } },
    enabled: input.enabled && Boolean(projectId),
  });
  const payload = view.data?.status === 200 ? view.data.payload : null;
  if (!input.enabled || !payload) return null;
  if (!input.projectId) {
    const connection = payload.connection;
    if (input.repositoryId && connection?.providerRepoId !== input.repositoryId) return null;
    if (input.remoteUrl && !(connection && sameRemote(connection.url, input.remoteUrl))) return null;
  }
  return importProgressText(payload);
}
