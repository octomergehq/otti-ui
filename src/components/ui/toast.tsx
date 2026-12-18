/**
 * Feedback that stays in view wherever the change was made: a short
 * message at the bottom of the screen, announced to assistive technology, that
 * dismisses itself. Call `toast()` from anywhere; `<Toaster />` renders them once.
 *
 * A toast can offer actions (the session archive's Undo, Show in Archived, Archive branch…): buttons under its
 * words, each of which dismisses it once it has run. While the pointer is on it or the focus is in it, it doesn't
 * leave, so that its actions stay within reach; it leaves a few seconds after.
 */
import { useSyncExternalStore, type ComponentType } from "react";
import { CircleAlert, CircleCheck, X } from "lucide-react";
import { cn } from "@/lib/utils";

export type ToastTone = "success" | "error" | "info";
/** An action a toast offers: its words, an icon, and `primary` for the one it suggests (an outlined button). */
export type ToastAction = { label: string; onClick: () => void; icon?: ComponentType<{ className?: string; "aria-hidden"?: boolean }>; primary?: boolean };
type ToastEntry = { id: number; title: string; description?: string; tone: ToastTone; actions: ToastAction[] };

/** How long a toast that isn't an error stays. */
const TOAST_MS = 5000;

let entries: ToastEntry[] = [];
let nextId = 1;
const listeners = new Set<() => void>();
const timers = new Map<number, number>();
const emit = () => listeners.forEach((listener) => listener());

const clearTimer = (id: number) => {
  const timer = timers.get(id);
  if (timer !== undefined) window.clearTimeout(timer);
  timers.delete(id);
};

export function dismissToast(id: number) {
  clearTimer(id);
  entries = entries.filter((entry) => entry.id !== id);
  emit();
}

/** (Re)starts a toast's time to leave; an error's never runs out. */
function schedule(entry: ToastEntry) {
  clearTimer(entry.id);
  if (entry.tone !== "error") timers.set(entry.id, window.setTimeout(() => dismissToast(entry.id), TOAST_MS));
}

/** Show a message. Errors stay until dismissed or replaced; others leave after a few seconds. */
export function toast(title: string, options: { description?: string; tone?: ToastTone; actions?: ToastAction[] } = {}) {
  const entry: ToastEntry = { id: nextId++, title, description: options.description, tone: options.tone ?? "success", actions: options.actions ?? [] };
  // Three at most: the newest replaces the oldest.
  const dropped = entries.slice(0, -2);
  for (const old of dropped) clearTimer(old.id);
  entries = [...entries.slice(-2), entry];
  schedule(entry);
  emit();
  return entry.id;
}
toast.error = (title: string, description?: string) => toast(title, { tone: "error", description });
toast.info = (title: string, description?: string) => toast(title, { tone: "info", description });

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

/** Holds a toast while the pointer or the focus is on it; lets it go a few seconds after both left. */
function hold(entry: ToastEntry, held: boolean) {
  if (!entries.some((current) => current.id === entry.id)) return;
  if (held) clearTimer(entry.id);
  else schedule(entry);
}

export function Toaster() {
  const current = useSyncExternalStore(subscribe, () => entries, () => entries);
  return (
    // Beside the page's scrollbar place, so toasts stay put when it comes and goes.
    <div
      aria-live="polite"
      className="pointer-events-none fixed bottom-0 left-0 right-[var(--scrollbar-compensation)] z-[100] flex flex-col items-center gap-2 p-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] md:left-auto md:items-end md:p-5"
    >
      {current.map((entry) => (
        <div
          key={entry.id}
          role={entry.tone === "error" ? "alert" : "status"}
          onPointerEnter={() => hold(entry, true)}
          onPointerLeave={(event) => !event.currentTarget.contains(document.activeElement) && hold(entry, false)}
          onFocus={() => hold(entry, true)}
          onBlur={(event) => !event.currentTarget.contains(event.relatedTarget as Node | null) && !event.currentTarget.matches(":hover") && hold(entry, false)}
          className={cn(
            "pointer-events-auto flex w-full max-w-md items-start gap-3 rounded-lg border bg-background px-4 py-3 text-sm shadow-lg animate-in fade-in-0 slide-in-from-bottom-2",
            entry.tone === "error" && "border-destructive/40",
          )}
        >
          {entry.tone === "error" ? (
            <CircleAlert aria-hidden className="mt-0.5 size-4 shrink-0 text-destructive" />
          ) : (
            <CircleCheck aria-hidden className={cn("mt-0.5 size-4 shrink-0", entry.tone === "success" ? "text-emerald-600 dark:text-emerald-400" : "text-muted-foreground")} />
          )}
          <div className="min-w-0 flex-1 [overflow-wrap:anywhere]">
            <p className={cn("font-medium", entry.tone === "error" && "text-destructive")}>{entry.title}</p>
            {entry.description ? <p className="mt-0.5 text-muted-foreground">{entry.description}</p> : null}
            {entry.actions.length ? (
              <div className="-ml-2 mt-2 flex flex-wrap items-center gap-1">
                {entry.actions.map((action) => {
                  const Icon = action.icon;
                  return (
                    <button
                      key={action.label}
                      type="button"
                      onClick={() => {
                        dismissToast(entry.id);
                        action.onClick();
                      }}
                      className={cn(
                        "inline-flex h-7 cursor-pointer items-center gap-1.5 rounded-md px-2 text-xs font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/50 [&_svg]:size-3.5 [&_svg]:shrink-0",
                        action.primary ? "border border-border bg-background shadow-xs hover:bg-muted" : "text-foreground hover:bg-muted",
                      )}
                    >
                      {Icon ? <Icon aria-hidden /> : null}
                      {action.label}
                    </button>
                  );
                })}
              </div>
            ) : null}
          </div>
          <button
            type="button"
            onClick={() => dismissToast(entry.id)}
            aria-label="Dismiss"
            className="-m-2 flex size-9 shrink-0 items-center justify-center rounded-md text-muted-foreground hover:bg-muted hover:text-foreground"
          >
            <X className="size-4" />
          </button>
        </div>
      ))}
    </div>
  );
}
