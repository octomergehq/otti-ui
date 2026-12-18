import { createFileRoute } from "@richie-router/react";
import { ProjectBranchesPage } from "@/app/branch/ProjectBranchesPage";

export const Route = createFileRoute("/project/$projectId/branches")({ component: ProjectBranchesPage });
