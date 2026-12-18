import { createFileRoute } from "@richie-router/react";
import { InstructionsPage } from "@/app/settings/pages/InstructionsPage";

export const Route = createFileRoute("/settings/instructions")({ component: InstructionsPage });
