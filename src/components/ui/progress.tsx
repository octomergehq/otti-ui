import * as React from "react"
import * as ProgressPrimitive from "@radix-ui/react-progress"

import { cn } from "@/lib/utils"

function Progress({
  className,
  value,
  ...props
}: React.ComponentProps<typeof ProgressPrimitive.Root>) {
  // Radix tells assistive technology the value (aria-valuenow) only when the root has it, and refuses one outside 0..max.
  const max = props.max ?? 100
  const exposed = typeof value === "number" && Number.isFinite(value) ? Math.min(max, Math.max(0, value)) : null
  return (
    <ProgressPrimitive.Root
      data-slot="progress"
      value={exposed}
      className={cn(
        "bg-primary/20 relative h-2 w-full overflow-hidden rounded-full",
        className
      )}
      {...props}
    >
      <ProgressPrimitive.Indicator
        data-slot="progress-indicator"
        className="bg-primary h-full w-full flex-1 transition-all"
        style={{ transform: `translateX(-${100 - (value || 0)}%)` }}
      />
    </ProgressPrimitive.Root>
  )
}

export { Progress }
