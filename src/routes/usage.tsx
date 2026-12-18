import { createFileRoute } from "@richie-router/react";
import { UsagePage } from "@/app/usage/UsagePage";

// Token & model usage stats and cost parameters.
export const Route = createFileRoute("/usage")({ component: UsagePage });
