import { api, queryClient } from "@/api/client";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { cn } from "@/lib/utils";
import { Loader2 } from "lucide-react";
import { TOUCH_BUTTON, TOUCH_SWITCH } from "@/app/settings/settings-ui";
import { toast } from "@/components/ui/toast";
import { useEffect, useMemo, useState } from "react";
import { apiErrorMessage } from "@/api/api-error";
import { effortSummary, modelLabel, type CatalogModel } from "../../../shared/model-catalog";

type AIProvider = "anthropic_api_key" | "openai_api_key" | "bedrock" | "openai_compatible";
type ConnectionProvider = AIProvider;
type ProviderSource = "account" | "project" | "branch";

type Connection = {
  id: string;
  name: string;
  isDefault: boolean;
  enabled: boolean;
  masked?: string;
  region?: string;
  baseUrl?: string;
  /** Its models; left out when they can't be read. */
  modelCatalog?: { models: CatalogModel[] };
  modelCatalogUnreadable?: boolean;
};

type AiProviderSettings = {
  provider: AIProvider | null;
  activeConnectionIds: Partial<Record<ConnectionProvider, string>>;
  /** The account's default model; null: its default connection's first model. */
  defaultModelId?: string | null;
  connections: Record<ConnectionProvider, Connection[]>;
};

type AiProviderOverride = {
  provider: AIProvider;
  activeConnectionIds: Partial<Record<ConnectionProvider, string>>;
  /** The override's default model; null: its connection's first model. */
  defaultModelId?: string | null;
};

type OverridePayload = {
  provider: AIProvider | null;
  providerSource: ProviderSource;
  accountProvider: AIProvider | null;
  projectOverride: AiProviderOverride | null;
  branchOverride?: AiProviderOverride | null;
  effectiveOverride: AiProviderOverride | null;
};

interface AiProviderOverridePanelProps {
  scope: "project" | "branch";
  projectId: string;
  branchName?: string;
  framed?: boolean;
}

const PROVIDER_LABELS: Record<AIProvider, string> = {
  anthropic_api_key: "Anthropic API key",
  openai_api_key: "OpenAI API key",
  bedrock: "AWS Bedrock",
  openai_compatible: "OpenAI-compatible",
};

function isConnectionProvider(provider: AIProvider | "" | null): provider is ConnectionProvider {
  return provider === "anthropic_api_key" || provider === "openai_api_key" || provider === "bedrock" || provider === "openai_compatible";
}

function connectionDetail(connection: Connection): string | null {
  return connection.masked ?? connection.region ?? connection.baseUrl ?? null;
}

/** A connection's model a scope runs on: the named one when it is offered, else the first. */
function scopeModel(connection: Connection | undefined, modelId: string | null | undefined): CatalogModel | undefined {
  const models = connection?.modelCatalog?.models ?? [];
  return models.find((model) => model.modelId === modelId) ?? models[0];
}

function ProviderChainItem({ label, provider }: { label: string; provider: AIProvider | null }) {
  return (
    <div className="min-w-0 space-y-0.5">
      <p className="text-[11px] uppercase text-muted-foreground">{label}</p>
      <p className="text-sm font-medium">{provider ? PROVIDER_LABELS[provider] : "Not set"}</p>
    </div>
  );
}

export function AiProviderOverridePanel({ scope, projectId, branchName, framed = true }: AiProviderOverridePanelProps) {
  const [enabled, setEnabled] = useState(false);
  const [selectedProvider, setSelectedProvider] = useState<AIProvider | "">("");
  const [selectedConnectionId, setSelectedConnectionId] = useState("");
  // The override's default model; empty: its connection's first model.
  const [selectedModelId, setSelectedModelId] = useState("");
  const [error, setError] = useState<string | null>(null);

  const settingsQuery = api.getAiProviderSettings.useQuery({
    queryKey: ["getAiProviderSettings"],
    queryData: {},
  });

  const projectOverrideQuery = api.getProjectAiProviderOverride.useQuery({
    queryKey: ["getProjectAiProviderOverride", projectId],
    queryData: { params: { projectId } },
    enabled: scope === "project" && Boolean(projectId),
  });

  const branchOverrideQuery = api.getBranchAiProviderOverride.useQuery({
    queryKey: ["getBranchAiProviderOverride", projectId, branchName ?? ""],
    queryData: { params: { projectId, branchName: branchName ?? "" } },
    enabled: scope === "branch" && Boolean(projectId && branchName),
  });

  const setProjectOverrideMutation = api.setProjectAiProviderOverride.useMutation();
  const clearProjectOverrideMutation = api.clearProjectAiProviderOverride.useMutation();
  const setBranchOverrideMutation = api.setBranchAiProviderOverride.useMutation();
  const clearBranchOverrideMutation = api.clearBranchAiProviderOverride.useMutation();

  const settings = settingsQuery.data?.status === 200 ? (settingsQuery.data.payload as AiProviderSettings) : null;
  const overridePayload =
    scope === "branch"
      ? branchOverrideQuery.data?.status === 200
        ? (branchOverrideQuery.data.payload as OverridePayload)
        : null
      : projectOverrideQuery.data?.status === 200
        ? (projectOverrideQuery.data.payload as OverridePayload)
        : null;

  const directOverride = scope === "branch" ? (overridePayload?.branchOverride ?? null) : (overridePayload?.projectOverride ?? null);
  const effectiveProvider = overridePayload?.provider ?? settings?.provider ?? null;
  const effectiveSource = overridePayload?.providerSource ?? "account";
  const isLoading = settingsQuery.isLoading || (scope === "branch" ? branchOverrideQuery.isLoading : projectOverrideQuery.isLoading);
  const isSaving =
    setProjectOverrideMutation.isPending ||
    clearProjectOverrideMutation.isPending ||
    setBranchOverrideMutation.isPending ||
    clearBranchOverrideMutation.isPending;

  const connectionOptions = useMemo(() => {
    if (!settings || !isConnectionProvider(selectedProvider)) {
      return [];
    }
    return settings.connections[selectedProvider] ?? [];
  }, [selectedProvider, settings]);

  useEffect(() => {
    const nextOverride = directOverride;
    setEnabled(Boolean(nextOverride));
    const nextProvider = nextOverride?.provider ?? effectiveProvider;
    setSelectedProvider(nextProvider ?? "");
    if (isConnectionProvider(nextProvider)) {
      setSelectedConnectionId(nextOverride?.activeConnectionIds[nextProvider] ?? settings?.activeConnectionIds[nextProvider] ?? "");
    } else {
      setSelectedConnectionId("");
    }
    setSelectedModelId(nextOverride?.defaultModelId ?? "");
  }, [directOverride, effectiveProvider, settings]);

  const invalidate = async () => {
    await Promise.all([
      queryClient.invalidateQueries({ queryKey: ["getProjectAiProviderOverride", projectId] }),
      queryClient.invalidateQueries({ queryKey: ["getBranchAiProviderOverride", projectId] }),
      queryClient.invalidateQueries({ queryKey: ["getModelProviders"] }),
      queryClient.invalidateQueries({ queryKey: ["getChatSession"] }),
    ]);
  };

  const handleSave = async () => {
    setError(null);
    try {
      if (!enabled) {
        if (scope === "branch" && branchName) {
          await clearBranchOverrideMutation.mutateAsync({ params: { projectId, branchName } });
        } else {
          await clearProjectOverrideMutation.mutateAsync({ params: { projectId } });
        }
        await invalidate();
        toast("Provider override cleared");
        return;
      }

      if (!selectedProvider) {
        setError("Select an AI provider before saving this override.");
        return;
      }

      const connectionId = isConnectionProvider(selectedProvider) ? selectedConnectionId || undefined : undefined;
      const model = selectedModelId || null;
      if (scope === "branch" && branchName) {
        await setBranchOverrideMutation.mutateAsync({
          params: { projectId, branchName },
          body: { provider: selectedProvider, connectionId, model },
        });
      } else {
        await setProjectOverrideMutation.mutateAsync({
          params: { projectId },
          body: { provider: selectedProvider, connectionId, model },
        });
      }
      await invalidate();
      toast("Provider override saved");
    } catch (saveError) {
      setError(apiErrorMessage(saveError, "Failed to save AI provider override"));
    }
  };

  const savedProvider = directOverride?.provider ?? effectiveProvider;
  const savedConnectionId = savedProvider
    ? (directOverride?.activeConnectionIds[savedProvider] ?? settings?.activeConnectionIds[savedProvider] ?? "")
    : "";
  const savedModelId = directOverride?.defaultModelId ?? "";
  const hasChanges =
    enabled !== Boolean(directOverride) ||
    (enabled && (selectedProvider !== savedProvider || selectedConnectionId !== savedConnectionId || selectedModelId !== savedModelId));
  const selectedConnection = connectionOptions.find((connection) => connection.id === selectedConnectionId);
  // The connection the override runs on: the chosen one, else the account's active connection of the type.
  const overrideConnection =
    selectedConnection ?? (isConnectionProvider(selectedProvider) ? connectionOptions.find((connection) => connection.id === settings?.activeConnectionIds[selectedProvider]) : undefined);
  const overrideModels = overrideConnection?.modelCatalog?.models ?? [];
  // What the scope runs on now: the effective override's connection and model, else the account's.
  const effectiveConnection = (() => {
    if (!settings || !effectiveProvider) return undefined;
    const override = overridePayload?.effectiveOverride ?? null;
    const connectionId = override?.activeConnectionIds[effectiveProvider] ?? settings.activeConnectionIds[effectiveProvider];
    return settings.connections[effectiveProvider]?.find((connection) => connection.id === connectionId);
  })();
  const effectiveModel = scopeModel(
    effectiveConnection,
    effectiveSource === "account" ? settings?.defaultModelId : (overridePayload?.effectiveOverride?.defaultModelId ?? null),
  );
  const effectiveProviderLabel = effectiveProvider ? PROVIDER_LABELS[effectiveProvider] : "no provider";
  const currentText = effectiveConnection
    ? `${effectiveModel ? `${modelLabel(effectiveModel)} on ` : ""}${effectiveConnection.name} (${effectiveProviderLabel})`
    : effectiveProviderLabel;
  const loadError = settingsQuery.error ?? (scope === "branch" ? branchOverrideQuery.error : projectOverrideQuery.error);
  const inheritedLabel =
    effectiveSource === "branch" ? "branch override" : effectiveSource === "project" ? "project override" : "account default";

  if (isLoading) {
    return (
      <div className={cn("flex items-center justify-center p-6", framed && "rounded-md border bg-muted/30")}>
        <Loader2 className="h-5 w-5 animate-spin text-muted-foreground" />
      </div>
    );
  }

  if (loadError) {
    return (
      <div role="alert" className="min-w-0 space-y-3 [overflow-wrap:anywhere]">
        <p className="text-sm text-destructive">{apiErrorMessage(loadError, "Could not load provider settings.")}</p>
        <Button
          variant="outline"
          className={TOUCH_BUTTON}
          onClick={() => {
            void settingsQuery.refetch();
            void (scope === "branch" ? branchOverrideQuery.refetch() : projectOverrideQuery.refetch());
          }}
        >
          Retry
        </Button>
      </div>
    );
  }

  return (
    // Its own width arranges it: the Settings view beside a chat is narrower than a page.
    <div className={cn("@container min-w-0 space-y-4 [overflow-wrap:anywhere]", framed && "rounded-md border bg-muted/30 p-4")}>
      <div className="flex min-w-0 items-center justify-between gap-4">
        <div className="min-w-0 space-y-1">
          <Label htmlFor={`${scope}-provider-override`} className="text-sm font-medium">
            Use a {scope} override
          </Label>
          <p id={`${scope}-provider-help`} className="text-sm text-muted-foreground">
            Currently using {currentText} via {inheritedLabel}.
          </p>
        </div>
        <Switch
          id={`${scope}-provider-override`}
          className={TOUCH_SWITCH}
          aria-describedby={`${scope}-provider-help`}
          checked={enabled}
          onCheckedChange={setEnabled}
          disabled={isSaving}
        />
      </div>

      {overridePayload ? (
        <div className={cn("grid min-w-0 gap-3 border-t pt-3", scope === "branch" ? "@min-[40rem]:grid-cols-3" : "@min-[40rem]:grid-cols-2")}>
          <ProviderChainItem label="Account default" provider={overridePayload.accountProvider} />
          {scope === "branch" ? (
            <ProviderChainItem label="Project override" provider={overridePayload.projectOverride?.provider ?? null} />
          ) : null}
          <ProviderChainItem
            label={scope === "branch" ? "Branch override" : "Project override"}
            provider={directOverride?.provider ?? null}
          />
        </div>
      ) : null}

      {enabled ? (
        <div className="grid min-w-0 gap-4 @min-[40rem]:grid-cols-2">
          <div className="min-w-0 space-y-2">
            <Label htmlFor={`${scope}-provider`}>Provider</Label>
            <select
              id={`${scope}-provider`}
              className="h-11 w-full min-w-0 max-w-full rounded-md border bg-background px-2 text-base md:h-9 md:text-sm"
              value={selectedProvider}
              disabled={isSaving}
              onChange={(event) => {
                const provider = event.target.value as AIProvider;
                setSelectedProvider(provider);
                setSelectedConnectionId(settings?.activeConnectionIds[provider] ?? "");
                setSelectedModelId("");
              }}
            >
              <option value="" disabled>
                Select a provider
              </option>
              {(Object.keys(PROVIDER_LABELS) as AIProvider[]).map((provider) => (
                <option key={provider} value={provider}>
                  {PROVIDER_LABELS[provider]}
                </option>
              ))}
            </select>
          </div>

          {isConnectionProvider(selectedProvider) ? (
            <div className="min-w-0 space-y-2">
              <Label htmlFor={`${scope}-connection`}>Connection</Label>
              <select
                id={`${scope}-connection`}
                className="h-11 w-full min-w-0 max-w-full rounded-md border bg-background px-2 text-base md:h-9 md:text-sm"
                value={selectedConnectionId}
                disabled={isSaving}
                onChange={(event) => {
                  setSelectedConnectionId(event.target.value);
                  setSelectedModelId("");
                }}
              >
                <option value="">Use account active connection</option>
                {connectionOptions.map((connection) => (
                  <option key={connection.id} value={connection.id}>
                    {connection.name}
                  </option>
                ))}
              </select>
              {selectedConnection ? (
                <p className="text-xs text-muted-foreground">
                  {selectedConnection.name}
                  {connectionDetail(selectedConnection) ? ` · ${connectionDetail(selectedConnection)}` : ""}
                </p>
              ) : null}
              {connectionOptions.length === 0 ? (
                <p className="text-xs text-muted-foreground">Create this provider connection in account settings first.</p>
              ) : null}
            </div>
          ) : null}

          {isConnectionProvider(selectedProvider) && overrideConnection ? (
            <div className="min-w-0 space-y-2 @min-[40rem]:col-span-2">
              <Label htmlFor={`${scope}-model`}>Default model</Label>
              <select
                id={`${scope}-model`}
                className="h-11 w-full min-w-0 max-w-full rounded-md border bg-background px-2 text-base md:h-9 md:text-sm"
                value={selectedModelId}
                disabled={isSaving || !overrideModels.length}
                aria-describedby={`${scope}-model-help`}
                onChange={(event) => setSelectedModelId(event.target.value)}
              >
                <option value="">First model{overrideModels[0] ? ` (${modelLabel(overrideModels[0])})` : ""}</option>
                {overrideModels.map((model) => (
                  <option key={model.modelId} value={model.modelId}>
                    {modelLabel(model)} ({effortSummary(model.efforts)})
                  </option>
                ))}
                {selectedModelId && !overrideModels.some((model) => model.modelId === selectedModelId) ? (
                  <option value={selectedModelId}>{selectedModelId} (not offered: runs the first model)</option>
                ) : null}
              </select>
              <p id={`${scope}-model-help`} className="text-xs text-muted-foreground">
                {overrideConnection.modelCatalogUnreadable
                  ? `${overrideConnection.name}'s models need saving before they can be chosen: edit it in Settings → Models.`
                  : `What chats and agents in this ${scope} run on when they choose no model; a model with efforts runs at its default one.`}
              </p>
            </div>
          ) : null}
        </div>
      ) : (
        <p className="text-sm text-muted-foreground">
          {scope === "branch"
            ? "This branch inherits the project override when present, otherwise your account default."
            : "This project inherits your account default."}
        </p>
      )}

      {error ? (
        <p role="alert" className="text-sm text-destructive">
          {error}
        </p>
      ) : null}

      {hasChanges || isSaving ? (
        <div className="flex flex-wrap items-center justify-end gap-3">
          {hasChanges ? (
            <p role="status" className="text-xs text-muted-foreground">
              Unsaved changes
            </p>
          ) : null}
          <Button
            className={cn(TOUCH_BUTTON, "w-full @min-[40rem]:w-auto")}
            onClick={handleSave}
            disabled={
              isSaving ||
              !hasChanges ||
              (enabled && (!selectedProvider || (isConnectionProvider(selectedProvider) && connectionOptions.length === 0)))
            }
          >
            {isSaving ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : null}
            Save provider
          </Button>
        </div>
      ) : null}
    </div>
  );
}
