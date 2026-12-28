import { createFileRoute, useParams } from "@richie-router/react";
import { DesktopAuthorizationPage } from "@/app/components/DesktopAuthorizationPage";

/** The page that asks whether to authorize the desktop app: /auth/desktop/<id>, outside /auth's own page. */
function DesktopAuthorizationRoute() {
  const { requestId } = useParams() as { requestId: string };
  return <DesktopAuthorizationPage key={requestId} requestId={requestId} />;
}

export const Route = createFileRoute("/auth_/desktop/$requestId")({ component: DesktopAuthorizationRoute });
