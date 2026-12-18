/**
 * Provider connections and per-model toggles on Settings → Models: each
 * connection renders as a card with its models directly listed underneath, so
 * users can enable or disable individual models across Your agents (CLI
 * agents), Open LLM Router, and API / Bedrock connections, or promote any
 * enabled model to the account default in one click.
 */
import { useMemo, useState, type ReactNode } from "react";
import { Link } from "@richie-router/react";
import { Check, ChevronDown, ChevronUp, DollarSign, Loader2, Search } from "lucide-react";
import { APP_ROUTE_PATHS } from "@/app/route-paths";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Switch } from "@/components/ui/switch";
import { ModelMakerMark } from "@/app/components/ModelMakerMark";
import { cn } from "@/lib/utils";
import { MODEL_EFFORT_LABELS } from "@ricsam/r5d-api/model-efforts";
import { effortSummary, modelEffortFor, modelLabel, type CatalogModel } from "../../../../shared/model-catalog";
import { formatCompactRateSummary } from "../../../../shared/model-pricing";
import type { ModelPriceEntry } from "../../../../shared/token-usage";
import { EmptyState, StatusBadge, TOUCH_BUTTON, TOUCH_SWITCH } from "../settings-ui";
import {
  connectionDetail,
  connectionEnabledModels,
  connectionKindLabel,
  connectionMakers,
  connectionModelMaker,
  connectionModels,
  isConnectionModelEnabled,
  isYourAgents,
  routerStatus,
  type ConnectionEntry,
} from "./connections";

const ENABLED_INITIAL_MODELS = 8;
const DISABLED_INITIAL_MODELS = 4;
const SEARCH_CONNECTION_THRESHOLD = 6;
const SEARCH_MODEL_THRESHOLD = 12;

function modelEffortText(model: CatalogModel): string {
  if (!model.efforts.length) return "No effort setting";
  const resolved = modelEffortFor(model, undefined);
  const def = "effort" in resolved && resolved.effort ? MODEL_EFFORT_LABELS[resolved.effort] : null;
  return def ? `${effortSummary(model.efforts)} · default ${def}` : effortSummary(model.efforts);
}

function ConnectionCard({
  entry,
  defaultSelection,
  needle,
  enablingConnection,
  togglingModelKey,
  settingDefaultKey,
  onToggleConnection,
  onToggleModel,
  onSetDefaultModel,
  menu,
  pricesByModelId,
  onEditModelPrice,
  onEditConnectionPrices,
}: {
  entry: ConnectionEntry;
  defaultSelection: { entry: ConnectionEntry; model: CatalogModel } | null;
  needle: string;
  enablingConnection: boolean;
  togglingModelKey: string | null;
  settingDefaultKey: string | null;
  onToggleConnection: (enabled: boolean) => void;
  onToggleModel: (model: CatalogModel, enabled: boolean) => void;
  onSetDefaultModel: (model: CatalogModel) => void;
  menu: ReactNode;
  pricesByModelId?: ReadonlyMap<string, ModelPriceEntry>;
  onEditModelPrice?: (modelId: string) => void;
  onEditConnectionPrices?: (connectionName: string, unpricedOnly?: boolean) => void;
}) {
  const { connection } = entry;
  const models = connectionModels(entry);
  const enabledModels = connectionEnabledModels(entry, defaultSelection);
  const connectionActive = (connection.isDefault || connection.enabled) && (models.length === 0 || enabledModels.length > 0);
  const detail = connectionDetail(entry, defaultSelection);
  const makers = connectionMakers(entry);
  const status = entry.router ? routerStatus(entry.router) : null;
  const duplicates = entry.duplicates ?? [];
  const unavailable = !!entry.router && !entry.router.available;
  const [expanded, setExpanded] = useState(false);

  const visibleModels = useMemo(() => {
    if (!needle) return models;
    const connectionMatches = [connection.name, connectionKindLabel(entry), detail.spoken].join(" ").toLowerCase().includes(needle);
    if (connectionMatches) return models;
    return models.filter((model) => [modelLabel(model), model.modelId, model.description ?? ""].join(" ").toLowerCase().includes(needle));
  }, [models, needle, connection.name, entry, detail.spoken]);

  const limit = connectionActive ? ENABLED_INITIAL_MODELS : DISABLED_INITIAL_MODELS;
  const shown = expanded || !!needle ? visibleModels : visibleModels.slice(0, limit);
  const hiddenCount = visibleModels.length - shown.length;

  const connPricingSummary = useMemo(() => {
    if (!pricesByModelId || !models.length) return null;
    let presetCount = 0;
    let customCount = 0;
    let unpricedCount = 0;
    let zeroCount = 0;
    for (const m of models) {
      const p = pricesByModelId.get(m.modelId);
      if (!p) continue;
      if (p.source === "unpriced") unpricedCount++;
      else if (p.source === "custom") customCount++;
      else if (p.source === "subscription_zero") zeroCount++;
      else presetCount++;
    }
    return { presetCount, customCount, unpricedCount, zeroCount };
  }, [pricesByModelId, models]);

  return (
    <article className="min-w-0 overflow-hidden rounded-lg border bg-card">
      <div className={cn("flex min-w-0 items-center gap-2 py-3 pl-4 pr-1.5", !connectionActive && "text-muted-foreground")}>
        <div className="min-w-0 flex-1">
          <div className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1">
            <h3 className="min-w-0 max-w-full truncate text-sm font-semibold">{connection.name}</h3>
            <StatusBadge>{connectionKindLabel(entry)}</StatusBadge>
            {connection.isDefault ? <StatusBadge tone="ok">Default</StatusBadge> : null}
            {connPricingSummary && connPricingSummary.unpricedCount === 0 && connPricingSummary.customCount === 0 && (connPricingSummary.presetCount > 0 || connPricingSummary.zeroCount > 0) ? (
              <StatusBadge tone="ok">
                <Check aria-hidden className="mr-0.5 size-3" />
                {connPricingSummary.zeroCount > 0 && connPricingSummary.presetCount === 0 ? "$0 subscription" : "Pricing preset"}
              </StatusBadge>
            ) : null}
            {status ? <StatusBadge tone={status.tone}>{status.label}</StatusBadge> : null}
            {duplicates.length ? (
              <StatusBadge tone="warn" title={duplicates.map((duplicate) => `${duplicate.modelId} is on ${duplicate.others.join(" and ")} too`).join("; ")}>
                Duplicate model IDs
              </StatusBadge>
            ) : null}
            {connection.modelCatalogUnreadable && !isYourAgents(entry) ? (
              <StatusBadge tone="warn" title="Its models were saved before models had efforts and can't be read until they are saved again: edit it to add them.">
                Models need saving
              </StatusBadge>
            ) : null}
          </div>
          <div className="mt-0.5 flex min-w-0 flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-muted-foreground">
            <span className="min-w-0 truncate">{detail.text}</span>
            {makers.length ? (
              <span className="flex shrink-0 items-center gap-1">
                {makers.map((maker) => (
                  <ModelMakerMark key={maker} maker={maker} className="size-3" />
                ))}
              </span>
            ) : null}
            {isYourAgents(entry) ? (
              <>
                <span aria-hidden className="text-muted-foreground/60">
                  ·
                </span>
                <Link
                  to={APP_ROUTE_PATHS.settingsAgents}
                  className="font-medium text-primary underline-offset-4 hover:underline focus-visible:underline"
                >
                  Manage in Settings → Your agents
                </Link>
              </>
            ) : null}
          </div>
        </div>
        {onEditConnectionPrices && models.length > 0 ? (
          connPricingSummary && connPricingSummary.unpricedCount > 0 ? (
            <Button
              type="button"
              variant="outline"
              size="sm"
              className="hidden h-7 shrink-0 border-amber-500/35 bg-amber-500/10 px-2.5 text-xs text-amber-700 hover:bg-amber-500/20 dark:text-amber-300 sm:inline-flex"
              onClick={() => onEditConnectionPrices(connection.name, true)}
            >
              Set price
            </Button>
          ) : (
            <Button
              type="button"
              variant="outline"
              size="sm"
              className="hidden h-7 shrink-0 gap-1 px-2.5 text-xs text-muted-foreground hover:text-foreground sm:inline-flex"
              onClick={() => onEditConnectionPrices(connection.name, false)}
            >
              <DollarSign aria-hidden className="size-3" />
              Rates
            </Button>
          )
        ) : null}
        <span
          className="flex shrink-0 items-center px-1.5"
          title={
            unavailable
              ? "Open LLM Router isn't configured on this installation"
              : connection.isDefault
                ? "Contains your default model — choose another default model above first"
                : connectionActive
                  ? "Offered in chats and to agents"
                  : "Not offered in chats or to agents"
          }
        >
          {enablingConnection ? <Loader2 aria-hidden className="mr-1.5 size-3.5 animate-spin text-muted-foreground" /> : null}
          <Switch
            aria-label={`Enable ${connection.name}`}
            className={TOUCH_SWITCH}
            checked={connectionActive}
            disabled={connection.isDefault || enablingConnection || unavailable}
            onCheckedChange={onToggleConnection}
          />
        </span>
        {menu}
      </div>

      {duplicates.length ? (
        <p className="min-w-0 border-t bg-amber-500/5 px-4 py-2 text-xs text-amber-700 [overflow-wrap:anywhere] dark:text-amber-400">
          {duplicates
            .slice(0, 3)
            .map((duplicate) => `${duplicate.modelId} is a model of ${duplicate.others.join(" and ")} too`)
            .join("; ")}
          {duplicates.length > 3 ? `; ${duplicates.length - 3} more` : ""}. Model IDs are unique across connections now: rename it on one of them
          {entry.router ? " (this one's IDs come from Open LLM Router)" : ""}.
        </p>
      ) : null}

      {shown.length ? (
        <ul aria-label={`Models of ${connection.name}`} className="min-w-0 divide-y border-t">
          {shown.map((model) => {
            const enabled = isConnectionModelEnabled(entry, model.modelId, defaultSelection);
            const isDefaultModel = !!defaultSelection && defaultSelection.entry.key === entry.key && defaultSelection.model.modelId === model.modelId;
            const modelKey = `${entry.key}:${model.modelId}`;
            const toggling = togglingModelKey === modelKey;
            const settingDefault = settingDefaultKey === modelKey;
            const maker = connectionModelMaker(entry, model);
            const priceEntry = pricesByModelId?.get(model.modelId);
            const rateChipLabel = priceEntry
              ? priceEntry.source === "unpriced"
                ? "Unpriced · Set rate"
                : priceEntry.source === "subscription_zero"
                  ? "$0 · Subscription"
                  : priceEntry.source === "custom" && priceEntry.rate
                    ? `${formatCompactRateSummary(priceEntry.rate)} · Custom`
                    : priceEntry.rate
                      ? `${formatCompactRateSummary(priceEntry.rate)} · Preset`
                      : "Unpriced · Set rate"
              : null;
            return (
              <li key={model.modelId} className={cn("flex min-w-0 items-center gap-3 py-2.5 pl-4 pr-3", !enabled && "bg-muted/20 text-muted-foreground")}>
                <ModelMakerMark maker={maker} reserve className={cn("size-[18px] shrink-0", !enabled && "opacity-60")} />
                <div className="min-w-0 flex-1">
                  <div className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-0.5">
                    <span className={cn("min-w-0 truncate text-sm font-medium", !enabled && "text-muted-foreground")}>{modelLabel(model)}</span>
                    {isDefaultModel ? <StatusBadge tone="ok">Default</StatusBadge> : null}
                  </div>
                  <p className="mt-0.5 flex min-w-0 flex-wrap items-center gap-x-1.5 gap-y-0.5 text-xs text-muted-foreground">
                    <code className="min-w-0 break-all font-mono text-[11px]">{model.modelId}</code>
                    <span aria-hidden className="text-muted-foreground/60">
                      ·
                    </span>
                    <span>{modelEffortText(model)}</span>
                  </p>
                </div>
                <div className="flex shrink-0 items-center gap-1.5">
                  {rateChipLabel && onEditModelPrice ? (
                    <button
                      type="button"
                      onClick={() => onEditModelPrice(model.modelId)}
                      title="Edit model cost parameters (USD / 1M tokens)"
                      className={cn(
                        "hidden cursor-pointer items-center rounded-md border px-2 py-0.5 font-mono text-[11px] font-medium tabular-nums transition-colors sm:inline-flex",
                        priceEntry?.source === "unpriced"
                          ? "border-amber-500/35 bg-amber-500/12 text-amber-700 hover:bg-amber-500/20 dark:text-amber-300"
                          : priceEntry?.source === "custom"
                            ? "border-violet-500/35 bg-violet-500/12 text-violet-600 hover:bg-violet-500/20 dark:text-violet-300"
                            : priceEntry?.source === "subscription_zero"
                              ? "border-emerald-500/35 bg-emerald-500/12 text-emerald-700 hover:bg-emerald-500/20 dark:text-emerald-300"
                              : "border-border bg-muted/40 text-muted-foreground hover:bg-muted hover:text-foreground",
                      )}
                    >
                      {rateChipLabel}
                    </button>
                  ) : null}
                  {!isDefaultModel && !unavailable ? (
                    <Button
                      type="button"
                      variant="ghost"
                      size="sm"
                      disabled={!!settingDefaultKey || !!togglingModelKey}
                      className="h-8 px-2 text-xs text-muted-foreground hover:text-foreground"
                      aria-label={`Make ${modelLabel(model)} on ${connection.name} the default model`}
                      onClick={() => onSetDefaultModel(model)}
                    >
                      {settingDefault ? <Loader2 aria-hidden className="size-3.5 animate-spin" /> : "Make default"}
                    </Button>
                  ) : null}
                  <span
                    className="flex shrink-0 items-center px-1"
                    title={
                      unavailable
                        ? "Open LLM Router isn't configured on this installation"
                        : isDefaultModel
                          ? "The default model is always enabled. Choose another default model first."
                          : enabled
                            ? "Offered in the model menu and to agents"
                            : "Hidden from the model menu and agents"
                    }
                  >
                    {toggling ? <Loader2 aria-hidden className="mr-1.5 size-3.5 animate-spin text-muted-foreground" /> : null}
                    <Switch
                      aria-label={`Use ${modelLabel(model)} on ${connection.name}`}
                      className={TOUCH_SWITCH}
                      checked={enabled}
                      disabled={isDefaultModel || toggling || enablingConnection || unavailable}
                      onCheckedChange={(checked) => onToggleModel(model, checked)}
                    />
                  </span>
                </div>
              </li>
            );
          })}
        </ul>
      ) : (
        <p className="border-t px-4 py-3 text-xs text-muted-foreground">
          {isYourAgents(entry) ? (
            <>
              No signed-in agents connected yet. Connect a computer or sign in to an agent in{" "}
              <Link to={APP_ROUTE_PATHS.settingsAgents} className="font-medium text-primary underline-offset-4 hover:underline">
                Settings → Your agents
              </Link>
              .
            </>
          ) : connection.modelCatalogUnreadable ? (
            "Its models need saving before chats can run on them: open Edit from its menu."
          ) : (
            "This connection has no models configured."
          )}
        </p>
      )}

      {hiddenCount > 0 ? (
        <div className="border-t">
          <Button
            type="button"
            variant="ghost"
            className={cn("w-full rounded-none text-xs text-muted-foreground", TOUCH_BUTTON)}
            onClick={() => setExpanded(true)}
          >
            <ChevronDown aria-hidden className="size-3.5" />
            Show {hiddenCount} more {hiddenCount === 1 ? "model" : "models"} ({visibleModels.length} total)
          </Button>
        </div>
      ) : expanded && !needle && visibleModels.length > limit ? (
        <div className="border-t">
          <Button
            type="button"
            variant="ghost"
            className={cn("w-full rounded-none text-xs text-muted-foreground", TOUCH_BUTTON)}
            onClick={() => setExpanded(false)}
          >
            <ChevronUp aria-hidden className="size-3.5" />
            Show fewer
          </Button>
        </div>
      ) : null}
    </article>
  );
}

export function ConnectionModelsList({
  entries,
  defaultSelection,
  enablingConnectionKey,
  togglingModelKey,
  settingDefaultKey,
  onToggleConnection,
  onToggleModel,
  onSetDefaultModel,
  renderMenu,
  pricesByModelId,
  onEditModelPrice,
  onEditConnectionPrices,
}: {
  entries: readonly ConnectionEntry[];
  defaultSelection: { entry: ConnectionEntry; model: CatalogModel } | null;
  enablingConnectionKey: string | null;
  togglingModelKey: string | null;
  settingDefaultKey: string | null;
  onToggleConnection: (entry: ConnectionEntry, enabled: boolean) => void;
  onToggleModel: (entry: ConnectionEntry, model: CatalogModel, enabled: boolean) => void;
  onSetDefaultModel: (entry: ConnectionEntry, model: CatalogModel) => void;
  renderMenu: (entry: ConnectionEntry) => ReactNode;
  pricesByModelId?: ReadonlyMap<string, ModelPriceEntry>;
  onEditModelPrice?: (modelId: string) => void;
  onEditConnectionPrices?: (connectionName: string, unpricedOnly?: boolean) => void;
}) {
  const [query, setQuery] = useState("");
  const totalModels = useMemo(() => entries.reduce((sum, entry) => sum + connectionModels(entry).length, 0), [entries]);
  const searchable = entries.length >= SEARCH_CONNECTION_THRESHOLD || totalModels >= SEARCH_MODEL_THRESHOLD;
  const needle = searchable ? query.trim().toLowerCase() : "";

  const matching = useMemo(() => {
    if (!needle) return entries;
    return entries.filter((entry) => {
      const detail = connectionDetail(entry, defaultSelection);
      if ([entry.connection.name, connectionKindLabel(entry), detail.spoken].join(" ").toLowerCase().includes(needle)) return true;
      return connectionModels(entry).some((model) => [modelLabel(model), model.modelId, model.description ?? ""].join(" ").toLowerCase().includes(needle));
    });
  }, [entries, needle, defaultSelection]);

  return (
    <div className="min-w-0 space-y-3">
      {searchable ? (
        <label className="relative block min-w-0">
          <span className="sr-only">Search models and connections</span>
          <Search aria-hidden className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
          <Input
            type="search"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder="Search models or providers"
            className="h-11 pl-9 md:h-9"
          />
        </label>
      ) : null}
      {matching.length === 0 ? (
        <EmptyState>No models or connections match “{query.trim()}”.</EmptyState>
      ) : (
        <div className="min-w-0 space-y-3">
          {matching.map((entry) => (
            <ConnectionCard
              key={entry.key}
              entry={entry}
              defaultSelection={defaultSelection}
              needle={needle}
              enablingConnection={entry.key === enablingConnectionKey}
              togglingModelKey={togglingModelKey}
              settingDefaultKey={settingDefaultKey}
              onToggleConnection={(enabled) => onToggleConnection(entry, enabled)}
              onToggleModel={(model, enabled) => onToggleModel(entry, model, enabled)}
              onSetDefaultModel={(model) => onSetDefaultModel(entry, model)}
              menu={renderMenu(entry)}
              pricesByModelId={pricesByModelId}
              onEditModelPrice={onEditModelPrice}
              onEditConnectionPrices={onEditConnectionPrices}
            />
          ))}
        </div>
      )}
    </div>
  );
}
