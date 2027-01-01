/** Pieces the sections of Settings → This computer share: rows of a card, switch rows, and names for what the app
 * reports. */
import { useId, type ReactNode } from "react";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { cn } from "@/lib/utils";
import { TOUCH_SWITCH } from "@/app/settings/settings-ui";
import type { DesktopInfo } from "../bridge";

/** A server's host, for showing an origin. */
export function hostOf(origin: string): string {
  try {
    return new URL(origin).host || origin;
  } catch {
    return origin;
  }
}

export const PLATFORM_NAMES: Record<DesktopInfo["platform"], string> = { darwin: "macOS", win32: "Windows", linux: "Linux" };

export const BUILD_NAMES: Record<DesktopInfo["build"], string> = {
  official: "Official build",
  fork: "Built from source",
  development: "Development build",
};

/** A card of rows, each a setting or a fact. */
export function Rows({ children, className }: { children: ReactNode; className?: string }) {
  return <div className={cn("min-w-0 divide-y rounded-lg border bg-card px-4", className)}>{children}</div>;
}

/** One row of a card: what it is and a note on the left, its control on the right (under it where the card is narrow);
 * `title`: a tooltip, which also shows over a disabled control. */
export function Row({ label, title, note, control, id }: { label: ReactNode; title?: string; note?: ReactNode; control?: ReactNode; id?: string }) {
  return (
    <div id={id} title={title} className="flex min-w-0 scroll-mt-20 flex-wrap items-center justify-between gap-x-4 gap-y-2 py-3">
      <div className="min-w-0 flex-1 basis-60 space-y-0.5">
        <p className="text-sm font-medium">{label}</p>
        {note ? <div className="break-words text-sm text-muted-foreground">{note}</div> : null}
      </div>
      {control ? <div className="flex shrink-0 flex-wrap items-center gap-2">{control}</div> : null}
    </div>
  );
}

/** A row with a switch, labelled by its label and described by its note; `title`: a tooltip for what needs no room. */
export function SwitchRow({
  label,
  title,
  note,
  checked,
  disabled,
  onChange,
}: {
  label: string;
  title?: string;
  note?: ReactNode;
  checked: boolean;
  disabled?: boolean;
  onChange: (checked: boolean) => void;
}) {
  const id = useId();
  return (
    <div className="flex min-w-0 items-start justify-between gap-4 py-3" title={title}>
      <div className="min-w-0 space-y-0.5">
        <Label htmlFor={id} className="text-sm">
          {label}
        </Label>
        {note ? (
          <p id={`${id}-note`} className="text-sm text-muted-foreground">
            {note}
          </p>
        ) : null}
      </div>
      <Switch
        id={id}
        className={cn("mt-0.5", TOUCH_SWITCH)}
        aria-describedby={note ? `${id}-note` : undefined}
        checked={checked}
        disabled={disabled}
        onCheckedChange={onChange}
      />
    </div>
  );
}
