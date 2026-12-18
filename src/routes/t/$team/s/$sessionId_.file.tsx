import { createFileRoute } from "@richie-router/react";
import { TeamFilePage } from "@/app/teams/team-file-page";

/** A conversation's file in a team, in a tab of its own: `?path=` names it. */
export const Route = createFileRoute("/t/$team/s/$sessionId_/file")({ component: TeamFilePage });
