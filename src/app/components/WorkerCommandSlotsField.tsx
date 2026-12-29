import { useEffect, useId, useRef, useState } from "react";
import { Check, Minus, Plus } from "lucide-react";
import { MAX_COMMAND_SLOTS, MIN_COMMAND_SLOTS, parseCommandSlots } from "@ricsam/r5d-api/worker-capacity";
import { queryClient } from "@/api/client";
import { useAccount } from "@/app/account-scope";
import { apiErrorMessage } from "@/api/api-error";
import { cn } from "@/lib/utils";
import { LEGACY_COMMAND_SLOTS, pendingCommandSlotsText } from "@/app/chat/worker-capacity-text";
import type { WorkerCapacityView } from "../../../contract";

/** How long the stepper waits after the last click before it saves. */
const SAVE_DELAY_MS = 700;

/**
 * How many agent commands a worker runs at once: its owner's choice
 * (1 to 100) or the default, in the machine settings dialog. Every
 * conversation on the worker shares these slots; a command that finds them
 * all in use is refused before it starts. The stepper saves as you change it
 * (a moment after the last click, or as you leave a number you typed) and
 * says so; the server keeps the choice and the worker applies it at its next
 * poll. `otti account workers set --command-slots` sets it too.
 */
export function WorkerCommandSlotsField({ label, capacity, connected = false }: { label: string; capacity: WorkerCapacityView; connected?: boolean }) {
  const id = useId();
  const configured = capacity.configuredCommandSlots;
  const current = configured ?? capacity.defaultCommandSlots;
  const [draft, setDraft] = useState(String(current));
  const [dirty, setDirty] = useState(false);
  const [state, setState] = useState<"idle" | "saving" | "saved" | "error">("idle");
  const [error, setError] = useState<string | null>(null);
  const update = useAccount().api.updateUserWorkerCommandSlots.useMutation();
  const timer = useRef<number | null>(null);
  // Another tab or otti may change it while the dialog shows it.
  useEffect(() => {
    if (!dirty && !update.isPending) setDraft(String(current));
  }, [current, dirty, update.isPending]);
  useEffect(() => () => {
    if (timer.current !== null) window.clearTimeout(timer.current);
  }, []);

  const save = (commandSlots: number | null) => {
    if (timer.current !== null) window.clearTimeout(timer.current);
    timer.current = null;
    setState("saving");
    setError(null);
    update.mutate(
      { params: { label }, body: { commandSlots } },
      {
        onSuccess: (response) => {
          setDirty(false);
          setDraft(String(response.payload.commandSlots ?? response.payload.defaultCommandSlots));
          setState("saved");
          void queryClient.invalidateQueries({ queryKey: ["getUserWorkers"] });
        },
        onError: (failure) => {
          setState("error");
          setError(apiErrorMessage(failure, "Could not save the command slots."));
        },
      },
    );
  };
  /** Save what the field shows, if it is a valid change. */
  const commit = (text: string) => {
    const parsed = parseCommandSlots(text);
    if (!text.trim() || !parsed.ok) {
      setState("error");
      setError(parsed.ok ? `Enter a whole number from ${MIN_COMMAND_SLOTS} to ${MAX_COMMAND_SLOTS}.` : parsed.error);
      return;
    }
    if (parsed.commandSlots === current && configured !== null) {
      setDirty(false);
      return;
    }
    save(parsed.commandSlots);
  };
  const step = (delta: number) => {
    const base = Number.parseInt(draft, 10);
    const next = Math.min(MAX_COMMAND_SLOTS, Math.max(MIN_COMMAND_SLOTS, (Number.isFinite(base) ? base : current) + delta));
    setDraft(String(next));
    setDirty(true);
    setState("idle");
    if (timer.current !== null) window.clearTimeout(timer.current);
    timer.current = window.setTimeout(() => commit(String(next)), SAVE_DELAY_MS);
  };

  const disabled = !capacity.configurable || update.isPending;
  const shown = Number.parseInt(draft, 10);
  // Why the worker does not run the slots chosen here (yet).
  const note = !capacity.configurable
    ? { tone: "warn", text: `This worker's release runs a fixed ${LEGACY_COMMAND_SLOTS} command slots. It applies your choice once it updates.` }
    : capacity.pendingCommandSlots
      ? { tone: "warn", text: pendingCommandSlotsText(capacity.pendingCommandSlots) }
      : connected && capacity.commands && capacity.commands.total !== current
        ? { tone: "muted", text: `Applying: the worker runs ${capacity.commands.total} until it takes ${current}, within seconds.` }
        : null;
  const button = "grid h-full w-[30px] place-items-center text-muted-foreground transition-colors hover:bg-muted hover:text-foreground disabled:pointer-events-none disabled:opacity-50";
  return (
    <div className="min-w-0 space-y-1.5">
      <div className="flex min-w-0 items-center justify-between gap-4">
        <div className="min-w-0">
          <label htmlFor={`${id}-input`} className="flex flex-wrap items-baseline gap-x-2 text-[13px] font-semibold">
            Command slots
            {configured === null ? <span className="text-xs font-normal text-muted-foreground">default</span> : null}
          </label>
          <p id={`${id}-hint`} className="mt-0.5 text-xs text-muted-foreground">
            Agent commands it runs at once, shared by every chat on it; more wait.
          </p>
        </div>
        <div className="flex shrink-0 items-center gap-2">
          <span role="status" className={cn("text-xs", state === "error" ? "text-destructive" : "font-medium text-emerald-700 dark:text-emerald-400")}>
            {state === "saving" ? <span className="font-normal text-muted-foreground">Saving…</span> : state === "saved" ? <Check aria-label="Saved" className="size-3.5" /> : null}
          </span>
          <div className="flex h-11 items-stretch overflow-hidden rounded-md border border-input md:h-8">
            <button type="button" className={button} disabled={disabled || shown <= MIN_COMMAND_SLOTS} aria-label="One slot fewer" onClick={() => step(-1)}>
              <Minus aria-hidden className="size-3.5" />
            </button>
            <input
              id={`${id}-input`}
              type="number"
              inputMode="numeric"
              min={MIN_COMMAND_SLOTS}
              max={MAX_COMMAND_SLOTS}
              step={1}
              value={draft}
              disabled={disabled}
              aria-describedby={`${id}-hint`}
              aria-invalid={state === "error" ? true : undefined}
              className="w-[42px] border-x border-input bg-transparent text-center text-[13px] font-medium tabular-nums outline-none [appearance:textfield] focus-visible:bg-muted/50 [&::-webkit-inner-spin-button]:appearance-none [&::-webkit-outer-spin-button]:appearance-none"
              onChange={(event) => {
                setDraft(event.target.value);
                setDirty(true);
                setState("idle");
              }}
              onBlur={() => {
                if (dirty && timer.current === null) commit(draft);
              }}
              onKeyDown={(event) => {
                if (event.key === "Enter") {
                  event.preventDefault();
                  commit(draft);
                }
              }}
            />
            <button type="button" className={button} disabled={disabled || shown >= MAX_COMMAND_SLOTS} aria-label="One slot more" onClick={() => step(1)}>
              <Plus aria-hidden className="size-3.5" />
            </button>
          </div>
        </div>
      </div>
      {state === "error" && error ? (
        <p role="alert" className="text-xs text-destructive">
          {error}
        </p>
      ) : null}
      {note ? <p className={cn("text-xs", note.tone === "warn" ? "text-amber-700 dark:text-amber-300" : "text-muted-foreground")}>{note.text}</p> : null}
      {configured !== null && capacity.configurable ? (
        <button type="button" className="text-xs text-muted-foreground underline underline-offset-2 hover:text-foreground" disabled={update.isPending} onClick={() => save(null)}>
          Use the default ({capacity.defaultCommandSlots})
        </button>
      ) : null}
    </div>
  );
}
