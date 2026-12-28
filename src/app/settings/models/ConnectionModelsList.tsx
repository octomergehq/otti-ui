/**
 * Provider connections and per-model toggles on Settings → Models: each
 * connection renders as a card with its models directly listed underneath, so
 * users can enable or disable individual models across Your agents (CLI
 * agents), Open LLM Router, and API / Bedrock connections. A model's row is
 * its name, its switch and a ⋯ menu, in line with the connection's own switch
 * and menu above it. What a model can do besides (become the account default,
 * have its price edited) is in the menu: words beside a switch read as what
 * the switch does.
 */
import { useMemo, useState, type ReactNode } from "react";
import { Link } from "@richie-router/react";
import { ChevronDown, ChevronUp, DollarSign, Loader2, Search, Star } from "lucide-react";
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
import { EmptyState, RowMenu, StatusBadge, TOUCH_BUTTON, TOUCH_ICON_BUTTON, TOUCH_SWITCH, type RowMenuItem } from "../settings-ui";
import {
  connectionDetail,
  connectionEnabledModels,
  connectionKindLabel,
  connectionModelMaker,
  connectionModels,
  connectionNameSaysKind,
  isConnectionModelEnabled,
  isYourAgents,
  routerStatus,
  type ConnectionEntry,
} from "./connections";

const ENABLED_INITIAL_MODELS = 8;
const DISABLED_INITIAL_MODELS = 4;
const SEARCH_CONNECTION_THRESHOLD = 6;
const SEARCH_MODEL_THRESHOLD = 12;

/** On hover, what a model's name leaves out: its ID, what it is for, and the efforts it takes. */
function modelHint(model: CatalogModel): string {
  const resolved = modelEffortFor(model, undefined);
  const defaultEffort = "effort" in resolved && resolved.effort ? `, default ${MODEL_EFFORT_LABELS[resolved.effort]}` : "";
  return [model.modelId, model.description, model.efforts.length ? `Efforts ${effortSummary(model.efforts)}${defaultEffort}` : null].filter(Boolean).join("\n");
}

/** A model's price as its row shows it: its text, on hover where it comes from, and what a click on it does. */
function priceView(price: ModelPriceEntry): { text: string; hint: string; action: string; className: string } {
  if (!price.rate)
    return {
      text: "Set price",
      hint: "Set a price to count what it costs in Usage",
      action: "Set price",
      className: "border-amber-500/35 bg-amber-500/12 text-amber-700 hover:bg-amber-500/20 dark:text-amber-300",
    };
  const action = "Edit price";
  if (price.source === "subscription_zero")
    return {
      text: "$0",
      hint: "Your subscription covers it",
      action,
      className: "border-emerald-500/35 bg-emerald-500/12 font-mono text-emerald-700 hover:bg-emerald-500/20 dark:text-emerald-300",
    };
  const text = formatCompactRateSummary(price.rate);
  if (price.source === "custom")
    return {
      text,
      hint: "Your price per 1M input / output tokens",
      action,
      className: "border-violet-500/35 bg-violet-500/12 font-mono text-violet-600 hover:bg-violet-500/20 dark:text-violet-300",
    };
  return {
    text,
    hint: "Preset price per 1M input / output tokens",
    action,
    className: "border-border bg-muted/40 font-mono text-muted-foreground hover:bg-muted hover:text-foreground",
  };
}

/** One model: its name, its price where there is room, its switch, and a ⋯ menu that makes it the default and edits its price. */
function ModelRow({
  entry,
  model,
  enabled,
  isDefault,
  unavailable,
  saving,
  connectionSaving,
  listSaving,
  price,
  onToggle,
  onMakeDefault,
  onEditPrice,
}: {
  entry: ConnectionEntry;
  model: CatalogModel;
  enabled: boolean;
  isDefault: boolean;
  /** Its connection can't be used on this installation. */
  unavailable: boolean;
  /** A change to this model is being saved. */
  saving: boolean;
  /** Its connection is being turned on or off. */
  connectionSaving: boolean;
  /** A change to any model is being saved: the default waits for it. */
  listSaving: boolean;
  price: ModelPriceEntry | undefined;
  onToggle: (enabled: boolean) => void;
  onMakeDefault: () => void;
  onEditPrice?: () => void;
}) {
  const name = modelLabel(model);
  const label = `${name} on ${entry.connection.name}`;
  const priced = price && onEditPrice ? { ...priceView(price), edit: onEditPrice } : null;
  const items: RowMenuItem[] = [];
  if (!isDefault && !unavailable) items.push({ label: "Make default", icon: Star, disabled: listSaving || connectionSaving, onSelect: onMakeDefault });
  if (priced) items.push({ label: priced.action, icon: DollarSign, onSelect: priced.edit });
  return (
    <li className={cn("flex min-w-0 items-center gap-2 py-0.5 pl-4 pr-1.5", !enabled && "bg-muted/20 text-muted-foreground")}>
      <ModelMakerMark maker={connectionModelMaker(entry, model)} reserve className={cn("mr-1 size-[18px] shrink-0", !enabled && "opacity-60")} />
      <div className="flex min-w-0 flex-1 flex-wrap items-center gap-x-2 gap-y-1 py-1.5">
        <span title={modelHint(model)} className="min-w-0 text-sm font-medium [overflow-wrap:anywhere]">
          {name}
        </span>
        {isDefault ? <StatusBadge tone="ok">Default</StatusBadge> : null}
      </div>
      {priced ? (
        <button
          type="button"
          onClick={priced.edit}
          title={priced.hint}
          aria-label={priced.text === priced.action ? `${priced.action} of ${label}` : `${priced.action} of ${label}: ${priced.text}`}
          className={cn(
            "mr-2 hidden shrink-0 cursor-pointer items-center rounded-md border px-2 py-0.5 text-[11px] font-medium tabular-nums transition-colors sm:inline-flex",
            priced.className,
          )}
        >
          {priced.text}
        </button>
      ) : null}
      <span
        className="flex shrink-0 items-center px-1.5"
        title={
          unavailable
            ? "Open LLM Router isn't configured on this installation"
            : isDefault
              ? "The default model is always enabled. Choose another default model first."
              : enabled
                ? "Offered in the model menu and to agents"
                : "Hidden from the model menu and agents"
        }
      >
        {saving ? <Loader2 aria-hidden className="mr-1.5 size-3.5 animate-spin text-muted-foreground" /> : null}
        <Switch aria-label={`Use ${label}`} className={TOUCH_SWITCH} checked={enabled} disabled={isDefault || saving || connectionSaving || unavailable} onCheckedChange={onToggle} />
      </span>
      {/* A row without actions keeps the menu's place, so the switches stay in one column. */}
      {items.length ? <RowMenu label={`Actions for ${label}`} items={items} /> : <span aria-hidden className={cn(TOUCH_ICON_BUTTON, "shrink-0")} />}
    </li>
  );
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
  const defaultModelId = defaultSelection?.entry.key === entry.key ? defaultSelection.model.modelId : null;
  const unpriced = models.some((model) => pricesByModelId?.get(model.modelId)?.source === "unpriced");

  return (
    <article className="min-w-0 overflow-hidden rounded-lg border bg-card">
      <div className={cn("flex min-w-0 items-center gap-2 py-3 pl-4 pr-1.5", !connectionActive && "text-muted-foreground")}>
        <div className="min-w-0 flex-1">
          <div className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1">
            <h3 className="min-w-0 max-w-full text-sm font-semibold [overflow-wrap:anywhere]">{connection.name}</h3>
            {connectionNameSaysKind(entry) ? null : <StatusBadge>{connectionKindLabel(entry)}</StatusBadge>}
            {/* The default model's own row says it, while it shows. */}
            {connection.isDefault && !shown.some((model) => model.modelId === defaultModelId) ? <StatusBadge tone="ok">Default</StatusBadge> : null}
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
          {/* Your agents' models name their agents themselves, and without any the card says so below. */}
          <p className="mt-0.5 flex min-w-0 flex-wrap items-center gap-x-3 gap-y-0.5 text-xs text-muted-foreground empty:hidden">
            {detail.about && !isYourAgents(entry) ? <span className="min-w-0 [overflow-wrap:anywhere]">{detail.about}</span> : null}
            {detail.models ? <span className="shrink-0">{detail.models}</span> : null}
          </p>
        </div>
        {onEditConnectionPrices && models.length > 0 ? (
          unpriced ? (
            <Button
              type="button"
              variant="outline"
              size="sm"
              className="mr-2 hidden h-7 shrink-0 border-amber-500/35 bg-amber-500/10 px-2.5 text-xs text-amber-700 hover:bg-amber-500/20 dark:text-amber-300 sm:inline-flex"
              onClick={() => onEditConnectionPrices(connection.name, true)}
            >
              Set price
            </Button>
          ) : (
            <Button
              type="button"
              variant="outline"
              size="sm"
              className="mr-2 hidden h-7 shrink-0 gap-1 px-2.5 text-xs text-muted-foreground hover:text-foreground sm:inline-flex"
              onClick={() => onEditConnectionPrices(connection.name, false)}
            >
              <DollarSign aria-hidden className="size-3" />
              Prices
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
            const modelKey = `${entry.key}:${model.modelId}`;
            return (
              <ModelRow
                key={model.modelId}
                entry={entry}
                model={model}
                enabled={isConnectionModelEnabled(entry, model.modelId, defaultSelection)}
                isDefault={model.modelId === defaultModelId}
                unavailable={unavailable}
                saving={togglingModelKey === modelKey || settingDefaultKey === modelKey}
                connectionSaving={enablingConnection}
                listSaving={!!settingDefaultKey || !!togglingModelKey}
                price={pricesByModelId?.get(model.modelId)}
                onToggle={(enabled) => onToggleModel(model, enabled)}
                onMakeDefault={() => onSetDefaultModel(model)}
                onEditPrice={onEditModelPrice ? () => onEditModelPrice(model.modelId) : undefined}
              />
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
