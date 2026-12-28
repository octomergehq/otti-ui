import { createFileRoute } from "@richie-router/react";
import { PasskeysPage } from "@/app/settings/pages/PasskeysPage";

export const Route = createFileRoute("/settings/passkeys")({ component: PasskeysPage });
