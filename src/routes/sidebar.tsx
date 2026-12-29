import { createFileRoute } from "@richie-router/react";
import { SidebarPage } from "@/app/sidebar-sections/SidebarPage";

export const Route = createFileRoute("/sidebar")({ component: SidebarPage });
