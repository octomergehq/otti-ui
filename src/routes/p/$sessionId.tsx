import { createFileRoute, useParams } from "@richie-router/react";
import { PublicSessionPage } from "@/app/public/public-session-page";

/** A conversation published to the web: anyone with the link reads it, signed in or not. */
function PublicSessionRoute() {
  const { sessionId } = useParams() as { sessionId: string };
  return <PublicSessionPage key={sessionId} sessionId={sessionId} />;
}

export const Route = createFileRoute("/p/$sessionId")({ component: PublicSessionRoute });
