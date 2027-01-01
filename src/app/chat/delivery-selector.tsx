/**
 * Send's split buttons. While the agent works, waits or can resume, Send is a split button whose second half shows how
 * the message reaches the agent (Queue, Steer or Stop and send) and a chevron, and opens the menu of deliveries; the first half
 * sends with it (`SendWithDelivery`). That menu can end with an action that isn't a delivery, below a divider: the chat
 * input's Save as draft. Where Send has no menu but the composer saves drafts (New Chat, an idle chat), Send is a split
 * button too, whose first half is that action itself, in Send's colour, so that both halves read as ways to send the
 * message on, and Send keeps its place at the end (`SendWithAction`). Otherwise Send is a button of its own.
 */
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { cn } from "@/lib/utils";
import { Check, ChevronDown, Clock, CornerDownRight, Loader2, Zap, type LucideIcon } from "lucide-react";
import { useId, useRef, useState, type MouseEvent, type ReactNode } from "react";
import type { MessageDelivery } from "../../../shared/user-message";
import { usePopoverRoom } from "./popover-room";

export interface MessageDeliveryInfo {
  id: MessageDelivery;
  label: string;
  /** What happens to the message while the agent is busy. */
  description: string;
  icon: LucideIcon;
}

const DELIVERIES: readonly MessageDeliveryInfo[] = [
  { id: "queue", label: "Queue", description: "Send once the agent finishes its current turn", icon: Clock },
  { id: "steer", label: "Steer", description: "Send after the current step", icon: CornerDownRight },
  { id: "force", label: "Stop and send", description: "Cancel the current step and send now", icon: Zap },
];
/** In a chat that is stopped, `force` has nothing to stop. */
const DELIVERIES_WHILE_STOPPED = DELIVERIES.map((option): MessageDeliveryInfo =>
  option.id === "force" ? { ...option, label: "Send now", description: "Send without retrying the interrupted step" } : option,
);
/** Nor in one that is paused and goes on by itself, where every message waits until then. */
const DELIVERIES_WHILE_PAUSED: readonly MessageDeliveryInfo[] = [
  { id: "queue", label: "Queue", description: "Send once the chat goes on and the agent finishes its current turn", icon: Clock },
  { id: "steer", label: "Steer", description: "Send at the agent's next step once the chat goes on", icon: CornerDownRight },
  { id: "force", label: "Send first", description: "Send before anything else once the chat goes on", icon: Zap },
];

/** What the agent does with the chat's unfinished turn: it is at work on it, it isn't, or it will be by itself once what
 * the chat waits for is back. */
export type DeliveryPace = "working" | "stopped" | "paused";

/** The deliveries, in the order the menu has them. */
export function messageDeliveryOptions(pace: DeliveryPace = "working"): readonly MessageDeliveryInfo[] {
  return pace === "paused" ? DELIVERIES_WHILE_PAUSED : pace === "stopped" ? DELIVERIES_WHILE_STOPPED : DELIVERIES;
}

export function getMessageDeliveryInfo(delivery: MessageDelivery | undefined, pace: DeliveryPace = "working"): MessageDeliveryInfo {
  const options = messageDeliveryOptions(pace);
  return options.find((option) => option.id === delivery) ?? options[0]!;
}

/**
 * An action of Send's that isn't sending the message (the chat input's Save as draft): the last item of Send's
 * delivery menu while Send has one, else the first half of Send's split button. Choosing it runs it at once; in the
 * menu it has no check mark, nothing remembers it, and Send keeps its delivery.
 */
export interface SendAction {
  label: string;
  /** What it does: under its label in the menu, after it in the split's tooltip. */
  description: string;
  icon: LucideIcon;
  /** Shown, but it can't run now. */
  disabled?: boolean;
  /** Running: a spinner in the half that offers it (its own, or the menu's), never in Send's, which isn't sending. */
  pending?: boolean;
  onSelect: () => void;
  /**
   * Where the focus goes after the action was chosen with the keyboard (a click with no pointer behind it), in place
   * of the control that ran it, which the action disables or takes away while it runs. After a pointer's click the
   * focus stays where the browser leaves it.
   */
  returnFocus?: () => void;
}

/** Send's own button as the first half of its split button with the delivery choice: rounded on its left side only. */
export const SEND_SPLIT_START_CLASS = "rounded-r-none";
/** Send's own button as the second half of its split button with an action: rounded on its right side only. */
export const SEND_SPLIT_END_CLASS = "rounded-l-none";

/** A half of Send's split button that isn't Send: Send's colour, hover and focus ring; its side adds its rounding and
 * the divider next to Send. */
const SPLIT_HALF_CLASS = cn(
  "inline-flex h-7 shrink-0 cursor-pointer items-center gap-0.5 border-primary-foreground/25 bg-primary text-primary-foreground outline-none transition-colors",
  "hover:bg-primary/90 focus-visible:ring-2 focus-visible:ring-ring/50 disabled:cursor-not-allowed disabled:opacity-50 data-[state=open]:bg-primary/80",
);

/**
 * Send and the delivery choice as one primary split button. `send` is Send's own button, with `SEND_SPLIT_START_CLASS`;
 * the second half shows the delivery's icon and a chevron and opens the menu, which names each delivery and says what
 * it does, and stays in view like the model picker's (popover-room.ts). `action`, when given, ends the menu below a
 * divider. `disabled` holds the menu while the composer is busy; Send's own button says for itself whether it can send.
 */
export function SendWithDelivery({
  send,
  delivery,
  setDelivery,
  pace,
  disabled,
  action,
}: {
  send: ReactNode;
  delivery: MessageDelivery;
  setDelivery: (delivery: MessageDelivery) => void;
  pace?: DeliveryPace;
  disabled?: boolean;
  /** The last item, which isn't a delivery: Save as draft. */
  action?: SendAction;
}) {
  const [isOpen, setIsOpen] = useState(false);
  const room = usePopoverRoom(isOpen);
  const current = getMessageDeliveryInfo(delivery, pace);
  const Icon = action?.pending ? Loader2 : current.icon;
  // What the second half offers, in its tooltip and its accessible name.
  const offers = `Choose how your message reaches the agent${action ? `, or ${action.label.toLowerCase()}` : ""}`;
  // Where the focus goes once the menu has closed, when the action was chosen with the keyboard (`returnFocus`), kept
  // from the choice: the action may be gone by then.
  const actionFocus = useRef<(() => void) | null>(null);

  return (
    <div className="inline-flex shrink-0 items-stretch">
      {send}
      <Popover
        open={isOpen}
        onOpenChange={(open) => {
          if (open) actionFocus.current = null;
          setIsOpen(open);
        }}
      >
        <PopoverTrigger asChild ref={room.anchorRef}>
          <button
            type="button"
            disabled={disabled}
            className={cn(SPLIT_HALF_CLASS, "rounded-r-md border-l px-1.5")}
            title={`${current.label}: ${current.description}. ${offers}`}
            aria-label={`Delivery: ${current.label}. ${offers}`}
          >
            <Icon aria-hidden className={cn("size-3.5 shrink-0", action?.pending && "animate-spin")} />
            <ChevronDown aria-hidden className="size-3 shrink-0 opacity-70" />
          </button>
        </PopoverTrigger>
        <PopoverContent
          align="end"
          side="top"
          collisionPadding={room.collisionPadding}
          className="flex max-h-[var(--radix-popover-content-available-height)] w-72 flex-col overflow-y-auto p-1"
          onCloseAutoFocus={(event) => {
            const returnFocus = actionFocus.current;
            if (!returnFocus) return;
            actionFocus.current = null;
            event.preventDefault();
            returnFocus();
          }}
        >
          {messageDeliveryOptions(pace).map((option) => (
            <SendMenuItem
              key={option.id}
              icon={option.icon}
              label={option.label}
              description={option.description}
              checked={option.id === delivery}
              onClick={() => {
                setDelivery(option.id);
                setIsOpen(false);
              }}
            />
          ))}
          {action ? (
            <>
              <div role="separator" className="-mx-1 my-1 h-px shrink-0 bg-border" />
              <SendMenuItem
                icon={action.icon}
                label={action.label}
                description={action.description}
                disabled={action.disabled}
                onClick={(event) => {
                  actionFocus.current = event.detail === 0 ? (action.returnFocus ?? null) : null;
                  setIsOpen(false);
                  action.onSelect();
                }}
              />
            </>
          ) : null}
        </PopoverContent>
      </Popover>
    </div>
  );
}

/**
 * An action and Send as one primary split button without a menu: the chat input's Save as draft while Send has no
 * delivery menu (New Chat, an idle chat). The first half shows the action's icon (a spinner while it runs) in Send's
 * colour, is named by the action's label, says what it does in its tooltip and runs it at once; it is disabled while
 * the action can't run, as Send is while it can't send. `send` is Send's own button, with `SEND_SPLIT_END_CLASS`: it
 * keeps its place at the end, where it is when it stands alone.
 */
export function SendWithAction({ send, action }: { send: ReactNode; action: SendAction }) {
  const ActionIcon = action.pending ? Loader2 : action.icon;
  return (
    <div className="inline-flex shrink-0 items-stretch">
      <button
        type="button"
        disabled={action.disabled}
        onClick={(event) => {
          action.onSelect();
          if (event.detail === 0) action.returnFocus?.();
        }}
        className={cn(SPLIT_HALF_CLASS, "rounded-l-md border-r px-2")}
        title={`${action.label}: ${action.description}`}
        aria-label={action.label}
      >
        <ActionIcon aria-hidden className={cn("size-3.5 shrink-0", action.pending && "animate-spin")} />
      </button>
      {send}
    </div>
  );
}

/** An item of Send's menu: its icon, its name and what it does under it, which are its accessible name and
 * description, and a check mark on the delivery Send uses. */
function SendMenuItem({
  icon: ItemIcon,
  label,
  description,
  checked,
  disabled,
  onClick,
}: {
  icon: LucideIcon;
  label: string;
  description: string;
  checked?: boolean;
  disabled?: boolean;
  onClick: (event: MouseEvent<HTMLButtonElement>) => void;
}) {
  const id = useId();
  return (
    <button
      type="button"
      disabled={disabled}
      onClick={onClick}
      aria-labelledby={`${id}-label`}
      aria-describedby={`${id}-description`}
      className={cn(
        "w-full flex items-start gap-2 px-2.5 py-1.5 rounded text-left text-xs hover:bg-muted/50 cursor-pointer transition-colors",
        "disabled:cursor-not-allowed disabled:opacity-50 disabled:hover:bg-transparent",
        checked && "bg-muted/40",
      )}
    >
      <ItemIcon aria-hidden className="h-3.5 w-3.5 mt-0.5 shrink-0" />
      <span className="flex-1 min-w-0">
        <span id={`${id}-label`} className="block font-medium">
          {label}
        </span>
        <span id={`${id}-description`} className="block text-muted-foreground">
          {description}
        </span>
      </span>
      {checked ? <Check aria-hidden className="h-3.5 w-3.5 mt-0.5 shrink-0" /> : null}
    </button>
  );
}
