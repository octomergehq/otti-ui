import * as DialogPrimitive from "@radix-ui/react-dialog";
import { Check, SlidersHorizontal, X } from "lucide-react";
import { countTogether } from "@/app/chat-counts";
import { ModelMakerMark } from "@/app/components/ModelMakerMark";
import { Button } from "@/components/ui/button";
import { Dialog } from "@/components/ui/dialog";
import { cn } from "@/lib/utils";
import { billedSpeedOf, MODEL_PRICE_SOURCE_LABELS, speedPriceMultiplier, type ModelCostRate } from "../../../shared/model-pricing";
import type { TokenUsageModelRow } from "../../../shared/token-usage";
import {
  connectionColor,
  connectionKindIcon,
  effortColor,
  formatAxisTokens,
  formatAxisUsd,
  formatInteger,
  formatPercent,
  formatRateUsd,
  formatTokens,
  formatUsd,
  projectColor,
  SPEED_COLORS,
} from "./format";
import { UsageChart } from "./UsageChart";
import { UsageShareBar } from "./UsageShareBar";

/** The cache-write price, then the prices of writes by how long they are kept, where the model has them:
 * "$2.75 cache write ($4.40 for 1 hour)". */
function cacheWriteRateText(rate: ModelCostRate): string {
  const base = rate.cacheWritePerMillion !== null ? `${formatRateUsd(rate.cacheWritePerMillion)} cache write` : "inherit cache write";
  const lifetimes = [
    ...(rate.cacheWrite5mPerMillion !== undefined ? [`${formatRateUsd(rate.cacheWrite5mPerMillion)} for 5 minutes`] : []),
    ...(rate.cacheWrite1hPerMillion !== undefined ? [`${formatRateUsd(rate.cacheWrite1hPerMillion)} for 1 hour`] : []),
  ];
  return lifetimes.length ? `${base} (${lifetimes.join(", ")})` : base;
}

export function ModelDetailDialog({
  model,
  metric,
  dateRangeLabel,
  granularity,
  onClose,
  onEditPricing,
}: {
  model: TokenUsageModelRow | null;
  metric: "cost" | "tokens";
  dateRangeLabel: string;
  granularity: "hour" | "day";
  onClose: () => void;
  onEditPricing: (modelId: string) => void;
}) {
  if (!model) return null;

  const ConnIcon = connectionKindIcon(model.connectionKind);
  const accent = connectionColor(model.connectionKind);
  const isUnpriced = model.rate === null;
  const isCost = metric === "cost" && !isUnpriced;

  const costByTokenType = [
    { id: "cache-read", label: "Cache read", value: model.cacheReadUsd, displayValue: formatUsd(model.cacheReadUsd), color: "var(--muted-foreground)" },
    { id: "output", label: "Output", value: model.outputUsd, displayValue: formatUsd(model.outputUsd), color: "var(--foreground)" },
    { id: "input", label: "Input", value: model.uncachedInputUsd, displayValue: formatUsd(model.uncachedInputUsd), color: "#64748b" },
    { id: "cache-write", label: "Cache write", value: model.cacheWriteUsd, displayValue: formatUsd(model.cacheWriteUsd), color: "#94a3b8" },
  ];

  const tokensByType = [
    { id: "cache-read", label: "Cache read", value: model.cacheReadTokens, displayValue: formatTokens(model.cacheReadTokens), color: "#10b981" },
    { id: "input", label: "Uncached input", value: model.uncachedInputTokens, displayValue: formatTokens(model.uncachedInputTokens), color: "#3b82f6" },
    { id: "cache-write", label: "Cache write", value: model.cacheWriteTokens, displayValue: formatTokens(model.cacheWriteTokens), color: "#f59e0b" },
    { id: "output", label: "Output", value: model.outputTokens, displayValue: formatTokens(model.outputTokens), color: "#8b5cf6" },
  ];

  const effortSegments = model.byEffort.map((e) => ({
    id: e.effort,
    label: e.effort === "none" ? "default" : e.effort,
    value: isCost ? e.costUsd : e.tokens,
    displayValue: isCost ? formatUsd(e.costUsd) : formatTokens(e.tokens),
    color: effortColor(e.effort),
    monoLabel: true,
  }));

  // A model that only ran at Standard has no split to show. Another speed's price is a multiple of the rate below.
  const speedSegments = model.bySpeed.some((entry) => entry.speed !== "standard")
    ? model.bySpeed.map((entry) => {
        const multiplier = speedPriceMultiplier(billedSpeedOf(entry.speed));
        return {
          id: entry.speed,
          label: multiplier === 1 ? entry.label : `${entry.label} (${multiplier}× rate)`,
          value: isCost ? entry.costUsd : entry.tokens,
          displayValue: isCost ? formatUsd(entry.costUsd) : formatTokens(entry.tokens),
          color: SPEED_COLORS[entry.speed],
        };
      })
    : null;

  const topProjects = (() => {
    const top = model.byProject.slice(0, 3);
    const rest = model.byProject.slice(3);
    const items = top.map((p, idx) => ({
      id: p.projectId ?? "workspace",
      label: p.name,
      value: isCost ? p.costUsd : p.tokens,
      displayValue: isCost ? formatUsd(p.costUsd) : formatTokens(p.tokens),
      color: projectColor(idx),
    }));
    if (rest.length) {
      const restVal = rest.reduce((sum, p) => sum + (isCost ? p.costUsd : p.tokens), 0);
      items.push({
        id: "other",
        label: "Other",
        value: restVal,
        displayValue: isCost ? formatUsd(restVal) : formatTokens(restVal),
        color: "#64748b",
      });
    }
    return items;
  })();

  const rateText = model.rate
    ? `${formatRateUsd(model.rate.inputPerMillion)} in · ${formatRateUsd(model.rate.outputPerMillion)} out · ${
        model.rate.cacheReadPerMillion !== null ? `${formatRateUsd(model.rate.cacheReadPerMillion)} cache read` : "inherit cache read"
      } · ${cacheWriteRateText(model.rate)}`
    : "Unpriced (no preset or custom rate configured)";

  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogPrimitive.Portal>
        <DialogPrimitive.Overlay className="fixed inset-0 z-50 bg-black/55 backdrop-blur-[2px] data-[state=open]:animate-in data-[state=closed]:animate-out data-[state=closed]:fade-out-0 data-[state=open]:fade-in-0" />
        <DialogPrimitive.Content className="fixed left-1/2 top-1/2 z-50 flex max-h-[min(90dvh,52rem)] w-[calc(100%-1.5rem)] max-w-[790px] -translate-x-1/2 -translate-y-1/2 flex-col rounded-xl border border-border bg-background text-foreground shadow-2xl outline-none data-[state=open]:animate-in data-[state=open]:fade-in-0 data-[state=open]:zoom-in-95">
          {/* Header */}
          <div className="flex shrink-0 items-start justify-between gap-3 border-b border-border px-5 py-4 md:px-6">
            <div className="min-w-0 space-y-1.5">
              <DialogPrimitive.Title className="flex flex-wrap items-center gap-2 text-base font-semibold tracking-tight md:text-lg">
                <ModelMakerMark maker={model.maker} className="size-5 shrink-0" />
                <span>{model.displayName}</span>
                <code className="break-all font-mono text-xs font-normal text-muted-foreground">{model.modelId}</code>
              </DialogPrimitive.Title>
              <DialogPrimitive.Description className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-muted-foreground">
                <span className="inline-flex items-center gap-1 rounded-md bg-muted px-1.5 py-0.5 text-[11px] font-medium text-foreground/80">
                  <ConnIcon className="size-3" aria-hidden="true" />
                  {model.connectionName}
                </span>
                <span>·</span>
                <span className="tabular-nums">
                  {formatPercent(isCost ? model.shareCost : model.shareTokens)} of total {isCost ? "cost" : "tokens"}
                </span>
                <span>·</span>
                <span className="tabular-nums">
                  {countTogether(model.sessions)} · {formatInteger(model.steps)} model {model.steps === 1 ? "step" : "steps"}
                </span>
                <span
                  className={cn(
                    "inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[11px] font-medium",
                    model.priceSource === "unpriced"
                      ? "border-amber-500/35 bg-amber-500/12 text-amber-700 dark:text-amber-300"
                      : model.priceSource === "custom"
                        ? "border-violet-500/35 bg-violet-500/12 text-violet-600 dark:text-violet-300"
                        : "border-emerald-500/35 bg-emerald-500/12 text-emerald-700 dark:text-emerald-300",
                  )}
                >
                  {model.priceSource !== "unpriced" ? <Check className="size-3" aria-hidden="true" /> : null}
                  {MODEL_PRICE_SOURCE_LABELS[model.priceSource]}
                </span>
              </DialogPrimitive.Description>
            </div>
            <div className="flex shrink-0 items-center gap-1.5">
              <Button type="button" variant="outline" size="sm" className="h-8 gap-1.5 text-xs" onClick={() => onEditPricing(model.modelId)}>
                <SlidersHorizontal className="size-3.5" aria-hidden="true" />
                <span className="hidden sm:inline">Edit pricing</span>
              </Button>
              <DialogPrimitive.Close
                className="flex size-8 cursor-pointer items-center justify-center rounded-md text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
                aria-label="Close"
              >
                <X className="size-4" />
              </DialogPrimitive.Close>
            </div>
          </div>

          {/* Body */}
          <div className="min-h-0 flex-1 space-y-6 overflow-y-auto overscroll-contain px-5 py-5 md:px-6">
            {/* 4-stat KPI strip */}
            <div className="grid grid-cols-2 gap-4 sm:grid-cols-4">
              <div>
                <div className="text-xs text-muted-foreground">API-equivalent cost</div>
                <div className={cn("mt-0.5 text-2xl font-semibold tracking-tight tabular-nums", isUnpriced && "text-amber-600 dark:text-amber-400")}>
                  {isUnpriced ? "Unpriced" : formatUsd(model.costUsd)}
                </div>
              </div>
              <div>
                <div className="text-xs text-muted-foreground">Processed tokens</div>
                <div className="mt-0.5 text-2xl font-semibold tracking-tight tabular-nums">{formatTokens(model.processedTokens)}</div>
              </div>
              <div>
                <div className="text-xs text-muted-foreground">Effective / 1M tokens</div>
                <div className="mt-0.5 text-2xl font-semibold tracking-tight tabular-nums">
                  {model.effectivePerMillionUsd !== null ? formatUsd(model.effectivePerMillionUsd) : "—"}
                </div>
              </div>
              <div>
                <div className="text-xs text-muted-foreground">Cache hit rate</div>
                <div
                  className={cn(
                    "mt-0.5 text-2xl font-semibold tracking-tight tabular-nums",
                    model.cacheHitRate !== null ? "text-emerald-600 dark:text-emerald-400" : "text-muted-foreground",
                  )}
                >
                  {formatPercent(model.cacheHitRate)}
                </div>
              </div>
            </div>

            {/* Single-model trend chart */}
            <div className="space-y-2">
              <div className="flex items-baseline justify-between gap-2">
                <h3 className="text-[13.5px] font-semibold tracking-tight text-foreground">
                  {granularity === "hour" ? "Hourly" : "Daily"} {isCost ? "cost" : "processed tokens"}
                </h3>
                <span className="text-xs text-muted-foreground">{dateRangeLabel}</span>
              </div>
              <UsageChart
                buckets={model.series}
                series={[
                  {
                    id: model.modelId,
                    label: model.displayName,
                    color: accent,
                    values: model.series.map((p) => (isCost ? p.costUsd : p.tokens)),
                    fillOpacity: 0.16,
                  },
                ]}
                height={175}
                formatValue={isCost ? formatUsd : formatTokens}
                formatAxis={isCost ? formatAxisUsd : formatAxisTokens}
                tableCaption={`${model.displayName} usage over time`}
              />
            </div>

            {/* Share bars, two in a row */}
            <div className="grid grid-cols-1 gap-6 sm:grid-cols-2 sm:gap-x-9">
              <UsageShareBar
                title="Cost by token type"
                segments={costByTokenType}
                emptyText={isUnpriced ? "Set a price to estimate cost split" : "No cost recorded"}
              />
              <UsageShareBar title="Tokens by type" segments={tokensByType} />
              <UsageShareBar
                title={isCost ? "Cost by reasoning effort" : "Tokens by reasoning effort"}
                segments={effortSegments}
              />
              {speedSegments ? <UsageShareBar title={isCost ? "Cost by speed" : "Tokens by speed"} segments={speedSegments} /> : null}
              <UsageShareBar title="Top projects" segments={topProjects} />
            </div>
          </div>

          {/* Footer */}
          <div className="flex shrink-0 flex-wrap items-center justify-between gap-3 border-t border-border bg-muted/20 px-5 py-3.5 md:px-6">
            {/* The rates wrap in the room beside the button; a phone has none, so the button goes below them. */}
            <div className="min-w-0 flex-1 basis-72 break-words text-xs text-muted-foreground">
              Active rate (USD / 1M): <code className="ml-1 font-mono text-foreground">{rateText}</code>
            </div>
            <Button type="button" variant="outline" size="sm" className="h-8 gap-1.5 text-xs" onClick={() => onEditPricing(model.modelId)}>
              <SlidersHorizontal className="size-3.5" aria-hidden="true" />
              Edit cost parameters
            </Button>
          </div>
        </DialogPrimitive.Content>
      </DialogPrimitive.Portal>
    </Dialog>
  );
}
