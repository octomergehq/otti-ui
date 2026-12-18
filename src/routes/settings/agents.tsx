import { createFileRoute } from "@richie-router/react";
import { AgentsPage } from "@/app/settings/pages/AgentsPage";

export const Route = createFileRoute("/settings/agents")({ component: AgentsPage });
