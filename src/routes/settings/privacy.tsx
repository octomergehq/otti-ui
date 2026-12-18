import { createFileRoute } from "@richie-router/react";
import { PrivacyPage } from "@/app/settings/pages/PrivacyPage";

export const Route = createFileRoute("/settings/privacy")({ component: PrivacyPage });
