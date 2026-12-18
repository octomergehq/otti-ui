import { createFileRoute } from "@richie-router/react";
import { ProjectPageLayout } from "@/app/project/ProjectPageLayout";

// The project's pages, Sessions, Branches and Settings, under the project's header.
export const Route = createFileRoute("/project/$projectId")({ component: ProjectPageLayout });
