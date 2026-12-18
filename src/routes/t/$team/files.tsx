import { createFileRoute, useParams } from "@richie-router/react";
import { TeamFilesPage } from "@/app/teams/team-files-page";

/** `/t/<team>/files`: the team page's Files tab. */
function TeamFilesRoute() {
  const { team } = useParams() as { team: string };
  return <TeamFilesPage key={team} team={team} />;
}

export const Route = createFileRoute("/t/$team/files")({ component: TeamFilesRoute });
