import { createFileRoute } from "@richie-router/react";
import { McpServersPage } from "@/app/settings/pages/McpServersPage";

export const Route = createFileRoute("/settings/mcp-servers")({ component: McpServersPage });
