/** One MCP server in the list: name, health, Disabled, its enabled switch and a ⋯ menu; tapping opens its details. */
import { KeyRound, Link2, Link2Off, Loader2, Pencil, RefreshCw, Trash2 } from "lucide-react";
import { Switch } from "@/components/ui/switch";
import { ListRow, RowMenu, StatusBadge, TOUCH_SWITCH, type RowMenuItem } from "@/app/settings/settings-ui";
import type { McpServerView } from "../../../../shared/mcp-servers";
import { mcpServerActions, type McpConfirm } from "./McpServerCard";
import {
  AUTH_TYPE_LABELS,
  describeProjectScope,
  HEALTH_LABELS,
  HEALTH_TONES,
  type McpDetailsMode,
  type McpServerAction,
  type RunMcpServerAction,
} from "./mcp-settings-model";

const toolCount = (server: McpServerView) =>
  server.toolsFetchedAt === null ? null : `${server.tools.length} ${server.tools.length === 1 ? "tool" : "tools"}`;

export function McpServerRow({
  server,
  projectLabels,
  pending,
  run,
  confirm,
  onOpen,
}: {
  server: McpServerView;
  projectLabels: ReadonlyMap<string, string>;
  pending: McpServerAction | null;
  run: RunMcpServerAction;
  confirm: McpConfirm;
  onOpen: (mode: McpDetailsMode) => void;
}) {
  const actions = mcpServerActions(server, run, confirm);
  const busy = pending !== null;
  const credential = server.credential;
  const oauthLinked = credential.oauthConnected || credential.oauthPending;

  const items: RowMenuItem[] = [
    { label: "Refresh", icon: RefreshCw, disabled: busy, onSelect: () => void actions.refresh() },
    { label: "Edit", icon: Pencil, disabled: busy, onSelect: () => onOpen("edit") },
  ];
  if (server.authType === "oauth") {
    items.push({ label: oauthLinked ? "Reconnect" : "Connect", icon: Link2, disabled: busy, onSelect: () => void actions.connectOAuth() });
    if (oauthLinked) items.push({ label: "Disconnect", icon: Link2Off, disabled: busy, onSelect: () => void actions.confirmDisconnect() });
  }
  if (server.authType === "bearer") {
    items.push({ label: credential.bearerConfigured ? "Replace token" : "Add token", icon: KeyRound, disabled: busy, onSelect: () => onOpen("token") });
    if (credential.bearerConfigured) items.push({ label: "Remove token", icon: KeyRound, disabled: busy, onSelect: () => void actions.confirmRemoveToken() });
  } else if (credential.bearerConfigured) {
    // A token left from bearer authentication: removing it changes nothing agents use, so it needs no confirmation.
    items.push({ label: "Remove unused token", icon: KeyRound, disabled: busy, onSelect: () => void actions.removeToken() });
  }
  items.push({ label: "Remove", icon: Trash2, destructive: true, separated: true, disabled: busy, onSelect: () => void actions.confirmRemove() });

  const tools = toolCount(server);
  return (
    <ListRow
      title={server.name}
      openLabel={`Open ${server.name}`}
      onOpen={() => onOpen("view")}
      badges={
        <>
          <StatusBadge tone={HEALTH_TONES[server.health]} title={server.healthDetail ?? undefined}>
            {HEALTH_LABELS[server.health]}
          </StatusBadge>
          {!server.enabled && <StatusBadge>Disabled</StatusBadge>}
        </>
      }
      subtitle={[tools, AUTH_TYPE_LABELS[server.authType], describeProjectScope(server, projectLabels)].filter(Boolean).join(" · ")}
      trailing={
        <>
          {busy ? <Loader2 role="status" aria-label={`Working on ${server.name}`} className="size-4 animate-spin text-muted-foreground" /> : null}
          <Switch
            aria-label={`Enable ${server.name}`}
            className={TOUCH_SWITCH}
            checked={server.enabled}
            disabled={busy}
            onCheckedChange={(enabled) => void actions.setEnabled(enabled)}
          />
        </>
      }
      menu={<RowMenu label={`Actions for ${server.name}`} items={items} />}
    />
  );
}
