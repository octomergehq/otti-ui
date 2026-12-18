import { cn } from "@/lib/utils";

export type UsageShareSegment = {
  id: string;
  label: string;
  value: number;
  displayValue: string;
  color: string;
  monoLabel?: boolean;
};

export function UsageShareBar({
  title,
  note,
  segments,
  emptyText = "No data in this window",
  className,
}: {
  title: string;
  note?: string;
  segments: readonly UsageShareSegment[];
  emptyText?: string;
  className?: string;
}) {
  const nonZero = segments.filter((seg) => seg.value > 0);
  const total = nonZero.reduce((sum, seg) => sum + seg.value, 0);

  return (
    <div className={cn("flex flex-col gap-2.5", className)}>
      <div className="flex items-baseline justify-between gap-2">
        <h3 className="text-[13.5px] font-semibold tracking-tight text-foreground">{title}</h3>
        {note ? <span className="text-xs text-muted-foreground">{note}</span> : null}
      </div>

      {total > 0 ? (
        <>
          <div className="flex h-2 w-full gap-[2px]" role="img" aria-label={title}>
            {nonZero.map((seg, index) => (
              <div
                key={seg.id}
                style={{
                  flex: seg.value,
                  backgroundColor: seg.color,
                  minWidth: 3,
                }}
                className={cn(
                  "h-full transition-all duration-300",
                  index === 0 && index === nonZero.length - 1
                    ? "rounded-full"
                    : index === 0
                      ? "rounded-l-full rounded-r-[2px]"
                      : index === nonZero.length - 1
                        ? "rounded-r-full rounded-l-[2px]"
                        : "rounded-[2px]",
                )}
                title={`${seg.label}: ${seg.displayValue}`}
              />
            ))}
          </div>

          <div className="flex flex-wrap gap-x-4 gap-y-1.5 text-xs tabular-nums">
            {nonZero.map((seg) => (
              <span key={seg.id} className="inline-flex items-center gap-1.5">
                <span className="size-2 shrink-0 rounded-[2px]" style={{ backgroundColor: seg.color }} />
                <span className={cn("text-muted-foreground", seg.monoLabel && "font-mono text-[11.5px]")}>{seg.label}</span>
                <span className="font-medium text-foreground">{seg.displayValue}</span>
              </span>
            ))}
          </div>
        </>
      ) : (
        <div className="space-y-2">
          <div className="h-2 w-full rounded-full bg-muted/70" />
          <p className="text-xs text-muted-foreground">{emptyText}</p>
        </div>
      )}
    </div>
  );
}
