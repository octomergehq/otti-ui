import { createFileRoute } from "@richie-router/react";
import { CliPage } from "@/app/settings/pages/CliPage";

export const Route = createFileRoute("/settings/cli")({ component: CliPage });
