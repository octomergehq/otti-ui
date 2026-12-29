import { createFileRoute, useParams } from "@richie-router/react";
import { TeamNewProjectPage } from "@/app/teams/team-workers-page";

function TeamNewProjectRoute() {
  const { team } = useParams() as { team: string };
  return <TeamNewProjectPage key={team} team={team} />;
}

export const Route = createFileRoute("/t/$team/workers_/new-project")({ component: TeamNewProjectRoute });
