/**
 * The setup checklist: its steps, and the progress
 * the account's settings keep of it (`user.settings.onboarding`): the step it
 * was left at, whether Browser was skipped and when it was closed.
 * Whether a step is done is never stored: it follows from what the account has
 * (a model connection, a worker, a plan, a chat), and the web app reads that
 * where the rest of the app does. Shared by the contract, the settings API and
 * the web app.
 */
import { z } from "zod";

/** The steps, in order: Models, Worker (`host`), Browser (optional), Plan (where the edition has billing:
 * the paywall comes after the setup steps and before the first task), Ready. */
export const ONBOARDING_STEPS = ["models", "host", "browser", "plan", "ready"] as const;
export type OnboardingStep = (typeof ONBOARDING_STEPS)[number];
export const onboardingStepSchema = z.enum(ONBOARDING_STEPS);

/** The checklist as the settings API returns it: whether this installation offers it, and the account's progress. */
export const onboardingSettingsSchema = z.object({
  enabled: z.boolean(),
  step: onboardingStepSchema.nullable(),
  skipped: z.object({ browser: z.string().nullable() }),
  dismissedAt: z.string().nullable(),
});
export type OnboardingSettings = z.infer<typeof onboardingSettingsSchema>;
export type OnboardingProgress = Omit<OnboardingSettings, "enabled">;

/** A change to the progress (updateSettings). The server records the times. */
export const onboardingUpdateSchema = z
  .object({
    step: onboardingStepSchema.optional(),
    skipped: z.object({ browser: z.boolean().optional() }).strict().optional(),
    /** Closed: the checklist no longer opens by itself after sign-in. */
    dismissed: z.boolean().optional(),
  })
  .strict();
export type OnboardingUpdate = z.infer<typeof onboardingUpdateSchema>;

/** The progress as `user.settings.onboarding` stores it: only what is set. */
export type StoredOnboardingProgress = {
  step?: OnboardingStep;
  skipped?: { browser?: string };
  dismissedAt?: string;
};

const record = (value: unknown): Record<string, unknown> => (value && typeof value === "object" && !Array.isArray(value) ? (value as Record<string, unknown>) : {});
const timestamp = (value: unknown): string | null => (typeof value === "string" && !Number.isNaN(Date.parse(value)) ? value : null);

/** The account's progress in its parsed settings; anything unreadable (including removed steps like `access`) counts
 * as not set. What older releases stored beside it (the Host step's choice, `host`) is dropped at the
 * next change. */
export function readOnboardingProgress(settings: unknown): OnboardingProgress {
  const stored = record(record(settings).onboarding);
  const skipped = record(stored.skipped);
  return {
    step: onboardingStepSchema.safeParse(stored.step).data ?? null,
    skipped: { browser: timestamp(skipped.browser) },
    dismissedAt: timestamp(stored.dismissedAt),
  };
}

/** The progress to store after `update` at `now`: a time already recorded stays; false clears it. */
export function applyOnboardingUpdate(settings: unknown, update: OnboardingUpdate, now: string): StoredOnboardingProgress {
  const current = readOnboardingProgress(settings);
  const recorded = (wanted: boolean | undefined, at: string | null) => (wanted === undefined ? at : wanted ? (at ?? now) : null);
  const step = update.step ?? current.step;
  const browser = recorded(update.skipped?.browser, current.skipped.browser);
  const dismissedAt = recorded(update.dismissed, current.dismissedAt);
  return {
    ...(step ? { step } : {}),
    ...(browser ? { skipped: { browser } } : {}),
    ...(dismissedAt ? { dismissedAt } : {}),
  };
}
