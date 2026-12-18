import { createFileRoute } from "@richie-router/react";
import { WorkersPage } from "@/app/settings/pages/WorkersPage";

export const Route = createFileRoute("/settings/workers")({ component: WorkersPage });
