/**
 * Whether a computer is kept awake while agents work on it: its switch, with
 * whether it is kept awake now, for a worker's or remote's settings, a
 * browser's settings, a computer's card under Your agents and This computer in
 * the desktop app. It is one setting of the computer, which all its programs
 * follow, so a worker and a browser on the same one show the same. The
 * computer keeps it: a change reaches it within seconds, while it is
 * connected.
 */
import { useId, useState } from "react";
import { Coffee } from "lucide-react";
import { queryClient } from "@/api/client";
import { useAccount } from "@/app/account-scope";
import { apiErrorMessage } from "@/api/api-error";
import { Switch } from "@/components/ui/switch";
import { cn } from "@/lib/utils";
import { useOptimisticSaves } from "@/app/settings/agents/use-optimistic-saves";
import { formatDateTime, TOUCH_SWITCH } from "@/app/settings/settings-ui";
import { InfoPopover } from "@/app/teams/team-ui";
import type { KeepAwakeView } from "../../../contract";

export const KEEP_AWAKE_LABEL = "Keep awake while agents work";
export const KEPT_AWAKE_TEXT = "Kept awake now";
/** What the switch does and what it can't, for its info button. */
export const KEEP_AWAKE_EXPLANATION =
  "While agents work on it, this computer doesn't go to sleep by itself, on battery too. Its screen may turn off, and closing a laptop's lid still puts most laptops to sleep.";

/** The field saves one value (`useOptimisticSaves` takes several). */
const SETTING = "keepAwake";

/** Marks a machine in a list whose computer is kept awake now. */
export function KeptAwakeMark({ className }: { className?: string }) {
  return (
    <span role="img" aria-label={KEPT_AWAKE_TEXT} title={KEPT_AWAKE_TEXT} className={cn("inline-flex shrink-0 text-muted-foreground", className)}>
      <Coffee aria-hidden className="size-3.5" />
    </span>
  );
}

/** `save` stores the choice, and resolves once the page shows it; its failure is shown under the switch. `labelClassName`
 * sets the label as the page sets its others. */
export function KeepAwakeField({ keepAwake, save, labelClassName = "text-[13px] font-semibold" }: { keepAwake: KeepAwakeView; save: (on: boolean) => Promise<void>; labelClassName?: string }) {
  const id = useId();
  const [error, setError] = useState<string | null>(null);
  // The choice shows at once, until the page has it from the server; choices made meanwhile are saved in turn.
  const choices = useOptimisticSaves<boolean>({
    save: (_key, on) => save(on),
    onError: (_key, _on, failure) =>
      // A request that reached no server fails with the browser's own words for it.
      setError(failure instanceof TypeError ? "Could not change this setting. Check your connection and try again." : apiErrorMessage(failure, "Could not change this setting.")),
  });
  const on = choices.pending.get(SETTING) ?? keepAwake.on;
  return (
    <div className="min-w-0 space-y-1.5">
      <div className="flex min-w-0 items-center justify-between gap-4">
        <div className="flex min-w-0 flex-wrap items-center gap-x-2.5 gap-y-0.5">
          <span className="flex min-w-0 items-center gap-0.5">
            <label htmlFor={id} className={labelClassName}>
              {KEEP_AWAKE_LABEL}
            </label>
            <InfoPopover label="What this does" className="[&_svg]:size-3.5">
              {KEEP_AWAKE_EXPLANATION}
            </InfoPopover>
          </span>
          {on && keepAwake.awakeSince ? (
            <span title={`Since ${formatDateTime(keepAwake.awakeSince)}`} className="inline-flex items-center gap-1 text-xs text-muted-foreground">
              <Coffee aria-hidden className="size-3.5 shrink-0" />
              {KEPT_AWAKE_TEXT}
            </span>
          ) : null}
        </div>
        <Switch
          id={id}
          className={TOUCH_SWITCH}
          checked={on}
          onCheckedChange={(next) => {
            setError(null);
            choices.change(SETTING, next);
          }}
        />
      </div>
      {error ? (
        <p role="alert" className="text-xs text-destructive">
          {error}
        </p>
      ) : null}
    </div>
  );
}

/** The field for a connected worker or remote (`id` its label) or a browser (`id` its ID). */
export function ClientKeepAwakeField({ kind, id, keepAwake }: { kind: "worker" | "browser"; id: string; keepAwake: KeepAwakeView }) {
  const { client } = useAccount();
  return (
    <KeepAwakeField
      keepAwake={keepAwake}
      save={async (on) => {
        await client.setUserClientKeepAwake({ params: { kind, id }, body: { on } });
        // The computer's other programs show the same setting.
        await Promise.all([queryClient.invalidateQueries({ queryKey: ["getUserWorkers"] }), queryClient.invalidateQueries({ queryKey: ["getUserBrowsers"] })]);
      }}
    />
  );
}
