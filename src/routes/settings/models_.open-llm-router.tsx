import { createFileRoute, redirect } from "@richie-router/react";
import { APP_ROUTE_PATHS } from "@/app/route-paths";

// /settings/models/open-llm-router, once a page of its own, now part of Settings → Models. It redirects
// there with its query, so a router callback in flight across the deploy (routerFlow, routerResult) still lands.
export const Route = createFileRoute("/settings/models_/open-llm-router")({
  beforeLoad: ({ location }) => {
    throw redirect({ to: APP_ROUTE_PATHS.settingsModels, search: location.search as Record<string, unknown>, replace: true });
  },
  component: () => null,
});
