/**
 * How a message reaches a busy agent (Queue, Steer or Force), chosen in Send's own button: while the agent works, waits
 * or can resume, Send is a split button whose second half shows the delivery's icon and a chevron and opens the menu of
 * deliveries. The first half sends with it. Otherwise Send is a button of its own.
 */
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { cn } from "@/lib/utils";
import { Check, ChevronDown, Clock, CornerDownRight, Zap, type LucideIcon } from "lucide-react";
import { useState, type ReactNode } from "react";
import type { MessageDelivery } from "../../../shared/user-message";
import { usePopoverRoom } from "./popover-room";

export interface MessageDeliveryInfo {
  id: MessageDelivery;
  label: string;
  /** What happens to the message while the agent is busy. */
  description: string;
  icon: LucideIcon;
}

export const MESSAGE_DELIVERY_OPTIONS: readonly MessageDeliveryInfo[] = [
  { id: "queue", label: "Queue", description: "Send once the agent finishes its current turn", icon: Clock },
  { id: "steer", label: "Steer", description: "Insert into the current turn after the next tool results", icon: CornerDownRight },
  { id: "force", label: "Force", description: "Abort the current tool round and continue from this message", icon: Zap },
];

export function getMessageDeliveryInfo(delivery: MessageDelivery | undefined): MessageDeliveryInfo {
  return MESSAGE_DELIVERY_OPTIONS.find((option) => option.id === (delivery ?? "queue")) ?? MESSAGE_DELIVERY_OPTIONS[0]!;
}

/** Send's own button as the first half of `SendWithDelivery`: rounded on its left side only. */
export const SEND_WITH_DELIVERY_START_CLASS = "rounded-r-none";

/**
 * Send and the delivery choice as one primary split button. `send` is Send's own button, with
 * `SEND_WITH_DELIVERY_START_CLASS`; the second half shows the delivery's icon and a chevron and opens the menu, which
 * names each delivery and says what it does, and stays in view like the model picker's (popover-room.ts). `disabled`
 * holds the menu while the composer is busy; Send's own button says for itself whether it can send.
 */
export function SendWithDelivery({
  send,
  delivery,
  setDelivery,
  disabled,
  options,
}: {
  send: ReactNode;
  delivery: MessageDelivery;
  setDelivery: (delivery: MessageDelivery) => void;
  disabled?: boolean;
  /** The deliveries offered; all by default. A teammate's prompt with the owner's prompt access is never forced. */
  options?: readonly MessageDelivery[];
}) {
  const [isOpen, setIsOpen] = useState(false);
  const room = usePopoverRoom(isOpen);
  const current = getMessageDeliveryInfo(delivery);
  const Icon = current.icon;

  return (
    <div className="inline-flex shrink-0 items-stretch">
      {send}
      <Popover open={isOpen} onOpenChange={setIsOpen}>
        <PopoverTrigger asChild ref={room.anchorRef}>
          <button
            type="button"
            disabled={disabled}
            className={cn(
              "inline-flex h-7 shrink-0 cursor-pointer items-center gap-0.5 rounded-r-md border-l border-primary-foreground/25 bg-primary px-1.5 text-primary-foreground outline-none transition-colors",
              "hover:bg-primary/90 focus-visible:ring-2 focus-visible:ring-ring/50 disabled:cursor-not-allowed disabled:opacity-50 data-[state=open]:bg-primary/80",
            )}
            title={`${current.label}: ${current.description}. Choose how your message reaches the agent`}
            aria-label={`Delivery: ${current.label}. Choose how your message reaches the agent`}
          >
            <Icon aria-hidden className="size-3.5 shrink-0" />
            <ChevronDown aria-hidden className="size-3 shrink-0 opacity-70" />
          </button>
        </PopoverTrigger>
        <PopoverContent
          align="end"
          side="top"
          collisionPadding={room.collisionPadding}
          className="flex max-h-[var(--radix-popover-content-available-height)] w-72 flex-col overflow-y-auto p-1"
        >
          {MESSAGE_DELIVERY_OPTIONS.filter((option) => !options || options.includes(option.id)).map((option) => {
            const OptionIcon = option.icon;
            const isActive = option.id === delivery;
            return (
              <button
                key={option.id}
                type="button"
                onClick={() => {
                  setDelivery(option.id);
                  setIsOpen(false);
                }}
                className={cn(
                  "w-full flex items-start gap-2 px-2.5 py-1.5 rounded text-left text-xs hover:bg-muted/50 cursor-pointer transition-colors",
                  isActive && "bg-muted/40",
                )}
              >
                <OptionIcon className="h-3.5 w-3.5 mt-0.5 shrink-0" />
                <span className="flex-1 min-w-0">
                  <span className="block font-medium">{option.label}</span>
                  <span className="block text-muted-foreground">{option.description}</span>
                </span>
                {isActive ? <Check className="h-3.5 w-3.5 mt-0.5 shrink-0" /> : null}
              </button>
            );
          })}
        </PopoverContent>
      </Popover>
    </div>
  );
}
