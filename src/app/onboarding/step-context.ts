import type { OnboardingStep, OnboardingUpdate } from "../../../shared/onboarding";
import type { OnboardingFacts, StepStatus } from "./onboarding-state";
import type { RouterWindow } from "./router-window";

/** What the open step gets from the checklist. */
export type StepContext = {
  facts: OnboardingFacts;
  statuses: Record<OnboardingStep, StepStatus>;
  /** The signed-in user, for the names suggested for a machine. */
  user: { id: string; name: string | null; email: string } | null;
  /** Open LLM Router on this r5d and its window, which the page keeps for the Models step. */
  router: RouterWindow;
  /** Open another step. */
  go: (step: OnboardingStep) => void;
  /** Open the step after this one, saving `update` with it. */
  next: (update?: OnboardingUpdate) => void;
  /** Open the step before this one. */
  back: () => void;
  /** Save `update` to the progress without moving; a failure is said in a toast. */
  save: (update: OnboardingUpdate) => void;
};
