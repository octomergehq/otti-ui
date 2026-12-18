import { createFileRoute } from "@richie-router/react";
import { SecretsPage } from "@/app/settings/pages/SecretsPage";

export const Route = createFileRoute("/settings/secrets")({ component: SecretsPage });
