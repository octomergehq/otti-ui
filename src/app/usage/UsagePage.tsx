import { useMemo, useState } from "react";
import { useDocumentTitle } from "@/app/document-title";
import { keepPreviousData } from "@tanstack/react-query";
import {
  AlertCircle,
  BarChart3,
  ChevronRight,
  Folder,
  Info,
  Loader2,
  RefreshCw,
  SlidersHorizontal,
} from "lucide-react";
import { api } from "@/api/client";
import { apiErrorMessage } from "@/api/api-error";
import { ModelMakerMark } from "@/app/components/ModelMakerMark";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import type { TokenUsageModelRow, TokenUsageWindow } from "../../../shared/token-usage";
import {
  browserTimeZone,
  connectionColor,
  connectionKindIcon,
  effortColor,
  formatAxisTokens,
  formatAxisUsd,
  formatDateRangeLabel,
  formatInteger,
  formatPercent,
  formatTokens,
  formatUsd,
  projectColor,
  windowDurationLabel,
} from "./format";
import { ModelCostParametersDialog } from "./ModelCostParametersDialog";
import { ModelDetailDialog } from "./ModelDetailDialog";
import { UsageChart } from "./UsageChart";
import { UsageShareBar } from "./UsageShareBar";

type MetricMode = "cost" | "tokens";
type BreakdownTab = "model" | "project" | "period";

const WINDOWS: readonly TokenUsageWindow[] = ["24h", "7d", "30d", "90d"];

type PriceModalState = {
  open: boolean;
  initialSearch: string;
  initialConnection: string;
  initialUnpricedOnly: boolean;
};

export function UsagePage() {
  const [window, setWindow] = useState<TokenUsageWindow>("30d");
  const [metric, setMetric] = useState<MetricMode>("cost");
  const [breakdown, setBreakdown] = useState<BreakdownTab>("model");
  const [projectId, setProjectId] = useState<string>("");
  const [connectionKey, setConnectionKey] = useState<string>("");
  const [selectedModelKey, setSelectedModelKey] = useState<string | null>(null);
  const [showAllMobileModels, setShowAllMobileModels] = useState(false);
  const [priceModal, setPriceModal] = useState<PriceModalState>({
    open: false,
    initialSearch: "",
    initialConnection: "all",
    initialUnpricedOnly: false,
  });

  const tz = useMemo(() => browserTimeZone(), []);

  useDocumentTitle("Usage");

  const usageQuery = api.getTokenUsage.useQuery({
    queryKey: ["getTokenUsage", window, projectId, connectionKey, tz],
    queryData: {
      query: {
        window,
        tz,
        ...(projectId ? { projectId } : {}),
        ...(connectionKey ? { connectionKey } : {}),
      },
    },
    placeholderData: keepPreviousData,
    refetchInterval: (query) => {
      const payload = query.state.data?.status === 200 ? query.state.data.payload : null;
      return payload?.backfilling ? 8_000 : false;
    },
  });

  const data = usageQuery.data?.status === 200 ? usageQuery.data.payload : null;
  const isCost = metric === "cost";

  const openPriceModal = (opts?: Partial<Omit<PriceModalState, "open">>) => {
    setPriceModal({
      open: true,
      initialSearch: opts?.initialSearch ?? "",
      initialConnection: opts?.initialConnection ?? "all",
      initialUnpricedOnly: opts?.initialUnpricedOnly ?? false,
    });
  };

  // Assign stable distinct colors for connections in the current view
  const connectionColors = useMemo(() => {
    const map = new Map<string, string>();
    if (!data) return map;
    data.byConnection.forEach((conn, idx) => {
      map.set(conn.key, connectionColor(conn.kind, idx));
    });
    return map;
  }, [data]);

  const dateRangeLabel = useMemo(() => {
    if (!data) return "";
    return formatDateRangeLabel(data.rangeStart, data.rangeEnd, data.window, data.tz);
  }, [data]);

  const selectedModel: TokenUsageModelRow | null = useMemo(() => {
    if (!data || !selectedModelKey) return null;
    return data.byModel.find((m) => `${m.modelId}\u0000${m.connectionKey}` === selectedModelKey) ?? null;
  }, [data, selectedModelKey]);

  const activeProjectName = useMemo(() => {
    if (!projectId) return "All projects";
    if (projectId === "workspace") return "No project";
    return data?.filterOptions.projects.find((p) => p.id === projectId)?.name ?? "Selected project";
  }, [projectId, data]);

  const activeConnectionName = useMemo(() => {
    if (!connectionKey) return "All connections";
    return data?.filterOptions.connections.find((c) => c.key === connectionKey)?.name ?? "Selected connection";
  }, [connectionKey, data]);

  // Multi-series data for the main chart (top connections)
  const chartSeries = useMemo(() => {
    if (!data) return [];
    return data.byConnection
      .filter((conn) => (isCost ? !conn.unpriced || conn.costUsd > 0 : conn.tokens > 0))
      .map((conn, idx) => ({
        id: conn.key,
        label: conn.name,
        color: connectionColors.get(conn.key) ?? connectionColor(conn.kind, idx),
        values: data.series.map((pt) => {
          const entry = pt.byConnection[conn.key];
          if (!entry) return 0;
          return isCost ? entry.costUsd : entry.tokens;
        }),
      }));
  }, [data, isCost, connectionColors]);

  const sortedModels = useMemo(() => {
    if (!data) return [];
    const copy = [...data.byModel];
    if (!isCost) {
      copy.sort((a, b) => b.processedTokens - a.processedTokens || b.costUsd - a.costUsd);
    }
    return copy;
  }, [data, isCost]);

  const sortedProjects = useMemo(() => {
    if (!data) return [];
    const copy = [...data.byProject];
    if (!isCost) {
      copy.sort((a, b) => b.processedTokens - a.processedTokens || b.costUsd - a.costUsd);
    }
    return copy;
  }, [data, isCost]);

  const activePeriodRows = useMemo(() => {
    if (!data) return [];
    return [...data.series].reverse().filter((pt) => pt.steps > 0 || pt.totalTokens > 0);
  }, [data]);

  const maxModelValue = useMemo(() => {
    if (!sortedModels.length) return 1;
    return Math.max(
      1e-9,
      ...sortedModels.map((m) => (isCost ? (m.rate !== null ? m.costUsd : 0) : m.processedTokens)),
    );
  }, [sortedModels, isCost]);

  const maxProjectValue = useMemo(() => {
    if (!sortedProjects.length) return 1;
    return Math.max(1e-9, ...sortedProjects.map((p) => (isCost ? p.costUsd : p.processedTokens)));
  }, [sortedProjects, isCost]);

  const maxPeriodValue = useMemo(() => {
    if (!activePeriodRows.length) return 1;
    return Math.max(1e-9, ...activePeriodRows.map((p) => (isCost ? p.totalUsd : p.totalTokens)));
  }, [activePeriodRows, isCost]);

  const shareBarLeft = useMemo(() => {
    if (!data) return [];
    if (isCost) {
      return [
        { id: "cache-read", label: "Cache read", value: data.byTokenType.cacheReadUsd, displayValue: formatUsd(data.byTokenType.cacheReadUsd), color: "var(--muted-foreground)" },
        { id: "output", label: "Output", value: data.byTokenType.outputUsd, displayValue: formatUsd(data.byTokenType.outputUsd), color: "var(--foreground)" },
        { id: "input", label: "Input", value: data.byTokenType.uncachedInputUsd, displayValue: formatUsd(data.byTokenType.uncachedInputUsd), color: "#64748b" },
        { id: "cache-write", label: "Cache write", value: data.byTokenType.cacheWriteUsd, displayValue: formatUsd(data.byTokenType.cacheWriteUsd), color: "#94a3b8" },
      ];
    }
    return [
      { id: "cache-read", label: "Cache read", value: data.byTokenType.cacheReadTokens, displayValue: formatTokens(data.byTokenType.cacheReadTokens), color: "#10b981" },
      { id: "input", label: "Uncached input", value: data.byTokenType.uncachedInputTokens, displayValue: formatTokens(data.byTokenType.uncachedInputTokens), color: "#3b82f6" },
      { id: "cache-write", label: "Cache write", value: data.byTokenType.cacheWriteTokens, displayValue: formatTokens(data.byTokenType.cacheWriteTokens), color: "#f59e0b" },
      { id: "output", label: "Output", value: data.byTokenType.outputTokens, displayValue: formatTokens(data.byTokenType.outputTokens), color: "#8b5cf6" },
    ];
  }, [data, isCost]);

  const shareBarRight = useMemo(() => {
    if (!data) return [];
    if (isCost) {
      return data.byEffort.map((e) => ({
        id: e.effort,
        label: e.effort === "none" ? "default" : e.effort,
        value: e.costUsd,
        displayValue: formatUsd(e.costUsd),
        color: effortColor(e.effort),
        monoLabel: true,
      }));
    }
    return data.byConnection.map((conn, idx) => ({
      id: conn.key,
      label: conn.name,
      value: conn.tokens,
      displayValue: formatTokens(conn.tokens),
      color: connectionColors.get(conn.key) ?? connectionColor(conn.kind, idx),
    }));
  }, [data, isCost, connectionColors]);

  const heroValue = data ? (isCost ? formatUsd(data.totals.totalUsd) : formatTokens(data.totals.processedTokens)) : "—";
  const hasAnyData = (data?.totals.steps ?? 0) > 0;
  const unpricedPct = data ? Math.round(data.totals.unpricedShare * 100) : 0;

  return (
    <main className="relative h-full min-h-0 flex-1 overflow-y-auto overflow-x-hidden overscroll-contain bg-background text-foreground" aria-labelledby="usage-page-heading">
      <div className="mx-auto flex w-full max-w-[1200px] flex-col gap-6 px-4 pb-16 pt-4 md:gap-7 md:px-8 md:pt-5">
        {/* Top Bar */}
        <header className="flex flex-col gap-3 border-b border-border/80 pb-4 lg:flex-row lg:items-center lg:justify-between">
          {/* Left: Title + Breadcrumb Filters */}
          <div className="flex flex-wrap items-center justify-between gap-2 lg:justify-start">
            <div className="flex items-center gap-2">
              <h1 id="usage-page-heading" className="text-[17px] font-semibold tracking-tight text-foreground md:text-lg">
                Usage
              </h1>
              {usageQuery.isFetching && data ? (
                <Loader2 className="size-3.5 animate-spin text-muted-foreground" aria-label="Refreshing usage" />
              ) : null}
            </div>

            {/* Mobile quick Prices button on same top row */}
            <Button
              type="button"
              variant="outline"
              size="sm"
              className="relative h-7 gap-1.5 px-2.5 text-xs lg:hidden"
              onClick={() => openPriceModal()}
            >
              <SlidersHorizontal className="size-3.5" aria-hidden="true" />
              Prices
              {(data?.totals.unpricedModelCount ?? 0) > 0 ? (
                <span className="size-1.5 rounded-full bg-amber-500" aria-hidden="true" />
              ) : null}
            </Button>

            {/* Desktop inline breadcrumb filters */}
            <div className="hidden items-center gap-1.5 lg:flex">
              <span className="text-sm text-muted-foreground/45" aria-hidden="true">/</span>
              <select
                aria-label="Filter by project"
                value={projectId}
                onChange={(e) => setProjectId(e.target.value)}
                className="h-7 max-w-[180px] cursor-pointer rounded-md border border-transparent bg-transparent px-2 text-xs font-medium text-muted-foreground transition-colors hover:border-border hover:bg-muted/50 hover:text-foreground focus:border-border focus:outline-none"
              >
                <option value="">All projects</option>
                {(data?.filterOptions.projects ?? []).map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name}
                  </option>
                ))}
              </select>
              <span className="text-sm text-muted-foreground/45" aria-hidden="true">/</span>
              <select
                aria-label="Filter by connection"
                value={connectionKey}
                onChange={(e) => setConnectionKey(e.target.value)}
                className="h-7 max-w-[190px] cursor-pointer rounded-md border border-transparent bg-transparent px-2 text-xs font-medium text-muted-foreground transition-colors hover:border-border hover:bg-muted/50 hover:text-foreground focus:border-border focus:outline-none"
              >
                <option value="">All connections</option>
                {(data?.filterOptions.connections ?? []).map((c) => (
                  <option key={c.key} value={c.key}>
                    {c.name}
                  </option>
                ))}
              </select>
            </div>
          </div>

          {/* Right: Period, Metric, Model prices */}
          <div className="flex flex-wrap items-center justify-between gap-2 lg:justify-end">
            {dateRangeLabel ? (
              <span className="hidden text-xs tabular-nums text-muted-foreground xl:inline">{dateRangeLabel}</span>
            ) : null}

            {/* Period selector */}
            <div className="inline-flex flex-1 items-center rounded-lg border border-border bg-muted/40 p-0.5 sm:flex-none" role="group" aria-label="Time window">
              {WINDOWS.map((w) => (
                <button
                  key={w}
                  type="button"
                  onClick={() => setWindow(w)}
                  aria-pressed={window === w}
                  className={cn(
                    "h-7 flex-1 cursor-pointer rounded-md px-2.5 text-xs font-medium tabular-nums transition-colors sm:flex-none",
                    window === w ? "bg-background text-foreground shadow-xs" : "text-muted-foreground hover:text-foreground",
                  )}
                >
                  {w}
                </button>
              ))}
            </div>

            {/* Metric toggle */}
            <div className="inline-flex items-center rounded-lg border border-border bg-muted/40 p-0.5" role="group" aria-label="Primary metric">
              <button
                type="button"
                onClick={() => setMetric("cost")}
                aria-pressed={isCost}
                className={cn(
                  "h-7 cursor-pointer rounded-md px-2.5 text-xs font-medium transition-colors",
                  isCost ? "bg-background text-foreground shadow-xs" : "text-muted-foreground hover:text-foreground",
                )}
              >
                Cost
              </button>
              <button
                type="button"
                onClick={() => setMetric("tokens")}
                aria-pressed={!isCost}
                className={cn(
                  "h-7 cursor-pointer rounded-md px-2.5 text-xs font-medium transition-colors",
                  !isCost ? "bg-background text-foreground shadow-xs" : "text-muted-foreground hover:text-foreground",
                )}
              >
                Tokens
              </button>
            </div>

            {/* Desktop Model prices button */}
            <Button
              type="button"
              variant="outline"
              size="sm"
              className="relative hidden h-8 gap-1.5 text-xs lg:inline-flex"
              onClick={() => openPriceModal()}
            >
              <SlidersHorizontal className="size-3.5" aria-hidden="true" />
              Model prices
              {(data?.totals.unpricedModelCount ?? 0) > 0 ? (
                <span className="size-1.5 rounded-full bg-amber-500" title={`${data!.totals.unpricedModelCount} unpriced`} />
              ) : null}
            </Button>
          </div>

          {/* Mobile/tablet filter selects row */}
          <div className="flex items-center gap-2 lg:hidden">
            <select
              aria-label="Filter by project"
              value={projectId}
              onChange={(e) => setProjectId(e.target.value)}
              className="h-7 min-w-0 flex-1 rounded-md border border-border bg-muted/30 px-2 text-xs font-medium text-foreground outline-none"
            >
              <option value="">All projects</option>
              {(data?.filterOptions.projects ?? []).map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name}
                </option>
              ))}
            </select>
            <select
              aria-label="Filter by connection"
              value={connectionKey}
              onChange={(e) => setConnectionKey(e.target.value)}
              className="h-7 min-w-0 flex-1 rounded-md border border-border bg-muted/30 px-2 text-xs font-medium text-foreground outline-none"
            >
              <option value="">All connections</option>
              {(data?.filterOptions.connections ?? []).map((c) => (
                <option key={c.key} value={c.key}>
                  {c.name}
                </option>
              ))}
            </select>
          </div>
        </header>

        {/* Subtle backfill indicator if historical sessions are still indexing */}
        {data?.backfilling ? (
          <div className="flex items-center justify-between gap-3 rounded-lg border border-border bg-muted/30 px-3.5 py-2 text-xs text-muted-foreground">
            <span className="flex items-center gap-2">
              <Loader2 className="size-3.5 animate-spin text-muted-foreground" aria-hidden="true" />
              Indexing older conversation history in the background… totals update automatically.
            </span>
            <button
              type="button"
              onClick={() => void usageQuery.refetch()}
              className="inline-flex cursor-pointer items-center gap-1 font-medium text-foreground hover:underline"
            >
              <RefreshCw className="size-3" aria-hidden="true" />
              Refresh
            </button>
          </div>
        ) : null}

        {/* Loading / Error states */}
        {usageQuery.isLoading && !data ? (
          <div className="flex flex-col items-center justify-center gap-2 py-24 text-sm text-muted-foreground">
            <Loader2 className="size-5 animate-spin" />
            <span>Loading token usage…</span>
          </div>
        ) : usageQuery.isError && !data ? (
          <div className="flex flex-col items-center justify-center gap-3 rounded-xl border border-border bg-card py-16 text-center">
            <AlertCircle className="size-6 text-destructive" aria-hidden="true" />
            <div className="space-y-1">
              <p className="text-sm font-medium text-foreground">Could not load usage stats</p>
              <p className="text-xs text-muted-foreground">{apiErrorMessage(usageQuery.error, "Unexpected error loading token usage.")}</p>
            </div>
            <Button type="button" variant="outline" size="sm" onClick={() => void usageQuery.refetch()}>
              Try again
            </Button>
          </div>
        ) : data && !hasAnyData ? (
          <div className="flex flex-col items-center justify-center gap-4 rounded-xl border border-dashed border-border bg-muted/15 px-6 py-20 text-center">
            <div className="flex size-11 items-center justify-center rounded-full border border-border bg-background text-muted-foreground">
              <BarChart3 className="size-5" aria-hidden="true" />
            </div>
            <div className="max-w-md space-y-1.5">
              <h2 className="text-base font-semibold tracking-tight text-foreground">No model usage in this period</h2>
              <p className="text-sm text-muted-foreground">
                {projectId || connectionKey
                  ? "No completed model steps match the active filters in this window. Try clearing filters or expanding the time range."
                  : "Completed agent turns automatically record token usage and API-equivalent cost estimates here."}
              </p>
            </div>
            <div className="flex flex-wrap items-center justify-center gap-2">
              {projectId || connectionKey ? (
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => {
                    setProjectId("");
                    setConnectionKey("");
                  }}
                >
                  Clear filters
                </Button>
              ) : null}
              {window !== "90d" ? (
                <Button type="button" variant="outline" size="sm" onClick={() => setWindow("90d")}>
                  View last 90 days
                </Button>
              ) : null}
              <Button type="button" variant="outline" size="sm" onClick={() => openPriceModal()}>
                <SlidersHorizontal className="mr-1.5 size-3.5" aria-hidden="true" />
                Configure model prices
              </Button>
            </div>
          </div>
        ) : data ? (
          <>
            {/* Hero 2-Column Split */}
            <section className="grid grid-cols-1 gap-7 lg:grid-cols-[310px_minmax(0,1fr)] lg:gap-10">
              {/* Left: Hero Figure + Connections list */}
              <div className="flex min-w-0 flex-col gap-6">
                <div>
                  <div className="text-4xl font-semibold leading-[1.05] tracking-[-0.03em] tabular-nums text-foreground md:text-[42px]">
                    {heroValue}
                  </div>
                  <div className="mt-2 flex flex-wrap items-center gap-1.5 text-xs text-muted-foreground">
                    <span className="tabular-nums">
                      {formatInteger(data.totals.sessions)} {data.totals.sessions === 1 ? "session" : "sessions"} · {formatInteger(data.totals.steps)}{" "}
                      {data.totals.steps === 1 ? "step" : "steps"}
                      {isCost ? (data.zeroSubscriptionCosts ? " · Direct API only" : " · API estimate") : ""}
                    </span>
                    {isCost && data.totals.unpricedTokens > 0 ? (
                      <button
                        type="button"
                        onClick={() => openPriceModal({ initialUnpricedOnly: true })}
                        className="inline-flex cursor-pointer items-center gap-1 rounded-full border border-amber-500/35 bg-amber-500/12 px-2 py-0.5 text-[11px] font-medium text-amber-700 transition-colors hover:bg-amber-500/20 dark:text-amber-300"
                      >
                        <Info className="size-3" aria-hidden="true" />
                        {unpricedPct < 1 ? "<1%" : `${unpricedPct}%`} unpriced
                      </button>
                    ) : null}
                  </div>
                </div>

                {/* Connections ranked list */}
                <div className="flex flex-col gap-3.5">
                  {data.byConnection.map((conn, idx) => {
                    const ConnIcon = connectionKindIcon(conn.kind);
                    const dotColor = connectionColors.get(conn.key) ?? connectionColor(conn.kind, idx);
                    const isFiltered = connectionKey === conn.key;
                    return (
                      <div key={conn.key} className="group flex flex-col gap-0.5">
                        <div className="flex items-center justify-between gap-2">
                          <button
                            type="button"
                            onClick={() => setConnectionKey(isFiltered ? "" : conn.key)}
                            className={cn(
                              "flex min-w-0 cursor-pointer items-center gap-2 text-left transition-opacity hover:opacity-80",
                              isFiltered && "underline decoration-muted-foreground/60 underline-offset-4",
                            )}
                            title={isFiltered ? "Show all connections" : `Filter by ${conn.name}`}
                          >
                            <span className="size-2 shrink-0 rounded-full" style={{ backgroundColor: dotColor }} />
                            <ConnIcon className="size-3.5 shrink-0 text-muted-foreground" aria-hidden="true" />
                            <span className="truncate text-[13.5px] font-medium text-foreground">{conn.name}</span>
                            <span className="shrink-0 text-[11.5px] tabular-nums text-muted-foreground">{conn.sessions}</span>
                          </button>
                          <span
                            className={cn(
                              "shrink-0 text-[13.5px] font-semibold tabular-nums",
                              isCost && conn.unpriced ? "font-medium text-muted-foreground" : "text-foreground",
                            )}
                          >
                            {isCost ? (conn.unpriced ? "Unpriced" : formatUsd(conn.costUsd)) : formatTokens(conn.tokens)}
                          </span>
                        </div>
                        <div className="flex items-center gap-1.5 pl-4 text-xs tabular-nums text-muted-foreground">
                          {isCost ? (
                            conn.unpriced ? (
                              <>
                                <span>{formatTokens(conn.tokens)} tokens</span>
                                <span>·</span>
                                <button
                                  type="button"
                                  onClick={() => openPriceModal({ initialConnection: conn.name, initialUnpricedOnly: true })}
                                  className="cursor-pointer font-medium text-amber-700 hover:underline dark:text-amber-300"
                                >
                                  Set price
                                </button>
                              </>
                            ) : (
                              <span>
                                {formatPercent(conn.shareCost)} of cost · {formatTokens(conn.tokens)} tokens
                              </span>
                            )
                          ) : (
                            <span>
                              {formatPercent(conn.shareTokens)} of tokens · {conn.unpriced ? "Unpriced" : `${formatUsd(conn.costUsd)} est.`}
                            </span>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>

              {/* Right: Multi-series trend chart */}
              <div className="flex min-w-0 flex-col gap-2.5">
                <div className="flex flex-wrap items-baseline justify-between gap-x-2 gap-y-0.5">
                  <h2 className="text-[13.5px] font-semibold tracking-tight text-foreground">
                    {data.granularity === "hour" ? "Hourly" : "Daily"}{" "}
                    {isCost ? "API-equivalent cost" : "processed tokens"}
                  </h2>
                  <span className="text-xs text-muted-foreground">
                    {activeProjectName}
                    {connectionKey ? ` · ${activeConnectionName}` : ""} · {windowDurationLabel(data.window)}
                  </span>
                </div>
                <UsageChart
                  buckets={data.series}
                  series={chartSeries}
                  height={215}
                  formatValue={isCost ? formatUsd : formatTokens}
                  formatAxis={isCost ? formatAxisUsd : formatAxisTokens}
                  emptyLabel={
                    isCost && data.totals.unpricedTokens > 0
                      ? "Usage in this window is unpriced — configure model rates to plot costs"
                      : "No usage recorded in this period"
                  }
                  tableCaption={`${isCost ? "Estimated cost" : "Processed tokens"} over ${windowDurationLabel(data.window)}`}
                />
              </div>
            </section>

            {/* Totals KPI Strip — 5 columns desktop, compact 2-col card on mobile */}
            <section aria-label="Token totals">
              <div className="grid grid-cols-2 gap-3 rounded-xl border border-border/70 bg-muted/25 px-4 py-3.5 md:grid-cols-5 md:gap-5 md:px-5">
                <div className="flex flex-col gap-0.5">
                  <span className="text-[11.5px] text-muted-foreground">Processed tokens</span>
                  <span className="text-[17px] font-semibold tracking-tight tabular-nums text-foreground md:text-lg">
                    {formatTokens(data.totals.processedTokens)}
                  </span>
                </div>

                <div className="flex flex-col gap-0.5">
                  <span className="text-[11.5px] text-muted-foreground">Cached input</span>
                  <div className="flex flex-wrap items-baseline gap-1.5">
                    <span className="text-[17px] font-semibold tracking-tight tabular-nums text-foreground md:text-lg">
                      {data.totals.cacheHitRate === null && data.totals.processedTokens > 0
                        ? "—"
                        : formatTokens(data.totals.cacheReadTokens)}
                    </span>
                    {data.totals.cacheHitRate !== null ? (
                      <span className="text-[11.5px] tabular-nums text-muted-foreground">{formatPercent(data.totals.cacheHitRate)} hit</span>
                    ) : null}
                  </div>
                </div>

                <div className="flex flex-col gap-0.5">
                  <span className="text-[11.5px] text-muted-foreground">Uncached input</span>
                  <div className="flex flex-wrap items-baseline gap-1.5">
                    <span className="text-[17px] font-semibold tracking-tight tabular-nums text-foreground md:text-lg">
                      {formatTokens(data.totals.uncachedInputTokens)}
                    </span>
                    {data.totals.cacheWriteTokens > 0 ? (
                      <span className="text-[11.5px] tabular-nums text-muted-foreground">
                        +{formatTokens(data.totals.cacheWriteTokens)} write
                      </span>
                    ) : null}
                  </div>
                </div>

                <div className="flex flex-col gap-0.5">
                  <span className="text-[11.5px] text-muted-foreground">Output tokens</span>
                  <span className="text-[17px] font-semibold tracking-tight tabular-nums text-foreground md:text-lg">
                    {formatTokens(data.totals.outputTokens)}
                  </span>
                </div>

                <div className="col-span-2 flex flex-col gap-0.5 border-t border-border/60 pt-2.5 md:col-span-1 md:border-t-0 md:pt-0">
                  <span className="text-[11.5px] text-muted-foreground">Prompt cache savings</span>
                  <span className="text-[17px] font-semibold tracking-tight tabular-nums text-emerald-600 dark:text-emerald-400 md:text-lg">
                    {formatUsd(data.totals.cacheSavingsUsd)}
                  </span>
                </div>
              </div>
            </section>

            {/* Segmented Share Bars */}
            <section className="grid grid-cols-1 gap-7 md:grid-cols-2 md:gap-11">
              <UsageShareBar
                title={isCost ? "Cost by token type" : "Tokens by type"}
                segments={shareBarLeft}
                emptyText={isCost ? "No priced cost in this period" : "No tokens in this period"}
              />
              <UsageShareBar
                title={isCost ? "Cost by reasoning effort" : "Tokens by connection"}
                note={isCost ? "Default & per-turn" : undefined}
                segments={shareBarRight}
              />
            </section>

            {/* Breakdown Section */}
            <section className="flex min-w-0 flex-col gap-3">
              <div className="flex items-center justify-between gap-3">
                <h2 className="text-[13.5px] font-semibold tracking-tight text-foreground">Breakdown</h2>
                <div className="inline-flex items-center rounded-lg border border-border bg-muted/40 p-0.5" role="tablist" aria-label="Breakdown grouping">
                  {(
                    [
                      ["model", "Model"],
                      ["project", "Project"],
                      ["period", data.granularity === "hour" ? "Hour" : "Day"],
                    ] as const
                  ).map(([tabId, label]) => (
                    <button
                      key={tabId}
                      type="button"
                      role="tab"
                      aria-selected={breakdown === tabId}
                      onClick={() => setBreakdown(tabId)}
                      className={cn(
                        "h-7 cursor-pointer rounded-md px-2.5 text-xs font-medium transition-colors",
                        breakdown === tabId ? "bg-background text-foreground shadow-xs" : "text-muted-foreground hover:text-foreground",
                      )}
                    >
                      {label}
                    </button>
                  ))}
                </div>
              </div>

              {/* MODEL BREAKDOWN */}
              {breakdown === "model" ? (
                <>
                  {/* Desktop Table */}
                  <div className="hidden overflow-x-auto md:block">
                    <table className="w-full border-collapse text-[13.5px]">
                      <thead>
                        <tr className="border-b border-border text-[11.5px] font-medium text-muted-foreground">
                          <th className="w-8 px-2.5 py-2 text-left">#</th>
                          <th className="w-[52%] px-2.5 py-2 text-left">Model</th>
                          <th className="px-2.5 py-2 text-right">Cache hit</th>
                          <th className="px-2.5 py-2 text-right">{isCost ? "Cost" : "Tokens"}</th>
                          <th className="px-2.5 py-2 text-right">Share</th>
                          <th className="px-2.5 py-2 text-right">{isCost ? "Tokens" : "Est. cost"}</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-border/60">
                        {sortedModels.map((m, idx) => {
                          const rowKey = `${m.modelId}\u0000${m.connectionKey}`;
                          const accent = connectionColors.get(m.connectionKey) ?? connectionColor(m.connectionKind, idx);
                          const isUnpriced = m.rate === null;
                          const metricVal = isCost ? (isUnpriced ? 0 : m.costUsd) : m.processedTokens;
                          const pctWidth = Math.min(100, Math.max(metricVal > 0 ? 2 : 0, (metricVal / maxModelValue) * 100));
                          return (
                            <tr
                              key={rowKey}
                              onClick={() => setSelectedModelKey(rowKey)}
                              className="cursor-pointer transition-colors hover:bg-muted/35"
                            >
                              <td className="px-2.5 py-3 text-left text-xs tabular-nums text-muted-foreground">{idx + 1}</td>
                              <td className="px-2.5 py-3 text-left">
                                <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
                                  <ModelMakerMark maker={m.maker} reserve className="size-4 shrink-0" />
                                  <span className="font-medium text-foreground">{m.displayName}</span>
                                  <code className="font-mono text-[11.5px] text-muted-foreground">{m.modelId}</code>
                                  <span className="rounded bg-muted px-1.5 py-0.5 text-[11px] font-medium text-muted-foreground">
                                    {m.connectionName}
                                  </span>
                                  {m.priceSource === "custom" ? (
                                    <span className="rounded-full border border-violet-500/35 bg-violet-500/12 px-2 py-0.5 text-[10.5px] font-medium text-violet-600 dark:text-violet-300">
                                      Custom rate
                                    </span>
                                  ) : m.priceSource === "subscription_zero" ? (
                                    <span className="rounded-full border border-emerald-500/35 bg-emerald-500/12 px-2 py-0.5 text-[10.5px] font-medium text-emerald-700 dark:text-emerald-300">
                                      $0 mode
                                    </span>
                                  ) : null}
                                </div>
                                <div className="ml-6 mt-1.5 h-[2.5px] max-w-[220px] overflow-hidden rounded-full bg-border/60">
                                  <div className="h-full rounded-full" style={{ width: `${pctWidth}%`, backgroundColor: accent }} />
                                </div>
                              </td>
                              <td className="px-2.5 py-3 text-right tabular-nums text-muted-foreground">{formatPercent(m.cacheHitRate)}</td>
                              <td className="px-2.5 py-3 text-right font-medium tabular-nums text-foreground">
                                {isCost ? (
                                  isUnpriced ? (
                                    <button
                                      type="button"
                                      onClick={(e) => {
                                        e.stopPropagation();
                                        openPriceModal({ initialSearch: m.modelId });
                                      }}
                                      className="inline-flex cursor-pointer items-center rounded-md border border-amber-500/35 bg-amber-500/12 px-2 py-0.5 text-xs font-medium text-amber-700 transition-colors hover:bg-amber-500/20 dark:text-amber-300"
                                    >
                                      Set price
                                    </button>
                                  ) : (
                                    formatUsd(m.costUsd)
                                  )
                                ) : (
                                  formatTokens(m.processedTokens)
                                )}
                              </td>
                              <td className="px-2.5 py-3 text-right tabular-nums text-muted-foreground">
                                {isCost ? (isUnpriced ? "—" : formatPercent(m.shareCost)) : formatPercent(m.shareTokens)}
                              </td>
                              <td className="px-2.5 py-3 text-right tabular-nums text-muted-foreground">
                                {isCost ? formatTokens(m.processedTokens) : isUnpriced ? "Unpriced" : formatUsd(m.costUsd)}
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>

                  {/* Mobile Stacked Model List */}
                  <div className="flex flex-col divide-y divide-border/70 rounded-xl border border-border/70 bg-card md:hidden">
                    {(showAllMobileModels ? sortedModels : sortedModels.slice(0, 5)).map((m) => {
                      const rowKey = `${m.modelId}\u0000${m.connectionKey}`;
                      const isUnpriced = m.rate === null;
                      return (
                        <button
                          key={rowKey}
                          type="button"
                          onClick={() => setSelectedModelKey(rowKey)}
                          className="flex w-full cursor-pointer items-center justify-between gap-3 px-3.5 py-3 text-left transition-colors active:bg-muted/40"
                        >
                          <div className="flex min-w-0 items-center gap-2.5">
                            <ModelMakerMark maker={m.maker} reserve className="size-4 shrink-0" />
                            <div className="min-w-0">
                              <div className="truncate text-[13px] font-medium text-foreground">{m.displayName}</div>
                              <div className="truncate text-[11px] text-muted-foreground">
                                {m.connectionName}
                                {m.cacheHitRate !== null ? ` · ${formatPercent(m.cacheHitRate)} cache` : ""}
                              </div>
                            </div>
                          </div>
                          <div className="flex shrink-0 items-center gap-2">
                            <div className="text-right tabular-nums">
                              <div className={cn("text-[13px] font-semibold", isCost && isUnpriced ? "text-amber-600 dark:text-amber-400" : "text-foreground")}>
                                {isCost ? (isUnpriced ? "Unpriced" : formatUsd(m.costUsd)) : formatTokens(m.processedTokens)}
                              </div>
                              <div className="text-[11px] text-muted-foreground">
                                {isCost ? formatTokens(m.processedTokens) : isUnpriced ? "Unpriced" : formatUsd(m.costUsd)}
                              </div>
                            </div>
                            <ChevronRight className="size-3.5 text-muted-foreground/60" aria-hidden="true" />
                          </div>
                        </button>
                      );
                    })}
                    {sortedModels.length > 5 ? (
                      <button
                        type="button"
                        onClick={() => setShowAllMobileModels((prev) => !prev)}
                        className="w-full cursor-pointer py-2.5 text-center text-xs font-medium text-primary"
                      >
                        {showAllMobileModels ? "Show top 5" : `See all ${sortedModels.length} models`}
                      </button>
                    ) : null}
                  </div>
                </>
              ) : null}

              {/* PROJECT BREAKDOWN */}
              {breakdown === "project" ? (
                <div className="overflow-x-auto">
                  <table className="w-full border-collapse text-[13.5px]">
                    <thead>
                      <tr className="border-b border-border text-[11.5px] font-medium text-muted-foreground">
                        <th className="w-8 px-2.5 py-2 text-left">#</th>
                        <th className="w-[52%] px-2.5 py-2 text-left">Project</th>
                        <th className="hidden px-2.5 py-2 text-right sm:table-cell">Cache hit</th>
                        <th className="px-2.5 py-2 text-right">{isCost ? "Cost" : "Tokens"}</th>
                        <th className="hidden px-2.5 py-2 text-right sm:table-cell">Share</th>
                        <th className="px-2.5 py-2 text-right">{isCost ? "Tokens" : "Est. cost"}</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-border/60">
                      {sortedProjects.map((p, idx) => {
                        const targetFilterId = p.projectId ?? "workspace";
                        const accent = projectColor(idx);
                        const metricVal = isCost ? p.costUsd : p.processedTokens;
                        const pctWidth = Math.min(100, Math.max(metricVal > 0 ? 2 : 0, (metricVal / maxProjectValue) * 100));
                        return (
                          <tr
                            key={targetFilterId}
                            onClick={() => setProjectId(projectId === targetFilterId ? "" : targetFilterId)}
                            className="cursor-pointer transition-colors hover:bg-muted/35"
                            title={projectId === targetFilterId ? "Clear project filter" : `Filter by ${p.name}`}
                          >
                            <td className="px-2.5 py-3 text-left text-xs tabular-nums text-muted-foreground">{idx + 1}</td>
                            <td className="px-2.5 py-3 text-left">
                              <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
                                <Folder className="size-3.5 shrink-0 text-muted-foreground" aria-hidden="true" />
                                <span className="font-medium text-foreground">{p.name}</span>
                                <span className="rounded bg-muted px-1.5 py-0.5 text-[11px] font-medium tabular-nums text-muted-foreground">
                                  {p.sessions} {p.sessions === 1 ? "session" : "sessions"}
                                </span>
                                {p.topModels.length ? (
                                  <span className="hidden text-xs text-muted-foreground lg:inline">{p.topModels.join(", ")}</span>
                                ) : null}
                              </div>
                              <div className="ml-5 mt-1.5 h-[2.5px] max-w-[220px] overflow-hidden rounded-full bg-border/60">
                                <div className="h-full rounded-full" style={{ width: `${pctWidth}%`, backgroundColor: accent }} />
                              </div>
                            </td>
                            <td className="hidden px-2.5 py-3 text-right tabular-nums text-muted-foreground sm:table-cell">
                              {formatPercent(p.cacheHitRate)}
                            </td>
                            <td className="px-2.5 py-3 text-right font-medium tabular-nums text-foreground">
                              {isCost ? formatUsd(p.costUsd) : formatTokens(p.processedTokens)}
                            </td>
                            <td className="hidden px-2.5 py-3 text-right tabular-nums text-muted-foreground sm:table-cell">
                              {formatPercent(isCost ? p.shareCost : p.shareTokens)}
                            </td>
                            <td className="px-2.5 py-3 text-right tabular-nums text-muted-foreground">
                              {isCost ? formatTokens(p.processedTokens) : formatUsd(p.costUsd)}
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              ) : null}

              {/* DAY / HOUR BREAKDOWN */}
              {breakdown === "period" ? (
                <div className="overflow-x-auto">
                  <table className="w-full border-collapse text-[13.5px]">
                    <thead>
                      <tr className="border-b border-border text-[11.5px] font-medium text-muted-foreground">
                        <th className="w-[46%] px-2.5 py-2 text-left">{data.granularity === "hour" ? "Hour" : "Date"}</th>
                        <th className="px-2.5 py-2 text-right">Steps</th>
                        <th className="hidden px-2.5 py-2 text-right sm:table-cell">Cache hit</th>
                        <th className="px-2.5 py-2 text-right">{isCost ? "Cost" : "Tokens"}</th>
                        <th className="px-2.5 py-2 text-right">{isCost ? "Tokens" : "Est. cost"}</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-border/60">
                      {activePeriodRows.map((pt) => {
                        const metricVal = isCost ? pt.totalUsd : pt.totalTokens;
                        const pctWidth = Math.min(100, Math.max(metricVal > 0 ? 2 : 0, (metricVal / maxPeriodValue) * 100));
                        return (
                          <tr key={pt.bucket} className="transition-colors hover:bg-muted/25">
                            <td className="px-2.5 py-2.5 text-left">
                              <div className="font-medium text-foreground">{pt.fullLabel}</div>
                              <div className="mt-1.5 h-[2.5px] max-w-[220px] overflow-hidden rounded-full bg-border/60">
                                <div className="h-full rounded-full bg-violet-500" style={{ width: `${pctWidth}%` }} />
                              </div>
                            </td>
                            <td className="px-2.5 py-2.5 text-right tabular-nums text-muted-foreground">{formatInteger(pt.steps)}</td>
                            <td className="hidden px-2.5 py-2.5 text-right tabular-nums text-muted-foreground sm:table-cell">
                              {formatPercent(pt.cacheHitRate)}
                            </td>
                            <td className="px-2.5 py-2.5 text-right font-medium tabular-nums text-foreground">
                              {isCost ? formatUsd(pt.totalUsd) : formatTokens(pt.totalTokens)}
                            </td>
                            <td className="px-2.5 py-2.5 text-right tabular-nums text-muted-foreground">
                              {isCost ? formatTokens(pt.totalTokens) : formatUsd(pt.totalUsd)}
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              ) : null}
            </section>
          </>
        ) : null}
      </div>

      {/* Single-Model Drill-Down Dialog */}
      <ModelDetailDialog
        model={selectedModel}
        metric={metric}
        dateRangeLabel={dateRangeLabel}
        granularity={data?.granularity ?? "day"}
        onClose={() => setSelectedModelKey(null)}
        onEditPricing={(modelId) => {
          setSelectedModelKey(null);
          openPriceModal({ initialSearch: modelId });
        }}
      />

      {/* Model Cost Parameters & Presets Modal / Mobile Sheet */}
      <ModelCostParametersDialog
        open={priceModal.open}
        onOpenChange={(open) => setPriceModal((prev) => ({ ...prev, open }))}
        initialSearch={priceModal.initialSearch}
        initialConnection={priceModal.initialConnection}
        initialUnpricedOnly={priceModal.initialUnpricedOnly}
      />
    </main>
  );
}
