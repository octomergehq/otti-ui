/** Settings → MCP servers. The MCP OAuth callback returns here (`OAUTH_RETURN_TO`), so its result shows at the top. */
import { McpServersSettings } from "@/app/components/McpServersSettings";
import { SettingsPage } from "../settings-ui";

export function McpServersPage() {
  return (
    <SettingsPage
      title="MCP servers"
      description="Connect remote MCP servers to your account; agents can use their tools in the projects you choose."
      docs={{ page: "get-started/mcp-servers" }}
    >
      <McpServersSettings />
    </SettingsPage>
  );
}
