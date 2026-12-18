import { createFileRoute } from "@richie-router/react";
import { NotificationsPage } from "@/app/settings/pages/NotificationsPage";

export const Route = createFileRoute("/settings/notifications")({ component: NotificationsPage });
