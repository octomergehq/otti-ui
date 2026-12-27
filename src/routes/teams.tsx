import { createFileRoute } from "@richie-router/react";
import { TeamsPage } from "@/app/sidebar/SidebarPanelPage";

// Invitation emails lead here (`/signin?returnTo=/teams`), signed in or not.
export const Route = createFileRoute("/teams")({ component: TeamsPage });
