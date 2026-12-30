/**
 * The last step, Ready: the first task, and how to follow agents from
 * anywhere. What the checklist built is in its cards above.
 *
 * - **The first task:** New Chat's own composer (prompt.tsx: the text with its
 *   attachments, the model and effort, the worker and the browser), in a
 *   project: one of the account's, a source of each offered git provider (a
 *   repository of GitHub's list once the grant is given, an SSH remote on any
 *   git host), or a new project without a remote. The message goes to New
 *   Chat's queue as New Chat's do, with a step before the others for a
 *   new project (a repository of a list, or none): the queue entry creates the
 *   project, then the chat, waits for the worker, uploads the files and sends.
 *   Its progress shows under the composer, and the chat opens once the message
 *   is sent. Sending without a browser asks once more, unless the Browser step
 *   was skipped. The composer keeps its draft (text, files, model) in this
 *   browser; the project, worker and browser chosen stay in this tab while the
 *   user visits another step.
 * - **Follow from anywhere:** a QR code to this r5d, and, in a browser, the
 *   r5dctl commands to install it, sign in, list models and a project's
 *   sessions, follow a session and steer it.
 */
import { useCallback, useEffect, useId, useMemo, useRef, useState, useSyncExternalStore, type ReactNode } from "react";
import { Link, useNavigate } from "@richie-router/react";
import { CircleCheck, FolderOpen, FolderPlus, Smartphone, Sparkles, Terminal } from "lucide-react";
import { api } from "@/api/client";
import { Button } from "@/components/ui/button";
import { CopyButton } from "@/components/ui/copy-button";
import { HighlightedCode } from "@/components/ui/highlighted-code";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { cn } from "@/lib/utils";
import { APP_ROUTE_PATHS } from "@/app/route-paths";
import { NewConversationPrompt } from "@/app/chat/prompt";
import type { ChatComposerHandle } from "@/app/chat/composer-handle";
import type { ComposerDraftOwner } from "@/app/chat/draft-storage";
import { NewChatTargetPicker } from "@/app/chat/new-chat-target-picker";
import { projectIcons } from "@/app/sidebar/project-icons";
import { ProjectTile } from "@/app/sidebar/ProjectTile";
import { resolveNewChatBranch } from "@/app/chat/new-chat-selection";
import { enqueueNewChat, newChatQueueSnapshot, subscribeNewChatQueue, type NewChatDestination, type NewChatSubmission } from "@/app/chat/new-chat-queue";
import { NewChatQueueList } from "@/app/chat/new-chat-queue-view";
import { isValidProjectSlug, suggestProjectSlug } from "@/app/project-creation-workflow";
import { gitProviderPieces, ProviderMark, showsPiece, surfaceOrder } from "@/app/git-providers/registry";
import { RepositoryReadySource, useProviderRepositories, type RepositoryChoice } from "@/app/git-providers/repositories";
import { GIT_PROVIDER_IDS, type GitProviderDescriptor, type GitProviderId } from "../../../../shared/git-providers";
import type { SessionTarget } from "../../../../shared/session-target";
import { appOrigin, installCommandNames, signInCommand } from "@/app/settings/machines/client-info";
import { AGENT_KINDS } from "../../../../shared/agent-hosts";
import { agentLabel, listText } from "@/app/settings/agents/agent-names";
import { isYourAgents, type ConnectionEntry } from "@/app/settings/models/connections";
import { agentsState } from "../desktop/AgentsHere";
import { computerComing, computerState } from "../desktop/ComputerHere";
import { Tasks, useSeen, type TaskState } from "../desktop/parts";
import { defaultConnection, workspaceWorkers } from "../onboarding-state";
import { Callout, STEP_BUTTON, StepFooter, StepLead, SubHeading } from "../onboarding-ui";
import { QrCode } from "../qr-code";
import type { StepContext } from "../step-context";
import type { BillingView } from "../../../../shared/billing";
import { offersPlans } from "@/app/billing/plan-offers";
import { PRODUCT_NAME } from "@/app/product-name";
import { useSidebarLayout } from "@/app/components/use-sidebar-layout";

/** What the step keeps in this tab while the user visits another step: where the task runs, its worker and browser,
 * and the queue entries it started. */
const DRAFT_KEY = "r5d:onboarding:first-task";
/** The composer's draft (its text, files, model and effort), kept in this browser like New Chat's (draft-storage.ts). */
const COMPOSER_DRAFT: ComposerDraftOwner = { scopeKey: "onboarding", sessionId: "first-task" };
/** Example tasks: for a project that has code, and for a new one, which is empty. */
const EXAMPLES = [
  "Explain how this project is organized and how to run it",
  "Find out why the tests fail and fix them",
  "Add a /healthz endpoint and run it",
];
const NEW_PROJECT_EXAMPLES = [
  "Make a website with a page about me, and show me a screenshot",
  "Write a script that finds large files I no longer use",
  "Build a small game I can play in my browser",
];

/**
 * Where the task runs: one of the account's projects, a repository of a git provider's list (imported as a project
 * by the task's queue entry), a provider's own source (an SSH remote, added and connected here first, then one of the
 * account's projects) or a new project without a remote (created by the task's queue entry).
 */
type ProjectChoice =
  | { kind: "existing"; projectId: string }
  | RepositoryChoice
  | { kind: "source"; provider: GitProviderId; projectId: string | null }
  | { kind: "new"; slug: string };
const providerId = (value: unknown): value is GitProviderId => typeof value === "string" && (GIT_PROVIDER_IDS as readonly string[]).includes(value);
type Draft = {
  project: ProjectChoice | null;
  workerLabel: string | null;
  /** The browser chosen in the composer's browser menu; null: the account's default. */
  browserId: string | null;
  /** The queue entries the step started (the first task's, and one sent again after a failure), shown under the composer. */
  entryIds: string[];
};
const EMPTY_DRAFT: Draft = { project: null, workerLabel: null, browserId: null, entryIds: [] };

const text = (value: unknown): value is string => typeof value === "string";
function readProject(value: unknown): ProjectChoice | null {
  const project = value as Partial<Record<string, unknown>> | null | undefined;
  if (!project || typeof project !== "object") return null;
  if (project.kind === "existing" && text(project.projectId)) return { kind: "existing", projectId: project.projectId };
  if (project.kind === "new" && text(project.slug)) return { kind: "new", slug: project.slug };
  if (project.kind === "repository" && providerId(project.provider))
    return { kind: "repository", provider: project.provider, repositoryId: text(project.repositoryId) ? project.repositoryId : null, slug: text(project.slug) ? project.slug : null };
  if (project.kind === "source" && providerId(project.provider)) return { kind: "source", provider: project.provider, projectId: text(project.projectId) ? project.projectId : null };
  return null;
}

function readDraft(): Draft {
  try {
    const value = JSON.parse(sessionStorage.getItem(DRAFT_KEY) ?? "null") as Partial<Record<keyof Draft, unknown>> | null;
    return {
      project: readProject(value?.project),
      workerLabel: typeof value?.workerLabel === "string" ? value.workerLabel : null,
      browserId: typeof value?.browserId === "string" ? value.browserId : null,
      entryIds: Array.isArray(value?.entryIds) ? value.entryIds.filter(text) : [],
    };
  } catch {
    return EMPTY_DRAFT;
  }
}

function writeDraft(draft: Draft | null) {
  try {
    if (draft) sessionStorage.setItem(DRAFT_KEY, JSON.stringify(draft));
    else sessionStorage.removeItem(DRAFT_KEY);
  } catch {
    /* Storage may be unavailable: the draft lives as long as the step. */
  }
}

/** `base`, or `base-2`… when the account already has a project by that name. */
function freeSlug(base: string, taken: readonly string[]) {
  const used = new Set(taken.map((slug) => slug.toLowerCase()));
  if (!used.has(base)) return base;
  for (let n = 2; n < 100; n += 1) if (!used.has(`${base}-${n}`)) return `${base}-${n}`;
  return `${base}-${Date.now() % 1000}`;
}

/** Somebody on Free reads how many agents it runs at once, with the way to the plans where the page offers them.
 * Nothing for the others. */
function FreePlanLine({ view }: { view: BillingView | null }) {
  if (view?.access.reason !== "free" || !view.freePlan) return null;
  const { name, limits } = view.freePlan;
  return (
    <p className="text-sm text-muted-foreground">
      You're on {name}: {limits.maxParallelRuns} agents at once.{" "}
      {offersPlans ? (
        <Link to={APP_ROUTE_PATHS.plans} className="font-medium text-foreground underline underline-offset-4">
          See the plans
        </Link>
      ) : null}
    </p>
  );
}

/** Follow and steer from anywhere: this r5d on a phone, and r5dctl in a terminal, its commands highlighted as shell. The
 * desktop app shows the phone alone: whoever uses it came without a terminal. */
function FollowAnywhere({ ctx, projectSlug }: { ctx: StepContext; projectSlug: string | null }) {
  const id = useId();
  const origin = appOrigin();
  const install = ctx.facts.workers?.r5dctlInstallCommand ?? null;
  // The commands that install gives the machine.
  const names = installCommandNames(ctx.facts.workers);
  const cli = names.cli;
  const commands = [
    ...(install ? [install] : []),
    signInCommand("cli", names),
    "",
    "# The models and efforts agents can choose",
    `${cli} get models`,
    "# Every chat in a project",
    `${cli} get sessions ${projectSlug ?? "<project>"}`,
    "# Follow one as it works",
    `${cli} conversation <session-id> --follow`,
    "# Steer it without stopping it, on the worker it runs on",
    `${cli} session prompt <session-id> "Use the staging database"`,
  ].join("\n");
  return (
    <section aria-labelledby={`${id}-title`} className="min-w-0 space-y-3">
      <SubHeading id={`${id}-title`} className="text-base">
        Follow from anywhere
      </SubHeading>
      <div className={cn("grid min-w-0 gap-3", !ctx.here && "md:grid-cols-[minmax(0,15rem)_minmax(0,1fr)]")}>
        <div className="min-w-0 space-y-2 rounded-lg border bg-card p-3">
          <p className="flex items-center gap-2 text-sm font-medium">
            <Smartphone aria-hidden className="size-4 text-muted-foreground" />
            On your phone
          </p>
          <div className={cn("flex min-w-0 items-start gap-3", !ctx.here && "md:flex-col")}>
            <QrCode value={origin} label={`QR code for ${origin}`} className="size-28 shrink-0" />
            <p className="min-w-0 text-xs text-muted-foreground">
              Scan to open <span className="break-all font-mono">{origin.replace(/^https?:\/\//, "")}</span>. Follow your agents there, answer their questions and steer them.
            </p>
          </div>
        </div>
        {ctx.here ? null : (
          <div className="min-w-0 overflow-hidden rounded-lg border bg-card">
            <div className="flex min-w-0 items-center justify-between gap-2 border-b bg-muted/40 py-1 pl-3 pr-1">
              <p className="flex items-center gap-2 text-sm font-medium">
                <Terminal aria-hidden className="size-4 text-muted-foreground" />
                In a terminal
              </p>
              <CopyButton text={commands} variant="ghost" size="sm" label="Copy" copiedLabel="Copied" title={`Copy the ${cli} commands`} copiedTitle={`Copied the ${cli} commands`} className={STEP_BUTTON} />
            </div>
            <pre tabIndex={0} aria-label={`${cli} commands`} className="overflow-x-auto p-3 font-mono text-xs leading-5 focus-visible:outline-2 focus-visible:outline-ring">
              <HighlightedCode code={commands} language="bash" />
            </pre>
            <p className="border-t px-3 py-2 text-xs text-muted-foreground">
              The first command installs the command line from {PRODUCT_NAME}'s registry; the second signs it in, and you approve it here. A chat's session ID is in its address.
            </p>
          </div>
        )}
      </div>
    </section>
  );
}

/**
 * What a first task needs and the app is already connecting, for somebody who went on without waiting, as the steps
 * before say they can: this computer's agents, and this computer. Each says when it is there.
 */
function useOnTheirWay(ctx: StepContext, models: ConnectionEntry | null, hasWorker: boolean) {
  const hasModel = !!models;
  // An app for Windows until 0.1.17 runs nothing that holds a project.
  const here = ctx.here?.keepsProjects ? ctx.here : null;
  const agents = here ? agentsState(here, ctx.agentHosts?.hosts ?? []) : null;
  const computer = here ? computerState(here, ctx.facts) : null;
  // Signed in here, they are the account's models within moments.
  const agentsComing = !hasModel && !!here && !!agents && (agents.usable.length > 0 || (agents.underWay && !agents.code && here.connect.phase !== "asking"));
  const thisComing = !!here && !!computer && !computer.connected && computerComing(here, computer);
  const agentsSeen = useSeen(agentsComing);
  const thisSeen = useSeen(thisComing);
  const tasks: Array<{ state: TaskState; text: string }> = [];
  // The account's models may come from them before the list of its computers says so.
  const connected = !!models && isYourAgents(models) && !!agents && (agents.usable.length > 0 || !agents.host);
  if (agents && agentsSeen && (agentsComing || connected)) {
    const names = agents.usable.map((agent) => agentLabel(agent.kind));
    const downloading = AGENT_KINDS.filter((kind) => agents.progress.agents[kind] === "downloading").map(agentLabel);
    tasks.push(
      connected
        ? { state: "done", text: names.length ? `${listText(names)} ${names.length === 1 ? "is" : "are"} connected` : "Your agents are connected" }
        : { state: "now", text: downloading.length ? `Downloading ${listText(downloading)}` : "Connecting your agents" },
    );
  }
  if (thisSeen && (thisComing || computer?.connected))
    tasks.push(computer?.connected ? { state: "done", text: "This computer is connected" } : { state: "now", text: "Connecting this computer" });
  const needsWorker = !hasWorker && !thisComing && !computer?.connected;
  return {
    tasks,
    waiting: tasks.some((task) => task.state === "now"),
    needsModel: !hasModel && !agentsComing,
    needsWorker,
    /** The step says how it stands with a computer: that one is missing, or that this one is on its way. */
    saysComputer: needsWorker || thisComing,
  };
}

export function ReadyStep({ ctx }: { ctx: StepContext }) {
  const fieldId = useId();
  const navigate = useNavigate();
  const phone = useSidebarLayout() === "phone";
  const composer = useRef<ChatComposerHandle>(null);
  const [draft, setDraft] = useState<Draft>(readDraft);
  // The composer is handing a message to the queue (or asking first).
  const [sending, setSending] = useState(false);
  const update = useCallback(
    (change: Partial<Draft> | ((previous: Draft) => Partial<Draft>)) =>
      setDraft((previous) => {
        const next = { ...previous, ...(typeof change === "function" ? change(previous) : change) };
        writeDraft(next);
        return next;
      }),
    [],
  );

  // The account's projects, newest activity first, and the chosen one's branch (its main, else its first).
  const projectsQuery = api.getProjects.useQuery({ queryKey: ["getProjects"], queryData: {}, refetchOnWindowFocus: "always" });
  const projects = useMemo(
    () => (projectsQuery.data?.status === 200 ? projectsQuery.data.payload.filter((project) => !project.team) : []).sort((a, b) => Date.parse(b.updatedAt) - Date.parse(a.updatedAt) || a.slug.localeCompare(b.slug)),
    [projectsQuery.data],
  );
  const icons = useMemo(() => projectIcons(projects), [projects]);
  const takenSlugs = projects.map((project) => project.slug);

  // The queue entries the step started, as New Chat's queue reports them; while one is under way, the next waits.
  const queue = useSyncExternalStore(subscribeNewChatQueue, newChatQueueSnapshot, newChatQueueSnapshot);
  const tracked = useMemo(() => queue.entries.filter((entry) => draft.entryIds.includes(entry.id)), [draft.entryIds, queue.entries]);
  const busy = sending || tracked.some((entry) => entry.status === "pending");

  // A provider's source kept from before is no choice where the installation doesn't offer the provider.
  const offered = (id: string) => ctx.facts.gitProviders.some((provider) => provider.id === id);
  const kept = (draft.project?.kind === "repository" || draft.project?.kind === "source") && !offered(draft.project.provider) ? null : draft.project;
  // The new project a task's queue entry made under the chosen name is the choice from then on, once the account's
  // projects list it (the draft records it below): the next task goes there instead of asking for the name again.
  const keptSlug = (kept?.kind === "new" ? kept.slug : kept?.kind === "repository" ? (kept.slug ?? "") : "").trim().toLowerCase();
  const madeId = keptSlug
    ? tracked.find((entry) => entry.newProject && entry.project?.id && entry.project.slug.toLowerCase() === keptSlug && projects.some((project) => project.id === entry.project?.id))?.project?.id
    : undefined;
  useEffect(() => {
    if (madeId) update({ project: { kind: "existing", projectId: madeId } });
  }, [madeId, update]);
  const stored: ProjectChoice | null = madeId ? { kind: "existing", projectId: madeId } : kept;
  const choice: ProjectChoice | null =
    stored?.kind === "existing"
      ? projects.some((project) => project.id === stored.projectId)
        ? stored
        : projectsQuery.data?.status === 200
          ? projects[0]
            ? { kind: "existing", projectId: projects[0].id }
            : { kind: "new", slug: freeSlug("first-project", takenSlugs) }
          : null
      : stored
        ? stored
        : projectsQuery.data?.status === 200
          ? projects[0]
            ? { kind: "existing", projectId: projects[0].id }
            : { kind: "new", slug: freeSlug("first-project", takenSlugs) }
          : null;
  const project = choice?.kind === "existing" ? (projects.find((candidate) => candidate.id === choice.projectId) ?? null) : null;
  const branchesQuery = api.getProjectBranches.useQuery({
    queryKey: ["getProjectBranches", project?.id ?? ""],
    queryData: { params: { projectId: project?.id ?? "" } },
    enabled: !!project,
  });
  const branchName = project && branchesQuery.data?.status === 200 ? resolveNewChatBranch("", branchesQuery.data.payload.branches, branchesQuery.data.payload.primaryBranch) : "";

  // The repository of a provider's list chosen, for its name and the project's.
  const listProvider = choice?.kind === "repository" ? (ctx.facts.gitProviders.find((provider) => provider.id === choice.provider) ?? null) : null;
  const listUsable = !!listProvider && (!listProvider.connects || ctx.facts.connectedGitProviders.includes(listProvider.id));
  const providerRepositories = useProviderRepositories(listProvider?.id ?? "", { enabled: listUsable, staleTime: 60_000, retry: false });
  const listCandidates = providerRepositories.data?.status === 200 ? providerRepositories.data.payload.candidates : [];
  const listRepository = choice?.kind === "repository" ? (listCandidates.find((repository) => repository.id === choice.repositoryId) ?? listCandidates[0] ?? null) : null;
  const listSlug = choice?.kind === "repository" ? (choice.slug ?? (listRepository ? suggestProjectSlug(listRepository, takenSlugs) : "")) : "";

  const models = defaultConnection(ctx.facts.providers);
  const hasWorker = workspaceWorkers(ctx.facts.workers).length > 0;
  const onTheirWay = useOnTheirWay(ctx, models, hasWorker);
  const ready = !!models && hasWorker && !onTheirWay.waiting;
  const firstTask = !ctx.facts.hasChat;

  // The chat opens once a task the step started is sent (or saved as the chat's draft), as its queue entry links to it;
  // on a phone in the checklist's place, as from New Chat.
  const unfinished = useRef(new Set<string>());
  useEffect(() => {
    for (const entry of tracked) {
      if (entry.status !== "done") unfinished.current.add(entry.id);
      else if (unfinished.current.has(entry.id)) {
        unfinished.current.clear();
        writeDraft(null);
        // The step's tasks start in a project (an existing one, or the new one its entry made).
        if (entry.project)
          void navigate({ to: APP_ROUTE_PATHS.branchChat, params: { projectId: entry.project.id, branchName: entry.branchName, sessionId: entry.id }, replace: phone });
        return;
      }
    }
  }, [navigate, phone, tracked]);

  const slugProblem = (slug: string) =>
    !slug
      ? "Name the project, such as first-project."
      : !isValidProjectSlug(slug)
        ? "Letters, digits, dots, hyphens and underscores only, starting with a letter or digit."
        : takenSlugs.some((taken) => taken.toLowerCase() === slug.toLowerCase())
          ? "You already have a project with this name: choose it under Your projects, or another name."
          : null;

  // Where the task goes (a new project is created by its queue entry), or why it can't go yet: `problem` shows with
  // the project's fields, and the composer's Send waits.
  const target = ((): { destination: NewChatDestination | null; problem: string | null } => {
    if (choice?.kind === "existing") {
      if (!project) return { destination: null, problem: "Choose a project." };
      if (!branchName)
        return { destination: null, problem: branchesQuery.isPending ? null : "This project has no branch yet: wait until it has finished importing." };
      return { destination: { project: { id: project.id, slug: project.slug }, branchName }, problem: null };
    }
    if (choice?.kind === "new") {
      const slug = choice.slug.trim();
      // A project an earlier task here made under this name, whose first commit was refused: the next task finishes it.
      const taken = projects.find((candidate) => candidate.slug.toLowerCase() === slug.toLowerCase());
      const made = taken && tracked.find((entry) => entry.newProject?.source === "none" && entry.newProject.projectId === taken.id)?.newProject;
      if (made) return { destination: { project: { slug: taken.slug }, newProject: made }, problem: null };
      const problem = slugProblem(slug);
      return problem ? { destination: null, problem } : { destination: { project: { slug }, newProject: { source: "none" } }, problem: null };
    }
    // Without a repository the source says why: connect the provider first, its list loading or empty.
    if (choice?.kind === "repository" && listRepository) {
      const slug = listSlug.trim();
      const problem = slugProblem(slug);
      return problem
        ? { destination: null, problem }
        : { destination: { project: { slug }, newProject: { source: "repository", provider: choice.provider, repositoryId: listRepository.id, name: listRepository.fullName } }, problem: null };
    }
    // A provider's own source adds its project first, then it is one of the account's.
    return { destination: null, problem: null };
  })();
  const sessionTarget: SessionTarget | null = project && branchName ? { type: "project", projectId: project.id, branchName } : null;

  /** The composer's message, with where it goes, to New Chat's queue; its entry shows under the composer. */
  const enqueue = async (submission: NewChatSubmission) => {
    const destination = target.destination;
    if (!destination) throw new Error("Choose where the task runs first.");
    // The repository's project keeps the name the task was sent with, whatever the suggestion is once it exists.
    if (choice?.kind === "repository" && "newProject" in destination && destination.newProject.source === "repository")
      update({ project: { ...choice, repositoryId: destination.newProject.repositoryId, slug: destination.project.slug } });
    const id = await enqueueNewChat({ ...submission, browserId: draft.browserId }, destination);
    unfinished.current.add(id);
    // Entries the queue no longer has (removed, or sent long ago) are forgotten.
    const queued = new Set(newChatQueueSnapshot().entries.map((entry) => entry.id));
    update((previous) => ({ entryIds: [...previous.entryIds.filter((known) => queued.has(known)), id] }));
    return id;
  };

  // The project a task here makes is empty, also once the account's projects list it, which is before the queue's entry
  // has its ID.
  const empty = choice?.kind === "new" || tracked.some((entry) => entry.newProject?.source === "none" && !!project && entry.project?.slug.toLowerCase() === project.slug.toLowerCase());

  const missing = [onTheirWay.needsModel ? "models" : null, onTheirWay.needsWorker ? "host" : null].filter((step): step is "models" | "host" => !!step);
  /** The step to do first, by what its button is called there. */
  const connectLabel = (step: "models" | "host") =>
    step === "models" ? (ctx.here ? "Connect your agents" : "Connect your models") : !ctx.here ? "Connect a worker" : ctx.here.keepsProjects ? "Connect this computer" : "Connect a computer";
  const choiceKey = (value: ProjectChoice | null) => (value ? ("provider" in value ? `${value.kind}:${value.provider}` : value.kind) : null);
  const sourceButton = (key: string, icon: ReactNode, label: string, next: () => ProjectChoice) => {
    return (
      <button
        key={key}
        type="button"
        role="radio"
        aria-checked={choiceKey(choice) === key}
        disabled={busy}
        onClick={() => update({ project: next() })}
        className={cn(
          "inline-flex min-h-11 cursor-pointer items-center gap-1.5 rounded px-3 text-sm transition-colors md:min-h-9",
          choiceKey(choice) === key ? "bg-primary text-primary-foreground" : "text-muted-foreground hover:text-foreground",
        )}
      >
        {icon}
        {label}
      </button>
    );
  };
  // Each offered provider's source, as the new-project page lists them: a repository list, or its own source.
  const providerSources: GitProviderDescriptor[] = surfaceOrder(ctx.facts.gitProviders).filter(
    (provider) => showsPiece(provider, "source") && (provider.repositories || gitProviderPieces(provider.id).ReadySource),
  );
  const followSlug = choice?.kind === "existing" ? (project?.slug ?? null) : choice?.kind === "new" ? choice.slug.trim() || null : choice?.kind === "repository" ? listSlug.trim() || null : null;

  return (
    <div className="min-w-0 space-y-5">
      <StepLead>
        {ready ? (
          <span className="flex items-start gap-2">
            <CircleCheck aria-hidden className="mt-0.5 size-4 shrink-0 text-emerald-600 dark:text-emerald-400" />
            <span>Your workspace is ready.</span>
          </span>
        ) : (
          "Almost there."
        )}
      </StepLead>
      <FreePlanLine view={ctx.facts.billing} />

      {missing.length ? (
        <Callout
          tone="warn"
          title={missing.length === 2 ? "Two steps before a first task" : "One step before a first task"}
          actions={missing.map((step) => (
            <Button key={step} type="button" variant="outline" size="sm" className={STEP_BUTTON} onClick={() => ctx.go(step)}>
              {connectLabel(step)}
            </Button>
          ))}
        />
      ) : null}
      {onTheirWay.tasks.length ? <Tasks label="Connecting your agents and this computer" tasks={onTheirWay.tasks} /> : null}

      <section aria-labelledby={`${fieldId}-task`} className="min-w-0 space-y-4">
        <SubHeading id={`${fieldId}-task`} className="text-base">
          {firstTask ? "Start your first task" : "Start a task"}
        </SubHeading>

        <div className="min-w-0 space-y-2">
          <div role="radiogroup" aria-label="Where the task runs" className="inline-flex max-w-full flex-wrap rounded-md border bg-background p-1">
            {projects.length ? sourceButton("existing", <FolderOpen aria-hidden className="size-4" />, "Your projects", () => ({ kind: "existing", projectId: project?.id ?? projects[0]!.id })) : null}
            {providerSources.map((provider) =>
              provider.repositories
                ? sourceButton(`repository:${provider.id}`, <ProviderMark provider={provider} className="size-4" />, gitProviderPieces(provider.id).source.short, () =>
                    choice?.kind === "repository" && choice.provider === provider.id ? choice : { kind: "repository", provider: provider.id, repositoryId: null, slug: null },
                  )
                : sourceButton(`source:${provider.id}`, <ProviderMark provider={provider} className="size-4" />, gitProviderPieces(provider.id).source.short, () =>
                    choice?.kind === "source" && choice.provider === provider.id ? choice : { kind: "source", provider: provider.id, projectId: null },
                  ),
            )}
            {sourceButton("new", <FolderPlus aria-hidden className="size-4" />, "New project", () => ({ kind: "new", slug: choice?.kind === "new" ? choice.slug : freeSlug("first-project", takenSlugs) }))}
          </div>
          {choice?.kind === "existing" ? (
            <div className="min-w-0">
              <NewChatTargetPicker
                label="Project"
                icon={FolderOpen}
                value={choice.projectId}
                placeholder="Choose a project"
                choices={projects.map((candidate) => ({ value: candidate.id, label: candidate.slug, glyph: <ProjectTile icon={icons.get(candidate.id)!} /> }))}
                disabled={busy}
                onSelect={(value) => update({ project: { kind: "existing", projectId: value } })}
              />
              <p className={cn("px-2 text-xs", target.problem ? "text-destructive" : "text-muted-foreground")}>
                {target.problem ?? (branchName ? `On its ${branchName} branch.` : "Reading its branches…")}
              </p>
            </div>
          ) : choice?.kind === "repository" && listProvider ? (
            <div className="min-w-0">
              <RepositoryReadySource
                provider={listProvider}
                connected={listUsable}
                returnTo={`${APP_ROUTE_PATHS.onboarding}#ready`}
                choice={choice}
                takenSlugs={takenSlugs}
                busy={busy}
                problem={target.problem ?? undefined}
                onChange={(next) => update({ project: next })}
              />
            </div>
          ) : choice?.kind === "source" ? (
            <div className="min-w-0 space-y-2">
              {(() => {
                const Source = gitProviderPieces(choice.provider).ReadySource;
                return Source ? (
                  <Source
                    takenSlugs={takenSlugs}
                    projectId={choice.projectId}
                    busy={busy}
                    onCreated={(projectId) => update({ project: { kind: "source", provider: choice.provider, projectId } })}
                    onReady={(projectId) => update({ project: { kind: "existing", projectId } })}
                  />
                ) : null;
              })()}
              <p className="text-xs text-muted-foreground">The task starts in the project once its remote is connected.</p>
            </div>
          ) : choice?.kind === "new" ? (
            <div className="min-w-0 space-y-1.5">
              <Label htmlFor={`${fieldId}-project`}>Project name</Label>
              <Input
                id={`${fieldId}-project`}
                value={choice.slug}
                disabled={busy}
                autoComplete="off"
                spellCheck={false}
                className="font-mono sm:max-w-sm"
                aria-invalid={target.problem ? true : undefined}
                aria-describedby={`${fieldId}-project-note`}
                onChange={(event) => update({ project: { kind: "new", slug: event.target.value } })}
              />
              <p id={`${fieldId}-project-note`} className={cn("text-xs", target.problem ? "text-destructive" : "text-muted-foreground")}>
                {target.problem ??
                  (target.destination && "newProject" in target.destination && target.destination.newProject.projectId
                    ? `${PRODUCT_NAME} makes its first commit when the task starts.`
                    : "It starts empty. You can connect it to a repository later in its settings.")}
              </p>
            </div>
          ) : (
            <p className="text-sm text-muted-foreground">Loading your projects…</p>
          )}
        </div>

        {/* New Chat's composer (prompt.tsx): its message goes to New Chat's queue, which creates a new project first. */}
        <div className="min-w-0 space-y-2">
          {/* As high while its models load as afterwards, so what is below stays where it is. */}
          <div className="min-h-36">
            <NewConversationPrompt
              ref={composer}
              target={sessionTarget}
              composer={{
                ready: !!target.destination && !busy,
                draftOwner: COMPOSER_DRAFT,
                saysNoComputer: onTheirWay.saysComputer,
                workerLabel: draft.workerLabel,
                onWorkerChange: (label) => update({ workerLabel: label }),
                browserId: draft.browserId,
                onBrowserChange: (browserId) => update({ browserId }),
                onSendingChange: setSending,
                enqueue,
              }}
            />
          </div>
          <NewChatQueueList ids={draft.entryIds} />
        </div>

        <div role="group" aria-label="Example tasks" className="flex flex-wrap gap-2">
          {(empty ? NEW_PROJECT_EXAMPLES : EXAMPLES).map((example) => (
            <button
              key={example}
              type="button"
              disabled={busy}
              onClick={() => composer.current?.setText(example)}
              className="inline-flex min-h-9 items-center gap-1.5 rounded-full border px-3 text-xs text-muted-foreground transition-colors hover:bg-muted hover:text-foreground disabled:opacity-50"
            >
              <Sparkles aria-hidden className="size-3.5" />
              {example}
            </button>
          ))}
        </div>
      </section>

      <FollowAnywhere ctx={ctx} projectSlug={followSlug} />

      <StepFooter onBack={ctx.back} />
    </div>
  );
}
