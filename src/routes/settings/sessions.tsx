import { createFileRoute } from "@richie-router/react";
import { SessionsPage } from "@/app/settings/pages/SessionsPage";

export const Route = createFileRoute("/settings/sessions")({ component: SessionsPage });
