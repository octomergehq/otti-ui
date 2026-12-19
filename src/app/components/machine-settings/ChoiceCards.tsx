/**
 * One choice of a machine's Shut down or remove form, as radio cards: each
 * option a card with its title and what it does. What happens to the machine
 * (`MachineActionChoice`) and to its sign-in (SignInChoices.tsx) are asked so.
 */
import { useId, type ReactNode } from "react";
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group";
import { cn } from "@/lib/utils";

export type ChoiceCard<T extends string> = { value: T; title: ReactNode; body?: ReactNode; disabled?: boolean };

export function ChoiceCards<T extends string>({
  value,
  onChange,
  options,
  label,
  disabled = false,
}: {
  value: T;
  onChange: (value: T) => void;
  options: ReadonlyArray<ChoiceCard<T>>;
  /** What the group asks, for assistive technology. */
  label: string;
  disabled?: boolean;
}) {
  const id = useId();
  return (
    <RadioGroup value={value} onValueChange={(next) => onChange(next as T)} aria-label={label} className="gap-2" disabled={disabled}>
      {options.map((option) => {
        const off = disabled || option.disabled;
        return (
          <label
            key={option.value}
            htmlFor={`${id}-${option.value}`}
            className={cn(
              "flex min-w-0 items-start gap-2.5 rounded-lg border px-3 py-2.5 text-xs text-muted-foreground transition-colors [overflow-wrap:anywhere] [&_b]:font-semibold [&_b]:text-foreground",
              off ? "cursor-not-allowed opacity-60" : "cursor-pointer hover:border-foreground/30",
              value === option.value && "border-primary bg-primary/[0.04] ring-1 ring-primary/45",
            )}
          >
            <RadioGroupItem id={`${id}-${option.value}`} value={option.value} disabled={option.disabled} className="mt-px" />
            <span className="min-w-0 flex-1">
              <span className="block text-[13px] font-semibold text-foreground">{option.title}</span>
              {option.body ? <span className="mt-0.5 block leading-[1.45]">{option.body}</span> : null}
            </span>
          </label>
        );
      })}
    </RadioGroup>
  );
}

/** What happens to the machine: it stops and stays on the account's lists, or it leaves them. */
export type MachineAction = "shutdown" | "remove";

/**
 * The form's first question, for a machine that is connected: shut it down or
 * remove it, each with what it does (`shutdown`, `remove`); an option the
 * machine can't take is `disabled`, and its body says why.
 */
export function MachineActionChoice({
  name,
  value,
  onChange,
  shutdown,
  remove,
  disabled = false,
}: {
  name: string;
  value: MachineAction;
  onChange: (value: MachineAction) => void;
  shutdown: { body: ReactNode; disabled?: boolean };
  remove: { body: ReactNode; disabled?: boolean };
  disabled?: boolean;
}) {
  return (
    <div className="flex min-w-0 flex-col gap-1.5">
      <h3 className="text-[13px] font-semibold [overflow-wrap:anywhere]">What happens to {name}</h3>
      <ChoiceCards
        value={value}
        onChange={onChange}
        label={`What happens to ${name}`}
        disabled={disabled}
        options={[
          { value: "shutdown", title: "Shut it down", body: shutdown.body, disabled: shutdown.disabled },
          { value: "remove", title: "Remove it", body: remove.body, disabled: remove.disabled },
        ]}
      />
    </div>
  );
}

/** A section's heading in the form: "Its files", "Its sign-in". */
export function FormSectionTitle({ children }: { children: ReactNode }) {
  return <h3 className="text-[13px] font-semibold [overflow-wrap:anywhere]">{children}</h3>;
}
