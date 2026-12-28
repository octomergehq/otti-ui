/**
 * What the Settings index shows for each page: the state of each area,
 * so the index works as a dashboard. The index reads every source once and
 * refreshes only workers, browsers and agent hosts while it is open; each page
 * polls its own data, and no page polls another's.
 */
import { api } from "@/api/client";
import { useBilling } from "@/app/billing/billing-api";
import { formatShortDate, planName } from "@/app/billing/billing-format";
import { authClient } from "@/platform-lib/auth-client";
import { useThemeState } from "@/platform-hooks/use-theme";
import { parseThemePreference, themePreferenceLabel } from "@/platform-lib/theme";
import { modelLabel } from "../../../shared/model-catalog";
import { signInMethodList } from "../../../shared/signup";
import type { SettingsPageId } from "./settings-sections";
import type { StatusTone } from "./settings-ui";
import { usageIndexStatus } from "./usage-model";
import { PRODUCT_NAME } from "@/app/product-name";
import { useAgentHosts } from "./agents/agent-hosts-api";
import { agentLabel, byAgentOrder, listText } from "./agents/agent-names";
import { usePasskeys } from "@/app/confirmation/confirmation";

export type SettingsStatus = { text: string; tone: StatusTone };

/** Labels of AI provider types, as the Models page and the index name them. */
export const AI_PROVIDER_LABELS = {
  anthropic_api_key: "Anthropic",
  openai_api_key: "OpenAI",
  bedrock: "AWS Bedrock",
  openai_compatible: "OpenAI-compatible",
} as const;

const plural = (count: number, one: string, many = `${one}s`) => `${count} ${count === 1 ? one : many}`;

function hostOf(hostInfo: Record<string, unknown> | null | undefined): string | null {
  const hostname = hostInfo?.hostname;
  return typeof hostname === "string" && hostname.trim() ? hostname : null;
}

/** Statuses for the index rows. `poll` refreshes the live ones (workers, browsers, agent hosts). */
export function useSettingsStatus({ poll }: { poll: boolean }): Partial<Record<SettingsPageId, SettingsStatus>> {
  const providers = api.getAiProviderSettings.useQuery({ queryKey: ["getAiProviderSettings"], queryData: {} });
  const secrets = api.getAccountWorkspaceSettings.useQuery({ queryKey: ["getAccountWorkspaceSettings"], queryData: {} });
  const mcp = api.listMcpServers.useQuery({ queryKey: ["listMcpServers"], queryData: {} });
  const workers = api.getUserWorkers.useQuery({ queryKey: ["getUserWorkers"], queryData: {}, refetchInterval: poll ? 5000 : false });
  const browsers = api.getUserBrowsers.useQuery({ queryKey: ["getUserBrowsers"], queryData: {}, refetchInterval: poll ? 5000 : false });
  // Your agents' computers: connected or not, like workers.
  const agentHosts = useAgentHosts({ refetchInterval: poll ? 5000 : false });
  const settings = api.getSettings.useQuery({ queryKey: ["getSettings"], queryData: {} });
  const gitHosts = api.listGitHosts.useQuery({ queryKey: ["listGitHosts"], queryData: {} });
  const devices = api.authDeviceList.useQuery({ queryKey: ["authDeviceList"], queryData: {} });
  const apiKeys = api.r5dctlAuthApiKeyList.useQuery({ queryKey: ["r5dctlAuthApiKeyList"], queryData: {} });
  // The apps connected over the MCP server.
  const connectedApps = api.listMcpConnections.useQuery({ queryKey: ["listMcpConnections"], queryData: {} });
  // The workspace against its limits; the Usage page polls it, the index reads it once.
  const usage = api.getUsage.useQuery({ queryKey: ["getUsage"], queryData: {} });
  // Only where billing is on: the page isn't listed elsewhere.
  const { billing } = useBilling();
  // Only where the account signs in through r5d's broker.
  const session = authClient.useSession();
  const passkeys = usePasskeys();
  const { systemTheme } = useThemeState();

  const status: Partial<Record<SettingsPageId, SettingsStatus>> = {};

  const signInMethods = session.data?.signInMethods;
  if (signInMethods) {
    const connected = signInMethods.methods.filter((entry) => entry.connected).map((entry) => entry.method);
    status["sign-in-methods"] = { text: connected.length ? signInMethodList(connected, "and") : "None known", tone: "muted" };
  }
  if (passkeys.data?.status === 200) {
    const count = passkeys.data.payload.passkeys.length;
    status.passkeys = { text: count ? plural(count, "passkey") : "None", tone: "muted" };
  }

  if (providers.data?.status === 200) {
    const payload = providers.data.payload;
    const provider = payload.provider;
    const connection = provider ? payload.connections[provider].find((entry) => entry.isDefault) : undefined;
    // The default model (none chosen: the first enabled model), and how many other models chats may choose.
    const models = connection?.modelCatalog?.models ?? [];
    const defaultDisabled = new Set(connection?.disabledModelIds ?? []);
    const model =
      models.find((entry) => entry.modelId === payload.defaultModelId) ??
      models.find((entry) => !defaultDisabled.has(entry.modelId)) ??
      models[0];
    const allConnections = Object.values(payload.connections).flat();
    let enabledModels = 0;
    for (const entry of allConnections) {
      if (!entry.enabled && !entry.isDefault) continue;
      const disabled = new Set(entry.disabledModelIds ?? []);
      for (const candidate of entry.modelCatalog?.models ?? []) {
        if (!disabled.has(candidate.modelId) || (entry.isDefault && candidate.modelId === model?.modelId)) enabledModels++;
      }
    }
    const more = Math.max(0, enabledModels - (model ? 1 : 0));
    // Your agents without an agent on offer has an empty catalog, which reads as unreadable.
    const yourAgents = !!connection && "yourAgents" in connection && connection.yourAgents === true;
    status.models = provider && connection
      ? model
        ? { text: `${modelLabel(model)} on ${connection.name}${more ? ` · ${more} more ${more === 1 ? "model" : "models"}` : ""}`, tone: "ok" }
        : { text: `${connection.name} · ${yourAgents ? "No agents connected" : connection.modelCatalogUnreadable ? "Models need saving" : "No models"}`, tone: "warn" }
      : { text: "Not set up", tone: "error" };
  }

  if (agentHosts.data) {
    const { hosts, available } = agentHosts.data;
    const connected = hosts.filter((host) => host.connected);
    // The agents ready on a connected computer: installed and not signed out.
    const offered = byAgentOrder(connected.flatMap((host) => host.agents.filter((agent) => agent.installed && agent.signedIn !== false)));
    const names = [...new Set(offered.map((agent) => agentLabel(agent.kind)))];
    const update = connected.some((host) => host.connectorCurrent === false);
    if (!hosts.length) status.agents = { text: available ? "Not set up" : "Not available yet", tone: "muted" };
    else if (!connected.length) status.agents = { text: `${plural(hosts.length, "computer")} · None connected`, tone: "muted" };
    else
      status.agents = {
        text: `${connected.length} connected · ${names.length ? listText(names) : "No agents ready"}${update ? " · Update available" : ""}`,
        tone: names.length && !update ? "ok" : "warn",
      };
  }

  status.instructions = { text: "AGENTS.md and skills", tone: "muted" };

  if (usage.data?.status === 200) status.usage = usageIndexStatus(usage.data.payload);

  if (secrets.data?.status === 200) {
    const entries = secrets.data.payload.entries;
    const empty = entries.filter((entry) => !entry.configured).length;
    status.secrets = entries.length
      ? { text: `${plural(entries.length, "entry", "entries")}${empty ? ` · ${empty} without a value` : ""}`, tone: empty ? "warn" : "muted" }
      : { text: "None", tone: "muted" };
  }

  if (mcp.data?.status === 200) {
    const servers = mcp.data.payload.servers;
    const attention = servers.filter((server) => server.enabled && (server.health === "error" || server.health === "auth_required")).length;
    status["mcp-servers"] = servers.length
      ? { text: `${plural(servers.length, "server")}${attention ? ` · ${attention} need${attention === 1 ? "s" : ""} attention` : ""}`, tone: attention ? "warn" : "muted" }
      : { text: "None", tone: "muted" };
  }

  if (workers.data?.status === 200) {
    const list = workers.data.payload.workers;
    // A worker that is connected but takes no work (its keeper doesn't answer) is not ready, and says so.
    const ready = list.filter((worker) => worker.live && worker.liveness !== "stale" && !worker.notTakingWork && !worker.remote).length;
    const required = list.some((worker) => worker.live && worker.compatibility?.state === "update_required");
    const stalled = list.some((worker) => worker.live && !!worker.notTakingWork);
    const update = list.some((worker) => worker.cliUpdateAvailable && !worker.autoUpdate?.enabled);
    if (!list.length) status.workers = { text: "Not set up", tone: "error" };
    else if (required) status.workers = { text: `${ready} ready · Update required`, tone: "error" };
    else if (stalled) status.workers = { text: `${ready} ready · Not taking work`, tone: "error" };
    else if (!ready) status.workers = { text: "None connected", tone: "warn" };
    else status.workers = { text: `${ready} ready${update ? " · Update available" : ""}`, tone: update ? "warn" : "ok" };
  }

  if (browsers.data?.status === 200) {
    const list = browsers.data.payload.browsers;
    // The account's default browser: what new chats use.
    const shown = list.find((browser) => browser.default);
    if (!list.length) status.browser = { text: "Not set up", tone: "muted" };
    else if (!shown) status.browser = { text: "No default", tone: "warn" };
    else if (shown.compatibility?.state === "update_required") status.browser = { text: "Update required", tone: "error" };
    else if (shown.liveness === "connected") status.browser = { text: `Live${hostOf(shown.hostInfo) ? ` · ${hostOf(shown.hostInfo)}` : ""}${list.length > 1 ? ` · ${list.length} browsers` : ""}`, tone: "ok" };
    else if (shown.liveness === "stale") status.browser = { text: "Not responding", tone: "warn" };
    else status.browser = { text: "Disconnected", tone: "muted" };
  }

  if (settings.data?.status === 200) {
    const { agentEmailNotifications, stoppedChatEmails, questionEmails, sharedChatEmails, installation, theme: rawTheme } = settings.data.payload;
    const theme = parseThemePreference(rawTheme) ?? "system";
    status.appearance = {
      text: theme === "system" ? `System · ${systemTheme === "dark" ? "Dark" : "Light"}` : themePreferenceLabel(theme),
      tone: "muted",
    };
    const emails = [agentEmailNotifications, stoppedChatEmails, questionEmails, sharedChatEmails];
    const on = emails.filter(Boolean).length;
    // Mail off for the whole installation: the account's choices don't matter.
    status.notifications = installation?.email === false
      ? { text: "Installation sends no email", tone: "muted" }
      : on === emails.length
        ? { text: "Emails on", tone: "muted" }
        : on
          ? { text: "Some emails on", tone: "muted" }
          : { text: "Emails off", tone: "muted" };
    // Help improve r5d, where the installation records usage analytics.
    const { usageAnalytics } = settings.data.payload;
    if (usageAnalytics.offered) status.privacy = { text: usageAnalytics.share ? `Help improve ${PRODUCT_NAME}: on` : `Help improve ${PRODUCT_NAME}: off`, tone: "muted" };
  }

  // The git providers the account connected to (GitHub's grant), and its account keys' hosts; the page's
  // neutral summary until both are read.
  const settingsPayload = settings.data?.status === 200 ? settings.data.payload : null;
  const connectedProviders = settingsPayload
    ? settingsPayload.installation.gitProviders.filter((provider) => settingsPayload.connectedGitProviders.includes(provider.id))
    : null;
  if (gitHosts.data?.status === 200 && connectedProviders) {
    const hosts = gitHosts.data.payload.hosts.length;
    const parts = [...connectedProviders.map((provider) => `${provider.name} connected`), ...(hosts ? [plural(hosts, "git host")] : [])];
    status.git = { text: parts.length ? parts.join(" · ") : "Identity, attribution and git hosts", tone: "muted" };
  }

  if (devices.data?.status === 200 && apiKeys.data?.status === 200) {
    const deviceCount = devices.data.payload.devices.length, keyCount = apiKeys.data.payload.length;
    status.cli = deviceCount || keyCount ? { text: `${plural(deviceCount, "device")} · ${plural(keyCount, "API key")}`, tone: "muted" } : { text: "None", tone: "muted" };
  }

  if (connectedApps.data?.status === 200) {
    const count = connectedApps.data.payload.connections.length;
    status["connected-apps"] = { text: count ? plural(count, "app") : "None", tone: "muted" };
  }

  if (billing) {
    const { access, subscription, seats } = billing;
    const name = access.plan ? planName(access.plan, billing) : null;
    if (access.reason === "admin") status.billing = { text: "Administrator · no plan needed", tone: "muted" };
    else if (access.reason === "comp") status.billing = { text: `Comped${name ? ` · ${name}` : ""}`, tone: "ok" };
    else if (access.reason === "team") status.billing = { text: access.team ? `Team · ${access.team.name}` : "Team", tone: "ok" };
    else if (access.reason === "subscription" && subscription) {
      const plan = planName(subscription.plan, billing);
      const date = formatShortDate(subscription.cancelAtPeriodEnd ? (subscription.endsAt ?? subscription.currentPeriodEnd) : subscription.currentPeriodEnd);
      status.billing =
        subscription.status === "past_due"
          ? { text: `${plan} · Payment failed`, tone: "error" }
          : subscription.cancelAtPeriodEnd
            ? { text: `${plan} · Ends${date ? ` ${date}` : ""}`, tone: "warn" }
            : { text: `${plan}${date ? ` · Renews ${date}` : ""}`, tone: "ok" };
    } else if (subscription?.trialPaymentFailed) status.billing = { text: `${name} · Payment failed`, tone: "error" };
    else if (seats.waitlist?.state === "waiting")
      status.billing = { text: seats.waitlist.position !== null ? `${name} · #${seats.waitlist.position} in line for a seat` : `${name} · In line for a seat`, tone: "ok" };
    else if (seats.waitlist?.state === "offered") status.billing = { text: `${name} · A seat is held for you`, tone: "warn" };
    else status.billing = { text: name ?? "", tone: "ok" };
  }

  return status;
}
