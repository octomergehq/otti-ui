import type { OnboardingStep, OnboardingUpdate } from "../../../shared/onboarding";
import type { OnboardingFacts, StepStatus } from "./onboarding-state";
import type { AgentHostsResponse } from "../../../shared/agent-hosts";
import type { SetupHere } from "./desktop/setup-here";

/** What the open step gets from the checklist. */
export type StepContext = {
  facts: OnboardingFacts;
  statuses: Record<OnboardingStep, StepStatus>;
  /** The signed-in user, for the names suggested for a machine. */
  user: { id: string; name: string | null; email: string } | null;
  /** This computer, inside the desktop app, which can start what the steps need; null in a browser. */
  here: SetupHere | null;
  /** The computers that run the person's agents, inside the desktop app; null until they are read, and in a browser,
   * whose Models step reads them. */
  agentHosts: AgentHostsResponse | null;
  /** The code of the agents' sign-in whose approval page the checklist opened. */
  approvalOpened: string | null;
  /** Open another step. */
  go: (step: OnboardingStep) => void;
  /** Open the step after this one, saving `update` with it. */
  next: (update?: OnboardingUpdate) => void;
  /** Open the step before this one. */
  back: () => void;
  /** Save `update` to the progress without moving; a failure is said in a toast. */
  save: (update: OnboardingUpdate) => void;
};
