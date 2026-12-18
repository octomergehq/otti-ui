import { createFileRoute, useParams } from "@richie-router/react";
import { McpAuthorizationPage } from "@/app/components/McpAuthorizationPage";

/** The MCP server's consent page: /auth/connect/<id>, outside /auth's own page. */
function McpAuthorizationRoute() {
  const { authorizationId } = useParams() as { authorizationId: string };
  return <McpAuthorizationPage authorizationId={authorizationId} />;
}

export const Route = createFileRoute("/auth_/connect/$authorizationId")({ component: McpAuthorizationRoute });
