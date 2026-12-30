/**
 * `/onboarding`: Set up your workspace. A one-page
 * checklist of four steps — Models, Worker, Browser (optional) and Project.
 * On top, a browser on a computer offers the desktop app, which
 * sets the computer up with one button per step, until the account has a
 * worker; and people already using a coding harness can hand the setup off to
 * it via `/setup.md`.
 *
 * The open step holds its controls; the others collapse to what they produced,
 * and a click opens them. A step is done when its result exists
 * (`onboarding-state.ts`), so an account that already has a model connection
 * and a worker sees those steps done.
 *
 * The address names the open step (`#models` … `#project`) and the account's
 * settings keep where it was left, so a reload or a later visit resumes there.
 * A fragment changed while the page is open (typed in the address bar, or Back
 * and Forward between fragments) opens its step as a reload would, and one that
 * names no step is put back to the open step.
 * Close setup records that the checklist was closed: it no longer opens by
 * itself after sign-in, and More in the sidebar reopens it.
 *
 * Inside the desktop app the page also keeps what the app does on this
 * computer (`desktop/setup-here.ts`): the steps start its agents, its worker
 * and its browser with a button each, a start goes on while another step is
 * open, and an approval it waits for shows on every step. The prompt for a
 * coding harness isn't on top there: it is one of the other ways.
 */
import { useEffect, useRef, useState, type ReactNode } from "react";
import { useNavigate } from "@richie-router/react";
import { Check, Loader2, Minus, X } from "lucide-react";
import { api } from "@/api/client";
import { rewriteAddress } from "@/app/navigation/app-history";
import { apiErrorMessage } from "@/api/api-error";
import { Button } from "@/components/ui/button";
import { toast } from "@/components/ui/toast";
import { cn } from "@/lib/utils";
import { authClient } from "@/platform-lib/auth-client";
import { ProjectCreationStatus } from "@/app/project-creation";
import { APP_ROUTE_PATHS } from "@/app/route-paths";
import { ErrorState, StatusBadge } from "@/app/settings/settings-ui";
import { formatPlatform } from "@/app/settings/machines/client-info";
import { refreshAgentHosts, useAgentHosts } from "@/app/settings/agents/agent-hosts-api";
import { WorkspaceAgentPrompt } from "@/app/components/AgentPrompt";
import { machineReadNow, observedLiveness } from "../../../shared/external-freshness";
import { modelLabel } from "../../../shared/model-catalog";
import type { OnboardingStep, OnboardingUpdate } from "../../../shared/onboarding";
import { connectionModels, listConnections } from "@/app/settings/models/connections";
import {
  defaultConnection,
  isOnboardingStep,
  saveOnboardingProgress,
  startingStep,
  STEPS,
  stepStatuses,
  useOnboardingFacts,
  workspaceWorkers,
  type OnboardingFacts,
  type StepMeta,
  type StepStatus,
} from "./onboarding-state";
import { agentsState, ApproveAgents, useApprovalPage } from "./desktop/AgentsHere";
import { AppDownload, useAppOffer } from "./desktop/AppDownload";
import { computerState } from "./desktop/ComputerHere";
import { useSetupHere } from "./desktop/setup-here";
import { hereSummary, hereTitle } from "./desktop/summaries";
import { NameCode, StatusDot, STEP_BUTTON } from "./onboarding-ui";
import type { StepContext } from "./step-context";
import { ModelsStep } from "./steps/ModelsStep";
import { HostStep } from "./steps/HostStep";
import { BrowserStep, browserName, chromeVersionOf, shownBrowser } from "./steps/BrowserStep";
import { ProjectStep } from "./steps/ProjectStep";
import { useDocumentTitle } from "@/app/document-title";
import { useSidebarLayout } from "@/app/components/use-sidebar-layout";

const BODIES: Record<OnboardingStep, (props: { ctx: StepContext }) => ReactNode> = {
  models: ModelsStep,
  host: HostStep,
  browser: BrowserStep,
  project: ProjectStep,
};

/** How a step's mark and progress segment show it. */
type ShownState = "current" | "done" | "skipped" | "todo";
const shownState = (status: StepStatus, current: boolean): ShownState => (current ? "current" : status);

const STATUS_WORDS: Record<StepStatus, string> = { done: "done", skipped: "skipped", todo: "not started" };

/** The step the address's fragment names, if any. */
function addressStep(): OnboardingStep | null {
  const named = window.location.hash.slice(1);
  return isOnboardingStep(named) ? named : null;
}

/**
 * Whether the address is still the checklist's. Back or Forward to another page of the app changes it before the
 * router has resolved that page, and meanwhile the layout, which already follows the new address, mounts this page
 * afresh: it must not write its step into the other page's address (as `/chat/new#project`).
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
function StepSummary({ step, status, facts }: { step: OnboardingStep; status: StepStatus; facts: OnboardingFacts }) {
  switch (step) {
    case "models": {
      const entry = defaultConnection(facts.providers);
      if (!entry) return <>The coding agents you already have, or an API key.</>;
      const models = connectionModels(entry);
      const model = models.find((candidate) => candidate.modelId === facts.providers?.defaultModelId) ?? models[0];
      const more = facts.providers ? listConnections(facts.providers).filter((other) => other.connection.enabled && !other.connection.isDefault).length : 0;
      return (
        <>
          {model ? `${modelLabel(model)} on ` : ""}
          {entry.connection.name}
          {models.length ? `, ${models.length} ${models.length === 1 ? "model" : "models"}` : ""}
          {more ? `, ${more} more enabled` : ""}
        </>
      );
    }
    case "host": {
      const workers = workspaceWorkers(facts.workers);
      if (!workers.length) {
        return <>Your own computer, or a server.</>;
      }
      const now = machineReadNow(facts.workers?.serverTime, facts.workersRead);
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
            Your browser on <NameCode>{browserName(browser)}</NameCode>
            {chrome ? `, Chrome ${chrome.split(".")[0]}` : ""}
          </>
        );
      }
      if (status === "skipped") return <>Skipped. Connect a browser later in Settings → Browser.</>;
      return <>Your own Chrome profile, whenever you want agents to open local apps or signed-in pages. Skip anytime.</>;
    }
    case "project": {
      const [latest, ...others] = facts.projects;
      if (!latest) return <>An empty project, or one of your repositories.</>;
      return (
        <>
          <span className="font-mono text-foreground">{latest.slug}</span>
          {others.length ? ` and ${others.length} more` : ""}
        </>
      );
    }
  }
}

export function OnboardingPage() {
  const session = authClient.useSession();
  const navigate = useNavigate();
  const phone = useSidebarLayout() === "phone";
  const signedIn = !!session.data;
  const userQuery = api.getCurrentUser.useQuery({ queryKey: ["getCurrentUser"], queryData: {}, enabled: signedIn });
  const user = userQuery.data?.status === 200 ? userQuery.data.payload : null;
  const [open, setOpen] = useState<OnboardingStep | null>(null);
  const [closing, setClosing] = useState(false);
  const here = useSetupHere();
  // Also while it runs: the account's list has it a moment after the app says so.
  const starting = (phase: string | undefined) => phase === "starting" || phase === "running";
  const { facts, error, retry } = useOnboardingFacts({
    enabled: signedIn,
    pollWorkers: open === "host" || starting(here?.worker.phase),
    pollBrowsers: open === "browser" || starting(here?.browser.phase),
  });
  // Which agents the person's computers have, for this computer's own: a browser reads them in the Models step.
  const agentHosts = useAgentHosts({ enabled: signedIn && !!here, refetchInterval: open === "models" || starting(here?.connect.phase) ? 5000 : 30_000 }).data ?? null;
  const agents = here ? agentsState(here, agentHosts?.hosts ?? []) : null;
  // An agent that is signed in here gives the account its first models: what the steps say of them is read again.
  const usable = agents?.usable.length ?? 0;
  useEffect(() => {
    if (usable) void refreshAgentHosts();
  }, [usable]);
  const approvalOpened = useApprovalPage(here, agents?.code ?? null);
  const statuses = facts ? stepStatuses(facts) : null;
  const offer = useAppOffer(!here && !!facts && !workspaceWorkers(facts.workers).length);
  // This computer counts once an agent can work on it: not without Git.
  if (statuses && facts && here && workspaceWorkers(facts.workers).length === 1 && computerState(here, facts).git === "missing") statuses.host = "todo";
  const steps = STEPS;
  const headingRef = useRef<HTMLHeadingElement>(null);
  const moved = useRef(false);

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

  // The step to open: the one the address names (`addressStep`), else where it was left, else the first not done.
  // Chosen only at the checklist's own address (`atChecklist`).
  useEffect(() => {
    if (off) return;
    if (!facts || !statuses || open || !atChecklist()) return;
    const step = addressStep() ?? startingStep(statuses, facts.progress);
    setOpen(step);
    rewriteAddress(`#${step}`);
  }, [facts, off, open, statuses]);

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
    rewriteAddress(`#${step}`);
    // Where the checklist was left, with what the step decided; a failure is said in a toast.
    save({ ...update, step }).catch(() => undefined);
  };
  // The page and its address agree, as after a reload: a fragment that names a step of this checklist opens it as the
  // buttons do (which also saves it as where the checklist was left), and any other fragment is put back to the open
  // step. Not before a step is open, since choosing one reads the address itself, nor at another page's address (by
  // the HTML standard, Back to another page of the app fires `hashchange` too when the fragments differ, though
  // browsers today don't).
  followAddress.current = () => {
    if (!open || !atChecklist()) return;
    const named = addressStep();
    if (!named) rewriteAddress(`#${open}`);
    else if (named !== open) go(named);
  };

  const closeSetup = async () => {
    setClosing(true);
    try {
      await save({ dismissed: true });
      toast("Setup closed", { description: "It won't open by itself again. Reopen it any time under More." });
      // On a phone New Chat takes the checklist's place, whose way back would lead to it again.
      void navigate({ to: APP_ROUTE_PATHS.newChat, replace: phone });
    } catch {
      setClosing(false);
    }
  };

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
      here,
      agentHosts,
      approvalOpened,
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
            {here && !here.keepsProjects ? "" : "This takes about five minutes."}
          </p>
        </header>

        {here ? null : offer ? (
          <AppDownload offer={offer}>
            <WorkspaceAgentPrompt />
          </AppDownload>
        ) : (
          <section aria-label="Set up with a coding harness" className="mt-5 min-w-0 rounded-xl border bg-card p-4 sm:p-5">
            <div className="min-w-0 space-y-0.5">
              <p className="text-sm font-semibold leading-snug text-foreground">Already using Claude Code or Codex?</p>
              <p className="text-[13px] leading-relaxed text-muted-foreground">Paste this there, and it goes through the setup with you.</p>
            </div>
            <WorkspaceAgentPrompt className="mt-3.5" />
          </section>
        )}

        {offer && !here ? <h2 className="mt-8 text-base font-semibold">Without the app</h2> : null}
        <ol aria-label="Setup steps" className={cn("space-y-3", offer && !here ? "mt-3" : "mt-5")}>
          {steps.map((step, position) => {
            const status = statuses[step.id];
            const current = step.id === open;
            const shown = shownState(status, current);
            const Body = BODIES[step.id];
            const title = (here && hereTitle(step.id)) ?? step.title;
            const aside = status === "todo" ? null : step.id === "project" ? "Add another" : "Change";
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
                        {title}
                        <StepBadge step={step} />
                      </h2>
                    ) : (
                      <>
                        <h2 className="flex flex-wrap items-center gap-2 text-base font-semibold">
                          <button
                            type="button"
                            onClick={() => go(step.id)}
                            aria-label={`${title}, ${STATUS_WORDS[status]}`}
                            aria-describedby={`onboarding-summary-${step.id}`}
                            className="text-left outline-none after:absolute after:inset-0 after:rounded-xl after:content-[''] focus-visible:after:ring-2 focus-visible:after:ring-ring/50"
                          >
                            {title}
                          </button>
                          <StepBadge step={step} />
                        </h2>
                        <div id={`onboarding-summary-${step.id}`} className="mt-0.5 min-w-0 text-sm text-muted-foreground [overflow-wrap:anywhere]">
                          {(here && hereSummary(step.id, status, here, facts, agentHosts)) ?? (
                            <StepSummary step={step.id} status={status} facts={facts} />
                          )}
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
                    {agents?.code && step.id !== "models" ? (
                      <div className="mb-5">
                        <ApproveAgents key={agents.code} code={agents.code} opened={approvalOpened === agents.code} />
                      </div>
                    ) : null}
                    <Body ctx={ctx(step.id)} />
                  </div>
                ) : null}
              </li>
            );
          })}
        </ol>
      </div>
      {/* The Project step shows it under its form. */}
      {open === "project" ? null : <ProjectCreationStatus />}
    </div>
  );
}
