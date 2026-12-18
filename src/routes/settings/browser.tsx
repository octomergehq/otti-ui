import { createFileRoute } from "@richie-router/react";
import { BrowserPage } from "@/app/settings/pages/BrowserPage";

export const Route = createFileRoute("/settings/browser")({ component: BrowserPage });
