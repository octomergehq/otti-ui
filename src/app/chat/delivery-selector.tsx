import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { cn } from "@/lib/utils";
import { Check, ChevronDown, Clock, CornerDownRight, Zap, type LucideIcon } from "lucide-react";
import { useState } from "react";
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

interface DeliverySelectorProps {
  delivery: MessageDelivery;
  setDelivery: (delivery: MessageDelivery) => void;
  disabled?: boolean;
  /** The deliveries offered; all by default. A teammate's prompt with the owner's prompt access is never forced. */
  options?: readonly MessageDelivery[];
}

/** Compact picker for how the next message reaches a busy agent; sits next to the send button. Its menu stays in view like the model picker's (popover-room.ts). */
export function DeliverySelector({ delivery, setDelivery, disabled, options }: DeliverySelectorProps) {
  const [isOpen, setIsOpen] = useState(false);
  const room = usePopoverRoom(isOpen);
  const current = getMessageDeliveryInfo(delivery);
  const Icon = current.icon;

  return (
    <Popover open={isOpen} onOpenChange={setIsOpen}>
      <PopoverTrigger asChild ref={room.anchorRef}>
        <button
          type="button"
          disabled={disabled}
          className={cn(
            "inline-flex h-7 shrink-0 items-center gap-1 whitespace-nowrap px-2 rounded-md transition-colors cursor-pointer",
            "text-xs font-medium text-muted-foreground hover:text-foreground hover:bg-muted/50",
            disabled && "opacity-50 cursor-not-allowed",
          )}
          title={`${current.label}: ${current.description}`}
          aria-label={`Delivery: ${current.label}`}
        >
          <Icon className="h-3.5 w-3.5 shrink-0" />
          <span className="@max-[480px]/composer:sr-only">{current.label}</span>
          <ChevronDown className="h-3 w-3 shrink-0 opacity-50 @max-[480px]/composer:hidden" />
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
  );
}
