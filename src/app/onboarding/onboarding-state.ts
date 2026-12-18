/**
 * The setup checklist's state. A step is done when
 * its result exists, read where the rest of the app reads it: a default model
 * connection, a worker, a browser (optional), a plan (where billing is on), a
 * chat. The account's settings keep only the progress (`shared/onboarding.ts`):
 * where the checklist was left, whether Browser was skipped and whether it was
 * closed.
 *
 * The checklist opens after sign-in (`useOnboardingLanding`) while a required
 * setup step (Models, Worker, or Plan where billing is on) isn't done and it
 * hasn't been closed; an account with a model connection, a workspace worker,
 * and a plan (where billing is on) lands directly in the app even before its
 * first chat exists. The account menu reopens the checklist any time.
 */
import type { GitProviderDescriptor } from "../../../shared/git-providers";
import { api, client, queryClient } from "@/api/client";
import { promptWorkers } from "@/app/chat/worker-selection";
import { BILLING_QUERY_KEY } from "@/app/billing/billing-api";
import { listConnections, type AiProviderSettings, type ConnectionEntry } from "@/app/settings/models/connections";
import type { BillingView } from "../../../shared/billing";
import { ONBOARDING_STEPS, type OnboardingProgress, type OnboardingStep, type OnboardingUpdate } from "../../../shared/onboarding";

export type StepStatus = "done" | "skipped" | "todo";

export type StepMeta = {
  id: OnboardingStep;
  title: string;
  /** Optional steps can be skipped cleanly in one click. */
  kind: "required" | "optional";
};

/** Every step, in order. The Plan step is there only where billing is on (`stepsFor`). */
export const STEPS: readonly StepMeta[] = [
  { id: "models", title: "Model providers", kind: "required" },
  { id: "host", title: "Worker", kind: "required" },
  { id: "browser", title: "Browser", kind: "optional" },
  { id: "plan", title: "Plan", kind: "required" },
  { id: "ready", title: "Ready", kind: "required" },
];

/** The steps this account's checklist has: the Plan step where billing is on. The same array each time. */
export function stepsFor(facts: Pick<OnboardingFacts, "billing">): readonly StepMeta[] {
  return facts.billing.on ? STEPS : STEPS_WITHOUT_PLAN;
}
const STEPS_WITHOUT_PLAN: readonly StepMeta[] = STEPS.filter((step) => step.id !== "plan");

export const isOnboardingStep = (value: unknown): value is OnboardingStep => typeof value === "string" && (ONBOARDING_STEPS as readonly string[]).includes(value);

/** The chats query the checklist reads: does the account have a chat at all. */
const FIRST_CHAT_QUERY = { queryKey: ["getRecentChats", 1], queryData: { query: { limit: 1 } } } as const;

type WorkersPayload = Awaited<ReturnType<typeof client.getUserWorkers>>["payload"];
export type AccountWorker = WorkersPayload["workers"][number];
type BrowsersPayload = Awaited<ReturnType<typeof client.getUserBrowsers>>["payload"];
export type AccountBrowser = BrowsersPayload["browsers"][number];

/** The default connection: what chats run on when they choose no model. */
export function defaultConnection(settings: AiProviderSettings | null): ConnectionEntry | null {
  return settings ? (listConnections(settings).find((entry) => entry.connection.isDefault) ?? null) : null;
}

/** Workers that hold a workspace: a remote can't run a chat. */
export const workspaceWorkers = (payload: WorkersPayload | null | undefined) => (payload?.workers ?? []).filter((worker) => !worker.remote);

export type OnboardingFacts = {
  /** Whether this installation offers the checklist. */
  enabled: boolean;
  /** The git providers the installation offers, in the edition's order: Ready's repository sources. */
  gitProviders: GitProviderDescriptor[];
  /** The offered git providers the account connected to (`getSettings`' `connectedGitProviders`: GitHub's grant). */
  connectedGitProviders: string[];
  progress: OnboardingProgress;
  providers: AiProviderSettings | null;
  workers: WorkersPayload | null;
  /** When the workers were read, for their ages (`estimatedServerNow`). */
  workersReadAt: number;
  browsers: BrowsersPayload | null;
  /** When the browsers were read, and when a read of them last failed, for their ages (`browserReadNow`). */
  browsersReadAt: number;
  browsersFailedAt: number;
  hasChat: boolean;
  /**
   * Billing: `on` where it is on in this installation, with
   * the account's billing (`getBilling`); the Plan step is done once the
   * account may run agents (an administrator, a comp or a subscription).
   */
  billing: { on: boolean; view: BillingView | null };
};

/** Each step's status, from what the account has and the progress kept. */
export function stepStatuses(facts: OnboardingFacts): Record<OnboardingStep, StepStatus> {
  const workers = workspaceWorkers(facts.workers);
  return {
    models: defaultConnection(facts.providers) ? "done" : "todo",
    host: workers.length ? "done" : "todo",
    browser: facts.browsers?.browsers.length ? "done" : facts.progress.skipped.browser ? "skipped" : "todo",
    plan: !facts.billing.on || facts.billing.view?.access.canRunAgents ? "done" : "todo",
    ready: facts.hasChat ? "done" : "todo",
  };
}

/** Whether the account may run agents: where billing is on, with a plan (or as an administrator or comped). */
export const canRunAgents = (facts: Pick<OnboardingFacts, "billing">) => !facts.billing.on || !!facts.billing.view?.access.canRunAgents;

/** The step a checklist opened without one in its address starts at: where it was left, else the first not done. A
 * checklist left at Plan goes on once the account has a plan (paid on the plans page or in Settings → Billing, or
 * comped): the Plan step is behind it, so it starts at the first step not done. */
export function startingStep(statuses: Record<OnboardingStep, StepStatus>, progress: OnboardingProgress, steps: readonly StepMeta[] = STEPS): OnboardingStep {
  const left = progress.step && steps.some((step) => step.id === progress.step) ? progress.step : null;
  if (left && !(left === "plan" && statuses.plan === "done")) return left;
  return steps.find((step) => statuses[step.id] === "todo")?.id ?? "ready";
}

/**
 * Everything the checklist shows, read once and refreshed where it changes:
 * the workers every 3 s while `pollWorkers` (the step that waits for one), and
 * every 15 s otherwise so their dots stay true; the browsers likewise with
 * `pollBrowsers`. The git providers' connections come with the settings
 * (`connectedGitProviders`). `facts` is null until the essential reads
 * (settings, connections, workers, browsers, chats, and the account's billing
 * where billing is on) have answered.
 */
export function useOnboardingFacts({ enabled = true, pollWorkers = false, pollBrowsers = false } = {}) {
  // What another tab may change (a project or connection added in Settings) is read again when this tab is back.
  const again = { refetchOnWindowFocus: "always" as const };
  // The settings also carry the git providers' connections (GitHub's grant), which another tab may add.
  const settings = api.getSettings.useQuery({ queryKey: ["getSettings"], queryData: {}, enabled, ...again });
  const providers = api.getAiProviderSettings.useQuery({ queryKey: ["getAiProviderSettings"], queryData: {}, enabled, ...again });
  const workers = api.getUserWorkers.useQuery({ queryKey: ["getUserWorkers"], queryData: {}, enabled, refetchInterval: pollWorkers ? 3000 : 15_000, ...again });
  const browsers = api.getUserBrowsers.useQuery({ queryKey: ["getUserBrowsers"], queryData: {}, enabled, refetchInterval: pollBrowsers ? 3000 : 15_000, ...again });
  const chats = api.getRecentChats.useQuery({ ...FIRST_CHAT_QUERY, enabled, ...again });
  // The account's plan, where billing is on: a checkout in another tab or a seat offered meanwhile shows when this tab is back.
  const billingOn = settings.data?.status === 200 && settings.data.payload.installation.billing;
  const billing = api.getBilling.useQuery({ queryKey: [...BILLING_QUERY_KEY], queryData: {}, enabled: enabled && billingOn, ...again });

  const essential = [settings, providers, workers, browsers, chats, ...(billingOn ? [billing] : [])];
  const error = essential.find((query) => query.isError)?.error ?? null;
  const settingsPayload = settings.data?.status === 200 ? settings.data.payload : null;
  const billingView = billing.data?.status === 200 ? billing.data.payload : null;
  const facts: OnboardingFacts | null =
    settingsPayload &&
    providers.data?.status === 200 &&
    workers.data?.status === 200 &&
    browsers.data?.status === 200 &&
    chats.data?.status === 200 &&
    (!billingOn || billingView)
      ? {
          enabled: settingsPayload.onboarding.enabled,
          gitProviders: settingsPayload.installation.gitProviders,
          connectedGitProviders: settingsPayload.connectedGitProviders,
          progress: settingsPayload.onboarding,
          providers: providers.data.payload,
          workers: workers.data.payload,
          workersReadAt: workers.dataUpdatedAt,
          browsers: browsers.data.payload,
          browsersReadAt: browsers.dataUpdatedAt,
          browsersFailedAt: browsers.errorUpdatedAt,
          hasChat: chats.data.payload.length > 0,
          // Billing off reads as no Plan step, whatever the view would say.
          billing: { on: billingOn && !!billingView?.offered, view: billingOn && billingView?.offered ? billingView : null },
        }
      : null;
  const retry = () => Promise.all(essential.filter((query) => query.isError).map((query) => query.refetch()));
  // The account's plan is being read again (a payment just made, another tab back in focus): what was cached may be
  // from before it, so the checklist doesn't choose its step from it.
  const billingFetching = billingOn && billing.isFetching;
  return { facts, error, retry, billingFetching };
}

/**
 * Where a signed-in account lands (`/`, where sign-in returns): the checklist
 * while a required setup step (models, workspace worker, or plan where billing
 * is on) isn't done and it hasn't been closed, else the app. Accounts set up
 * via a coding harness (`setup.md`) land directly in the app even before their
 * first chat exists. Unreadable state never keeps anyone out of the app.
 */
export function useOnboardingLanding(enabled: boolean): "pending" | "onboarding" | "app" {
  const settings = api.getSettings.useQuery({ queryKey: ["getSettings"], queryData: {}, enabled });
  const onboarding = settings.data?.status === 200 ? settings.data.payload.onboarding : null;
  const wanted = enabled && !!onboarding?.enabled && !onboarding.dismissedAt;
  const billingOn = settings.data?.status === 200 && settings.data.payload.installation.billing;
  const providers = api.getAiProviderSettings.useQuery({ queryKey: ["getAiProviderSettings"], queryData: {}, enabled: wanted });
  const workers = api.getUserWorkers.useQuery({ queryKey: ["getUserWorkers"], queryData: {}, enabled: wanted });
  const billing = api.getBilling.useQuery({ queryKey: [...BILLING_QUERY_KEY], queryData: {}, enabled: wanted && billingOn });
  if (!enabled) return "pending";
  if (settings.isError) return "app";
  if (!onboarding) return "pending";
  if (!wanted) return "app";
  if (providers.isError || workers.isError || (billingOn && billing.isError)) return "app";
  if (providers.data?.status !== 200 || workers.data?.status !== 200) return "pending";
  if (billingOn && billing.data?.status !== 200) return "pending";
  // A plan just bought: the cached view may be from before the payment, and its read again decides.
  if (billingOn && billing.isFetching) return "pending";
  const hasWorker = workspaceWorkers(workers.data.payload).length > 0;
  const view = billingOn && billing.data?.status === 200 ? billing.data.payload : null;
  const hasPlan = !view?.offered || view.access.canRunAgents;
  // A default model connection, a workspace worker, and a plan where billing is on are enough.
  return defaultConnection(providers.data.payload) && hasWorker && hasPlan ? "app" : "onboarding";
}

/** Whether this installation offers the checklist: the account menu shows its entry only then. */
export function useOnboardingEnabled(enabled = true): boolean {
  const settings = api.getSettings.useQuery({ queryKey: ["getSettings"], queryData: {}, enabled });
  return settings.data?.status === 200 && settings.data.payload.onboarding.enabled;
}

/** Saves a change to the progress; the settings the app holds follow the answer. Rejects with the server's reason. */
export async function saveOnboardingProgress(update: OnboardingUpdate) {
  const response = await client.updateSettings({ body: { onboarding: update } });
  queryClient.setQueryData(["getSettings"], response);
  return response.payload.onboarding;
}

/** The workers as the composer's worker menu lists them, at the server's time. */
export function menuWorkers(facts: OnboardingFacts) {
  return promptWorkers(facts.workers ?? undefined, facts.workersReadAt || Date.now());
}
