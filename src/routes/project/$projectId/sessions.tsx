import { createFileRoute } from "@richie-router/react";
import { ProjectSessionsPage } from "@/app/project/ProjectSessionsPage";

export const Route = createFileRoute("/project/$projectId/sessions")({ component: ProjectSessionsPage });
