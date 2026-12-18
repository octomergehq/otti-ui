import { createFileRoute } from "@richie-router/react";
import { ProjectSettingsPage } from "@/routes/-pages";

export const Route = createFileRoute("/project/$projectId/settings/")({
  component: ProjectSettingsPage,
});
