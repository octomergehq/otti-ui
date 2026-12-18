import { useId, useMemo, useRef, useState } from "react";
import { cn } from "@/lib/utils";

export type UsageChartSeries = {
  id: string;
  label: string;
  color: string;
  values: number[];
  fillOpacity?: number;
};

export type UsageChartBucket = {
  bucket: string;
  label: string;
  fullLabel: string;
};

/** Compute a clean human-friendly Y-axis ceiling (1, 1.5, 2, 2.5, 3, 4, 5, 6, 8, 10 × 10^n). */
function niceCeiling(maxValue: number): number {
  if (!Number.isFinite(maxValue) || maxValue <= 0) return 1;
  const exp = Math.floor(Math.log10(maxValue));
  const base = Math.pow(10, exp);
  const frac = maxValue / base;
  const steps = [1, 1.2, 1.5, 2, 2.5, 3, 4, 5, 6, 8, 10];
  for (const step of steps) {
    if (frac <= step) return step * base;
  }
  return 10 * base;
}

/**
 * Fritsch-Carlson monotone cubic Hermite spline path through `(x, y)` points.
 * Guarantees smooth editorial curves with zero overshoot below the baseline.
 */
function monotoneSplinePath(points: Array<{ x: number; y: number }>, baselineY: number): string {
  if (!points.length) return "";
  if (points.length === 1) return `M ${points[0]!.x.toFixed(2)} ${points[0]!.y.toFixed(2)}`;
  if (points.length === 2) {
    return `M ${points[0]!.x.toFixed(2)} ${points[0]!.y.toFixed(2)} L ${points[1]!.x.toFixed(2)} ${points[1]!.y.toFixed(2)}`;
  }

  const n = points.length;
  const dx: number[] = [];
  const dy: number[] = [];
  const slopes: number[] = [];
  for (let i = 0; i < n - 1; i++) {
    const dxi = Math.max(0.0001, points[i + 1]!.x - points[i]!.x);
    const dyi = points[i + 1]!.y - points[i]!.y;
    dx.push(dxi);
    dy.push(dyi);
    slopes.push(dyi / dxi);
  }

  const m: number[] = new Array(n).fill(0);
  m[0] = slopes[0]!;
  m[n - 1] = slopes[n - 2]!;
  for (let i = 1; i < n - 1; i++) {
    if (slopes[i - 1]! * slopes[i]! <= 0) {
      m[i] = 0;
    } else {
      m[i] = (slopes[i - 1]! + slopes[i]!) / 2;
    }
  }

  for (let i = 0; i < n - 1; i++) {
    const s = slopes[i]!;
    if (Math.abs(s) < 1e-9) {
      m[i] = 0;
      m[i + 1] = 0;
    } else {
      const a = m[i]! / s;
      const b = m[i + 1]! / s;
      const hypot = a * a + b * b;
      if (hypot > 9) {
        const tau = 3 / Math.sqrt(hypot);
        m[i] = tau * a * s;
        m[i + 1] = tau * b * s;
      }
    }
  }

  const clampY = (y: number) => Math.min(baselineY, Math.max(2, y));
  let d = `M ${points[0]!.x.toFixed(2)} ${points[0]!.y.toFixed(2)}`;
  for (let i = 0; i < n - 1; i++) {
    const p0 = points[i]!;
    const p1 = points[i + 1]!;
    const h = dx[i]!;
    const cp1x = p0.x + h / 3;
    const cp1y = clampY(p0.y + (m[i]! * h) / 3);
    const cp2x = p1.x - h / 3;
    const cp2y = clampY(p1.y - (m[i + 1]! * h) / 3);
    d += ` C ${cp1x.toFixed(2)} ${cp1y.toFixed(2)}, ${cp2x.toFixed(2)} ${cp2y.toFixed(2)}, ${p1.x.toFixed(2)} ${p1.y.toFixed(2)}`;
  }
  return d;
}

function pickXTickIndices(count: number, maxTicks: number): number[] {
  if (count <= 0) return [];
  if (count <= maxTicks) return Array.from({ length: count }, (_, i) => i);
  const indices: number[] = [];
  const step = (count - 1) / (maxTicks - 1);
  for (let i = 0; i < maxTicks; i++) {
    indices.push(Math.round(i * step));
  }
  return [...new Set(indices)];
}

export function UsageChart({
  buckets,
  series,
  height = 220,
  formatValue,
  formatAxis,
  emptyLabel = "No usage recorded in this period",
  tableCaption,
  className,
}: {
  buckets: readonly UsageChartBucket[];
  series: readonly UsageChartSeries[];
  height?: number;
  formatValue: (value: number) => string;
  formatAxis: (value: number) => string;
  emptyLabel?: string;
  tableCaption: string;
  className?: string;
}) {
  const gradPrefix = useId();
  const plotRef = useRef<HTMLDivElement>(null);
  const [hoverIndex, setHoverIndex] = useState<number | null>(null);

  const n = buckets.length;
  const maxRaw = useMemo(() => {
    let max = 0;
    for (const s of series) {
      for (const v of s.values) {
        if (v > max) max = v;
      }
    }
    return max;
  }, [series]);

  const ceiling = useMemo(() => niceCeiling(maxRaw * 1.08), [maxRaw]);
  const yTicks = useMemo(
    () => [
      { value: ceiling, ratio: 0, label: formatAxis(ceiling) },
      { value: ceiling / 2, ratio: 0.5, label: formatAxis(ceiling / 2) },
      { value: 0, ratio: 1, label: "0" },
    ],
    [ceiling, formatAxis],
  );

  // Use a stable virtual coordinate width of 720 for crisp vector strokes (`vectorEffect="non-scaling-stroke"`).
  const VB_W = 720;
  const PAD_TOP = 10;
  const PAD_BOTTOM = 4;
  const plotH = Math.max(80, height - PAD_TOP - PAD_BOTTOM);
  const baselineY = PAD_TOP + plotH;

  const xOf = (index: number) => (n <= 1 ? VB_W / 2 : (index / (n - 1)) * VB_W);
  const yOf = (value: number) => {
    if (ceiling <= 0 || value <= 0) return baselineY;
    const clamped = Math.min(1, Math.max(0, value / ceiling));
    return PAD_TOP + (1 - clamped) * plotH;
  };

  const renderedSeries = useMemo(() => {
    return series.map((s) => {
      const pts = Array.from({ length: n }, (_, i) => ({
        x: xOf(i),
        y: yOf(s.values[i] ?? 0),
        value: s.values[i] ?? 0,
      }));
      const linePath = monotoneSplinePath(pts, baselineY);
      const areaPath =
        pts.length >= 2
          ? `${linePath} L ${pts[pts.length - 1]!.x.toFixed(2)} ${baselineY.toFixed(2)} L ${pts[0]!.x.toFixed(2)} ${baselineY.toFixed(2)} Z`
          : "";
      return { ...s, pts, linePath, areaPath };
    });
  }, [series, n, ceiling, baselineY]);

  const xTickIndices = useMemo(() => pickXTickIndices(n, n <= 7 ? n : 5), [n]);

  const updateHoverFromClientX = (clientX: number) => {
    const el = plotRef.current;
    if (!el || n === 0) return;
    const rect = el.getBoundingClientRect();
    if (rect.width <= 0) return;
    const frac = Math.min(1, Math.max(0, (clientX - rect.left) / rect.width));
    const idx = n === 1 ? 0 : Math.round(frac * (n - 1));
    setHoverIndex(idx);
  };

  const hoverBucket = hoverIndex !== null ? buckets[hoverIndex] : null;
  const hoverPercent = hoverIndex !== null && n > 1 ? (hoverIndex / (n - 1)) * 100 : 50;
  const tooltipOnLeft = hoverPercent > 58;

  const hoverRows = useMemo(() => {
    if (hoverIndex === null) return [];
    return series
      .map((s) => ({ id: s.id, label: s.label, color: s.color, value: s.values[hoverIndex] ?? 0 }))
      .filter((row) => row.value > 0 || series.length === 1)
      .sort((a, b) => b.value - a.value);
  }, [hoverIndex, series]);

  const hoverTotal = useMemo(() => hoverRows.reduce((sum, row) => sum + row.value, 0), [hoverRows]);

  if (maxRaw <= 0 || n === 0) {
    return (
      <div
        className={cn(
          "flex flex-col items-center justify-center rounded-xl border border-dashed border-border/80 bg-muted/20 px-4 text-center text-sm text-muted-foreground",
          className,
        )}
        style={{ height: height + 24 }}
      >
        {emptyLabel}
      </div>
    );
  }

  return (
    <div className={cn("relative flex flex-col gap-1.5 select-none", className)}>
      <div className="flex items-stretch gap-2.5">
        {/* Y-axis labels */}
        <div className="relative w-11 shrink-0" style={{ height }}>
          {yTicks.map((tick) => (
            <span
              key={tick.label + tick.ratio}
              className="absolute right-0 -translate-y-1/2 text-[11px] tabular-nums text-muted-foreground"
              style={{ top: PAD_TOP + tick.ratio * plotH }}
            >
              {tick.label}
            </span>
          ))}
        </div>

        {/* Interactive SVG Plot */}
        <div
          ref={plotRef}
          className="relative min-w-0 flex-1 cursor-crosshair touch-pan-y"
          style={{ height }}
          onPointerMove={(e) => updateHoverFromClientX(e.clientX)}
          onPointerDown={(e) => updateHoverFromClientX(e.clientX)}
          onPointerLeave={() => setHoverIndex(null)}
        >
          <svg
            viewBox={`0 0 ${VB_W} ${height}`}
            preserveAspectRatio="none"
            className="block h-full w-full overflow-visible"
            aria-hidden="true"
          >
            <defs>
              {renderedSeries.map((s, idx) => (
                <linearGradient key={s.id} id={`${gradPrefix}-${idx}`} x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0%" stopColor={s.color} stopOpacity={s.fillOpacity ?? 0.14} />
                  <stop offset="100%" stopColor={s.color} stopOpacity={0} />
                </linearGradient>
              ))}
            </defs>

            {/* Horizontal grid lines */}
            {yTicks.map((tick) => {
              const y = PAD_TOP + tick.ratio * plotH;
              return (
                <line
                  key={`grid-${tick.ratio}`}
                  x1={0}
                  x2={VB_W}
                  y1={y}
                  y2={y}
                  className="stroke-border/70"
                  strokeWidth={1}
                  vectorEffect="non-scaling-stroke"
                />
              );
            })}

            {/* Area fills */}
            {renderedSeries.map((s, idx) =>
              s.areaPath ? <path key={`area-${s.id}`} d={s.areaPath} fill={`url(#${gradPrefix}-${idx})`} /> : null,
            )}

            {/* Smooth monotone stroke lines */}
            {renderedSeries.map((s) =>
              s.linePath ? (
                <path
                  key={`line-${s.id}`}
                  d={s.linePath}
                  fill="none"
                  stroke={s.color}
                  strokeWidth={2}
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  vectorEffect="non-scaling-stroke"
                />
              ) : null,
            )}

            {/* Active hover cursor line */}
            {hoverIndex !== null ? (
              <line
                x1={xOf(hoverIndex)}
                x2={xOf(hoverIndex)}
                y1={PAD_TOP}
                y2={baselineY}
                className="stroke-muted-foreground/60"
                strokeWidth={1}
                strokeDasharray="3 3"
                vectorEffect="non-scaling-stroke"
              />
            ) : null}
          </svg>

          {/* Crisp HTML hover dots (un-distorted circles regardless of aspect ratio) */}
          {hoverIndex !== null
            ? renderedSeries.map((s) => {
                const pt = s.pts[hoverIndex];
                if (!pt || (pt.value <= 0 && series.length > 1)) return null;
                return (
                  <span
                    key={`dot-${s.id}`}
                    className="pointer-events-none absolute size-2.5 -translate-x-1/2 -translate-y-1/2 rounded-full ring-2 ring-background"
                    style={{
                      left: `${hoverPercent}%`,
                      top: pt.y,
                      backgroundColor: s.color,
                    }}
                  />
                );
              })
            : null}

          {/* Floating interactive tooltip */}
          {hoverIndex !== null && hoverBucket ? (
            <div
              className="pointer-events-none absolute top-1 z-20 w-52 max-w-full rounded-lg border border-border bg-popover/95 px-3 py-2.5 text-xs shadow-lg backdrop-blur-md"
              style={{
                left: tooltipOnLeft
                  ? `clamp(0px, calc(${hoverPercent}% - 12px - 13rem), max(0px, calc(100% - 13rem)))`
                  : `clamp(0px, calc(${hoverPercent}% + 12px), max(0px, calc(100% - 13rem)))`,
              }}
            >
              <div className="mb-1.5 font-semibold text-foreground">{hoverBucket.fullLabel}</div>
              {hoverRows.length ? (
                <div className="space-y-1">
                  {hoverRows.map((row) => (
                    <div key={row.id} className="flex items-center justify-between gap-2">
                      <span className="flex min-w-0 items-center gap-1.5 text-muted-foreground">
                        <span className="size-2 shrink-0 rounded-full" style={{ backgroundColor: row.color }} />
                        <span className="truncate">{row.label}</span>
                      </span>
                      <span className="shrink-0 font-medium tabular-nums text-foreground">{formatValue(row.value)}</span>
                    </div>
                  ))}
                </div>
              ) : (
                <div className="text-muted-foreground">No usage</div>
              )}
              {hoverRows.length > 1 ? (
                <div className="mt-1.5 flex items-center justify-between border-t border-border pt-1.5 font-semibold tabular-nums text-foreground">
                  <span>Total</span>
                  <span>{formatValue(hoverTotal)}</span>
                </div>
              ) : null}
            </div>
          ) : null}
        </div>
      </div>

      {/* X-axis tick labels */}
      <div className="flex items-center justify-between pl-[54px] text-[11px] uppercase tracking-wider text-muted-foreground">
        {xTickIndices.map((idx) => (
          <span key={buckets[idx]!.bucket} className="tabular-nums">
            {buckets[idx]!.label}
          </span>
        ))}
      </div>

      {/* Accessible screen-reader data table: wrapped in a block sr-only box because display:table ignores width:1px and overflow:hidden and would widen the document on mobile. */}
      <div className="sr-only left-0 top-0">
        <table>
          <caption>{tableCaption}</caption>
          <thead>
            <tr>
              <th>Period</th>
              {series.map((s) => (
                <th key={s.id}>{s.label}</th>
              ))}
            </tr>
          </thead>
          <tbody>
            {buckets.map((bucket, idx) => (
              <tr key={bucket.bucket}>
                <td>{bucket.fullLabel}</td>
                {series.map((s) => (
                  <td key={s.id}>{formatValue(s.values[idx] ?? 0)}</td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
