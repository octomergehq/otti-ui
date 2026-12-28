/**
 * ChatBanner Component
 *
 * Unified banner system for displaying info, warning, and error messages
 * with optional actions and dismiss functionality.
 * Built on top of shadcn Alert component.
 */

import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { AlertCircle, Info, AlertTriangle, X } from "lucide-react";

export interface ChatBannerProps {
  type: "info" | "warning" | "error";
  message: React.ReactNode;
  action?: {
    label: string;
    onClick: () => void;
    reactNode?: React.ReactNode;
  };
  onDismiss?: () => void;
  className?: string;
  /** How a screen reader hears it: at once (`alert`, the default), or when its person pauses. */
  role?: "alert" | "status";
}

const icons = {
  info: Info,
  warning: AlertTriangle,
  error: AlertCircle,
};

const bannerStyles = {
  info: "",
  warning: "border-amber-500/30 bg-amber-500/10 text-amber-600 dark:text-amber-400 [&>svg]:text-amber-500",
  error: "",
};

export function ChatBanner({ type, message, action, onDismiss, className, role = "alert" }: ChatBannerProps) {
  const Icon = icons[type];
  return (
    <div className="bg-background rounded-lg">
      <Alert
        role={role}
        variant={type === "error" ? "destructive" : "default"}
        className={cn("py-2! px-3! flex flex-row items-center", bannerStyles[type], className)}
      >
        <Icon className="h-4 w-4 translate-y-0! hidden md:block" />
        <AlertDescription className="flex items-center gap-2 sm:gap-0 flex-1 flex-wrap">
          <span className="flex-1 text-xs flex-1">{message}</span>
          <div className="flex items-center gap-3">
            {action && (
              action.reactNode ? (
                action.reactNode
              ) : (
                <Button variant="default" size="sm" onClick={action.onClick} className="h-6 px-2 text-xs">
                  {action.label}
                </Button>
              )
            )}
            {onDismiss && (
              <button
                type="button"
                onClick={onDismiss}
                aria-label="Dismiss"
                title="Dismiss"
                className="p-1 hover:bg-background/50 rounded transition-colors cursor-pointer"
              >
                <X className="h-3 w-3" aria-hidden="true" />
              </button>
            )}
          </div>
        </AlertDescription>
      </Alert>
    </div>
  );
}
