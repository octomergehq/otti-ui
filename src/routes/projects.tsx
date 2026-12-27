import { createFileRoute } from "@richie-router/react";
import { AllProjectsPage } from "@/app/sidebar/SidebarPanelPage";

export const Route = createFileRoute("/projects")({ component: AllProjectsPage });
