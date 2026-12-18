import { createFileRoute, useParams } from "@richie-router/react";
import { TeamIntegrationsPage } from "@/app/teams/team-integrations-page";

function TeamIntegrationsRoute() {
  const { team } = useParams() as { team: string };
  return <TeamIntegrationsPage key={team} team={team} />;
}

export const Route = createFileRoute("/t/$team/integrations")({ component: TeamIntegrationsRoute });
