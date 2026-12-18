/**
 * Pieces the checklist's steps share, in the app's own components and
 * styles: the step footer (Back on the left, the step's actions on the right),
 * callouts, choice cards, numbered commands, and the status card of a machine
 * connecting and what r5d found on it.
 */
import { useEffect, useRef, type ReactNode } from "react";
import { ArrowLeft, CircleAlert, CircleCheck, Info, TriangleAlert, type LucideIcon } from "lucide-react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { CopyCommand, TOUCH_BUTTON } from "@/app/settings/settings-ui";

/** Buttons in a step: 44 px tall on phones. */
export const STEP_BUTTON = TOUCH_BUTTON;

/** A step's lead: one sentence under its title, its first words in bold when they carry the point. */
export function StepLead({ children }: { children: ReactNode }) {
  return <p className="max-w-2xl text-sm leading-relaxed text-muted-foreground [&_strong]:font-semibold [&_strong]:text-foreground">{children}</p>;
}

/** A heading inside a step. */
export function SubHeading({ id, children, className }: { id?: string; children: ReactNode; className?: string }) {
  return (
    <h3 id={id} className={cn("text-sm font-semibold", className)}>
      {children}
    </h3>
  );
}

/** The step's footer: Back on the left; a hint, secondary actions and the one primary action on the right. Stacks on phones. */
export function StepFooter({ onBack, hint, children }: { onBack?: () => void; hint?: ReactNode; children?: ReactNode }) {
  return (
    <div className="mt-6 flex flex-col-reverse gap-3 border-t pt-4 sm:flex-row sm:items-center sm:justify-between">
      {onBack ? (
        <Button type="button" variant="ghost" className={cn(STEP_BUTTON, "self-start")} onClick={onBack}>
          <ArrowLeft aria-hidden />
          Back
        </Button>
      ) : (
        <span aria-hidden />
      )}
      <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-end">
        {hint ? <p className="text-xs text-muted-foreground sm:max-w-64 sm:text-right">{hint}</p> : null}
        {children ? <div className="flex flex-col-reverse gap-2 sm:flex-row [&>*]:w-full sm:[&>*]:w-auto">{children}</div> : null}
      </div>
    </div>
  );
}

const CALLOUT_TONES: Record<"warn" | "info" | "ok" | "error", { box: string; icon: LucideIcon; iconClass: string }> = {
  warn: { box: "border-amber-500/40 bg-amber-500/10", icon: TriangleAlert, iconClass: "text-amber-600 dark:text-amber-400" },
  info: { box: "border-sky-500/40 bg-sky-500/10", icon: Info, iconClass: "text-sky-600 dark:text-sky-400" },
  ok: { box: "border-emerald-500/40 bg-emerald-500/10", icon: CircleCheck, iconClass: "text-emerald-600 dark:text-emerald-400" },
  error: { box: "border-destructive/40 bg-destructive/10", icon: CircleAlert, iconClass: "text-destructive" },
};

/** A titled note in a tone, with actions under it. With `focusOnMount`, it takes focus when it appears (a question asked in place). `icon` replaces the tone's, such as a spinner while the page waits. */
export function Callout({
  tone,
  title,
  children,
  actions,
  focusOnMount = false,
  onEscape,
  className,
  role,
  icon,
  iconClassName,
}: {
  tone: keyof typeof CALLOUT_TONES;
  title: ReactNode;
  children?: ReactNode;
  actions?: ReactNode;
  focusOnMount?: boolean;
  /** Escape closes a question asked in place. */
  onEscape?: () => void;
  className?: string;
  role?: "group" | "status" | "alert";
  icon?: LucideIcon;
  iconClassName?: string;
}) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (focusOnMount) ref.current?.focus();
  }, [focusOnMount]);
  const style = CALLOUT_TONES[tone];
  const Icon = icon ?? style.icon;
  return (
    <div
      ref={ref}
      role={role}
      tabIndex={focusOnMount ? -1 : undefined}
      onKeyDown={
        onEscape
          ? (event) => {
              if (event.key !== "Escape") return;
              event.preventDefault();
              onEscape();
            }
          : undefined
      }
      className={cn("flex min-w-0 gap-3 rounded-lg border px-4 py-3 text-sm outline-none focus-visible:ring-2 focus-visible:ring-ring/50", style.box, className)}
    >
      <Icon aria-hidden className={cn("mt-0.5 size-4 shrink-0", style.iconClass, iconClassName)} />
      <div className="min-w-0 flex-1 space-y-1">
        <p className="font-medium text-foreground">{title}</p>
        {children ? <div className="space-y-1 text-muted-foreground">{children}</div> : null}
        {actions ? <div className="flex flex-col gap-2 pt-2 sm:flex-row sm:flex-wrap">{actions}</div> : null}
      </div>
    </div>
  );
}

/**
 * One choice of a radio group as a card (a fieldset of them, with a legend):
 * an icon, a title and what it means, with the native radio hidden behind it,
 * so arrow keys move between the choices.
 */
export function ChoiceCard({
  name,
  value,
  checked,
  onSelect,
  icon: Icon,
  title,
  children,
}: {
  name: string;
  value: string;
  checked: boolean;
  onSelect: () => void;
  icon: LucideIcon;
  title: ReactNode;
  children?: ReactNode;
}) {
  return (
    <label
      className={cn(
        "flex min-w-0 cursor-pointer items-start gap-3 rounded-lg border p-3 transition-colors has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-ring/50",
        checked ? "border-primary bg-primary/5 ring-1 ring-primary/40" : "bg-background hover:border-foreground/30",
      )}
    >
      <input type="radio" name={name} value={value} checked={checked} onChange={onSelect} className="sr-only" />
      <Icon aria-hidden className={cn("mt-0.5 size-5 shrink-0", checked ? "text-primary" : "text-muted-foreground")} />
      <span className="min-w-0 flex-1 space-y-1">
        <span className="block text-sm font-medium [overflow-wrap:anywhere]">{title}</span>
        {children ? <span className="block text-sm text-muted-foreground">{children}</span> : null}
      </span>
      <span aria-hidden className={cn("mt-0.5 flex size-4 shrink-0 items-center justify-center rounded-full border", checked ? "border-primary" : "border-muted-foreground/50")}>
        {checked ? <span className="size-2 rounded-full bg-primary" /> : null}
      </span>
    </label>
  );
}

export type CommandStep = { title: ReactNode; command: string | null; label: string; note?: ReactNode };

/** Numbered commands, each with a copy button; a command still loading says so. */
export function CommandSteps({ steps, label }: { steps: CommandStep[]; label: string }) {
  return (
    <ol aria-label={label} className="min-w-0 space-y-3">
      {steps.map((step, index) => (
        <li key={step.label} className="flex min-w-0 gap-3">
          <span aria-hidden className="mt-0.5 flex size-5 shrink-0 items-center justify-center rounded-full bg-muted text-[11px] font-medium text-muted-foreground">
            {index + 1}
          </span>
          <div className="min-w-0 flex-1 space-y-1.5">
            <p className="text-sm font-medium">{step.title}</p>
            {step.command ? <CopyCommand command={step.command} label={step.label} /> : <p className="text-xs text-muted-foreground">Loading this environment’s command…</p>}
            {step.note ? <p className="text-xs text-muted-foreground">{step.note}</p> : null}
          </div>
        </li>
      ))}
    </ol>
  );
}

export type DotTone = "ok" | "warn" | "muted" | "error" | "waiting";
const DOT_CLASSES: Record<DotTone, string> = {
  ok: "bg-emerald-500",
  warn: "bg-amber-500",
  error: "bg-destructive",
  muted: "bg-muted-foreground/40",
  waiting: "bg-muted-foreground/40 motion-safe:animate-pulse",
};

export function StatusDot({ tone, className }: { tone: DotTone; className?: string }) {
  return <span aria-hidden className={cn("inline-block size-2 shrink-0 rounded-full", DOT_CLASSES[tone], className)} />;
}

/** A machine's status while the step waits for it, and once it connected. */
export function StatusCard({ tone, title, children }: { tone: DotTone; title: ReactNode; children?: ReactNode }) {
  return (
    <div
      role="status"
      className={cn(
        "min-w-0 rounded-lg border p-4 text-sm",
        tone === "ok" ? "border-emerald-500/40 bg-emerald-500/5" : tone === "warn" ? "border-amber-500/40 bg-amber-500/5" : "bg-card",
      )}
    >
      <p className="flex min-w-0 items-center gap-2 font-medium">
        <StatusDot tone={tone} />
        <span className="min-w-0 [overflow-wrap:anywhere]">{title}</span>
      </p>
      {children ? <div className="mt-2 space-y-2 text-muted-foreground">{children}</div> : null}
    </div>
  );
}

/** What r5d found on a machine: a term and its value per line. */
export function FoundList({ items }: { items: Array<{ icon: LucideIcon; term: string; value: ReactNode }> }) {
  return (
    <ul className="space-y-1.5">
      {items.map(({ icon: Icon, term, value }) => (
        <li key={term} className="flex min-w-0 items-start gap-2 text-xs">
          <Icon aria-hidden className="mt-0.5 size-3.5 shrink-0 text-muted-foreground" />
          <span className="w-16 shrink-0 font-medium text-foreground">{term}</span>
          <div className="min-w-0 flex-1 [overflow-wrap:anywhere]">{value}</div>
        </li>
      ))}
    </ul>
  );
}

/** A name in code, such as a worker label, that never breaks at its hyphens. */
export function NameCode({ children }: { children: ReactNode }) {
  return <code className="whitespace-nowrap rounded bg-muted px-1 py-0.5 font-mono text-[0.85em] text-foreground">{children}</code>;
}

/** "a", "a and b", "a, b and c". */
export function listJoin(items: readonly ReactNode[]): ReactNode[] {
  return items.map((item, index) => (
    <span key={index}>
      {index ? (index === items.length - 1 ? " and " : ", ") : null}
      {item}
    </span>
  ));
}
