import { Bot, Cloud, KeyRound, Route, Server } from "lucide-react";
import type { LucideIcon } from "lucide-react";
import { queryClient } from "@/api/client";
import type { ModelSpeed } from "@ricsam/r5d-api/model-options";
import type { ModelUsageConnectionKind } from "../../../shared/model-pricing";
import type { TokenUsageWindow } from "../../../shared/token-usage";

export function formatUsd(value: number, options?: { compact?: boolean }): string {
  if (!Number.isFinite(value) || value <= 0) return "$0.00";
  if (options?.compact) {
    if (value >= 1_000_000) return `$${(value / 1_000_000).toFixed(2)}M`;
    if (value >= 1_000) return `$${(value / 1_000).toFixed(2)}k`;
  }
  if (value < 0.005) return "<$0.01";
  if (value >= 1_000) {
    return `$${value.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
  }
  return `$${value.toFixed(2)}`;
}

export function formatRateUsd(value: number): string {
  if (!Number.isFinite(value) || value === 0) return "$0.00";
  if (value < 0.01) return `$${value.toFixed(4).replace(/0+$/, "").replace(/\.$/, "")}`;
  return `$${value.toFixed(2)}`;
}

export function formatAxisUsd(value: number): string {
  if (!Number.isFinite(value) || value <= 0) return "0";
  if (value >= 1_000) return `$${(value / 1_000).toFixed(1).replace(/\.0$/, "")}k`;
  if (value >= 10) return `$${Math.round(value)}`;
  if (value >= 1) return `$${value.toFixed(1).replace(/\.0$/, "")}`;
  return `$${value.toFixed(2)}`;
}

export function formatTokens(value: number): string {
  if (!Number.isFinite(value) || value <= 0) return "0";
  if (value >= 1_000_000_000) return `${(value / 1_000_000_000).toFixed(1)}B`;
  if (value >= 1_000_000) return `${(value / 1_000_000).toFixed(1)}M`;
  if (value >= 10_000) return `${Math.round(value / 1_000)}k`;
  if (value >= 1_000) return `${(value / 1_000).toFixed(1)}k`;
  return String(Math.round(value));
}

export function formatAxisTokens(value: number): string {
  if (!Number.isFinite(value) || value <= 0) return "0";
  if (value >= 1_000_000_000) return `${(value / 1_000_000_000).toFixed(1).replace(/\.0$/, "")}B`;
  if (value >= 1_000_000) return `${(value / 1_000_000).toFixed(1).replace(/\.0$/, "")}M`;
  if (value >= 1_000) return `${Math.round(value / 1_000)}k`;
  return String(Math.round(value));
}

export function formatPercent(ratio: number | null | undefined): string {
  if (ratio === null || ratio === undefined || !Number.isFinite(ratio)) return "—";
  const pct = ratio * 100;
  if (pct > 0 && pct < 1) return "<1%";
  return `${Math.round(pct)}%`;
}

export function formatInteger(value: number): string {
  if (!Number.isFinite(value)) return "0";
  return Math.round(value).toLocaleString("en-US");
}

export function formatDateRangeLabel(rangeStartIso: string, rangeEndIso: string, window: TokenUsageWindow, tz: string): string {
  if (window === "24h") return "Last 24 hours";
  try {
    const fmt = new Intl.DateTimeFormat("en-US", { timeZone: tz, month: "short", day: "numeric" });
    const start = fmt.format(new Date(rangeStartIso));
    const end = fmt.format(new Date(rangeEndIso));
    return start === end ? start : `${start} – ${end}`;
  } catch {
    return window === "7d" ? "Last 7 days" : window === "90d" ? "Last 90 days" : "Last 30 days";
  }
}

export function windowDurationLabel(window: TokenUsageWindow): string {
  switch (window) {
    case "24h":
      return "24 hours";
    case "7d":
      return "7 days";
    case "30d":
      return "30 days";
    case "90d":
      return "90 days";
  }
}

export function browserTimeZone(): string {
  try {
    return Intl.DateTimeFormat().resolvedOptions().timeZone || "UTC";
  } catch {
    return "UTC";
  }
}

export const CONNECTION_KIND_COLORS: Record<ModelUsageConnectionKind, string> = {
  open_llm_router: "#8b5cf6",
  your_agents: "#10b981",
  anthropic_api_key: "#d97757",
  openai_api_key: "#3b82f6",
  bedrock: "#f59e0b",
  openai_compatible: "#64748b",
};

const EXTRA_SERIES_COLORS = ["#8b5cf6", "#10b981", "#d97757", "#3b82f6", "#f59e0b", "#06b6d4", "#ec4899", "#64748b"] as const;

export function connectionColor(kind: ModelUsageConnectionKind, index = 0): string {
  if (index === 0) return CONNECTION_KIND_COLORS[kind];
  return CONNECTION_KIND_COLORS[kind] ?? EXTRA_SERIES_COLORS[index % EXTRA_SERIES_COLORS.length]!;
}

export const EFFORT_COLORS: Record<string, string> = {
  max: "#8b5cf6",
  xhigh: "#6366f1",
  high: "#3b82f6",
  medium: "#10b981",
  low: "#f59e0b",
  minimal: "#06b6d4",
  none: "#64748b",
};

export function effortColor(effort: string): string {
  return EFFORT_COLORS[effort.toLowerCase()] ?? "#64748b";
}

export const SPEED_COLORS: Record<ModelSpeed, string> = { standard: "#64748b", fast: "#f59e0b" };

export const PROJECT_COLORS = ["#8b5cf6", "#10b981", "#d97757", "#3b82f6", "#f59e0b", "#64748b"] as const;

export function projectColor(index: number): string {
  return PROJECT_COLORS[index % PROJECT_COLORS.length]!;
}

export function connectionKindIcon(kind: ModelUsageConnectionKind): LucideIcon {
  switch (kind) {
    case "open_llm_router":
      return Route;
    case "your_agents":
      return Bot;
    case "anthropic_api_key":
    case "openai_api_key":
      return KeyRound;
    case "bedrock":
      return Cloud;
    case "openai_compatible":
      return Server;
  }
}

export async function invalidateUsageQueries(): Promise<void> {
  await Promise.all([
    queryClient.invalidateQueries({ queryKey: ["getTokenUsage"] }),
    queryClient.invalidateQueries({ queryKey: ["getModelPrices"] }),
    queryClient.invalidateQueries({ queryKey: ["getSessionUsage"] }),
    queryClient.invalidateQueries({ queryKey: ["getTeamSessionUsage"] }),
  ]);
}
