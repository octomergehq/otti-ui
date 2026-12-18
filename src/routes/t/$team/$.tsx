import { createFileRoute, useParams } from "@richie-router/react";
import { TeamPage } from "@/app/teams/team-page";
import { TeamBranchPage } from "@/app/branch/TeamBranchPage";

/** `/t/<team>` (the team page; the splat route also matches it with an empty
 * path) and `/t/<team>/<repository>/tree/<branch>` (a branch's permanent page:
 * the branch's overview for a reader). */
function TeamRoute() {
  const params = useParams() as { team: string; _splat?: string };
  const path = params._splat ?? "";
  return path ? <TeamBranchPage key={`${params.team}:${path}`} team={params.team} path={path} /> : <TeamPage key={params.team} team={params.team} />;
}

export const Route = createFileRoute("/t/$team/$")({ component: TeamRoute });
