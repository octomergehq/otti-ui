import { createFileRoute } from "@richie-router/react";
import { BillingReturnPage } from "@/app/billing/BillingReturnPage";

export const Route = createFileRoute("/billing/return")({ component: BillingReturnPage });
