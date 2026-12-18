/**
 * The frame of a dialog that connects a machine to the account: "Add a
 * worker or remote" (src/app/components/AddWorker.tsx, from the worker menus
 * and Settings → Workers) and the browser menu's "Connect a browser".
 * Generic pieces only: a title with its icon and what to do, a scrolling body
 * (choices, requirements, the numbered command steps of CommandSteps.tsx),
 * and a footer that says what the dialog waits for, with its buttons; once
 * the machine connects, a card that says so. What it connects and how it
 * notices is the caller's.
 *
 * The same pieces make a panel in a page (ConnectPanel: the onboarding's
 * Worker step shows "Add a worker" there): a card with the dialog's body and
 * footer, in the page's flow instead of over it.
 *
 * Layout: 640 px wide, the body scrolls on a
 * short screen while the footer stays, and every size and colour comes from
 * the app's tokens, so the dark theme needs nothing of its own.
 */
import { createContext, useContext, useId, type ComponentProps, type ReactNode } from "react";
import { Check, type LucideIcon } from "lucide-react";
import { DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group";
import { cn } from "@/lib/utils";

/** Where the pieces are: in a modal dialog (ConnectDialogContent) or a panel in a page (ConnectPanel). */
export type ConnectFrame = "dialog" | "panel";
const ConnectFrameContext = createContext<ConnectFrame>("dialog");

/** The frame the pieces are in, for a flow that shows in both (a dialog's Close has no place in a page). */
export function useConnectFrame(): ConnectFrame {
  return useContext(ConnectFrameContext);
}

/** The dialog's panel: put ConnectDialogBody and ConnectDialogFooter in it. */
export function ConnectDialogContent({ className, children, ...props }: ComponentProps<typeof DialogContent>) {
  return (
    <DialogContent
      className={cn("flex max-h-[calc(100dvh-2rem)] flex-col gap-0 overflow-hidden rounded-[10px] p-0 sm:max-w-[640px]", className)}
      {...props}
    >
      {children}
    </DialogContent>
  );
}

/** The same frame in a page: a card with ConnectDialogBody and ConnectDialogFooter in it, named by `label`. */
export function ConnectPanel({ label, className, children }: { label: string; className?: string; children: ReactNode }) {
  return (
    <ConnectFrameContext.Provider value="panel">
      <section aria-label={label} className={cn("flex min-w-0 flex-col overflow-hidden rounded-[10px] border bg-background", className)}>
        {children}
      </section>
    </ConnectFrameContext.Provider>
  );
}

/** The scrolling part: the header, then the steps. In a panel the page scrolls, and a phone gets narrower margins. */
export function ConnectDialogBody({ className, children }: { className?: string; children: ReactNode }) {
  const frame = useConnectFrame();
  return (
    <div
      className={cn(
        "flex min-w-0 flex-col gap-4 pb-[18px] pt-[22px]",
        frame === "dialog" ? "min-h-0 flex-1 overflow-y-auto px-6" : "px-4 sm:px-6",
        className,
      )}
    >
      {children}
    </div>
  );
}

/** The title with its icon, and what the person does here: the dialog's own title and description, a heading in a panel. */
export function ConnectDialogHeader({ icon: Icon, title, description }: { icon: LucideIcon; title: ReactNode; description: ReactNode }) {
  const frame = useConnectFrame();
  const icon = (
    <span aria-hidden className="grid size-[30px] shrink-0 place-items-center rounded-lg bg-muted">
      <Icon className="size-4" />
    </span>
  );
  if (frame === "panel")
    return (
      <div className="min-w-0">
        <h3 className="flex items-center gap-2.5 text-lg font-semibold leading-tight tracking-[-0.01em]">
          {icon}
          <span className="min-w-0">{title}</span>
        </h3>
        <p className="mt-1.5 text-[13.5px] leading-normal text-muted-foreground">{description}</p>
      </div>
    );
  return (
    <DialogHeader className="gap-0 text-left">
      <DialogTitle className="flex items-center gap-2.5 pr-8 text-lg font-semibold leading-tight tracking-[-0.01em]">
        {icon}
        <span className="min-w-0">{title}</span>
      </DialogTitle>
      <DialogDescription className="mt-1.5 pr-[30px] text-[13.5px] leading-normal">{description}</DialogDescription>
    </DialogHeader>
  );
}

/** The footer: what the dialog waits for (ConnectStatus) and its buttons, if any. */
export function ConnectDialogFooter({ status, children }: { status: ReactNode; children?: ReactNode }) {
  const frame = useConnectFrame();
  return (
    <div className={cn("flex shrink-0 flex-wrap items-center gap-x-2.5 gap-y-2 border-t bg-muted/50 py-3 pr-4", frame === "dialog" ? "pl-6" : "pl-4 sm:pl-6")}>
      <div className="min-w-0 flex-1">{status}</div>
      {children ? <div className="ml-auto flex shrink-0 flex-wrap items-center justify-end gap-2.5">{children}</div> : null}
    </div>
  );
}

/** "Waiting for macbook-pro to connect…" with an amber pulse, or a green dot once connected. Bold text names the machine. */
export function ConnectStatus({ tone, children }: { tone: "waiting" | "connected"; children: ReactNode }) {
  return (
    <p role="status" className="flex min-w-0 items-center gap-[9px] text-[13px] text-muted-foreground [&_b]:font-semibold [&_b]:text-foreground">
      <span
        aria-hidden
        className={cn(
          "size-2 shrink-0 rounded-full ring-4",
          tone === "connected" ? "bg-emerald-500 ring-emerald-500/20" : "bg-amber-500 ring-amber-500/20 motion-safe:animate-pulse",
        )}
      />
      <span className="min-w-0 [overflow-wrap:anywhere]">{children}</span>
    </p>
  );
}

export type ConnectChoice<T extends string> = { value: T; icon: LucideIcon; title: string; description: string };

/** Two or more choices as radio cards, such as Worker or Remote. */
export function ChoiceCards<T extends string>({
  label,
  value,
  onChange,
  choices,
  disabled = false,
  columns = 2,
}: {
  label: string;
  value: T;
  onChange: (value: T) => void;
  choices: ReadonlyArray<ConnectChoice<T>>;
  disabled?: boolean;
  /** Side by side from the sm breakpoint (2), or stacked (1). */
  columns?: 1 | 2;
}) {
  const id = useId();
  return (
    <RadioGroup
      value={value}
      onValueChange={(next) => onChange(next as T)}
      aria-label={label}
      disabled={disabled}
      className={cn("grid min-w-0 gap-2", columns === 2 && choices.length > 1 && "sm:grid-cols-2")}
    >
      {choices.map((choice) => {
        const Icon = choice.icon;
        const chosen = value === choice.value;
        return (
          <label
            key={choice.value}
            htmlFor={`${id}-${choice.value}`}
            className={cn(
              "flex min-w-0 cursor-pointer items-start gap-2.5 rounded-lg border bg-background px-3 pb-[11px] pt-2.5 transition-colors hover:border-foreground/30",
              chosen && "border-primary bg-primary/[0.04] ring-1 ring-primary/45 hover:border-primary",
            )}
          >
            <RadioGroupItem id={`${id}-${choice.value}`} value={choice.value} className="mt-px" />
            <span className="min-w-0">
              <span className="flex items-center gap-1.5 text-[13.5px] font-semibold leading-[18px]">
                <Icon aria-hidden className="size-3.5 shrink-0 text-muted-foreground" />
                {choice.title}
              </span>
              <span className="mt-0.5 block text-xs leading-[1.45] text-muted-foreground">{choice.description}</span>
            </span>
          </label>
        );
      })}
    </RadioGroup>
  );
}

/** Once the machine connected: a green card with what connected, and what to do with it (`children`). */
export function ConnectedCard({ title, subtitle, children }: { title: ReactNode; subtitle?: ReactNode; children?: ReactNode }) {
  return (
    <section className="flex min-w-0 flex-col gap-3 rounded-[10px] border border-emerald-500/45 bg-emerald-500/[0.06] p-3.5">
      <div className="flex min-w-0 items-center gap-2.5">
        <span aria-hidden className="grid size-[26px] shrink-0 place-items-center rounded-full bg-emerald-500 text-white">
          <Check className="size-[15px]" strokeWidth={3} />
        </span>
        <div className="min-w-0">
          <p className="text-[14.5px] font-semibold [overflow-wrap:anywhere]">{title}</p>
          {subtitle ? <p className="text-xs text-muted-foreground">{subtitle}</p> : null}
        </div>
      </div>
      {children}
    </section>
  );
}

/** The connected machine as its menu will show it, inside ConnectedCard. */
export function ConnectedPreview({ children }: { children: ReactNode }) {
  return <div className="min-w-0 rounded-lg border bg-background p-1">{children}</div>;
}
