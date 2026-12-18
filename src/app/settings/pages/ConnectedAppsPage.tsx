/**
 * Settings → Connected apps: the account's MCP server, which ChatGPT, Claude, Grok and other AI
 * apps connect to. It names the endpoint to give an app, how an app signs in (OAuth, with the access the person
 * chooses on its consent page, or an API key as a fixed bearer header), and lists the apps connected with OAuth: each
 * one's access, when it connected and when it was last used, made read only or disconnected here. A connection unused
 * for 90 days ends by itself.
 */
import { Link } from "@richie-router/react";
import { Eye, Unplug } from "lucide-react";
import { api, client } from "@/api/client";
import { apiErrorMessage } from "@/api/api-error";
import { toast } from "@/components/ui/toast";
import { APP_ROUTE_PATHS } from "@/app/route-paths";
import { PRODUCT_NAME } from "@/app/product-name";
import type { McpConnectionView } from "../../../../shared/mcp-connections";
import {
  CompactList,
  CopyCommand,
  EmptyState,
  ErrorState,
  formatDateTime,
  formatRelativeTime,
  ListRow,
  LoadingState,
  RowMenu,
  SettingsPage,
  SettingsSection,
  StatusBadge,
  useConfirm,
} from "../settings-ui";

const QUERY_KEY = ["listMcpConnections"];

function accessLabel(connection: McpConnectionView) {
  return connection.scopes.includes("r5dctl:write") ? "Read and write" : "Read only";
}

export function ConnectedAppsPage() {
  const query = api.listMcpConnections.useQuery({ queryKey: QUERY_KEY, queryData: {} });
  const view = query.data?.status === 200 ? query.data.payload : null;
  const { confirm, dialog } = useConfirm();

  const makeReadOnly = async (connection: McpConnectionView) => {
    try {
      await client.updateMcpConnection({ params: { connectionId: connection.id }, body: { scopes: ["r5dctl:read"] } });
      toast(`${connection.client.name} is read only`, { description: "It can read, and change nothing, from its next request." });
    } catch (error) {
      toast.error("Couldn't change its access", apiErrorMessage(error, "Try again."));
    }
    await query.refetch().catch(() => undefined);
  };

  const disconnect = async (connection: McpConnectionView) => {
    const confirmed = await confirm({
      title: `Disconnect ${connection.client.name}?`,
      description: `Its tokens stop working at once, and it can't use your ${PRODUCT_NAME} account until you connect it again from the app.`,
      confirmLabel: "Disconnect",
      destructive: true,
    });
    if (!confirmed) return;
    try {
      await client.revokeMcpConnection({ params: { connectionId: connection.id } });
      toast(`${connection.client.name} is disconnected`);
    } catch (error) {
      toast.error("Couldn't disconnect it", apiErrorMessage(error, "Try again."));
    }
    await query.refetch().catch(() => undefined);
  };

  return (
    <SettingsPage
      title="Connected apps"
      description={`ChatGPT, Claude, Grok and other AI apps that use your ${PRODUCT_NAME} account over MCP, with otti's commands as their tools.`}
      docs={{ page: "get-started/connect-apps" }}
    >
      <SettingsSection
        title="Connect an app"
        description="Add this URL to the app as a remote MCP server (a custom connector). The app opens a page here where you approve it, read only or with read and write access."
      >
        {view ? <CopyCommand command={view.endpoint} label="MCP server URL" /> : query.isPending ? <LoadingState label="Loading…" /> : null}
        <p className="text-sm text-muted-foreground">
          An app or API that takes a fixed header instead (a remote MCP tool in an API, a script) sends an API key as{" "}
          <code className="font-mono text-xs">Authorization: Bearer &lt;key&gt;</code>: create one in{" "}
          <Link to={APP_ROUTE_PATHS.settingsCli} className="text-primary underline-offset-4 hover:underline">
            CLI &amp; API
          </Link>
          . The key's access applies.
        </p>
      </SettingsSection>

      <SettingsSection title="Apps" description="The apps you connected, with what each may do. One unused for 90 days is disconnected by itself.">
        {query.isError ? (
          <ErrorState message={apiErrorMessage(query.error, "Couldn't load your connected apps.")} onRetry={() => void query.refetch()} />
        ) : !view ? (
          <LoadingState label="Loading connected apps…" />
        ) : (
          <CompactList
            items={view.connections}
            label="Connected apps"
            getKey={(connection) => connection.id}
            empty={<EmptyState>No app is connected.</EmptyState>}
            search={{ placeholder: "Search apps", text: (connection) => `${connection.client.name} ${connection.client.host}` }}
            renderItem={(connection) => (
              <ListRow
                title={connection.client.name}
                badges={<StatusBadge tone={connection.scopes.includes("r5dctl:write") ? "info" : "muted"}>{accessLabel(connection)}</StatusBadge>}
                subtitle={
                  <span title={`Connected ${formatDateTime(connection.createdAt)}`}>
                    {connection.client.host} · {connection.lastUsedAt ? `used ${formatRelativeTime(connection.lastUsedAt)}` : "never used"}
                  </span>
                }
                menu={
                  <RowMenu
                    label={`Actions for ${connection.client.name}`}
                    items={[
                      ...(connection.scopes.includes("r5dctl:write") ? [{ label: "Make read only", icon: Eye, onSelect: () => void makeReadOnly(connection) }] : []),
                      { label: "Disconnect", icon: Unplug, destructive: true, separated: connection.scopes.includes("r5dctl:write"), onSelect: () => void disconnect(connection) },
                    ]}
                  />
                }
              />
            )}
          />
        )}
      </SettingsSection>
      {dialog}
    </SettingsPage>
  );
}
