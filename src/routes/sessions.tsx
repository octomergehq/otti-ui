import { createFileRoute } from "@richie-router/react";
import { AllSessionsPage } from "@/app/sessions/AllSessionsPage";

// All sessions: the session table across every project and the workspace chats.
export const Route = createFileRoute("/sessions")({ component: AllSessionsPage });
