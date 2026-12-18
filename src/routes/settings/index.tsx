import { createFileRoute } from "@richie-router/react";
import { SettingsIndexPage } from "@/app/settings/SettingsIndexPage";

export const Route = createFileRoute("/settings/")({ component: SettingsIndexPage });
