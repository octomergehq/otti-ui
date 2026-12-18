/**
 * What the project's header says of the project: its remote, as host and path, and
 * who reads it, from queries the app already keeps (the change feed refreshes them; nothing polls).
 */
import { useMemo } from "react";
import { api } from "@/api/client";
import { repositoryViewQueryKey } from "@/app/components/SshRemoteSetup";
import { OWN_SHARES_QUERY_KEY } from "@/app/teams/share-dialog";
import { teamRepositoryWebUrl } from "../../../shared/teams";

/**
 * The project's identifying remote: `loading`, `none` for a project without one (or one whose remote couldn't be
 * read), else its identity (`github.com/acme/api`: host and path, as the server normalizes it) and, where the host's
 * page is known, the repository's page.
 */
export type ProjectRemote = { kind: "loading" } | { kind: "none" } | { kind: "remote"; identity: string; url: string; webUrl: string | null };

export function useProjectRemote(projectId: string | undefined): ProjectRemote {
  const query = api.getProjectRepoConnection.useQuery({
    queryKey: repositoryViewQueryKey(projectId ?? ""),
    queryData: { params: { projectId: projectId ?? "" } },
    enabled: !!projectId,
  });
  const view = query.data?.status === 200 ? query.data.payload : undefined;
  return useMemo((): ProjectRemote => {
    if (!view) return query.isError ? { kind: "none" } : { kind: "loading" };
    if (!view.connection) return { kind: "none" };
    const identity = view.connection.identity;
    return { kind: "remote", identity, url: view.connection.url, webUrl: teamRepositoryWebUrl(identity) };
  }, [view, query.isError]);
}

/** A team that reads some of the project: the whole of it (a share of the project), or branches and sessions of it. */
export type ProjectReader = { team: { id: string; slug: string; name: string }; whole: boolean; branches: number; sessions: number };

/**
 * The teams that read the user's work in the project, by the user's own shares (`listOwnShares`, which the root
 * layout's `OwnSharesProvider` keeps under the same key): those that read the whole project first, then by name.
 */
export function useProjectReaders(projectId: string | undefined): ProjectReader[] {
  const query = api.listOwnShares.useQuery({ queryKey: [...OWN_SHARES_QUERY_KEY], queryData: {}, retry: false, enabled: !!projectId });
  const shares = useMemo(() => (query.data?.status === 200 ? query.data.payload.shares : []), [query.data]);
  return useMemo(() => {
    const byTeam = new Map<string, { team: ProjectReader["team"]; whole: boolean; branches: Set<string>; sessions: Set<string> }>();
    for (const share of shares) {
      if (share.projectId !== projectId) continue;
      const entry = byTeam.get(share.team.id) ?? { team: share.team, whole: false, branches: new Set<string>(), sessions: new Set<string>() };
      byTeam.set(share.team.id, entry);
      if (share.kind === "project") entry.whole = true;
      else if (share.kind === "branch" && share.branchName) entry.branches.add(share.branchName);
      else if (share.kind === "session" && share.sessionId) entry.sessions.add(share.sessionId);
    }
    return [...byTeam.values()]
      .map(({ team, whole, branches, sessions }) => ({ team, whole, branches: branches.size, sessions: sessions.size }))
      .sort((left, right) => Number(right.whole) - Number(left.whole) || left.team.name.localeCompare(right.team.name));
  }, [shares, projectId]);
}

const plural = (count: number, one: string, many: string) => `${count} ${count === 1 ? one : many}`;

/** `Acme`, `Acme and Beta`, `Acme, Beta and Gamma`. */
export function listOfNames(names: readonly string[]): string {
  if (names.length <= 1) return names[0] ?? "";
  return `${names.slice(0, -1).join(", ")} and ${names.at(-1)}`;
}

/**
 * Who reads the project, as the header's line says it (`short`: "shared with Acme", "Beta reads some of it") and in
 * full for its tooltip (`long`: "Acme reads the whole project. Beta reads 1 branch and 2 sessions."). Null when no team
 * reads anything of it.
 */
export function projectReadersWords(readers: readonly ProjectReader[]): { short: string; long: string } | null {
  if (!readers.length) return null;
  const whole = readers.filter((reader) => reader.whole).map((reader) => reader.team.name);
  const part = readers.filter((reader) => !reader.whole).map((reader) => reader.team.name);
  const short = [
    whole.length ? `shared with ${listOfNames(whole)}` : null,
    part.length ? `${listOfNames(part)} ${part.length === 1 ? "reads" : "read"} some of it` : null,
  ]
    .filter(Boolean)
    .join(" · ");
  const long = readers
    .map((reader) => {
      if (reader.whole) return `${reader.team.name} reads the whole project.`;
      const parts = [reader.branches ? plural(reader.branches, "branch", "branches") : null, reader.sessions ? plural(reader.sessions, "session", "sessions") : null].filter(Boolean);
      return `${reader.team.name} reads ${parts.join(" and ")}.`;
    })
    .join(" ");
  return { short, long };
}
