import { createFileRoute } from "@richie-router/react";
import { PlansPage } from "@/app/billing/PlansPage";

export const Route = createFileRoute("/plans")({ component: PlansPage });
