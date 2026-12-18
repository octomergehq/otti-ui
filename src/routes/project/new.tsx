import { createFileRoute } from "@richie-router/react";
import { ProjectCreationPage } from "@/routes/-pages";

export const Route = createFileRoute("/project/new")({ component: ProjectCreationPage });
