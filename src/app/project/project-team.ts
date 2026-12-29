/** The team whose own a project is (its Workers page), with the user's role in it; null for the user's own project, for
 * no project, and until the projects are known. What its admins alone do is left out for its other members, and what a
 * person does with their own project for others to see (sharing, publishing) for everyone: the team has it already. */
import { api } from "@/api/client";
import type { AccountTeam } from "@/app/account-scope";
import { TEAMS_QUERY_KEY } from "@/app/teams/team-ui";
import type { SessionTarget } from "../../../shared/session-target";

/** Whether the user may archive the project or delete its branches, which takes everyone's chats on them: the user's own
 * project, or a team's as one of its admins. */
export const useDeletesBranches = (projectId: string | null | undefined): boolean => useProjectTeam(projectId)?.role !== "member";

export function useProjectTeam(projectId: string | null | undefined): AccountTeam | null {
  const query = api.getProjects.useQuery({ queryKey: ["getProjects"], queryData: {}, enabled: !!projectId, notifyOnChangeProps: ["data"] });
  return (query.data?.status === 200 && query.data.payload.find((project) => project.id === projectId)?.team) || null;
}

/** The team whose own a chat is: its project's or, for one without a project (what repairs one of the team's workers), the
 * team whose account has it. Null for the user's own chat, and until it is known. */
export function useChatTeam(target: SessionTarget | null | undefined): AccountTeam | null {
  const ofProject = useProjectTeam(target?.type === "project" ? target.projectId : null);
  const accountId = target?.type === "workspace" ? target.ownerUserId : null;
  const query = api.listTeams.useQuery({ queryKey: [...TEAMS_QUERY_KEY], queryData: {}, enabled: !!accountId, notifyOnChangeProps: ["data"] });
  const team = accountId && query.data?.status === 200 ? query.data.payload.teams.find((one) => one.accountId === accountId) : null;
  return ofProject ?? (team ? { slug: team.slug, name: team.name, role: team.role } : null);
}
