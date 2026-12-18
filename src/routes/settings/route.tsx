import { createFileRoute } from "@richie-router/react";
import { SettingsLayout } from "@/app/settings/SettingsLayout";

export const Route = createFileRoute("/settings")({ component: SettingsLayout });
