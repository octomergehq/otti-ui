/**
 * Settings → Models: choose the account's default model and
 * turn individual models on or off across every AI connection — CLI agents from
 * Your agents (connected in Settings → Your agents), Open LLM Router, and
 * user-added API keys / Bedrock / OpenAI-compatible endpoints.
 *
 * The top Default model picker lists every enabled model across all providers
 * in one dropdown so changing the default takes one step. Below it, each
 * connection renders as a card whose models have individual switches and menus
 * (Make default, their price), plus a connection-level switch and menu for
 * credentials, default efforts, router sync, rename, clone and delete.
 */
import { useEffect, useMemo, useState, type ReactNode } from "react";
import { Link, useNavigate } from "@richie-router/react";
import { BarChart3, Bot, Copy, ExternalLink, Pencil, Plus, Route, SlidersHorizontal, TextCursorInput, Trash2 } from "lucide-react";
import { api } from "@/api/client";
import { apiErrorMessage } from "@/api/api-error";
import { inDesktop } from "@/app/desktop/bridge";
import { APP_ROUTE_PATHS } from "@/app/route-paths";
import { Button } from "@/components/ui/button";
import { toast } from "@/components/ui/toast";
import { modelLabel, type CatalogModel } from "../../../../shared/model-catalog";
import type { OpenLlmRouterResult } from "../../../../shared/open-llm-router";
import {
  DocsLink,
  EmptyState,
  ErrorState,
  LoadingState,
  MoreDetails,
  RowMenu,
  SettingsPage,
  SettingsSection,
  StatusBadge,
  TOUCH_BUTTON,
  useConfirm,
  type RowMenuItem,
} from "../settings-ui";
import {
  annotateConnections,
  connectionModels,
  effectiveDefaultSelection,
  isYourAgents,
  listConnections,
  providerLabel,
  type ConnectionEntry,
  type EditableEntry,
} from "../models/connections";
import { refreshAiProviderQueries } from "../models/provider-api";
import { ConnectionModelsList } from "../models/ConnectionModelsList";
import { DefaultModelField } from "../models/DefaultModelField";
import { ConnectionSheets, useConnectionSaved, type ConnectionSheet } from "../models/ConnectionSheets";
import { RouterConnectionSheet } from "../models/RouterConnectionSheet";
import { RouterPreviewSheet } from "../models/RouterPreviewSheet";
import { YourAgentsConnectionSheet } from "../models/YourAgentsConnectionSheet";
import {
  ROUTER_RESULT_TEXT,
  clearRouterParams,
  readRouterAction,
  readRouterCallback,
  refreshRouterQueries,
  routerPreviewInBrowser,
  type RouterConnectionAction,
} from "../models/router-api";
import { PRODUCT_NAME } from "@/app/product-name";
import { useRecentSignInGuard, useResumeAfterRecentSignIn } from "@/app/recent-sign-in";
import { ModelCostParametersDialog } from "@/app/usage/ModelCostParametersDialog";
import type { ModelPriceEntry } from "../../../../shared/token-usage";

/** An Open LLM Router sheet: a flow's preview, or a connection. */
type RouterSheet = { kind: "preview"; flowId: string } | { kind: "connection"; connectionId: string; action?: RouterConnectionAction };

function Notice({ tone = "warn", children }: { tone?: "warn" | "info"; children: ReactNode }) {
  return (
    <div
      role="status"
      className={
        tone === "warn"
          ? "flex min-w-0 flex-wrap items-center gap-x-3 gap-y-2 rounded-lg border border-amber-500/40 bg-amber-500/5 px-3 py-3 text-sm"
          : "flex min-w-0 flex-wrap items-center gap-x-3 gap-y-2 rounded-lg border border-sky-500/40 bg-sky-500/5 px-3 py-3 text-sm"
      }
    >
      {children}
    </div>
  );
}

export function ModelsPage() {
  const settingsQuery = api.getAiProviderSettings.useQuery({ queryKey: ["getAiProviderSettings"], queryData: {} });
  const routerQuery = api.getOpenLlmRouter.useQuery({ queryKey: ["getOpenLlmRouter"], queryData: {} });
  const pricesQuery = api.getModelPrices.useQuery({ queryKey: ["getModelPrices"], queryData: {} });
  const [priceModal, setPriceModal] = useState<{ open: boolean; initialSearch: string; initialConnection: string; initialUnpricedOnly: boolean }>({
    open: false,
    initialSearch: "",
    initialConnection: "all",
    initialUnpricedOnly: false,
  });
  const pricesByModelId = useMemo(() => {
    const map = new Map<string, ModelPriceEntry>();
    if (pricesQuery.data?.status === 200) {
      for (const m of pricesQuery.data.payload.models) map.set(m.modelId, m);
    }
    return map;
  }, [pricesQuery.data]);
  const openPriceModal = (opts?: { initialSearch?: string; initialConnection?: string; initialUnpricedOnly?: boolean }) => {
    setPriceModal({
      open: true,
      initialSearch: opts?.initialSearch ?? "",
      initialConnection: opts?.initialConnection ?? "all",
      initialUnpricedOnly: opts?.initialUnpricedOnly ?? false,
    });
  };
  const setProvider = api.setAiProvider.useMutation();
  const setEnabled = api.setAiProviderConnectionEnabled.useMutation();
  const setModelEnabled = api.setAiProviderModelEnabled.useMutation();
  const deleteConnection = api.deleteAiProviderConnection.useMutation();
  const { confirm, dialog } = useConfirm();
  const [sheet, setSheet] = useState<ConnectionSheet | null>(null);
  const [routerSheet, setRouterSheet] = useState<RouterSheet | null>(null);
  // The connection Your agents' sheet, by its connection's ID.
  const [agentsSheetId, setAgentsSheetId] = useState<string | null>(null);
  const navigate = useNavigate();
  const [enablingConnectionKey, setEnablingConnectionKey] = useState<string | null>(null);
  const [togglingModelKey, setTogglingModelKey] = useState<string | null>(null);
  const [pendingDefault, setPendingDefault] = useState<{ entry: ConnectionEntry; modelId: string } | null>(null);
  // The router's callback: the preview to open, or why there is none. Read once; the address is cleaned.
  const [callback, setCallback] = useState(() => readRouterCallback(window.location.search));
  const [callbackResult, setCallbackResult] = useState<OpenLlmRouterResult | null>(callback.result);
  const [flowGone, setFlowGone] = useState(false);
  // What the person chose in the desktop app, which opened this page in their browser to do it.
  const [chosen, setChosen] = useState(() => readRouterAction(window.location.search));
  useEffect(() => clearRouterParams(), []);

  const settings = settingsQuery.data?.status === 200 ? settingsQuery.data.payload : null;
  const router = routerQuery.data?.status === 200 ? routerQuery.data.payload : null;
  const configured = !!router?.configured;
  const entries = useMemo(() => (settings && router ? annotateConnections(listConnections(settings), router) : []), [settings, router]);
  const defaultEntry = entries.find((entry) => entry.connection.isDefault) ?? null;
  const defaultSelection = useMemo(() => effectiveDefaultSelection(entries, settings?.defaultModelId), [entries, settings?.defaultModelId]);
  const closeSheet = () => setSheet(null);
  // Where signing in again confirms that it's the person, it comes before the form: it leaves the page.
  const guard = useRecentSignInGuard();
  const add = (next: ConnectionSheet = { kind: "choose" }) => {
    if (guard({ what: "add a model connection", resume: "models:add" })) setSheet(next);
  };
  useResumeAfterRecentSignIn(settings ? "models:add" : null, () => setSheet({ kind: "choose" }));

  // The callback's preview opens once the router's state is read; a preview that is gone says so.
  useEffect(() => {
    if (!router || !callback.flowId) return;
    if (router.configured && router.flows.some((flow) => flow.flowId === callback.flowId)) setRouterSheet({ kind: "preview", flowId: callback.flowId });
    else if (router.configured) setFlowGone(true);
    setCallback((current) => ({ ...current, flowId: null }));
  }, [router, callback.flowId]);

  useEffect(() => {
    if (!settings || !router?.configured || !chosen) return;
    setChosen(null);
    if (chosen.action === "connect") return add({ kind: "router-connect", start: true });
    const connection = router.connections.find((candidate) => candidate.connectionId === chosen.connectionId);
    if (connection) setRouterSheet({ kind: "connection", connectionId: connection.connectionId, action: chosen.action });
    else toast.error("That connection isn't in this account", "This browser is signed in to another account than your desktop app, or the connection was deleted.");
  }, [settings, router, chosen]);

  const previewFlow = routerSheet?.kind === "preview" ? router?.flows.find((flow) => flow.flowId === routerSheet.flowId) : undefined;
  const sheetEntry = routerSheet?.kind === "connection" ? entries.find((entry) => entry.connection.id === routerSheet.connectionId && entry.router) : undefined;
  // A preview finished or cancelled elsewhere, or a connection deleted, closes its sheet.
  useEffect(() => {
    if (!router || !settings || !routerSheet) return;
    if ((routerSheet.kind === "preview" && !previewFlow) || (routerSheet.kind === "connection" && !sheetEntry)) setRouterSheet(null);
  }, [router, settings, routerSheet, previewFlow, sheetEntry]);
  const waiting = configured ? (router?.flows ?? []).filter((flow) => flow.status === "previewing" && flow.flowId !== previewFlow?.flowId) : [];
  const agentsEntry = agentsSheetId ? entries.find((entry) => entry.connection.id === agentsSheetId && isYourAgents(entry)) : undefined;
  const hasYourAgents = entries.some(isYourAgents);
  // Your agents deleted (or read again without it) closes its sheet.
  useEffect(() => {
    if (settings && agentsSheetId && !agentsEntry) setAgentsSheetId(null);
  }, [settings, agentsSheetId, agentsEntry]);

  // Unified default model selection across all providers + Your agents.
  const chooseDefaultModel = async (entry: ConnectionEntry, modelId: string) => {
    if (pendingDefault || togglingModelKey || enablingConnectionKey) return;
    if (entry.router && !entry.router.available) return;
    const model = connectionModels(entry).find((candidate) => candidate.modelId === modelId);
    setPendingDefault({ entry, modelId });
    try {
      // Making a model on a turned-off connection default turns on only that model (not all siblings).
      if (!entry.connection.isDefault && !entry.connection.enabled) {
        await setModelEnabled.mutateAsync({ params: { provider: entry.type, connectionId: entry.connection.id }, body: { modelId, enabled: true } });
      }
      await setProvider.mutateAsync({ body: { provider: entry.type, connectionId: entry.connection.id, model: modelId } });
      await refreshAiProviderQueries();
      toast(`${model ? modelLabel(model) : modelId} is the default model`, { description: `On ${entry.connection.name}, at its default effort.` });
    } catch (error) {
      toast.error("Could not change the default model", apiErrorMessage(error, "Failed to change the default model"));
    } finally {
      setPendingDefault(null);
    }
  };

  const toggleConnectionEnabled = async (entry: ConnectionEntry, enabled: boolean) => {
    if (entry.connection.isDefault || enablingConnectionKey || togglingModelKey) return;
    setEnablingConnectionKey(entry.key);
    try {
      await setEnabled.mutateAsync({ params: { provider: entry.type, connectionId: entry.connection.id }, body: { enabled } });
      await refreshAiProviderQueries();
      toast(enabled ? `Enabled ${entry.connection.name}` : `Disabled ${entry.connection.name}`, {
        description: enabled ? "Its models are offered in chats and to agents." : "Its models are hidden from chats and agents.",
      });
    } catch (error) {
      toast.error(`Could not ${enabled ? "enable" : "disable"} ${entry.connection.name}`, apiErrorMessage(error, "Failed to change the connection"));
    } finally {
      setEnablingConnectionKey(null);
    }
  };

  const toggleModelEnabled = async (entry: ConnectionEntry, model: CatalogModel, enabled: boolean) => {
    if (togglingModelKey || enablingConnectionKey || pendingDefault) return;
    const key = `${entry.key}:${model.modelId}`;
    setTogglingModelKey(key);
    try {
      await setModelEnabled.mutateAsync({
        params: { provider: entry.type, connectionId: entry.connection.id },
        body: { modelId: model.modelId, enabled },
      });
      await refreshAiProviderQueries();
      toast(enabled ? `Enabled ${modelLabel(model)}` : `Hidden ${modelLabel(model)}`, {
        description: enabled ? `Offered in the model menu from ${entry.connection.name}.` : "Removed from the model menu for new chats and agents.",
      });
    } catch (error) {
      toast.error(`Could not ${enabled ? "enable" : "hide"} ${modelLabel(model)}`, apiErrorMessage(error, "Failed to change the model"));
    } finally {
      setTogglingModelKey(null);
    }
  };

  // The sheet closes at once; the list refreshes behind it, and a connection
  // added while none is the default becomes the default.
  const handleSaved = useConnectionSaved({ hasDefault: !!defaultEntry, onClose: closeSheet });

  const remove = async (entry: EditableEntry) => {
    const { name, isDefault: wasInUse } = entry.connection;
    const confirmed = await confirm({
      title: `Delete ${name}?`,
      description: (
        <>
          {entry.router ? (
            <p>
              {PRODUCT_NAME} revokes its access in Open LLM Router and removes the connection; your Open LLM Router account stays. Chats that chose its models
              must choose another. This cannot be undone.
            </p>
          ) : isYourAgents(entry) ? (
            <p>It has no connected agents right now, so it is removed. The next computer of yours with a signed-in agent adds it again.</p>
          ) : (
            <p>The {providerLabel(entry.type)} connection and its saved credentials are removed. This cannot be undone.</p>
          )}
          {wasInUse ? (
            <p className="font-medium text-foreground">It holds your default model: another enabled connection becomes the default, or chats have no model until you add one.</p>
          ) : null}
        </>
      ),
      confirmLabel: "Delete",
      destructive: true,
    });
    if (!confirmed) return;
    try {
      await deleteConnection.mutateAsync({ params: { provider: entry.type, connectionId: entry.connection.id } });
      await (entry.router ? refreshRouterQueries() : refreshAiProviderQueries());
      toast(`Deleted ${name}`, wasInUse ? { description: "Check which model is the default now." } : {});
    } catch (error) {
      toast.error(`Could not delete ${name}`, apiErrorMessage(error, "Failed to delete connection"));
    }
  };

  const edit = (entry: EditableEntry) => {
    switch (entry.type) {
      case "bedrock":
        setSheet({ kind: "bedrock", connection: entry.connection, fromChooser: false });
        return;
      case "openai_compatible":
        setSheet({ kind: "api", target: { mode: "edit", provider: entry.type, connection: entry.connection }, fromChooser: false });
        return;
      default:
        setSheet({ kind: "api", target: { mode: "edit", provider: entry.type, connection: entry.connection }, fromChooser: false });
    }
  };

  const renderMenu = (entry: ConnectionEntry) => {
    const items: RowMenuItem[] = [];
    if (entry.router) {
      if (entry.router.available) {
        items.push({ label: "Open LLM Router…", icon: Route, onSelect: () => setRouterSheet({ kind: "connection", connectionId: entry.connection.id }) });
      }
      items.push({ label: "Rename", icon: TextCursorInput, onSelect: () => setSheet({ kind: "rename", entry }) });
      items.push({ label: "Delete", icon: Trash2, destructive: true, separated: true, onSelect: () => void remove(entry) });
      return <RowMenu label={`Actions for ${entry.connection.name}`} items={items} />;
    }
    if (isYourAgents(entry)) {
      items.push({ label: "Models and efforts…", icon: SlidersHorizontal, onSelect: () => setAgentsSheetId(entry.connection.id) });
      items.push({ label: "Manage in Settings → Your agents", icon: Bot, onSelect: () => void navigate({ to: APP_ROUTE_PATHS.settingsAgents }) });
      items.push({ label: "Rename", icon: TextCursorInput, onSelect: () => setSheet({ kind: "rename", entry }) });
      if (!connectionModels(entry).length) items.push({ label: "Delete", icon: Trash2, destructive: true, separated: true, onSelect: () => void remove(entry) });
      return <RowMenu label={`Actions for ${entry.connection.name}`} items={items} />;
    }
    items.push({ label: "Edit", icon: Pencil, onSelect: () => edit(entry) });
    if (entry.type === "bedrock") items.push({ label: "Rename", icon: TextCursorInput, onSelect: () => setSheet({ kind: "rename", entry }) });
    if (entry.type === "openai_compatible") {
      const source = entry.connection;
      items.push({
        label: "Clone",
        icon: Copy,
        onSelect: () => setSheet({ kind: "api", target: { mode: "create", provider: "openai_compatible", source }, fromChooser: false }),
      });
    }
    items.push({ label: "Delete", icon: Trash2, destructive: true, separated: true, onSelect: () => void remove(entry) });
    return <RowMenu label={`Actions for ${entry.connection.name}`} items={items} />;
  };

  const loading = settingsQuery.isLoading || routerQuery.isLoading;
  const loadError = settingsQuery.error ?? routerQuery.error;
  const settingDefaultKey = pendingDefault ? `${pendingDefault.entry.key}:${pendingDefault.modelId}` : null;

  return (
    <SettingsPage
      title="Models"
      description={
        router && !router.configured
          ? "Choose which models appear in your chats and agents across your connected CLI agents and API providers, pick your default model, and configure cost parameters."
          : "Choose which models appear in your chats and agents across your connected CLI agents, Open LLM Router, and API providers, pick your default model, and configure cost parameters."
      }
      docs={{ page: "index", anchor: "ai-connections" }}
      actions={
        <>
          <Button asChild variant="outline" size="sm" className={TOUCH_BUTTON}>
            <Link to={APP_ROUTE_PATHS.usage}>
              <BarChart3 aria-hidden />
              View usage
            </Link>
          </Button>
          <Button type="button" variant="outline" size="sm" className={TOUCH_BUTTON} onClick={() => openPriceModal()}>
            <SlidersHorizontal aria-hidden />
            Cost parameters
          </Button>
        </>
      }
    >
      {loading ? (
        <SettingsSection id="connections" title="Models and providers">
          <LoadingState label="Loading models and connections…" />
        </SettingsSection>
      ) : !settings || !router ? (
        <SettingsSection id="connections" title="Models and providers">
          <ErrorState
            message={loadError ? apiErrorMessage(loadError, "Could not load your AI connections.") : "Could not load your AI connections."}
            onRetry={() => void Promise.all([settingsQuery.refetch(), routerQuery.refetch()])}
          />
        </SettingsSection>
      ) : (
        <>
          <SettingsSection
            id="default-model"
            title="Default model"
            description="What new chats and agents run on when no model is named."
          >
            <DefaultModelField
              entries={entries}
              defaultSelection={defaultSelection}
              pendingChoice={pendingDefault}
              onChange={(entry, modelId) => void chooseDefaultModel(entry, modelId)}
            />
          </SettingsSection>

          <SettingsSection
            id="connections"
            title="Models and providers"
            description="Turn individual models on or off for the chat model menu and agents. Connect CLI agents in Settings → Your agents, or add API keys and endpoints here."
            actions={
              <Button type="button" className={TOUCH_BUTTON} onClick={() => add()}>
                <Plus aria-hidden />
                Add connection
              </Button>
            }
          >
            <div className="min-w-0 space-y-3">
              {configured && callbackResult ? (
                <Notice>
                  <p className="min-w-0 flex-1">{ROUTER_RESULT_TEXT[callbackResult]}</p>
                  <Button type="button" variant="ghost" size="sm" className={TOUCH_BUTTON} onClick={() => setCallbackResult(null)}>
                    Dismiss
                  </Button>
                </Notice>
              ) : null}
              {configured && flowGone ? (
                <Notice>
                  <p className="min-w-0 flex-1">That Open LLM Router preview was finished, cancelled or expired. Connect again from Add connection if you still need it.</p>
                  <Button type="button" variant="ghost" size="sm" className={TOUCH_BUTTON} onClick={() => setFlowGone(false)}>
                    Dismiss
                  </Button>
                </Notice>
              ) : null}
              {waiting.map((flow) => (
                <Notice key={flow.flowId} tone="info">
                  <StatusBadge tone="info">Preview</StatusBadge>
                  <p className="min-w-0 flex-1 [overflow-wrap:anywhere]">Open LLM Router is waiting for you to finish or cancel connecting it.</p>
                  <Button
                    type="button"
                    size="sm"
                    className={TOUCH_BUTTON}
                    onClick={() => (inDesktop ? void routerPreviewInBrowser(flow.flowId) : setRouterSheet({ kind: "preview", flowId: flow.flowId }))}
                  >
                    {inDesktop ? <ExternalLink aria-hidden /> : null}
                    Review
                  </Button>
                </Notice>
              ))}

              {entries.length ? (
                <ConnectionModelsList
                  entries={entries}
                  defaultSelection={defaultSelection}
                  enablingConnectionKey={enablingConnectionKey}
                  togglingModelKey={togglingModelKey}
                  settingDefaultKey={settingDefaultKey}
                  onToggleConnection={(entry, enabled) => void toggleConnectionEnabled(entry, enabled)}
                  onToggleModel={(entry, model, enabled) => void toggleModelEnabled(entry, model, enabled)}
                  onSetDefaultModel={(entry, model) => void chooseDefaultModel(entry, model.modelId)}
                  renderMenu={renderMenu}
                  pricesByModelId={pricesByModelId}
                  onEditModelPrice={(modelId) => openPriceModal({ initialSearch: modelId })}
                  onEditConnectionPrices={(connectionName, unpricedOnly) =>
                    openPriceModal({ initialConnection: connectionName, initialUnpricedOnly: unpricedOnly })
                  }
                />
              ) : (
                <EmptyState>
                  No providers yet. Add an Anthropic or OpenAI API key, AWS Bedrock, an OpenAI-compatible endpoint{configured ? ", Open LLM Router" : ""}, or connect CLI
                  agents in{" "}
                  <Link to={APP_ROUTE_PATHS.settingsAgents} className="font-medium text-primary underline-offset-4 hover:underline">
                    Settings → Your agents
                  </Link>
                  .
                </EmptyState>
              )}

              {!hasYourAgents && entries.length ? (
                <p className="text-xs text-muted-foreground">
                  Want to use Claude Code, Codex or Antigravity from your own computer?{" "}
                  <Link to={APP_ROUTE_PATHS.settingsAgents} className="font-medium text-primary underline-offset-4 hover:underline">
                    Connect a computer in Settings → Your agents
                  </Link>
                  .
                </p>
              ) : null}

              {configured && router.pendingRevocations ? (
                <p className="text-sm text-muted-foreground">
                  {PRODUCT_NAME} still has to revoke {router.pendingRevocations === 1 ? "the access of one" : `the access of ${router.pendingRevocations}`} deleted Open LLM Router{" "}
                  {router.pendingRevocations === 1 ? "connection or cancelled preview" : "connections or cancelled previews"}; it tries again every minute.
                </p>
              ) : null}

              <MoreDetails summary="About models and connections">
                <p>
                  Each connection offers its models by their own IDs, each with the reasoning efforts it accepts, such as Low to Max, and the effort it runs at by
                  default. Turn individual models on or off to control what the chat model menu and agents can choose; existing chats keep running on their current
                  model even if you hide it. <DocsLink page="index" anchor="models-and-efforts">About models and efforts</DocsLink>
                </p>
                <p>
                  A model&apos;s default effort is what chats, agents and schedules that name it without an effort run it at. It is the provider&apos;s unless you choose
                  another in its connection
                  {configured || hasYourAgents
                    ? `: Edit${configured ? ", or Open LLM Router… for an Open LLM Router connection" : ""}${hasYourAgents ? ", or Models and efforts… for Your agents" : ""}`
                    : "'s Edit"}
                  .
                </p>
                <p>
                  Model IDs are unique across your connections, so a model is always named the same way. A key&apos;s model renamed to free its ID keeps sending its own
                  ID to its provider.
                </p>
                {configured ? (
                  <p>
                    An Open LLM Router connection imports the models your Open LLM Router account offers, with their efforts; that account is managed in Open LLM
                    Router. Its menu refreshes, disconnects or reconnects it.{" "}
                    <DocsLink page="platform/open-llm-router">About Open LLM Router</DocsLink>
                  </p>
                ) : null}
                {hasYourAgents ? (
                  <p>
                    Your agents offers the coding agents signed in on your own computers, such as Claude Code, Codex or Antigravity: {PRODUCT_NAME} keeps its models as
                    your computers connect in Settings → Your agents, and you choose which ones to use here.{" "}
                    <DocsLink page="platform/your-agents">About Your agents</DocsLink>
                  </p>
                ) : null}
                <p>A project or branch can have a different default connection and model, chosen in its own settings.</p>
                <p>Saved API keys are encrypted and not shown again. Saved OpenAI-compatible header values can be revealed in the connection&apos;s form.</p>
              </MoreDetails>
            </div>
          </SettingsSection>
        </>
      )}

      <ConnectionSheets sheet={sheet} onChange={setSheet} onSaved={handleSaved} router={configured ? { routerUrl: router?.routerUrl ?? null } : undefined} />
      {configured && previewFlow ? (
        <RouterPreviewSheet key={previewFlow.flowId} flow={previewFlow} entries={entries} onClose={() => setRouterSheet(null)} />
      ) : null}
      {sheetEntry?.router ? (
        <RouterConnectionSheet
          key={sheetEntry.key}
          entry={sheetEntry}
          router={sheetEntry.router}
          entries={entries}
          action={routerSheet?.kind === "connection" ? routerSheet.action : undefined}
          onClose={() => setRouterSheet(null)}
          onRename={() => {
            setRouterSheet(null);
            setSheet({ kind: "rename", entry: sheetEntry });
          }}
          onDelete={() => {
            setRouterSheet(null);
            void remove(sheetEntry);
          }}
        />
      ) : null}
      {agentsEntry ? (
        <YourAgentsConnectionSheet
          key={agentsEntry.key}
          entry={agentsEntry}
          onClose={() => setAgentsSheetId(null)}
          onRename={() => {
            setAgentsSheetId(null);
            setSheet({ kind: "rename", entry: agentsEntry });
          }}
          onDelete={() => {
            setAgentsSheetId(null);
            void remove(agentsEntry);
          }}
        />
      ) : null}
      <ModelCostParametersDialog
        open={priceModal.open}
        onOpenChange={(open) => setPriceModal((prev) => ({ ...prev, open }))}
        initialSearch={priceModal.initialSearch}
        initialConnection={priceModal.initialConnection}
        initialUnpricedOnly={priceModal.initialUnpricedOnly}
      />
      {dialog}
    </SettingsPage>
  );
}
