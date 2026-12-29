import { useEffect, useId, useState } from "react";
import { Check } from "lucide-react";
import { WORKER_DESCRIPTION_MAX_LENGTH } from "@ricsam/r5d-api/client-identity";
import { queryClient } from "@/api/client";
import { useAccount } from "@/app/account-scope";
import { apiErrorMessage } from "@/api/api-error";
import { Input } from "@/components/ui/input";
import { cn } from "@/lib/utils";

/**
 * "What is it for?": its owner's one-line description of a worker or remote,
 * which agents read when they choose a worker and every worker
 * picker shows. It saves in place, as you leave the field or press Enter,
 * and says so; an empty one clears it. The Add dialog asks for it once the
 * machine connects, and the machine settings dialog edits it.
 * `otti-worker start --description` sets it too; a later start with a
 * different option replaces an edit made here.
 */
export function WorkerDescriptionField({ label, description, className }: { label: string; description: string | null; className?: string }) {
  const id = useId();
  const update = useAccount().api.updateUserWorkerDescription.useMutation();
  const [draft, setDraft] = useState(description ?? "");
  const [saved, setSaved] = useState(description ?? "");
  const [focused, setFocused] = useState(false);
  const [state, setState] = useState<"idle" | "saving" | "saved" | "error">("idle");
  const [error, setError] = useState<string | null>(null);
  // Another tab, otti or a worker start may change it while the field shows it. What couldn't be saved stays, to try again.
  useEffect(() => {
    if (focused || update.isPending || update.isError) return;
    setDraft(description ?? "");
    setSaved(description ?? "");
  }, [description, focused, update.isPending, update.isError]);

  const save = () => {
    const next = draft.trim();
    if (update.isPending) return;
    if (next === saved.trim()) return update.reset();
    setState("saving");
    setError(null);
    update.mutate(
      { params: { label }, body: { description: next } },
      {
        onSuccess: () => {
          setSaved(next);
          setState("saved");
          void queryClient.invalidateQueries({ queryKey: ["getUserWorkers"] });
        },
        onError: (failure) => {
          setState("error");
          setError(apiErrorMessage(failure, "Could not save the description."));
        },
      },
    );
  };
  return (
    <div className={cn("min-w-0", className)}>
      <div className="mb-1.5 flex min-w-0 flex-wrap items-baseline gap-x-1.5 text-xs">
        <label htmlFor={`${id}-input`} className="font-medium">
          What is it for?
        </label>
        <span id={`${id}-hint`} className="text-muted-foreground">
          Optional · agents read this when they choose where to run something
        </span>
        <span
          role="status"
          className={cn(
            "ml-auto inline-flex items-center gap-1 text-xs",
            state === "error" ? "text-destructive" : state === "saved" ? "font-medium text-emerald-700 dark:text-emerald-400" : "text-muted-foreground",
          )}
        >
          {state === "saving" ? (
            "Saving…"
          ) : state === "saved" ? (
            <>
              <Check aria-hidden className="size-3" />
              {saved ? "Saved" : "Cleared"}
            </>
          ) : state === "error" ? (
            error
          ) : null}
        </span>
      </div>
      <Input
        id={`${id}-input`}
        value={draft}
        maxLength={WORKER_DESCRIPTION_MAX_LENGTH}
        autoComplete="off"
        placeholder="For example: My laptop: iOS builds and local Docker"
        aria-describedby={`${id}-hint`}
        className="h-11 bg-background text-[13px] md:h-9"
        onFocus={() => setFocused(true)}
        onChange={(event) => {
          setDraft(event.target.value.replace(/[\r\n]+/g, " "));
          if (state !== "saving") setState("idle");
        }}
        onBlur={() => {
          setFocused(false);
          save();
        }}
        onKeyDown={(event) => {
          if (event.key === "Enter") {
            event.preventDefault();
            save();
          }
          if (event.key === "Escape" && draft !== saved) {
            // Escape first puts the saved text back; a second one closes the dialog.
            event.preventDefault();
            event.stopPropagation();
            setDraft(saved);
            setState("idle");
            update.reset();
          }
        }}
      />
    </div>
  );
}
