import { createFileRoute, useParams } from "@richie-router/react";
import { TeamBillingPage } from "@/app/teams/team-billing-page";

function TeamBillingRoute() {
  const { team } = useParams() as { team: string };
  return <TeamBillingPage key={team} team={team} />;
}

export const Route = createFileRoute("/t/$team/billing")({ component: TeamBillingRoute });
