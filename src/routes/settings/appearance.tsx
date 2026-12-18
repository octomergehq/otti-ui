import { createFileRoute } from "@richie-router/react";
import { AppearancePage } from "@/app/settings/pages/AppearancePage";

export const Route = createFileRoute("/settings/appearance")({ component: AppearancePage });
