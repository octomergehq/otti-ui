import { createFileRoute, useParams } from "@richie-router/react";
import { TeamArchivePage } from "@/app/teams/team-page";

/** `/t/<team>/archive`: the team page's Archive tab. */
function TeamArchiveRoute() {
  const { team } = useParams() as { team: string };
  return <TeamArchivePage key={team} team={team} />;
}

export const Route = createFileRoute("/t/$team/archive")({ component: TeamArchiveRoute });
