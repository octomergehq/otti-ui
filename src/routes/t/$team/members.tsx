import { createFileRoute, useParams } from "@richie-router/react";
import { TeamMembersPage } from "@/app/teams/team-members-page";

function TeamMembersRoute() {
  const { team } = useParams() as { team: string };
  return <TeamMembersPage key={team} team={team} />;
}

export const Route = createFileRoute("/t/$team/members")({ component: TeamMembersRoute });
