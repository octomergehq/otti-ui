import { createFileRoute, useParams } from "@richie-router/react";
import { SharedSessionPage } from "@/app/teams/shared-session-page";

function SharedSessionRoute() {
  const { team, sessionId } = useParams() as { team: string; sessionId: string };
  return <SharedSessionPage key={`${team}:${sessionId}`} team={team} sessionId={sessionId} />;
}

export const Route = createFileRoute("/t/$team/s/$sessionId")({ component: SharedSessionRoute });
