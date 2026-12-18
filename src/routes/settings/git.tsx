import { createFileRoute } from "@richie-router/react";
import { GitPage } from "@/app/settings/pages/GitPage";

export const Route = createFileRoute("/settings/git")({ component: GitPage });
