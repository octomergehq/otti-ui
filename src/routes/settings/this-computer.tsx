import { createFileRoute } from "@richie-router/react";
import { ThisComputerPage } from "@/app/desktop/this-computer/ThisComputerPage";

export const Route = createFileRoute("/settings/this-computer")({ component: ThisComputerPage });
