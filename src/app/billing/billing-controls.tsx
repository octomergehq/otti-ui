/**
 * Controls the billing pages share: a segmented choice (the billing period,
 * who a plan is for) and a notice about the last action.
 */
import { Callout } from "@/app/onboarding/onboarding-ui";
import { cn } from "@/lib/utils";
import type { BillingInterval } from "../../../shared/billing-plans";

export type Notice = { tone: "warn" | "error" | "info" | "ok"; title: string; body?: string };

/** One of a few choices as a row of buttons (a radio group). */
export function SegmentedToggle<T extends string>({
  label,
  options,
  value,
  onChange,
  disabled,
}: {
  label: string;
  options: ReadonlyArray<{ id: T; label: string }>;
  value: T;
  onChange: (value: T) => void;
  disabled: boolean;
}) {
  return (
    <div role="radiogroup" aria-label={label} className="inline-flex max-w-full rounded-md border bg-background p-1">
      {options.map((option) => (
        <button
          key={option.id}
          type="button"
          role="radio"
          aria-checked={value === option.id}
          disabled={disabled}
          onClick={() => onChange(option.id)}
          className={cn(
            "inline-flex min-h-11 cursor-pointer items-center rounded px-4 text-sm font-medium transition-colors disabled:cursor-default md:min-h-8",
            value === option.id ? "bg-primary text-primary-foreground" : "text-muted-foreground hover:text-foreground",
          )}
        >
          {option.label}
        </button>
      ))}
    </div>
  );
}

const INTERVAL_OPTIONS: ReadonlyArray<{ id: BillingInterval; label: string }> = [
  { id: "month", label: "Monthly" },
  { id: "year", label: "Yearly" },
];

/** Monthly or yearly, for every card at once. */
export function IntervalToggle({ value, onChange, disabled }: { value: BillingInterval; onChange: (interval: BillingInterval) => void; disabled: boolean }) {
  return <SegmentedToggle label="Billing period" options={INTERVAL_OPTIONS} value={value} onChange={onChange} disabled={disabled} />;
}

/** The last action's notice. It takes focus when it appears, which brings it into view: on a phone a checkout's
 * refusal shows above the button that was pressed, out of sight. */
export function NoticeCallout({ notice }: { notice: Notice | null }) {
  if (!notice) return null;
  return (
    <Callout tone={notice.tone} role="alert" title={notice.title} focusOnMount className="scroll-mt-16">
      {notice.body ? <p>{notice.body}</p> : null}
    </Callout>
  );
}
