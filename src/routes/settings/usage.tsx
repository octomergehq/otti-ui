import { createFileRoute } from "@richie-router/react";
import { UsagePage } from "@/app/settings/pages/UsagePage";

export const Route = createFileRoute("/settings/usage")({ component: UsagePage });
