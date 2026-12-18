/**
 * `/onboarding`: Set up your workspace. A one-page
 * checklist of four steps — Models, Worker, Browser (optional) and Ready — with
 * Plan before Ready where billing is on.
 * A compact top banner also lets people already using a coding harness hand
 * setup off via `/setup.md`.
 *
 * The open step holds its controls; the others collapse to what they produced,
 * and a click opens them. A step is done when its result exists
 * (`onboarding-state.ts`), so an account that already has a model connection
 * and a worker sees those steps done.
 *
 * The address names the open step (`#models` … `#ready`) and the account's
 * settings keep where it was left, so a reload or a later visit resumes there.
 * A fragment changed while the page is open (typed in the address bar, or Back
 * and Forward between fragments) opens its step as a reload would, and one that
 * names no step is put back to the open step.
 * Close setup records that the checklist was closed: it no longer opens by
 * itself after sign-in, and the account menu (More) reopens it.
 *
 * The page keeps Open LLM Router's window for the Models step
 * (`router-window.ts`): a window back from the router hands its callback over
 * here, or shows it, and a callback that arrives while another step is open
 * opens Models.
 */
import { useEffect, useRef, useState, type ReactNode } from "react";
import { useNavigate } from "@richie-router/react";
import { Check, Loader2, Minus, Sparkles, X } from "lucide-react";
import { api } from "@/api/client";
import { apiErrorMessage } from "@/api/api-error";
import { Button } from "@/components/ui/button";
import { CopyButton } from "@/components/ui/copy-button";
import { toast } from "@/components/ui/toast";
import { cn } from "@/lib/utils";
import { authClient } from "@/platform-lib/auth-client";
import { APP_ROUTE_PATHS } from "@/app/route-paths";
import { ErrorState, StatusBadge } from "@/app/settings/settings-ui";
import { appOrigin, formatPlatform, installCommandNames } from "@/app/settings/machines/client-info";
import { workspaceSetupPrompt } from "@/app/components/WorkerAgentPromptCard";
import { estimatedServerNow, observedLiveness } from "../../../shared/external-freshness";
import { modelLabel } from "../../../shared/model-catalog";
import type { OnboardingStep, OnboardingUpdate } from "../../../shared/onboarding";
import { connectionModels, listConnections } from "@/app/settings/models/connections";
import {
  defaultConnection,
  isOnboardingStep,
  saveOnboardingProgress,
  startingStep,
  stepStatuses,
  stepsFor,
  useOnboardingFacts,
  workspaceWorkers,
  type OnboardingFacts,
  type StepMeta,
  type StepStatus,
} from "./onboarding-state";
import { NameCode, StatusDot, STEP_BUTTON } from "./onboarding-ui";
import { useRouterWindow } from "./router-window";
import type { StepContext } from "./step-context";
import { ModelsStep } from "./steps/ModelsStep";
import { HostStep } from "./steps/HostStep";
import { BrowserStep, browserName, chromeVersionOf, shownBrowser } from "./steps/BrowserStep";
import { PlanStep, planSummary } from "./steps/PlanStep";
import { ReadyStep } from "./steps/ReadyStep";
import { PRODUCT_NAME } from "@/app/product-name";
import { useDocumentTitle } from "@/app/document-title";

const BODIES: Record<OnboardingStep, (props: { ctx: StepContext }) => ReactNode> = {
  models: ModelsStep,
  host: HostStep,
  browser: BrowserStep,
  plan: PlanStep,
  ready: ReadyStep,
};

/** How a step's mark and progress segment show it. */
type ShownState = "current" | "done" | "skipped" | "todo";
const shownState = (status: StepStatus, current: boolean): ShownState => (current ? "current" : status);

const STATUS_WORDS: Record<StepStatus, string> = { done: "done", skipped: "skipped", todo: "not started" };
/** No steps while the facts load. */
const NO_STEPS: readonly StepMeta[] = [];

/** The step the address's fragment names, if this checklist has it: #plan names none where billing is off. */
function addressStep(steps: readonly StepMeta[]): OnboardingStep | null {
  const named = window.location.hash.slice(1);
  return isOnboardingStep(named) && steps.some((step) => step.id === named) ? named : null;
}

/**
 * Whether the address is still the checklist's. Back or Forward to another page of the app changes it before the
 * router has resolved that page, and meanwhile the layout, which already follows the new address, mounts this page
 * afresh: it must not write its step into the other page's address (as `/chat/new#ready`).
 */
const atChecklist = () => window.location.pathname === APP_ROUTE_PATHS.onboarding;

function StepMark({ state, index }: { state: ShownState; index: number }) {
  const base = "flex size-8 shrink-0 items-center justify-center rounded-full border text-sm font-medium";
  if (state === "done")
    return (
      <span aria-hidden className={cn(base, "border-cyan-700 bg-cyan-700 text-white dark:border-cyan-500 dark:bg-cyan-500 dark:text-cyan-950")}>
        <Check className="size-4" />
      </span>
    );
  if (state === "skipped")
    return (
      <span aria-hidden className={cn(base, "border-border text-muted-foreground")}>
        <Minus className="size-4" />
      </span>
    );
  return (
    <span
      aria-hidden
      className={cn(base, state === "current" ? "border-2 border-cyan-700 text-cyan-800 dark:border-cyan-400 dark:text-cyan-300" : "border-border text-muted-foreground")}
    >
      {index + 1}
    </span>
  );
}

const SEGMENT_CLASSES: Record<ShownState, string> = {
  current: "bg-cyan-700 dark:bg-cyan-400",
  done: "bg-cyan-700/45 dark:bg-cyan-400/45",
  skipped: "bg-muted-foreground/30",
  todo: "bg-muted",
};

/** The badge beside a step's title: Optional (quiet). */
function StepBadge({ step }: { step: StepMeta }) {
  if (step.kind === "optional") return <StatusBadge>Optional</StatusBadge>;
  return null;
}

/** What a collapsed step produced, or what it is for. */
function StepSummary({ step, status, facts, routerConfigured }: { step: OnboardingStep; status: StepStatus; facts: OnboardingFacts; routerConfigured: boolean }) {
  switch (step) {
    case "models": {
      const entry = defaultConnection(facts.providers);
      if (!entry)
        return routerConfigured ? (
          <>Your models through Open LLM Router, or an API key, AWS Bedrock or an OpenAI-compatible endpoint.</>
        ) : (
          <>An Anthropic or OpenAI API key, AWS Bedrock, or an OpenAI-compatible endpoint.</>
        );
      const models = connectionModels(entry);
      const model = models.find((candidate) => candidate.modelId === facts.providers?.defaultModelId) ?? models[0];
      const more = facts.providers ? listConnections(facts.providers).filter((other) => other.connection.enabled && !other.connection.isDefault).length : 0;
      return (
        <>
          {model ? `${modelLabel(model)} on ` : ""}
          {entry.connection.name}
          {models.length ? ` · ${models.length} ${models.length === 1 ? "model" : "models"}` : ""}
          {more ? ` · ${more} more enabled` : ""}
        </>
      );
    }
    case "host": {
      const workers = workspaceWorkers(facts.workers);
      if (!workers.length) {
        return <>Your laptop, an existing server, or a fresh VPS — set up with an agent or paired commands.</>;
      }
      const now = estimatedServerNow(facts.workers?.serverTime, facts.workersReadAt, Date.now());
      return (
        <span className="flex flex-wrap gap-x-4 gap-y-1">
          {workers.map((worker) => {
            const liveness = observedLiveness(worker, now);
            return (
              <span key={worker.id} className="inline-flex min-w-0 items-center gap-1.5">
                <StatusDot tone={liveness === "connected" ? "ok" : liveness === "stale" ? "warn" : "muted"} />
                <span className="font-mono text-foreground">{worker.label}</span>
                <span>{formatPlatform(worker.hostInfo) ?? ""}</span>
              </span>
            );
          })}
        </span>
      );
    }
    case "browser": {
      const browser = shownBrowser(facts.browsers?.browsers ?? []);
      if (browser) {
        const chrome = chromeVersionOf(browser);
        return (
          <>
            {installCommandNames(facts.workers).browser} on <NameCode>{browserName(browser)}</NameCode>
            {chrome ? ` · Chrome ${chrome.split(".")[0]}` : ""}
          </>
        );
      }
      if (status === "skipped") return <>Skipped · connect a browser later in Settings → Browser.</>;
      return <>Your own Chrome profile, whenever you want agents to open local apps or signed-in pages. Skip anytime.</>;
    }
    case "plan":
      return <>{planSummary(facts)}</>;
    case "ready":
      return status === "done" ? <>You've started a task. Start more from New chat, and follow them from any device.</> : <>Your first task, with a model, an effort and a worker.</>;
  }
}

export function OnboardingPage() {
  const session = authClient.useSession();
  const navigate = useNavigate();
  const signedIn = !!session.data;
  const userQuery = api.getCurrentUser.useQuery({ queryKey: ["getCurrentUser"], queryData: {}, enabled: signedIn });
  const user = userQuery.data?.status === 200 ? userQuery.data.payload : null;
  const [open, setOpen] = useState<OnboardingStep | null>(null);
  const [closing, setClosing] = useState(false);
  const { facts, error, retry, billingFetching } = useOnboardingFacts({
    enabled: signedIn,
    pollWorkers: open === "host" || open === "ready",
    pollBrowsers: open === "browser" || open === "ready",
  });
  const statuses = facts ? stepStatuses(facts) : null;
  // The steps this account's checklist has: Plan only where billing is on.
  const steps = facts ? stepsFor(facts) : NO_STEPS;
  const headingRef = useRef<HTMLHeadingElement>(null);
  const moved = useRef(false);
  // A router callback opens Models, through `go` once the page defines it.
  const goRef = useRef<(step: OnboardingStep) => void>(() => undefined);
  const router = useRouterWindow({ enabled: signedIn, onCallback: () => goRef.current("models") });

  // Signed out: the sign-in page. An installation without the checklist: the app.
  useEffect(() => {
    if (!session.isPending && !session.data) void navigate({ to: APP_ROUTE_PATHS.home, replace: true });
  }, [navigate, session.data, session.isPending]);
  // This installation offers no checklist: leave at once, without rewriting the address's step.
  const off = facts?.enabled === false;
  useEffect(() => {
    if (!off) return;
    void navigate({ to: APP_ROUTE_PATHS.newChat, replace: true });
  }, [off, navigate]);

  // The step to open: the one the address names (`addressStep`), else Models for a window back from Open LLM Router,
  // else where it was left, else the first not done. Chosen once the account's plan is read afresh where it is being
  // read again, so a payment just made counts (startingStep moves past a Plan step it completed), and only at the
  // checklist's own address (`atChecklist`).
  useEffect(() => {
    if (off) return;
    if (!facts || !statuses || open || billingFetching || !atChecklist()) return;
    const step = addressStep(steps) ?? (router.landed ? "models" : startingStep(statuses, facts.progress, steps));
    setOpen(step);
    window.history.replaceState(window.history.state, "", `#${step}`);
  }, [facts, off, open, statuses, steps, router.landed, billingFetching]);

  // A change of only the fragment (typed in the address bar, or Back and Forward between fragments) keeps the page
  // mounted: the page follows it (`followAddress`, below, as the latest render defines it).
  const followAddress = useRef<() => void>(() => undefined);
  useEffect(() => {
    const listener = () => followAddress.current();
    window.addEventListener("hashchange", listener);
    return () => window.removeEventListener("hashchange", listener);
  }, []);

  // A step opened later scrolls under the top and takes focus at its heading.
  useEffect(() => {
    if (!open || !moved.current) return;
    const card = document.getElementById(`onboarding-step-${open}`);
    card?.scrollIntoView({ block: "start", behavior: window.matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" });
    headingRef.current?.focus({ preventScroll: true });
  }, [open]);

  useDocumentTitle("Set up your workspace");

  const save = async (update: OnboardingUpdate) => {
    try {
      await saveOnboardingProgress(update);
    } catch (cause) {
      toast.error("Could not save your progress", apiErrorMessage(cause, "Try again."));
      throw cause;
    }
  };

  const go = (step: OnboardingStep, update?: OnboardingUpdate) => {
    moved.current = true;
    setOpen(step);
    window.history.replaceState(window.history.state, "", `#${step}`);
    // Where the checklist was left, with what the step decided; a failure is said in a toast.
    save({ ...update, step }).catch(() => undefined);
  };
  goRef.current = (step) => {
    if (step !== open) go(step);
  };
  // The page and its address agree, as after a reload: a fragment that names a step of this checklist opens it as the
  // buttons do (which also saves it as where the checklist was left), and any other fragment is put back to the open
  // step. Not before a step is open, since choosing one reads the address itself, nor at another page's address (by
  // the HTML standard, Back to another page of the app fires `hashchange` too when the fragments differ, though
  // browsers today don't).
  followAddress.current = () => {
    if (!open || !atChecklist()) return;
    const named = addressStep(steps);
    if (!named) window.history.replaceState(window.history.state, "", `#${open}`);
    else if (named !== open) go(named);
  };

  const closeSetup = async () => {
    setClosing(true);
    try {
      await save({ dismissed: true });
      toast("Setup closed", { description: "It won't open by itself again. Reopen it any time from More → Set up your workspace." });
      void navigate({ to: APP_ROUTE_PATHS.newChat });
    } catch {
      setClosing(false);
    }
  };

  if (router.handingOff) {
    return (
      <div className="flex min-h-[50vh] items-center justify-center gap-2 text-sm text-muted-foreground" role="status">
        <Loader2 aria-hidden className="size-5 animate-spin" />
        Back from Open LLM Router…
      </div>
    );
  }
  if (session.isPending || !signedIn || (!facts && !error) || off) {
    return (
      <div className="flex min-h-[50vh] items-center justify-center" role="status">
        <Loader2 aria-hidden className="size-6 animate-spin text-muted-foreground" />
        <span className="sr-only">Loading your setup…</span>
      </div>
    );
  }
  if (!facts || !statuses) {
    return (
      <div className="mx-auto w-full max-w-[880px] px-4 py-10 sm:px-8">
        <ErrorState message={apiErrorMessage(error, "Could not load your setup.")} onRetry={() => void retry()} />
      </div>
    );
  }

  const index = steps.findIndex((step) => step.id === open);
  const firstName = user?.name?.trim().split(/\s+/)[0];
  const ctx = (step: OnboardingStep): StepContext => {
    const position = steps.findIndex((candidate) => candidate.id === step);
    return {
      facts,
      statuses,
      user: user ? { id: user.id, name: user.name, email: user.email } : null,
      router,
      go: (target) => go(target),
      next: (update) => go(steps[Math.min(position + 1, steps.length - 1)]!.id, update),
      back: () => go(steps[Math.max(position - 1, 0)]!.id),
      save: (update) => void save(update).catch(() => undefined),
    };
  };

  return (
    <div className="min-w-0">
      {/* 48 px with its border, like the sidebar's header beside it, so their lines meet. */}
      <div className="sticky top-0 z-10 h-12 border-b bg-background/95 backdrop-blur">
        <div className="mx-auto flex h-full w-full max-w-[880px] items-center justify-between gap-3 px-4 sm:px-8">
          <div className="flex min-w-0 items-center gap-3" aria-live="polite">
            <p className="whitespace-nowrap text-sm text-muted-foreground">{index >= 0 ? `Step ${index + 1} of ${steps.length}` : "Set up your workspace"}</p>
            <ol aria-hidden className="flex items-center gap-1">
              {steps.map((step) => (
                <li key={step.id} className={cn("h-1.5 w-4 rounded-full sm:w-7", SEGMENT_CLASSES[shownState(statuses[step.id], step.id === open)])} />
              ))}
            </ol>
          </div>
          <Button type="button" variant="ghost" size="sm" className={STEP_BUTTON} disabled={closing} aria-label="Close setup" onClick={() => void closeSetup()}>
            {closing ? <Loader2 aria-hidden className="animate-spin" /> : <X aria-hidden />}
            <span className="hidden sm:inline">Close setup</span>
          </Button>
        </div>
      </div>

      <div className="mx-auto w-full max-w-[880px] px-4 pb-16 pt-6 sm:px-8 sm:pt-8">
        <header className="space-y-2">
          <h1 className="text-2xl font-semibold tracking-tight">Set up your workspace</h1>
          <p className="max-w-2xl text-sm text-muted-foreground">
            {firstName ? `Welcome, ${firstName}. ` : ""}
            {facts.billing.on
              ? "About five minutes: models, one worker and a plan are enough for a first task — a browser is optional and can wait."
              : "About five minutes: models and one worker are enough for a first task — a browser is optional and can wait."}
          </p>
        </header>

        <section
          aria-label="Set up with a coding harness"
          className="mt-5 min-w-0 space-y-2.5 rounded-xl border border-cyan-600/25 bg-cyan-500/[0.06] p-3.5 sm:p-4 dark:border-cyan-400/25 dark:bg-cyan-400/[0.06]"
        >
          <div className="flex min-w-0 items-start gap-3">
            <span
              aria-hidden
              className="mt-0.5 flex size-8 shrink-0 items-center justify-center rounded-lg border border-cyan-600/25 bg-background text-cyan-700 dark:border-cyan-400/25 dark:text-cyan-400"
            >
              <Sparkles className="size-4" />
            </span>
            <div className="min-w-0 space-y-0.5">
              <p className="text-sm font-semibold leading-snug text-foreground">Already using a coding harness like Claude Code or Codex?</p>
              <p className="text-xs leading-relaxed text-muted-foreground">
                Paste this prompt to connect your models and workers (and optionally connect an initial repo to your workspace) — then skip this checklist.
              </p>
            </div>
          </div>
          <div className="flex min-w-0 flex-wrap items-center justify-between gap-2 rounded-lg border bg-background p-2 pl-3">
            <code className="min-w-[min(100%,14rem)] flex-1 font-mono text-xs leading-relaxed text-foreground [overflow-wrap:anywhere]">
              Start my workspace on {PRODUCT_NAME}: <span className="font-medium text-cyan-700 dark:text-cyan-400">{`${appOrigin()}/setup.md`}</span>
            </code>
            <CopyButton
              text={workspaceSetupPrompt()}
              size="sm"
              label="Copy prompt"
              copiedLabel="Copied"
              title="Copy workspace setup prompt"
              copiedTitle="Copied workspace setup prompt"
              className={cn(STEP_BUTTON, "ml-auto shrink-0")}
            />
          </div>
        </section>

        <ol aria-label="Setup steps" className="mt-5 space-y-3">
          {steps.map((step, position) => {
            const status = statuses[step.id];
            const current = step.id === open;
            const shown = shownState(status, current);
            const Body = BODIES[step.id];
            const aside = status === "done" || status === "skipped" ? "Change" : null;
            return (
              <li
                key={step.id}
                id={`onboarding-step-${step.id}`}
                aria-current={current ? "step" : undefined}
                className={cn(
                  "relative min-w-0 scroll-mt-16 rounded-xl border bg-card transition-colors",
                  current ? "border-foreground/25 shadow-sm" : "hover:border-foreground/25",
                )}
              >
                <div className={cn("flex min-w-0 items-start gap-3 p-4 sm:gap-4", current ? "sm:px-6 sm:pt-6" : "sm:px-6")}>
                  <StepMark state={shown} index={position} />
                  <div className="min-w-0 flex-1">
                    {current ? (
                      <h2 ref={headingRef} tabIndex={-1} className="flex flex-wrap items-center gap-2 text-xl font-semibold tracking-tight outline-none">
                        {step.title}
                        <StepBadge step={step} />
                      </h2>
                    ) : (
                      <>
                        <h2 className="flex flex-wrap items-center gap-2 text-base font-semibold">
                          <button
                            type="button"
                            onClick={() => go(step.id)}
                            aria-label={`${step.title}, ${STATUS_WORDS[status]}`}
                            aria-describedby={`onboarding-summary-${step.id}`}
                            className="text-left outline-none after:absolute after:inset-0 after:rounded-xl after:content-[''] focus-visible:after:ring-2 focus-visible:after:ring-ring/50"
                          >
                            {step.title}
                          </button>
                          <StepBadge step={step} />
                        </h2>
                        <div id={`onboarding-summary-${step.id}`} className="mt-0.5 min-w-0 text-sm text-muted-foreground [overflow-wrap:anywhere]">
                          <StepSummary step={step.id} status={status} facts={facts} routerConfigured={!!router.state?.configured} />
                        </div>
                      </>
                    )}
                  </div>
                  {!current && aside ? (
                    <span aria-hidden className="shrink-0 self-center text-sm font-medium text-primary">
                      {aside}
                    </span>
                  ) : null}
                </div>
                {current ? (
                  <div className="min-w-0 px-4 pb-4 sm:pb-6 sm:pl-[4.5rem] sm:pr-6">
                    <Body ctx={ctx(step.id)} />
                  </div>
                ) : null}
              </li>
            );
          })}
        </ol>
      </div>
    </div>
  );
}
