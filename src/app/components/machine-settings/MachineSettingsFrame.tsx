/**
 * The frame of a machine's settings dialog: its header (the machine's icon
 * with its status dot, its label, a badge for
 * its kind and one line about its host), sections with a label, and the
 * danger zone at the end, with one action or several. Generic: the worker
 * menu's settings (workers and remotes) and the browser menu's use it. Put it
 * in ConnectDialogContent (connect-machine/ConnectDialog.tsx) with
 * ConnectDialogBody and Footer.
 */
import type { ReactNode } from "react";
import type { LucideIcon } from "lucide-react";
import { Button } from "@/components/ui/button";
import { DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { cn } from "@/lib/utils";

/** The status dot: connected, not responding, needs an update, or disconnected. */
export type MachineTone = "ok" | "warn" | "error" | "muted";
const DOT: Record<MachineTone, string> = { ok: "bg-emerald-500", warn: "bg-amber-500", error: "bg-destructive", muted: "bg-muted-foreground/45" };

/** The dialog's title: `title` is the machine's label, `badge` its kind ("Worker", "Restricted remote"), `subtitle` its host or why it is away. */
export function MachineSettingsHeader({
  icon: Icon,
  tone,
  title,
  badge,
  subtitle,
}: {
  icon: LucideIcon;
  tone: MachineTone;
  title: ReactNode;
  badge?: ReactNode;
  subtitle: ReactNode;
}) {
  return (
    <DialogHeader className="gap-0 text-left">
      <div className="flex min-w-0 items-start gap-3 pr-7">
        <span aria-hidden className="relative grid size-10 shrink-0 place-items-center rounded-[10px] bg-muted">
          <Icon className="size-[19px]" />
          <span className={cn("absolute -bottom-0.5 -right-0.5 size-2.5 rounded-full ring-2 ring-background", DOT[tone])} />
        </span>
        <div className="min-w-0">
          <DialogTitle className="flex min-w-0 flex-wrap items-center gap-2 text-[17px] font-semibold leading-tight">
            <span className="min-w-0 [overflow-wrap:anywhere]">{title}</span>
            {badge ? (
              <span className="inline-flex items-center gap-1 rounded-full bg-muted-foreground/15 px-[7px] py-0.5 text-[11px] font-semibold text-muted-foreground [&_svg]:size-2.5">
                {badge}
              </span>
            ) : null}
          </DialogTitle>
          <DialogDescription className="mt-1 text-[12.5px] leading-snug [overflow-wrap:anywhere]">{subtitle}</DialogDescription>
        </div>
      </div>
    </DialogHeader>
  );
}

/** A section of the dialog under a rule, with its label and something at the label's end (such as "Saved"). */
export function MachineSection({ label, aside, className, children }: { label?: ReactNode; aside?: ReactNode; className?: string; children: ReactNode }) {
  return (
    <section className={cn("flex min-w-0 flex-col gap-1.5 border-t pt-4", className)}>
      {label ? (
        <div className="flex min-w-0 items-center gap-2">
          <h3 className="text-[13px] font-semibold">{label}</h3>
          {aside ? <span className="ml-auto">{aside}</span> : null}
        </div>
      ) : null}
      {children}
    </section>
  );
}

type DangerActionProps = {
  title: ReactNode;
  actionLabel: string;
  onAction: () => void;
  disabled?: boolean;
  /** A button that only shows something (such as a removal's progress), so it isn't red. */
  neutral?: boolean;
  children: ReactNode;
};

/** One thing the danger zone does: its title, what it does and its button, which asks first. */
export function DangerAction({ title, actionLabel, onAction, disabled = false, neutral = false, children }: DangerActionProps) {
  return (
    <div className="flex min-w-0 flex-wrap items-center gap-x-3.5 gap-y-2 px-3.5 py-3">
      <div className="min-w-0 flex-1 basis-56">
        <h3 className="text-[13px] font-semibold [overflow-wrap:anywhere]">{title}</h3>
        <div className="mt-0.5 text-xs leading-[1.45] text-muted-foreground">{children}</div>
      </div>
      <Button
        type="button"
        variant="outline"
        size="sm"
        className={neutral ? undefined : "border-destructive/45 text-destructive hover:bg-destructive/5 hover:text-destructive"}
        disabled={disabled}
        onClick={onAction}
      >
        {actionLabel}
      </Button>
    </div>
  );
}

/** What shuts the machine down or removes it: a red-edged box with its button, which asks first. */
export function DangerZone(props: DangerActionProps) {
  return (
    <section className="min-w-0 rounded-lg border border-destructive/35">
      <DangerAction {...props} />
    </section>
  );
}

/** The danger zone with several actions (`DangerAction`s), one under the other in one red-edged box. */
export function DangerZoneActions({ children }: { children: ReactNode }) {
  return <section className="min-w-0 divide-y divide-destructive/20 rounded-lg border border-destructive/35">{children}</section>;
}
