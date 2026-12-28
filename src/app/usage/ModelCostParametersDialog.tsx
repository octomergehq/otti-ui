import { useEffect, useMemo, useState } from "react";
import * as DialogPrimitive from "@radix-ui/react-dialog";
import { Bot, Check, KeyRound, Loader2, RotateCcw, Route, Search, SlidersHorizontal, X } from "lucide-react";
import { api } from "@/api/client";
import { apiErrorMessage } from "@/api/api-error";
import { ModelMakerMark } from "@/app/components/ModelMakerMark";
import { OTTI_CONNECT } from "@/app/settings/agents/agent-names";
import { useIsPhone, useReturnFocus } from "@/app/settings/settings-ui";
import { Button } from "@/components/ui/button";
import { DIALOG_BODY, Dialog } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { toast } from "@/components/ui/toast";
import { cn } from "@/lib/utils";
import {
  MODEL_PRICE_SOURCE_LABELS,
  ZERO_COST_RATE,
  cacheWriteLifetimeRates,
  isSubscriptionConnectionKind,
  speedPriceMultiplier,
  type ModelCostRate,
  type ModelPriceSource,
} from "../../../shared/model-pricing";
import type { ModelPriceEntry } from "../../../shared/token-usage";
import { invalidateUsageQueries } from "./format";

type RowDraft = {
  input: string;
  output: string;
  cacheRead: string;
  cacheWrite: string;
  /** The rate the fields were filled from. */
  base: ModelCostRate | null;
  dirty: boolean;
  /** True when user explicitly clicked Reset to revert a previously saved custom override. */
  cleared: boolean;
};

function formatInputNum(value: number | null | undefined): string {
  if (value === null || value === undefined || !Number.isFinite(value)) return "";
  if (value === 0) return "0";
  if (value < 0.01) return value.toFixed(4).replace(/0+$/, "").replace(/\.$/, "");
  return value.toFixed(2).replace(/(\.\d)0$/, "$1").replace(/\.00$/, "");
}

function parseDraftNumber(raw: string): number | null {
  const cleaned = raw.trim().replace(/^\$/, "");
  if (!cleaned) return null;
  const num = Number(cleaned);
  if (!Number.isFinite(num) || num < 0 || num > 10_000) return Number.NaN;
  return num;
}

function draftOf(rate: ModelCostRate | null): RowDraft {
  return {
    input: formatInputNum(rate?.inputPerMillion),
    output: formatInputNum(rate?.outputPerMillion),
    cacheRead: formatInputNum(rate?.cacheReadPerMillion),
    cacheWrite: formatInputNum(rate?.cacheWritePerMillion),
    base: rate,
    dirty: false,
    cleared: false,
  };
}

const initialDraftFor = (entry: ModelPriceEntry): RowDraft => draftOf(entry.rate);

function sourceBadgeClass(source: ModelPriceSource): string {
  switch (source) {
    case "custom":
      return "border-violet-500/35 bg-violet-500/12 text-violet-600 dark:text-violet-300";
    case "unpriced":
      return "border-amber-500/35 bg-amber-500/12 text-amber-700 dark:text-amber-300";
    case "subscription_zero":
      return "border-emerald-500/35 bg-emerald-500/12 text-emerald-700 dark:text-emerald-300";
    default:
      return "border-border bg-muted/60 text-muted-foreground";
  }
}

export function ModelCostParametersDialog({
  open,
  onOpenChange,
  initialSearch = "",
  initialConnection = "all",
  initialUnpricedOnly = false,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  initialSearch?: string;
  initialConnection?: string;
  initialUnpricedOnly?: boolean;
}) {
  const isPhone = useIsPhone();
  const returnFocus = useReturnFocus();
  const pricesQuery = api.getModelPrices.useQuery({
    queryKey: ["getModelPrices"],
    queryData: {},
    enabled: open,
  });
  const updateMutation = api.updateModelPrices.useMutation();

  const data = pricesQuery.data?.status === 200 ? pricesQuery.data.payload : null;

  const [search, setSearch] = useState(initialSearch);
  const [connectionFilter, setConnectionFilter] = useState(initialConnection);
  const [unpricedOnly, setUnpricedOnly] = useState(initialUnpricedOnly);
  const [drafts, setDrafts] = useState<Record<string, RowDraft>>({});
  const [errorText, setErrorText] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    setSearch(initialSearch);
    setConnectionFilter(initialConnection);
    setUnpricedOnly(initialUnpricedOnly);
    setErrorText(null);
  }, [open, initialSearch, initialConnection, initialUnpricedOnly]);

  useEffect(() => {
    if (!data) return;
    const next: Record<string, RowDraft> = {};
    for (const model of data.models) {
      next[model.modelId] = initialDraftFor(model);
    }
    setDrafts(next);
  }, [data]);

  const connectionNames = useMemo(() => {
    if (!data) return [];
    return [...new Set(data.models.map((m) => m.connectionName))].sort((a, b) => a.localeCompare(b));
  }, [data]);

  const filteredModels = useMemo(() => {
    if (!data) return [];
    const needle = search.trim().toLowerCase();
    return data.models.filter((m) => {
      if (connectionFilter !== "all" && m.connectionName !== connectionFilter) return false;
      if (unpricedOnly && m.source !== "unpriced") return false;
      if (needle) {
        const hay = `${m.displayName} ${m.modelId} ${m.connectionName}`.toLowerCase();
        if (!hay.includes(needle)) return false;
      }
      return true;
    });
  }, [data, search, connectionFilter, unpricedOnly]);

  const hasDirtyChanges = useMemo(
    () => Object.values(drafts).some((d) => d.dirty || d.cleared),
    [drafts],
  );

  const updateField = (modelId: string, field: "input" | "output" | "cacheRead" | "cacheWrite", value: string) => {
    setErrorText(null);
    setDrafts((prev) => {
      const existing = prev[modelId] ?? draftOf(null);
      return {
        ...prev,
        [modelId]: { ...existing, [field]: value, dirty: true, cleared: false },
      };
    });
  };

  const resetRowToPreset = (entry: ModelPriceEntry) => {
    setErrorText(null);
    const fallback = data?.zeroSubscriptionCosts && isSubscriptionConnectionKind(entry.connectionKind) ? ZERO_COST_RATE : entry.presetRate;
    setDrafts((prev) => ({ ...prev, [entry.modelId]: { ...draftOf(fallback), cleared: true } }));
  };

  const handleSave = async () => {
    if (!data) return;
    setErrorText(null);
    const overrides: Record<string, ModelCostRate | null> = {};
    for (const model of data.models) {
      const draft = drafts[model.modelId];
      if (!draft || (!draft.dirty && !draft.cleared)) continue;
      if (draft.cleared) {
        overrides[model.modelId] = null;
        continue;
      }
      const inp = parseDraftNumber(draft.input);
      const out = parseDraftNumber(draft.output);
      const cr = parseDraftNumber(draft.cacheRead);
      const cw = parseDraftNumber(draft.cacheWrite);
      if (Number.isNaN(inp) || Number.isNaN(out) || Number.isNaN(cr) || Number.isNaN(cw)) {
        setErrorText(`Invalid rate for ${model.displayName}: enter non-negative numbers up to 10,000.`);
        return;
      }
      if (inp === null && out === null && cr === null && cw === null) {
        overrides[model.modelId] = null;
        continue;
      }
      if (inp === null || out === null) {
        setErrorText(`Enter both Input and Output USD/1M rates for ${model.displayName} (use 0 for free/zero-cost).`);
        return;
      }
      overrides[model.modelId] = {
        inputPerMillion: inp,
        outputPerMillion: out,
        cacheReadPerMillion: cr,
        cacheWritePerMillion: cw,
        // A cache-write price typed here is the price of every write. One left as it was keeps the prices the model
        // has for writes by how long they are kept.
        ...(draft.base && cw === parseDraftNumber(draftOf(draft.base).cacheWrite) ? cacheWriteLifetimeRates(draft.base) : {}),
      };
    }

    if (!Object.keys(overrides).length) {
      onOpenChange(false);
      return;
    }

    try {
      await updateMutation.mutateAsync({ body: { overrides } });
      await invalidateUsageQueries();
      toast("Model cost parameters saved", { description: "Historical and future usage estimates have been recalculated." });
      onOpenChange(false);
    } catch (error) {
      setErrorText(apiErrorMessage(error, "Could not save cost parameters."));
    }
  };

  const handleToggleSubscriptionZero = async () => {
    if (!data || updateMutation.isPending) return;
    const nextZero = !data.zeroSubscriptionCosts;
    setErrorText(null);
    try {
      await updateMutation.mutateAsync({ body: { zeroSubscriptionCosts: nextZero } });
      await invalidateUsageQueries();
      toast(nextZero ? "Subscription models set to $0" : "API-equivalent presets restored", {
        description: nextZero
          ? `Open LLM Router and ${OTTI_CONNECT.name} models are now counted at $0 unless overridden.`
          : `Open LLM Router and ${OTTI_CONNECT.name} models use built-in API-equivalent presets again.`,
      });
    } catch (error) {
      setErrorText(apiErrorMessage(error, "Could not update subscription pricing mode."));
    }
  };

  const handleResetAll = async () => {
    if (!data || updateMutation.isPending) return;
    setErrorText(null);
    try {
      await updateMutation.mutateAsync({ body: { resetAll: true } });
      await invalidateUsageQueries();
      toast("Reset all model prices to built-in presets");
    } catch (error) {
      setErrorText(apiErrorMessage(error, "Could not reset model prices."));
    }
  };

  return (
    <Dialog open={open} onOpenChange={(next) => (!updateMutation.isPending ? onOpenChange(next) : undefined)}>
      <DialogPrimitive.Portal>
        <DialogPrimitive.Overlay className="fixed inset-0 z-50 bg-black/55 backdrop-blur-[2px] data-[state=open]:animate-in data-[state=closed]:animate-out data-[state=closed]:fade-out-0 data-[state=open]:fade-in-0" />
        <DialogPrimitive.Content
          onOpenAutoFocus={returnFocus.onOpenAutoFocus}
          onCloseAutoFocus={returnFocus.onCloseAutoFocus}
          data-fits-keyboard=""
          className={cn(
            "fixed z-50 flex flex-col bg-background text-foreground shadow-2xl outline-none",
            isPhone
              ? "inset-x-0 bottom-0 max-h-[88dvh] rounded-t-2xl border-t border-border data-[state=open]:animate-in data-[state=open]:slide-in-from-bottom"
              : "left-1/2 top-1/2 max-h-[min(88dvh,54rem)] w-[calc(100%-2rem)] max-w-[960px] -translate-x-1/2 -translate-y-1/2 rounded-xl border border-border data-[state=open]:animate-in data-[state=open]:fade-in-0 data-[state=open]:zoom-in-95",
          )}
        >
          {isPhone ? (
            <div className="flex justify-center pt-2.5">
              <div className="h-1 w-9 rounded-full bg-muted-foreground/30" />
            </div>
          ) : null}

          {/* Header */}
          <div className="flex shrink-0 items-start justify-between gap-4 border-b border-border px-4 py-3.5 md:px-6 md:py-4">
            <div className="min-w-0 space-y-1">
              <DialogPrimitive.Title className="flex items-center gap-2 text-base font-semibold tracking-tight md:text-[17px]">
                <SlidersHorizontal className="size-4 text-muted-foreground" aria-hidden="true" />
                <span>Model cost parameters</span>
              </DialogPrimitive.Title>
              <DialogPrimitive.Description className="text-xs text-muted-foreground md:text-[13px]">
                Configure USD per 1M tokens for each model, or apply built-in presets for Open LLM Router and {OTTI_CONNECT.name}. Rates recalculate historical and future usage immediately.
              </DialogPrimitive.Description>
            </div>
            <DialogPrimitive.Close
              disabled={updateMutation.isPending}
              className="flex size-8 shrink-0 cursor-pointer items-center justify-center rounded-md text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
              aria-label="Close"
            >
              <X className="size-4" />
            </DialogPrimitive.Close>
          </div>

          {/* Scrollable Body */}
          <div className={cn(DIALOG_BODY, "space-y-4 px-4 py-4 md:space-y-5 md:px-6 md:py-5")}>
            {pricesQuery.isLoading && !data ? (
              <div className="flex items-center justify-center py-12 text-sm text-muted-foreground">
                <Loader2 className="mr-2 size-4 animate-spin" />
                Loading model pricing…
              </div>
            ) : data ? (
              <>
                {/* Built-in pricing presets */}
                <div className="space-y-2.5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <h3 className="text-xs font-semibold tracking-tight text-foreground md:text-[13px]">Built-in pricing presets</h3>
                    <div className="flex flex-wrap items-center gap-2">
                      <Button
                        type="button"
                        variant={data.zeroSubscriptionCosts ? "secondary" : "outline"}
                        size="sm"
                        className="h-7 px-2.5 text-xs"
                        disabled={updateMutation.isPending}
                        onClick={() => void handleToggleSubscriptionZero()}
                      >
                        {data.zeroSubscriptionCosts ? "Restore API-equivalent presets" : "Set subscription models to $0"}
                      </Button>
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        className="h-7 px-2.5 text-xs"
                        disabled={updateMutation.isPending || (!data.zeroSubscriptionCosts && data.customOverrideCount === 0)}
                        onClick={() => void handleResetAll()}
                      >
                        <RotateCcw className="mr-1.5 size-3" aria-hidden="true" />
                        Reset all to presets
                      </Button>
                    </div>
                  </div>

                  <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-3">
                    <div
                      className={cn(
                        "rounded-lg border p-3 transition-colors",
                        !data.zeroSubscriptionCosts && data.presets.router.modelCount > 0
                          ? "border-emerald-500/35 bg-emerald-500/[0.04]"
                          : "border-border bg-muted/25",
                      )}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="flex items-center gap-1.5 text-xs font-semibold text-foreground">
                          <Route className="size-3.5 text-violet-500" aria-hidden="true" />
                          Open LLM Router
                        </span>
                        <span
                          className={cn(
                            "inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[10.5px] font-medium",
                            data.zeroSubscriptionCosts
                              ? "border-emerald-500/35 bg-emerald-500/12 text-emerald-700 dark:text-emerald-300"
                              : "border-emerald-500/35 bg-emerald-500/12 text-emerald-700 dark:text-emerald-300",
                          )}
                        >
                          <Check className="size-2.5" aria-hidden="true" />
                          {data.zeroSubscriptionCosts ? "$0 mode" : "Applied"}
                        </span>
                      </div>
                      <p className="mt-1.5 text-[11.5px] text-muted-foreground">
                        {data.presets.router.modelCount} {data.presets.router.modelCount === 1 ? "model" : "models"} · API-equivalent rates for Claude &amp; GPT catalog
                      </p>
                    </div>

                    <div
                      className={cn(
                        "rounded-lg border p-3 transition-colors",
                        !data.zeroSubscriptionCosts && data.presets.ottiConnect.modelCount > 0
                          ? "border-emerald-500/35 bg-emerald-500/[0.04]"
                          : "border-border bg-muted/25",
                      )}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="flex items-center gap-1.5 text-xs font-semibold text-foreground">
                          <Bot className="size-3.5 text-emerald-500" aria-hidden="true" />
                          {OTTI_CONNECT.name} (Your agents)
                        </span>
                        <span className="inline-flex items-center gap-1 rounded-full border border-emerald-500/35 bg-emerald-500/12 px-2 py-0.5 text-[10.5px] font-medium text-emerald-700 dark:text-emerald-300">
                          <Check className="size-2.5" aria-hidden="true" />
                          {data.zeroSubscriptionCosts ? "$0 mode" : "Applied"}
                        </span>
                      </div>
                      <p className="mt-1.5 text-[11.5px] text-muted-foreground">
                        {data.presets.ottiConnect.modelCount} {data.presets.ottiConnect.modelCount === 1 ? "model" : "models"} · Claude Code, Codex &amp; Antigravity defaults
                      </p>
                    </div>

                    <div className="rounded-lg border border-border bg-muted/25 p-3">
                      <div className="flex items-center justify-between gap-2">
                        <span className="flex items-center gap-1.5 text-xs font-semibold text-foreground">
                          <KeyRound className="size-3.5 text-orange-500" aria-hidden="true" />
                          Direct API list prices
                        </span>
                        <span className="inline-flex items-center rounded-full border border-border bg-muted px-2 py-0.5 text-[10.5px] font-medium text-muted-foreground">
                          Auto-match
                        </span>
                      </div>
                      <p className="mt-1.5 text-[11.5px] text-muted-foreground">
                        Anthropic, OpenAI &amp; Bedrock
                        {data.presets.directApi.customCount > 0 ? ` · ${data.presets.directApi.customCount} custom override${data.presets.directApi.customCount === 1 ? "" : "s"}` : ""}
                      </p>
                    </div>
                  </div>
                </div>

                {/* Filters toolbar */}
                <div className="flex flex-wrap items-center justify-between gap-2.5">
                  <div className="flex flex-1 flex-wrap items-center gap-2">
                    <div className="relative w-full sm:w-56">
                      <Search className="pointer-events-none absolute left-2.5 top-1/2 size-3.5 -translate-y-1/2 text-muted-foreground" aria-hidden="true" />
                      <Input
                        value={search}
                        onChange={(e) => setSearch(e.target.value)}
                        placeholder="Filter models…"
                        aria-label="Filter models"
                        className="h-8 pl-8 text-xs"
                      />
                    </div>
                    <select
                      aria-label="Filter by connection"
                      value={connectionFilter}
                      onChange={(e) => setConnectionFilter(e.target.value)}
                      className="h-8 rounded-md border border-border bg-background px-2.5 text-xs text-foreground outline-none focus:ring-2 focus:ring-ring/50"
                    >
                      <option value="all">All connections</option>
                      {connectionNames.map((name) => (
                        <option key={name} value={name}>
                          {name}
                        </option>
                      ))}
                    </select>
                    <button
                      type="button"
                      onClick={() => setUnpricedOnly((prev) => !prev)}
                      className={cn(
                        "inline-flex h-8 cursor-pointer items-center gap-1.5 rounded-md border px-2.5 text-xs font-medium transition-colors",
                        unpricedOnly
                          ? "border-amber-500/50 bg-amber-500/15 text-amber-700 dark:text-amber-300"
                          : data.unpricedCount > 0
                            ? "border-amber-500/35 bg-amber-500/8 text-amber-700 hover:bg-amber-500/15 dark:text-amber-300"
                            : "border-border bg-background text-muted-foreground hover:bg-muted",
                      )}
                    >
                      Unpriced only ({data.unpricedCount})
                    </button>
                  </div>
                  <span className="text-[11.5px] text-muted-foreground">
                    All values in <strong className="font-medium text-foreground">USD / 1M tokens</strong>
                  </span>
                </div>

                {/* Model Pricing Table (Desktop) / Stacked Cards (Phone) */}
                {filteredModels.length === 0 ? (
                  <div className="rounded-lg border border-dashed border-border py-10 text-center text-xs text-muted-foreground">
                    No models match your filters.
                  </div>
                ) : isPhone ? (
                  <div className="space-y-2.5">
                    {filteredModels.map((model) => {
                      const draft = drafts[model.modelId] ?? initialDraftFor(model);
                      const effectiveSource: ModelPriceSource = draft.dirty
                        ? "custom"
                        : draft.cleared
                          ? model.presetSource ?? (data.zeroSubscriptionCosts && isSubscriptionConnectionKind(model.connectionKind) ? "subscription_zero" : "unpriced")
                          : model.source;
                      const showReset = effectiveSource === "custom" && (model.presetRate !== null || model.customRate !== null || draft.dirty);
                      return (
                        <div
                          key={model.modelId}
                          className={cn(
                            "rounded-xl border p-3",
                            effectiveSource === "unpriced"
                              ? "border-amber-500/35 bg-amber-500/[0.04]"
                              : effectiveSource === "custom"
                                ? "border-violet-500/35 bg-violet-500/[0.04]"
                                : "border-border bg-card",
                          )}
                        >
                          <div className="flex items-start justify-between gap-2">
                            <div className="flex min-w-0 items-center gap-2">
                              <ModelMakerMark maker={model.maker} className="size-4 shrink-0" />
                              <div className="min-w-0">
                                <div className="truncate text-sm font-medium text-foreground">{model.displayName}</div>
                                <div className="truncate font-mono text-[11px] text-muted-foreground">
                                  {model.modelId} · {model.connectionName}
                                </div>
                              </div>
                            </div>
                            <div className="flex shrink-0 items-center gap-1.5">
                              <span className={cn("rounded-full border px-2 py-0.5 text-[10.5px] font-medium", sourceBadgeClass(effectiveSource))}>
                                {MODEL_PRICE_SOURCE_LABELS[effectiveSource]}
                              </span>
                              {showReset ? (
                                <button
                                  type="button"
                                  onClick={() => resetRowToPreset(model)}
                                  className="rounded-md p-1 text-muted-foreground hover:bg-muted hover:text-foreground"
                                  title="Reset to preset"
                                  aria-label={`Reset ${model.displayName} to preset`}
                                >
                                  <RotateCcw className="size-3.5" />
                                </button>
                              ) : null}
                            </div>
                          </div>
                          <div className="mt-2.5 grid grid-cols-2 gap-2">
                            {(
                              [
                                ["input", "Input", "0.00"],
                                ["output", "Output", "0.00"],
                                ["cacheRead", "Cache read", "inherit"],
                                ["cacheWrite", "Cache write", "inherit"],
                              ] as const
                            ).map(([field, label, placeholder]) => (
                              <label key={field} className="space-y-1">
                                <span className="block text-[10.5px] text-muted-foreground">{label}</span>
                                <div className="relative">
                                  <span className="pointer-events-none absolute left-2 top-1/2 -translate-y-1/2 font-mono text-xs text-muted-foreground">$</span>
                                  <input
                                    type="text"
                                    inputMode="decimal"
                                    value={draft[field]}
                                    onChange={(e) => updateField(model.modelId, field, e.target.value)}
                                    placeholder={placeholder}
                                    className="h-8 w-full rounded-md border border-border bg-background pl-5 pr-2 text-right font-mono text-xs tabular-nums text-foreground outline-none focus:border-ring focus:ring-2 focus:ring-ring/30"
                                  />
                                </div>
                              </label>
                            ))}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                ) : (
                  <div className="overflow-x-auto rounded-lg border border-border">
                    <table className="w-full border-collapse text-xs">
                      <thead>
                        <tr className="border-b border-border bg-muted/40 text-[11px] font-medium text-muted-foreground">
                          <th className="w-[37%] px-3 py-2 text-left">Model</th>
                          <th className="w-[15%] px-2 py-2 text-left">Source</th>
                          <th className="px-2 py-2 text-right">Input</th>
                          <th className="px-2 py-2 text-right">Output</th>
                          <th className="px-2 py-2 text-right">Cache read</th>
                          <th className="px-2 py-2 text-right">Cache write</th>
                          <th className="w-9 px-2 py-2 text-center" aria-label="Actions" />
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-border/70">
                        {filteredModels.map((model) => {
                          const draft = drafts[model.modelId] ?? initialDraftFor(model);
                          const effectiveSource: ModelPriceSource = draft.dirty
                            ? "custom"
                            : draft.cleared
                              ? model.presetSource ?? (data.zeroSubscriptionCosts && isSubscriptionConnectionKind(model.connectionKind) ? "subscription_zero" : "unpriced")
                              : model.source;
                          const showReset = effectiveSource === "custom" && (model.presetRate !== null || model.customRate !== null || draft.dirty);
                          return (
                            <tr
                              key={model.modelId}
                              className={cn(
                                "transition-colors hover:bg-muted/25",
                                effectiveSource === "custom" && "bg-violet-500/[0.04]",
                                effectiveSource === "unpriced" && "bg-amber-500/[0.05]",
                              )}
                            >
                              <td className="px-3 py-2.5">
                                <div className="flex items-center gap-2">
                                  <ModelMakerMark maker={model.maker} reserve className="size-4 shrink-0" />
                                  <div className="min-w-0">
                                    <div className="truncate font-medium text-foreground">{model.displayName}</div>
                                    <div className="mt-0.5 flex items-center gap-1.5 text-[11px] text-muted-foreground">
                                      <code className="truncate font-mono">{model.modelId}</code>
                                      <span className="shrink-0 opacity-70">· {model.connectionName}</span>
                                    </div>
                                  </div>
                                </div>
                              </td>
                              <td className="px-2 py-2.5">
                                <span className={cn("inline-flex items-center whitespace-nowrap rounded-full border px-2 py-0.5 text-[11px] font-medium", sourceBadgeClass(effectiveSource))}>
                                  {MODEL_PRICE_SOURCE_LABELS[effectiveSource]}
                                </span>
                              </td>
                              {(
                                [
                                  ["input", "0.00"],
                                  ["output", "0.00"],
                                  ["cacheRead", "inherit"],
                                  ["cacheWrite", "inherit"],
                                ] as const
                              ).map(([field, placeholder]) => (
                                <td key={field} className="px-2 py-2 text-right">
                                  <div className="relative inline-flex w-20 items-center">
                                    {draft[field].trim() !== "" ? (
                                      <span className="pointer-events-none absolute left-2 font-mono text-[11.5px] text-muted-foreground">$</span>
                                    ) : null}
                                    <input
                                      type="text"
                                      inputMode="decimal"
                                      aria-label={`${model.displayName} ${field} USD per 1M tokens`}
                                      value={draft[field]}
                                      onChange={(e) => updateField(model.modelId, field, e.target.value)}
                                      placeholder={placeholder}
                                      className={cn(
                                        "h-7 w-full rounded-md border bg-background px-2 text-right font-mono text-xs tabular-nums outline-none transition-colors focus:border-ring focus:ring-2 focus:ring-ring/30",
                                        draft[field].trim() !== "" ? "pl-5 text-foreground" : "text-muted-foreground/70 placeholder:italic placeholder:text-muted-foreground/60",
                                        effectiveSource === "custom" ? "border-violet-500/40" : "border-border",
                                      )}
                                    />
                                  </div>
                                </td>
                              ))}
                              <td className="px-2 py-2 text-center">
                                {showReset ? (
                                  <button
                                    type="button"
                                    onClick={() => resetRowToPreset(model)}
                                    title="Reset to preset"
                                    aria-label={`Reset ${model.displayName} to preset`}
                                    className="inline-flex size-7 cursor-pointer items-center justify-center rounded-md text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
                                  >
                                    <RotateCcw className="size-3.5" />
                                  </button>
                                ) : null}
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                )}

                <p className="text-[11.5px] leading-relaxed text-muted-foreground">
                  Blank cache rates fall back to the model&apos;s Input rate. Enter <code className="font-mono text-foreground">0</code> for local or subscription-included models you want excluded from estimated cost. Editing any preset cell creates a per-model override that survives future router or {OTTI_CONNECT.name} syncs. Codex&apos;s Fast mode costs {speedPriceMultiplier("fast")}× these rates.
                </p>
              </>
            ) : (
              <div className="py-8 text-center text-sm text-destructive">Could not load model pricing.</div>
            )}
          </div>

          {/* Above the buttons, so it is in view wherever the table is scrolled to */}
          {errorText ? (
            <div className="shrink-0 px-4 py-3 md:px-6">
              <p role="alert" className="rounded-lg border border-destructive/40 bg-destructive/10 px-3 py-2 text-xs text-destructive">
                {errorText}
              </p>
            </div>
          ) : null}

          {/* Footer */}
          <div className="flex shrink-0 flex-wrap items-center justify-between gap-3 border-t border-border bg-muted/20 px-4 py-3 pb-[calc(0.75rem+env(safe-area-inset-bottom))] md:px-6 md:py-3.5">
            <div className="text-xs text-muted-foreground">
              {data ? (
                <>
                  <span className="font-medium text-violet-600 dark:text-violet-300">
                    {data.customOverrideCount} custom {data.customOverrideCount === 1 ? "override" : "overrides"}
                  </span>
                  <span className="mx-1.5">·</span>
                  <span className={cn("font-medium", data.unpricedCount > 0 ? "text-amber-700 dark:text-amber-300" : "text-muted-foreground")}>
                    {data.unpricedCount} {data.unpricedCount === 1 ? "model" : "models"} unpriced
                  </span>
                </>
              ) : null}
            </div>
            <div className="flex items-center gap-2">
              <Button type="button" variant="ghost" size="sm" disabled={updateMutation.isPending} onClick={() => onOpenChange(false)}>
                Cancel
              </Button>
              <Button type="button" size="sm" disabled={updateMutation.isPending || !data} onClick={() => void handleSave()}>
                {updateMutation.isPending ? <Loader2 className="mr-1.5 size-3.5 animate-spin" /> : null}
                {hasDirtyChanges ? "Save cost parameters" : "Done"}
              </Button>
            </div>
          </div>
        </DialogPrimitive.Content>
      </DialogPrimitive.Portal>
    </Dialog>
  );
}
