import { createFileRoute } from "@richie-router/react";
import { ModelsPage } from "@/app/settings/pages/ModelsPage";

export const Route = createFileRoute("/settings/models")({ component: ModelsPage });
