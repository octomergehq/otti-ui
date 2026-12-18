import { createFileRoute } from "@richie-router/react";
import { ConnectedAppsPage } from "@/app/settings/pages/ConnectedAppsPage";

export const Route = createFileRoute("/settings/connected-apps")({ component: ConnectedAppsPage });
