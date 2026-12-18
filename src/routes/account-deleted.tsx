import { createFileRoute } from "@richie-router/react";
import { AccountDeletedPage } from "@/app/signup/AccountDeletedPage";

export const Route = createFileRoute("/account-deleted")({ component: AccountDeletedPage });
