import { createFileRoute, useParams } from "@richie-router/react";
import { TeamWorkersPage } from "@/app/teams/team-workers-page";

function TeamWorkersRoute() {
  const { team } = useParams() as { team: string };
  return <TeamWorkersPage key={team} team={team} />;
}

export const Route = createFileRoute("/t/$team/workers")({ component: TeamWorkersRoute });
