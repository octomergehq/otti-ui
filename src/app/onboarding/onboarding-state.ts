/**
 * The setup checklist's state. A step is done when
 * its result exists, read where the rest of the app reads it: a default model
 * connection, a worker, a browser (optional), a chat. The account's settings keep only the progress (`shared/onboarding.ts`):
 * where the checklist was left, whether Browser was skipped and whether it was
 * closed.
 *
 * The checklist opens after sign-in (`useOnboardingLanding`) while a required
 * setup step (Models or Worker) isn't done and it hasn't been closed; an
 * account with a model connection and a workspace worker lands directly in the
 * app even before its first chat exists, and so does somebody with an API model
 * in a team with projects of its own, whose chats run on the team's workers.
 * More in the sidebar reopens the checklist any time.
 */
import type { GitProviderDescriptor } from "../../../shared/git-providers";
import { api, client, queryClient } from "@/api/client";
import { isArchivedProject } from "@/app/archive/archive-model";
import { BILLING_QUERY_KEY } from "@/app/billing/billing-api";
import { inDesktop } from "@/app/desktop/bridge";
import { connectionModels, isYourAgents, listConnections, type AiProviderSettings, type ConnectionEntry } from "@/app/settings/models/connections";
import type { BillingView } from "../../../shared/billing";
import type { MachineRead } from "../../../shared/external-freshness";
import { ONBOARDING_STEPS, type OnboardingProgress, type OnboardingStep, type OnboardingUpdate } from "../../../shared/onboarding";

export type StepStatus = "done" | "skipped" | "todo";

export type StepMeta = {
  id: OnboardingStep;
  title: string;
  /** Optional steps can be skipped cleanly in one click. */
  kind: "required" | "optional";
};

/** Every step, in order. */
export const STEPS: readonly StepMeta[] = [
  { id: "models", title: "Your agents", kind: "required" },
  { id: "host", title: "Worker", kind: "required" },
  { id: "browser", title: "Browser", kind: "optional" },
  { id: "ready", title: "Ready", kind: "required" },
];

export const isOnboardingStep = (value: unknown): value is OnboardingStep => typeof value === "string" && (ONBOARDING_STEPS as readonly string[]).includes(value);

/** The chats query the checklist reads: does the account have a chat at all. */
const FIRST_CHAT_QUERY = { queryKey: ["getRecentChats", 1], queryData: { query: { limit: 1 } } } as const;

type WorkersPayload = Awaited<ReturnType<typeof client.getUserWorkers>>["payload"];
export type AccountWorker = WorkersPayload["workers"][number];
type BrowsersPayload = Awaited<ReturnType<typeof client.getUserBrowsers>>["payload"];
export type AccountBrowser = BrowsersPayload["browsers"][number];

const chosenConnection = (settings: AiProviderSettings | null): ConnectionEntry | null => (settings ? (listConnections(settings).find((entry) => entry.connection.isDefault) ?? null) : null);

/** The default connection: what chats run on when they choose no model. Null while it offers none, as Your agents does
 * once none of them is signed in. */
export function defaultConnection(settings: AiProviderSettings | null): ConnectionEntry | null {
  const entry = chosenConnection(settings);
  return entry && connectionModels(entry).length ? entry : null;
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
  /** When the workers were read, for their ages (`machineReadNow`). */
  workersRead: MachineRead;
  browsers: BrowsersPayload | null;
  /** When the browsers were read, the same. */
  browsersRead: MachineRead;
  hasChat: boolean;
  /** The account's billing (`getBilling`), whose plan Ready names; null where billing is off, and until it is read. */
  billing: BillingView | null;
};

/** Each step's status, from what the account has and the progress kept. */
export function stepStatuses(facts: OnboardingFacts): Record<OnboardingStep, StepStatus> {
  const workers = workspaceWorkers(facts.workers);
  return {
    models: defaultConnection(facts.providers) ? "done" : "todo",
    host: workers.length ? "done" : "todo",
    browser: facts.browsers?.browsers.length ? "done" : facts.progress.skipped.browser ? "skipped" : "todo",
    ready: facts.hasChat ? "done" : "todo",
  };
}

/** The step a checklist opened without one in its address starts at: where it was left, else the first not done. */
export function startingStep(statuses: Record<OnboardingStep, StepStatus>, progress: OnboardingProgress): OnboardingStep {
  return progress.step ?? STEPS.find((step) => statuses[step.id] === "todo")?.id ?? "ready";
}

/**
 * Everything the checklist shows, read once and refreshed where it changes:
 * the workers every 3 s while `pollWorkers` (the step that waits for one), and
 * every 15 s otherwise so their dots stay true; the browsers likewise with
 * `pollBrowsers`. The git providers' connections come with the settings
 * (`connectedGitProviders`). `facts` is null until the essential reads
 * (settings, connections, workers, browsers, chats) have answered.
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
  // The account's plan, where billing is on: nothing here waits for it.
  const billingOn = settings.data?.status === 200 && settings.data.payload.installation.billing;
  const billing = api.getBilling.useQuery({ queryKey: [...BILLING_QUERY_KEY], queryData: {}, enabled: enabled && billingOn, ...again });

  const essential = [settings, providers, workers, browsers, chats];
  const error = essential.find((query) => query.isError)?.error ?? null;
  const settingsPayload = settings.data?.status === 200 ? settings.data.payload : null;
  const billingView = billing.data?.status === 200 ? billing.data.payload : null;
  const facts: OnboardingFacts | null =
    settingsPayload &&
    providers.data?.status === 200 &&
    workers.data?.status === 200 &&
    browsers.data?.status === 200 &&
    chats.data?.status === 200
      ? {
          enabled: settingsPayload.onboarding.enabled,
          gitProviders: settingsPayload.installation.gitProviders,
          connectedGitProviders: settingsPayload.connectedGitProviders,
          progress: settingsPayload.onboarding,
          providers: providers.data.payload,
          workers: workers.data.payload,
          workersRead: { dataUpdatedAt: workers.dataUpdatedAt, errorUpdatedAt: workers.errorUpdatedAt },
          browsers: browsers.data.payload,
          browsersRead: { dataUpdatedAt: browsers.dataUpdatedAt, errorUpdatedAt: browsers.errorUpdatedAt },
          hasChat: chats.data.payload.length > 0,
          billing: billingOn && billingView?.offered ? billingView : null,
        }
      : null;
  const retry = () => Promise.all(essential.filter((query) => query.isError).map((query) => query.refetch()));
  return { facts, error, retry };
}

/**
 * Where a signed-in account lands (`/`, where sign-in returns): the checklist
 * while a required setup step (models or workspace worker) isn't done and it
 * hasn't been closed, else the app. Accounts set up
 * via a coding harness (`setup.md`) land directly in the app even before their
 * first chat exists. Somebody in a team with projects of its own needs no worker
 * for them, only an API model. Unreadable state never keeps anyone out of the app.
 */
export function useOnboardingLanding(enabled: boolean): "pending" | "onboarding" | "app" {
  const settings = api.getSettings.useQuery({ queryKey: ["getSettings"], queryData: {}, enabled });
  const onboarding = settings.data?.status === 200 ? settings.data.payload.onboarding : null;
  const wanted = enabled && !!onboarding?.enabled && !onboarding.dismissedAt;
  const providers = api.getAiProviderSettings.useQuery({ queryKey: ["getAiProviderSettings"], queryData: {}, enabled: wanted });
  const workers = api.getUserWorkers.useQuery({ queryKey: ["getUserWorkers"], queryData: {}, enabled: wanted });
  // The desktop app's window leaves a team's own projects to the browser: what is missing there is this person's own.
  const projects = api.getProjects.useQuery({ queryKey: ["getProjects"], queryData: {}, enabled: wanted && !inDesktop });
  if (!enabled) return "pending";
  if (settings.isError) return "app";
  if (!onboarding) return "pending";
  if (!wanted) return "app";
  if (providers.isError || workers.isError) return "app";
  if (providers.data?.status !== 200 || workers.data?.status !== 200) return "pending";
  // A default model connection and a workspace worker are enough. The connection may offer no model just now: whoever's
  // agents are signed out again finds what to do in the chat, not a setup.
  if (chosenConnection(providers.data.payload) && workspaceWorkers(workers.data.payload).length > 0) return "app";
  // The agents on somebody's own computer don't run a team's chats.
  if (inDesktop || !listConnections(providers.data.payload).some((entry) => (entry.connection.isDefault || entry.connection.enabled) && !isYourAgents(entry))) return "onboarding";
  if (projects.isError) return "app";
  if (projects.data?.status !== 200) return "pending";
  return projects.data.payload.some((project) => project.team && !isArchivedProject(project)) ? "app" : "onboarding";
}

/** Whether this installation offers the checklist: More shows its entry only then. */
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
