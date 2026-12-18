import { createFileRoute } from "@richie-router/react";
import { BillingPage } from "@/app/settings/pages/BillingPage";

export const Route = createFileRoute("/settings/billing")({ component: BillingPage });
